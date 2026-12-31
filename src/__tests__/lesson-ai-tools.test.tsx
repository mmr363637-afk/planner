// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import LessonAiTools from "../components/LessonAiTools";
import { StoreProvider, ToastProvider } from "../store";
import { clearAiConfig, saveAiConfig } from "../lib/ai";
import { clearLibraryGroundingCache } from "../lib/aiLibrary";
import { APP_VERSION } from "../lib/appVersion";
import { LATEST_CHANGELOG_VERSION } from "../lib/changelog";
import type { LessonMeta } from "../types";

const LESSON: LessonMeta = {
  id: "cardio/aortic-stenosis",
  subject: "cardio",
  title: "آستنوز آئورت",
  path: "cardio/aortic-stenosis.html",
  minutes: 58,
  sections: 14,
  words: 9000,
  flashcards: 60,
  tables: 6,
  mcq: 30,
};

const LESSON_HTML = `<html><body>
  <nav>منوی مخزن</nav>
  <article><h2>علائم بالینی</h2><p>تریاد کلاسیک تنگی آئورت: سنکوپ، آنژین و دیسپنه.</p></article>
  <article><h2>مدیریت</h2><p>تنگی شدید علامت‌دار ⇒ جایگزینی دریچه با SAVR یا TAVR.</p></article>
</body></html>`;

const CARDS = [
  { front: "تریاد تنگی آئورت؟", back: "سنکوپ، آنژین، دیسپنه" },
  { front: "درمانِ تنگی شدیدِ علامت‌دار؟", back: "جایگزینی دریچه (SAVR/TAVR)" },
];

const QUIZ = [
  { question: "تریاد کلاسیک تنگی آئورت کدام است؟", options: ["سنکوپ، آنژین، دیسپنه", "تب و سرفه", "هماچوری", "یرقان"], answer: 0, explanation: "در متن صریح آمده است.", section: "علائم بالینی" },
  { question: "در تنگی شدیدِ علامت‌دار چه می‌کنیم؟", options: ["مشاهده", "جایگزینی دریچه", "دیورتیک تنها", "آنتی‌بیوتیک"], answer: 1, explanation: "SAVR یا TAVR.", section: "مدیریت" },
];

const PODCAST = "سلام. امروز دربارهٔ تنگی آئورت حرف می‌زنیم. تریاد کلاسیک: سنکوپ، آنژین، دیسپنه.";

/** پاسخِ چت بر اساسِ محتوای درخواست: کارت یا آزمون یا پادکست یا پرسش */
function routedFetch() {
  return vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith(".html")) return Promise.resolve(new Response(LESSON_HTML, { status: 200 }));
    const body = String(init?.body ?? "");
    let content = "پاسخِ آزمایشی [منبع ۱]";
    if (body.includes("فلش‌کارت")) content = JSON.stringify(CARDS);
    else if (body.includes("چهارگزینه") || body.includes("سناریویی")) content = JSON.stringify(QUIZ);
    else if (body.includes("پادکست")) content = PODCAST;
    return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 }));
  });
}

function seed(withAi: boolean) {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(
    "study-planner-v1",
    JSON.stringify({
      subjects: [{ id: "s1", name: "قلب", color: "#ef4444", priority: "high", createdAt: 0 }],
      topics: [{ id: "t1", subjectId: "s1", name: "تنگی آئورت", volume: 1, estimatedMinutes: 60, priority: "high", difficulty: 3, status: "learning", createdAt: 0 }],
      flashcards: [],
      tasks: [],
      settings: { onboarded: true, tourSeen: true, lastSeenVersion: APP_VERSION, lastSeenChangelogVersion: LATEST_CHANGELOG_VERSION, notifications: { enabled: false }, autoBackup: { enabled: false } },
    }),
  );
  if (withAi) saveAiConfig({ baseUrl: "https://ai.example/v1", apiKey: "private-key", model: "study-model" });
  else clearAiConfig();
}

const savedCards = () => {
  const raw = localStorage.getItem("study-planner-v1");
  return (JSON.parse(raw ?? "{}") as { flashcards?: { front: string; back: string; topicId?: string }[] }).flashcards ?? [];
};

const savedMistakes = () => {
  const raw = localStorage.getItem("study-planner-v1");
  return (JSON.parse(raw ?? "{}") as { mistakes?: { question: string; answer?: string; topicId?: string }[] }).mistakes ?? [];
};

