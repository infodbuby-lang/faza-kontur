import { get } from "@vercel/blob";
import { NextResponse } from "next/server";

import { getDb, hasDatabase } from "@/db";
import { getAttachment } from "@/server/data";
import { getAdminSession, getStaffSession } from "@/server/session";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getAdminSession();
  const staff = await getStaffSession();
  if (!admin && !staff) return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
  if (!hasDatabase() || !process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "Файл сейчас недоступен" }, { status: 503 });
  }
  const { id } = await context.params;
  const actor = admin
    ? { role: "admin" as const, name: admin.name, deviceId: "admin" }
    : {
        role: "staff" as const,
        name: staff!.name || "Сотрудник",
        deviceId: staff!.deviceId,
        department: staff!.department,
      };
  const file = await getAttachment(getDb(), id, actor);
  if (!file) return NextResponse.json({ error: "Файл не найден" }, { status: 404 });
  const blob = await get(file.pathname, { access: "private", token: process.env.BLOB_READ_WRITE_TOKEN });
  if (!blob || blob.statusCode !== 200 || !blob.stream) {
    return NextResponse.json({ error: "Файл не найден в хранилище" }, { status: 404 });
  }
  return new Response(blob.stream, {
    headers: {
      "content-type": file.mime,
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      "x-content-type-options": "nosniff",
    },
  });
}
