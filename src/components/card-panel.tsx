"use client";

import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button, controlClass } from "@/components/ui";
import { PRIORITIES, REQUEST_TYPES, URGENCIES, labelOf } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import type { RequestDetail } from "@/lib/types";
import {
  commentAction,
  detailAction,
  duplicateAction,
  linkAction,
  moveRequestAction,
  moveSubtaskAction,
  removeSubtaskAction,
  restoreAction,
  subtaskAction,
  templateAction,
  toggleSubtaskAction,
  updateRequestAction,
} from "@/server/actions";

export function CardPanel({ requestId, onClose }: { requestId: string; onClose: () => void }) {
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reason, setReason] = useState("");
  const [linkCode, setLinkCode] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [note, setNote] = useState("");
  const version = useRef(0);

  async function reload() {
    const result = await detailAction(requestId);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setDetail(result.data);
    version.current = result.data.version;
    setConflict(false);
  }

  useEffect(() => {
    void reload();
    // Opening the card is the refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId]);

  async function save(patch: Record<string, unknown>) {
    if (!detail) return;
    const result = await updateRequestAction({ id: detail.id, version: version.current, ...patch });
    if (!result.ok) {
      if (result.code === "conflict") setConflict(true);
      else toast.error(result.error);
      return;
    }
    version.current = result.data.version;
  }

  if (!detail) {
    return (
      <aside className="fixed inset-y-0 right-0 z-40 w-full max-w-xl animate-pulse border-l border-border bg-background p-6">
        <div className="h-6 w-32 rounded bg-muted" />
        <div className="mt-4 h-24 rounded bg-muted" />
      </aside>
    );
  }

  return (
    <aside className="fixed inset-y-0 right-0 z-40 flex w-full max-w-xl flex-col border-l border-border bg-background shadow-xl" role="dialog" aria-label={detail.code}>
      <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <p className="font-mono text-xs text-muted-foreground">{detail.code}</p>
          <input
            className="w-full bg-transparent text-lg font-semibold outline-none"
            defaultValue={detail.title}
            aria-label="Название"
            onBlur={(event) => void save({ title: event.target.value })}
          />
        </div>
        <Button type="button" variant="quiet" onClick={onClose}>Закрыть</Button>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {conflict ? (
          <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm" role="alert">
            Эту заявку уже изменили. <button className="underline" type="button" onClick={() => void reload()}>Обновить</button>, чтобы не затереть чужие правки.
          </p>
        ) : null}
        <label className="block text-sm font-medium">
          Описание
          <textarea
            className={`${controlClass} mt-1 min-h-32`}
            defaultValue={detail.description}
            onBlur={(event) => void save({ description: event.target.value })}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Срочность" value={detail.urgency} options={URGENCIES} onChange={(value) => void save({ urgency: value })} />
          <Select label="Тип" value={detail.type} options={REQUEST_TYPES} onChange={(value) => void save({ type: value })} />
          <Select label="Приоритет" value={String(detail.priority)} options={PRIORITIES.map((item) => ({ id: String(item.id), title: item.title }))} onChange={(value) => void save({ priority: Number(value) })} />
          <label className="text-sm">Оценка, часы
            <input className={`${controlClass} mt-1`} type="number" min={0} defaultValue={detail.effortHours ?? ""} onBlur={(event) => void save({ effortHours: event.target.value === "" ? null : Number(event.target.value) })} />
          </label>
          <label className="text-sm">Срок заказчика
            <input className={`${controlClass} mt-1`} type="date" defaultValue={detail.dueDate ?? ""} onBlur={(event) => void save({ dueDate: event.target.value || null })} />
          </label>
          <label className="text-sm">План
            <input className={`${controlClass} mt-1`} type="date" defaultValue={detail.plannedDate ?? ""} onBlur={(event) => void save({ plannedDate: event.target.value || null })} />
          </label>
          <label className="text-sm">Факт
            <input className={`${controlClass} mt-1`} type="date" defaultValue={detail.actualDate ?? ""} onBlur={(event) => void save({ actualDate: event.target.value || null })} />
          </label>
          <label className="text-sm sm:col-span-2">Теги через запятую
            <input className={`${controlClass} mt-1`} defaultValue={detail.tags.join(", ")} onBlur={(event) => void save({ tags: event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean) })} />
          </label>
        </div>
        <label className="block text-sm font-medium">
          Результат или ссылка на решение
          <textarea className={`${controlClass} mt-1 min-h-20`} defaultValue={detail.result ?? ""} onBlur={(event) => void save({ result: event.target.value })} />
        </label>
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-medium">Подзадачи {detail.subtaskDone}/{detail.subtaskTotal}</h2>
            <Button type="button" variant="ghost" onClick={async () => { await templateAction(detail.id); await reload(); }}>
              Шаблон «{labelOf(REQUEST_TYPES, detail.type)}»
            </Button>
          </div>
          <SubtaskList detail={detail} onChange={reload} />
          <form
            className="mt-2 flex gap-2"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!taskTitle.trim()) return;
              await subtaskAction({ requestId: detail.id, title: taskTitle });
              setTaskTitle("");
              await reload();
            }}
          >
            <input className={controlClass} value={taskTitle} placeholder="Новая подзадача" onChange={(event) => setTaskTitle(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.form?.requestSubmit(); }} />
            <Button type="submit" variant="ghost">Добавить</Button>
          </form>
        </section>
        <section className="space-y-2">
          <h2 className="text-sm font-medium">Комментарии</h2>
          <ul className="space-y-2">
            {detail.comments.map((item) => (
              <li key={item.id} className={`rounded-lg border px-3 py-2 text-sm ${item.internal ? "border-warning bg-warning/10" : "border-border bg-card"}`}>
                <p className="text-xs text-muted-foreground">{item.internal ? "Заметка себе" : item.authorName} · {formatDate(item.createdAt)}</p>
                <p className="mt-1 whitespace-pre-wrap">{item.body}</p>
              </li>
            ))}
          </ul>
          <textarea className={`${controlClass} min-h-16`} placeholder="Заметка или ответ" value={note} onChange={(event) => setNote(event.target.value)} />
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={async () => { if (!note.trim()) return; await commentAction({ requestId: detail.id, body: note, internal: true }); setNote(""); await reload(); }}>Заметка себе</Button>
            <Button type="button" onClick={async () => { if (!note.trim()) return; await commentAction({ requestId: detail.id, body: note, internal: false }); setNote(""); await reload(); }}>Ответ заказчику</Button>
          </div>
          </section>
        <section className="space-y-2 text-sm">
          <h2 className="font-medium">Вложения</h2>
          <ul>
            {detail.attachments.map((file) => (
              <li key={file.id}><a className="underline" href={`/api/files/${file.id}`}>{file.filename}</a></li>
            ))}
          </ul>
          <input
            type="file"
            aria-label="Приложить файл"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const body = new FormData();
              body.set("file", file);
              body.set("requestId", detail.id);
              const response = await fetch("/api/upload", { method: "POST", body });
              if (!response.ok) {
                const payload = (await response.json().catch(() => null)) as { error?: string } | null;
                toast.error(payload?.error ?? "Файл не загрузился");
              }
              event.target.value = "";
              await reload();
            }}
          />
        </section>
        {detail.linked.length ? (
          <p className="text-sm">Связано: {detail.linked.map((item) => `${item.code} ${item.title}`).join("; ")}</p>
        ) : null}
        <section>
          <h2 className="text-sm font-medium">История</h2>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {detail.events.map((event) => (
              <li key={event.id}>{formatDate(event.createdAt)} · {event.actor} · {eventLabel(event.kind, event.payload)}</li>
            ))}
          </ul>
        </section>
      </div>
      <div className="space-y-2 border-t border-border px-4 py-3">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" onClick={async () => { const result = await duplicateAction(detail.id); if (!result.ok) toast.error(result.error); else toast.success(`Создана ${result.data.code}`); }}>Дублировать</Button>
          {detail.status === "deleted" ? (
            <Button type="button" onClick={async () => { await restoreAction(detail.id); await reload(); }}>Восстановить</Button>
          ) : null}
        </div>
        <form className="flex gap-2" onSubmit={async (event) => { event.preventDefault(); const result = await linkAction(detail.id, linkCode); if (!result.ok) toast.error(result.error); else { setLinkCode(""); await reload(); } }}>
          <input className={controlClass} value={linkCode} placeholder="Связать с ФЗ-0002" onChange={(event) => setLinkCode(event.target.value)} />
          <Button type="submit" variant="ghost">Связать</Button>
        </form>
        {detail.status !== "deleted" ? (
          <form className="flex gap-2" onSubmit={async (event) => {
            event.preventDefault();
            const result = await moveRequestAction({ id: detail.id, version: version.current, status: "deleted", beforePosition: null, afterPosition: null, reason, confirmWip: true, confirmDone: true });
            if (!result.ok) toast.error(result.error);
            else onClose();
          }}>
            <input className={controlClass} value={reason} placeholder="Причина удаления" onChange={(event) => setReason(event.target.value)} required />
            <Button type="submit" variant="danger">Удалить</Button>
          </form>
        ) : null}
      </div>
    </aside>
  );
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: readonly { id: string; title: string }[]; onChange: (value: string) => void }) {
  return (
    <label className="text-sm">{label}
      <select className={`${controlClass} mt-1`} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option.id} value={option.id}>{option.title}</option>)}
      </select>
    </label>
  );
}

