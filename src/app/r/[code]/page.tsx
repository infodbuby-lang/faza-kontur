import { notFound, redirect } from "next/navigation";

import { RequestView } from "@/components/request-view";
import { AccessGate } from "@/components/access-gate";
import { Shell } from "@/components/shell";
import { getDb, hasDatabase } from "@/db";
import { parseCode } from "@/lib/format";
import { requests } from "@/db/schema";
import { eq } from "drizzle-orm";
import { canViewRequest } from "@/lib/access";
import { getDetail } from "@/server/data";
import { getStaffSession } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function RequestPage({ params }: { params: Promise<{ code: string }> }) {
  if (!hasDatabase()) redirect("/");
  const session = await getStaffSession();
  if (!session) {
    return (
      <Shell links={[]}>
        <AccessGate />
      </Shell>
    );
  }
  const { code } = await params;
  const number = parseCode(decodeURIComponent(code));
  if (!number) notFound();
  const rows = await getDb().select().from(requests).where(eq(requests.number, number));
  if (!rows[0]) notFound();
  const viewer = {
    role: "staff" as const,
    name: session.name || "Сотрудник",
    deviceId: session.deviceId,
    department: session.department,
  };
  const detail = await getDetail(getDb(), rows[0].id, viewer, { anyStaff: true });
  if (!detail.ok) notFound();
  return (
    <Shell links={[{ href: "/", label: "Доска" }, { href: "/my", label: "Мои заявки" }]}>
      <RequestView detail={detail.data} writable={canViewRequest(rows[0], viewer)} />
    </Shell>
  );
}
