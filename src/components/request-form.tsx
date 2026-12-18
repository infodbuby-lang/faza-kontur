"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { FileDropzone, type PendingFile } from "@/components/file-dropzone";
import { Banner, Button, controlClass, Field } from "@/components/ui";
import { REQUEST_TYPES, URGENCIES } from "@/lib/constants";
import { fileProblem } from "@/lib/files";
import { checkDuplicateAction, createRequestAction } from "@/server/actions";

type Profile = { name: string | null; department: string | null };

export function RequestForm({ profile, mode = "staff" }: { profile: Profile; mode?: "staff" | "admin" }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [effect, setEffect] = useState("");
  const [department, setDepartment] = useState(profile.department ?? "");
  const [authorName, setAuthorName] = useState(profile.name ?? "");
  const [dueDate, setDueDate] = useState("");
  const [urgency, setUrgency] = useState("normal");
  const [type, setType] = useState("automation");
  const [links, setLinks] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [duplicates, setDuplicates] = useState<{ code: string; title: string }[]>([]);
  const [ignore, setIgnore] = useState(false);
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<{ code: string; id: string } | null>(null);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => {
      if (title.trim().length < 4 || department.trim().length < 2) {
        setDuplicates([]);
        return;
      }
      void checkDuplicateAction(title, department).then(setDuplicates);
    }, 400);
    return () => clearTimeout(timer);
  }, [title, department]);

  function onPaste(event: React.ClipboardEvent) {
    const images = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
    if (!images.length) return;
    event.preventDefault();
    setFiles((current) => [
      ...current,
      ...images.map((file) => ({
        id: crypto.randomUUID(),
        file: new File([file], file.name || `screenshot-${Date.now()}.png`, { type: file.type }),
        error: fileProblem({ name: file.name || "screenshot.png", type: file.type, size: file.size }) ?? undefined,
      })),
    ]);
  }

  async function submit(force: boolean) {
    setPending(true);
    setError("");
    const result = await createRequestAction({
      title,
      description,
      effect,
      department,
      authorName,
      dueDate,
      urgency,
      type,
      links,
      ignoreDuplicate: force || ignore,
    });
    if (!result.ok) {
      setPending(false);
      if (result.code === "duplicate" && result.duplicates) {
        setDuplicates(result.duplicates);
        setError("Похожая заявка уже есть");
        return;
      }
      setError(result.error);
      return;
    }
    const failed: string[] = [];
    for (const item of files) {
      if (item.error) continue;
      const body = new FormData();
      body.set("file", item.file);
      body.set("requestId", result.data.id);
      const response = await fetch("/api/upload", { method: "POST", body });
      if (!response.ok) failed.push(item.file.name);
    }
    setPending(false);
    if (failed.length) toast.error(`Заявка создана, но не все файлы загрузились: ${failed.join(", ")}`);
    if (mode === "admin") {
      toast.success(`Заявка ${result.data.code} создана`);
      router.push("/admin");
      router.refresh();
      return;
    }
    setCreated(result.data);
  }

  if (created) {
    const path = `/r/${created.code}`;
    return (
      <section className="mx-auto max-w-xl space-y-4 rounded-2xl border border-border bg-card p-6">
        <p className="text-sm text-muted-foreground">Заявка принята</p>
        <h1 className="font-mono text-3xl font-semibold">{created.code}</h1>
        <p className="text-sm">Сохраните ссылку: по ней можно дополнить описание, пока работа не завершена.</p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(window.location.origin + path);
              toast.success("Ссылка скопирована");
            }}
          >
            Скопировать ссылку
          </Button>
          <Button type="button" variant="ghost" onClick={() => router.push(path)}>
            Открыть заявку
          </Button>
        </div>
      </section>
    );
  }

  return (
    <form
      className="mx-auto max-w-2xl space-y-4"
      onPaste={onPaste}
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      <div>
        <h1 className="text-2xl font-semibold">{mode === "admin" ? "Новая заявка" : "Новая заявка на автоматизацию"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Напишите, как работа идёт сейчас и что должно получиться. Этого достаточно, чтобы начать.
        </p>
      </div>
      <Field label="Название">
        <input id="title" className={controlClass} required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Счета из почты сразу в 1С" />
      </Field>
      <Field label="Что сейчас делается и что нужно получить">
        <textarea className={`${controlClass} min-h-36`} required value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Сейчас бухгалтер вручную переносит счета из почты в 1С, около 40 минут в день. Нужно, чтобы вложение PDF само создавало черновик документа." />
      </Field>
      <Field label="Какой эффект" hint="Время, ошибки или деньги. Можно оставить пустым.">
        <textarea className={`${controlClass} min-h-20`} value={effect} onChange={(event) => setEffect(event.target.value)} placeholder="Около 3 часов в неделю и меньше ошибок в суммах" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Отдел">
          <input className={controlClass} required value={department} onChange={(event) => setDepartment(event.target.value)} placeholder="Бухгалтерия" />
        </Field>
        <Field label="Имя">
          <input className={controlClass} required value={authorName} onChange={(event) => setAuthorName(event.target.value)} placeholder="Марина Коваль" />
        </Field>
        <Field label="Желаемый срок">
          <input className={controlClass} type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
        </Field>
        <Field label="Срочность">
          <select className={controlClass} value={urgency} onChange={(event) => setUrgency(event.target.value)}>
            {URGENCIES.map((item) => (
              <option key={item.id} value={item.id}>{item.title}</option>
            ))}
          </select>
        </Field>
        <Field label="Тип">
          <select className={controlClass} value={type} onChange={(event) => setType(event.target.value)}>
            {REQUEST_TYPES.map((item) => (
              <option key={item.id} value={item.id}>{item.title}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Ссылки" hint="Адрес системы, таблица или пример письма.">
        <textarea className={`${controlClass} min-h-16`} value={links} onChange={(event) => setLinks(event.target.value)} placeholder="https://…" />
      </Field>
      <FileDropzone files={files} onChange={setFiles} />
      {duplicates.length ? (
        <Banner>
          Похожая заявка уже есть: {duplicates.map((item) => `${item.code} «${item.title}»`).join(", ")}.
        </Banner>
      ) : null}
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Отправляем…" : "Отправить заявку"}</Button>
        {duplicates.length ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => { setIgnore(true); void submit(true); }}>
            Всё равно отправить
          </Button>
        ) : null}
      </div>
    </form>
  );
}
