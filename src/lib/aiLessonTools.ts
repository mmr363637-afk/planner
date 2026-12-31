// ===== 🧰 ابزارهای هوش مصنوعی روی یک درسنامهٔ مخزن (DATA) =====
//
// چهار ابزار که همه یک ورودی دارند: متنِ واقعیِ همان درسنامه.
//
//   🃏 کارت       → از تکه‌های درسنامه فلش‌کارت ساخته می‌شود (همان `aiGenerateCards`)
//   📝 آزمون      → سؤال چهارگزینه‌ای با پاسخِ مستند به متن و ارجاع به بخش
//   🎧 پادکست     → متنِ گفتاریِ ۳–۵ دقیقه‌ای برای مرورِ شنیداری (خواندنش با متن‌خوانِ آفلاین)
//   💬 بپرس       → پرسشِ آزاد، فقط با زمینهٔ همان درسنامه (نه کلِ کتابخانه)
//
// قاعده‌های ثابت (همان اصولِ `aiLibrary`):
//   • متن با `getLessonChunks` از مخزن می‌آید و در حافظهٔ همان نشست کش می‌شود؛
//     HTML هیچ‌جا ذخیره نمی‌شود و کلِ مخزن هرگز دانلود نمی‌شود.
//   • هر چهار ابزار «هرمِ اعتبار» دارند: فقط از همان متن. اگر متن کافی نبود،
//     خروجی کمتر می‌آید (یا خطای روشن) — ساختنِ نکتهٔ بیرون از منبع ممنوع است.
//   • پاسخ‌ها همیشه «منبع» دارند: عنوانِ درسنامه + بخشِ متن.
//   • آفلاین/بدونِ اتصال: این ماژول خودش چیزی صدا نمی‌زند؛ خطای دستیار بالا می‌آید
//     و UI همان پیامِ فارسیِ `ai.ts` را نشان می‌دهد.

import { aiGenerateCards, normalizeCardCount, requestAiChat, type AiCard, type AiChatMessage } from "./ai";
import { chunksToText, getLessonChunks, rankChunks } from "./aiLibrary";
import { aiAssistantReply } from "./studyAssistant";
import type { LessonMeta } from "../types";

/** سقفِ متنی که به مدل می‌رود (کارت/آزمون/پادکست) — نه سهمیه را می‌سوزاند نه کیفیت را */
export const LESSON_TEXT_BUDGET = 12_000;
/** تعدادِ پیش‌فرضِ سؤالِ آزمون */
export const LESSON_QUIZ_COUNT = 8;
/** تعدادِ پیش‌فرضِ سؤالِ سناریویی (هر سؤال یک وینیتِ بالینی است) */
export const LESSON_SCENARIO_COUNT = 5;
/** کمترین/بیشترین سؤالِ آزمون */
export const LESSON_QUIZ_MIN = 4;
export const LESSON_QUIZ_MAX = 15;
/** سقفِ زمینهٔ پرسش از همین درسنامه (هم‌اندازهٔ بازیابیِ سراسری) */
export const LESSON_ASK_BUDGET = 6_000;
/**
 * خلاصهٔ درسنامه: ۴۰ تا ۸۰ خط.
 *
 * کاربر خواست خلاصه بلندتر باشد («خلاصه درسنامه رو ببر بالا بکن ۴۰ تا ۸۰ خط»)،
 * پس هم پرامپت این بازه را می‌خواهد و هم پاک‌سازی تا ۸۰ خط را نگه می‌دارد.
 * `LESSON_SUMMARY_MIN_LINES` فقط برای پیام/برچسب است؛ خطِ ساختگی اضافه نمی‌کنیم.
 */
export const LESSON_SUMMARY_MIN_LINES = 40;
export const LESSON_SUMMARY_MAX_LINES = 80;

export interface LessonQuizQuestion {
  question: string;
  options: string[];
  /** اندیسِ پاسخِ درست در `options` (۰ تا ۳) */
  answerIndex: number;
  explanation?: string;
  /** عنوانِ بخشِ درسنامه که سؤال از آن آمده */
  section?: string;
}

