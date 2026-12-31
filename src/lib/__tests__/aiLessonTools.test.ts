// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveAiConfig, clearAiConfig } from "../ai";
import { clearLibraryGroundingCache } from "../aiLibrary";
import {
  LESSON_QUIZ_COUNT,
  askLesson,
  buildLessonQuizPrompt,
  buildPodcastPrompt,
  cardsFromLesson,
  lessonText,
  parseLessonQuiz,
  podcastFromLesson,
  quizFromLesson,
  scenarioQuizFromLesson,
} from "../aiLessonTools";
import { buildScenarioQuizPrompt, LESSON_SCENARIO_COUNT } from "../aiLessonTools";
import { LESSON_SUMMARY_MAX_LINES, LESSON_SUMMARY_MIN_LINES, buildLessonSummaryPrompt, parseLessonSummary, summarizeLesson } from "../aiLessonTools";
import type { LessonMeta } from "../../types";

const LESSON: LessonMeta = {
  id: "cardio/aortic-stenosis",
  subject: "cardio",
  title: "آستنوز آئورت (Aortic Stenosis)",
  path: "cardio/aortic-stenosis.html",
  minutes: 58,
  sections: 14,
  words: 9000,
  flashcards: 60,
  tables: 6,
  mcq: 30,
};

const HTML = `<html><body>
  <nav>منوی مخزن</nav>
  <article><h2>علائم بالینی تنگی آئورت</h2><p>تریاد کلاسیک تنگی آئورت: سنکوپ، آنژین و دیسپنه.</p></article>
  <article><h2>مدیریت و درمان</h2><p>تنگی آئورت شدید علامت‌دار ⇒ جایگزینی دریچه با SAVR یا TAVR.</p></article>
</body></html>`;

const chatJson = (payload: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(payload) } }] }), { status: 200 });
const chatText = (text: string) => new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 });

/** مسیریابیِ درخواست‌ها: صفحهٔ درسنامه یا سرویسِ گفت‌وگو */
function routed(chat: () => Response) {
  return vi.fn().mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith(".html")) return Promise.resolve(new Response(HTML, { status: 200 }));
    return Promise.resolve(chat());
  });
}

const QUESTIONS = [
  { question: "تریاد کلاسیک تنگی آئورت کدام است؟", options: ["سنکوپ، آنژین، دیسپنه", "تب، سرفه، رینوره", "هماچوری، پروتئینوری، ادم", "یرقان، اسهال، استفراغ"], answer: 0, explanation: "در متن صریح آمده است.", section: "علائم بالینی تنگی آئورت" },
  { question: "در تنگی شدیدِ علامت‌دار کدام اقدام درست است؟", options: ["مشاهده", "جایگزینی دریچه", "دیورتیک تنها", "آنتی‌بیوتیک"], answer: 1, explanation: "SAVR یا TAVR.", section: "مدیریت و درمان" },
];

beforeEach(() => {
  localStorage.clear();
  clearLibraryGroundingCache();
  saveAiConfig({ baseUrl: "https://ai.example/v1", apiKey: "k", model: "m" });
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearLibraryGroundingCache();
  clearAiConfig();
});

