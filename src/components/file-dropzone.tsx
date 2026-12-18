"use client";

import { ArrowUp, Check, X } from "lucide-react";
import { useId, useState } from "react";

import { FILE_ACCEPT, MAX_FILE_BYTES } from "@/lib/constants";
import { fileProblem } from "@/lib/files";
import { cn } from "@/lib/utils";

type Item = { id: string; file: File; error?: string };

export function FileDropzone({
  files,
  onChange,
  disabled,
}: {
  files: Item[];
  onChange: (files: Item[]) => void;
  disabled?: boolean;
}) {
  const inputId = useId();
  const [drag, setDrag] = useState<"idle" | "accept" | "reject">("idle");

  function take(list: FileList | File[]) {
    const next = [...files];
    for (const file of Array.from(list)) {
      const error = fileProblem({ name: file.name, type: file.type, size: file.size }) ?? undefined;
      next.push({ id: `${file.name}-${file.size}-${crypto.randomUUID()}`, file, error });
    }
    onChange(next);
  }

  return (
    <div>
      <input
        id={inputId}
        className="sr-only"
        type="file"
        multiple
        accept={FILE_ACCEPT}
        disabled={disabled}
        onChange={(event) => {
          if (event.target.files) take(event.target.files);
          event.target.value = "";
        }}
      />
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-describedby={`${inputId}-hint`}
        onClick={() => document.getElementById(inputId)?.click()}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            document.getElementById(inputId)?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          const item = event.dataTransfer.items?.[0];
          setDrag(!item || item.kind === "file" ? "accept" : "reject");
        }}
        onDragLeave={() => setDrag("idle")}
        onDrop={(event) => {
          event.preventDefault();
          setDrag("idle");
          if (event.dataTransfer.files?.length) take(event.dataTransfer.files);
        }}
        className={cn(
          "cursor-pointer rounded-xl border border-dashed border-border bg-muted/40 px-4 py-6 text-center",
          drag === "accept" && "border-primary bg-primary/10",
          drag === "reject" && "border-danger bg-danger/10",
        )}
      >
        <span className="mx-auto mb-2 grid size-9 place-items-center rounded-lg border border-border bg-card">
          {drag === "reject" ? <X className="size-4" /> : <ArrowUp className="size-4" />}
        </span>
        <p className="text-sm font-medium">
          {drag === "reject" ? "Этот файл не подойдёт" : drag === "accept" ? "Отпустите, чтобы приложить" : "Перетащите файлы или выберите"}
        </p>
        <p id={`${inputId}-hint`} className="mt-1 text-xs text-muted-foreground">
          Изображения, PDF, офисные документы и архивы, до {Math.round(MAX_FILE_BYTES / 1024 / 1024)} МБ. Скриншот можно вставить через Ctrl+V.
        </p>
      </div>
      {files.length ? (
        <ul className="mt-2 space-y-1" aria-label="Выбранные файлы">
          {files.map((item) => (
            <li key={item.id} className="flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1.5 text-sm">
              {item.error ? <X className="size-4 text-danger" /> : <Check className="size-4 text-ok" />}
              <span className="min-w-0 flex-1 truncate">{item.file.name}</span>
              <span className={cn("text-xs", item.error ? "text-danger" : "text-muted-foreground")}>
                {item.error ?? `${Math.ceil(item.file.size / 1024)} КБ`}
              </span>
              <button
                type="button"
                className="rounded p-1 text-muted-foreground hover:bg-muted"
                aria-label={`Убрать ${item.file.name}`}
                onClick={() => onChange(files.filter((file) => file.id !== item.id))}
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export type PendingFile = Item;
