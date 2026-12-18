"use client";

import { useState } from "react";
import { toast } from "sonner";

import { FileDropzone, type PendingFile } from "@/components/file-dropzone";
import { Button, controlClass } from "@/components/ui";
import { labelOf, STATUSES } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import type { RequestDetail } from "@/lib/types";
import { commentAction, supplementAction } from "@/server/actions";

export function RequestView({ detail, writable = true }: { detail: RequestDetail; writable?: boolean }) {
  const [text, setText] = useState("");
  const [comment, setComment] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const locked = detail.status === "done" || detail.status === "deleted";

  return (
    <article className="mx-auto max-w-2xl space-y-6">
      <header>
        <p className="font-mono text-sm text-muted-foreground">{detail.code}</p>
        <h1 className="text-2xl font-semibold">{detail.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {labelOf(STATUSES, detail.status)} · {detail.department} · {detail.authorName}
        </p>
      </header>
      <section className="space-y-2 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-medium">Описание</h2>
        <p className="whitespace-pre-wrap text-sm">{detail.description}</p>
        {detail.result ? <p className="text-sm"><span className="font-medium">Результат: </span>{detail.result}</p> : null}
      </section>
      {detail.comments.length ? (
        <section className="space-y-2">
          <h2 className="text-sm font-medium">Комментарии</h2>
          <ul className="space-y-2">
            {detail.comments.map((item) => (
              <li key={item.id} className="rounded-xl border border-border bg-card px-3 py-2 text-sm">
                <p className="text-xs text-muted-foreground">{item.authorName} · {formatDate(item.createdAt)}</p>
                <p className="mt-1 whitespace-pre-wrap">{item.body}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {detail.attachments.length ? (
        <ul className="space-y-1 text-sm">
          {detail.attachments.map((file) => (
            <li key={file.id}>
              <a className="underline" href={`/api/files/${file.id}`}>{file.filename}</a>
            </li>
          ))}
        </ul>
      ) : null}
      {!writable ? null : locked ? (
        <p className="text-sm text-muted-foreground">Заявка закрыта, дополнить её уже нельзя. Новый вопрос — новая заявка.</p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (text.trim()) {
              const result = await supplementAction(detail.id, text);
              if (!result.ok) {
                toast.error(result.error);
                return;
              }
            }
            if (comment.trim()) {
              const result = await commentAction({ requestId: detail.id, body: comment });
              if (!result.ok) {
                toast.error(result.error);
                return;
              }
            }
            for (const item of files) {
              if (item.error) continue;
              const body = new FormData();
              body.set("file", item.file);
              body.set("requestId", detail.id);
              const response = await fetch("/api/upload", { method: "POST", body });
              if (!response.ok) toast.error(`Не загрузился файл ${item.file.name}`);
            }
            window.location.reload();
          }}
        >
          <label className="block text-sm font-medium">
            Дополнить описание
            <textarea className={`${controlClass} mt-1 min-h-24`} value={text} onChange={(event) => setText(event.target.value)} />
          </label>
          <label className="block text-sm font-medium">
            Комментарий
            <textarea className={`${controlClass} mt-1 min-h-20`} value={comment} onChange={(event) => setComment(event.target.value)} />
          </label>
          <FileDropzone files={files} onChange={setFiles} />
          <Button type="submit">Сохранить дополнение</Button>
        </form>
      )}
    </article>
  );
}
