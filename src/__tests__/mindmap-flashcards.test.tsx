// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "../App";
import { readdirSync } from "node:fs";
import { ensureCuratedPacks, findCuratedCardFor, getCuratedPacks } from "../lib/curatedPacks";
import { todayKey } from "../lib/jalali";
import { cardContentHash, keyAnswer, normalizeText } from "../lib/cardQuiz";

afterEach(cleanup);
configure({ asyncUtilTimeout: 10000 });

beforeAll(async () => {
  await ensureCuratedPacks();
}, 60000);

// تصویر مایندمپ در تست‌ها شبکهٔ واقعی نمی‌خواهد: fetch را blob مصنوعی می‌کنیم و
// createObjectURL/revokeObjectURL را می‌شماریم تا «لود فقط با درخواست» و «آزادسازی کش» ثابت شود.
let fetchMock: ReturnType<typeof vi.fn>;
let createObjectUrlMock: ReturnType<typeof vi.fn>;
let revokeObjectUrlMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn(async () => ({ ok: true, status: 200, blob: async () => new Blob(["img"], { type: "image/webp" }) }));
  createObjectUrlMock = vi.fn(() => `blob:mock-${Math.random()}`);
  revokeObjectUrlMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(URL, "createObjectURL", { value: createObjectUrlMock, configurable: true });
  Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectUrlMock, configurable: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const MINDMAPS = [
  { src: "mindmaps/infectious/124-approach-infectious-disease-diagnosis-differential.webp", title: "عفونی — تشخیص و افتراق" },
];

function seedSessionCards() {
  localStorage.clear();
  const due = todayKey();
  localStorage.setItem(
    "study-planner-v1",
    JSON.stringify({
      subjects: [{ id: "s1", name: "عفونی", color: "#0ea5e9", priority: "high", createdAt: 1 }],
      topics: [{ id: "t1", subjectId: "s1", name: "رویکرد به بیمار عفونی", volume: 10, estimatedMinutes: 60, priority: "medium", difficulty: 2, status: "learning", createdAt: 1 }],
      flashcards: [
        { id: "c1", topicId: "t1", front: "کشت خون در چه زمانی گرفته می‌شود؟", back: "پیش از آنتی‌بیوتیک", ef: 2.5, intervalDays: 0, repetitions: 0, dueDate: due, lapses: 0, createdAt: 1, origin: "curated", mindmaps: MINDMAPS },
        { id: "c2", topicId: "t1", front: "تب تیفوئید چگونه منتقل می‌شود؟", back: "مدفوعی‌ـ‌دهانی", ef: 2.5, intervalDays: 0, repetitions: 0, dueDate: due, lapses: 0, createdAt: 1, origin: "user" },
      ],
      settings: { onboarded: true },
    }),
  );
}

async function openDeckSession() {
  fireEvent.click(screen.getAllByText("مرور")[0]);
  fireEvent.click(await screen.findByRole("button", { name: "🃏 کارت‌ها" }));
  fireEvent.click(await screen.findByRole("button", { name: /مرور این مبحث/ }));
}