describe("📝 آزمونِ درسنامه: ساختِ پرامپت و پاک‌سازیِ خروجی", () => {
  it("پرامپت، عنوانِ درسنامه و تعدادِ سؤال و قراردادِ JSON را می‌آورد", () => {
    const messages = buildLessonQuizPrompt(LESSON, "متن", 6);
    const system = messages[0].content;
    expect(system).toContain("آستنوز آئورت");
    expect(system).toContain("تا 6 سؤال");
    expect(system).toContain("\"options\"");
    expect(system).toContain("`answer`");
    expect(messages[1].content).toBe("متن");
  });

  it("خروجیِ سالم را می‌خواند (حتی داخلِ ```json)", () => {
    const raw = "```json\n" + JSON.stringify(QUESTIONS) + "\n```";
    const parsed = parseLessonQuiz(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].answerIndex).toBe(0);
    expect(parsed[0].section).toContain("علائم");
    expect(parsed[1].answerIndex).toBe(1);
  });

  it("سؤالِ خراب را دور می‌ریزد: گزینهٔ کم، گزینهٔ تکراری، پاسخِ بیرون از بازه، صورتِ کوتاه", () => {
    const raw = JSON.stringify([
      { question: "کوتاه؟", options: ["a", "b", "c", "d"], answer: 0 },
      { question: "سؤالِ سه‌گزینه‌ایِ نامعتبر است", options: ["a", "b", "c"], answer: 0 },
      { question: "سؤالِ با گزینهٔ تکراری نامعتبر است", options: ["a", "a", "c", "d"], answer: 0 },
      { question: "سؤالِ با اندیسِ بیرون از بازه نامعتبر", options: ["a", "b", "c", "d"], answer: 7 },
      { question: "سؤالِ درستِ پایانی برای آزمون", options: ["۱", "۲", "۳", "۴"], answer: 3 },
    ]);
    const parsed = parseLessonQuiz(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].question).toContain("پایانی");
  });

  it("سؤال‌های تکراری و متنِ بی‌آرایه هم مدیریت می‌شوند", () => {
    const raw = JSON.stringify([QUESTIONS[0], QUESTIONS[0]]);
    expect(parseLessonQuiz(raw)).toHaveLength(1);
    expect(parseLessonQuiz("ببخشید، نمی‌توانم.")).toEqual([]);
  });

  it("سقفِ تعدادِ خروجی رعایت می‌شود", () => {
    expect(parseLessonQuiz(JSON.stringify(QUESTIONS), 1)).toHaveLength(1);
  });

  it("quizFromLesson از متنِ درسنامه سؤال می‌سازد و در درخواست، متنِ واقعی رفته است", async () => {
    const fetchMock = routed(() => chatJson(QUESTIONS));
    vi.stubGlobal("fetch", fetchMock);
    const questions = await quizFromLesson(LESSON, LESSON_QUIZ_COUNT);
    expect(questions).toHaveLength(2);
    const body = JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string);
    const prompt = JSON.stringify(body.messages);
    expect(prompt).toContain("تریاد کلاسیک");
    expect(prompt).toContain("جایگزینی دریچه");
    expect(prompt).not.toContain("منوی مخزن");
  });

  it("اگر مدل خروجیِ بی‌مصرف بدهد، خطای روشن می‌دهد", async () => {
    vi.stubGlobal("fetch", routed(() => chatText("متأسفم، سؤالی ندارم.")));
    await expect(quizFromLesson(LESSON)).rejects.toThrow(/قابلِ استفاده/);
  });
});

describe("🩺 سناریوی بالینی از درسنامه", () => {
  it("پرامپت، وینیت و پرسشِ بالینی و قراردادِ JSON را می‌خواهد", () => {
    const system = buildScenarioQuizPrompt(LESSON, "متن", LESSON_SCENARIO_COUNT)[0].content;
    expect(system).toContain("سناریوییِ بالینی");
    expect(system).toContain("سن و جنس");
    expect(system).toContain("بهترین قدمِ بعدی");
    expect(system).toContain("عدد و آزمایشِ ساختگی نساز");
    expect(system).toContain("`answer`");
    expect(system).toContain("آستنوز آئورت");
  });

  it("خروجی با همان پاک‌سازیِ سخت‌گیرانه پذیرفته می‌شود", async () => {
    vi.stubGlobal("fetch", routed(() => chatJson(QUESTIONS)));
    const questions = await scenarioQuizFromLesson(LESSON, 4);
    expect(questions).toHaveLength(2);
    expect(questions[0].options).toHaveLength(4);
  });

  it("اگر مدل سناریوی قابلِ استفاده نداد، خطای روشن می‌دهد", async () => {
    vi.stubGlobal("fetch", routed(() => chatText("[]")));
    await expect(scenarioQuizFromLesson(LESSON)).rejects.toThrow(/قابلِ استفاده/);
  });
});

describe("🧾 خلاصهٔ درسنامه", () => {
  it("پرامپت، ساختارِ امتحان‌محور و ممنوعیتِ ساختنِ نکتهٔ تازه را می‌آورد", () => {
    const system = buildLessonSummaryPrompt(LESSON, "متن")[0].content;
    expect(system).toContain("آستنوز آئورت");
    expect(system).toContain("۴۰ تا ۸۰ خط");
    expect(system).toContain("فقط از همان متن");
    expect(system).toContain("ساختگی ممنوع");
  });

  it("خط‌ها یکدست می‌شوند: حصارِ کد و ستاره‌ها حذف، «•» جای‌گذاری و سقفِ خط رعایت می‌شود", () => {
    const raw = "```text\n- تعریف: تنگی آئورت\n* درمان: TAVR\n\n  خطِ خالی\n```";
    const summary = parseLessonSummary(raw);
    expect(summary.split("\n")).toEqual(["• تعریف: تنگی آئورت", "• درمان: TAVR", "خطِ خالی"]);
    expect(parseLessonSummary("• یک\n• دو\n• سه", 2)).toBe("• یک\n• دو");
    expect(LESSON_SUMMARY_MAX_LINES).toBe(80);
    expect(LESSON_SUMMARY_MIN_LINES).toBe(40);
  });

  it("خلاصهٔ بلند: ۶۰ خط سالم می‌ماند و بیشتر از ۸۰ خط بریده می‌شود", () => {
    const sixty = Array.from({ length: 60 }, (_, index) => `• نکتهٔ ${index + 1}`).join("\n");
    const kept = parseLessonSummary(sixty);
    expect(kept.split("\n")).toHaveLength(60);
    expect(kept.split("\n")[0]).toBe("• نکتهٔ 1");

    const hundred = Array.from({ length: 100 }, (_, index) => `- نکتهٔ ${index + 1}`).join("\n");
    const capped = parseLessonSummary(hundred);
    expect(capped.split("\n")).toHaveLength(LESSON_SUMMARY_MAX_LINES);
    expect(capped.split("\n").every((line) => line.startsWith("• "))).toBe(true);
  });

  it("خروجیِ خالی خطای روشن می‌دهد (خلاصهٔ ساختگی نمی‌سازیم)", () => {
    expect(() => parseLessonSummary("   \n ```\n``` ")).toThrow(/برنگشت/);
  });

  it("summarizeLesson از متنِ همان درسنامه خلاصه می‌سازد", async () => {
    const fetchMock = routed(() => chatText("• تریاد: سنکوپ، آنژین، دیسپنه\n• درمان: جایگزینی دریچه"));
    vi.stubGlobal("fetch", fetchMock);
    const summary = await summarizeLesson(LESSON);
    expect(summary).toContain("• تریاد");
    const body = JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string);
    const prompt = JSON.stringify(body.messages);
    expect(prompt).toContain("جایگزینی دریچه");
    expect(prompt).not.toContain("منوی مخزن");
  });
});

