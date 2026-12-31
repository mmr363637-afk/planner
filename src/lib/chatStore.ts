// ===== 💾 ذخیرهٔ گفت‌وگوهای دستیار (روی همین دستگاه) =====
//
// تا نسخهٔ ۱٫۳۶ گفت‌وگوها عمداً فقط در حافظهٔ همان صفحه بودند (نه در بکاپ، نه در
// سینک). درخواستِ کاربر برای نسخهٔ آفلاینِ APK این بود که «چت باید سیو شود»، پس
// حالا **پیش‌فرض روشن** است اما با سه محافظ:
//
//   ۱) مستقل از AppState: کلیدِ جدا در localStorage (`sp_ai_chats`). پس با
//      بکاپ/سینکِ ابریِ داده‌های درسی قاطی نمی‌شود مگر خودت خروجی بگیری.
//   ۲) سقفِ سخت: حداکثر `CHAT_MAX_MESSAGES_PER_SECTION` پیام در هر بخش و
//      `CHAT_MAX_TOTAL_CHARS` حرف در کل — تا localStorage (۵ مگابایت) پر نشود.
//   ۳) خاموش‌کردن = پاک‌شدن: با خاموش‌کردنِ ذخیره، هر چه ذخیره شده بود همان‌جا
//      پاک می‌شود و بعد از آن هیچ پیامی نوشته نمی‌شود.
//
// خواندن تحمل‌پذیر است: هر شکلِ خراب/قدیمی ⇒ گفت‌وگوی خالی، نه کرش.

import type { LibrarySource } from "./aiLibrary";

export const CHAT_STORE_KEY = "sp_ai_chats";
export const CHAT_PERSIST_KEY = "sp_ai_chat_persist";
/** سقفِ پیام در هر بخش (کاربر/دستیار با هم) */
export const CHAT_MAX_MESSAGES_PER_SECTION = 40;
/** سقفِ کلِ حرف‌های ذخیره‌شده — نگهبانِ حجمِ localStorage */
export const CHAT_MAX_TOTAL_CHARS = 60_000;
/**
 * سقفِ طولِ هر پیامِ ذخیره‌شده. از ۶٬۰۰۰ به ۱۲٬۰۰۰ رفت چون خلاصهٔ درسنامه حالا
 * ۴۰ تا ۸۰ خط است (حدود ۹–۱۰ هزار نویسه) و نباید در ذخیره بریده شود.
 */
export const CHAT_MAX_MESSAGE_CHARS = 12_000;
const STORE_VERSION = 1;

export interface StoredChatMessage {
  role: "user" | "assistant";
  content: string;
  sources?: LibrarySource[];
}

export interface StoredSection {
  section: string;
  updatedAt: number;
  messages: StoredChatMessage[];
}

export interface StoredChats {
  v: number;
  updatedAt: number;
  sections: StoredSection[];
}

/** آیا گفت‌وگوها روی همین دستگاه ذخیره شوند؟ (پیش‌فرض: بله) */
export function chatPersistenceEnabled(): boolean {
  try {
    return localStorage.getItem(CHAT_PERSIST_KEY) !== "0";
  } catch {
    return false;
  }
}

export function setChatPersistenceEnabled(on: boolean): void {
  try {
    if (on) localStorage.removeItem(CHAT_PERSIST_KEY);
    else {
      localStorage.setItem(CHAT_PERSIST_KEY, "0");
      localStorage.removeItem(CHAT_STORE_KEY);
    }
  } catch {
    /* ignore */
  }
}

function sanitizeMessage(message: unknown): StoredChatMessage | null {
  if (!message || typeof message !== "object") return null;
  const row = message as Record<string, unknown>;
  if (row.role !== "user" && row.role !== "assistant") return null;
  if (typeof row.content !== "string" || !row.content.trim()) return null;
  const sources = Array.isArray(row.sources)
    ? (row.sources as LibrarySource[]).filter((source) => source && typeof source.title === "string").slice(0, 4)
    : undefined;
  return {
    role: row.role,
    content: row.content.slice(0, CHAT_MAX_MESSAGE_CHARS),
    ...(sources && sources.length > 0 ? { sources } : {}),
  };
}

