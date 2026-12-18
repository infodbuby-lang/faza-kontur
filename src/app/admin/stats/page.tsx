import Link from "next/link";
import { redirect } from "next/navigation";

import { Shell } from "@/components/shell";
import { getDb, hasDatabase } from "@/db";
import { STATUSES, labelOf, type Status } from "@/lib/constants";
import { todayInMinsk } from "@/lib/format";
import { statsReport } from "@/server/data";
import { getAdminSession } from "@/server/session";

export const dynamic = "force-dynamic";

function shiftDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function hours(value: number | null) {
  if (value === null) return "—";
  if (value < 48) return `${value.toFixed(1)} ч`;
  return `${(value / 24).toFixed(1)} дн`;
}

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!hasDatabase()) redirect("/admin");
  const admin = await getAdminSession();
  if (!admin) redirect("/admin/login");
  const params = await searchParams;
  const today = todayInMinsk();
  const from = typeof params.from === "string" ? params.from : shiftDays(today, -90);
  const to = typeof params.to === "string" ? params.to : today;
  const report = await statsReport(getDb(), from, to);
  const maxWeek = Math.max(1, ...report.weeks.map((week) => week.count));
  return (
    <Shell links={[{ href: "/admin", label: "Доска" }, { href: "/admin/stats", label: "Статистика" }]}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold">Статистика</h1>
        <div className="flex gap-3 text-sm">
          <a className="underline" href="/api/export?format=csv">CSV</a>
          <a className="underline" href="/api/export?format=json">JSON-копия</a>
        </div>
      </div>
      <form className="mt-4 flex flex-wrap gap-2" method="get">
        <input className="rounded-lg border border-border bg-card px-3 py-2 text-sm" type="date" name="from" defaultValue={from} aria-label="С" />
        <input className="rounded-lg border border-border bg-card px-3 py-2 text-sm" type="date" name="to" defaultValue={to} aria-label="По" />
        <button className="rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground" type="submit">Показать</button>
      </form>
      <p className="mt-4 text-sm text-muted-foreground">Заявок за период: {report.total}</p>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Bars title="По статусам" rows={report.byStatus.map((row) => ({ ...row, name: labelOf(STATUSES, row.name as Status) }))} />
        <Bars title="По отделам" rows={report.byDepartment} />
        <Bars title="По типам" rows={report.byType} />
      </div>
      <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Среднее до «Выполнена»" value={hours(report.cycleAvg)} />
        <Stat label="Медиана до «Выполнена»" value={hours(report.cycleMedian)} />
        <Stat label="Среднее до просмотра" value={hours(report.reactionAvg)} />
        <Stat label="Медиана до просмотра" value={hours(report.reactionMedian)} />
      </dl>
      <section className="mt-6">
        <h2 className="font-medium">Нагрузка по неделям</h2>
        <ul className="mt-2 space-y-1">
          {report.weeks.length === 0 ? <li className="text-sm text-muted-foreground">За период заявок нет.</li> : null}
          {report.weeks.map((week) => (
            <li key={week.week} className="flex items-center gap-2 text-sm">
              <span className="w-24 font-mono">{week.week}</span>
              <span className="h-2 rounded bg-primary" style={{ width: `${(week.count / maxWeek) * 100}%` }} />
              <span>{week.count}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="mt-6">
        <h2 className="font-medium">Просроченные</h2>
        {report.overdue.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Просроченных нет.</p> : (
          <ul className="mt-2 space-y-1 text-sm">
            {report.overdue.map((item) => <li key={item.code}><Link className="underline" href={`/admin?card=${item.code.replace(/\D/g, "").replace(/^0+/, "") || "0"}`}>{item.code}</Link> {item.title} · {item.department} · срок {item.dueDate}</li>)}
          </ul>
        )}
      </section>
      <section className="mt-6">
        <h2 className="font-medium">Самые старые открытые</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {report.oldest.map((item) => <li key={item.code}>{item.code} · {item.title} · {item.ageDays} дн.</li>)}
        </ul>
      </section>
    </Shell>
  );
}

function Bars({ title, rows }: { title: string; rows: { name: string; count: number }[] }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <section className="rounded-xl border border-border bg-card p-3">
      <h2 className="text-sm font-medium">{title}</h2>
      <ul className="mt-2 space-y-1">
        {rows.length === 0 ? <li className="text-sm text-muted-foreground">Нет данных</li> : null}
        {rows.map((row) => (
          <li key={row.name} className="text-sm">
            <div className="flex justify-between"><span>{row.name}</span><span>{row.count}</span></div>
            <div className="h-1.5 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${(row.count / max) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xl font-semibold">{value}</dd>
    </div>
  );
}