describe("دادهٔ تولیدشدهٔ جدید (Flashcards/) — جایگزین مجموعهٔ قدیمی", () => {
  it("پک‌های درس‌های جدید را دارد و کارت‌های قدیمی در آن نیستند", () => {
    const packs = getCuratedPacks();
    const subjects = new Set(packs.map((p) => p.subjectKey));
    for (const key of ["ent-goldenberg", "infectious-harrison", "orthopedics-alamiharandi", "urology-simforoush", "gastroenterology-harrison", "neurology-aminoff"]) {
      expect(subjects.has(key), key).toBe(true);
    }
    // پک‌های قدیمی txt (جراحی لارنس و…) دیگر در منبع نیستند
    expect(packs.some((p) => p.id === "surgery-lawrence-001")).toBe(false);
    expect(packs.length).toBeGreaterThan(100);
    expect(packs.reduce((s, p) => s + p.cards.length, 0)).toBeGreaterThan(4000);
  });

  it("اتصال مایندمپ دقیق است: هر کارت حداکثر ۲ تصویر، فقط در درس‌های دارای مایندمپ و در همان فصل", () => {
    const packs = getCuratedPacks();
    let linked = 0;
    for (const p of packs) {
      for (const c of p.cards) {
        if (!c.m) continue;
        linked++;
        expect(c.m.length).toBeLessThanOrEqual(2);
        expect(["ent-goldenberg", "infectious-harrison", "orthopedics-alamiharandi"]).toContain(p.subjectKey);
        for (const img of c.m) {
          expect(img.src.startsWith("mindmaps/")).toBe(true);
          expect(img.src.endsWith(".webp") || img.src.endsWith(".html")).toBe(true);
          expect(img.title.length).toBeGreaterThan(2);
        }
        // هر تصویر نباید به همهٔ کارت‌ها چسبیده باشد (توزیع واقعی اتصال)
      }
    }
    expect(linked).toBeGreaterThan(500);
    // هیچ تصویری به بیش از ٪۵ کارت‌های درسش وصل نیست
    const bySrc = new Map<string, number>();
    for (const p of packs) for (const c of p.cards) for (const img of c.m ?? []) bySrc.set(img.src, (bySrc.get(img.src) ?? 0) + 1);
    const maxShare = Math.max(...[...bySrc.values()]);
    const subjectCards = packs.filter((p) => ["ent-goldenberg", "infectious-harrison", "orthopedics-alamiharandi"].includes(p.subjectKey)).reduce((s, p) => s + p.cards.length, 0);
    expect(maxShare / subjectCards).toBeLessThan(0.05);
  });

  it("پنومونی (فصل ۱۳۱) ست اختصاصی پایلوت دارد و کارت‌هایش به همان صفحات وصل‌اند", () => {
    const packs = getCuratedPacks();
    const pneu = packs.find((p) => p.topicName.includes("پنومونی"))!;
    const linkedSrcs = pneu.cards.flatMap((c) => (c.m ?? []).map((x) => x.src));
    expect(linkedSrcs.length).toBeGreaterThanOrEqual(5);
    // ست اختصاصی ۱۳۱ (شش نمای PNG آپلودشده) به کارت‌های پنومونی وصل است
    expect(linkedSrcs.some((s) => s.includes("131-pneumonia-treatment.webp"))).toBe(true);
    expect(linkedSrcs.every((s) => s.startsWith("mindmaps/infectious/131-pneumonia-") && s.endsWith(".webp"))).toBe(true);
  });

  it("پوشش کامل: هیچ فایل مایندمپی در public بی‌لینک نمی‌ماند", () => {
    const packs = getCuratedPacks();
    const linked = new Set(packs.flatMap((p) => p.cards.flatMap((c) => (c.m ?? []).map((x) => x.src))));
    const unlinked: string[] = [];
    for (const dir of ["ent", "infectious", "orthopedics"]) {
      for (const f of readdirSync(`public/mindmaps/${dir}`)) {
        if (!/\.(webp|html|png|jpe?g)$/i.test(f)) continue;
        if (!linked.has(`mindmaps/${dir}/${f}`)) unlinked.push(`${dir}/${f}`);
      }
    }
    expect(unlinked).toEqual([]);
  });

  it("قالب محتوا: بیشتر کارت‌ها چهارگزینه‌ای‌اند و کارت جاخالی هم هست", () => {
    const packs = getCuratedPacks();
    const kinds = { mcq: 0, cloze: 0, none: 0 };
    for (const p of packs) for (const c of p.cards) {
      if (c.k === "mcq") kinds.mcq++;
      else if (c.k === "cloze") kinds.cloze++;
      else kinds.none++;
    }
    expect(kinds.mcq).toBeGreaterThan(3000);
    expect(kinds.cloze).toBeGreaterThan(0);
    expect(kinds.none).toBeGreaterThan(100); // پاسخ‌های بلند: کلاسیک
  });
});

