import { cookies } from "next/headers";

import { newId, readToken, signToken } from "@/lib/auth-token";

const STAFF = "faza_staff";
const ADMIN = "faza_admin";
const DEVICE = "faza_device";
const PROFILE = "faza_profile";

const STAFF_AGE = 60 * 60 * 24 * 30;
const ADMIN_AGE = 60 * 60 * 12;
const DEVICE_AGE = 60 * 60 * 24 * 400;

function options(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export type StaffSession = { deviceId: string; name: string | null; department: string | null };
export type AdminSession = { name: string };

export async function getDeviceId() {
  const jar = await cookies();
  const current = readToken<{ did: string; exp: number }>(jar.get(DEVICE)?.value);
  return current?.did ?? null;
}

export async function ensureDeviceId() {
  const existing = await getDeviceId();
  if (existing) return existing;
  const did = newId();
  const jar = await cookies();
  jar.set(DEVICE, signToken({ did }, DEVICE_AGE), options(DEVICE_AGE));
  return did;
}

export async function getStaffSession(): Promise<StaffSession | null> {
  const jar = await cookies();
  const staff = readToken<{ role: string; exp: number }>(jar.get(STAFF)?.value);
  if (!staff || staff.role !== "staff") return null;
  const device = readToken<{ did: string; exp: number }>(jar.get(DEVICE)?.value);
  const profile = readToken<{ name?: string; department?: string; exp: number }>(
    jar.get(PROFILE)?.value,
  );
  return {
    deviceId: device?.did ?? "",
    name: profile?.name ?? null,
    department: profile?.department ?? null,
  };
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const jar = await cookies();
  const admin = readToken<{ role: string; exp: number }>(jar.get(ADMIN)?.value);
  if (!admin || admin.role !== "admin") return null;
  return { name: "Исполнитель" };
}

export async function setStaffCookie() {
  const jar = await cookies();
  jar.set(STAFF, signToken({ role: "staff" }, STAFF_AGE), options(STAFF_AGE));
}

export async function setProfileCookie(name: string, department: string) {
  const jar = await cookies();
  jar.set(PROFILE, signToken({ name, department }, STAFF_AGE), options(STAFF_AGE));
}

export async function setAdminCookie() {
  const jar = await cookies();
  jar.set(ADMIN, signToken({ role: "admin" }, ADMIN_AGE), options(ADMIN_AGE));
}

export async function clearStaffCookie() {
  const jar = await cookies();
  jar.set(STAFF, "", { ...options(0), maxAge: 0 });
}

export async function clearAdminCookie() {
  const jar = await cookies();
  jar.set(ADMIN, "", { ...options(0), maxAge: 0 });
}

export function adminCookieName() {
  return ADMIN;
}
