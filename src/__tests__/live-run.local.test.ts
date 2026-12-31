// @vitest-environment jsdom
// 🚀 اجرای واقعیِ سرتاسری (موقت، برای اجرای دستی — جزوِ تست‌های پروژه نمی‌ماند)
//
// یک «مخزنِ درسنامه» و یک «سرویسِ سازگار با OpenAI» واقعی روی 127.0.0.1 بالا می‌آید
// و همان کدهای خودِ اپ (بازیابیِ کتابخانه، کارت، آزمون، سناریو، پادکست، پرسش) از راهِ
// HTTP واقعی اجرا می‌شوند: نه stub، نه mock در حافظه.
import { createServer, type Server } from "node:http";
import { afterAll, describe, expect, it } from "vitest";
import { saveAiConfig } from "../lib/ai";
import { clearLibraryGroundingCache, gatherLibraryGrounding } from "../lib/aiLibrary";
import {
  askLesson,
  cardsFromLesson,
  lessonText,
  podcastFromLesson,
  quizFromLesson,
  scenarioQuizFromLesson,
  summarizeLesson,
} from "../lib/aiLessonTools";
import { deepSearch, localSearch, titleSearch } from "../lib/contentSearch";
import { clearLibraryCache, loadLibraryManifest, setLibraryBase } from "../lib/lessonLibrary";
import type { LessonMeta } from "../types";

const LESSON_HTML = `<!doctype html><html lang="fa"><body>
  <nav>منوی مخزن</nav>
  <article><h2>علائم بالینی تنگی آئورت</h2>
    <p>تریاد کلاسیک تنگی آئورت شامل سنکوپ، آنژین و تنگی نفس است. سوفل سیستولیک جهشی در کانون آئورت شنیده می‌شود.</p></article>
  <article><h2>مدیریت و درمان</h2>
    <p>در تنگی شدیدِ علامت‌دار، جایگزینی دریچه با SAVR یا TAVR انجام می‌شود. بیمارِ پرخطرِ جراحی کاندیدِ TAVR است.</p></article>
  <footer>پایان</footer>
</body></html>`;

const LESSON: LessonMeta = {
  id: "cardio/as",
  subject: "cardio",
  title: "تنگی آئورت",
  path: "cardio/as.html",
  minutes: 45,
  sections: 2,
  words: 900,
  flashcards: 20,
  tables: 1,
  mcq: 8,
  appSubjectKeys: ["cardio"],
};

const MANIFEST = {
  version: "live-1",
  updatedAt: "2026-12-31",
  index: "index.html",
  counts: { subjects: 1, lessons: 1, minutes: 45 },
  subjects: [{ key: "cardio", name: "قلب و عروق", count: 1, minutes: 45, appSubjectKeys: ["cardio"] }],
  lessons: [LESSON],
};

const QUIZ = [
  {
    question: "تریاد کلاسیک تنگی آئورت کدام است؟",
    options: ["سنکوپ، آنژین، تنگی نفس", "تب، سرفه، رینوره", "هماچوری، پروتئینوری، ادم", "یرقان، اسهال، استفراغ"],
    answer: 0,
    explanation: "در بخشِ علائم صریح آمده است.",
    section: "علائم بالینی تنگی آئورت",
  },
  {
    question: "در تنگی شدیدِ علامت‌دار، درمانِ استاندارد چیست؟",
    options: ["مشاهدهٔ انتظاری", "جایگزینی دریچه (SAVR/TAVR)", "فقط دیورتیک", "آنتی‌بیوتیک پروفیلاکسی"],
    answer: 1,
    explanation: "جایگزینی دریچه در بیمارِ علامت‌دار.",
    section: "مدیریت و درمان",
  },
];

const SCENARIO = [
  {
    question:
      "مرد ۷۸ ساله با سنکوپِ گذرا و آنژینِ کوششی مراجعه کرده است. سوفلِ سیستولیکِ جهشی در کانونِ آئورت شنیده می‌شود. بهترین قدمِ بعدی؟",
    options: ["اکوکاردیوگرافی", "استراحت مطلق", "آنتی‌بیوتیک", "کولونوسکوپی"],
    answer: 0,
    explanation: "برای تأییدِ شدتِ تنگی و تصمیمِ درمان.",
    section: "علائم بالینی تنگی آئورت",
  },
];

let lessonServer: Server | null = null;
let aiServer: Server | null = null;
let lessonPort = 0;
let aiPort = 0;
const aiLog: { kind: string; promptChars: number }[] = [];

function listen(handler: Parameters<typeof createServer>[1]): Promise<{ server: Server; port: number }> {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, port: typeof address === "object" && address ? address.port : 0 });
    });
  });
}

/** سرویسِ شبیه‌سازی‌شدهٔ OpenAI: نوعِ پرامپت را می‌شناسد و پاسخِ JSONِ درست می‌دهد */
function replyFor(prompt: string): string {
  if (prompt.includes("فلش‌کارت")) {
    aiLog.push({ kind: "cards", promptChars: prompt.length });
    return JSON.stringify([{ front: "تریاد تنگی آئورت؟", back: "سنکوپ، آنژین، تنگی نفس" }]);
  }
  if (prompt.includes("سناریوییِ بالینی")) {
    aiLog.push({ kind: "scenario", promptChars: prompt.length });
    return JSON.stringify(SCENARIO);
  }
  if (prompt.includes("چهارگزینه")) {
    aiLog.push({ kind: "quiz", promptChars: prompt.length });
    return JSON.stringify(QUIZ);
  }
  if (prompt.includes("خلاصه‌نویسِ درسنامه")) {
    aiLog.push({ kind: "summary", promptChars: prompt.length });
    return "• تریاد: سنکوپ، آنژین، تنگی نفس\n• درمانِ تنگی شدیدِ علامت‌دار: جایگزینی دریچه (SAVR/TAVR)\n• دامِ آزمونی: TAVR برای بیمارِ پرخطر";
  }
  if (prompt.includes("پادکست")) {
    aiLog.push({ kind: "podcast", promptChars: prompt.length });
    return "سلام. امروز دربارهٔ تنگی آئورت حرف می‌زنیم. تریاد: سنکوپ، آنژین، تنگی نفس. درمان: جایگزینی دریچه.";
  }
  aiLog.push({ kind: "answer", promptChars: prompt.length });
  return "طبق [منبع ۱] در بیمارِ پرخطر، TAVR انتخاب می‌شود.";
}