function SubtaskList({ detail, onChange }: { detail: RequestDetail; onChange: () => Promise<void> }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  async function onDragEnd(event: DragEndEvent) {
    const active = detail.subtasks.find((task) => task.id === event.active.id);
    const overId = event.over?.id ? String(event.over.id) : null;
    if (!active || !overId || overId === active.id) return;
    const ordered = detail.subtasks.filter((task) => task.id !== active.id);
    const index = ordered.findIndex((task) => task.id === overId);
    const before = ordered[index - 1]?.position ?? null;
    const after = ordered[index]?.position ?? null;
    await moveSubtaskAction({ id: active.id, beforePosition: before, afterPosition: after });
    await onChange();
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => void onDragEnd(event)}>
      <SortableContext items={detail.subtasks.map((task) => task.id)} strategy={verticalListSortingStrategy}>
        <ul className="space-y-1">
          {detail.subtasks.map((task) => <SubtaskRow key={task.id} task={task} onChange={onChange} />)}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function SubtaskRow({ task, onChange }: { task: RequestDetail["subtasks"][number]; onChange: () => Promise<void> }) {
  const sortable = useSortable({ id: task.id });
  return (
    <li
      ref={sortable.setNodeRef}
      style={{ transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition }}
      className="flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1 text-sm"
    >
      <button type="button" className="cursor-grab text-muted-foreground" aria-label="Перетащить подзадачу" {...sortable.attributes} {...sortable.listeners}>::</button>
      <input type="checkbox" checked={task.done} aria-label={task.title} onChange={async (event) => { await toggleSubtaskAction(task.id, event.target.checked); await onChange(); }} />
      <span className={task.done ? "flex-1 text-muted-foreground line-through" : "flex-1"}>{task.title}</span>
      {task.dueDate ? <span className="text-xs text-muted-foreground">{task.dueDate}</span> : null}
      <button type="button" className="text-xs text-muted-foreground" onClick={async () => { await removeSubtaskAction(task.id); await onChange(); }}>Убрать</button>
    </li>
  );
}

function eventLabel(kind: string, payload: Record<string, unknown>) {
  if (kind === "status") return `статус ${String(payload.from ?? "")} → ${String(payload.to ?? "")}`;
  if (kind === "created") return "заявка создана";
  if (kind === "comment") return payload.internal ? "внутренняя заметка" : "комментарий";
  if (kind === "updated") return "правка";
  if (kind === "attachment") return `файл ${String(payload.filename ?? "")}`;
  if (kind === "link") return `связь с ${String(payload.code ?? "")}`;
  if (kind === "duplicated") return `дубль ${String(payload.code ?? "")}`;
  if (kind === "restored") return "восстановлена";
  if (kind === "supplemented") return "дополнение от заказчика";
  return kind;
}
