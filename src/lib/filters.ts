import { todayInMinsk } from "@/lib/format";
import type { BoardFilters } from "@/lib/types";

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export function parseFilters(source: Record<string, string | string[] | undefined>): BoardFilters {
  const sort = one(source.sort);
  const view = one(source.view);
  const due = one(source.due);
  return {
    department: one(source.department),
    urgency: one(source.urgency),
    type: one(source.type),
    tag: one(source.tag),
    due: due === "overdue" || due === "none" || due === "soon" ? due : "",
    q: one(source.q),
    sort: sort === "priority" || sort === "due" || sort === "age" ? sort : "position",
    view: view === "table" || view === "calendar" ? view : "board",
    archive: one(source.archive) === "1",
    month: /^\d{4}-\d{2}$/.test(one(source.month)) ? one(source.month) : todayInMinsk().slice(0, 7),
  };
}

export function filtersToQuery(filters: BoardFilters, card?: string | null) {
  const params = new URLSearchParams();
  if (filters.department) params.set("department", filters.department);
  if (filters.urgency) params.set("urgency", filters.urgency);
  if (filters.type) params.set("type", filters.type);
  if (filters.tag) params.set("tag", filters.tag);
  if (filters.due) params.set("due", filters.due);
  if (filters.q) params.set("q", filters.q);
  if (filters.sort !== "position") params.set("sort", filters.sort);
  if (filters.view !== "board") params.set("view", filters.view);
  if (filters.archive) params.set("archive", "1");
  if (filters.view === "calendar") params.set("month", filters.month);
  if (card) params.set("card", card);
  const query = params.toString();
  return query ? `/admin?${query}` : "/admin";
}
