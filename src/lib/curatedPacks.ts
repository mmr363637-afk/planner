// ===== پک‌های «فلش‌کارت منتخب» =====
// داده‌ی کارت‌ها generated است: scripts/generateCuratedPacks.mjs + src/lib/curatedPacksData.ts
// منبع اصلی داده پوشه‌ی Flashcards/ ریپو است (فایل‌های جدیدی که مستقیم آنجا گذاشته
// شوند با npm run gen:curated وارد اپ می‌شوند) و این مجموعه جایگزین کارت‌های قدیمی است.
// هر پک متناظر با یک فصل از منبع درسی است؛ اگر به مبحث کاتالوگ وصل شده باشد
// topicSampleId دارد و کارت‌های اضافه‌شده به همان مبحثِ درون اپ attach می‌شوند.
// کنار هر کارت ممکن است قالب پیشنهادی نمایش (k) و تصاویر مایندمپ/فلوچارتِ دقیقِ همان
// کارت (m) باشد که اسکریپت مولد از روی شماره فصل + بخش‌های مانیفست مایندمپ وصل کرده است.
//
// ⚡ داده‌ی generated خیلی حجیم است (ده‌ها هزار خط) و فقط وقتی لود می‌شود که کاربر
// واقعاً وارد بخش فلش‌کارت‌ها شود: UI اول `ensureCuratedPacks()` را صدا می‌زند و بعد
// از getterهای همگام استفاده می‌کند. روی سرعت باز شدن اولیه‌ی اپ اثری ندارد.

import type { MindmapRef } from "../types";
import { normalizeText } from "./cardQuiz";
import { revealCloze } from "./cloze";

export type CuratedCardKind = "mcq" | "cloze";

export interface CuratedCard {
  /** روی کارت (سوال) */
  f: string;
  /** پشت کارت (پاسخ) */
  b: string;
  /** قالب پیشنهادی بر اساس محتوا: سوال مستقیم ← mcq، جمله خبری ← cloze */
  k?: CuratedCardKind;
  /** مایندمپ/فلوچارت‌های مرتبطِ دقیقِ همین کارت (حداکثر ۲ تصویر؛ فقط با درخواست کاربر لود می‌شوند) */
  m?: MindmapRef[];
  /** عبارت‌های کلیدی مشخص‌شده در منبع (هایلایت) */
  h?: string[];
  /** گزینه‌های چهارگزینه‌ایِ ازپیش‌ساخته در زمان تولید داده (o = هر ۴ گزینه، c = شاخص پاسخ درست) */
  q?: { o: string[]; c: number };
}

export interface CuratedPack {
  /** کلید دائمی و یکتا (معمولاً همان sampleId مبحث؛ چند فصلِ هم‌مبحث پسوند #N می‌گیرند) */
  id: string;
  /** اگر ست باشد، کارت‌ها بعد از افزودن به مبحثِ کاربر با این sampleId وصل می‌شوند */
  topicSampleId?: string;
  /** کلید درس در کاتالوگ — برای گروه‌بندی و رنگ */
  subjectKey: string;
  /** نام درس برای وقتی مبحث در فهرست کاربر نیست */
  subjectName: string;
  /** نام مبحث/فصل برای وقتی مبحث در فهرست کاربر نیست */
  topicName: string;
  cards: CuratedCard[];
}

let cache: CuratedPack[] | null = null;
let inflight: Promise<CuratedPack[]> | null = null;

/**
 * لود تنبلِ داده‌ی پک‌ها — یک‌بار برای کل عمر اپ. صدا کردنش از چند جا امن است
 * (همه همان promise را می‌گیرند) و بعد از لود، getterهای همگام جواب می‌دهند.
 */
export function ensureCuratedPacks(): Promise<CuratedPack[]> {
  if (cache) return Promise.resolve(cache);
  if (!inflight) {
    inflight = import("./curatedPacksData").then((m) => {
      cache = m.GENERATED_PACKS.map((p) => ({
        id: p.id,
        topicSampleId: p.topicSampleId,
        subjectKey: p.subjectKey,
        subjectName: p.subjectName,
        topicName: p.topicName,
        cards: p.cards.map((c) => ({
          f: c.f,
          b: c.b,
          ...(c.k ? { k: c.k } : {}),
          ...(c.m?.length ? { m: c.m.map(([src, title]) => ({ src, title })) } : {}),
          ...(c.h?.length ? { h: c.h } : {}),
          ...(c.q && c.q.o?.length === 4 ? { q: c.q } : {}),
        })),
      }));
      return cache;
    }).catch((err) => {
      // شکست (مثلاً حافظه‌ی کم) نباید برای همیشه گیر کند؛ دفعه‌ی بعد دوباره تلاش می‌شود
      inflight = null;
      throw err;
    });
  }
  return inflight;
}

/** خواندن همگامِ کش — اگر هنوز لود نشده، آرایه‌ی خالی (UI باید اول ensure کند) */
export function getCuratedPacks(): CuratedPack[] {
  return cache ?? [];
}