describe("جلسهٔ فلش‌کارت + مایندمپ مرتبط", () => {
  it("بعد از نمایش پاسخ دکمهٔ مایندمپ می‌آید؛ تصویر فقط با درخواست لود و با کارت بعد آزاد می‌شود", async () => {
    seedSessionCards();
    render(<App />);
    await openDeckSession();

    // قبل از نمایش پاسخ: دکمهٔ مایندمپ نیست و هیچ fetch تصویری هم نشده است
    expect(screen.queryByRole("button", { name: /مشاهدهٔ مایندمپ مرتبط/ })).toBeNull();
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/mindmaps/")).length).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: "نمایش پاسخ" }));
    const openBtn = await screen.findByRole("button", { name: /مشاهدهٔ مایندمپ مرتبط/ });
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/mindmaps/")).length).toBe(0);

    // فقط با درخواست کاربر لود می‌شود
    fireEvent.click(openBtn);
    expect(await screen.findByRole("dialog", { name: /مایندمپ مرتبط/ })).toBeTruthy();
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes("124-approach-infectious-disease-diagnosis-differential.webp"))).toBe(true));
    expect(createObjectUrlMock).toHaveBeenCalled();
    expect(await screen.findByAltText(/عفونی — تشخیص و افتراق/)).toBeTruthy();

    // رفتن به کارت بعد: نمایشگر بسته و ObjectURL آزاد (revoke) می‌شود
    fireEvent.click(screen.getByRole("button", { name: /بعدی/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /مایندمپ مرتبط/ })).toBeNull());
    expect(revokeObjectUrlMock).toHaveBeenCalled();
  });

  it("کارتِ بدون تصویر، دکمهٔ مایندمپ ندارد", async () => {
    seedSessionCards();
    render(<App />);
    await openDeckSession();
    fireEvent.click(screen.getByRole("button", { name: "نمایش پاسخ" }));
    fireEvent.click(await screen.findByRole("button", { name: /مشاهدهٔ مایندمپ مرتبط/ }));
    fireEvent.click(screen.getByRole("button", { name: "بستن مایندمپ" }));
    fireEvent.click(screen.getByRole("button", { name: /بعدی/ }));
    // کارت دوم مایندمپ ندارد؛ بعد از پاسخ هم دکمه‌ای نیست
    fireEvent.click(screen.getByRole("button", { name: "نمایش پاسخ" }));
    expect(screen.queryByRole("button", { name: /مشاهدهٔ مایندمپ مرتبط/ })).toBeNull();
  });
});

describe("افزودن کارت منتخب — انتقال مایندمپ و قالب به کارت کاربر", () => {
  it("کارت افزوده‌شده mindmaps و quizKind دارد", async () => {
    localStorage.clear();
    render(<App />);
    fireEvent.click(await screen.findByText("بعدی"));
    fireEvent.click(screen.getByText("بعدی"));
    fireEvent.click(screen.getByText("🚀 بساز و شروع کن"));
    fireEvent.click(screen.getByText("فعلاً خودم می‌گردم"));
    fireEvent.click(screen.getAllByText("مرور")[0]);
    fireEvent.click(await screen.findByRole("button", { name: "🃏 کارت‌ها" }));
    await screen.findByText("⭐ بانک فلش‌کارت‌های منتخب");

    const pack = getCuratedPacks().find((p) => p.cards.some((c) => c.m))!;
    const linkedCard = pack.cards.find((c) => c.m)!;
    const groupButton = screen.getByRole("button", { name: new RegExp(`⭐ ${escapeRe(pack.subjectName)}`) });
    fireEvent.click(groupButton);
    const deckEl = screen.getByText(pack.topicName).closest("[data-deck]") as HTMLElement;
    fireEvent.click(within(deckEl).getByRole("button", { name: "افزودن از منتخب‌ها" }));

    fireEvent.click(screen.getAllByRole("button", { name: new RegExp(escapeRe(linkedCard.f)) })[0]);
    fireEvent.click(screen.getByRole("button", { name: /افزودن ۱ کارت انتخابی به کارت‌های من/ }));

    const saved = JSON.parse(localStorage.getItem("study-planner-v1")!);
    expect(saved.flashcards.length).toBe(1);
    expect(saved.flashcards[0].mindmaps?.length).toBeGreaterThan(0);
    expect(saved.flashcards[0].mindmaps[0].src).toBe(linkedCard.m![0].src);
    if (linkedCard.k) expect(saved.flashcards[0].quizKind).toBe(linkedCard.k);
  }, 60000);
});


