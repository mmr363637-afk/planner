// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AI_LIBRARY_CHUNK_CHARS,
  AI_LIBRARY_CONTEXT_CHARS,
  buildGroundingText,
  clearLibraryGroundingCache,
  extractLessonChunks,
  gatherLibraryGrounding,
  libraryGroundingEnabled,
  packText,
  rankChunks,
  scoreChunkAgainstQuery,
  setLibraryGroundingEnabled,
} from "../aiLibrary";
import type { LibraryManifest } from "../../types";

const MANIFEST: LibraryManifest = {
  version: "test-v1",
  updatedAt: "2026-12-01",
  counts: { subjects: 1, lessons: 2, minutes: 120 },
  subjects: [{ key: "cardio", name: "قلب و عروق", nameEn: "Cardiology", count: 2, minutes: 120 }],
  lessons: [
    { id: "cardio/aortic-stenosis", subject: "cardio", title: "آستنوز آئورت (Aortic Stenosis)", path: "cardio/aortic-stenosis.html", minutes: 58, sections: 14, words: 9000, flashcards: 60, tables: 6, mcq: 30 },
    { id: "nephro/aki", subject: "nephro", title: "نارسایی حاد کلیه (AKI)", path: "nephro/aki.html", minutes: 40, sections: 9, words: 5000, flashcards: 20, tables: 2, mcq: 10 },
  ],
};

const LESSON_HTML = `<!doctype html><html><head><title>آستنوز آئورت</title></head><body>
<header><nav>منوی سایت — نباید بیاید</nav></header>
<article><h2>علائم بالینی تنگی آئورت</h2>
  <p>تریاد کلاسیک تنگی آئورت شامل سنکوپ، آنژین و دیسپنه است.</p>
  <p>سوفل سیستولیک کرشندو-دکرشندو در کانون آئورت شنیده می‌شود.</p>
  <button>دکمهٔ تعاملی</button><svg><circle r="3" /></svg>
</article>
<article><h2>مدیریت و درمان</h2>
  <p>تنگی آئورت شدید علامت‌دار نیازمند جایگزینی دریچه است (SAVR یا TAVR).</p>
</article>
<footer>پاورقی سایت</footer>
</body></html>`;

describe("برشِ محتوای درسنامه به تکه‌های قابلِ ارسال", () => {
  it("هر بخش (article) را با عنوانش جدا می‌کند و منو/دکمه/آیکون را دور می‌ریزد", () => {
    const chunks = extractLessonChunks(LESSON_HTML);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].heading).toContain("علائم بالینی");
    expect(chunks[0].text).toContain("تریاد کلاسیک");
    const all = chunks.map((chunk) => `${chunk.heading} ${chunk.text}`).join(" ");
    expect(all).not.toContain("منوی سایت");
    expect(all).not.toContain("پاورقی سایت");
    expect(all).not.toContain("دکمهٔ تعاملی");
  });

  it("اگر article نبود، از بلوک‌های متنی با عنوانِ جاری می‌سازد", () => {
    const chunks = extractLessonChunks("<h1>فصل یک</h1><p>متن اول.</p><h2>زیربخش</h2><p>متن دوم.</p>");
    expect(chunks[0].heading).toBe("فصل یک");
    expect(chunks.map((chunk) => chunk.heading)).toContain("زیربخش");
    expect(chunks.map((chunk) => chunk.text).join(" ")).toContain("متن دوم");
  });

  it("متنِ خالی یا HTMLِ بی‌متن تکه‌ای نمی‌سازد", () => {
    expect(extractLessonChunks("")).toEqual([]);
    expect(extractLessonChunks("<div><script>var a = 1;</script></div>")).toEqual([]);
  });

  it("متنِ بلند به تکه‌های زیرِ سقف شکسته می‌شود و هیچ حرفی گم نمی‌شود", () => {
    const sentence = "تنگی آئورت یک بیماری پیش‌رونده است. ";
    const long = sentence.repeat(80);
    const pieces = packText(long, 300);
    expect(pieces.length).toBeGreaterThan(1);
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(320);
    expect(pieces.join(" ")).toContain("پیش‌رونده");
  });
});

