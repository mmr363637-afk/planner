// ===== 🔗 دستیار هوشمند + مخزنِ داده (ریپوی DATA) =====
//
// درخواستِ کاربر: «ریپوی data را وصل کنیم» — یعنی وقتی از دستیار سؤال می‌پرسیم،
// اول در **محتوای واقعیِ** کتابخانهٔ درسنامه‌های مخزن
// (https://github.com/mmr363637-afk/DATA) بگردد و همان تکه‌ها را به‌عنوان زمینه
// به مدل بدهد؛ نه اینکه مدل از حافظهٔ خودش جواب بدهد.
//
// این ماژول «بازیابی» (retrieval) است، نه دانلودِ مخزن. قواعدش دقیقاً همان اصولِ
// `lessonLibrary.ts` و `contentHub.ts` است و هیچ‌کدام نقض نمی‌شود:
//
//   • مخزن منبعِ حقیقت است: عنوان/مسیر/درس از همان `manifest.json` می‌آید و هیچ
//     فهرستی در اپ بازتولید یا باندل نمی‌شود.
//   • حداکثر ۳ درسنامهٔ کاندید و ۲ منبعِ نهایی، فقط «هنگامِ پرسش» گرفته می‌شود؛ هرگز
//     کلِ مخزن.
//   • HTML هیچ‌جا ذخیره نمی‌شود: نه localStorage، نه Cache Storage. (اصلِ صریحِ
//     پروژه: «محتوای HTML هیچ‌جا ذخیره نمی‌شود».) فقط در حافظهٔ همین نشست، برای
//     اینکه سؤالِ دوم روی همان درسنامه دوباره ۳۰۰ کیلوبایت دانلود نکند.
//   • سؤالِ کاربر به مخزن فرستاده نمی‌شود؛ جست‌وجو کامل روی همین دستگاه انجام
//     می‌شود و از مخزن فقط آدرسِ همان صفحهٔ درسنامه درخواست می‌شود (بدونِ query).
//   • آفلاین/خطا/۴۰۴ ⇒ صفر خطا: نتیجهٔ خالی برمی‌گردد و دستیار مثل قبل جواب می‌دهد.
//
// چرا تکه‌تکه (chunk) و نه کلِ صفحه؟ یک درسنامه گاهی ۳۰۰ کیلوبایت است (شاملِ SVG
// و دکمه‌ها). فرستادنِ کلِ آن به مدل نه در سهمیهٔ سرویس‌های رایگان جا می‌شود و نه
// کمکی می‌کند؛ پس صفحه به بخش‌های ~۹۰۰ حرفی شکسته می‌شود، بخش‌ها با واژه‌های
// سؤال امتیاز می‌گیرند و فقط بهترین‌ها (با سقفِ ۶۰۰۰ حرف) به مدل می‌رود.

import type { LibraryManifest, LessonMeta } from "../types";
import { libraryUrl } from "./libraryRepo";
import { loadLibraryManifest } from "./lessonLibrary";
import { normalizeFa, tokenize } from "./textSearch";

/** چند درسنامه در نهایت به‌عنوان «منبع» به مدل داده شود (سقفِ پاسخ) */
export const AI_LIBRARY_LESSON_LIMIT = 2;
/** سقفِ حرفِ زمینه‌ای که به مدل می‌رود */
export const AI_LIBRARY_CONTEXT_CHARS = 6_000;
/** اندازهٔ هر تکهٔ متن داخلِ یک درسنامه */
export const AI_LIBRARY_CHUNK_CHARS = 900;
/** چند درسنامهٔ کاندید (به ترتیبِ امتیاز) حاضریم باز کنیم — با پذیرشِ تکه‌ها زودتر می‌ایستیم */
export const AI_LIBRARY_CANDIDATE_LIMIT = 3;
/** حداکثر تکه از هر درسنامه */
export const AI_LIBRARY_CHUNKS_PER_LESSON = 3;
/** مهلتِ گرفتنِ هر صفحهٔ درسنامه */
export const AI_LIBRARY_PAGE_TIMEOUT_MS = 15_000;
/** سقفِ حجمِ HTMLی که می‌خوانیم (محافظِ حافظه روی گوشی) */
export const AI_LIBRARY_MAX_PAGE_CHARS = 800_000;
/** چند درسنامه در حافظهٔ همین نشست نگه داشته شود */
const MEMORY_CACHE_LIMIT = 6;
/** کلیدِ تنظیمِ «هنگام پرسش در کتابخانه بگرد» */
const TOGGLE_KEY = "sp_ai_library_grounding";