/** متنی که همهٔ ابزارها روی آن کار می‌کنند */
export async function lessonText(lesson: LessonMeta, opts: { signal?: AbortSignal; fetchHtml?: (url: string) => Promise<string | null> } = {}): Promise<string> {
  const chunks = await getLessonChunks(lesson, opts);
  return chunksToText(chunks, LESSON_TEXT_BUDGET);
}

function requireText(text: string): string {
  if (!text.trim()) throw new Error("متنِ درسنامه در دسترس نبود (شاید آفلاین بودی)؛ دوباره تلاش کن.");
  return text;
}

// ---------- 🃏 کارت ----------

/** ساختِ فلش‌کارت از متنِ واقعیِ درسنامه؛ خروجی همان شکلِ «ساخت خودکار» است */
export async function cardsFromLesson(lesson: LessonMeta, count = 12): Promise<AiCard[]> {
  const text = requireText(await lessonText(lesson));
  return aiGenerateCards(text, normalizeCardCount(count));
}

// ---------- 📝 آزمون ----------

export function buildLessonQuizPrompt(lesson: LessonMeta, text: string, count: number): AiChatMessage[] {
  const n = Math.min(LESSON_QUIZ_MAX, Math.max(LESSON_QUIZ_MIN, Math.floor(count) || LESSON_QUIZ_COUNT));
  return [
    {
      role: "system",
      content:
        `تو آزمون‌سازِ یک دانشجوی پزشکی هستی. از «متنِ درسنامه»ی داده‌شده دقیقاً تا ${n} سؤالِ چهارگزینه‌ایِ استاندارد بساز. ` +
        "خروجی را فقط به‌صورت یک آرایهٔ JSON معتبر بده، بدونِ هیچ توضیحِ اضافه: " +
        '[{"question":"صورتِ سؤال","options":["گزینه ۱","گزینه ۲","گزینه ۳","گزینه ۴"],"answer":0,"explanation":"یک خط چرا این درست است","section":"عنوانِ بخشِ متن"}] ' +
        "قانون‌های سخت: (۱) پاسخِ درست باید مستقیماً از همان متن پشتیبانی شود؛ اگر نبود آن سؤال را نساز. " +
        "(۲) هر سؤال یک پاسخِ درست و سه گزینهٔ انحرافیِ منطقی داشته باشد (نزدیک به پاسخ، نه بی‌معنی). " +
        "(۳) `answer` اندیسِ صفرپایهٔ گزینهٔ درست است. (۴) سؤال‌ها تکراری نباشند و روی نکاتِ مهمِ بالینی/تشخیصی تمرکز کنند. " +
        "(۵) `section` را عیناً از عنوان‌های متن بردار. فارسی و بدونِ حشو. " +
        `عنوانِ درسنامه: «${lesson.title}».`,
    },
    { role: "user", content: text },
  ];
}

