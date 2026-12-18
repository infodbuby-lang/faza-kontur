import { NextResponse } from "next/server";

import { getDb, hasDatabase } from "@/db";
import { requests } from "@/db/schema";
import { exportBundle, requestsToCsv } from "@/server/data";
import { getAdminSession } from "@/server/session";

export async function GET(request: Request) {
  const admin = await getAdminSession();
  if (!admin) return NextResponse.json({ error: "Нет доступа" }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ error: "База не подключена" }, { status: 503 });
  const format = new URL(request.url).searchParams.get("format");
  const db = getDb();
  if (format === "csv") {
    const rows = await db.select().from(requests);
    return new Response(`\uFEFF${requestsToCsv(rows)}`, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": "attachment; filename=faza-requests.csv",
      },
    });
  }
  const bundle = await exportBundle(db);
  return new Response(JSON.stringify(bundle, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": "attachment; filename=faza-backup.json",
    },
  });
}
