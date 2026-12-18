import { AccessGate } from "@/components/access-gate";
import { BoardApp } from "@/components/board";
import { SetupScreen } from "@/components/setup-screen";
import { Shell } from "@/components/shell";
import { getDb, hasDatabase } from "@/db";
import { parseFilters } from "@/lib/filters";
import { getSettings, listBoard } from "@/server/data";
import { logoutStaffAction } from "@/server/actions";
import { getStaffSession } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!hasDatabase()) return <Shell links={[]}><SetupScreen /></Shell>;
  const session = await getStaffSession();
  if (!session) {
    return (
      <Shell links={[]}>
        <AccessGate />
      </Shell>
    );
  }
  const params = await searchParams;
  const filters = parseFilters(params);
  const db = getDb();
  const settings = await getSettings(db);
  const board = await listBoard(db, filters, settings);
  const card = typeof params.card === "string" ? params.card : null;
  return (
    <Shell
      links={[{ href: "/", label: "Доска" }, { href: "/my", label: "Мои заявки" }]}
      action={
        <form action={logoutStaffAction}>
          <button className="text-sm text-muted-foreground" type="submit">Выйти</button>
        </form>
      }
    >
      <BoardApp
        initialCards={board.cards}
        archiveCount={board.archiveCount}
        departments={board.departments}
        tags={board.tags}
        settings={settings}
        filters={filters}
        card={card}
        readOnly
      />
    </Shell>
  );
}