/** آیا داده قبلاً لود شده؟ (برای تصمیمِ «نشان بده یا اسکلت») */
export function curatedPacksReady(): boolean {
  return cache != null;
}

/** کل پک‌های متعلق به یک مبحث کاتالوگ (بر اساس sampleId) */
export function curatedPacksOfTopic(sampleId: string | undefined): CuratedPack[] {
  if (!sampleId) return [];
  return getCuratedPacks().filter((p) => p.topicSampleId === sampleId);
}

/** پیدا کردن پک بر اساس شناسه */
export function curatedPackById(id: string): CuratedPack | undefined {
  return getCuratedPacks().find((p) => p.id === id);
}

/** کلید یکتا برای تشخیص «این کارت منتخب قبلاً اضافه شده» — مستقل از id کارت */
export function curatedCardKey(packId: string, front: string): string {
  return `${packId}::${front.trim()}`;
}

/** کلید نرمالِ متنِ روی کارت برای تطبیق با پک (مارکر جاخالی، فاصله و نشانه‌ها حذف می‌شوند) */
export function curatedFrontKey(front: string): string {
  return normalizeText(revealCloze(front));
}

function frontTokenSet(front: string): Set<string> {
  return new Set(curatedFrontKey(front).split(" ").filter((t) => t.length >= 3));
}

export interface CuratedIndex {
  byPackFront: Map<string, CuratedCard>;
  byPackFrontKey: Map<string, CuratedCard>;
  byFrontKey: Map<string, CuratedCard>;
  byBackKey: Map<string, CuratedCard[]>;
}

/** ایندکسِ جست‌وجوی کارتِ متناظر در پک‌ها — یک‌بار ساخته می‌شود و برای همهٔ کارت‌های کاربر استفاده می‌شود */
export function buildCuratedIndex(packs: CuratedPack[]): CuratedIndex {
  const byPackFront = new Map<string, CuratedCard>();
  const byPackFrontKey = new Map<string, CuratedCard>();
  const byFrontKey = new Map<string, CuratedCard>();
  const byBackKey = new Map<string, CuratedCard[]>();
  for (const p of packs) {
    for (const c of p.cards) {
      byPackFront.set(curatedCardKey(p.id, c.f), c);
      const pk = `${p.id}::${curatedFrontKey(c.f)}`;
      if (!byPackFrontKey.has(pk)) byPackFrontKey.set(pk, c);
      const fk = curatedFrontKey(c.f);
      if (fk && !byFrontKey.has(fk)) byFrontKey.set(fk, c);
      const bk = normalizeText(revealCloze(c.b));
      if (bk) {
        const arr = byBackKey.get(bk);
        if (arr) arr.push(c);
        else byBackKey.set(bk, [c]);
      }
    }
  }
  return { byPackFront, byPackFrontKey, byFrontKey, byBackKey };
}

/**
 * یافتن کارتِ متناظر در پک‌های منتخب برای یک کارتِ کاربر (برای مایندمپ/قالب/گزینه‌ها).
 * ترتیبِ دقت: کلید دقیق (packId+front) ← متنِ نرمالِ روی کارت ← پاسخِ نرمالِ دقیقاً برابر
 * همراه با هم‌پوشانیِ دست‌کم نصفِ واژه‌های متنِ روی کارت. تطبیقِ حدسیِ ضعیف انجام نمی‌شود
 * تا تصویرِ نامربوط به کارت نچسبد (کارت‌های پک‌های قدیمی که متن‌شان بازنویسی شده، resolve نمی‌شوند).
 */
export function findCuratedCardForIndex(idx: CuratedIndex, front: string, back: string, packId?: string): CuratedCard | undefined {
  if (packId) {
    const exact = idx.byPackFront.get(curatedCardKey(packId, front));
    if (exact) return exact;
  }
  const key = curatedFrontKey(front);
  if (key) {
    if (packId) {
      const samePack = idx.byPackFrontKey.get(`${packId}::${key}`);
      if (samePack) return samePack;
    }
    const hit = idx.byFrontKey.get(key);
    if (hit) return hit;
  }
  const backKey = normalizeText(revealCloze(back));
  const toks = frontTokenSet(front);
  if (backKey && toks.size >= 3) {
    const candidates = idx.byBackKey.get(backKey) ?? [];
    let best: { card: CuratedCard; score: number } | undefined;
    for (const c of candidates) {
      const ct = frontTokenSet(c.f);
      let inter = 0;
      for (const t of toks) if (ct.has(t)) inter++;
      const score = inter / Math.max(toks.size, ct.size, 1);
      if (score >= 0.5 && (!best || score > best.score)) best = { card: c, score };
    }
    if (best) return best.card;
  }
  return undefined;
}

/** نسخهٔ تک‌کارتیِ findCuratedCardForIndex (ایندکس را همان لحظه می‌سازد) */
export function findCuratedCardFor(packs: CuratedPack[], front: string, back: string, packId?: string): CuratedCard | undefined {
  return findCuratedCardForIndex(buildCuratedIndex(packs), front, back, packId);
}
