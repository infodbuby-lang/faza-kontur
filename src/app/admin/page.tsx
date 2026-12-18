import { redirect } from "next/navigation";

import { BoardApp } from "@/components/board";
import { SetupScreen } from "@/components/setup-screen";
import { Shell } from "@/components/shell";
import { getDb, hasDatabase } from "@/db";
import { parseFilters } from "@/lib/filters";
import { getSettings, listBoard } from "@/server/data";
import { getAdminSession } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!hasDatabase()) {
    return (
      <Shell links={[]}>
        <SetupScreen />
      </Shell>
    );
  }
  const admin = await getAdminSession();
  if (!admin) redirect("/admin/login");
  const params = await searchParams;
  const filters = parseFilters(params);
  const db = getDb();
  const settings = await getSettings(db);
  const board = await listBoard(db, filters, settings);
  const card = typeof params.card === "string" ? params.card : null;
  return (
    <Shell links={[{ href: "/admin", label: "Доска" }, { href: "/admin/stats", label: "Статистика" }]}>
      <BoardApp
        initialCards={board.cards}
        archiveCount={board.archiveCount}
        departments={board.departments}
        tags={board.tags}
        settings={settings}
        filters={filters}
        card={card}
      />
    </Shell>
  );
}