describe("امتیازدهی و انتخابِ مرتبط‌ترین تکه", () => {
  const chunks = extractLessonChunks(LESSON_HTML);

  it("تکهٔ مربوط به سؤال امتیازِ بیشتر از تکهٔ بی‌ربط می‌گیرد", () => {
    const query = "درمان تنگی آئورت با TAVR";
    const treatment = chunks.find((chunk) => chunk.heading.includes("مدیریت"));
    const signs = chunks.find((chunk) => chunk.heading.includes("علائم"));
    expect(treatment && signs).toBeTruthy();
    expect(scoreChunkAgainstQuery(query, treatment!)).toBeGreaterThan(scoreChunkAgainstQuery(query, signs!));
  });

  it("سؤالِ کاملاً بی‌ربط امتیازِ صفر می‌گیرد و در نتیجه هم نمی‌آید", () => {
    const query = "کدنویسی پایتون و جنگو";
    expect(scoreChunkAgainstQuery(query, chunks[0])).toBe(0);
    expect(rankChunks(query, chunks)).toEqual([]);
  });

  it("تعدادِ خروجیِ رتبه‌بندی محدود می‌شود", () => {
    const ranked = rankChunks("آئورت تنگی", chunks, 1);
    expect(ranked).toHaveLength(1);
  });
});

describe("متنِ زمینه: سقفِ حرف و ارجاعِ شماره‌دار", () => {
  const source = { index: 1, id: "cardio/aortic-stenosis", title: "آستنوز آئورت", subject: "قلب و عروق", url: "https://x/cardio/aortic-stenosis.html" };

  it("هر بلوک با شمارهٔ منبع شروع می‌شود", () => {
    const text = buildGroundingText([{ source, heading: "علائم بالینی", text: "تریاد کلاسیک" }]);
    expect(text).toContain("[منبع 1]");
    expect(text).toContain("علائم بالینی");
    expect(text).toContain("تریاد کلاسیک");
  });

  it("از سقفِ بودجه بیشتر نمی‌نویسد", () => {
    const many = Array.from({ length: 40 }, () => ({ source, heading: "بخش", text: "م".repeat(400) }));
    const text = buildGroundingText(many, 2_000);
    expect(text.length).toBeLessThanOrEqual(2_000);
    expect(text).toContain("[منبع 1]");
  });

  it("وقتی جا کم می‌آید، بلوکِ آخر را با «…» می‌برد نه اینکه بی‌صدا حذف کند", () => {
    const entries = [
      { source, heading: "بخش", text: "م".repeat(1_200) },
      { source, heading: "بخش دوم", text: "م".repeat(1_200) },
    ];
    const text = buildGroundingText(entries, 2_000);
    expect(text.length).toBeLessThanOrEqual(2_000);
    expect(text.endsWith("…")).toBe(true);
  });
});

