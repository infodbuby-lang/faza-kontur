import { describe, expect, it } from "vitest";

import { canViewRequest } from "@/lib/access";
import { dueTone, formatCode, parseCode } from "@/lib/format";
import { safePosition } from "@/lib/position";
import { titlesSimilar } from "@/lib/similarity";
import { average, median } from "@/lib/stats";

describe("номера и сроки", () => {
  it("форматирует номер заявки", () => {
    expect(formatCode(1)).toBe("ФЗ-0001");
    expect(parseCode("ФЗ-0012")).toBe(12);
  });

  it("подсвечивает просрочку и близкий срок", () => {
    expect(dueTone("2026-12-17", "new", "2026-12-18")).toBe("overdue");
    expect(dueTone("2026-12-19", "new", "2026-12-18")).toBe("soon");
    expect(dueTone(null, "new", "2026-12-18")).toBe("none");
  });
});

describe("позиции", () => {
  it("ставит карточку между соседними ключами", () => {
    const first = safePosition(null, null);
    const second = safePosition(first, null);
    const middle = safePosition(first, second);
    expect(first < middle && middle < second).toBe(true);
  });
});

describe("похожие заявки и доступ", () => {
  it("находит близкое название", () => {
    expect(titlesSimilar("Счета из почты в 1С", "Счета из почты сразу в 1С")).toBe(true);
    expect(titlesSimilar("Печать бейджей", "Дашборд отгрузки")).toBe(false);
  });

  it("показывает сотруднику только свои заявки", () => {
    const request = { deviceId: "device-a", authorName: "Марина", department: "Бухгалтерия" };
    expect(canViewRequest(request, { role: "staff", deviceId: "device-a" })).toBe(true);
    expect(canViewRequest(request, { role: "staff", deviceId: "device-b", name: "Марина", department: "Бухгалтерия" })).toBe(true);
    expect(canViewRequest(request, { role: "staff", deviceId: "device-b", name: "Игорь", department: "Продажи" })).toBe(false);
    expect(canViewRequest(request, { role: "admin" })).toBe(true);
  });
});

describe("статистика", () => {
  it("считает медиану и среднее", () => {
    expect(median([4, 1, 7])).toBe(4);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(average([2, 4])).toBe(3);
    expect(median([])).toBeNull();
  });
});
