import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";

import {
  attachments,
  comments,
  events,
  rateLimits,
  requestLinks,
  requestTags,
  requests,
  settings,
  subtasks,
  tags,
} from "@/db/schema";
import type { Database } from "@/db";
import { canViewRequest, type Viewer } from "@/lib/access";
import {
  DEFAULT_TEMPLATES,
  DEFAULT_WIP,
  DONE_WINDOW_DAYS,
  type RequestType,
  type Status,
  type Urgency,
} from "@/lib/constants";
import { ageDays, daysBetween, dueTone, formatCode, parseCode, todayInMinsk } from "@/lib/format";
import { notify } from "@/lib/notify";
import { positionAtStart, positionBetween, safePosition } from "@/lib/position";
import { titlesSimilar } from "@/lib/similarity";
import { hoursBetween, median, average } from "@/lib/stats";
import type {
  ActionFailure,
  ActionResult,
  AppSettings,
  BoardCard,
  BoardFilters,
  RequestDetail,
} from "@/lib/types";
import type { RequestInput } from "@/lib/validators";

export type Actor = {
  role: "admin" | "staff";
  name: string;
  deviceId: string;
  department?: string | null;
};

function id() {
  return crypto.randomUUID();
}

function fail(error: string, code?: ActionFailure["code"], extra: Partial<ActionFailure> = {}): ActionFailure {
  return { ok: false, error, code, ...extra };
}

async function logEvent(
  db: Database,
  requestId: string,
  kind: string,
  actor: string,
  payload: Record<string, unknown>,
) {
  await db.insert(events).values({ id: id(), requestId, kind, actor, payload });
}

export async function hitRate(
  db: Database,
  key: string,
  limit: number,
  windowMs: number,
) {
  const now = new Date();
  const rows = await db.select().from(rateLimits).where(eq(rateLimits.key, key));
  const current = rows[0];
  if (!current || current.resetAt.getTime() <= now.getTime()) {
    await db
      .insert(rateLimits)
      .values({ key, count: 1, resetAt: new Date(now.getTime() + windowMs) })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: { count: 1, resetAt: new Date(now.getTime() + windowMs) },
      });
    return { ok: true as const };
  }
  if (current.count >= limit) return { ok: false as const, retryAt: current.resetAt };
  await db
    .update(rateLimits)
    .set({ count: current.count + 1 })
    .where(eq(rateLimits.key, key));
  return { ok: true as const };
}

export async function clearRate(db: Database, key: string) {
  await db.delete(rateLimits).where(eq(rateLimits.key, key));
}

export async function getSettings(db: Database): Promise<AppSettings> {
  const rows = await db.select().from(settings).where(eq(settings.key, "app"));
  const value = (rows[0]?.value ?? {}) as Partial<AppSettings>;
  return {
    wipLimit: typeof value.wipLimit === "number" ? value.wipLimit : DEFAULT_WIP,
    autoReviewOnOpen: value.autoReviewOnOpen !== false,
    doneWindowDays: value.doneWindowDays ?? DONE_WINDOW_DAYS,
    templates: { ...DEFAULT_TEMPLATES, ...(value.templates ?? {}) },
  };
}

export async function saveSettings(db: Database, patch: Partial<AppSettings>) {
  const current = await getSettings(db);
  const next = { ...current, ...patch, templates: { ...current.templates, ...(patch.templates ?? {}) } };
  await db
    .insert(settings)
    .values({ key: "app", value: next })
    .onConflictDoUpdate({ target: settings.key, set: { value: next } });
  return next;
}

async function nextNumber(db: Database) {
  const rows = await db
    .select({ value: sql<number>`coalesce(max(${requests.number}), 0)` })
    .from(requests);
  return Number(rows[0]?.value ?? 0) + 1;
}