describe("تکمیل خودکار کارتِ منتخبِ قبلاً واردشده (backfill مایندمپ و سؤال آماده)", () => {
  it("کارتی که قبل از ۱.۲۸ بدون mindmaps وارد شده با بازشدن صفحهٔ فلش‌کارت‌ها همان کارت مایندمپ و سؤال آماده می‌گیرد", async () => {
    const pack = getCuratedPacks().find((p) => p.cards.some((c) => c.m && c.q))!;
    const src = pack.cards.find((c) => c.m && c.q)!;
    const due = todayKey();
    localStorage.clear();
    localStorage.setItem(
      "study-planner-v1",
      JSON.stringify({
        subjects: [{ id: "s1", name: "عفونی", color: "#0ea5e9", priority: "high", createdAt: 1 }],
        topics: [{ id: "t1", subjectId: "s1", name: "رویکرد به بیمار عفونی", volume: 10, estimatedMinutes: 60, priority: "medium", difficulty: 2, status: "learning", createdAt: 1 }],
        flashcards: [
          // شبیه کارتِ واردشده قبل از ۱.۲۸: packId مال پکِ قدیمی است و mindmaps/quizKind ندارد
          { id: "old1", topicId: "t1", front: src.f, back: src.b, ef: 2.5, intervalDays: 0, repetitions: 0, dueDate: due, lapses: 0, createdAt: 1, origin: "curated", packId: "legacy-pack-1" },
        ],
        settings: { onboarded: true },
      }),
    );
    render(<App />);
    fireEvent.click(screen.getAllByText("مرور")[0]);
    fireEvent.click(await screen.findByRole("button", { name: "🃏 کارت‌ها" }));

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem("study-planner-v1")!);
      expect(saved.flashcards.length).toBe(1); // کارتِ تکراری ساخته نمی‌شود
      expect(saved.flashcards[0].id).toBe("old1");
      expect(saved.flashcards[0].mindmaps).toEqual(src.m);
      if (src.k) expect(saved.flashcards[0].quizKind).toBe(src.k);
      expect(saved.cardQuestions?.length).toBe(1);
      expect(saved.cardQuestions[0].cardId).toBe("old1");
      expect(saved.cardQuestions[0].options).toEqual(src.q!.o);
      expect(saved.cardQuestions[0].correctIndex).toBe(src.q!.c);
    });
  }, 60000);
});

describe("دکمهٔ مایندمپ در جلسهٔ واقعی (خودکار/چهارگزینه‌ای و کارتِ بدون فیلد ذخیره‌شده)", () => {
  function seedRealCard(opts: { withMindmaps: boolean; variantFront?: string }) {
    const pack = getCuratedPacks().find((p) => p.cards.some((c) => c.m && c.q))!;
    const src = pack.cards.find((c) => c.m && c.q)!;
    const due = todayKey();
    const hash = cardContentHash(src.f, src.b);
    localStorage.clear();
    localStorage.setItem(
      "study-planner-v1",
      JSON.stringify({
        subjects: [{ id: "s1", name: "عفونی", color: "#0ea5e9", priority: "high", createdAt: 1 }],
        topics: [{ id: "t1", subjectId: "s1", name: "رویکرد به بیمار عفونی", volume: 10, estimatedMinutes: 60, priority: "medium", difficulty: 2, status: "learning", createdAt: 1 }],
        flashcards: [
          {
            id: "c1", topicId: "t1", front: opts.variantFront ?? src.f, back: src.b, ef: 2.5, intervalDays: 0, repetitions: 0,
            dueDate: due, lapses: 0, createdAt: 1, origin: "curated", packId: pack.id,
            ...(opts.withMindmaps ? { quizKind: src.k, mindmaps: src.m } : {}),
          },
        ],
        cardQuestions: opts.withMindmaps
          ? [{ id: `q:c1:${hash}:mcq`, cardId: "c1", topicId: "t1", kind: "mcq", prompt: src.f, options: src.q!.o, correctIndex: src.q!.c, explanation: "توضیح", source: "offline", cardHash: hash, createdAt: 1, status: "ok" }]
          : [],
        settings: { onboarded: true },
      }),
    );
    return { pack, src };
  }

  it("در حالت هوشمند (خودکار) بعد از انتخاب گزینهٔ درست دکمهٔ مایندمپ می‌آید", async () => {
    const { src } = seedRealCard({ withMindmaps: true });
    render(<App />);
    fireEvent.click(screen.getAllByText("مرور")[0]);
    fireEvent.click(await screen.findByRole("button", { name: "🃏 کارت‌ها" }));
    fireEvent.click(await screen.findByRole("button", { name: /🎯 آزمون/ }));
    fireEvent.click(await screen.findByRole("button", { name: /هوشمند بر اساس محتوا/ }));
    fireEvent.click(await screen.findByRole("button", { name: /شروع ۱ کارت/ }));

    // قبل از پاسخ هیچ دکمه‌ای نیست
    expect(screen.queryByRole("button", { name: /مشاهدهٔ مایندمپ مرتبط/ })).toBeNull();
    const correctText = src.q!.o[src.q!.c];
    const optBtn = screen.getAllByRole("button").find((b) => b.textContent?.includes(correctText.slice(0, 24)));
    expect(optBtn, "دکمهٔ گزینهٔ درست در جلسهٔ خودکار").toBeTruthy();
    fireEvent.click(optBtn!);
    expect(await screen.findByRole("button", { name: /مشاهدهٔ مایندمپ مرتبط/ })).toBeTruthy();
  }, 60000);

  it("کارتِ بدون فیلد mindmaps (متنِ کمی متفاوت از پک) هم در جلسه دکمهٔ مایندمپ می‌گیرد", async () => {
    const { src } = seedRealCard({ withMindmaps: false });
    // متنِ روی کارتِ کاربر با مارکر جاخالی و فاصلهٔ اضافی — تطبیق دقیقِ رشته‌ای نمی‌خورد
    const variant = `{{${src.f}}}  `;
    localStorage.setItem("study-planner-v1", localStorage.getItem("study-planner-v1")!.replace(src.f, variant));
    render(<App />);
    await openDeckSession();
    fireEvent.click(screen.getByRole("button", { name: "نمایش پاسخ" }));
    expect(await screen.findByRole("button", { name: /مشاهدهٔ مایندمپ مرتبط/ })).toBeTruthy();
  }, 60000);
});

