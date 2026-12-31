// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearLibraryGroundingCache } from "../aiLibrary";
import {
  DEEP_SEARCH_LESSON_LIMIT,
  deepSearch,
  localSearch,
  queryTerms,
  snippetAround,
  titleSearch,
} from "../contentSearch";
import type { LibraryManifest, LessonMeta } from "../../types";

const lesson = (id: string, title: string, subject = "cardio"): LessonMeta => ({
  id,
  subject,
  title,
  path: `${id}.html`,
  minutes: 40,
  sections: 10,
  words: 6000,
  flashcards: 30,
  tables: 3,
  mcq: 12,
  appSubjectKeys: [subject],
});

const MANIFEST = {
  version: "t1",
  updatedAt: "2026-12-01",
  counts: { subjects: 1, lessons: 3, minutes: 120 },
  subjects: [{ key: "cardio", name: "قلب و عروق", count: 3, minutes: 120, appSubjectKeys: ["cardio"] }],
  lessons: [
    lesson("cardio/as", "تنگی آئورت"),
    lesson("cardio/mi", "سندرم کرونری حاد"),
    lesson("cardio/pe", "آمبولی ریه"),
  ],
} as unknown as LibraryManifest;

const PAGES: Record<string, string> = {
  "cardio/as.html": `<html><body><nav>منو</nav><article><h2>علائم</h2><p>تریادِ تنگی آئورت: سنکوپ، آنژین و تنگی نفس.</p></article><article><h2>درمان</h2><p>جایگزینی دریچه در بیمارِ علامت‌دار.</p></article></body></html>`,
  "cardio/mi.html": `<html><body><article><h2>اقدامات اولیه</h2><p>در سندرم کرونری حاد، آسپرین و آنتی‌کوآگولان و آنژیوگرافی فوری.</p></article></body></html>`,
  "cardio/pe.html": `<html><body><article><h2>تشخیص</h2><p>در آمبولی ریه، دی‌دایمر و سی‌تی آنژیوگرافی ریه.</p></article></body></html>`,
};

function routedFetch() {
  return vi.fn((url: string) => {
    // آدرس به شکلِ …/cardio/as.html است — دو بخشِ آخر همان کلیدِ صفحه
    const key = String(url).split("/").slice(-2).join("/");
    const html = PAGES[key];
    return Promise.resolve(html ? new Response(html, { status: 200 }) : new Response("", { status: 404 }));
  });
}

beforeEach(() => clearLibraryGroundingCache());
afterEach(() => {
  clearLibraryGroundingCache();
  vi.restoreAllMocks();
});

describe("واژه‌های جست‌وجو و بریدهٔ متن", () => {
  it("واژه‌های پوچ و تک‌حرفی حذف می‌شوند و بلندترها اول می‌آیند", () => {
    const terms = queryTerms("درمان تنگی آئورت چیست");
    expect(terms).toContain("تنگی");
    expect(terms).toContain("آئورت");
    expect(terms).not.toContain("چیست");
    expect(terms[0].length).toBeGreaterThanOrEqual(terms[terms.length - 1].length);
  });

  it("بریده، جای عبارت را نشان می‌دهد و دو سرِ بریده‌شده … می‌گیرد", () => {
    const text = `${"الف ".repeat(80)}آمبولی ریه با سی‌تی آنژیوگرافی ${"ب ".repeat(80)}`;
    const snippet = snippetAround(text, "آمبولی ریه");
    expect(snippet).toContain("آمبولی ریه");
    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
    expect(snippet.length).toBeLessThan(text.length);
  });

  it("شکل‌های عربیِ حرف (ي/ك) هم پیدا می‌شوند", () => {
    const snippet = snippetAround("بیماری كرونر با درد قفسه سینه", "کرونر");
    expect(snippet).toContain("كرونر");
  });

  it("اگر عبارت در متن نبود، از ابتدای متن بریده می‌شود (نه خطا)", () => {
    expect(snippetAround("متنِ کوتاه", "چیزی که نیست")).toBe("متنِ کوتاه");
  });
});

describe("🔎 لایهٔ سریع: عنوان‌ها", () => {
  it("عنوان‌های مرتبط را با نامِ درس برمی‌گرداند و عبارتِ خالی نتیجه ندارد", () => {
    const hits = titleSearch(MANIFEST, "تنگی آئورت");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].lesson.title).toBe("تنگی آئورت");
    expect(hits[0].section).toBe("قلب و عروق");
    expect(hits[0].deep).toBe(false);
    expect(titleSearch(MANIFEST, "   ")).toEqual([]);
    expect(titleSearch(null, "تنگی")).toEqual([]);
  });
});

