import { describe, expect, it } from "vitest";
import { normalizeRefsManifest, refUrl } from "../refsLibrary";

// ساختارِ واقعیِ `content/refs/manifest.json` مخزن DATA (schema medx-refs/1)، کوتاه‌شده
const RAW = {
  schema: "medx-refs/1",
  updatedAt: "2026-12-31",
  basePath: "",
  index: "refs/index.html",
  refs: [
    { slug: "_example", path: "refs/_example.html", title_fa: "نمونه", title_en: "Sample", rights: "licensed", pairs: 12, figures: 1, coverage: 100 },
    {
      slug: "harrison-ch001",
      path: "refs/harrison-ch001.html",
      title_fa: "طبابت (The Practice of Medicine)",
      title_en: "The Practice of Medicine",
      source_line: "Harrison's Principles of Internal Medicine · ویراست 22 · ۲۰۲۵ · فصل ۱",
      subject: "general",
      rights: "licensed",
      pairs: 103,
      figures: 1,
      coverage: 100,
    },
    { slug: "harrison-ch466", path: "refs/harrison-ch466.html", title_fa: "کانابیس", subject: "psych", rights: "private", pairs: 40, figures: 0, coverage: 87.6 },
    { slug: "broken", title_fa: "بی‌مسیر" },
  ],
};

describe("مراجع دوزبانه — خواندنِ مانیفست", () => {
  it("نمونه‌های _ و موارد بی‌مسیر را کنار می‌گذارد و مرجع‌های واقعی را نگه می‌دارد", () => {
    const m = normalizeRefsManifest(RAW);
    expect(m).not.toBeNull();
    expect(m!.refs.map((r) => r.slug)).toEqual(["harrison-ch001", "harrison-ch466"]);
    expect(m!.updatedAt).toBe("2026-12-31");
  });

  it("فیلدها را تمیز و با مقدار پیش‌فرضِ امن پر می‌کند", () => {
    const [first, second] = normalizeRefsManifest(RAW)!.refs;
    expect(first.titleFa).toContain("طبابت");
    expect(first.pairs).toBe(103);
    expect(first.coverage).toBe(100);
    expect(second.titleEn).toBe("");
    expect(second.sourceLine).toBe("");
    expect(second.rights).toBe("private");
    expect(second.coverage).toBe(87); // اعشار به صحیح
  });

  it("پوشش را به ۱۰۰ محدود می‌کند و مقادیر منفی/نامعتبر را صفر می‌کند", () => {
    const m = normalizeRefsManifest({
      refs: [{ slug: "x", path: "refs/x.html", title_fa: "x", coverage: 500, pairs: -3, figures: "abc" }],
    });
    expect(m!.refs[0].coverage).toBe(100);
    expect(m!.refs[0].pairs).toBe(0);
    expect(m!.refs[0].figures).toBe(0);
  });

  it("اگر فهرست خالی، ناموجود یا فقط نمونه باشد، null می‌دهد", () => {
    expect(normalizeRefsManifest(null)).toBeNull();
    expect(normalizeRefsManifest({})).toBeNull();
    expect(normalizeRefsManifest({ refs: [{ slug: "_example", path: "refs/_example.html" }] })).toBeNull();
  });

  it("آدرسِ متن را نسبت به پایهٔ کتابخانه می‌سازد", () => {
    const [first] = normalizeRefsManifest(RAW)!.refs;
    expect(refUrl(first, "https://example.test/DATA/lib/")).toBe("https://example.test/DATA/lib/refs/harrison-ch001.html");
  });
});
