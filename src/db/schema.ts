import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const requests = pgTable(
  "requests",
  {
    id: uuid("id").primaryKey(),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    effect: text("effect"),
    department: text("department").notNull(),
    authorName: text("author_name").notNull(),
    deviceId: text("device_id").notNull(),
    dueDate: date("due_date", { mode: "string" }),
    urgency: text("urgency").notNull(),
    type: text("type").notNull(),
    links: text("links"),
    status: text("status").notNull().default("new"),
    position: text("position").notNull(),
    result: text("result"),
    priority: integer("priority").notNull().default(2),
    effortHours: integer("effort_hours"),
    plannedDate: date("planned_date", { mode: "string" }),
    actualDate: date("actual_date", { mode: "string" }),
    deleteReason: text("delete_reason"),
    previousStatus: text("previous_status"),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
    adminOpenedAt: timestamp("admin_opened_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("requests_number_idx").on(table.number),
    index("requests_status_idx").on(table.status),
    index("requests_position_idx").on(table.position),
    index("requests_due_date_idx").on(table.dueDate),
    index("requests_device_id_idx").on(table.deviceId),
  ],
);

export const subtasks = pgTable("subtasks", {
  id: uuid("id").primaryKey(),
  requestId: uuid("request_id")
    .notNull()
    .references(() => requests.id),
  title: text("title").notNull(),
  done: boolean("done").notNull().default(false),
  dueDate: date("due_date", { mode: "string" }),
  position: text("position").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const comments = pgTable("comments", {
  id: uuid("id").primaryKey(),
  requestId: uuid("request_id")
    .notNull()
    .references(() => requests.id),
  body: text("body").notNull(),
  internal: boolean("internal").notNull().default(false),
  authorRole: text("author_role").notNull(),
  authorName: text("author_name").notNull(),
  seenByAdmin: boolean("seen_by_admin").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const attachments = pgTable("attachments", {
  id: uuid("id").primaryKey(),
  requestId: uuid("request_id")
    .notNull()
    .references(() => requests.id),
  pathname: text("pathname").notNull(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const events = pgTable("events", {
  id: uuid("id").primaryKey(),
  requestId: uuid("request_id")
    .notNull()
    .references(() => requests.id),
  kind: text("kind").notNull(),
  payload: jsonb("payload").notNull().$type<Record<string, unknown>>(),
  actor: text("actor").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tags = pgTable("tags", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const requestTags = pgTable(
  "request_tags",
  {
    requestId: uuid("request_id")
      .notNull()
      .references(() => requests.id),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id),
  },
  (table) => [primaryKey({ columns: [table.requestId, table.tagId] })],
);

export const requestLinks = pgTable("request_links", {
  id: uuid("id").primaryKey(),
  sourceId: uuid("source_id")
    .notNull()
    .references(() => requests.id),
  targetId: uuid("target_id")
    .notNull()
    .references(() => requests.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});
