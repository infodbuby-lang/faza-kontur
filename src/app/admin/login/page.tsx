"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, controlClass, Field } from "@/components/ui";
import { loginAdminAction } from "@/server/actions";

export default function AdminLoginPage() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const router = useRouter();

  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-4">
      <form
        className="w-full space-y-4 rounded-2xl border border-border bg-card p-6"
        onSubmit={async (event) => {
          event.preventDefault();
          setPending(true);
          const result = await loginAdminAction(pin);
          setPending(false);
          if (!result.ok) {
            setError(result.error);
            return;
          }
          router.push("/admin");
          router.refresh();
        }}
      >
        <h1 className="text-2xl font-semibold">Доска исполнителя</h1>
        <p className="text-sm text-muted-foreground">Вход по PIN. Сотрудникам эта страница не нужна.</p>
        <Field label="PIN">
          <input className={controlClass} type="password" autoComplete="current-password" value={pin} onChange={(event) => setPin(event.target.value)} autoFocus />
        </Field>
        {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
        <Button type="submit" disabled={pending}>{pending ? "Проверяем…" : "Войти"}</Button>
      </form>
    </main>
  );
}
