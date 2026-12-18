import { formatInTimeZone } from "date-fns-tz";

import type { Status } from "@/lib/constants";

export const TZ = "Europe/Minsk";

export function formatCode(number: number) {
  return `ФЗ-${String(number).padStart(4, "0")}`;
}

export function parseCode(value: string) {
  const match = value.trim().match(/^(?:фз[-\s]?)?(\d{1,6})$/i);
  if (!match) return null;
  const number = Number(match[1]);
  return Number.isSafeInteger(number) ? number : null;
}

export function todayInMinsk(date = new Date()) {
  return formatInTimeZone(date, TZ, "yyyy-MM-dd");
}

export function formatDate(value: string | Date | null | undefined) {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value))
      ? formatInTimeZone(`${value}T00:00:00Z`, TZ, "d MMM yyyy")
      : "";
  }
  return formatInTimeZone(date, TZ, "d MMM yyyy, HH:mm");
}

export function formatDay(iso: string | null | undefined) {
  if (!iso) return "";
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return "";
  return formatInTimeZone(new Date(Date.UTC(year, month - 1, day, 12)), TZ, "d MMM");
}

function dayNumber(isoDate: string) {
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function daysBetween(fromIso: string, toIso: string) {
  return dayNumber(toIso) - dayNumber(fromIso);
}

export function ageDays(from: Date | string, now = new Date()) {
  const start =
    typeof from === "string" && /^\d{4}-\d{2}-\d{2}/.test(from)
      ? from.slice(0, 10)
      : todayInMinsk(new Date(from));
  return Math.max(0, daysBetween(start, todayInMinsk(now)));
}

export type DueTone = "none" | "ok" | "soon" | "overdue";

export function dueTone(
  due: string | null | undefined,
  status: Status | string,
  today = todayInMinsk(),
): DueTone {
  if (!due) return "none";
  if (status === "done" || status === "deleted") return "ok";
  const left = daysBetween(today, due.slice(0, 10));
  if (left < 0) return "overdue";
  if (left < 2) return "soon";
  return "ok";
}

export function ageLabel(days: number) {
  if (days === 0) return "сегодня";
  const mod10 = days % 10;
  const mod100 = days % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? "день"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "дня"
        : "дней";
  return `${days} ${word}`;
}