describe("🗂 جست‌وجو در کارت‌ها و یادداشت‌های خودِ کاربر", () => {
  const items = [
    { kind: "card" as const, id: "c1", title: "تریاد تنگی آئورت؟", body: "سنکوپ، آنژین، دیسپنه" },
    { kind: "card" as const, id: "c2", title: "درمان آمبولی ریه؟", body: "هپارین و آنتی‌کوآگولان" },
    { kind: "note" as const, id: "n1", title: "مباحثِ عقب‌افتاده", body: "تنگی آئورت را باید دوباره بخوانم" },
  ];

  it("در متنِ کارت و یادداشت می‌گردد و بریده می‌دهد", () => {
    expect(localSearch("آمبولی", items).map((hit) => hit.id)).toEqual(["c2"]);
    const note = localSearch("تنگی آئورت", items);
    expect(note.map((hit) => hit.id)).toContain("n1");
    expect(note[0].snippet.length).toBeGreaterThan(0);
  });

  it("عبارتِ خالی یا بی‌ربط نتیجه‌ای ندارد و هیچ درخواستی نمی‌فرستد", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(localSearch("", items)).toEqual([]);
    expect(localSearch("چیزی که نیست", items)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("سقفِ نتیجه رعایت می‌شود", () => {
    const many = Array.from({ length: 20 }, (_, index) => ({ kind: "card" as const, id: `x${index}`, title: `تنگی آئورت ${index}`, body: "شرح" }));
    expect(localSearch("تنگی آئورت", many, 3)).toHaveLength(3);
  });
});

describe("📖 لایهٔ عمیق: متنِ درسنامه‌ها", () => {
  it("در متن می‌گردد، بخش و بریدهٔ متن را برمی‌گرداند", async () => {
    vi.stubGlobal("fetch", routedFetch());
    const hits = await deepSearch("جایگزینی دریچه", MANIFEST.lessons);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].deep).toBe(true);
    expect(hits[0].lesson.title).toBe("تنگی آئورت");
    expect(hits[0].section).toBe("درمان");
    expect(hits[0].snippet).toContain("دریچه");
  });

  it("برای اینکه به دانلودِ کلِ مخزن تبدیل نشود، فقط درسنامه‌های نزدیک را می‌خواند", async () => {
    const fetchMock = routedFetch();
    vi.stubGlobal("fetch", fetchMock);
    const many = Array.from({ length: 20 }, (_, index) => lesson(`cardio/x${index}`, `درس ${index}`));
    await deepSearch("آمبولی", many, { lessonLimit: 3, hitLimit: 5 });
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(3);
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(DEEP_SEARCH_LESSON_LIMIT);
  });

  it("اگر عبارت در هیچ متنی نبود، فهرستِ خالی می‌دهد (بدونِ خطا)", async () => {
    vi.stubGlobal("fetch", routedFetch());
    expect(await deepSearch("واژهٔ کاملاً بی‌ربط xyz", MANIFEST.lessons)).toEqual([]);
  });

  it("صفحهٔ در دسترس‌نبوده نادیده گرفته می‌شود و بقیه ادامه می‌دهند", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        String(url).includes("as.html")
          ? Promise.resolve(new Response("", { status: 500 }))
          : Promise.resolve(new Response(PAGES["cardio/pe.html"], { status: 200 })),
      ),
    );
    const hits = await deepSearch("آنژیوگرافی", MANIFEST.lessons);
    expect(hits.some((hit) => hit.lesson.title === "آمبولی ریه")).toBe(true);
  });

  it("لغوِ کاربر وسطِ کار، جست‌وجو را متوقف می‌کند", async () => {
    const fetchMock = routedFetch();
    vi.stubGlobal("fetch", fetchMock);
    const ctl = new AbortController();
    ctl.abort();
    const hits = await deepSearch("تنگی", MANIFEST.lessons, { signal: ctl.signal });
    expect(hits).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("«۳ از ۶» را برای نوارِ پیشرفت گزارش می‌کند", async () => {
    vi.stubGlobal("fetch", routedFetch());
    const seen: number[] = [];
    await deepSearch("کرونری", MANIFEST.lessons, { onProgress: (done) => seen.push(done) });
    expect(seen.length).toBeGreaterThan(0);
    expect(Math.max(...seen)).toBe(MANIFEST.lessons.length);
  });
});