describe("بازیابی از مخزن (gatherLibraryGrounding)", () => {
  beforeEach(() => {
    localStorage.clear();
    clearLibraryGroundingCache();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearLibraryGroundingCache();
  });

  it("درسنامهٔ مرتبط را پیدا می‌کند، فقط همان را می‌گیرد و منبع می‌دهد", async () => {
    const fetchHtml = vi.fn().mockResolvedValue(LESSON_HTML);
    const grounding = await gatherLibraryGrounding("علائم تنگی آئورت چیست؟", { manifest: MANIFEST, fetchHtml });
    expect(fetchHtml).toHaveBeenCalledTimes(1);
    expect(fetchHtml.mock.calls[0][0]).toContain("cardio/aortic-stenosis.html");
    expect(grounding.sources).toHaveLength(1);
    expect(grounding.sources[0].title).toContain("آستنوز آئورت");
    expect(grounding.sources[0].subject).toBe("قلب و عروق");
    expect(grounding.text).toContain("[منبع 1]");
    expect(grounding.text).toContain("تریاد کلاسیک");
    expect(grounding.text.length).toBeLessThanOrEqual(AI_LIBRARY_CONTEXT_CHARS);
    expect(grounding.note).toBe("");
  });

  it("پرسشِ برنامه‌ریزی (بی‌ربط به محتوا) هیچ درخواستی به مخزن نمی‌فرستد", async () => {
    const fetchHtml = vi.fn().mockResolvedValue(LESSON_HTML);
    const grounding = await gatherLibraryGrounding("امروز از کجا شروع کنم؟", { manifest: MANIFEST, fetchHtml });
    expect(fetchHtml).not.toHaveBeenCalled();
    expect(grounding.sources).toEqual([]);
    expect(grounding.text).toBe("");
    expect(grounding.note).toContain("پیدا نشد");
  });

  it("عنوانِ مرتبط با متنِ بی‌ربط پذیرفته نمی‌شود (امتیازِ خودِ متن تعیین می‌کند)", async () => {
    const html = "<article><h2>شکستگی لگن</h2><p>درمان شکستگی حلقهٔ لگن با کشش و جراحی.</p></article>";
    const grounding = await gatherLibraryGrounding("درد قفسه سینه در سندرم کرونری", { manifest: MANIFEST, fetchHtml: vi.fn().mockResolvedValue(html) });
    expect(grounding.sources).toEqual([]);
    expect(grounding.note.length).toBeGreaterThan(0);
  });

  it("منابع به ترتیبِ تناسبِ متن شماره می‌خورند، نه ترتیبِ باز شدن", async () => {
    const manifest: LibraryManifest = {
      ...MANIFEST,
      lessons: [
        { ...MANIFEST.lessons[0], id: "cardio/a", title: "تنگی آئورت — نسخهٔ کوتاه", path: "cardio/a.html" },
        { ...MANIFEST.lessons[0], id: "cardio/b", title: "تنگی آئورت — نسخهٔ کامل", path: "cardio/b.html" },
      ],
    };
    const weak = "<article><h2>مقدمه</h2><p>این درسنامه دربارهٔ تنگی آئورت است و بس.</p></article>";
    const strong = "<article><h2>تنگی آئورت</h2><p>تنگی آئورت شدید با سنکوپ و تنگی نفس و آنژین می‌آید؛ آئورت تنگ و علائم آئورت.</p></article>";
    const grounding = await gatherLibraryGrounding("علائم تنگی آئورت شدید", {
      manifest,
      fetchHtml: vi.fn().mockImplementation((url: string) => Promise.resolve(url.endsWith("b.html") ? strong : weak)),
    });
    expect(grounding.sources.map((source) => source.id)).toEqual(["cardio/b", "cardio/a"]);
    expect(grounding.sources[0].index).toBe(1);
    expect(grounding.sources[1].index).toBe(2);
  });

  it("آفلاین/خطای شبکه ⇒ نتیجهٔ خالی، بدونِ throw", async () => {
    const fetchHtml = vi.fn().mockResolvedValue(null);
    const grounding = await gatherLibraryGrounding("علائم تنگی آئورت", { manifest: MANIFEST, fetchHtml });
    expect(grounding.sources).toEqual([]);
    expect(grounding.note.length).toBeGreaterThan(0);
  });

  it("مانیفستِ در دسترس‌نبوده هم فقط نتیجهٔ خالی می‌دهد", async () => {
    const grounding = await gatherLibraryGrounding("علائم تنگی آئورت", { manifest: null });
    expect(grounding.sources).toEqual([]);
    expect(grounding.note).toContain("در دسترس نبود");
  });

  it("صفحهٔ یک‌بار گرفته‌شده در همین نشست دوباره دانلود نمی‌شود", async () => {
    const fetchHtml = vi.fn().mockResolvedValue(LESSON_HTML);
    await gatherLibraryGrounding("علائم تنگی آئورت", { manifest: MANIFEST, fetchHtml });
    await gatherLibraryGrounding("سوفل تنگی آئورت", { manifest: MANIFEST, fetchHtml });
    expect(fetchHtml).toHaveBeenCalledTimes(1);
  });

  it("تکه‌های خیلی بلندتر از سقف به مدل نمی‌روند", async () => {
    const longHtml = `<article><h2>تنگی آئورت</h2>${`<p>${"آئورت ".repeat(400)}</p>`.repeat(4)}</article>`;
    const grounding = await gatherLibraryGrounding("تنگی آئورت", { manifest: MANIFEST, fetchHtml: vi.fn().mockResolvedValue(longHtml) });
    expect(grounding.text.length).toBeLessThanOrEqual(AI_LIBRARY_CONTEXT_CHARS);
    expect(grounding.text).toContain("آئورت");
    // تکه‌ها از سقفِ تکه بیشتر نیستند (به‌جز «…» پایانی)
    for (const block of grounding.text.split("\n\n")) expect(block.length).toBeLessThanOrEqual(AI_LIBRARY_CHUNK_CHARS + 200);
  });
});

describe("سوئیچِ «در کتابخانه بگرد»", () => {
  beforeEach(() => localStorage.clear());

  it("پیش‌فرض روشن است و انتخابِ کاربر در همین دستگاه می‌ماند", () => {
    expect(libraryGroundingEnabled()).toBe(true);
    setLibraryGroundingEnabled(false);
    expect(libraryGroundingEnabled()).toBe(false);
    setLibraryGroundingEnabled(true);
    expect(libraryGroundingEnabled()).toBe(true);
  });
});
