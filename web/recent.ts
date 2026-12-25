import { type Language, validRoomId, isLanguage } from "../shared/languages.ts";
type Recent = { id: string; language: Language; time: number };
export function recent(): Recent[] {
  try {
    return JSON.parse(localStorage.runisonRecent || "[]").filter(
      (r: Recent) =>
        typeof r.id === "string" &&
        validRoomId(r.id) &&
        isLanguage(r.language) &&
        Number.isFinite(r.time),
    );
  } catch {
    return [];
  }
}
export function remember(id: string, language: Language) {
  try {
    localStorage.runisonRecent = JSON.stringify(
      [
        { id, language, time: Date.now() },
        ...recent().filter((r) => r.id !== id),
      ].slice(0, 5),
    );
  } catch {}
}
