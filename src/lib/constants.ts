export const STATUSES = [
  {
    id: "new",
    title: "Новая",
    rule: "Попадает сюда сразу после отправки. Лимита нет.",
  },
  {
    id: "reviewed",
    title: "Просмотрена",
    rule: "Исполнитель прочитал заявку, заказчик видит эту отметку. Лимита нет.",
  },
  {
    id: "in_progress",
    title: "В процессе",
    rule: "Работа начата. Лимит незавершённой работы настраивается, по умолчанию 5.",
  },
  {
    id: "done",
    title: "Выполнена",
    rule: "Нужен результат. Незакрытые подзадачи — предупреждение, не запрет. На доске последние 30 дней, остальное в архиве.",
  },
  {
    id: "deleted",
    title: "Удалена",
    rule: "Обязательна причина. Заявку можно восстановить.",
  },
] as const;

export type Status = (typeof STATUSES)[number]["id"];

export const URGENCIES = [
  { id: "low", title: "Низкая" },
  { id: "normal", title: "Обычная" },
  { id: "high", title: "Высокая" },
  { id: "critical", title: "Критичная" },
] as const;

export type Urgency = (typeof URGENCIES)[number]["id"];

export const REQUEST_TYPES = [
  { id: "automation", title: "Автоматизация" },
  { id: "integration", title: "Интеграция" },
  { id: "report", title: "Отчёт или дашборд" },
  { id: "software", title: "Новое ПО" },
  { id: "improvement", title: "Доработка" },
  { id: "consultation", title: "Консультация" },
] as const;

export type RequestType = (typeof REQUEST_TYPES)[number]["id"];

export const PRIORITIES = [
  { id: 1, title: "Срочно разобрать" },
  { id: 2, title: "Обычный" },
  { id: 3, title: "Может подождать" },
  { id: 4, title: "Когда будет окно" },
] as const;

export const DEFAULT_TEMPLATES: Record<RequestType, string[]> = {
  automation: [
    "Описать текущий процесс",
    "Собрать примеры",
    "Сделать решение",
    "Проверить на реальных данных",
    "Передать сотрудникам",
  ],
  integration: ["Анализ", "Доступы", "Разработка", "Тест", "Обучение пользователей"],
  report: ["Какие цифры нужны", "Источники данных", "Макет", "Проверка цифр", "Публикация"],
  software: ["Требования", "Сравнение вариантов", "Установка", "Настройка", "Обучение"],
  improvement: ["Что не так сейчас", "Правка", "Проверка", "Выкладка"],
  consultation: ["Уточнить вопрос", "Разобрать варианты", "Дать рекомендацию"],
};

export const DONE_WINDOW_DAYS = 30;
export const DEFAULT_WIP = 5;
export const STALE_DAYS = 7;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const FILE_ACCEPT =
  "image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.csv,.zip,.7z,.rar";

export const ALLOWED_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "gif",
  "webp",
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "odt",
  "ods",
  "csv",
  "zip",
  "7z",
  "rar",
]);

export function labelOf<T extends string>(
  list: readonly { id: T; title: string }[],
  id: T,
) {
  return list.find((item) => item.id === id)?.title ?? id;
}
