export function SetupScreen() {
  return (
    <section className="mx-auto max-w-lg space-y-3 rounded-2xl border border-border bg-card p-6">
      <h1 className="text-xl font-semibold">База ещё не подключена</h1>
      <p className="text-sm text-muted-foreground">
        Задайте DATABASE_URL, выполните миграцию и seed. Пока этого нет, заявки сохранять некуда.
      </p>
    </section>
  );
}