/**
 * بریدنِ گفت‌وگوها به سقف‌ها — جدا از ذخیره‌سازی تا قابلِ تست باشد.
 * ترتیب: بخش‌های تازه‌تر اول می‌مانند؛ در هر بخش آخرین پیام‌ها؛ و در آخر اگر
 * حجم از سقف گذشت، قدیمی‌ترین بخش‌ها کنار می‌روند.
 */
export function trimChats(sections: StoredSection[]): StoredSection[] {
  const sorted = [...sections]
    .filter((section) => section.messages.length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((section) => ({
      ...section,
      messages: section.messages.slice(-CHAT_MAX_MESSAGES_PER_SECTION),
    }));

  const kept: StoredSection[] = [];
  let chars = 0;
  for (const section of sorted) {
    const size = section.messages.reduce((sum, message) => sum + message.content.length, 0);
    if (kept.length > 0 && chars + size > CHAT_MAX_TOTAL_CHARS) continue;
    kept.push(section);
    chars += size;
  }
  return kept;
}

export function loadChats(): Record<string, StoredChatMessage[]> {
  if (!chatPersistenceEnabled()) return {};
  try {
    const raw = localStorage.getItem(CHAT_STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<StoredChats>;
    if (!parsed || parsed.v !== STORE_VERSION || !Array.isArray(parsed.sections)) return {};
    const out: Record<string, StoredChatMessage[]> = {};
    for (const section of parsed.sections) {
      if (!section || typeof section.section !== "string") continue;
      const messages = (section.messages ?? [])
        .map(sanitizeMessage)
        .filter((message): message is StoredChatMessage => message !== null)
        .slice(-CHAT_MAX_MESSAGES_PER_SECTION);
      if (messages.length > 0) out[section.section] = messages;
    }
    return out;
  } catch {
    return {};
  }
}

/** ذخیرهٔ وضعیتِ گفت‌وگوها (اگر ذخیره خاموش باشد، چیزی نوشته نمی‌شود) */
export function saveChats(sections: Record<string, StoredChatMessage[]>): void {
  if (!chatPersistenceEnabled()) return;
  try {
    const list: StoredSection[] = Object.entries(sections)
      .map(([section, messages]) => ({
        section,
        updatedAt: Date.now(),
        messages: (messages ?? [])
          .map(sanitizeMessage)
          .filter((message): message is StoredChatMessage => message !== null),
      }))
      .filter((section) => section.messages.length > 0);
    const trimmed = trimChats(list);
    if (trimmed.length === 0) {
      localStorage.removeItem(CHAT_STORE_KEY);
      return;
    }
    const payload: StoredChats = { v: STORE_VERSION, updatedAt: Date.now(), sections: trimmed };
    localStorage.setItem(CHAT_STORE_KEY, JSON.stringify(payload));
  } catch {
    /* حافظه پر بود یا حالتِ خصوصی — گفت‌وگو در حافظهٔ همان صفحه می‌ماند */
  }
}

export function clearStoredChats(): void {
  try {
    localStorage.removeItem(CHAT_STORE_KEY);
  } catch {
    /* ignore */
  }
}

/** خلاصهٔ آماریِ چیزی که ذخیره شده (برای نمایش در تنظیمات) */
export function chatStats(): { sections: number; messages: number; chars: number } {
  const chats = loadChats();
  const sections = Object.keys(chats);
  let messages = 0;
  let chars = 0;
  for (const key of sections) {
    messages += chats[key].length;
    chars += chats[key].reduce((sum, message) => sum + message.content.length, 0);
  }
  return { sections: sections.length, messages, chars };
}

/** خروجیِ JSONِ گفت‌وگوها برای نگه‌داری/انتقال دستی (بدونِ هیچ سروری) */
export function exportChatsJson(): string {
  return JSON.stringify({ v: STORE_VERSION, exportedAt: new Date().toISOString(), sections: loadChats() }, null, 2);
}