describe("نمایش مایندمپ HTML پایلوت (iframe) در جلسه", () => {
  it("مایندمپ HTML در iframe باز می‌شود و تصویر blob لود نمی‌کند", async () => {
    localStorage.clear();
    const due = todayKey();
    localStorage.setItem(
      "study-planner-v1",
      JSON.stringify({
        subjects: [{ id: "s1", name: "عفونی", color: "#0ea5e9", priority: "high", createdAt: 1 }],
        topics: [{ id: "t1", subjectId: "s1", name: "پنومونی", volume: 10, estimatedMinutes: 60, priority: "medium", difficulty: 2, status: "learning", createdAt: 1 }],
        flashcards: [
          { id: "c1", topicId: "t1", front: "رژیم تجربی CAP بستری غیر ICU چیست؟", back: "بتالاکتام + ماکرولید", ef: 2.5, intervalDays: 0, repetitions: 0, dueDate: due, lapses: 0, createdAt: 1, origin: "curated", mindmaps: [{ src: "mindmaps/infectious/131-pneumonia--treatment-cap.html", title: "پنومونی — درمان پنومونی جامعه‌کسب‌شده" }] },
        ],
        settings: { onboarded: true },
      }),
    );
    render(<App />);
    await openDeckSession();
    fireEvent.click(screen.getByRole("button", { name: "نمایش پاسخ" }));
    fireEvent.click(await screen.findByRole("button", { name: /مشاهدهٔ مایندمپ مرتبط/ }));
    const frame = await screen.findByTitle(/درمان پنومونی/);
    expect(frame.getAttribute("src")).toContain("131-pneumonia--treatment-cap.html");
    // برای HTML هیچ fetch تصویری (blob) انجام نمی‌شود؛ iframe خودش لود می‌کند
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("131-pneumonia"))).toBe(false);
  }, 60000);
});

