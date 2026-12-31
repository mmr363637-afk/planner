// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CHAT_MAX_MESSAGES_PER_SECTION,
  CHAT_MAX_TOTAL_CHARS,
  CHAT_STORE_KEY,
  chatPersistenceEnabled,
  chatStats,
  clearStoredChats,
  exportChatsJson,
  loadChats,
  saveChats,
  setChatPersistenceEnabled,
  trimChats,
} from "../chatStore";

const msg = (content: string) => ({ role: "user" as const, content });

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  localStorage.clear();
});

describe("💾 ذخیرهٔ گفت‌وگوهای دستیار", () => {
  it("پیش‌فرض روشن است: پیام می‌نشیند و با بازکردنِ دوباره برمی‌گردد", () => {
    expect(chatPersistenceEnabled()).toBe(true);
    saveChats({
      home: [
        { role: "user", content: "از کجا شروع کنم؟" },
        {
          role: "assistant",
          content: "با یک قدمِ ۲۰ دقیقه‌ای.",
          sources: [{ index: 1, id: "cardio/as", title: "تنگی آئورت", subject: "قلب", url: "https://x/as.html" }],
        },
      ],
    });
    const chats = loadChats();
    expect(chats.home).toHaveLength(2);
    expect(chats.home[1].sources?.[0].title).toBe("تنگی آئورت");
    expect(chatStats()).toMatchObject({ sections: 1, messages: 2 });
  });

  it("خاموش‌کردن = پاک‌شدن؛ بعد از آن هیچ پیامی نوشته نمی‌شود", () => {
    saveChats({ home: [msg("سلام")] });
    expect(localStorage.getItem(CHAT_STORE_KEY)).toBeTruthy();
    setChatPersistenceEnabled(false);
    expect(localStorage.getItem(CHAT_STORE_KEY)).toBeNull();
    saveChats({ home: [msg("پیامِ تازه")] });
    expect(localStorage.getItem(CHAT_STORE_KEY)).toBeNull();
    expect(loadChats()).toEqual({});
    setChatPersistenceEnabled(true);
  });

  it("سقفِ هر بخش و سقفِ حجم رعایت می‌شود (localStorage پر نشود)", () => {
    const many = Array.from({ length: CHAT_MAX_MESSAGES_PER_SECTION + 15 }, (_, index) => msg(`پیام ${index}`));
    saveChats({ home: many });
    const saved = loadChats().home;
    expect(saved).toHaveLength(CHAT_MAX_MESSAGES_PER_SECTION);
    expect(saved[0].content).toBe("پیام 15");

    const huge = Array.from({ length: 8 }, (_, section) => ({
      section: `s${section}`,
      updatedAt: 1000 + section,
      messages: [msg("x".repeat(CHAT_MAX_TOTAL_CHARS / 4))],
    }));
    const trimmed = trimChats(huge);
    const chars = trimmed.reduce((sum, section) => sum + section.messages.reduce((inner, message) => inner + message.content.length, 0), 0);
    expect(chars).toBeLessThanOrEqual(CHAT_MAX_TOTAL_CHARS);
    // تازه‌ترین بخش‌ها می‌مانند
    expect(trimmed[0].section).toBe("s7");
  });

  it("دادهٔ خراب یا نسخهٔ ناشناخته ⇒ گفت‌وگوی خالی، نه کرش", () => {
    localStorage.setItem(CHAT_STORE_KEY, "{این JSON نیست");
    expect(loadChats()).toEqual({});
    localStorage.setItem(CHAT_STORE_KEY, JSON.stringify({ v: 99, sections: [] }));
    expect(loadChats()).toEqual({});
    localStorage.setItem(CHAT_STORE_KEY, JSON.stringify({ v: 1, sections: [{ section: "home", messages: [{ role: "hacker", content: "x" }] }] }));
    expect(loadChats()).toEqual({});
  });

  it("پیامِ خالی یا خیلی بلند مهار می‌شود", () => {
    saveChats({ home: [msg("   "), msg("y".repeat(20_000))] });
    const saved = loadChats().home;
    expect(saved).toHaveLength(1);
    expect(saved[0].content.length).toBeLessThan(20_000);
  });

  it("خلاصهٔ ۸۰ خطی در ذخیره بریده نمی‌شود", () => {
    const long = Array.from({ length: 80 }, (_, index) => `• خطِ ${index + 1}: ${"جزئیات ".repeat(4)}`).join("\n");
    saveChats({ lessons: [{ role: "assistant", content: long }] });
    const saved = loadChats().lessons[0].content;
    expect(saved).toBe(long);
    expect(saved.split("\n")).toHaveLength(80);
  });

  it("خروجیِ JSON برای انتقال دستی، گفت‌وگوها را دارد و پاک‌کردن هم کار می‌کند", () => {
    saveChats({ stats: [msg("گزارشِ هفته")] });
    const exported = JSON.parse(exportChatsJson()) as { sections: Record<string, { content: string }[]> };
    expect(exported.sections.stats[0].content).toBe("گزارشِ هفته");
    clearStoredChats();
    expect(loadChats()).toEqual({});
  });
});
