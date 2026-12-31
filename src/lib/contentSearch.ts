// ===== 🔎 جست‌وجوی سراسری در محتوای کتابخانه =====
//
// دو لایه، هر دو روی همان مخزنِ DATA و هر دو **بدونِ هیچ سرویسِ هوش مصنوعی**:
//
//  ۱) لایهٔ سریع (همیشه، آفلاین هم): جست‌وجوی عنوان/درس/فصل روی مانیفستِ کش‌شده.
//     همان `searchLessonsRanked` که کتابخانه استفاده می‌کند — پس نتیجه‌اش با
//     جست‌وجوی خودِ کتابخانه یکی است.
//
//  ۲) لایهٔ عمیق (فقط با زدنِ دکمه): متنِ چند درسنامهٔ نزدیک گرفته و در تکه‌های
//     واقعیِ همان صفحه جست‌وجو می‌شود. برای اینکه «جست‌وجوی سراسری» به دانلودِ
//     ۳۸۰ صفحه (چند صد مگابایت) تبدیل نشود:
//       • فقط `DEEP_SEARCH_LESSON_LIMIT` درسنامهٔ اولِ لایهٔ سریع خوانده می‌شود،
//       • هر صفحه یک‌بار در همان نشست (کشِ `getLessonChunks`) و هیچ‌جا روی دیسک،
//       • تکه‌های هر صفحه با همان امتیازدهیِ فارسیِ `aiLibrary` رتبه می‌گیرند،
//       • با لغوِ کاربر همین وسط کار می‌ایستد.
//
// خروجی برای UI: درسنامه + عنوانِ بخش + بریده‌ای از متن که عبارت در آن پیداست.

import { getLessonChunks, rankChunks } from "./aiLibrary";
import { searchLessonsRanked } from "./lessonLibrary";
import type { LessonMeta, LibraryManifest } from "../types";

/** چند درسنامهٔ نزدیک در جست‌وجوی عمیق خوانده می‌شود */
export const DEEP_SEARCH_LESSON_LIMIT = 6;
/** سقفِ نتیجهٔ جست‌وجوی عمیق */
export const DEEP_SEARCH_HIT_LIMIT = 8;
/** تعدادِ نتیجهٔ لایهٔ سریع (عنوان) */
export const TITLE_SEARCH_LIMIT = 8;
/** شعاعِ بریدهٔ متن حول عبارت (حرف) */
const SNIPPET_RADIUS = 110;

export interface ContentHit {
  lesson: LessonMeta;
  /** عنوانِ بخشِ متن (برای لایهٔ سریع: نامِ درس/فصل) */
  section: string;
  /** بریده‌ای از متن یا توضیحِ کوتاهِ درسنامه */
  snippet: string;
  score: number;
  /** true = از متنِ خودِ درسنامه آمده (لایهٔ عمیق) */
  deep: boolean;
}

/**
 * یکسان‌سازیِ «هم‌طول» برای پیدا کردنِ جای عبارت.
 * فقط حرف‌هایی که دو شکل دارند عوض می‌شوند (ي→ی، ك→ک، ۀ→ه) تا اندیس‌ها جابه‌جا نشوند.
 */
function fold(text: string): string {
  return text
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ۀ/g, "ه")
    .replace(/أ|إ/g, "ا")
    .replace(/ؤ/g, "و")
    .toLowerCase();
}

/** واژه‌های پرسش (بدونِ واژه‌های پوچ و تک‌حرفی)، بلندترها اول */
export function queryTerms(query: string): string[] {
  const stop = new Set(["از", "به", "در", "که", "را", "با", "و", "یا", "چه", "چی", "این", "آن", "برای", "است", "هست", "چیست", "کدام"]);
  return Array.from(
    new Set(
      fold(query)
        .split(/[^\p{L}\p{N}]+/u)
        .map((term) => term.trim())
        .filter((term) => term.length >= 2 && !stop.has(term)),
    ),
  ).sort((a, b) => b.length - a.length);
}

