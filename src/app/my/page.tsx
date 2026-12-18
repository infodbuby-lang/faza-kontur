import Link from "next/link";

import { AccessGate } from "@/components/access-gate";
import { SetupScreen } from "@/components/setup-screen";
import { Shell } from "@/components/shell";
import { hasDatabase } from "@/db";
import { labelOf, STATUSES } from "@/lib/constants";
import { listMine } from "@/server/data";
import { getDb } from "@/db";
import { getStaffSession } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function MyPage() {
  if (!hasDatabase()) return <Shell links={[]}><SetupScreen /></Shell>;
  const session = await getStaffSession();
  if (!session) return <Shell links={[]}><AccessGate /></Shell>;
  const items = await listMine(getDb(), {
    role: "staff",
    name: session.name || "Сотрудник",
    deviceId: session.deviceId,
    department: session.department,
  });
  return (
    <Shell links={[{ href: "/", label: "Новая заявка" }, { href: "/my", label: "Мои заявки" }]}>
      <h1 className="text-2xl font-semibold">Мои заявки</h1>
      {items.length === 0 ? (
        <p className="mt-6 text-sm text-muted-foreground">Пока пусто. Новая заявка займёт пару минут.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <Link href={`/r/${item.code}`} className="block rounded-xl border border-border bg-card px-4 py-3 hover:bg-muted">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{item.code} · {item.title}</span>
                  <span className="text-sm text-muted-foreground">{labelOf(STATUSES, item.status)}</span>
                </div>
                {item.lastComment ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item.lastComment}</p> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
