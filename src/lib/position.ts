import { generateKeyBetween } from "fractional-indexing";

export function positionBetween(prev: string | null, next: string | null) {
  return generateKeyBetween(prev, next);
}

export function safePosition(prev: string | null, next: string | null) {
  try {
    if (prev && next && prev >= next) return generateKeyBetween(prev, null);
    return generateKeyBetween(prev, next);
  } catch {
    return generateKeyBetween(prev, null);
  }
}

export function positionAtStart(first: string | null) {
  return generateKeyBetween(null, first);
}

export function positionAtEnd(last: string | null) {
  return generateKeyBetween(last, null);
}