/** خواندنِ آرایهٔ JSON از پاسخِ مدل (تحملِ ```json و متنِ اضافه) */
function firstJsonArray(raw: string): unknown[] {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : raw;
  const start = body.indexOf("[");
  const end = body.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  try {
    const parsed = JSON.parse(body.slice(start, end + 1)) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const squeeze = (value: string): string => value.replace(/\s+/g, " ").trim();

/**
 * پاک‌سازیِ خروجیِ آزمون.
 * هر سؤالی که «چهار گزینهٔ یکتا»، «یک پاسخِ درست در بازه» و «صورتِ سؤالِ واقعی»
 * نداشته باشد کنار می‌رود — بهتر است آزمون ۵ سؤالی باشد تا یک سؤالِ خراب.
 */
export function parseLessonQuiz(raw: string, limit = LESSON_QUIZ_MAX): LessonQuizQuestion[] {
  const rows = firstJsonArray(raw);
  const out: LessonQuizQuestion[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const question = squeeze(typeof r.question === "string" ? r.question : "");
    if (question.length < 8) continue;
    const key = question.replace(/[\s؟?.,،؛;:]/g, "");
    if (seen.has(key)) continue;
    const rawOptions = Array.isArray(r.options) ? r.options : [];
    const options = rawOptions.map((option) => squeeze(typeof option === "string" ? option : "")).filter(Boolean);
    if (options.length !== 4) continue;
    if (new Set(options.map((option) => option.replace(/\s+/g, "").toLowerCase())).size !== 4) continue;
    const answerRaw = r.answer ?? r.answerIndex ?? r.correct;
    const answerIndex = Math.floor(Number(answerRaw));
    if (!Number.isFinite(answerIndex) || answerIndex < 0 || answerIndex > 3) continue;
    seen.add(key);
    out.push({
      question,
      options,
      answerIndex,
      ...(typeof r.explanation === "string" && squeeze(r.explanation) ? { explanation: squeeze(r.explanation) } : {}),
      ...(typeof r.section === "string" && squeeze(r.section) ? { section: squeeze(r.section) } : {}),
    });
    if (out.length >= limit) break;
  }
  return out;
}

export async function quizFromLesson(lesson: LessonMeta, count = LESSON_QUIZ_COUNT): Promise<LessonQuizQuestion[]> {
  return runQuiz(lesson, count, buildLessonQuizPrompt);
}

/**
 * 🩺 سناریوی بالینی — همان قراردادِ JSONِ آزمون، ولی هر سؤال یک وینیتِ کوتاه است
 * (بیمارِ فرضی با شرح‌حال/یافته‌ها) و پرسش «بهترین قدمِ بعدی / تشخیصِ محتمل» از همان متن.
 * چون از `parseLessonQuiz` رد می‌شود، سؤالِ ناقص یا بی‌پاسخ هم مثلِ آزمونِ معمولی حذف می‌شود.
 */
export function buildScenarioQuizPrompt(lesson: LessonMeta, text: string, count: number): AiChatMessage[] {
  const n = Math.min(LESSON_QUIZ_MAX, Math.max(LESSON_QUIZ_MIN, Math.floor(count) || LESSON_SCENARIO_COUNT));
  return [
    {
      role: "system",
      content:
        `تو معلمِ بالینیِ یک دانشجوی پزشکی هستی. از «متنِ درسنامه»ی داده‌شده تا ${n} سؤالِ **سناریوییِ بالینی** بساز. ` +
        "هر سؤال یک وینیتِ کوتاه و واقع‌نما باشد (سن و جنس، شکایتِ اصلی، یک یافتهٔ معاینه یا آزمایش، و اگر متن اجازه می‌دهد یک نکتهٔ سیرِ بیماری) و بعد یک پرسشِ روشن: بهترین قدمِ بعدی، تشخیصِ محتمل، یا تفسیرِ یافته. " +
        "خروجی را فقط به‌صورت یک آرایهٔ JSON معتبر بده، بدونِ توضیحِ اضافه: " +
        '[{"question":"وینیت + پرسش","options":["گزینه ۱","گزینه ۲","گزینه ۳","گزینه ۴"],"answer":0,"explanation":"یک خط استدلال","section":"عنوانِ بخشِ متن"}] ' +
        "قانون‌های سخت: (۱) همهٔ داده‌های وینیت و پاسخ باید از همان متن پشتیبانی شوند؛ عدد و آزمایشِ ساختگی نساز. " +
        "(۲) یک پاسخِ درست و سه گزینهٔ انحرافیِ نزدیک (تشخیص‌های افتراقیِ همان متن). (۳) `answer` اندیسِ صفرپایه است. " +
        "(۴) وینیت کوتاه باشد (۲ تا ۴ جمله) و صورتِ سؤال در انتهای همان رشته بیاید. " +
        "(۵) `section` را عیناً از عنوان‌های متن بردار. فارسی و بدونِ حشو. " +
        `عنوانِ درسنامه: «${lesson.title}».`,
    },
    { role: "user", content: text },
  ];
}

export async function scenarioQuizFromLesson(lesson: LessonMeta, count = LESSON_SCENARIO_COUNT): Promise<LessonQuizQuestion[]> {
  return runQuiz(lesson, count, buildScenarioQuizPrompt);
}

/** مسیرِ مشترکِ آزمون و سناریو: متن → پرامپت → پاک‌سازیِ سخت‌گیرانه */
async function runQuiz(
  lesson: LessonMeta,
  count: number,
  build: (lesson: LessonMeta, text: string, count: number) => AiChatMessage[],
): Promise<LessonQuizQuestion[]> {
  const text = requireText(await lessonText(lesson));
  const raw = await requestAiChat(build(lesson, text, count));
  const questions = parseLessonQuiz(raw, Math.min(LESSON_QUIZ_MAX, Math.max(LESSON_QUIZ_MIN, count)));
  if (questions.length === 0) throw new Error("مدل سؤالِ قابلِ استفاده نداد؛ دوباره تلاش کن یا متنِ کوتاه‌تری انتخاب کن.");
  return questions;
}

// ---------- 🎧 پادکست ----------

export function buildPodcastPrompt(lesson: LessonMeta, text: string): AiChatMessage[] {
  return [
    {
      role: "system",
      content:
        "تو نویسندهٔ پادکستِ مرورِ یک درسنامهٔ پزشکی هستی. از «متنِ درسنامه»ی داده‌شده یک روایتِ گفتاریِ فارسی بنویس که در حدودِ ۴ دقیقه خوانده شود (۴۵۰ تا ۷۰۰ واژه): " +
        "یک جملهٔ قلاب در شروع، بعد ۴ تا ۶ بخشِ کوتاه (هر بخش با یک تیترِ کوتاه در یک خط)، و در پایان «۳ نکتهٔ کلیدی» به شکلِ جمله‌های کوتاه. " +
        "برای شنیدن نوشته می‌شود: جمله‌های کوتاه، بدونِ جدول، بدونِ نماد و شماره‌گذاریِ پیچیده، بدونِ «اسلاید» یا «شکل». " +
        "فقط از همان متن استفاده کن و چیزی از خودت اضافه نکن؛ اگر نکته‌ای در متن نبود، نگو. خروجی فقط متنِ ساده. " +
        `عنوانِ درسنامه: «${lesson.title}».`,
    },
    { role: "user", content: text },
  ];
}

export async function podcastFromLesson(lesson: LessonMeta): Promise<string> {
  const text = requireText(await lessonText(lesson));
  const script = await requestAiChat(buildPodcastPrompt(lesson, text));
  return script.trim();
}

// ---------- 🧾 خلاصهٔ درسنامه (برای یادداشتِ مبحث / مرورِ سریع) ----------

export function buildLessonSummaryPrompt(lesson: LessonMeta, text: string): AiChatMessage[] {
  return [
    {
      role: "system",
      content:
        "تو خلاصه‌نویسِ درسنامه برای یک دانشجوی پزشکی هستی که فردا امتحان دارد. از «متنِ درسنامه»ی داده‌شده یک خلاصهٔ کامل و امتحان‌محور بساز: " +
        "**۴۰ تا ۸۰ خط**، هر خط با «•» شروع شود و یک نکتهٔ مستقلِ قابلِ حفظ داشته باشد (خط‌های تنبل و تکرارِ هم ممنوع). " +
        "ساختار: همهٔ سرفصل‌های متن را به‌ترتیب پوشش بده — تعریف و اهمیت، اپیدمیولوژی/عواملِ خطر (اگر در متن هست)، پاتوفیزیولوژی، علائم و نشانه‌ها، تشخیص (یافتهٔ کلیدی، آزمایش، تصویربرداری، معیارها)، تشخیصِ افتراقی، درمان (خطِ اول، جایگزین‌ها، دوزها و مواردِ جراحی/مداخله‌ای که در متن آمده)، عوارض و پیش‌آگهی، و در پایان ۳ تا ۵ خط «نکتهٔ آزمونی/دامِ رایج». " +
        "برای رسیدن به این طول، جزئیاتِ همان متن را باز کن: اعداد، معیارها، مقایسه‌ها، تفاوتِ انواع و اندیکاسیون‌ها — نه اینکه جمله‌ها را کش بدهی. اگر بخشی در متن نبود، همان بخش را حذف کن و جای خالی‌اش را با نکتهٔ ساختگی پر نکن. " +
        "قانون‌های سخت: فقط از همان متن؛ عدد، دوز و نامِ داروی ساختگی ممنوع. " +
        `فارسیِ ساده، جمله‌های کوتاه و روشن، بدونِ مقدمه و بدونِ جملهٔ پایانیِ تشریفاتی. عنوان درسنامه: «${lesson.title}».`,
    },
    { role: "user", content: text },
  ];
}

/** پاک‌سازیِ خلاصه: حذفِ حصارِ کد، خط‌های خالی، سقفِ خط، و «•» یکدست */
export function parseLessonSummary(raw: string, maxLines = LESSON_SUMMARY_MAX_LINES): string {
  const body = raw.replace(/```[a-z]*\n?/gi, "").replace(/```/g, "");
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*–—]\s*/, "• ").replace(/^\s*(•)?\s*/, (match) => (match.includes("•") ? "• " : "")).trim())
    .filter(Boolean)
    .slice(0, maxLines);
  const joined = lines.join("\n").trim();
  if (!joined) throw new Error("خلاصه‌ای برنگشت؛ دوباره تلاش کن.");
  return joined;
}