/** یک تکهٔ خوانا از درسنامه: عنوانِ بخش + متن */
export interface LessonChunk {
  heading: string;
  text: string;
}

/** منبعی که پاسخ بر پایهٔ آن ساخته شده (برای نمایشِ لینک زیرِ پاسخ) */
export interface LibrarySource {
  /** شمارهٔ منبع در زمینه (۱، ۲، …) — همان که مدل به آن ارجاع می‌دهد */
  index: number;
  id: string;
  title: string;
  subject: string;
  url: string;
}

export interface LibraryGrounding {
  sources: LibrarySource[];
  /** متنِ آمادهٔ زمینه برای پرامپت (خالی = چیزی پیدا نشد) */
  text: string;
  chars: number;
  lessons: number;
  /** اگر خالی بود، دلیلِ فارسی برای نمایش در UI */
  note: string;
}

// ---------- تنظیمِ روشن/خاموش ----------

/**
 * آیا هنگام پرسش در کتابخانه جست‌وجو شود؟ پیش‌فرض **روشن** است (این همان
 * قابلیتی است که کاربر خواسته)؛ خاموش‌کردنش فقط یک پرچم در localStorage است.
 */
export function libraryGroundingEnabled(): boolean {
  try {
    return localStorage.getItem(TOGGLE_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setLibraryGroundingEnabled(on: boolean): void {
  try {
    if (on) localStorage.removeItem(TOGGLE_KEY);
    else localStorage.setItem(TOGGLE_KEY, "0");
  } catch {
    /* سهمیهٔ پر/حالتِ خصوصی — پیش‌فرض (روشن) می‌ماند */
  }
}

// ---------- تکه‌کردنِ HTML درسنامه ----------

/** تگ‌هایی که هیچ متنی برای مدل ندارند (آیکون، منو، دکمه، اسکریپت…) */
const DROP_SELECTOR = "script, style, noscript, svg, button, nav, header, footer, aside, form, template, iframe, input, select, textarea";

function parseHtml(html: string): Document | null {
  try {
    if (typeof DOMParser === "undefined") return null;
    return new DOMParser().parseFromString(html, "text/html");
  } catch {
    return null;
  }
}

function tidy(value: string): string {
  // نیم‌فاصله (U+200C) عمداً حفظ می‌شود: «می‌شود» با «می شود» یکی نیست و متن به
  // مدل هم باید همان فارسیِ درست باشد. فقط نشانه‌های جهت/نامرئی پاک می‌شوند.
  return String(value ?? "")
    .replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** بدونِ DOM (تست/محیطِ بدونِ DOMParser): حذفِ تگ و شکستن به پاراگراف */
function stripTags(html: string): string {
  return tidy(
    String(html ?? "")
      .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
}

/** شکستنِ متن به جمله‌های کوتاه بدونِ lookbehind (سازگاری با وب‌ویوهای قدیمی) */
function splitSentences(text: string): string[] {
  const out: string[] = [];
  let buffer = "";
  for (const char of text) {
    buffer += char;
    if (".!?؟…؛;،:".includes(char)) {
      out.push(buffer);
      buffer = "";
    }
  }
  if (buffer.trim()) out.push(buffer);
  return out;
}

/** بسته‌بندیِ متن در تکه‌های حداکثر `maxChars` حرفی (بدونِ بریدنِ وسطِ جمله) */
export function packText(text: string, maxChars = AI_LIBRARY_CHUNK_CHARS): string[] {
  const clean = tidy(text);
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  const pieces: string[] = [];
  let current = "";
  for (const sentence of splitSentences(clean)) {
    const piece = sentence.trim();
    if (!piece) continue;
    if (current && current.length + piece.length + 1 > maxChars) {
      pieces.push(current.trim());
      current = "";
    }
    if (piece.length > maxChars) {
      // جملهٔ تک‌نفسِ بلند (جدول/فهرست): بریدن بر اساسِ واژه
      for (const word of piece.split(" ")) {
        if (current && current.length + word.length + 1 > maxChars) {
          pieces.push(current.trim());
          current = "";
        }
        current += `${word} `;
      }
      continue;
    }
    current += `${piece} `;
  }
  if (current.trim()) pieces.push(current.trim());
  return pieces.filter(Boolean);
}

/**
 * استخراجِ تکه‌های خوانا از HTML یک درسنامه.
 * اول سراغِ `<article>`ها می‌رود (هر بخشِ درسنامه یک article با عنوانِ h2/h3 است)،
 * وگرنه به ترتیبِ بلوک‌های متنی (h1..h4، p، li، td) با «عنوانِ جاری» جلو می‌رود.
 */
export function extractLessonChunks(html: string, maxChars = AI_LIBRARY_CHUNK_CHARS): LessonChunk[] {
  const raw = String(html ?? "");
  if (!raw.trim()) return [];
  const doc = parseHtml(raw);
  if (!doc) {
    // مسیرِ بدونِ DOM: فقط متنِ خام، بدونِ عنوان
    return packText(stripTags(raw), maxChars).map((text) => ({ heading: "", text }));
  }
  doc.querySelectorAll(DROP_SELECTOR).forEach((node) => node.remove());

  const chunks: LessonChunk[] = [];
  const articles = Array.from(doc.querySelectorAll("article"));
  if (articles.length > 0) {
    for (const article of articles) {
      const heading = tidy(article.querySelector("h1, h2, h3, h4")?.textContent ?? "");
      const text = tidy(article.textContent ?? "");
      if (!text) continue;
      for (const piece of packText(text, maxChars)) chunks.push({ heading, text: piece });
    }
    if (chunks.length > 0) return chunks;
  }

  // مسیرِ پشتیبان: پیمایشِ ترتیبیِ بلوک‌ها با ردیابیِ عنوانِ بخش
  let heading = tidy(doc.querySelector("h1")?.textContent ?? "");
  let current = "";
  const flush = () => {
    if (!current.trim()) return;
    for (const piece of packText(current, maxChars)) chunks.push({ heading, text: piece });
    current = "";
  };
  const blocks = Array.from(doc.querySelectorAll("h1, h2, h3, h4, h5, p, li, td, dd, blockquote, figcaption"));
  for (const block of blocks) {
    const text = tidy(block.textContent ?? "");
    if (!text) continue;
    if (/^H[1-5]$/.test(block.tagName)) {
      flush();
      heading = text;
      continue;
    }
    current += `${text} `;
    if (current.length >= maxChars) flush();
  }
  flush();
  if (chunks.length > 0) return chunks;
  return packText(tidy(doc.body?.textContent ?? ""), maxChars).map((text) => ({ heading: "", text }));
}

// ---------- امتیازدهی و انتخاب ----------

/**
 * کمترین «وزنِ تطبیق» برای اینکه یک درسنامه کاندید شود.
 * وزن‌ها IDFِ نرمال‌شده‌اند (۰ تا ۱): واژهٔ کمیاب وزنِ نزدیکِ ۱ می‌گیرد («آئورت»)،
 * واژهٔ فراگیر وزنِ کم («درمان»، «شدید»). ۰٫۵ یعنی دستِ‌کم یک واژهٔ نسبتاً خاص
 * باید در عنوان/درس/نامِ فصل باشد؛ تطبیقِ صرفِ واژه‌های عمومی کافی نیست.
 */
export const AI_LIBRARY_MIN_HIT = 0.5;

/**
 * نسبتِ لازم به بهترین کاندید. درسنامه‌هایی که خیلی عقب‌ترند (مثلاً ۲ در برابر ۵)
 * گرفته نمی‌شوند تا برای هر پرسش دو صفحهٔ بی‌ربط دانلود نشود.
 */
export const AI_LIBRARY_MIN_RELATIVE = 0.45;

/**
 * واژه‌های پرسشی/برنامه‌ای که «محتوا» نیستند. بدونِ این‌ها جملهٔ «علائم تنگی آئورت
 * چیه؟» با واژهٔ «چیه» بی‌ربط حساب می‌شد. (نرمال‌شده: بدونِ نیم‌فاصله، «ی» فارسی.)
 */
const QUESTION_FILLER = new Set([
  "چیست", "چیه", "چی", "چه", "چطور", "چگونه", "چرا", "کدام", "کدوم", "آیا", "کجا", "چند", "چقدر",
  "تفاوت", "فرق", "توضیح", "بده", "بگو", "بنویس", "بفرست", "کنم", "کن", "کنید", "کنیم", "شود",
  "میشه", "کرد", "کند", "دارد", "دارم", "است", "هست", "هستش", "بود", "نیست", "شده", "مورد",
  "درباره", "بیشتر", "خلاصه", "خیلی", "همین", "چیز", "چیزی", "باید", "میخوام", "میخواهم", "کمک",
  "برنامه", "مطالعه", "درس", "امروز", "فردا", "الان", "حال", "هفته", "روز", "من", "بهم", "برام",
  "یعنی", "شامل", "کدومش", "اول", "بهتر", "بهترین", "سخت", "راحت", "کتابخانه", "کتاب", "منبع",
  "سوال", "پرسش", "جواب", "پاسخ", "میخواستم", "بگید", "بگویید", "میخوای", "میخوایم", "هستند",
]);

/**
 * آیا این واژه در متن هست؟
 *  • اول تطبیقِ زیررشته‌ای (ساده و سریع).
 *  • بعد «تطبیقِ ریشه‌ای»: پنج حرفِ اولِ واژه با پنج حرفِ اولِ یکی از واژه‌های متن
 *    مقایسه می‌شود. فارسی چسبان است و بدونِ این، «کرونری» عنوانِ «سندرم کرونر» را
 *    پیدا نمی‌کرد و «آورتیک» هیچ‌وقت به «آئورت» نمی‌رسید. زیرِ ۴ حرف عمداً انجام
 *    نمی‌شود تا «می/را/چه» همه‌چیز را نگیرد.
 */
function wordMatchesText(word: string, hay: string, tokens: string[]): boolean {
  if (!word) return false;
  if (hay.includes(word)) return true;
  if (word.length < 4) return false;
  const head = word.slice(0, 5);
  return tokens.some((token) => token.length >= 4 && (token.startsWith(head) || word.startsWith(token.slice(0, 5))));
}

/** نمایهٔ «متنِ قابلِ جست‌وجو»ی هر درسنامه — یک‌بار برای هر مانیفست ساخته می‌شود */
interface LessonHay {
  hay: string;
  tokens: string[];
}
const lessonHayCache = new WeakMap<LibraryManifest, LessonHay[]>();

function lessonHays(manifest: LibraryManifest): LessonHay[] {
  const hit = lessonHayCache.get(manifest);
  if (hit) return hit;
  const subjectNames = new Map(manifest.subjects.map((subject) => [subject.key, `${subject.name} ${subject.nameEn ?? ""}`]));
  const list = manifest.lessons.map((lesson) => {
    // عنوان دو بار می‌آید ⇒ وزنِ بیشتر؛ نامِ فایلِ مبدأ فقط پشتیبان است
    const title = normalizeFa(lesson.title);
    const hay = `${title} ${title} ${normalizeFa(subjectNames.get(lesson.subject) ?? lesson.subject)} ${normalizeFa(lesson.source ?? "")}`;
    return { hay, tokens: Array.from(new Set(hay.split(" ").filter(Boolean))) };
  });
  lessonHayCache.set(manifest, list);
  return list;
}

/**
 * انتخابِ درسنامه‌های مرتبط با سؤال (TF‑IDF سادهٔ روی خودِ مانیفست).
 *
 * چرا از `searchLessonsRanked` کتابخانه استفاده نمی‌کنیم؟ آن تابع برای «جست‌وجوی
 * نام» ساخته شده و شرطِ AND دارد: باید همهٔ واژه‌ها در عنوان باشند. سؤالِ واقعی
 * («علائم و درمان تنگی آئورت شدید چیست؟») همیشه واژهٔ افزوده دارد و با AND هیچ
 * نتیجه‌ای نمی‌داد. این‌جا هر واژه بر اساسِ «ندرت» وزن می‌گیرد و همان واژه‌های
 * خاص (آئورت) تصمیم می‌گیرند، نه واژه‌های فراگیر (درمان، شدید).
 */
export function rankLessonsForQuestion(manifest: LibraryManifest, question: string, limit = AI_LIBRARY_LESSON_LIMIT): LessonMeta[] {
  const words = tokenize(question).filter((word) => word.length >= 3 && !QUESTION_FILLER.has(word));
  if (words.length === 0) return [];
  const hays = lessonHays(manifest);
  const total = Math.max(1, manifest.lessons.length);

  // فراوانیِ هر واژه در درسنامه‌ها ⇒ وزنِ ندرت (IDF)
  const weights = new Map<string, number>();
  for (const word of words) {
    let seen = 0;
    for (const row of hays) if (wordMatchesText(word, row.hay, row.tokens)) seen += 1;
    // نرمال‌شده به لگاریتمِ کلِ درسنامه‌ها ⇒ آستانه با کتابخانهٔ کوچک هم درست کار می‌کند
    weights.set(word, Math.log(1 + total / (1 + seen)) / Math.log(1 + total));
  }

  const scored: { lesson: LessonMeta; hit: number }[] = [];
  hays.forEach((row, index) => {
    let hit = 0;
    let longestHit = 0;
    for (const word of words) {
      if (!wordMatchesText(word, row.hay, row.tokens)) continue;
      hit += weights.get(word) ?? 0;
      if (word.length > longestHit) longestHit = word.length;
    }
    // حداقل یک واژهٔ ≥۴ حرفی باید تطبیق خورده باشد (تا «چیه/کنم» تنها دلیل نباشد)
    if (longestHit < 4 || hit < AI_LIBRARY_MIN_HIT) return;
    scored.push({ lesson: manifest.lessons[index], hit });
  });
  if (scored.length === 0) return [];
  scored.sort((a, b) => b.hit - a.hit);
  const best = scored[0].hit;
  return scored
    .filter((row) => row.hit >= best * AI_LIBRARY_MIN_RELATIVE)
    .slice(0, Math.max(1, limit))
    .map((row) => row.lesson);
}

// ---------- امتیازدهی و انتخابِ تکه‌های متن ----------

/**
 * چقدر این تکه به سؤال مربوط است؟ (۰ تا ~۱)
 * «پوششِ واژه‌های سؤال» است، نه «همهٔ واژه‌ها» — چون یک تکهٔ ۹۰۰ حرفی هیچ‌وقت
 * همهٔ واژه‌های یک سؤالِ طولانی را ندارد و شرطِ AND همه را دور می‌ریخت.
 * عنوانِ بخش دو بار در متن تکرار می‌شود تا وزنِ بیشتری بگیرد.
 */
/** کمترین امتیازِ تکه برای اینکه به مدل برود (زیرِ این، متنِ بی‌ربط است) */
export const AI_LIBRARY_MIN_CHUNK_SCORE = 0.4;

/** واژه‌های «محتوا»ی سؤال: نه واژهٔ پرسشی، نه حرفِ اضافه */
function contentWords(query: string): string[] {
  const content = tokenize(query).filter((word) => word.length >= 3 && !QUESTION_FILLER.has(word));
  // اگر همه‌اش واژهٔ پرسشی بود (مثلِ «چی؟»)، به همان واژه‌های ≥۳ حرفی برمی‌گردیم
  return content.length > 0 ? content : tokenize(query).filter((word) => word.length >= 3);
}

export function scoreChunkAgainstQuery(query: string, chunk: LessonChunk): number {
  const words = contentWords(query);
  if (words.length === 0) return 0;
  const hay = `${normalizeFa(chunk.heading)} ${normalizeFa(chunk.heading)} ${normalizeFa(chunk.text)}`;
  if (!hay.trim()) return 0;
  const tokens = Array.from(new Set(hay.split(" ").filter(Boolean)));
  let total = 0;
  let hit = 0;
  for (const word of words) {
    const weight = word.length >= 4 ? 1.5 : 1;
    total += weight;
    if (wordMatchesText(word, hay, tokens)) hit += weight;
  }
  if (total === 0 || hit === 0) return 0;
  return hit / total;
}

/** بهترین تکه‌ها برای یک سؤال؛ هم‌امتیازها: متنِ کوتاه‌تر (متراکم‌تر) اول */
export function rankChunks(query: string, chunks: LessonChunk[], limit = AI_LIBRARY_CHUNKS_PER_LESSON): { chunk: LessonChunk; score: number }[] {
  const scored = chunks
    .map((chunk) => ({ chunk, score: scoreChunkAgainstQuery(query, chunk) }))
    .filter((row) => row.score >= AI_LIBRARY_MIN_CHUNK_SCORE)
    .sort((a, b) => b.score - a.score || a.chunk.text.length - b.chunk.text.length);
  return scored.slice(0, Math.max(0, limit));
}

interface GroundingEntry {
  source: LibrarySource;
  heading: string;
  text: string;
}

/** ساختِ متنِ نهاییِ زمینه با سقفِ حرف (منابع شماره‌دار تا مدل بتواند ارجاع بدهد) */
export function buildGroundingText(entries: GroundingEntry[], budgetChars = AI_LIBRARY_CONTEXT_CHARS): string {
  const blocks: string[] = [];
  let used = 0;
  for (const entry of entries) {
    const title = `[منبع ${entry.source.index}] «${entry.source.title}»${entry.source.subject ? ` — ${entry.source.subject}` : ""}`;
    const block = `${title}${entry.heading ? `\nبخش: ${entry.heading}` : ""}\n${entry.text}`;
    if (used + block.length > budgetChars) {
      const room = budgetChars - used;
      // «…» هم جا می‌خواهد؛ وگرنه متنِ نهایی دو حرف از سقف رد می‌شد.
      if (room > 400) blocks.push(`${block.slice(0, room - 2).trim()} …`);
      break;
    }
    blocks.push(block);
    used += block.length + 2;
  }
  return blocks.join("\n\n");
}

// ---------- گرفتنِ صفحهٔ درسنامه ----------

const chunkCache = new Map<string, LessonChunk[]>();

/**
 * «منفی‌کش» برای مانیفست: اگر مخزن در دسترس نبود، ۶۰ ثانیه دوباره تلاش نمی‌کنیم.
 * بدونِ این، هر پرسشِ بعدی روی اینترنتِ قطع/فیلترشده یک انتظارِ چندثانیه‌ای
 * دوباره می‌ساخت و دستیار کند می‌شد.
 */
let manifestFailedAt = 0;
const MANIFEST_RETRY_MS = 60_000;

/** پاک‌کردنِ حافظهٔ نشست (مثلاً بعد از تغییرِ آدرسِ مخزن) */
export function clearLibraryGroundingCache(): void {
  chunkCache.clear();
  manifestFailedAt = 0;
}

async function fetchLessonHtml(url: string, signal?: AbortSignal, timeoutMs = AI_LIBRARY_PAGE_TIMEOUT_MS): Promise<string | null> {
  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  signal?.addEventListener("abort", forwardAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    if (signal?.aborted) return null;
    const res = await fetch(url, { signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!res.ok) return null;
    const text = await res.text();
    return text.length > AI_LIBRARY_MAX_PAGE_CHARS ? text.slice(0, AI_LIBRARY_MAX_PAGE_CHARS) : text;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

/**
 * تکه‌های یک درسنامه — با همان کشِ حافظهٔ نشست.
 * برای ابزارهای دیگر (کارت/آزمون/پادکست/پرسش از همین درسنامه) هم استفاده می‌شود تا
 * یک صفحهٔ ۳۰۰ کیلوبایتی برای چهار ابزار چهار بار دانلود نشود.
 */
export async function getLessonChunks(lesson: LessonMeta, opts: LessonPageOptions = {}): Promise<LessonChunk[]> {
  const url = libraryUrl(lesson.path);
  const cached = chunkCache.get(url);
  if (cached) return cached;
  const html = opts.fetchHtml ? await opts.fetchHtml(url) : await fetchLessonHtml(url, opts.signal);
  if (!html) return [];
  const chunks = extractLessonChunks(html);
  if (chunks.length > 0) cacheChunks(url, chunks);
  return chunks;
}

/** تکه‌ها به یک متنِ خوانا برای پرامپت (با عنوانِ بخش‌ها و سقفِ حرف) */
export function chunksToText(chunks: LessonChunk[], budget: number): string {
  const parts: string[] = [];
  let used = 0;
  for (const chunk of chunks) {
    const block = `${chunk.heading ? `## ${chunk.heading}\n` : ""}${chunk.text}`;
    if (used + block.length > budget) {
      const room = budget - used;
      if (room > 300) parts.push(`${block.slice(0, room - 2).trim()} …`);
      break;
    }
    parts.push(block);
    used += block.length + 2;
  }
  return parts.join("\n\n");
}

function cacheChunks(url: string, chunks: LessonChunk[]): void {
  if (chunkCache.size >= MEMORY_CACHE_LIMIT) {
    const oldest = chunkCache.keys().next().value;
    if (oldest) chunkCache.delete(oldest);
  }
  chunkCache.set(url, chunks);
}

/** گزینه‌های گرفتنِ یک صفحهٔ درسنامه (تست‌ها fetchHtml را جایگزین می‌کنند) */
export interface LessonPageOptions {
  signal?: AbortSignal;
  fetchHtml?: (url: string) => Promise<string | null>;
}

export interface GatherOptions {
  signal?: AbortSignal;
  /** مانیفستِ آماده (تست) — اگر نیامده باشد از مخزن خوانده می‌شود */
  manifest?: LibraryManifest | null;
  lessonLimit?: number;
  budgetChars?: number;
  /** جایگزینِ شبکه در تست‌ها */
  fetchHtml?: (url: string) => Promise<string | null>;
}

function subjectTitle(manifest: LibraryManifest, lesson: LessonMeta): string {
  return manifest.subjects.find((subject) => subject.key === lesson.subject)?.name ?? lesson.subject;
}

/**
 * قلبِ قابلیت: از سؤال، چند تکهٔ مرتبطِ درسنامه را پیدا می‌کند.
 * هرگز throw نمی‌کند — در بدترین حالت نتیجهٔ خالی با `note` برمی‌گردد.
 */
export async function gatherLibraryGrounding(question: string, opts: GatherOptions = {}): Promise<LibraryGrounding> {
  const empty = (note: string): LibraryGrounding => ({ sources: [], text: "", chars: 0, lessons: 0, note });
  const query = question.trim();
  if (!query) return empty("سؤالی برای جست‌وجو نبود.");

  let manifest: LibraryManifest | null;
  if (opts.manifest !== undefined) {
    manifest = opts.manifest;
  } else if (manifestFailedAt && Date.now() - manifestFailedAt < MANIFEST_RETRY_MS) {
    return empty("کتابخانهٔ درسنامه‌ها همین حالا در دسترس نبود؛ پاسخ بدونِ منبعِ کتابخانه است.");
  } else {
    try {
      // مهلتِ کوتاه‌تر از خواندنِ عادیِ کتابخانه: این‌جا کاربر منتظرِ پاسخ است.
      manifest = (await loadLibraryManifest({ timeoutMs: 6_000 })).manifest;
      manifestFailedAt = manifest ? 0 : Date.now();
    } catch {
      manifest = null;
      manifestFailedAt = Date.now();
    }
  }
  if (!manifest) return empty("کتابخانهٔ درسنامه‌ها در دسترس نبود؛ پاسخ بدونِ منبعِ کتابخانه است.");
  if (opts.signal?.aborted) return empty("درخواست لغو شد.");

  const limit = Math.max(1, opts.lessonLimit ?? AI_LIBRARY_LESSON_LIMIT);
  // کاندیدهای بیشتری از سقفِ منابع باز می‌کنیم: عنوان همیشه همهٔ سؤال را پوشش نمی‌دهد،
  // پس تصمیمِ نهایی را امتیازِ خودِ متنِ درسنامه می‌گیرد و تا رسیدن به سقف می‌ایستیم.
  const candidates = rankLessonsForQuestion(manifest, query, Math.max(limit, AI_LIBRARY_CANDIDATE_LIMIT));
  if (candidates.length === 0) return empty("در کتابخانه درسنامهٔ مرتبطی با این سؤال پیدا نشد.");

  // پذیرشِ نهایی با امتیازِ خودِ متن است، نه با عنوان: عنوانِ مرتبط با متنِ بی‌ربط
  // (مثلاً «قفسهٔ سینه»ی ارتوپدی برای سؤالِ سندرمِ کرونری) باید کنار گذاشته شود.
  const accepted: { lesson: LessonMeta; url: string; chunks: { chunk: LessonChunk; score: number }[]; score: number }[] = [];
  const seen = new Set<string>();

  for (const lesson of candidates) {
    if (opts.signal?.aborted) break;
    if (accepted.length >= limit) break;
    const url = libraryUrl(lesson.path);
    if (seen.has(url)) continue;
    seen.add(url);

    const chunks = await getLessonChunks(lesson, { signal: opts.signal, fetchHtml: opts.fetchHtml });
    if (chunks.length === 0) continue;

    const best = rankChunks(query, chunks, AI_LIBRARY_CHUNKS_PER_LESSON);
    if (best.length === 0) continue;
    accepted.push({ lesson, url, chunks: best, score: best[0].score });
  }

  if (accepted.length === 0) {
    return empty("درسنامهٔ مرتبطی در دسترس نبود (شاید آفلاین بودی)؛ پاسخ بدونِ منبعِ کتابخانه است.");
  }

  // منابع به ترتیبِ تناسبِ متن (نه ترتیبِ باز شدن) شماره می‌خورند و منابعِ خیلی
  // ضعیف‌تر از بهترین، حذف می‌شوند تا پاسخِ مدل با نقل‌قولِ بی‌ربط آلوده نشود.
  const bestScore = Math.max(...accepted.map((row) => row.score));
  const picked = accepted
    .filter((row) => row.score >= bestScore * AI_LIBRARY_MIN_RELATIVE)
    .sort((a, b) => b.score - a.score);

  const sources: LibrarySource[] = picked.map((row, index) => ({
    index: index + 1,
    id: row.lesson.id,
    title: row.lesson.title,
    subject: subjectTitle(manifest, row.lesson),
    url: row.url,
  }));
  const entries: GroundingEntry[] = [];
  picked.forEach((row, index) => {
    for (const { chunk } of row.chunks) entries.push({ source: sources[index], heading: chunk.heading, text: chunk.text });
  });

  const text = buildGroundingText(entries, opts.budgetChars ?? AI_LIBRARY_CONTEXT_CHARS);
  return { sources, text, chars: text.length, lessons: sources.length, note: "" };
}
