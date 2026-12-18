"use client";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <h1 className="text-xl font-semibold">Не получилось открыть страницу</h1>
      <p className="mt-2 text-sm text-muted-foreground">Данные не потеряны. Можно попробовать ещё раз.</p>
      <button className="mt-4 rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground" type="button" onClick={reset}>
        Ещё раз
      </button>
    </main>
  );
}