export async function summarizeLesson(lesson: LessonMeta): Promise<string> {
  const text = requireText(await lessonText(lesson));
  const raw = await requestAiChat(buildLessonSummaryPrompt(lesson, text));
  return parseLessonSummary(raw);
}

// ---------- 💬 پرسش از همین درسنامه ----------

export interface LessonAnswer {
  reply: string;
  sources: { index: number; title: string; section: string; url: string }[];
}

/**
 * پاسخ به پرسشِ آزاد، اما فقط با زمینهٔ همین درسنامه.
 * رتبه‌بندیِ تکه‌ها با همان `scoreChunkAgainstQuery` است تا از یک درسنامهٔ ۳۰۰
 * کیلوبایتی فقط بخش‌های مربوط به همین پرسش به مدل برود.
 */
export async function askLesson(
  lesson: LessonMeta,
  question: string,
  opts: { signal?: AbortSignal; lessonUrl?: string; subject?: string; fetchHtml?: (url: string) => Promise<string | null> } = {},
): Promise<LessonAnswer> {
  const q = question.trim();
  if (!q) throw new Error("اول سؤالت را بنویس.");
  const chunks = await getLessonChunks(lesson, { signal: opts.signal, fetchHtml: opts.fetchHtml });
  if (chunks.length === 0) throw new Error("متنِ درسنامه در دسترس نبود (شاید آفلاین بودی)؛ دوباره تلاش کن.");
  const best = rankChunks(q, chunks, 5);
  const picked = best.length > 0 ? best.map((row) => row.chunk) : chunks.slice(0, 4);
  const text = chunksToText(picked, LESSON_ASK_BUDGET);
  const sections = Array.from(new Set(picked.map((chunk) => chunk.heading).filter(Boolean))).slice(0, 3);
  const reply = await aiAssistantReply("study", q, undefined, [], opts.signal, {
    text,
    sources: [{ index: 1, title: lesson.title, subject: opts.subject ?? "" }],
  });
  return {
    reply,
    sources: [
      {
        index: 1,
        title: lesson.title,
        section: sections.join(" · "),
        url: opts.lessonUrl ?? "",
      },
    ],
  };
}
