import { z } from "zod";

import { REQUEST_TYPES, URGENCIES } from "@/lib/constants";

const urgency = z.enum(URGENCIES.map((item) => item.id) as [string, ...string[]]);
const requestType = z.enum(REQUEST_TYPES.map((item) => item.id) as [string, ...string[]]);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Дата в формате ГГГГ-ММ-ДД");

export const requestInputSchema = z.object({
  title: z.string().trim().min(3, "Название слишком короткое").max(200),
  description: z
    .string()
    .trim()
    .min(10, "Напишите, что сейчас делается и что нужно получить")
    .max(8000),
  effect: z.string().trim().max(2000).optional().or(z.literal("")),
  department: z.string().trim().min(2, "Укажите отдел").max(120),
  authorName: z.string().trim().min(2, "Укажите имя").max(120),
  dueDate: day.optional().or(z.literal("")),
  urgency,
  type: requestType,
  links: z.string().trim().max(4000).optional().or(z.literal("")),
  ignoreDuplicate: z.boolean().optional(),
});

export const updateRequestSchema = z.object({
  id: z.string().uuid(),
  version: z.number().int().positive(),
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().min(1).max(8000).optional(),
  effect: z.string().trim().max(2000).nullable().optional(),
  department: z.string().trim().min(2).max(120).optional(),
  authorName: z.string().trim().min(2).max(120).optional(),
  dueDate: day.nullable().optional(),
  urgency: urgency.optional(),
  type: requestType.optional(),
  links: z.string().trim().max(4000).nullable().optional(),
  result: z.string().trim().max(8000).nullable().optional(),
  priority: z.number().int().min(1).max(4).optional(),
  effortHours: z.number().int().min(0).max(10000).nullable().optional(),
  plannedDate: day.nullable().optional(),
  actualDate: day.nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
});

export const moveSchema = z.object({
  id: z.string().uuid(),
  version: z.number().int().positive(),
  status: z.enum(["new", "reviewed", "in_progress", "done", "deleted"]),
  beforePosition: z.string().nullable(),
  afterPosition: z.string().nullable(),
  confirmWip: z.boolean().optional(),
  confirmDone: z.boolean().optional(),
  reason: z.string().trim().max(1000).optional(),
});

export const commentSchema = z.object({
  requestId: z.string().uuid(),
  body: z.string().trim().min(1, "Пустой комментарий").max(4000),
  internal: z.boolean().optional(),
});

export const subtaskSchema = z.object({
  requestId: z.string().uuid(),
  title: z.string().trim().min(1).max(300),
  dueDate: day.optional().or(z.literal("")),
});

export const codeSchema = z.object({
  code: z.string().trim().min(1).max(80),
});

export const pinSchema = z.object({
  pin: z.string().trim().min(1).max(80),
});

export type RequestInput = z.infer<typeof requestInputSchema>;
