import { config } from "dotenv";
import { eq } from "drizzle-orm";

config();

import { getDb } from "@/db";
import { comments, events, requests, settings, subtasks, tags, requestTags } from "@/db/schema";
import { DEFAULT_TEMPLATES, DEFAULT_WIP, DONE_WINDOW_DAYS } from "@/lib/constants";
import { todayInMinsk } from "@/lib/format";
import { positionBetween } from "@/lib/position";

function id() {
  return crypto.randomUUID();
}

function dayOffset(days: number) {
  const [year, month, day] = todayInMinsk().split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

async function main() {
  const db = getDb();
  const existing = await db.select({ id: requests.id }).from(requests).limit(1);
  if (existing.length) {
    console.log("В базе уже есть заявки, seed пропущен");
    return;
  }
  await db
    .insert(settings)
    .values({
      key: "app",
      value: {
        wipLimit: DEFAULT_WIP,
        autoReviewOnOpen: true,
        doneWindowDays: DONE_WINDOW_DAYS,
        templates: DEFAULT_TEMPLATES,
      },
    })
    .onConflictDoNothing();

  const now = new Date();
  const samples = [
    {
      number: 1,
      title: "Счета из почты сразу в 1С",
      description:
        "Сейчас бухгалтер вручную переносит счета из почты в 1С, около 40 минут в день. Нужно, чтобы PDF-вложение само создавало черновик документа.",
      effect: "Около 3 часов в неделю и меньше ошибок в суммах.",
      department: "Бухгалтерия",
      authorName: "Марина Коваль",
      urgency: "critical",
      type: "automation",
      status: "new",
      dueDate: dayOffset(-1),
      opened: false,
      ageDays: 0,
    },
    {
      number: 2,
      title: "Обмен заказами с сайтом",
      description: "Заказы с сайта переписываются в таблицу. Нужна передача в учётную систему без ручного копирования.",
      effect: "Меньше потерянных заказов в пиковые дни.",
      department: "Продажи",
      authorName: "Игорь Лемеш",
      urgency: "high",
      type: "integration",
      status: "reviewed",
      dueDate: dayOffset(1),
      opened: true,
      ageDays: 2,
    },
    {
      number: 3,
      title: "Дашборд просрочек отгрузки",
      description: "Кладовщики узнают о просрочке из чата. Нужен один экран: что должно было уехать и что ещё на складе.",
      effect: "Утреннее совещание без сводной таблицы.",
      department: "Логистика",
      authorName: "Ольга Гринь",
      urgency: "normal",
      type: "report",
      status: "in_progress",
      dueDate: dayOffset(5),
      opened: true,
      ageDays: 3,
    },
    {
      number: 4,
      title: "Общая адресная книга",
      description: "Контакты клиентов лежат в трёх файлах. Нужна одна книга, из которой берётся почта для рассылки.",
      effect: "Не слать письма на старые адреса.",
      department: "ИТ",
      authorName: "Павел Юрчик",
      urgency: "low",
      type: "software",
      status: "in_progress",
      dueDate: null,
      opened: true,
      ageDays: 12,
    },
    {
      number: 5,
      title: "Кнопка повторной печати накладной",
      description: "Повторная печать требует найти документ заново. Нужна кнопка в карточке отгрузки.",
      effect: "Пара минут на каждой повторной печати.",
      department: "Производство",
      authorName: "Светлана Дрозд",
      urgency: "normal",
      type: "improvement",
      status: "done",
      dueDate: dayOffset(-3),
      opened: true,
      ageDays: 1,
      result: "Кнопка в карточке отгрузки, проверили на смене.",
    },
    {
      number: 6,
      title: "Нужен ли нам новый внутренний чат",
      description: "Отдел хочет отдельный чат для заявок. Непонятно, чем он лучше текущей доски.",
      effect: "",
      department: "Продажи",
      authorName: "Игорь Лемеш",
      urgency: "low",
      type: "consultation",
      status: "deleted",
      dueDate: null,
      opened: true,
      ageDays: 4,
      deleteReason: "Дубль разговора по заявке про обмен заказами.",
      previousStatus: "reviewed",
    },
  ] as const;

  let position: string | null = null;
  for (const sample of samples) {
    position = positionBetween(position, null);
    const requestId = id();
    const changed = new Date(now.getTime() - sample.ageDays * 86_400_000);
    await db.insert(requests).values({
      id: requestId,
      number: sample.number,
      title: sample.title,
      description: sample.description,
      effect: sample.effect || null,
      department: sample.department,
      authorName: sample.authorName,
      deviceId: `seed-${sample.department}`,
      dueDate: sample.dueDate,
      urgency: sample.urgency,
      type: sample.type,
      status: sample.status,
      position,
      result: "result" in sample ? sample.result : null,
      deleteReason: "deleteReason" in sample ? sample.deleteReason : null,
      previousStatus: "previousStatus" in sample ? sample.previousStatus : null,
      deletedAt: sample.status === "deleted" ? changed : null,
      adminOpenedAt: sample.opened ? changed : null,
      statusChangedAt: changed,
      createdAt: new Date(changed.getTime() - 86_400_000),
      updatedAt: changed,
      actualDate: sample.status === "done" ? dayOffset(-1) : null,
    });
    await db.insert(events).values({
      id: id(),
      requestId,
      kind: "created",
      actor: sample.authorName,
      payload: { code: sample.number },
      createdAt: new Date(changed.getTime() - 86_400_000),
    });
    if (sample.status !== "new") {
      await db.insert(events).values({
        id: id(),
        requestId,
        kind: "status",
        actor: "Исполнитель",
        payload: { from: "new", to: sample.status === "deleted" ? "reviewed" : sample.status },
        createdAt: changed,
      });
    }
    if (sample.number === 2) {
      await db.insert(comments).values({
        id: id(),
        requestId,
        body: "Сайт на Битрикс, заказы нужны раз в 15 минут.",
        authorRole: "staff",
        authorName: sample.authorName,
        seenByAdmin: false,
        internal: false,
      });
    }
    if (sample.number === 3) {
      const titles = ["Источники данных", "Макет", "Проверка цифр", "Публикация", "Доступы кладовщикам"];
      let taskPosition: string | null = null;
      for (const [index, title] of titles.entries()) {
        taskPosition = positionBetween(taskPosition, null);
        await db.insert(subtasks).values({
          id: id(),
          requestId,
          title,
          done: index < 3,
          position: taskPosition,
        });
      }
      await db.insert(comments).values({
        id: id(),
        requestId,
        body: "Цифры сверять с накладной, не со статусом в чате.",
        authorRole: "admin",
        authorName: "Исполнитель",
        internal: true,
        seenByAdmin: true,
      });
    }
  }

  const tag = id();
  await db.insert(tags).values({ id: tag, name: "1С" });
  const first = await db.select().from(requests).where(eq(requests.number, 1));
  if (first[0]) await db.insert(requestTags).values({ requestId: first[0].id, tagId: tag });
  console.log("Добавлены 6 демо-заявок");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
