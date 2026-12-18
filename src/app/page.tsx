import { AccessGate } from "@/components/access-gate";
import { RequestForm } from "@/components/request-form";
import { SetupScreen } from "@/components/setup-screen";
import { Shell } from "@/components/shell";
import { hasDatabase } from "@/db";
import { logoutStaffAction } from "@/server/actions";
import { getStaffSession } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (!hasDatabase()) return <Shell links={[]}><SetupScreen /></Shell>;
  const session = await getStaffSession();
  if (!session) {
    return (
      <Shell links={[]}>
        <AccessGate />
      </Shell>
    );
  }
  return (
    <Shell
      links={[{ href: "/", label: "Новая заявка" }, { href: "/my", label: "Мои заявки" }]}
      action={
        <form action={logoutStaffAction}>
          <button className="text-sm text-muted-foreground" type="submit">Выйти</button>
        </form>
      }
    >
      <RequestForm profile={{ name: session.name, department: session.department }} />
    </Shell>
  );
}
