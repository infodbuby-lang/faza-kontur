import { ALLOWED_EXTENSIONS, MAX_FILE_BYTES } from "@/lib/constants";

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.oasis.opendocument.text",
  "application/vnd.oasis.opendocument.spreadsheet",
  "text/csv",
  "application/zip",
  "application/x-zip-compressed",
  "application/x-7z-compressed",
  "application/vnd.rar",
  "application/x-rar-compressed",
  "application/octet-stream",
  "",
]);

export function extensionOf(filename: string) {
  const base = filename.split(/[/\\]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot >= 0 ? base.slice(dot + 1).toLowerCase() : "";
}

export function safeFilename(filename: string) {
  const base = (filename.split(/[/\\]/).pop() ?? "file").replace(/[\u0000-\u001f]/g, "");
  const cleaned = base.replace(/[^\w.\- ()а-яА-ЯёЁ]+/g, "_").slice(0, 180);
  return cleaned || "file";
}

export function fileProblem(file: { name: string; type: string; size: number }) {
  if (file.size > MAX_FILE_BYTES) return "Файл больше 10 МБ";
  const extension = extensionOf(file.name);
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return "Можно приложить изображение, PDF, офисный документ или архив";
  }
  if (file.type && !ALLOWED_MIME.has(file.type)) {
    return "Такой тип файла не принимается";
  }
  return null;
}
