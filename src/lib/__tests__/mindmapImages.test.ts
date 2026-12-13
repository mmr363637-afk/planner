import { describe, expect, it } from "vitest";
import {
  IDENTITY_TRANSFORM,
  MAX_SCALE,
  applyPinch,
  clampPan,
  clampScale,
  gestureMove,
  gestureStart,
  mindmapUrl,
  panBy,
  zoomAtPoint,
} from "../mindmapImages";
import { preferredKind } from "../cardQuiz";
import type { Flashcard } from "../../types";

describe("ریاضیات زوم مایندمپ (پینچ دو انگشتی + پن آزاد)", () => {
  it("مقیاس بین ۱ و ۸ محدود می‌شود", () => {
    expect(clampScale(0.2)).toBe(1);
    expect(clampScale(99)).toBe(MAX_SCALE);
    expect(clampScale(Number.NaN)).toBe(1);
  });

  it("در مقیاس ۱ پن بی‌معناست و به مرکز برمی‌گردد", () => {
    expect(panBy(IDENTITY_TRANSFORM, 120, -80)).toEqual(IDENTITY_TRANSFORM);
    expect(clampPan({ scale: 1, x: 50, y: -50 })).toEqual(IDENTITY_TRANSFORM);
  });

  it("زوم حول نقطه، همان نقطه را زیر اشاره‌گر نگه می‌دارد", () => {
    const t = { scale: 2, x: 30, y: -10 };
    const z = zoomAtPoint(t, 1.5, 100, 40);
    expect(z.scale).toBe(3);
    // نقطهٔ (100,40) در فضای تصویر ثابت می‌ماند: (c - offset) * scale ثابت است
    const before = { x: (100 - t.x) / t.scale, y: (40 - t.y) / t.scale };
    const after = { x: (100 - z.x) / z.scale, y: (40 - z.y) / z.scale };
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("پینچ دوبرابری، مقیاس را دوبرابر و مرکز را دنبال می‌کند", () => {
    const start = { scale: 1, x: 0, y: 0 };
    const t = applyPinch(start, { x: 0, y: 0 }, { x: 10, y: 20 }, 2);
    expect(t.scale).toBe(2);
    expect(t.x).toBe(10);
    expect(t.y).toBe(20);
  });

  it("ژست یک‌انگشتی وقتی زوم نشده بی‌اثر است و وقتی زوم شده‌ایم پن می‌کند", () => {
    const g1 = gestureStart(IDENTITY_TRANSFORM, [{ x: 5, y: 5 }])!;
    expect(gestureMove(g1, [{ x: 105, y: 55 }])).toEqual(IDENTITY_TRANSFORM);

    const zoomed = { scale: 3, x: 0, y: 0 };
    const g2 = gestureStart(zoomed, [{ x: 0, y: 0 }])!;
    const moved = gestureMove(g2, [{ x: 40, y: -25 }]);
    expect(moved).toMatchObject({ scale: 3, x: 40, y: -25 });
  });

  it("ژست دو انگشتی از فاصله‌ها مقیاس می‌سازد", () => {
    const g = gestureStart({ scale: 2, x: 0, y: 0 }, [
      { x: -50, y: 0 },
      { x: 50, y: 0 },
    ])!;
    expect(g.distance).toBe(100);
    const moved = gestureMove(g, [
      { x: -75, y: 0 },
      { x: 75, y: 0 },
    ]);
    expect(moved.scale).toBeCloseTo(3);
  });
});

describe("mindmapUrl", () => {
  it("مسیر نسبی را به پایهٔ اپ می‌چسباند و نشانی کامل را دست نمی‌زند", () => {
    expect(mindmapUrl("mindmaps/ent/x.webp")).toMatch(/(^|\/)mindmaps\/ent\/x\.webp$/);
    expect(mindmapUrl("/mindmaps/ent/x.webp")).toMatch(/mindmaps\/ent\/x\.webp$/);
    expect(mindmapUrl("https://cdn.example/x.webp")).toBe("https://cdn.example/x.webp");
    expect(mindmapUrl("blob:abc")).toBe("blob:abc");
  });
});

describe("preferredKind — قالب بر اساس محتوا", () => {
  const card = (over: Partial<Flashcard>): Flashcard => ({
    id: "c", front: "؟", back: "جواب", ef: 2.5, intervalDays: 0, repetitions: 0,
    dueDate: "2026-01-01", lapses: 0, createdAt: 1, ...over,
  });

  it("سؤالِ مستقیم چهارگزینه‌ای می‌شود", () => {
    expect(preferredKind(card({ front: "شایع‌ترین علت درد حاد اسکروتوم کدام است؟", back: "پیچش بیضه" }))).toBe("mcq");
    expect(preferredKind(card({ front: "چهار میکروب شاخص عفونت گاز سگ را نام ببر", back: "پاستورلا و…" }))).toBe("mcq");
  });

  it("جملهٔ خبری جاخالی می‌شود", () => {
    expect(preferredKind(card({ front: "داروی خط اول درمان فشار خون، تیازید است", back: "تیازید" }))).toBe("cloze");
    expect(preferredKind(card({ front: "پیچش بیضه", back: "اورژانس ارولوژی" }))).toBe("cloze");
  });

  it("نشانهٔ {{…}} جاخالی است و سؤالِ با پاسخ بلند کلاسیک می‌ماند", () => {
    expect(preferredKind(card({ front: "داروی {{فوروزماید}} مدر است", back: "فوروزماید" }))).toBe("cloze");
    const longBack = "یک توضیح بسیار طولانی ".repeat(30);
    expect(preferredKind(card({ front: "همهٔ معیارها را توضیح دهید؟", back: longBack }))).toBe("classic");
  });

  it("quizKind ذخیره‌شده روی کارت اولویت دارد", () => {
    expect(preferredKind(card({ front: "کدام؟", back: "x", quizKind: "cloze" }))).toBe("cloze");
    expect(preferredKind(card({ front: "جمله خبری", back: "x", quizKind: "classic" }))).toBe("classic");
  });
});