describe("🚀 اجرای واقعیِ سرتاسری روی HTTPِ محلی", () => {
  it("مخزن و سرویس را بالا می‌آورد و همهٔ مسیرها را واقعاً اجرا می‌کند", async () => {
    const lessons = await listen((req, res) => {
      if (req.url?.includes("cardio/as.html")) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(LESSON_HTML);
        return;
      }
      if (req.url?.startsWith("/lib/manifest.json")) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(MANIFEST));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    const ai = await listen((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body) as { messages: { role: string; content: string }[] };
          const prompt = parsed.messages.map((message) => message.content).join("\n");
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ choices: [{ message: { content: replyFor(prompt) } }] }));
        } catch {
          res.writeHead(400);
          res.end("bad request");
        }
      });
    });
    lessonServer = lessons.server;
    aiServer = ai.server;
    lessonPort = lessons.port;
    aiPort = ai.port;

    setLibraryBase(`http://127.0.0.1:${lessonPort}/lib/`);
    clearLibraryCache();
    clearLibraryGroundingCache();
    saveAiConfig({ baseUrl: `http://127.0.0.1:${aiPort}/v1`, apiKey: "", model: "local-test-model" });

    // ۱) مانیفست از «مخزن»
    const load = await loadLibraryManifest();
    expect(load.manifest?.lessons).toHaveLength(1);

    // ۲) بازیابیِ RAG: سؤال → انتخابِ درسنامه → گرفتنِ صفحه → تکه‌های مرتبط
    const grounding = await gatherLibraryGrounding("درمان تنگی آئورت شدید با TAVR");
    expect(grounding.sources.length).toBeGreaterThan(0);
    expect(grounding.text).toContain("TAVR");

    // ۳) متنِ درسنامه برای ابزارها
    const text = await lessonText(LESSON);
    expect(text).toContain("## مدیریت و درمان");

    // ۴) چهار ابزار
    const quiz = await quizFromLesson(LESSON, 6);
    const scenario = await scenarioQuizFromLesson(LESSON, 4);
    const cards = await cardsFromLesson(LESSON, 5);
    const podcast = await podcastFromLesson(LESSON);
    const summary = await summarizeLesson(LESSON);
    const answer = await askLesson(LESSON, "درمان در بیمارِ پرخطر چیست؟", { lessonUrl: "http://x/cardio/as.html", subject: "قلب" });

    // ۵) جست‌وجوی سراسری (عنوان + متنِ واقعی)
    const titles = titleSearch(load.manifest, "تنگی آئورت");
    const deep = await deepSearch("TAVR", load.manifest?.lessons ?? [], { lessonLimit: 3 });
    const local = localSearch("TAVR", [{ kind: "card", id: "c1", title: "درمانِ تنگی شدید؟", body: "SAVR یا TAVR" }]);

    // گزارشِ خوانا برای اجرای دستی
    console.log("\n========== 🚀 گزارشِ اجرای واقعی ==========");
    console.log(`مخزن: http://127.0.0.1:${lessonPort}/lib/  |  سرویس: http://127.0.0.1:${aiPort}/v1`);
    console.log(`منابعِ RAG: ${grounding.sources.map((s) => s.title).join("، ")} | حجمِ زمینه: ${grounding.text.length} حرف`);
    console.log(`آزمون: ${quiz.length} سؤال | سناریو: ${scenario.length} سؤال | کارت: ${cards.length} | پادکست: ${podcast.length} حرف`);
    console.log(`پرسش: «${answer.reply}» ← منبع: ${answer.sources.map((s) => s.title).join("، ")}`);
    console.log(`جست‌وجو: عنوان ${titles.length} نتیجه | متن ${deep.length} نتیجه (${deep.map((h) => h.section).join(" / ")}) | محلی ${local.length} نتیجه`);
    console.log(`خلاصه (${summary.split("\n").length} خط): ${summary.split("\n")[0]}`);
    console.log(`درخواست‌های سرویس: ${aiLog.map((row) => `${row.kind}(${row.promptChars})`).join(", ")}`);
    console.log("==========================================\n");

    expect(quiz[0].answerIndex).toBe(0);
    expect(scenario[0].question).toContain("۷۸ ساله");
    expect(cards[0].front).toContain("تریاد");
    expect(podcast).toContain("تنگی آئورت");
    expect(answer.reply).toContain("TAVR");
    expect(deep.length).toBeGreaterThan(0);
    expect(deep[0].snippet.length).toBeGreaterThan(0);
    expect(summary).toContain("• تریاد");
    expect(local).toHaveLength(1);
    // هیچ درخواستی بی‌دلیل نبوده: ۶ فراخوانی برای ۶ ابزار
    expect(aiLog.length).toBe(6);
  }, 60_000);
});

afterAll(async () => {
  await new Promise<void>((resolve) => (lessonServer ? lessonServer.close(() => resolve()) : resolve()));
  await new Promise<void>((resolve) => (aiServer ? aiServer.close(() => resolve()) : resolve()));
});