async function countsFor(db: Database, ids: string[]) {
  const empty = {
    subtasks: new Map<string, { done: number; total: number }>(),
    comments: new Map<string, number>(),
    unread: new Map<string, number>(),
    files: new Map<string, number>(),
    tags: new Map<string, string[]>(),
  };
  if (!ids.length) return empty;
  const [subRows, commentRows, fileRows, tagRows] = await Promise.all([
    db
      .select({
        requestId: subtasks.requestId,
        done: sql<number>`count(*) filter (where ${subtasks.done})`.mapWith(Number),
        total: sql<number>`count(*)`.mapWith(Number),
      })
      .from(subtasks)
      .where(and(inArray(subtasks.requestId, ids), isNull(subtasks.deletedAt)))
      .groupBy(subtasks.requestId),
    db
      .select({
        requestId: comments.requestId,
        total: sql<number>`count(*)`.mapWith(Number),
        unread: sql<number>`count(*) filter (where ${comments.authorRole} = 'staff' and ${comments.seenByAdmin} = false)`.mapWith(
          Number,
        ),
      })
      .from(comments)
      .where(and(inArray(comments.requestId, ids), isNull(comments.deletedAt)))
      .groupBy(comments.requestId),
    db
      .select({
        requestId: attachments.requestId,
        total: sql<number>`count(*)`.mapWith(Number),
      })
      .from(attachments)
      .where(and(inArray(attachments.requestId, ids), isNull(attachments.deletedAt)))
      .groupBy(attachments.requestId),
    db
      .select({ requestId: requestTags.requestId, name: tags.name })
      .from(requestTags)
      .innerJoin(tags, eq(tags.id, requestTags.tagId))
      .where(and(inArray(requestTags.requestId, ids), isNull(tags.deletedAt))),
  ]);
  for (const row of subRows) empty.subtasks.set(row.requestId, { done: row.done, total: row.total });
  for (const row of commentRows) {
    empty.comments.set(row.requestId, row.total);
    empty.unread.set(row.requestId, row.unread);
  }
  for (const row of fileRows) empty.files.set(row.requestId, row.total);
  for (const row of tagRows) {
    const list = empty.tags.get(row.requestId) ?? [];
    list.push(row.name);
    empty.tags.set(row.requestId, list);
  }
  return empty;
}

