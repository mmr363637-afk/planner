import { describe, expect, it } from "vitest";
import { DEFAULT_HOME_LAYOUT, HOME_CARD_META, moveHomeCard, resolveHomeLayout } from "../homeLayout";
import type { HomeCardLayout } from "../../types";

/**
 * چیدمانِ صفحهٔ اول (خانه).
 * کارت‌های حذف‌شده (ثبت فوق‌سریع، چالش هفتگی، محتوای آماده) دیگر در فهرست نیستند؛
 * شناسه‌های ناشناسِ قدیمی بی‌سروصدا دور ریخته می‌شوند.
 */

const ids = (layout: HomeCardLayout[]) => layout.map((c) => c.id);
const visibleIds = (layout: HomeCardLayout[]) => layout.filter((c) => c.visible).map((c) => c.id);

describe("چیدمانِ پیش‌فرضِ صفحهٔ اول", () => {
  it("کارهای امروز اولِ صفحه است و کارتِ محتوا دیگر در پیش‌فرض نیست", () => {
    const layout = resolveHomeLayout(undefined);
    expect(layout).toEqual(DEFAULT_HOME_LAYOUT.map((c) => ({ ...c })));
    expect(visibleIds(layout)[0]).toBe("tasks");
    expect(ids(layout)).not.toContain("contentLibrary");
  });

  it("هر شناسهٔ چیدمان، متایِ خودش را دارد (برچسب و آیکونِ فهرستِ تنظیمات)", () => {
    for (const card of DEFAULT_HOME_LAYOUT) {
      const meta = HOME_CARD_META.find((m) => m.id === card.id);
      expect(meta, card.id).toBeTruthy();
      expect(meta!.label.length).toBeGreaterThan(2);
      expect(meta!.icon.length).toBeGreaterThan(0);
    }
    expect(new Set(ids(DEFAULT_HOME_LAYOUT)).size).toBe(DEFAULT_HOME_LAYOUT.length);
  });
});

describe("کاربرِ قدیمی با چیدمانِ ذخیره‌شده", () => {
  it("کارتِ حذف‌شده را بی‌سروصدا کنار می‌گذارد و بقیه ترتیبشان را حفظ می‌کنند", () => {
    const saved = [
      { id: "contentLibrary", visible: true },
      { id: "quote", visible: true },
      { id: "tasks", visible: true },
    ] as unknown as HomeCardLayout[];
    const layout = resolveHomeLayout(saved);
    expect(ids(layout)).not.toContain("contentLibrary");
    expect(visibleIds(layout)).toEqual(["quote", "tasks"]);
  });

  it("جابه‌جاییِ صریحِ کاربر حفظ می‌شود", () => {
    const saved: HomeCardLayout[] = [
      { id: "tasks", visible: true },
      { id: "stats", visible: true },
      { id: "quote", visible: true },
    ];
    expect(visibleIds(resolveHomeLayout(saved))).toEqual(["tasks", "stats", "quote"]);
  });

  it("شناسهٔ ناشناس، تکراری و ردیفِ خالی را دور می‌ریزد و کارت‌های جاافتاده را اضافه می‌کند", () => {
    const saved = [
      { id: "tasks", visible: true },
      { id: "tasks", visible: false },
      { id: "not-a-card", visible: true },
      null,
    ] as unknown as HomeCardLayout[];
    const layout = resolveHomeLayout(saved);
    expect(ids(layout).filter((id) => id === "tasks")).toHaveLength(1);
    expect(layout.find((c) => c.id === "tasks")?.visible).toBe(true);
    expect(layout.some((c) => (c.id as string) === "not-a-card")).toBe(false);
    for (const meta of HOME_CARD_META) expect(layout.some((c) => c.id === meta.id)).toBe(true);
  });

  it("چیدمانِ خالی = همان پیش‌فرض", () => {
    expect(resolveHomeLayout([])).toEqual(DEFAULT_HOME_LAYOUT.map((c) => ({ ...c })));
  });
});

describe("جابه‌جاییِ کارت", () => {
  it("یک قدم بالا/پایین می‌رود و در لبه‌ها چیزی را خراب نمی‌کند", () => {
    const layout: HomeCardLayout[] = [
      { id: "tasks", visible: true },
      { id: "quote", visible: true },
      { id: "stats", visible: true },
    ];
    expect(ids(moveHomeCard(layout, "quote", -1))).toEqual(["quote", "tasks", "stats"]);
    expect(ids(moveHomeCard(layout, "quote", 1))).toEqual(["tasks", "stats", "quote"]);
    expect(moveHomeCard(layout, "tasks", -1)).toBe(layout);
    expect(moveHomeCard(layout, "stats", 1)).toBe(layout);
    expect(moveHomeCard(layout, "buddy", 1)).toBe(layout);
  });
});
