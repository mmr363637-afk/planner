import { describe, expect, it } from "vitest";
import { parseTransferFile, transferCounts, TRANSFER_MAX_BYTES } from "../stateTransfer";
import { EMPTY_STATE } from "../stateIO";

const SUBJECT = { id: "s1", name: "زیست", color: "#f00", priority: "high", createdAt: 1 };
const TOPIC = {
  id: "t1", subjectId: "s1", name: "سلول", volume: 1, estimatedMinutes: 60,
  priority: "high", difficulty: 2, status: "learning", createdAt: 1,
};
const SESSION = {
  id: "se1", topicId: "t1", date: "2026-01-01", durationMinutes: 30,
  startedAt: 1, endedAt: 2, mode: "free",
};

describe("parseTransferFile — فایل انتقال دستی (دانلود ← اعمال)", () => {
  it("خروجیِ استاندارد اپ ({version, exportedAt, data}) را می‌خواند", () => {
    const text = JSON.stringify({
      version: 1,
      exportedAt: "2026-12-28T10:00:00.000Z",
      data: { subjects: [SUBJECT], topics: [TOPIC], sessions: [SESSION] },
    });
    const parsed = parseTransferFile(text);
    expect(parsed).not.toBeNull();
    expect(parsed!.exportedAt).toBe("2026-12-28T10:00:00.000Z");
    expect(parsed!.counts).toEqual({ subjects: 1, topics: 1, sessions: 1, tasks: 0, flashcards: 0 });
    expect(parsed!.state.subjects[0].name).toBe("زیست");
  });

  it("وضعیتِ خام (بدون روکش) را هم می‌پذیرد و exportedAt آن null است", () => {
    const text = JSON.stringify({ subjects: [SUBJECT], topics: [TOPIC] });
    const parsed = parseTransferFile(text);
    expect(parsed).not.toBeNull();
    expect(parsed!.exportedAt).toBeNull();
    expect(parsed!.state.topics).toHaveLength(1);
  });

  it("exportedAt نامعتبر، کل فایل را رد نمی‌کند", () => {
    const text = JSON.stringify({
      exportedAt: "نه-تاریخ",
      data: { subjects: [SUBJECT], topics: [] },
    });
    const parsed = parseTransferFile(text);
    expect(parsed).not.toBeNull();
    expect(parsed!.exportedAt).toBeNull();
  });

  it("JSON خراب و شکل‌های بی‌ربط را رد می‌کند", () => {
    expect(parseTransferFile("{not json")).toBeNull();
    expect(parseTransferFile("42")).toBeNull();
    expect(parseTransferFile("[]")).toBeNull();
    expect(parseTransferFile(JSON.stringify({ hello: "world" }))).toBeNull();
    expect(parseTransferFile(JSON.stringify({ data: { topics: [] } }))).toBeNull();
    expect(parseTransferFile(JSON.stringify({ subjects: "x", topics: [] }))).toBeNull();
    // آیتم بدون id ⇒ اعتبارسنجیِ وضعیت ردش می‌کند
    expect(parseTransferFile(JSON.stringify({ subjects: [{ name: "x" }], topics: [] }))).toBeNull();
  });

  it("transferCounts روی وضعیت خالی صفر است و سقف حجم تعریف شده", () => {
    expect(transferCounts(EMPTY_STATE)).toEqual({
      subjects: 0, topics: 0, sessions: 0, tasks: 0, flashcards: 0,
    });
    expect(TRANSFER_MAX_BYTES).toBe(20 * 1024 * 1024);
  });
});
