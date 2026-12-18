"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { getDb, hasDatabase } from "@/db";
import { safeEqual } from "@/lib/auth-token";
import type { AppSettings, BoardFilters } from "@/lib/types";
import {
  codeSchema,
  commentSchema,
  moveSchema,
  pinSchema,
  requestInputSchema,
  subtaskSchema,
  updateRequestSchema,
} from "@/lib/validators";
import {
  addComment,
  addSubtask,
  applyTemplate,
  clearRate,
  createRequest,
  duplicateRequest,
  findDuplicates,
  getDetail,
  getSettings,
  hitRate,
  linkRequests,
  listBoard,
  listMine,
  moveRequest,
  moveSubtask,
  removeSubtask,
  restoreRequest,
  saveSettings,
  supplementRequest,
  toggleSubtask,
  updateRequest,
  type Actor,
} from "@/server/data";
import {
  clearAdminCookie,
  clearStaffCookie,
  ensureDeviceId,
  getAdminSession,
  getStaffSession,
  setAdminCookie,
  setProfileCookie,
  setStaffCookie,
} from "@/server/session";

async function clientIp() {
  const header = await headers();
  return header.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

function staffActor(session: { deviceId: string; name: string | null; department: string | null }, name?: string, department?: string): Actor {
  return {
    role: "staff",
    name: name || session.name || "Сотрудник",
    deviceId: session.deviceId,
    department: department || session.department,
  };
}

async function requireAdminActor(): Promise<Actor | null> {
  const admin = await getAdminSession();
  if (!admin) return null;
  return { role: "admin", name: admin.name, deviceId: "admin" };
}

export async function unlockAction(code: string) {
  const parsed = codeSchema.safeParse({ code });
  if (!parsed.success) return { ok: false as const, error: "Введите код доступа" };
  const expected = process.env.ACCESS_CODE;
  if (!expected) return { ok: false as const, error: "Код доступа ещё не настроен" };
  if (!hasDatabase()) return { ok: false as const, error: "База данных ещё не подключена" };
  const db = getDb();
  const gate = await hitRate(db, `access:${await clientIp()}`, 10, 10 * 60 * 1000);
  if (!gate.ok) return { ok: false as const, error: "Слишком много попыток. Подождите 10 минут." };
  if (!safeEqual(parsed.data.code, expected)) return { ok: false as const, error: "Неверный код" };
  await ensureDeviceId();
  await setStaffCookie();
  return { ok: true as const };
}

export async function loginAdminAction(pin: string) {
  const parsed = pinSchema.safeParse({ pin });
  if (!parsed.success) return { ok: false as const, error: "Введите PIN" };
  const expected = process.env.ADMIN_PIN;
  if (!expected) return { ok: false as const, error: "PIN ещё не настроен" };
  if (!hasDatabase()) return { ok: false as const, error: "База данных ещё не подключена" };
  const db = getDb();
  const key = `admin:${await clientIp()}`;
  const gate = await hitRate(db, key, 5, 15 * 60 * 1000);
  if (!gate.ok) return { ok: false as const, error: "Слишком много попыток. Подождите 15 минут." };
  if (!safeEqual(parsed.data.pin, expected)) return { ok: false as const, error: "Неверный PIN" };
  await clearRate(db, key);
  await setAdminCookie();
  return { ok: true as const };
}

export async function logoutStaffAction() {
  await clearStaffCookie();
}

export async function logoutAdminAction() {
  await clearAdminCookie();
}

export async function checkDuplicateAction(title: string, department: string) {
  const session = await getStaffSession();
  const admin = await getAdminSession();
  if (!session && !admin) return [];
  if (!hasDatabase() || title.trim().length < 4 || department.trim().length < 2) return [];
  return findDuplicates(getDb(), title, department);
}

export async function createRequestAction(input: unknown) {
  const session = await getStaffSession();
  const admin = await requireAdminActor();
  if (!session && !admin) return { ok: false as const, error: "Нужен код доступа", code: "forbidden" as const };
  const parsed = requestInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Проверьте поля", code: "validation" as const };
  }
  if (!hasDatabase()) return { ok: false as const, error: "База данных ещё не подключена" };
  const actor = admin && !session ? { ...admin, name: parsed.data.authorName, department: parsed.data.department, deviceId: await ensureDeviceId() } : staffActor(session!, parsed.data.authorName, parsed.data.department);
  if (!actor.deviceId) actor.deviceId = await ensureDeviceId();
  await setProfileCookie(parsed.data.authorName, parsed.data.department);
  const result = await createRequest(getDb(), parsed.data, actor);
  if (result.ok) revalidatePath("/admin");
  return result;
}

