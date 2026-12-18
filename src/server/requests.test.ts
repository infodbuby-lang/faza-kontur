import { readFileSync } from "fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import * as schema from "@/db/schema";
import { requests } from "@/db/schema";
import type { Database } from "@/db";
import { createRequest, getDetail, moveRequest } from "@/server/data";

let db: Database;

beforeAll(async () => {
  const client = new PGlite();
  const sql = readFileSync(new URL("../../drizzle/0000_init.sql", import.meta.url), "utf8");
  await client.exec(sql);
  db = drizzle(client, { schema }) as unknown as Database;
});

describe("заявки в базе", () => {
  it("создаёт заявку с номером и статусом «Новая»", async () => {
    const created = await createRequest(
      db,
      {
        title: "Счета из почты сразу в 1С",
        description: "Сейчас бухгалтер переносит счета руками, нужно создавать черновик из PDF.",
        effect: "Три часа в неделю",
        department: "Бухгалтерия",
        authorName: "Марина",
        dueDate: "",
        urgency: "high",
        type: "automation",
        links: "",
      },
      { role: "staff", name: "Марина", deviceId: "device-test", department: "Бухгалтерия" },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.code).toBe("ФЗ-0001");
    const row = await db.select().from(requests).where(eq(requests.id, created.data.id));
    expect(row[0]?.status).toBe("new");
    expect(row[0]?.position.length).toBeGreaterThan(0);
  });

  it("меняет статус и не пускает чужого сотрудника", async () => {
    const rows = await db.select().from(requests);
    const request = rows[0];
    const moved = await moveRequest(
      db,
      {
        id: request.id,
        version: request.version,
        status: "in_progress",
        beforePosition: null,
        afterPosition: null,
        confirmWip: true,
        confirmDone: true,
      },
      { role: "admin", name: "Исполнитель", deviceId: "admin" },
    );
    expect(moved.ok).toBe(true);
    const denied = await moveRequest(
      db,
      {
        id: request.id,
        version: request.version + 1,
        status: "done",
        beforePosition: null,
        afterPosition: null,
        confirmDone: true,
      },
      { role: "staff", name: "Чужой", deviceId: "other", department: "Склад" },
    );
    expect(denied.ok).toBe(false);
    const hidden = await getDetail(db, request.id, {
      role: "staff",
      name: "Чужой",
      deviceId: "other",
      department: "Склад",
    });
    expect(hidden.ok).toBe(false);
    const own = await getDetail(db, request.id, {
      role: "staff",
      name: "Марина",
      deviceId: "device-test",
      department: "Бухгалтерия",
    });
    expect(own.ok).toBe(true);
  });
});