function toCard(
  row: typeof requests.$inferSelect,
  extra: Awaited<ReturnType<typeof countsFor>>,
): BoardCard {
  const sub = extra.subtasks.get(row.id) ?? { done: 0, total: 0 };
  return {
    id: row.id,
    number: row.number,
    code: formatCode(row.number),
    title: row.title,
    authorName: row.authorName,
    department: row.department,
    urgency: row.urgency as Urgency,
    type: row.type as RequestType,
    status: row.status as Status,
    dueDate: row.dueDate,
    position: row.position,
    priority: row.priority,
    subtaskDone: sub.done,
    subtaskTotal: sub.total,
    attachmentCount: extra.files.get(row.id) ?? 0,
    commentCount: extra.comments.get(row.id) ?? 0,
    unreadReplies: extra.unread.get(row.id) ?? 0,
    isNew: !row.adminOpenedAt,
    statusChangedAt: row.statusChangedAt.toISOString(),
    ageDays: ageDays(row.statusChangedAt),
    version: row.version,
    tags: extra.tags.get(row.id) ?? [],
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listBoard(db: Database, filters: BoardFilters, app: AppSettings) {
  const conditions = [];
  if (filters.department) conditions.push(eq(requests.department, filters.department));
  if (filters.urgency) conditions.push(eq(requests.urgency, filters.urgency));
  if (filters.type) conditions.push(eq(requests.type, filters.type));
  if (filters.q.trim()) {
    const like = `%${filters.q.trim()}%`;
    const number = parseCode(filters.q);
    const textMatch = or(
      ilike(requests.title, like),
      ilike(requests.description, like),
      ilike(requests.effect, like),
      ilike(requests.authorName, like),
    );
    conditions.push(number ? or(textMatch, eq(requests.number, number))! : textMatch!);
  }
  if (filters.tag) {
    conditions.push(
      sql`exists (
        select 1 from request_tags rt
        join tags t on t.id = rt.tag_id
        where rt.request_id = ${requests.id}
          and lower(t.name) = ${filters.tag.toLowerCase()}
          and t.deleted_at is null
      )`,
    );
  }
  const rows = await db
    .select()
    .from(requests)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(requests.position));
  const extra = await countsFor(
    db,
    rows.map((row) => row.id),
  );
  const today = todayInMinsk();
  const cards = rows.map((row) => toCard(row, extra)).filter((card) => {
    if (filters.due === "none") return !card.dueDate;
    if (filters.due === "overdue") return dueTone(card.dueDate, card.status, today) === "overdue";
    if (filters.due === "soon") return dueTone(card.dueDate, card.status, today) === "soon";
    return true;
  });
  const cutoff = Date.now() - app.doneWindowDays * 86_400_000;
  const visible = cards.filter((card) => {
    if (card.status !== "done" || filters.archive) return true;
    return new Date(card.statusChangedAt).getTime() >= cutoff;
  });
  const archiveCount = cards.filter(
    (card) => card.status === "done" && new Date(card.statusChangedAt).getTime() < cutoff,
  ).length;
  const sorted = [...visible].sort((a, b) => {
    if (filters.sort === "priority") return a.priority - b.priority || a.position.localeCompare(b.position);
    if (filters.sort === "due") {
      if (!a.dueDate && !b.dueDate) return a.position.localeCompare(b.position);
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (filters.sort === "age") return b.ageDays - a.ageDays;
    return a.position.localeCompare(b.position);
  });
  const departments = [...new Set(rows.map((row) => row.department))].sort((a, b) => a.localeCompare(b, "ru"));
  const tagNames = [...new Set(cards.flatMap((card) => card.tags))].sort((a, b) => a.localeCompare(b, "ru"));
  return { cards: sorted, archiveCount, departments, tags: tagNames };
}

async function loadRow(db: Database, requestId: string) {
  const rows = await db.select().from(requests).where(eq(requests.id, requestId));
  return rows[0] ?? null;
}

function viewerFrom(actor: Actor): Viewer {
  return {
    role: actor.role,
    deviceId: actor.deviceId,
    name: actor.name,
    department: actor.department,
  };
}

export async function getDetail(
  db: Database,
  requestId: string,
  actor: Actor,
  options?: { anyStaff?: boolean },
): Promise<ActionResult<RequestDetail>> {
  const row = await loadRow(db, requestId);
  const allowed = Boolean(row) && (canViewRequest(row!, viewerFrom(actor)) || (options?.anyStaff === true && actor.role === "staff"));
  if (!row || !allowed) return fail("Заявка не найдена", "forbidden");
  if (actor.role === "admin") {
    await db
      .update(comments)
      .set({ seenByAdmin: true })
      .where(and(eq(comments.requestId, requestId), eq(comments.authorRole, "staff")));
    const settingsRow = await getSettings(db);
    if (!row.adminOpenedAt || (row.status === "new" && settingsRow.autoReviewOnOpen)) {
      const now = new Date();
      const becomeReviewed = row.status === "new" && settingsRow.autoReviewOnOpen;
      await db
        .update(requests)
        .set({
          adminOpenedAt: row.adminOpenedAt ?? now,
          status: becomeReviewed ? "reviewed" : row.status,
          statusChangedAt: becomeReviewed ? now : row.statusChangedAt,
          version: sql`${requests.version} + 1`,
          updatedAt: now,
        })
        .where(eq(requests.id, requestId));
      if (becomeReviewed) {
        await logEvent(db, requestId, "status", actor.name, { from: "new", to: "reviewed", auto: true });
      }
    }
  }
  const fresh = await loadRow(db, requestId);
  if (!fresh) return fail("Заявка не найдена", "forbidden");
  const extra = await countsFor(db, [requestId]);
  const [taskRows, commentRows, fileRows, eventRows, linkRows] = await Promise.all([
    db
      .select()
      .from(subtasks)
      .where(and(eq(subtasks.requestId, requestId), isNull(subtasks.deletedAt)))
      .orderBy(asc(subtasks.position)),
    db
      .select()
      .from(comments)
      .where(
        and(
          eq(comments.requestId, requestId),
          isNull(comments.deletedAt),
          actor.role === "admin" ? undefined : eq(comments.internal, false),
        ),
      )
      .orderBy(asc(comments.createdAt)),
    db
      .select()
      .from(attachments)
      .where(and(eq(attachments.requestId, requestId), isNull(attachments.deletedAt)))
      .orderBy(desc(attachments.createdAt)),
    db.select().from(events).where(eq(events.requestId, requestId)).orderBy(desc(events.createdAt)),
    db
      .select()
      .from(requestLinks)
      .where(
        and(
          isNull(requestLinks.deletedAt),
          or(eq(requestLinks.sourceId, requestId), eq(requestLinks.targetId, requestId)),
        ),
      ),
  ]);
  const linkedIds = linkRows.map((link) => (link.sourceId === requestId ? link.targetId : link.sourceId));
  const linkedRows = linkedIds.length
    ? await db.select().from(requests).where(inArray(requests.id, linkedIds))
    : [];
  const card = toCard(fresh, extra);
  return {
    ok: true,
    data: {
      ...card,
      description: fresh.description,
      effect: fresh.effect,
      links: fresh.links,
      result: fresh.result,
      effortHours: fresh.effortHours,
      plannedDate: fresh.plannedDate,
      actualDate: fresh.actualDate,
      deleteReason: fresh.deleteReason,
      previousStatus: (fresh.previousStatus as Status | null) ?? null,
      subtasks: taskRows.map((task) => ({
        id: task.id,
        title: task.title,
        done: task.done,
        dueDate: task.dueDate,
        position: task.position,
      })),
      comments: commentRows.map((comment) => ({
        id: comment.id,
        body: comment.body,
        internal: comment.internal,
        authorRole: comment.authorRole as "admin" | "staff",
        authorName: comment.authorName,
        createdAt: comment.createdAt.toISOString(),
      })),
      attachments: fileRows.map((file) => ({
        id: file.id,
        filename: file.filename,
        mime: file.mime,
        size: file.size,
        createdAt: file.createdAt.toISOString(),
      })),
      events: eventRows.map((event) => ({
        id: event.id,
        kind: event.kind,
        payload: event.payload,
        actor: event.actor,
        createdAt: event.createdAt.toISOString(),
      })),
      linked: linkedRows.map((item) => ({
        id: item.id,
        code: formatCode(item.number),
        title: item.title,
      })),
    },
  };
}

export async function findDuplicates(db: Database, title: string, department: string) {
  const rows = await db
    .select({ number: requests.number, title: requests.title, status: requests.status })
    .from(requests)
    .where(and(eq(requests.department, department), sql`${requests.status} not in ('done', 'deleted')`));
  return rows
    .filter((row) => titlesSimilar(title, row.title))
    .map((row) => ({ code: formatCode(row.number), title: row.title }));
}

export async function createRequest(
  db: Database,
  input: RequestInput,
  actor: Actor,
): Promise<ActionResult<{ id: string; code: string }>> {
  const limited = await hitRate(db, `create:${actor.deviceId || actor.name}`, 8, 10 * 60 * 1000);
  if (!limited.ok) return fail("Слишком много заявок за короткое время. Подождите немного.", "validation");
  const duplicates = await findDuplicates(db, input.title, input.department);
  if (duplicates.length && !input.ignoreDuplicate) {
    return fail("Похожая заявка уже есть", "duplicate", { duplicates });
  }
  const requestId = id();
  const number = await nextNumber(db);
  const first = await db
    .select({ position: requests.position })
    .from(requests)
    .where(eq(requests.status, "new"))
    .orderBy(asc(requests.position))
    .limit(1);
  const now = new Date();
  await db.insert(requests).values({
    id: requestId,
    number,
    title: input.title,
    description: input.description,
    effect: input.effect || null,
    department: input.department,
    authorName: input.authorName,
    deviceId: actor.deviceId,
    dueDate: input.dueDate || null,
    urgency: input.urgency,
    type: input.type,
    links: input.links || null,
    status: "new",
    position: positionAtStart(first[0]?.position ?? null),
    statusChangedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  await logEvent(db, requestId, "created", actor.name, { code: formatCode(number) });
  await notify("request.created", {
    code: formatCode(number),
    title: input.title,
    department: input.department,
    author: input.authorName,
    urgency: input.urgency,
  });
  return { ok: true, data: { id: requestId, code: formatCode(number) } };
}

export async function updateRequest(
  db: Database,
  patch: {
    id: string;
    version: number;
    title?: string;
    description?: string;
    effect?: string | null;
    department?: string;
    authorName?: string;
    dueDate?: string | null;
    urgency?: string;
    type?: string;
    links?: string | null;
    result?: string | null;
    priority?: number;
    effortHours?: number | null;
    plannedDate?: string | null;
    actualDate?: string | null;
    tags?: string[];
  },
  actor: Actor,
): Promise<ActionResult<{ version: number }>> {
  if (actor.role !== "admin") return fail("Недостаточно прав", "forbidden");
  const current = await loadRow(db, patch.id);
  if (!current) return fail("Заявка не найдена", "forbidden");
  const updated = await db
    .update(requests)
    .set({
      title: patch.title ?? current.title,
      description: patch.description ?? current.description,
      effect: patch.effect === undefined ? current.effect : patch.effect,
      department: patch.department ?? current.department,
      authorName: patch.authorName ?? current.authorName,
      dueDate: patch.dueDate === undefined ? current.dueDate : patch.dueDate,
      urgency: patch.urgency ?? current.urgency,
      type: patch.type ?? current.type,
      links: patch.links === undefined ? current.links : patch.links,
      result: patch.result === undefined ? current.result : patch.result,
      priority: patch.priority ?? current.priority,
      effortHours: patch.effortHours === undefined ? current.effortHours : patch.effortHours,
      plannedDate: patch.plannedDate === undefined ? current.plannedDate : patch.plannedDate,
      actualDate: patch.actualDate === undefined ? current.actualDate : patch.actualDate,
      version: sql`${requests.version} + 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(requests.id, patch.id), eq(requests.version, patch.version)))
    .returning({ version: requests.version });
  if (!updated.length) {
    return fail("Эту заявку уже изменили. Обновите карточку и повторите.", "conflict");
  }
  if (patch.tags) await replaceTags(db, patch.id, patch.tags);
  await logEvent(db, patch.id, "updated", actor.name, {
    fields: Object.keys(patch).filter((key) => key !== "id" && key !== "version"),
  });
  return { ok: true, data: { version: updated[0].version } };
}

async function replaceTags(db: Database, requestId: string, names: string[]) {
  const unique = [...new Set(names.map((name) => name.trim()).filter(Boolean))];
  await db.delete(requestTags).where(eq(requestTags.requestId, requestId));
  for (const name of unique) {
    const existing = await db.select().from(tags).where(sql`lower(${tags.name}) = ${name.toLowerCase()}`);
    let tagId = existing[0]?.id;
    if (!tagId) {
      tagId = id();
      await db.insert(tags).values({ id: tagId, name });
    } else if (existing[0].deletedAt) {
      await db.update(tags).set({ deletedAt: null, name }).where(eq(tags.id, tagId));
    }
    await db.insert(requestTags).values({ requestId, tagId }).onConflictDoNothing();
  }
}

export async function moveRequest(
  db: Database,
  input: {
    id: string;
    version: number;
    status: Status;
    beforePosition: string | null;
    afterPosition: string | null;
    confirmWip?: boolean;
    confirmDone?: boolean;
    reason?: string;
  },
  actor: Actor,
): Promise<ActionResult<{ version: number; status: Status }>> {
  if (actor.role !== "admin") return fail("Недостаточно прав", "forbidden");
  const current = await loadRow(db, input.id);
  if (!current) return fail("Заявка не найдена", "forbidden");
  const app = await getSettings(db);
  if (input.status === "in_progress" && current.status !== "in_progress" && !input.confirmWip) {
    const open = await db
      .select({ value: sql<number>`count(*)`.mapWith(Number) })
      .from(requests)
      .where(and(eq(requests.status, "in_progress"), isNull(requests.deletedAt)));
    if (Number(open[0]?.value ?? 0) >= app.wipLimit) {
      return fail("Лимит колонки «В процессе» уже набран", "wip", {
        wip: { count: Number(open[0]?.value ?? 0), limit: app.wipLimit },
      });
    }
  }
  if (input.status === "done" && !input.confirmDone) {
    const openTasks = await db
      .select({ value: sql<number>`count(*)`.mapWith(Number) })
      .from(subtasks)
      .where(and(eq(subtasks.requestId, input.id), eq(subtasks.done, false), isNull(subtasks.deletedAt)));
    const warnings: string[] = [];
    if (!current.result?.trim() && input.status === "done") warnings.push("Нет поля «результат»");
    if (Number(openTasks[0]?.value ?? 0) > 0) warnings.push("Есть незакрытые подзадачи");
    if (warnings.length) return fail(warnings.join(". "), "done", { warnings });
  }
  if (input.status === "deleted" && !input.reason?.trim()) {
    return fail("Напишите причину удаления", "reason");
  }
  const now = new Date();
  const statusChanged = current.status !== input.status;
  const updated = await db
    .update(requests)
    .set({
      status: input.status,
      position: safePosition(input.beforePosition, input.afterPosition),
      statusChangedAt: statusChanged ? now : current.statusChangedAt,
      previousStatus: input.status === "deleted" ? current.status : current.previousStatus,
      deleteReason: input.status === "deleted" ? input.reason!.trim() : current.deleteReason,
      deletedAt: input.status === "deleted" ? now : input.status === current.status ? current.deletedAt : null,
      actualDate:
        input.status === "done" && !current.actualDate ? todayInMinsk(now) : current.actualDate,
      version: sql`${requests.version} + 1`,
      updatedAt: now,
    })
    .where(and(eq(requests.id, input.id), eq(requests.version, input.version)))
    .returning({ version: requests.version });
  if (!updated.length) return fail("Эту заявку уже изменили. Обновите доску и повторите.", "conflict");
  if (statusChanged) {
    await logEvent(db, input.id, "status", actor.name, {
      from: current.status,
      to: input.status,
      reason: input.reason ?? null,
    });
  }
  return { ok: true, data: { version: updated[0].version, status: input.status } };
}

export async function restoreRequest(db: Database, requestId: string, actor: Actor) {
  if (actor.role !== "admin") return fail("Недостаточно прав", "forbidden");
  const current = await loadRow(db, requestId);
  if (!current) return fail("Заявка не найдена", "forbidden");
  const status = (current.previousStatus as Status | null) ?? "reviewed";
  const target = status === "deleted" ? "reviewed" : status;
  const first = await db
    .select({ position: requests.position })
    .from(requests)
    .where(eq(requests.status, target))
    .orderBy(asc(requests.position))
    .limit(1);
  const now = new Date();
  await db
    .update(requests)
    .set({
      status: target,
      deletedAt: null,
      deleteReason: null,
      previousStatus: null,
      position: positionAtStart(first[0]?.position ?? null),
      statusChangedAt: now,
      version: sql`${requests.version} + 1`,
      updatedAt: now,
    })
    .where(eq(requests.id, requestId));
  await logEvent(db, requestId, "restored", actor.name, { to: target });
  return { ok: true as const, data: { status: target } };
}

export async function addComment(
  db: Database,
  input: { requestId: string; body: string; internal?: boolean },
  actor: Actor,
) {
  const row = await loadRow(db, input.requestId);
  if (!row || !canViewRequest(row, viewerFrom(actor))) return fail("Заявка не найдена", "forbidden");
  if (actor.role === "staff" && (row.status === "done" || row.status === "deleted")) {
    return fail("В этой заявке уже нельзя писать", "validation");
  }
  const internal = actor.role === "admin" && Boolean(input.internal);
  await db.insert(comments).values({
    id: id(),
    requestId: input.requestId,
    body: input.body,
    internal,
    authorRole: actor.role,
    authorName: actor.name,
    seenByAdmin: actor.role === "admin",
  });
  await logEvent(db, input.requestId, "comment", actor.name, { internal });
  if (actor.role === "staff") {
    await notify("request.comment", {
      code: formatCode(row.number),
      title: row.title,
      author: actor.name,
    });
  }
  return { ok: true as const };
}

export async function supplementRequest(
  db: Database,
  requestId: string,
  text: string,
  actor: Actor,
) {
  const row = await loadRow(db, requestId);
  if (!row || !canViewRequest(row, viewerFrom(actor))) return fail("Заявка не найдена", "forbidden");
  if (row.status === "done" || row.status === "deleted") {
    return fail("Выполненную заявку уже нельзя дополнять", "validation");
  }
  const addition = text.trim();
  if (addition.length < 2) return fail("Допишите, что изменилось", "validation");
  await db
    .update(requests)
    .set({
      description: `${row.description}\n\nДополнение:\n${addition}`,
      version: sql`${requests.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(requests.id, requestId));
  await logEvent(db, requestId, "supplemented", actor.name, {});
  return { ok: true as const };
}

export async function addSubtask(
  db: Database,
  input: { requestId: string; title: string; dueDate?: string },
  actor: Actor,
) {
  if (actor.role !== "admin") return fail("Недостаточно прав", "forbidden");
  const last = await db
    .select({ position: subtasks.position })
    .from(subtasks)
    .where(and(eq(subtasks.requestId, input.requestId), isNull(subtasks.deletedAt)))
    .orderBy(desc(subtasks.position))
    .limit(1);
  await db.insert(subtasks).values({
    id: id(),
    requestId: input.requestId,
    title: input.title,
    dueDate: input.dueDate || null,
    position: positionBetween(last[0]?.position ?? null, null),
  });
  return { ok: true as const };
}

export async function toggleSubtask(db: Database, subtaskId: string, done: boolean, actor: Actor) {
  if (actor.role !== "admin") return fail("Недостаточно прав", "forbidden");
  await db.update(subtasks).set({ done }).where(eq(subtasks.id, subtaskId));
  return { ok: true as const };
}

export async function moveSubtask(
  db: Database,
  input: { id: string; beforePosition: string | null; afterPosition: string | null },
  actor: Actor,
) {
  if (actor.role !== "admin") return fail("Недостаточно прав", "forbidden");
  await db
    .update(subtasks)
    .set({ position: positionBetween(input.beforePosition, input.afterPosition) })
    .where(eq(subtasks.id, input.id));
  return { ok: true as const };
}

export async function removeSubtask(db: Database, subtaskId: string, actor: Actor) {
  if (actor.role !== "admin") return fail("Недостаточно прав", "forbidden");
  await db.update(subtasks).set({ deletedAt: new Date() }).where(eq(subtasks.id, subtaskId));
  return { ok: true as const };
}

export async function applyTemplate(db: Database, requestId: string, actor: Actor) {
  if (actor.role !== "admin") return fail("Недостаточно прав", "forbidden");
  const row = await loadRow(db, requestId);
  if (!row) return fail("Заявка не найдена", "forbidden");
  const app = await getSettings(db);
  const template = app.templates[row.type as RequestType] ?? [];
  const existing = await db
    .select({ title: subtasks.title, position: subtasks.position })
    .from(subtasks)
    .where(and(eq(subtasks.requestId, requestId), isNull(subtasks.deletedAt)));
  const have = new Set(existing.map((item) => item.title.trim().toLowerCase()));
  let last = existing.map((item) => item.position).sort((a, b) => a.localeCompare(b)).at(-1) ?? null;
  for (const title of template) {
    if (have.has(title.toLowerCase())) continue;
    const position = positionBetween(last, null);
    last = position;
    await db.insert(subtasks).values({ id: id(), requestId, title, position });
  }
  return { ok: true as const };
}

export async function addAttachment(
  db: Database,
  input: { requestId: string; pathname: string; filename: string; mime: string; size: number },
  actor: Actor,
) {
  const row = await loadRow(db, input.requestId);
  if (!row || !canViewRequest(row, viewerFrom(actor))) return fail("Заявка не найдена", "forbidden");
  if (actor.role === "staff" && (row.status === "done" || row.status === "deleted")) {
    return fail("К выполненной заявке нельзя прикладывать файлы", "validation");
  }
  const attachmentId = id();
  await db.insert(attachments).values({ id: attachmentId, ...input });
  await logEvent(db, input.requestId, "attachment", actor.name, { filename: input.filename });
  return { ok: true as const, data: { id: attachmentId } };
}

export async function getAttachment(db: Database, attachmentId: string, actor: Actor) {
  const rows = await db.select().from(attachments).where(eq(attachments.id, attachmentId));
  const file = rows[0];
  if (!file || file.deletedAt) return null;
  const row = await loadRow(db, file.requestId);
  if (!row || !canViewRequest(row, viewerFrom(actor))) return null;
  return file;
}

export async function linkRequests(db: Database, sourceId: string, code: string, actor: Actor) {
  if (actor.role !== "admin") return fail("Недостаточно прав", "forbidden");
  const number = parseCode(code);
  if (!number) return fail("Номер выглядит как ФЗ-0001", "validation");
  const target = await db.select().from(requests).where(eq(requests.number, number));
  if (!target[0]) return fail("Такой заявки нет", "validation");
  if (target[0].id === sourceId) return fail("Нельзя связать заявку саму с собой", "validation");
  const existing = await db
    .select()
    .from(requestLinks)
    .where(
      and(
        isNull(requestLinks.deletedAt),
        or(
          and(eq(requestLinks.sourceId, sourceId), eq(requestLinks.targetId, target[0].id)),
          and(eq(requestLinks.sourceId, target[0].id), eq(requestLinks.targetId, sourceId)),
        ),
      ),
    );
  if (!existing.length) {
    await db.insert(requestLinks).values({ id: id(), sourceId, targetId: target[0].id });
  }
  await logEvent(db, sourceId, "link", actor.name, { code: formatCode(number) });
  return { ok: true as const };
}

export async function duplicateRequest(db: Database, requestId: string, actor: Actor) {
  if (actor.role !== "admin") return fail("Недостаточно прав", "forbidden");
  const row = await loadRow(db, requestId);
  if (!row) return fail("Заявка не найдена", "forbidden");
  const created = await createRequest(
    db,
    {
      title: `Копия: ${row.title}`.slice(0, 200),
      description: row.description,
      effect: row.effect ?? "",
      department: row.department,
      authorName: row.authorName,
      dueDate: row.dueDate ?? "",
      urgency: row.urgency,
      type: row.type,
      links: row.links ?? "",
      ignoreDuplicate: true,
    },
    { ...actor, deviceId: row.deviceId, department: row.department },
  );
  if (!created.ok) return created;
  const copy = await db.select().from(requests).where(eq(requests.number, parseCode(created.data.code)!));
  const tasks = await db
    .select()
    .from(subtasks)
    .where(and(eq(subtasks.requestId, requestId), isNull(subtasks.deletedAt)));
  for (const task of tasks) {
    await db.insert(subtasks).values({
      id: id(),
      requestId: copy[0].id,
      title: task.title,
      dueDate: task.dueDate,
      position: task.position,
    });
  }
  await logEvent(db, requestId, "duplicated", actor.name, { code: created.data.code });
  return created;
}

export async function listMine(db: Database, actor: Actor) {
  const rows = await db.select().from(requests).orderBy(desc(requests.createdAt));
  const own = rows.filter((row) => canViewRequest(row, viewerFrom(actor)));
  const extra = await countsFor(
    db,
    own.map((row) => row.id),
  );
  const commentRows = own.length
    ? await db
        .select()
        .from(comments)
        .where(
          and(
            inArray(
              comments.requestId,
              own.map((row) => row.id),
            ),
            eq(comments.internal, false),
            isNull(comments.deletedAt),
          ),
        )
        .orderBy(desc(comments.createdAt))
    : [];
  return own.map((row) => ({
    ...toCard(row, extra),
    description: row.description,
    lastComment: commentRows.find((comment) => comment.requestId === row.id)?.body ?? null,
  }));
}

export async function statsReport(db: Database, from: string, to: string) {
  const rows = await db.select().from(requests);
  const start = new Date(`${from}T00:00:00+03:00`);
  const end = new Date(`${to}T23:59:59+03:00`);
  const inPeriod = rows.filter((row) => row.createdAt >= start && row.createdAt <= end);
  const countBy = (key: "status" | "department" | "type") => {
    const map = new Map<string, number>();
    for (const row of inPeriod) map.set(row[key], (map.get(row[key]) ?? 0) + 1);
    return [...map.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  };
  const eventRows = await db.select().from(events).where(eq(events.kind, "status"));
  const doneAt = new Map<string, Date>();
  const reviewedAt = new Map<string, Date>();
  for (const event of eventRows) {
    const toStatus = event.payload.to;
    if (toStatus === "done" && !doneAt.has(event.requestId)) doneAt.set(event.requestId, event.createdAt);
    if (toStatus === "reviewed" && !reviewedAt.has(event.requestId)) {
      reviewedAt.set(event.requestId, event.createdAt);
    }
  }
  const cycle: number[] = [];
  const reaction: number[] = [];
  for (const row of inPeriod) {
    const finished = doneAt.get(row.id);
    if (finished) cycle.push(hoursBetween(row.createdAt, finished));
    const seen = row.adminOpenedAt ?? reviewedAt.get(row.id);
    if (seen) reaction.push(hoursBetween(row.createdAt, seen));
  }
  const today = todayInMinsk();
  const overdue = rows
    .filter((row) => row.status !== "done" && row.status !== "deleted" && row.dueDate && row.dueDate < today)
    .map((row) => ({ code: formatCode(row.number), title: row.title, dueDate: row.dueDate, department: row.department }));
  const oldest = rows
    .filter((row) => row.status !== "done" && row.status !== "deleted")
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .slice(0, 8)
    .map((row) => ({
      code: formatCode(row.number),
      title: row.title,
      status: row.status,
      ageDays: ageDays(row.createdAt),
    }));
  const weeks = new Map<string, number>();
  for (const row of inPeriod) {
    const day = todayInMinsk(row.createdAt);
    const stamp = new Date(`${day}T12:00:00Z`);
    const weekday = stamp.getUTCDay() || 7;
    stamp.setUTCDate(stamp.getUTCDate() - weekday + 1);
    const key = stamp.toISOString().slice(0, 10);
    weeks.set(key, (weeks.get(key) ?? 0) + 1);
  }
  return {
    total: inPeriod.length,
    byStatus: countBy("status"),
    byDepartment: countBy("department"),
    byType: countBy("type"),
    cycleAvg: average(cycle),
    cycleMedian: median(cycle),
    reactionAvg: average(reaction),
    reactionMedian: median(reaction),
    overdue,
    oldest,
    weeks: [...weeks.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([week, count]) => ({ week, count })),
  };
}

export async function exportBundle(db: Database) {
  const [requestRows, taskRows, commentRows, fileRows, eventRows, tagRows, linkRows, settingRows] =
    await Promise.all([
      db.select().from(requests),
      db.select().from(subtasks),
      db.select().from(comments),
      db.select().from(attachments),
      db.select().from(events),
      db.select().from(tags),
      db.select().from(requestLinks),
      db.select().from(settings),
    ]);
  return {
    exportedAt: new Date().toISOString(),
    requests: requestRows,
    subtasks: taskRows,
    comments: commentRows,
    attachments: fileRows,
    events: eventRows,
    tags: tagRows,
    links: linkRows,
    settings: settingRows,
  };
}

export function requestsToCsv(
  rows: {
    number: number;
    title: string;
    status: string;
    department: string;
    authorName: string;
    urgency: string;
    type: string;
    dueDate: string | null;
    createdAt: Date;
    result: string | null;
  }[],
) {
  const header = ["Номер", "Название", "Статус", "Отдел", "Автор", "Срочность", "Тип", "Срок", "Создана", "Результат"];
  const lines = rows.map((row) =>
    [
      formatCode(row.number),
      row.title,
      row.status,
      row.department,
      row.authorName,
      row.urgency,
      row.type,
      row.dueDate ?? "",
      row.createdAt.toISOString(),
      row.result ?? "",
    ]
      .map((value) => `"${String(value).replaceAll('"', '""')}"`)
      .join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

export { daysBetween };
