import type { RequestType, Status, Urgency } from "@/lib/constants";

export type BoardCard = {
  id: string;
  number: number;
  code: string;
  title: string;
  authorName: string;
  department: string;
  urgency: Urgency;
  type: RequestType;
  status: Status;
  dueDate: string | null;
  position: string;
  priority: number;
  subtaskDone: number;
  subtaskTotal: number;
  attachmentCount: number;
  commentCount: number;
  unreadReplies: number;
  isNew: boolean;
  statusChangedAt: string;
  ageDays: number;
  version: number;
  tags: string[];
  createdAt: string;
};

export type SubtaskItem = {
  id: string;
  title: string;
  done: boolean;
  dueDate: string | null;
  position: string;
};

export type CommentItem = {
  id: string;
  body: string;
  internal: boolean;
  authorRole: "admin" | "staff";
  authorName: string;
  createdAt: string;
};

export type AttachmentItem = {
  id: string;
  filename: string;
  mime: string;
  size: number;
  createdAt: string;
};

export type EventItem = {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  actor: string;
  createdAt: string;
};

export type RequestDetail = BoardCard & {
  description: string;
  effect: string | null;
  links: string | null;
  result: string | null;
  effortHours: number | null;
  plannedDate: string | null;
  actualDate: string | null;
  deleteReason: string | null;
  previousStatus: Status | null;
  subtasks: SubtaskItem[];
  comments: CommentItem[];
  attachments: AttachmentItem[];
  events: EventItem[];
  linked: { id: string; code: string; title: string }[];
};

export type BoardFilters = {
  department: string;
  urgency: string;
  type: string;
  tag: string;
  due: "" | "overdue" | "none" | "soon";
  q: string;
  sort: "position" | "priority" | "due" | "age";
  view: "board" | "table" | "calendar";
  archive: boolean;
  month: string;
};

export type AppSettings = {
  wipLimit: number;
  autoReviewOnOpen: boolean;
  doneWindowDays: number;
  templates: Record<RequestType, string[]>;
};

export type ActionFailure = {
  ok: false;
  error: string;
  code?: "conflict" | "wip" | "done" | "reason" | "duplicate" | "validation" | "forbidden";
  duplicates?: { code: string; title: string }[];
  wip?: { count: number; limit: number };
  warnings?: string[];
};

export type ActionOk<T> = { ok: true; data: T };
export type ActionResult<T> = ActionOk<T> | ActionFailure;
