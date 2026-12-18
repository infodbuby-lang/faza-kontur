"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  MessageSquare,
  Minus,
  Paperclip,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { CardPanel } from "@/components/card-panel";
import { RequestForm } from "@/components/request-form";
import { Button, controlClass } from "@/components/ui";
import { REQUEST_TYPES, STALE_DAYS, STATUSES, URGENCIES, labelOf, type Status, type Urgency } from "@/lib/constants";
import { filtersToQuery } from "@/lib/filters";
import { ageLabel, dueTone, formatDay } from "@/lib/format";
import type { AppSettings, BoardCard, BoardFilters } from "@/lib/types";
import { boardAction, logoutAdminAction, moveRequestAction, saveSettingsAction } from "@/server/actions";

const ICONS: Record<Urgency, typeof Minus> = {
  low: ArrowDown,
  normal: Minus,
  high: ArrowUp,
  critical: AlertTriangle,
};

export function BoardApp({
  initialCards,
  archiveCount,
  departments,
  tags,
  settings,
  filters,
  card,
  readOnly = false,
}: {
  initialCards: BoardCard[];
  archiveCount: number;
  departments: string[];
  tags: string[];
  settings: AppSettings;
  filters: BoardFilters;
  card: string | null;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [cards, setCards] = useState(initialCards);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [help, setHelp] = useState(false);
  const [creating, setCreating] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pending, setPending] = useState<null | { card: BoardCard; status: Status; before: string | null; after: string | null; code?: "wip" | "done" | "reason"; message: string }>(null);
  const [reason, setReason] = useState("");
  const [sound, setSound] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const dragging = useRef(false);
  const known = useRef(new Set(initialCards.map((item) => item.id)));
  const searchRef = useRef<HTMLInputElement>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  useEffect(() => {
    setCollapsed(JSON.parse(localStorage.getItem("faza-collapsed") ?? "{}"));
    setSound(localStorage.getItem("faza-sound") === "1");
  }, []);

  useEffect(() => {
    const timer = window.setInterval(async () => {
      if (dragging.current || document.hidden) return;
      const next = await boardAction(filters);
      if (!next) return;
      const fresh = next.cards.filter((item) => item.isNew && !known.current.has(item.id));
      if (fresh.length) {
        document.title = `(${fresh.length}) Доска — ФАЗАБЕЛ`;
        if (localStorage.getItem("faza-sound") === "1") beep();
      }
      for (const item of next.cards) known.current.add(item.id);
      setCards(next.cards);
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [filters]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      const typing = target.closest("input, textarea, select, [contenteditable]");
      if (event.key === "?" && !typing) {
        event.preventDefault();
        setHelp((value) => !value);
      }
      if (event.key === "Escape") {
        setHelp(false);
        setCreating(false);
        setPending(null);
        if (card) go({ ...filters }, null);
      }
      if (typing) return;
      if (event.key === "n" || event.key === "N") {
        event.preventDefault();
        setCreating(true);
      }
      if (event.key === "/") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "ArrowRight" || event.key === "ArrowLeft" || event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        moveSelection(event.key);
      }
      if (event.key === "Enter" && selected) {
        const item = cards.find((cardItem) => cardItem.id === selected);
        if (item) openCardView(item);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function go(next: BoardFilters, nextCard: string | null = card) {
    router.replace(filtersToQuery(next, nextCard));
  }

  function openCardView(item: BoardCard) {
    if (readOnly) {
      window.location.assign(`/r/${item.code}`);
      return;
    }
    go(filters, String(item.number));
  }

  function moveSelection(key: string) {
    const order = STATUSES.flatMap((status) => cards.filter((item) => item.status === status.id));
    if (!order.length) return;
    const index = Math.max(0, order.findIndex((item) => item.id === selected));
    const delta = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
    const next = order[(index + delta + order.length) % order.length];
    setSelected(next.id);
    document.getElementById(`card-${next.id}`)?.focus();
  }

  const active = cards.find((item) => item.id === activeId) ?? null;
  const inProgress = cards.filter((item) => item.status === "in_progress").length;
  const openCard = cards.find((item) => String(item.number) === card) ?? null;

  function onDragStart(event: DragStartEvent) {
    if (readOnly) return;
    dragging.current = true;
    setActiveId(String(event.active.id));
  }

  function onDragOver(event: DragOverEvent) {
    const overId = event.over ? String(event.over.id) : null;
    const currentId = String(event.active.id);
    if (!overId) return;
    setCards((current) => placeCard(current, currentId, overId));
  }

  async function finishMove(item: BoardCard, status: Status, before: string | null, after: string | null, extra: { confirmWip?: boolean; confirmDone?: boolean; reason?: string } = {}) {
    const result = await moveRequestAction({
      id: item.id,
      version: item.version,
      status,
      beforePosition: before,
      afterPosition: after,
      ...extra,
    });
    if (!result.ok && (result.code === "wip" || result.code === "done" || result.code === "reason")) {
      setPending({ card: item, status, before, after, code: result.code, message: result.error });
      return;
    }
    if (!result.ok) {
      toast.error(result.error);
      const fresh = await boardAction(filters);
      if (fresh) setCards(fresh.cards);
      return;
    }
    setPending(null);
    const fresh = await boardAction(filters);
    if (fresh) setCards(fresh.cards);
  }

  async function onDragEnd(event: DragEndEvent) {
    dragging.current = false;
    setActiveId(null);
    const item = cards.find((cardItem) => cardItem.id === String(event.active.id));
    if (!item || !event.over) return;
    const column = cards.filter((cardItem) => cardItem.status === item.status);
    const index = column.findIndex((cardItem) => cardItem.id === item.id);
    const before = column[index - 1]?.position ?? null;
    const after = column[index + 1]?.position ?? null;
    if (item.status === "deleted") {
      setPending({ card: item, status: "deleted", before, after, code: "reason", message: "Напишите причину удаления" });
      return;
    }
    await finishMove(item, item.status, before, after);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Доска</h1>
          <p className="text-sm text-muted-foreground">В процессе {inProgress} из {settings.wipLimit}. Клавиша ? — список горячих клавиш.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => setCreating(true)}>Новая заявка</Button>
          {readOnly ? null : <Button type="button" variant="ghost" onClick={() => setSettingsOpen(true)}>Лимит</Button>}
          <Button type="button" variant="quiet" aria-pressed={sound} onClick={() => { const next = !sound; setSound(next); localStorage.setItem("faza-sound", next ? "1" : "0"); }}>
            {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
            <span className="sr-only">Звук новых заявок</span>
          </Button>
          {readOnly ? null : <form action={logoutAdminAction}><Button type="submit" variant="quiet">Выйти</Button></form>}
        </div>
      </div>
      <div className="grid gap-2 md:grid-cols-6">
        <input ref={searchRef} className={`${controlClass} md:col-span-2`} placeholder="Поиск по номеру, названию, тексту" defaultValue={filters.q} aria-label="Поиск" onKeyDown={(event) => { if (event.key === "Enter") go({ ...filters, q: event.currentTarget.value }); }} />
        <select className={controlClass} aria-label="Отдел" value={filters.department} onChange={(event) => go({ ...filters, department: event.target.value })}>
          <option value="">Все отделы</option>
          {departments.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select className={controlClass} aria-label="Срочность" value={filters.urgency} onChange={(event) => go({ ...filters, urgency: event.target.value })}>
          <option value="">Любая срочность</option>
          {URGENCIES.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <select className={controlClass} aria-label="Тип" value={filters.type} onChange={(event) => go({ ...filters, type: event.target.value })}>
          <option value="">Любой тип</option>
          {REQUEST_TYPES.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <select className={controlClass} aria-label="Тег" value={filters.tag} onChange={(event) => go({ ...filters, tag: event.target.value })}>
          <option value="">Все теги</option>
          {tags.map((item) => <option key={item}>{item}</option>)}
        </select>
        <select className={controlClass} aria-label="Срок" value={filters.due} onChange={(event) => go({ ...filters, due: event.target.value as BoardFilters["due"] })}>
          <option value="">Любой срок</option>
          <option value="overdue">Просроченные</option>
          <option value="soon">Меньше двух дней</option>
          <option value="none">Без срока</option>
        </select>
        <select className={controlClass} aria-label="Сортировка" value={filters.sort} onChange={(event) => go({ ...filters, sort: event.target.value as BoardFilters["sort"] })}>
          <option value="position">Порядок доски</option>
          <option value="priority">По приоритету</option>
          <option value="due">По сроку</option>
          <option value="age">По возрасту статуса</option>
        </select>
        <div className="flex gap-1 md:col-span-2">
          {(["board", "table", "calendar"] as const).map((view) => (
            <Button key={view} type="button" variant={filters.view === view ? "primary" : "ghost"} onClick={() => go({ ...filters, view })}>
              {view === "board" ? "Доска" : view === "table" ? "Таблица" : "Календарь"}
            </Button>
          ))}
        </div>
      </div>
      {filters.view === "table" ? <Table cards={cards} onOpen={(item) => openCardView(item)} /> : null}
      {filters.view === "calendar" ? (
        <CalendarMonth month={filters.month} cards={cards} onMonth={(month) => go({ ...filters, month })} onOpen={(item) => openCardView(item)} />
      ) : null}
      {filters.view === "board" ? (
        <DndContext sensors={readOnly ? [] : sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={readOnly ? undefined : onDragOver} onDragEnd={readOnly ? undefined : (event) => void onDragEnd(event)} onDragCancel={() => { dragging.current = false; setActiveId(null); }}>
          <div className="flex gap-3 overflow-x-auto pb-4">
            {STATUSES.map((status) => {
              const column = cards.filter((item) => item.status === status.id);
              const overLimit = status.id === "in_progress" && column.length > settings.wipLimit;
              return (
                <Column
                  key={status.id}
                  status={status.id}
                  title={status.title}
                  rule={status.rule}
                  count={column.length}
                  overLimit={overLimit}
                  limit={settings.wipLimit}
                  collapsed={Boolean(collapsed[status.id])}
                  onToggle={() => {
                    const next = { ...collapsed, [status.id]: !collapsed[status.id] };
                    setCollapsed(next);
                    localStorage.setItem("faza-collapsed", JSON.stringify(next));
                  }}
                  archive={status.id === "done" ? archiveCount : 0}
                  showArchive={filters.archive}
                  onArchive={() => go({ ...filters, archive: !filters.archive })}
                >
                  <SortableContext items={column.map((item) => item.id)} strategy={verticalListSortingStrategy}>
                    {column.length === 0 ? <p className="px-1 text-sm text-muted-foreground">Пусто</p> : null}
                    {column.map((item) => (
                      <TaskCard key={item.id} card={item} selected={selected === item.id} readOnly={readOnly} onOpen={() => openCardView(item)} onMove={readOnly ? undefined : (target) => void finishMove(item, target, columnPosition(cards, target), null)} />
                    ))}
                  </SortableContext>
                </Column>
              );
            })}
          </div>
          <DragOverlay>{active ? <TaskCardView card={active} /> : null}</DragOverlay>
        </DndContext>
      ) : null}
      {openCard && !readOnly ? <CardPanel requestId={openCard.id} onClose={() => go(filters, null)} /> : null}
      {creating ? (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-background/80 p-4" role="dialog" aria-label="Новая заявка">
          <div className="mx-auto max-w-2xl rounded-2xl border border-border bg-background p-4">
            <div className="mb-3 flex justify-end"><Button type="button" variant="quiet" onClick={() => setCreating(false)}>Закрыть</Button></div>
            <RequestForm profile={{ name: "", department: "" }} mode="admin" />
          </div>
        </div>
      ) : null}
      {help ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-label="Горячие клавиши">
          <div className="w-full max-w-md rounded-2xl bg-card p-5">
            <h2 className="text-lg font-semibold">Клавиши</h2>
            <ul className="mt-3 space-y-1 text-sm">
              <li>N — новая заявка</li>
              <li>/ — поиск</li>
              <li>Стрелки — следующая карточка</li>
              <li>Enter — открыть выбранную</li>
              <li>Esc — закрыть</li>
              <li>? — эта подсказка</li>
            </ul>
            <Button className="mt-4" type="button" onClick={() => setHelp(false)}>Понятно</Button>
          </div>
        </div>
      ) : null}
      {pending ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-label="Подтверждение">
          <form
            className="w-full max-w-md space-y-3 rounded-2xl bg-card p-5"
            onSubmit={(event) => {
              event.preventDefault();
              void finishMove(pending.card, pending.status, pending.before, pending.after, {
                confirmWip: true,
                confirmDone: true,
                reason,
              });
            }}
          >
            <p>{pending.message}</p>
            {pending.code === "reason" ? <input className={controlClass} required value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Причина" /> : null}
            <div className="flex gap-2">
              <Button type="submit">Перенести</Button>
              <Button type="button" variant="ghost" onClick={() => { setPending(null); void boardAction(filters).then((fresh) => fresh && setCards(fresh.cards)); }}>Отмена</Button>
            </div>
          </form>
        </div>
      ) : null}
      {settingsOpen ? (
        <SettingsDialog settings={settings} onClose={() => setSettingsOpen(false)} />
      ) : null}
    </div>
  );
}

function columnPosition(cards: BoardCard[], status: Status) {
  const last = cards.filter((item) => item.status === status).at(-1);
  return last?.position ?? null;
}

function placeCard(cards: BoardCard[], activeId: string, overId: string) {
  const active = cards.find((item) => item.id === activeId);
  if (!active) return cards;
  const overStatus = overId.startsWith("column:")
    ? (overId.slice("column:".length) as Status)
    : cards.find((item) => item.id === overId)?.status;
  if (!overStatus) return cards;
  const moving = { ...active, status: overStatus };
  const rest = cards.filter((item) => item.id !== activeId);
  const column = rest.filter((item) => item.status === overStatus);
  const others = rest.filter((item) => item.status !== overStatus);
  const index = overId.startsWith("column:") ? column.length : Math.max(0, column.findIndex((item) => item.id === overId));
  column.splice(index, 0, moving);
  return [...others, ...column];
}

function Column({
  status,
  title,
  rule,
  count,
  overLimit,
  limit,
  collapsed,
  onToggle,
  archive,
  showArchive,
  onArchive,
  children,
}: {
  status: Status;
  title: string;
  rule: string;
  count: number;
  overLimit: boolean;
  limit: number;
  collapsed: boolean;
  onToggle: () => void;
  archive: number;
  showArchive: boolean;
  onArchive: () => void;
  children: React.ReactNode;
}) {
  const droppable = useDroppable({ id: `column:${status}` });
  return (
    <section
      ref={droppable.setNodeRef}
      className={`w-80 shrink-0 rounded-2xl bg-muted/70 p-2 ${overLimit ? "ring-2 ring-warning" : ""} ${droppable.isOver ? "bg-primary/10" : ""}`}
      aria-label={title}
    >
      <header className="mb-2 flex items-center gap-2 px-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="rounded-full bg-card px-2 py-0.5 text-xs">{count}</span>
        <span className="group relative">
          <button type="button" className="text-xs text-muted-foreground" aria-describedby={`rule-${status}`}>правило</button>
          <span id={`rule-${status}`} role="tooltip" className="absolute left-0 z-10 hidden w-56 rounded-lg border border-border bg-card p-2 text-xs group-hover:block group-focus-within:block">{rule}</span>
        </span>
        <button type="button" className="ml-auto text-xs" onClick={onToggle} aria-expanded={!collapsed}>{collapsed ? "Развернуть" : "Свернуть"}</button>
      </header>
      {overLimit ? <p className="mb-2 px-1 text-xs">Больше лимита: {count}/{limit}. Перенос спросит подтверждение.</p> : null}
      {collapsed ? null : <div className="min-h-24 space-y-2">{children}</div>}
      {status === "done" && archive > 0 ? (
        <button type="button" className="mt-2 px-1 text-xs text-muted-foreground underline" onClick={onArchive}>
          {showArchive ? "Скрыть архив" : `Архив старше 30 дней: ${archive}`}
        </button>
      ) : null}
    </section>
  );
}

function TaskCard({ card, onOpen, onMove, selected, readOnly = false }: { card: BoardCard; onOpen: () => void; onMove?: (status: Status) => void; selected: boolean; readOnly?: boolean }) {
  const sortable = useSortable({ id: card.id });
  return (
    <div
      id={`card-${card.id}`}
      ref={sortable.setNodeRef}
      style={{ transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition }}
      className={selected ? "rounded-xl ring-2 ring-ring" : ""}
      tabIndex={0}
    >
      <TaskCardView card={card} handleProps={readOnly ? undefined : { ...sortable.attributes, ...sortable.listeners }} onOpen={onOpen} onMove={onMove} dragging={sortable.isDragging} />
    </div>
  );
}

function TaskCardView({
  card,
  onOpen,
  onMove,
  handleProps,
  dragging,
}: {
  card: BoardCard;
  onOpen?: () => void;
  onMove?: (status: Status) => void;
  handleProps?: React.HTMLAttributes<HTMLButtonElement>;
  dragging?: boolean;
}) {
  const tone = dueTone(card.dueDate, card.status);
  const Icon = ICONS[card.urgency];
  return (
    <article className={`rounded-xl border border-border bg-card p-3 shadow-sm ${dragging ? "opacity-70" : ""} ${card.unreadReplies ? "ring-2 ring-primary" : ""}`}>
      <div className="flex items-start gap-2">
        {handleProps ? <button type="button" className="cursor-grab text-muted-foreground" aria-label="Перетащить карточку" {...handleProps}>::</button> : null}
        <button type="button" className="min-w-0 flex-1 text-left" onClick={onOpen}>
          <p className="font-mono text-[11px] text-muted-foreground">{card.code}</p>
          <h3 className="font-medium leading-snug">{card.title}</h3>
        </button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{card.authorName} · {card.department}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${urgencyClass(card.urgency)}`}>
          <Icon className="size-3" aria-hidden />
          {labelOf(URGENCIES, card.urgency)}
        </span>
        {card.isNew ? <span className="rounded-full bg-primary px-2 py-0.5 text-primary-foreground">NEW</span> : null}
        {card.dueDate ? (
          <span className={`inline-flex items-center gap-1 ${tone === "overdue" ? "font-medium text-danger" : tone === "soon" ? "font-medium text-warning" : ""}`}>
            <Calendar className="size-3" aria-hidden />
            {formatDay(card.dueDate)}
            {tone === "overdue" ? " просрочено" : ""}
          </span>
        ) : null}
        {card.subtaskTotal ? <span>{card.subtaskDone}/{card.subtaskTotal}</span> : null}
        {card.attachmentCount ? <span className="inline-flex items-center gap-0.5"><Paperclip className="size-3" aria-hidden />{card.attachmentCount}</span> : null}
        {card.commentCount ? <span className="inline-flex items-center gap-0.5"><MessageSquare className="size-3" aria-hidden />{card.commentCount}</span> : null}
        {card.unreadReplies ? <span className="rounded-full bg-primary/15 px-1.5">ответ заказчика</span> : null}
        <span className={card.ageDays > STALE_DAYS ? "font-medium text-warning" : "text-muted-foreground"}>{ageLabel(card.ageDays)} в статусе</span>
      </div>
      {onMove ? (
        <label className="mt-2 block text-xs text-muted-foreground">
          Переместить в
          <select className={`${controlClass} mt-1 py-1`} value={card.status} aria-label={`Переместить ${card.code}`} onChange={(event) => onMove(event.target.value as Status)}>
            {STATUSES.map((status) => <option key={status.id} value={status.id}>{status.title}</option>)}
          </select>
        </label>
      ) : null}
    </article>
  );
}

function urgencyClass(urgency: Urgency) {
  if (urgency === "critical") return "bg-danger/15 text-danger";
  if (urgency === "high") return "bg-warning/25";
  if (urgency === "low") return "bg-muted text-muted-foreground";
  return "bg-primary/10";
}

function Table({ cards, onOpen }: { cards: BoardCard[]; onOpen: (card: BoardCard) => void }) {
  if (!cards.length) return <p className="text-sm text-muted-foreground">Ничего не нашлось. Сбросьте фильтр или измените запрос.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-muted text-xs">
          <tr>
            {["Номер", "Название", "Статус", "Отдел", "Заказчик", "Срочность", "Срок", "Возраст", "Подзадачи"].map((head) => <th key={head} className="px-3 py-2 font-medium">{head}</th>)}
          </tr>
        </thead>
        <tbody>
          {cards.map((card) => (
            <tr key={card.id} className="cursor-pointer border-t border-border hover:bg-muted" onClick={() => onOpen(card)}>
              <td className="px-3 py-2 font-mono">{card.code}</td>
              <td className="px-3 py-2">{card.title}</td>
              <td className="px-3 py-2">{labelOf(STATUSES, card.status)}</td>
              <td className="px-3 py-2">{card.department}</td>
              <td className="px-3 py-2">{card.authorName}</td>
              <td className="px-3 py-2">{labelOf(URGENCIES, card.urgency)}</td>
              <td className="px-3 py-2">{card.dueDate ? formatDay(card.dueDate) : "—"}</td>
              <td className="px-3 py-2">{ageLabel(card.ageDays)}</td>
              <td className="px-3 py-2">{card.subtaskTotal ? `${card.subtaskDone}/${card.subtaskTotal}` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CalendarMonth({ month, cards, onMonth, onOpen }: { month: string; cards: BoardCard[]; onMonth: (month: string) => void; onOpen: (card: BoardCard) => void }) {
  const [year, monthIndex] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, monthIndex - 1, 1));
  const startPad = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  const cells = [...Array.from({ length: startPad }, () => null), ...Array.from({ length: days }, (_, index) => index + 1)];
  function shift(delta: number) {
    const date = new Date(Date.UTC(year, monthIndex - 1 + delta, 1));
    onMonth(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <Button type="button" variant="ghost" onClick={() => shift(-1)}>Назад</Button>
        <h2 className="font-medium">{month}</h2>
        <Button type="button" variant="ghost" onClick={() => shift(1)}>Дальше</Button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-xs">
        {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((day) => <div key={day} className="px-1 text-muted-foreground">{day}</div>)}
        {cells.map((day, index) => {
          const iso = day ? `${month}-${String(day).padStart(2, "0")}` : "";
          const items = day ? cards.filter((card) => card.dueDate === iso) : [];
          return (
            <div key={`${iso}-${index}`} className="min-h-20 rounded-lg border border-border bg-card p-1">
              <div className="text-muted-foreground">{day ?? ""}</div>
              {items.map((card) => (
                <button key={card.id} type="button" className="mt-1 block w-full truncate text-left" onClick={() => onOpen(card)}>{card.code}</button>
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function SettingsDialog({ settings, onClose }: { settings: AppSettings; onClose: () => void }) {
  const [wip, setWip] = useState(settings.wipLimit);
  const [auto, setAuto] = useState(settings.autoReviewOnOpen);
  return (
    <form
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        await saveSettingsAction({ wipLimit: wip, autoReviewOnOpen: auto });
        window.location.reload();
      }}
    >
      <div className="w-full max-w-md space-y-3 rounded-2xl bg-card p-5" role="dialog" aria-label="Настройки доски">
        <h2 className="text-lg font-semibold">Колонка «В процессе»</h2>
        <label className="block text-sm">Лимит
          <input className={`${controlClass} mt-1`} type="number" min={1} max={20} value={wip} onChange={(event) => setWip(Number(event.target.value))} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={auto} onChange={(event) => setAuto(event.target.checked)} />
          При первом открытии переводить «Новую» в «Просмотрена»
        </label>
        <div className="flex gap-2">
          <Button type="submit">Сохранить</Button>
          <Button type="button" variant="ghost" onClick={onClose}>Отмена</Button>
        </div>
      </div>
    </form>
  );
}

function beep() {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = 880;
  gain.gain.value = 0.03;
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.12);
}