const renderTools = (onClose = () => {}) =>
  render(
    <ToastProvider>
      <StoreProvider>
        <LessonAiTools lesson={LESSON} topicId="t1" topicName="تنگی آئورت" subjectName="قلب" onClose={onClose} />
      </StoreProvider>
    </ToastProvider>,
  );

beforeEach(() => {
  clearLibraryGroundingCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  clearLibraryGroundingCache();
});

describe("🧰 ابزارهای درسنامه", () => {
  it("بدونِ دستیار، به‌جای خطا راهنمایِ اتصال و لینکِ درسنامه را می‌دهد و هیچ درخواستی نمی‌فرستد", async () => {
    seed(false);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderTools();
    expect(screen.getByText(/در «تنظیمات ← دستیار هوشمند» یکی از سرویس‌های/)).toBeTruthy();
    expect(screen.getByText(/خواندنِ درسنامه در تبِ تازه/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("🃏 کارت می‌سازد، همه را انتخاب‌شده نشان می‌دهد و به مبحثِ درسنامه اضافه می‌کند", async () => {
    seed(true);
    vi.stubGlobal("fetch", routedFetch());
    renderTools();
    fireEvent.click(await screen.findByText("🃏 ساختِ کارت از این درسنامه"));
    expect(await screen.findByText("تریاد تنگی آئورت؟")).toBeTruthy();
    fireEvent.click(screen.getByText(/افزودن .* کارت/));
    await waitFor(() => expect(savedCards()).toHaveLength(2));
    expect(savedCards()[0]).toMatchObject({ front: "تریاد تنگی آئورت؟", topicId: "t1" });
    // بعد از افزودن، فهرستِ بازبینی بسته می‌شود (Toast در پوستهٔ اپ رندر می‌شود)
    await waitFor(() => expect(screen.queryByText("تریاد تنگی آئورت؟")).toBeNull());
  });

  it("📝 آزمون: پاسخِ غلط، پاسخِ درستِ مستند و بخشِ متن را نشان می‌دهد و تا پایان می‌رود", async () => {
    seed(true);
    vi.stubGlobal("fetch", routedFetch());
    renderTools();
    fireEvent.click(await screen.findByText("📝 آزمون"));
    fireEvent.click(screen.getByText("📝 ساختِ آزمون از این درسنامه"));
    expect(await screen.findByText("تریاد کلاسیک تنگی آئورت کدام است؟")).toBeTruthy();
    fireEvent.click(screen.getByText("تب و سرفه"));
    expect(screen.getByText(/پاسخِ درست مشخص شد/)).toBeTruthy();
    expect(screen.getByText(/در متن صریح آمده است/)).toBeTruthy();
    fireEvent.click(screen.getByText("سؤالِ بعدی"));
    fireEvent.click(screen.getByText("جایگزینی دریچه"));
    expect(screen.getByText(/^✅ درست\./)).toBeTruthy();
    fireEvent.click(screen.getByText("پایانِ آزمون"));
    expect(await screen.findByText(/نتیجه: ۱ از ۲/)).toBeTruthy();
  });


  it("🩺 سناریوی بالینی: سؤالِ وینیت‌دار می‌آید و سمتِ درخواست با پرامپتِ سناریو فرق دارد", async () => {
    seed(true);
    const fetchMock = routedFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderTools();
    fireEvent.click(await screen.findByText("📝 آزمون"));
    fireEvent.click(screen.getByText("🩺 سناریوی بالینی"));
    fireEvent.click(screen.getByText("🩺 ساختِ سناریو از این درسنامه"));
    expect(await screen.findByText("تریاد کلاسیک تنگی آئورت کدام است؟")).toBeTruthy();
    const chatCall = fetchMock.mock.calls.find((call) => String(call[0]).includes("chat"));
    const prompt = String(chatCall?.[1]?.body ?? "");
    expect(prompt).toContain("سناریوییِ بالینی");
    expect(prompt).toContain("وینیت");
  });

  it("📥 سؤال‌های غلط با یک دکمه به دفتر اشتباهات می‌روند", async () => {
    seed(true);
    vi.stubGlobal("fetch", routedFetch());
    renderTools();
    fireEvent.click(await screen.findByText("📝 آزمون"));
    fireEvent.click(screen.getByText("📝 ساختِ آزمون از این درسنامه"));
    await screen.findByText("تریاد کلاسیک تنگی آئورت کدام است؟");
    // سؤالِ اول را غلط می‌زنیم
    fireEvent.click(screen.getByText("تب و سرفه"));
    fireEvent.click(screen.getByText("سؤالِ بعدی"));
    fireEvent.click(screen.getByText("جایگزینی دریچه"));
    fireEvent.click(screen.getByText("پایانِ آزمون"));
    fireEvent.click(await screen.findByText(/ثبتِ .* سؤالِ غلط در دفتر اشتباهات/));
    await waitFor(() => expect(savedMistakes()).toHaveLength(1));
    expect(savedMistakes()[0]).toMatchObject({ answer: "سنکوپ، آنژین، دیسپنه", topicId: "t1" });
  });

  it("🃏 از سؤال‌های غلطِ آزمون کارت ساخته می‌شود (نه از درست‌ها)", async () => {
    seed(true);
    vi.stubGlobal("fetch", routedFetch());
    renderTools();
    fireEvent.click(await screen.findByText("📝 آزمون"));
    fireEvent.click(screen.getByText("📝 ساختِ آزمون از این درسنامه"));
    await screen.findByText("تریاد کلاسیک تنگی آئورت کدام است؟");
    fireEvent.click(screen.getByText("تب و سرفه"));
    fireEvent.click(screen.getByText("سؤالِ بعدی"));
    fireEvent.click(screen.getByText("جایگزینی دریچه"));
    fireEvent.click(screen.getByText("پایانِ آزمون"));
    fireEvent.click(await screen.findByText("🃏 کارت از سؤال‌های غلط"));
    await waitFor(() => expect(savedCards()).toHaveLength(1));
    expect(savedCards()[0].front).toBe("تریاد کلاسیک تنگی آئورت کدام است؟");
    expect(savedCards()[0].back).toContain("سنکوپ، آنژین، دیسپنه");
    expect(savedCards()[0].topicId).toBe("t1");
  });

  it("🎧 پادکست: متنِ گفتاری می‌آید و با متن‌خوان قابلِ پخش است", async () => {
    seed(true);
    vi.stubGlobal("fetch", routedFetch());
    renderTools();
    fireEvent.click(await screen.findByText("🎧 پادکست"));
    fireEvent.click(screen.getByText("🎧 نوشتنِ پادکستِ این درسنامه"));
    expect(await screen.findByText(/امروز دربارهٔ تنگی آئورت حرف می‌زنیم/)).toBeTruthy();
    fireEvent.click(screen.getByText("🔊 پخش با متن‌خوان"));
    expect(await screen.findByText("🔊 پادکستِ درسنامه")).toBeTruthy();
  });

  it("💬 بپرس: پرسش فقط با زمینهٔ همین درسنامه و با لینکِ منبع پاسخ می‌گیرد", async () => {
    seed(true);
    const fetchMock = routedFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderTools();
    fireEvent.click(await screen.findByText("💬 بپرس"));
    fireEvent.change(screen.getByPlaceholderText(/چرا در این بخش/), { target: { value: "درمان تنگی شدید چیست؟" } });
    fireEvent.click(screen.getByText("پرسیدن از همین درسنامه"));
    expect(await screen.findByText(/پاسخِ آزمایشی \[منبع ۱\]/)).toBeTruthy();
    expect(screen.getByText(/منبع:/)).toBeTruthy();
    const chatCall = fetchMock.mock.calls.find((call) => String(call[0]).includes("chat"));
    const prompt = String(chatCall?.[1]?.body ?? "");
    expect(prompt).toContain("جایگزینی دریچه");
    expect(prompt).not.toContain("منوی مخزن");
  });

  it("خطای سرویس به فارسی نشان داده می‌شود و پنجره نمی‌شکند", async () => {
    seed(true);
    vi.stubGlobal("fetch", vi.fn().mockImplementation((input: RequestInfo | URL) => {
      if (String(input).endsWith(".html")) return Promise.resolve(new Response(LESSON_HTML, { status: 200 }));
      return Promise.resolve(new Response("nope", { status: 500 }));
    }));
    renderTools();
    fireEvent.click(await screen.findByText("🎧 پادکست"));
    fireEvent.click(screen.getByText("🎧 نوشتنِ پادکستِ این درسنامه"));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});
