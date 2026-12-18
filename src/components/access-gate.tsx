"use client";

import { useState } from "react";

import { Button, controlClass, Field } from "@/components/ui";
import { unlockAction } from "@/server/actions";

export function AccessGate() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  return (
    <form
      className="mx-auto max-w-md space-y-4 rounded-2xl border border-border bg-card p-6"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        setError("");
        const result = await unlockAction(code);
        setPending(false);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        window.location.reload();
      }}
    >
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">ФАЗАБЕЛ</p>
        <h1 className="mt-1 text-2xl font-semibold">Заявка на автоматизацию</h1>
        <p className="mt-2 text-sm text-muted-foreground">Введите общий код доступа. Регистрация не нужна.</p>
      </div>
      <Field label="Код доступа">
        <input className={controlClass} value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" autoFocus />
      </Field>
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Проверяем…" : "Продолжить"}</Button>
    </form>
  );
}
