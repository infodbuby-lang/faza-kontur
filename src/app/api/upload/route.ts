import { put } from "@vercel/blob";
import { NextResponse } from "next/server";

import { getDb, hasDatabase } from "@/db";
import { fileProblem, safeFilename } from "@/lib/files";
import { addAttachment } from "@/server/data";
import { getAdminSession, getStaffSession } from "@/server/session";

export async function POST(request: Request) {
  const admin = await getAdminSession();
  const staff = await getStaffSession();
  if (!admin && !staff) return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ error: "База не подключена" }, { status: 503 });
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "Хранилище файлов не настроено" }, { status: 503 });
  }
  const form = await request.formData();
  const file = form.get("file");
  const requestId = String(form.get("requestId") ?? "");
  if (!(file instanceof File) || !requestId) {
    return NextResponse.json({ error: "Нужны файл и заявка" }, { status: 400 });
  }
  const problem = fileProblem({ name: file.name, type: file.type, size: file.size });
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const filename = safeFilename(file.name);
  const pathname = `requests/${requestId}/${crypto.randomUUID()}-${filename}`;
  const blob = await put(pathname, file, {
    access: "private",
    token: process.env.BLOB_READ_WRITE_TOKEN,
    contentType: file.type || "application/octet-stream",
  });
  const actor = admin
    ? { role: "admin" as const, name: admin.name, deviceId: "admin" }
    : {
        role: "staff" as const,
        name: staff!.name || "Сотрудник",
        deviceId: staff!.deviceId,
        department: staff!.department,
      };
  const saved = await addAttachment(
    getDb(),
    { requestId, pathname: blob.pathname, filename, mime: file.type || "application/octet-stream", size: file.size },
    actor,
  );
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.code === "forbidden" ? 403 : 400 });
  return NextResponse.json({ id: saved.data.id, filename });
}