describe("resolve کارت کاربر به منبع پک (findCuratedCardFor)", () => {
  it("مارکر جاخالی و فاصله/نشانهٔ اضافه مانع تطبیقِ متنِ روی کارت نمی‌شود", () => {
    const packs = getCuratedPacks();
    const src = packs.flatMap((p) => p.cards).find((c) => c.m)!;
    expect(findCuratedCardFor(packs, `{{${src.f}}}  `, src.b)?.m).toEqual(src.m);
    expect(findCuratedCardFor(packs, src.f, src.b)?.m).toEqual(src.m);
  });

  it("کارتِ نامربوط resolve نمی‌شود (تصویرِ اشتباه به کارت نمی‌چسبد)", () => {
    const packs = getCuratedPacks();
    expect(findCuratedCardFor(packs, "یک کارت کاملاً ساختگی و نامربوط دربارهٔ موضوعی دیگر؟", "پاسخی کاملاً متفاوت و بی‌ربط")).toBeUndefined();
  });
});

describe("گزینه‌های چهارگزینه‌ایِ ازپیش‌ساخته در دادهٔ مجموعه", () => {
  it("تقریباً همهٔ کارت‌های mcq چهار گزینهٔ معتبر دارند و پاسخ درست همان جواب کارت است", () => {
    const packs = getCuratedPacks();
    let mcq = 0, withQ = 0;
    for (const p of packs) {
      for (const c of p.cards) {
        if (c.k === "mcq") mcq++;
        else expect(c.q, `q فقط روی کارت mcq: ${c.f.slice(0, 40)}`).toBeUndefined();
        if (!c.q) continue;
        withQ++;
        expect(c.q.o.length).toBe(4);
        expect(c.q.c).toBeGreaterThanOrEqual(0);
        expect(c.q.c).toBeLessThan(4);
        const norms = c.q.o.map((o) => normalizeText(o));
        expect(new Set(norms).size).toBe(4);
        expect(norms.every(Boolean)).toBe(true);
        expect(norms[c.q.c]).toBe(normalizeText(keyAnswer(c.b)));
        // هیچ گزینهٔ دیگری نباید پاسخ درست را در خود داشته باشد (چندپاسخی)
        norms.forEach((n, i) => {
          if (i !== c.q!.c) expect(n.includes(norms[c.q!.c]) || norms[c.q!.c].includes(n)).toBe(false);
        });
      }
    }
    expect(mcq).toBeGreaterThan(3000);
    expect(withQ / mcq).toBeGreaterThan(0.9);
  });
});

describe("افزودن کارت منتخب ← سؤال چهارگزینه‌ای آماده هم ذخیره می‌شود", () => {
  it("کارت افزوده‌شده CardQuestion چهارگزینه‌ای با همان گزینه‌های پک دارد", async () => {
    localStorage.clear();
    render(<App />);
    fireEvent.click(await screen.findByText("بعدی"));
    fireEvent.click(screen.getByText("بعدی"));
    fireEvent.click(screen.getByText("🚀 بساز و شروع کن"));
    fireEvent.click(screen.getByText("فعلاً خودم می‌گردم"));
    fireEvent.click(screen.getAllByText("مرور")[0]);
    fireEvent.click(await screen.findByRole("button", { name: "🃏 کارت‌ها" }));
    await screen.findByText("⭐ بانک فلش‌کارت‌های منتخب");

    const pack = getCuratedPacks().find((p) => p.cards.some((c) => c.q))!;
    const qCard = pack.cards.find((c) => c.q)!;
    const groupButton = screen.getByRole("button", { name: new RegExp(`⭐ ${escapeRe(pack.subjectName)}`) });
    fireEvent.click(groupButton);
    const deckEl = screen.getByText(pack.topicName).closest("[data-deck]") as HTMLElement;
    fireEvent.click(within(deckEl).getByRole("button", { name: "افزودن از منتخب‌ها" }));

    fireEvent.click(screen.getAllByRole("button", { name: new RegExp(escapeRe(qCard.f)) })[0]);
    fireEvent.click(screen.getByRole("button", { name: /افزودن ۱ کارت انتخابی به کارت‌های من/ }));

    const saved = JSON.parse(localStorage.getItem("study-planner-v1")!);
    expect(saved.flashcards.length).toBe(1);
    expect(saved.cardQuestions?.length).toBe(1);
    const q = saved.cardQuestions[0];
    expect(q.kind).toBe("mcq");
    expect(q.cardId).toBe(saved.flashcards[0].id);
    expect(q.prompt).toBe(qCard.f);
    expect(q.options).toEqual(qCard.q!.o);
    expect(q.correctIndex).toBe(qCard.q!.c);
    expect(q.options.length).toBe(4);
  }, 60000);
});

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