describe("🃏 کارت از درسنامه", () => {
  it("کارت‌ها را از متنِ خودِ درسنامه می‌سازد", async () => {
    vi.stubGlobal("fetch", routed(() => chatJson([{ front: "تریاد تنگی آئورت؟", back: "سنکوپ، آنژین، دیسپنه" }])));
    const cards = await cardsFromLesson(LESSON, 5);
    expect(cards).toHaveLength(1);
    expect(cards[0].front).toContain("تریاد");
  });
});

describe("🎧 پادکستِ درسنامه", () => {
  it("پرامپت، ساختارِ گفتاری و ۳ نکتهٔ کلیدی و ممنوعیتِ ساختنِ نکتهٔ تازه را دارد", () => {
    const system = buildPodcastPrompt(LESSON, "متن")[0].content;
    expect(system).toContain("۴ دقیقه");
    expect(system).toContain("۳ نکتهٔ کلیدی");
    expect(system).toContain("فقط از همان متن");
  });

  it("متنِ برگشتی را trim می‌کند", async () => {
    vi.stubGlobal("fetch", routed(() => chatText("  سلام، امروز دربارهٔ تنگی آئورت…  ")));
    expect(await podcastFromLesson(LESSON)).toBe("سلام، امروز دربارهٔ تنگی آئورت…");
  });
});

describe("💬 پرسش از همین درسنامه", () => {
  it("فقط تکه‌های مربوط را می‌فرستد و منبعِ درسنامه را برمی‌گرداند", async () => {
    const fetchMock = routed(() => chatText("طبق متن، TAVR برای بیمارِ پرخطر است."));
    vi.stubGlobal("fetch", fetchMock);
    const answer = await askLesson(LESSON, "درمان تنگی شدید با TAVR", { lessonUrl: "https://x/cardio/aortic-stenosis.html", subject: "قلب و عروق" });
    expect(answer.reply).toContain("TAVR");
    expect(answer.sources[0].title).toContain("آستنوز آئورت");
    expect(answer.sources[0].url).toContain("aortic-stenosis.html");
    const body = JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string);
    const prompt = JSON.stringify(body.messages);
    expect(prompt).toContain("زمینهٔ کتابخانه");
    expect(prompt).toContain("جایگزینی دریچه");
  });

  it("سؤالِ خالی یا متنِ در دسترس‌نبوده خطای روشن می‌دهد", async () => {
    await expect(askLesson(LESSON, "   ")).rejects.toThrow(/سؤالت/);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 404 })));
    await expect(askLesson(LESSON, "چیست؟")).rejects.toThrow(/در دسترس نبود/);
  });
});

describe("متنِ درسنامه برای ابزارها", () => {
  it("عنوانِ بخش‌ها را نگه می‌دارد و منو/دکمه را نمی‌آورد", async () => {
    vi.stubGlobal("fetch", routed(() => chatText("x")));
    const text = await lessonText(LESSON);
    expect(text).toContain("## علائم بالینی تنگی آئورت");
    expect(text).toContain("جایگزینی دریچه");
    expect(text).not.toContain("منوی مخزن");
  });

  it("صفحهٔ یک‌بار گرفته‌شده برای ابزارِ بعدی دوباره دانلود نمی‌شود", async () => {
    const fetchMock = routed(() => chatText("x"));
    vi.stubGlobal("fetch", fetchMock);
    await lessonText(LESSON);
    await lessonText(LESSON);
    expect(fetchMock.mock.calls.filter((call) => String(call[0]).endsWith(".html"))).toHaveLength(1);
  });
});