export async function boardAction(filters: BoardFilters) {
  const admin = await requireAdminActor();
  const staff = await getStaffSession();
  if ((!admin && !staff) || !hasDatabase()) return null;
  const db = getDb();
  const app = await getSettings(db);
  const board = await listBoard(db, filters, app);
  return { ...board, settings: app };
}

export async function detailAction(requestId: string) {
  const admin = await requireAdminActor();
  const session = await getStaffSession();
  if (!hasDatabase()) return { ok: false as const, error: "База данных ещё не подключена" };
  if (admin) return getDetail(getDb(), requestId, admin);
  if (!session) return { ok: false as const, error: "Нужен код доступа", code: "forbidden" as const };
  return getDetail(getDb(), requestId, staffActor(session));
}

export async function updateRequestAction(input: unknown) {
  const admin = await requireAdminActor();
  if (!admin) return { ok: false as const, error: "Нужен вход исполнителя", code: "forbidden" as const };
  const parsed = updateRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Проверьте поля", code: "validation" as const };
  return updateRequest(getDb(), parsed.data, admin);
}

export async function moveRequestAction(input: unknown) {
  const admin = await requireAdminActor();
  if (!admin) return { ok: false as const, error: "Нужен вход исполнителя", code: "forbidden" as const };
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Не получилось перенести карточку", code: "validation" as const };
  return moveRequest(getDb(), { ...parsed.data, status: parsed.data.status }, admin);
}

export async function restoreAction(requestId: string) {
  const admin = await requireAdminActor();
  if (!admin) return { ok: false as const, error: "Нужен вход исполнителя", code: "forbidden" as const };
  return restoreRequest(getDb(), requestId, admin);
}

export async function commentAction(input: unknown) {
  const parsed = commentSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Проверьте комментарий" };
  const admin = await requireAdminActor();
  const session = await getStaffSession();
  if (!admin && !session) return { ok: false as const, error: "Нет доступа", code: "forbidden" as const };
  const actor = admin ?? staffActor(session!);
  return addComment(getDb(), parsed.data, actor);
}

export async function supplementAction(requestId: string, text: string) {
  const session = await getStaffSession();
  if (!session) return { ok: false as const, error: "Нужен код доступа", code: "forbidden" as const };
  return supplementRequest(getDb(), requestId, text, staffActor(session));
}

export async function subtaskAction(input: unknown) {
  const admin = await requireAdminActor();
  if (!admin) return { ok: false as const, error: "Нужен вход исполнителя" };
  const parsed = subtaskSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Напишите подзадачу" };
  return addSubtask(getDb(), parsed.data, admin);
}

export async function toggleSubtaskAction(subtaskId: string, done: boolean) {
  const admin = await requireAdminActor();
  if (!admin) return { ok: false as const, error: "Нужен вход исполнителя" };
  return toggleSubtask(getDb(), subtaskId, done, admin);
}

export async function moveSubtaskAction(input: { id: string; beforePosition: string | null; afterPosition: string | null }) {
  const admin = await requireAdminActor();
  if (!admin) return { ok: false as const, error: "Нужен вход исполнителя" };
  return moveSubtask(getDb(), input, admin);
}

export async function removeSubtaskAction(subtaskId: string) {
  const admin = await requireAdminActor();
  if (!admin) return { ok: false as const, error: "Нужен вход исполнителя" };
  return removeSubtask(getDb(), subtaskId, admin);
}

export async function templateAction(requestId: string) {
  const admin = await requireAdminActor();
  if (!admin) return { ok: false as const, error: "Нужен вход исполнителя" };
  return applyTemplate(getDb(), requestId, admin);
}

export async function linkAction(requestId: string, code: string) {
  const admin = await requireAdminActor();
  if (!admin) return { ok: false as const, error: "Нужен вход исполнителя" };
  return linkRequests(getDb(), requestId, code, admin);
}

export async function duplicateAction(requestId: string) {
  const admin = await requireAdminActor();
  if (!admin) return { ok: false as const, error: "Нужен вход исполнителя" };
  const result = await duplicateRequest(getDb(), requestId, admin);
  if (result.ok) revalidatePath("/admin");
  return result;
}

export async function saveSettingsAction(patch: Partial<AppSettings>) {
  const admin = await requireAdminActor();
  if (!admin) return { ok: false as const, error: "Нужен вход исполнителя" };
  const wipLimit = Math.min(20, Math.max(1, Math.round(patch.wipLimit ?? 5)));
  const saved = await saveSettings(getDb(), {
    wipLimit,
    autoReviewOnOpen: patch.autoReviewOnOpen,
    doneWindowDays: patch.doneWindowDays,
  });
  return { ok: true as const, data: saved };
}

export async function myRequestsAction() {
  const session = await getStaffSession();
  if (!session || !hasDatabase()) return [];
  return listMine(getDb(), staffActor(session));
}