/** بریده‌ای از متن که عبارت در آن پیداست (با … در دو سر) */
export function snippetAround(text: string, query: string, radius = SNIPPET_RADIUS): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= radius * 2) return flat;
  const folded = fold(flat);
  let index = -1;
  for (const term of queryTerms(query)) {
    const at = folded.indexOf(term);
    if (at >= 0) {
      index = at;
      break;
    }
  }
  if (index < 0) return `${flat.slice(0, radius * 2).trim()}…`;
  const start = Math.max(0, index - radius);
  const end = Math.min(flat.length, index + radius);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`;
}

/** لایهٔ سریع: عنوان/درس/فصل روی مانیفست (آفلاین و بی‌درنگ) */
export function titleSearch(manifest: LibraryManifest | null, query: string, limit = TITLE_SEARCH_LIMIT): ContentHit[] {
  const q = query.trim();
  if (!q) return [];
  const subjectName = new Map((manifest?.subjects ?? []).map((subject) => [subject.key, subject.name]));
  return searchLessonsRanked(manifest, q)
    .slice(0, limit)
    .map((lesson, index) => ({
      lesson,
      section: subjectName.get(lesson.subject) ?? lesson.subject,
      snippet: `${lesson.sections ? `${lesson.sections} بخش` : "درسنامه"} · ${lesson.minutes} دقیقه محتوا${lesson.mcq ? ` · ${lesson.mcq} سؤال` : ""}`,
      score: limit - index,
      deep: false,
    }));
}

// ---------- 🗂 جست‌وجو در دادهٔ خودِ کاربر (کاملاً محلی) ----------

export interface LocalItem {
  kind: "card" | "note";
  id: string;
  /** متنِ اصلی (جلوی کارت یا نامِ یادداشت) */
  title: string;
  /** متنِ دوم (پشتِ کارت یا متنِ یادداشت) */
  body: string;
}

export interface LocalHit extends LocalItem {
  snippet: string;
  score: number;
}

/**
 * جست‌وجو در فلش‌کارت‌ها و یادداشت‌های خودِ کاربر — **بدونِ هیچ درخواستِ شبکه**.
 * این لایه در همان پنجرهٔ جست‌وجوی سراسری نشان داده می‌شود تا «همه‌جا» یک‌جا
 * گشته شود: کتابخانه + دادهٔ خودت.
 */
export function localSearch(query: string, items: LocalItem[], limit = 6): LocalHit[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return [];
  const hits: LocalHit[] = [];
  for (const item of items) {
    const haystack = fold(`${item.title} ${item.body}`);
    let score = 0;
    for (const term of terms) {
      if (haystack.includes(term)) score += term.length >= 4 ? 2 : 1;
    }
    if (score === 0) continue;
    const source = haystack.indexOf(terms[0]) >= 0 && fold(item.body).includes(terms[0]) ? item.body : item.title;
    hits.push({ ...item, score, snippet: snippetAround(source || item.title, query) });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

export interface DeepSearchOptions {
  signal?: AbortSignal;
  lessonLimit?: number;
  hitLimit?: number;
  fetchHtml?: (url: string) => Promise<string | null>;
  /** بعد از هر درسنامه صدا زده می‌شود (برای نمایشِ «۳ از ۶») */
  onProgress?: (done: number, total: number, lesson: LessonMeta) => void;
}

/**
 * لایهٔ عمیق: در متنِ چند درسنامهٔ نزدیک می‌گردد.
 * ترتیب: درسنامه‌های لایهٔ سریع؛ از هر درسنامه بهترین تکه (و اگر جای دیگری هم
 * عبارت بود، دومی) — تا نتیجه از چند درسنامه بیاید نه همه از یکی.
 */
export async function deepSearch(query: string, lessons: LessonMeta[], opts: DeepSearchOptions = {}): Promise<ContentHit[]> {
  const q = query.trim();
  if (!q) return [];
  const lessonLimit = Math.max(1, opts.lessonLimit ?? DEEP_SEARCH_LESSON_LIMIT);
  const hitLimit = Math.max(1, opts.hitLimit ?? DEEP_SEARCH_HIT_LIMIT);
  const targets = lessons.slice(0, lessonLimit);
  const hits: ContentHit[] = [];
  for (let index = 0; index < targets.length; index += 1) {
    if (opts.signal?.aborted) break;
    const lesson = targets[index];
    opts.onProgress?.(index, targets.length, lesson);
    let chunks;
    try {
      chunks = await getLessonChunks(lesson, { signal: opts.signal, fetchHtml: opts.fetchHtml });
    } catch {
      continue;
    }
    if (opts.signal?.aborted) break;
    if (chunks.length === 0) continue;
    const ranked = rankChunks(q, chunks, 2);
    for (const row of ranked) {
      hits.push({
        lesson,
        section: row.chunk.heading || "متنِ درسنامه",
        snippet: snippetAround(row.chunk.text, q),
        score: row.score,
        deep: true,
      });
      if (hits.length >= hitLimit) break;
    }
    opts.onProgress?.(index + 1, targets.length, lesson);
    if (hits.length >= hitLimit) break;
  }
  return hits.sort((a, b) => b.score - a.score);
}
