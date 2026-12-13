// مولدِ «پک‌های منتخب فلش‌کارت» + اتصال مایندمپ/فلوچارت — از پوشه‌ی Flashcards/
// اجرا:  npm run gen:curated            (فلش‌کارت‌ها + استخراج تصاویر مایندمپ)
//         npm run gen:curated -- --no-images   (فقط داده‌ها؛ تصاویر دست‌نخورده)
//
// 📥 ورودی‌ها (هر فایلی که مستقیم در ریپو گذاشته شود، در ساخت بعدی وارد اپ می‌شود):
//   Flashcards/                      ← مجموعه‌ی اصلی جدید (اولویت دارد و جایگزین
//                                      فلش‌کارت‌های قدیمی می‌شود؛ اگر پر باشد،
//                                      منابع قدیمیِ txt اصلاً خوانده نمی‌شوند)
//     *.json  — قالب‌های شناخته‌شده:
//         • study-planner.cards ‏{topics[], cards[{front,back,topicKey,note?,highlights?}]} (ENT/عفونی/ارتوپدی)
//         • پک‌های مستقل ‏{packs[{id,topicSampleId?,topicName,cards[[رو,پشت]]}]} (اورولوژی)
//         • ‏{cards[{front,back,chapter,section,topic,points?,pearl?}]} (نورولوژی)
//         • ‏{cards[{front,back,chapterTitle,topic,tags?}]} (گوارش)
//         • عمومی ‏{cards[{front,back}]} یا آرایه‌ای از همین‌ها
//     *.zip   — حاوی فایل‌های بالا (تودرتو هم پشتیبانی می‌شود)
//     *.txt   — هر سطر «سوال؟ جواب» (قالب قدیمیِ سوال؟جواب)
//   mindmaps/ و planner/mindmaps/   ← زیپ‌ها/تصاویر مایندمپ و فلوچارت (+ مانیفست PNG)
//   flashcard/                       ← فقط اگر Flashcards/ خالی باشد (سازگاری قدیمی:
//                                      فایل‌های ‎*_flashcards.txt + flashcards_index.md)
//
// خروجی‌ها:
//   src/lib/curatedPacksData.ts    — پک‌ها [{f,b,k?,m?,h?}] ‏(k=قالب پیشنهادی، m=تصاویر مرتبط)
//   public/mindmaps/<درس>/*.webp  — تصاویر مایندمپ (فقط با درخواست کاربر لود می‌شوند؛
//                                      تبدیل PNG→WebP با ImageMagick اگر موجود باشد،
//                                      وگرنه PNG عیناً کپی می‌شود)
//
// 🔗 اتصال مایندمپ ← فلش‌کارت «دقیق و موضوعی» است، نه اینکه هر تصویر به هر کارت بچسبد:
//   ۱) کارت فقط به مایندمپ‌های «همان فصل» کاندید می‌شود (شماره فصل از topicKey کارت
//      و مانیفست مایندمپ باید یکی باشد: ENT bundle-NN = درس NN، عفونی inf-chNNN،
//      ارتوپدی فصل N).
//   ۲) درون فصل (۶ نما)، امتیاز هم‌پوشانی واژگانیِ متن کارت (رو+پشت+یادداشت بخش+
//      هایلایت) با عنوان نما و بخش‌های منبع آن سنجیده می‌شود؛ تطابق دقیقِ عنوانِ
//      بخش در یادداشت کارت (عفونی) امتیاز ویژه می‌گیرد.
//   ۳) فقط بهترین نما (و دومی اگر هم‌امتیازِ نزدیک بود) با عبور از آستانه وصل می‌شود؛
//      حداکثر ۲ تصویر برای هر کارت و برای کارتِ بی‌ربط هیچ تصویری.
//
// 🎯 قالب نمایشی هر کارت (k) از روی محتوایش تعیین می‌شود:
//   سؤالِ مستقیم/فرمان (…؟، کدام/چه/چگونه…) ← «mcq» (چهارگزینه‌ای)
//   جملهٔ خبری/عنوان (بی‌سؤال)              ← «cloze» (جای خالی)
//   نشانهٔ {{جاخالی}} در متن                 ← «cloze»
// (همین قاعده در lib/cardQuiz.ts ‏preferredKind برای کارت‌های کاربر هم اجرا می‌شود.)

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "src", "lib", "curatedPacksData.ts");
const NO_IMAGES = process.argv.includes("--no-images") || process.env.GEN_NO_IMAGES === "1";
const FORCE_IMAGES = process.argv.includes("--force-images") || process.env.GEN_FORCE_IMAGES === "1";
const SAMPLES = process.argv.includes("--samples");

// ---------- زیپ‌خوانِ خالص (بدون وابستگی) ----------
export function readZipEntries(buf) {
  let eocd = -1;
  const min = Math.max(0, buf.length - 22 - 66000);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("zip: رکورد پایانی پیدا نشد");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const comp = buf.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? Buffer.from(comp) : method === 8 ? inflateRawSync(comp) : (() => { throw new Error(`zip: روش فشرده‌سازی ${method}`); })();
    entries.push({ name, data });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** ورودی‌های یک بافر zip با بازکردن بازگشتیِ زیپ‌های تودرتو (مسیر کامل برای یکتایی) */
function flattenZip(buf, prefix = "") {
  const out = [];
  for (const e of readZipEntries(buf)) {
    const path = prefix ? `${prefix}/${e.name}` : e.name;
    if (/\.zip$/i.test(e.name)) out.push(...flattenZip(e.data, path.replace(/\.zip$/i, "")));
    else out.push({ path, name: e.name, data: e.data });
  }
  return out;
}

// ---------- پیمایش پوشه ----------
function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

// ---------- نرمال‌سازی فارسی/لاتین برای تطبیق ----------
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const toEnDigits = (s) => String(s).replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)));
const STOP = new Set([
  "و", "در", "از", "به", "با", "های", "هر", "برای", "تا", "هم", "است", "هست", "هستند", "می", "شود",
  "این", "آن", "یک", "را", "که", "يا", "ی", "فصل", "بخش", "پرسش", "پاسخ", "سوال", "سؤال", "متن", "نکته", "امتحانی", "کتاب", "مورد", "The", "a", "an", "of", "to", "in", "and", "or",
]);
export function normTitleKey(s) {
  return String(s)
    .replace(/[يى]/g, "ی").replace(/ك/g, "ک")
    .replace(/[\u064b-\u065f\u0670\u0640\u200c]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
function tokenSet(s) {
  const clean = normTitleKey(s).replace(/[^\p{L}\p{N}]+/gu, " ");
  const set = new Set();
  for (const t of clean.split(" ").filter(Boolean)) {
    if (t.length < 3 || STOP.has(t)) continue;
    set.add(t);
  }
  return set;
}
const normSet = (s) => tokenSet(String(s).replace(/^(فصل|بخش|موضوع)\s*[0-9۰-۹]+(\s*و\s*[0-9۰-۹]+)?:?\s*/, ""));
const overlap = (a, b) => {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / Math.min(a.size, b.size);
};
const stripChapterPrefix = (t) =>
  String(t).replace(/^(فصل|بخش|موضوع)\s*[0-9۰-۹]+(\s*و\s*[0-9۰-۹]+)?\s*[—:\-–]\s*/, "").trim();

// ---------- قالب پیشنهادی نمایش کارت ----------
const INTERROGATIVE = /^(کدامین|کدام|چگونه|چرا|کجا|چقدر|چطور|چه(?=\s|$)|کی(?=\s|$)|چند(?=\s|$)|آیا|به چه|در چه|از چه|با چه)/;
const IMPERATIVE = /(نام ببرید|نام ببر(?=\s|[.…؟?]|$)|توضیح دهید|توضیح بده|مقایسه کنید|مقایسه کن(?=\s|[.…؟?]|$)|شرح دهید|شرح بده|خلاصه کنید|خلاصه کن(?=\s|[.…؟?]|$)|توصیف کنید|توصیف کن(?=\s|[.…؟?]|$)|بنویسید|ذکر کنید|بیان کنید|مشخص کنید|را شرح|را توضیح)/;
export function classifyKind(front, back = "") {
  const f = String(front ?? "").trim();
  if (/\{\{[^}]+\}\}/.test(f)) return "cloze";
  const isQuestion = /[؟?]\s*$/.test(f) || INTERROGATIVE.test(f) || IMPERATIVE.test(f);
  if (!isQuestion) return "cloze"; // جملهٔ خبری ← جای خالی
  // سؤالِ مستقیم با پاسخِ بلند/فهرستی برای چهارگزینه‌ای مناسب نیست؛ کلاسیک (سؤال‌محور) بماند
  const firstSegment = String(back).split(/[؛;\n]/)[0].trim();
  if (String(back).length > 320 || firstSegment.length > 160) return "classic";
  return "mcq";
}


// ---------- گزینه‌های چهارگزینه‌ایِ از پیش ساخته (همان قواعد lib/cardQuiz) ----------
// برای هر کارتِ «mcq» سه گزینهٔ انحرافیِ هم‌موضوع از پاسخِ کارت‌های دیگر پیدا می‌شود:
// اول همان پک/فصل، بعد همان درس، بعد بقیه — با همان فیلترهای ضدِ چندپاسخیِ اپ
// (تشابه واژگانی، زیرمجموعه‌بودن نسبت به پاسخ درست، آمدن در صورت سؤال، اختلاف طول
// فاحش و عددِ متفاوت). اگر سه گزینهٔ سالم پیدا نشود، کارت بدون q می‌ماند تا اپ
// در جلسه به‌صورت کلاسیک برگردد — گزینهٔ نامعتبر هرگز ساخته نمی‌شود.
const Q_MIN = 3, Q_MAX = 160;
const Q_STOPWORDS = new Set([
  "است", "هست", "هستند", "می", "شود", "شوند", "کرد", "کند", "دارد", "دارند", "باشد", "بود",
  "برای", "در", "از", "با", "که", "این", "آن", "یک", "را", "به", "یا", "و", "هم", "ترین",
  "بیشتر", "کمتر", "حدود", "شامل", "باعث", "میان", "روی", "زیر", "بین", "پس", "قبل", "بعد",
  "چند", "چه", "کدام", "کجا", "چگونه", "چرا", "داروی", "بیماری", "درمان", "علامت", "نشانه",
]);
function normalizeQ(input) {
  return String(input)
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/[\u200C\u200F\u200E]/g, " ")
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[«»"'`“”‘’()[\]{}،,.:;؛|/\\\-–—_]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
function keyAnswerQ(back) {
  const text = String(back).replace(/\{\{([^{}]+)\}\}/g, "$1").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const parts = text.split(/[؛;|\n]|\s—\s|\.\s/);
  let key = (parts.find((x) => x.trim().length >= Q_MIN) ?? text).trim();
  key = key
    .replace(/^(?:پاسخ|جواب)(?:\s+(?:[۰-۹0-9]+|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده)(?![آ-ی]))?/i, "")
    .replace(/^\s*[:：\-–]\s*/, "")
    .trim();
  return key.length <= Q_MAX ? key : `${key.slice(0, Q_MAX - 1).trim()}…`;
}
function tokensQ(text) {
  return normalizeQ(text).split(" ").filter((w) => w.length >= 2 && !Q_STOPWORDS.has(w));
}
function similaritySets(a, b) {
  const min = Math.min(a.size, b.size);
  if (min === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / min;
}
function mulberry32Q(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffleQ(items, seed) {
  const rnd = mulberry32Q(seed >>> 0);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function fnvSeedQ(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
function pregenerateMcqOptions(packs, stats) {
  const entries = [];
  const packOffsets = [];
  packs.forEach((p) => {
    packOffsets.push(entries.length);
    for (const c of p.cards) {
      const text = keyAnswerQ(c.b);
      entries.push({
        text,
        norm: normalizeQ(text),
        len: text.length,
        tokens: new Set(tokensQ(text)),
      });
    }
  });
  const byPack = new Map();
  const bySubject = new Map();
  entries.forEach((e, i) => {
    const packIdx = packOffsets.findIndex((off, pi) => i >= off && (pi === packOffsets.length - 1 || i < packOffsets[pi + 1]));
    e.packIdx = packIdx;
    e.subjectKey = packs[packIdx].subjectKey;
    if (!byPack.has(packIdx)) byPack.set(packIdx, []);
    byPack.get(packIdx).push(i);
    if (!bySubject.has(e.subjectKey)) bySubject.set(e.subjectKey, []);
    bySubject.get(e.subjectKey).push(i);
  });
  const complementCache = new Map();
  const complementOf = (subjectKey) => {
    if (!complementCache.has(subjectKey)) {
      complementCache.set(subjectKey, entries.map((e, i) => i).filter((i) => entries[i].subjectKey !== subjectKey));
    }
    return complementCache.get(subjectKey);
  };

  let attempted = 0, ready = 0;
  packs.forEach((p, packIdx) => {
    p.cards.forEach((c, cardIdx) => {
      if (c.k !== "mcq") return;
      attempted++;
      const selfIdx = packOffsets[packIdx] + cardIdx;
      const self = entries[selfIdx];
      if (!self.text || self.len < Q_MIN) return;
      const promptNorm = normalizeQ(c.f);
      const seed = fnvSeedQ(`${p.id}:${normalizeQ(c.f)}:${normalizeQ(c.b)}:mcq`);
      const tiers = [
        (byPack.get(packIdx) ?? []).filter((i) => i !== selfIdx),
        (bySubject.get(p.subjectKey) ?? []).filter((i) => entries[i].packIdx !== packIdx),
        complementOf(p.subjectKey),
      ];
      const picked = [];
      const pickedEntries = [];
      const seenNorms = new Set([self.norm]);
      outer: for (let t = 0; t < 3; t++) {
        for (const ei of shuffleQ(tiers[t], (seed + t * 7919) >>> 0)) {
          if (picked.length >= 3) break outer;
          const cand = entries[ei];
          if (!cand.text || cand.len < Q_MIN || cand.len > Q_MAX) continue;
          if (!cand.norm || seenNorms.has(cand.norm)) continue;
          if (cand.norm.includes(self.norm) || self.norm.includes(cand.norm)) continue;
          if (promptNorm.includes(cand.norm)) continue;
          const ratio = cand.len / Math.max(1, self.len);
          if (ratio < 0.35 || ratio > 2.6) continue;
          const sim = similaritySets(cand.tokens, self.tokens);
          if (sim >= 0.75) continue;
          if (pickedEntries.some((pe) => similaritySets(cand.tokens, pe.tokens) >= 0.8)) continue;
          const cn = self.text.match(/\d+(?:[.,]\d+)?/);
          const dn = cand.text.match(/\d+(?:[.,]\d+)?/);
          if (cn && dn && cn[0] !== dn[0] && sim >= 0.4) continue;
          picked.push(cand.text);
          pickedEntries.push(cand);
          seenNorms.add(cand.norm);
        }
      }
      if (picked.length < 3) return;
      const options = shuffleQ([self.text, ...picked], seed);
      const correctIndex = options.indexOf(self.text);
      if (correctIndex < 0) return;
      c.q = { o: options, c: correctIndex };
      ready++;
    });
  });
  stats.mcqAttempted = attempted;
  stats.mcqReady = ready;
}

// ---------- کاتالوگ مباحث (sampleData.ts) ----------
const sampleSrc = readFileSync(join(ROOT, "src", "lib", "sampleData.ts"), "utf8");
const catalog = new Map(); // subjectKey -> {name, topics:[{id,name}]}
for (const m of sampleSrc.matchAll(/id: "([a-z0-9-]+)",\s*\n\s*name: "([^"]+)",\s*\n\s*color: "([^"]+)",\s*\n\s*topics: \[(.*?)\n    \],/gs)) {
  const [, sid, sname, , body] = m;
  const topics = [...body.matchAll(/\{ id: "([a-z0-9-]+)", name: "([^"]+)"/g)].map((t) => ({ id: t[1], name: t[2] }));
  catalog.set(sid, { name: sname, topics });
}
const catalogTopicById = new Map();
for (const [sid, s] of catalog) for (const t of s.topics) catalogTopicById.set(t.id, { subjectKey: sid, name: t.name });

// نام درس در فایل‌های ورودی → کلید کاتالوگ (مقایسه بدون نیم‌فاصله/پسوند کتاب)
const SUBJECT_ALIASES = [
  ["گوش و حلق و بینی", "ent-goldenberg"],
  ["عفونی", "infectious-harrison"],
  ["ارتوپدی", "orthopedics-alamiharandi"],
  ["اورولوژی", "urology-simforoush"],
  ["گوارش", "gastroenterology-harrison"],
  ["مغز و اعصاب", "neurology-aminoff"],
];
function subjectKeyForName(name, fallbackSlug) {
  const n = normTitleKey(name ?? "").replace(/\s+/g, " ").trim();
  for (const [alias, key] of SUBJECT_ALIASES) {
    if (n === normTitleKey(alias) || n.startsWith(normTitleKey(alias))) return key;
  }
  const noParen = n.replace(/\([^)]*\)/g, "").trim();
  for (const [sid, s] of catalog) {
    if (normTitleKey(s.name) === n || normTitleKey(s.name).replace(/\([^)]*\)/g, "").trim() === noParen) return sid;
  }
  if (fallbackSlug && catalog.has(fallbackSlug)) return fallbackSlug;
  if (fallbackSlug) {
    for (const sid of catalog.keys()) if (fallbackSlug.startsWith(sid)) return sid;
  }
  return fallbackSlug ?? "standalone";
}

// تطبیق خودکار عنوان فصل→مبحث کاتالوگ (همان منطق قدیمی: هم‌پوشانی بالا، بعد تساوی کاملِ سراسری)
function matchTopic(subjectKey, title) {
  const nTitle = normSet(title);
  const subj = catalog.get(subjectKey);
  if (subj && nTitle.size) {
    let best = 0, bestId = null;
    for (const t of subj.topics) {
      const sc = overlap(nTitle, normSet(t.name));
      if (sc > best) { best = sc; bestId = t.id; }
    }
    if (best >= 0.75) return bestId;
  }
  if (nTitle.size) {
    for (const [, c2] of catalog) {
      const hit = c2.topics.find((t) => {
        const nn = normSet(t.name);
        return nn.size === nTitle.size && nn.size > 0 && [...nn].every((x) => nTitle.has(x));
      });
      if (hit) return hit.id;
    }
  }
  return null;
}

// ---------- خواندن منابع فلش‌کارت ----------
// خروجی میانی هر منبع: draft packs
// {subjectKey, subjectName, topicName, topicSampleId?, chapterRef?:{subject,chapter}, foreignId?, cards:[{f,b,h?,note?,extraText?}]}
function draftFromStudyPlannerCards(data, fileLabel) {
  const drafts = new Map();
  const topicByKey = new Map((data.topics ?? []).map((t) => [t.key, t]));
  for (const c of data.cards ?? []) {
    const front = String(c.front ?? "").trim();
    const back = String(c.back ?? "").trim();
    if (!front || !back) continue;
    const topic = topicByKey.get(c.topicKey) ?? {};
    const pk = c.topicKey ?? "misc";
    if (!drafts.has(pk)) {
      const subjectName = topic.subjectName ?? "نامشخص";
      const subjectKey = subjectKeyForName(subjectName, undefined);
      let chapterRef;
      const bundle = /bundle-(\d+)/.exec(pk);
      const ch = /(?:^|[-:])ch(\d+)/i.exec(pk) ?? /tb-(\d+)/i.exec(pk);
      const faCh = /فصل\s*([0-9۰-۹]+)/.exec(pk);
      if (subjectKey === "ent-goldenberg" && bundle) chapterRef = { subject: "ent", chapter: +bundle[1] };
      else if (subjectKey === "infectious-harrison" && ch) chapterRef = { subject: "infectious", chapter: +ch[1] };
      else if (subjectKey === "orthopedics-alamiharandi" && faCh) chapterRef = { subject: "orthopedics", chapter: +toEnDigits(faCh[1]) };
      drafts.set(pk, {
        subjectKey, subjectName,
        topicName: stripChapterPrefix(topic.name ?? pk),
        chapterRef,
        entBundle: bundle ? +bundle[1] : undefined,
        cards: [],
      });
    }
    drafts.get(pk).cards.push({
      f: front, b: back,
      h: Array.isArray(c.highlights) && c.highlights.length ? c.highlights.map(String) : undefined,
      note: c.note ? String(c.note) : undefined,
    });
  }
  if (drafts.size === 0) return [];
  return [...drafts.values()];
}

function draftFromIndependentPacks(data) {
  return (data.packs ?? []).filter((p) => Array.isArray(p.cards)).map((p) => ({
    subjectKey: subjectKeyForName(p.subjectName ?? data.subjectName, p.subjectKey ?? data.subjectKey),
    subjectName: p.subjectName ?? data.subjectName ?? "نامشخص",
    topicName: p.topicName ?? "بدون عنوان",
    topicSampleId: p.topicSampleId && catalogTopicById.has(p.topicSampleId) ? p.topicSampleId : undefined,
    foreignId: p.id,
    cards: p.cards
      .filter((row) => Array.isArray(row) && String(row[0] ?? "").trim() && String(row[1] ?? "").trim())
      .map(([f, b]) => ({ f: String(f).trim(), b: String(b).trim() })),
  }));
}

function draftFromRichCards(data, fileLabel) {
  // نورولوژی (chapter_no/chapter/section) و گوارش (chapterTitle/topic) و عمومی
  const cards = data.cards ?? [];
  if (!cards.length || !("front" in cards[0])) return [];
  const groups = new Map();
  for (const c of cards) {
    const front = String(c.front ?? "").trim();
    if (!front || !String(c.back ?? "").trim()) continue;
    const isNeuro = "chapter_no" in c || "points" in c || "pearl" in c;
    const gk = isNeuro ? `n${c.chapter_no ?? c.chapter ?? "x"}` : String(c.chapter ?? c.chapterTitle ?? "misc");
    if (!groups.has(gk)) {
      groups.set(gk, {
        subjectKey: isNeuro ? "neurology-aminoff" : subjectKeyForName(c.subjectTitle ?? data.subjectTitle ?? data.subject ?? c.subject, c.subject),
        subjectName: isNeuro ? "مغز و اعصاب (آمینوف)" : (c.subjectTitle ?? data.subjectTitle ?? "نامشخص"),
        topicName: isNeuro ? stripChapterPrefix(String(c.chapter ?? gk)) : (c.chapterTitle ?? "بدون عنوان"),
        chapterRef: undefined,
        neuroChapterNo: isNeuro ? Number(c.chapter_no) : undefined,
        cards: [],
      });
    }
    let back = String(c.back).trim();
    if (isNeuro) {
      const extra = [
        ...(Array.isArray(c.points) ? c.points.map((x) => String(x).trim()).filter(Boolean) : []),
        c.pearl ? `💡 ${String(c.pearl).trim()}` : "",
      ].filter(Boolean);
      if (extra.length) back = `${back}\n${extra.join("\n")}`;
    }
    const extraText = [c.topic, c.section, ...(Array.isArray(c.tags) ? c.tags : [])].filter(Boolean).join(" ");
    groups.get(c.chapter_no != null ? `n${c.chapter_no}` : gk)?.cards.push({ f: front, b: back, extraText });
    // نکته: گروه بر اساس chapter_no ساخته شده؛ اگر ردیف chapter_no نداشت به gk برگرد
  }
  // برای نورولوژیِ بدون chapter_no یکدست‌سازی کلیدها (مطمئن شویم گروه خالی نمی‌ماند)
  return [...groups.values()].filter((g) => g.cards.length > 0);
}

// ENT: عنوان‌های فصل کتاب انگلیسی‌اند و با کاتالوگ فارسی هم‌پوشانی ندارند؛
// نگاشتِ دستیِ فصل‌هایی که مبحث متناظرِ روشن در کاتالوگ دارند.
const ENT_OVERRIDES = {
  1: "ent-goldenberg-002", 2: "ent-goldenberg-013", 7: "ent-goldenberg-004",
  8: "ent-goldenberg-003", 9: "ent-goldenberg-006", 10: "ent-goldenberg-007",
  14: "ent-goldenberg-008", 16: "ent-goldenberg-017", 20: "ent-goldenberg-014",
  22: "ent-goldenberg-015", 23: "ent-goldenberg-016", 29: "ent-goldenberg-018",
};
const NEURO_OVERRIDES = { 1: "neurology-aminoff-001", 2: "neurology-aminoff-001", 3: "neurology-aminoff-002", 4: "neurology-aminoff-002" };

function draftsFromJson(data, fileLabel) {
  if (Array.isArray(data)) {
    // آرایهٔ تختِ {front,back}
    const cards = data.filter((c) => c && typeof c === "object" && "front" in c);
    if (cards.length) return draftFromRichCards({ cards }, fileLabel);
    return [];
  }
  if (!data || typeof data !== "object") return [];
  if (Array.isArray(data.packs) && data.packs.some((p) => p && Array.isArray(p.cards))) return draftFromIndependentPacks(data);
  if (Array.isArray(data.cards) && data.topics) return draftFromStudyPlannerCards(data, fileLabel);
  if (Array.isArray(data.cards)) return draftFromRichCards(data, fileLabel);
  return [];
}

function draftsFromTxt(text, fileLabel) {
  const rows = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const qm = line.indexOf("؟");
    const sep = qm >= 0 && qm < line.length - 1 ? qm + 1 : line.indexOf(" ");
    if (sep <= 0) continue;
    const f = line.slice(0, sep).trim();
    const b = line.slice(sep).trim();
    if (f && b) rows.push({ f, b });
  }
  if (!rows.length) return [];
  const base = basename(fileLabel).replace(/_flashcards\.txt$/i, "").replace(/\.[^.]+$/, "");
  return [{
    subjectKey: subjectKeyForName(base, base),
    subjectName: catalog.get(subjectKeyForName(base, base))?.name ?? base,
    topicName: stripChapterPrefix(base),
    cards: rows,
  }];
}

// سازگاری قدیمی: flashcard/*_flashcards.txt + flashcards_index.md (فقط وقتی Flashcards/ خالی است)
const LEGACY_FILE_SUBJECTS = {
  surgery: "surgery-lawrence", obgyn: "gynecology-beckmann", cardiology: "cardiology-nematpour",
  radiology: "radiology-herring", hematology_oncology: "hematology-harrison", rheumatology: "rheumatology-harrison",
  gastroenterology: "gastroenterology-harrison", pulmonology: "pulmonology-harrison", nephrology: "nephrology-harrison",
  endocrinology: "endocrinology-harrison", pediatrics: "pediatrics-nelson", infectious: "infectious-harrison",
  pharmacology: "pharmacology", internal: "internal-cecil", neurology: "neurology-aminoff",
  psychiatry: "psychiatry-dahrfar", dermatology: "dermatology-moazami", pathology: "pathology-robbins",
  orthopedics: "orthopedics-alamiharandi", urology: "urology-simforoush", ophthalmology: "ophthalmology-javadi",
  ent: "ent-goldenberg", ethics: "medical-ethics-reaghib", statistics: "statistics-epidemiology",
  immunology: "immunology-helbert", genetics: "genetics-emery", physics: "medical-physics", nutrition: "nutrition",
};
function draftsFromLegacyTxt() {
  const FC_DIR = join(ROOT, "flashcard");
  const indexPath = join(FC_DIR, "flashcards_index.md");
  if (!existsSync(indexPath)) return [];
  const sections = new Map();
  let cur = null;
  for (const ln of readFileSync(indexPath, "utf8").split("\n")) {
    let m = ln.match(/^#{2,3}\s*(?:\d+\))?\s*([a-z_]+)_flashcards\.txt/);
    if (m) { cur = m[1]; if (!sections.has(cur)) sections.set(cur, []); continue; }
    m = ln.match(/^\|\s*(\d+)\s*[–-]\s*(\d+)\s*\|\s*(.+?)\s*\|$/);
    if (m && cur) sections.get(cur).push({ from: +m[1], to: +m[2], title: m[3] });
  }
  const drafts = [];
  for (const [fileKey, chapters] of sections) {
    const subjectKey = LEGACY_FILE_SUBJECTS[fileKey];
    if (!subjectKey) continue;
    const filePath = join(FC_DIR, `${fileKey}_flashcards.txt`);
    if (!existsSync(filePath)) continue;
    const lines = readFileSync(filePath, "utf8").split("\n");
    chapters.forEach((ch, i) => {
      const rows = [];
      for (let n = ch.from; n <= Math.min(ch.to, lines.length); n++) {
        const line = lines[n - 1].trim();
        if (!line) continue;
        const qm = line.indexOf("؟");
        const sep = qm >= 0 && qm < line.length - 1 ? qm + 1 : line.indexOf(" ");
        if (sep <= 0) continue;
        const f = line.slice(0, sep).trim(), b = line.slice(sep).trim();
        if (f && b) rows.push({ f, b });
      }
      if (rows.length) drafts.push({
        subjectKey,
        subjectName: catalog.get(subjectKey)?.name ?? fileKey,
        topicName: stripChapterPrefix(ch.title),
        legacyTitle: ch.title,
        cards: rows,
      });
    });
  }
  return drafts;
}

function collectFlashcardDrafts() {
  const drafts = [];
  let sources = 0;
  const dir = join(ROOT, "Flashcards");
  for (const file of walk(dir)) {
    const ext = extname(file).toLowerCase();
    if (ext === ".json") {
      try {
        const ds = draftsFromJson(JSON.parse(readFileSync(file, "utf8")), basename(file));
        if (ds.length) { sources++; drafts.push(...ds); }
      } catch (e) { console.warn(`⚠️ رد شد (JSON نامعتبر): ${relative(ROOT, file)} — ${e.message}`); }
    } else if (ext === ".zip") {
      try {
        for (const e of flattenZip(readFileSync(file))) {
          if (/\.json$/i.test(e.name)) {
            const ds = draftsFromJson(JSON.parse(e.data.toString("utf8")), e.path);
            if (ds.length) { sources++; drafts.push(...ds); }
          } else if (/\.txt$/i.test(e.name) && !/manifest|readme/i.test(e.name)) {
            const ds = draftsFromTxt(e.data.toString("utf8"), e.name);
            if (ds.length) { sources++; drafts.push(...ds); }
          }
        }
      } catch (e) { console.warn(`⚠️ رد شد (zip): ${relative(ROOT, file)} — ${e.message}`); }
    } else if (ext === ".txt") {
      const ds = draftsFromTxt(readFileSync(file, "utf8"), file);
      if (ds.length) { sources++; drafts.push(...ds); }
    }
  }
  if (drafts.length > 0) return { drafts, mode: "Flashcards/", sources };
  const legacy = draftsFromLegacyTxt();
  return { drafts: legacy, mode: legacy.length ? "flashcard/ (قدیمی)" : "(هیچ منبعی)", sources: legacy.length ? 1 : 0 };
}

// ---------- مایندمپ‌ها: مانیفست + تصاویر ----------
const MINDMAP_SUBJECT_DIRS = { ent: "ent", infectious: "infectious", orthopedics: "orthopedics" };
function mindmapSubjectOf(manifest, map) {
  const schema = String(manifest?.schema ?? "");
  if (/infectious/i.test(schema)) return "infectious";
  if (/orthopedics/i.test(schema)) return "orthopedics";
  if (/ent/i.test(schema)) return "ent";
  const file = String(map?.file ?? "");
  if (/orthopedics/i.test(file)) return "orthopedics";
  if (/^public\/mindmaps\/png\//.test(file) || /^\d{3}-/.test(basename(file))) return "infectious";
  if (/ent-|^png\/ent/.test(file) || basename(file).startsWith("ent-")) return "ent";
  if (/chapter-/.test(file)) return "orthopedics";
  return null;
}

function mapChapterOf(subject, lesson, map) {
  if (typeof map?.chapter === "number") return map.chapter;
  if (typeof lesson?.chapter === "number") return lesson.chapter;
  if (typeof lesson?.order === "number") return lesson.order;
  const m = /(\d+)/.exec(basename(String(map?.file ?? "")));
  return m ? +m[1] : null;
}

function collectMindmaps() {
  // منابع: زیپ‌های mindmaps/ و planner/mindmaps/ و Flashcards/ + فایل‌های آزاد همان پوشه‌ها
  const zipFiles = [];
  const looseFiles = [];
  for (const d of ["Flashcards", "mindmaps", join("planner", "mindmaps")]) {
    for (const f of walk(join(ROOT, d))) {
      if (/\.zip$/i.test(f)) zipFiles.push(f);
      else if (/\.(png|webp|jpe?g)$/i.test(f) || /manifest\.json$/i.test(f)) looseFiles.push(f);
    }
  }
  const entries = []; // {path, name, data}
  for (const f of zipFiles) {
    try { entries.push(...flattenZip(readFileSync(f))); }
    catch (e) { console.warn(`⚠️ زیپ مایندمپ رد شد: ${relative(ROOT, f)} — ${e.message}`); }
  }
  for (const f of looseFiles) entries.push({ path: relative(ROOT, f), name: basename(f), data: readFileSync(f) });

  const byBasename = new Map();
  for (const e of entries) {
    const b = basename(e.name).toLowerCase();
    if (!byBasename.has(b)) byBasename.set(b, e);
  }

  const maps = new Map(); // basename(lower) -> normalized map
  for (const e of entries) {
    if (!/\.json$/i.test(e.name)) continue;
    let manifest;
    try { manifest = JSON.parse(e.data.toString("utf8")); } catch { continue; }
    if (String(manifest?.schema ?? "") === "planner-pneumonia-mindmaps/1" && Array.isArray(manifest.maps)) {
      // ست جداگانهٔ پنومونی: شش PNG مستقل فصل ۱۳۱ با عنوان/زیرعنوان فارسی در مانیفست
      const chapter = typeof manifest.coverage?.chapter === "number" ? manifest.coverage.chapter : null;
      const lessonTitle = String(manifest.coverage?.lesson ?? "");
      for (const mp of manifest.maps) {
        const fileBase = basename(String(mp.file ?? ""));
        if (!fileBase) continue;
        const key = fileBase.toLowerCase();
        if (maps.has(key)) continue;
        const subject = /^\d{3}-/.test(key) ? "infectious" : null;
        if (!subject) continue;
        const pageTitle = String(mp.title ?? fileBase);
        const weights = new Map();
        for (const t of tokenSet(pageTitle)) weights.set(t, Math.max(weights.get(t) ?? 0, 3));
        for (const t of tokenSet(String(mp.subtitle ?? ""))) weights.set(t, Math.max(weights.get(t) ?? 0, 2));
        for (const t of tokenSet(fileBase.replace(/[-_]+/g, " "))) weights.set(t, Math.max(weights.get(t) ?? 0, 2));
        maps.set(key, {
          subject, chapter, mapId: String(mp.id ?? ""), isHtml: false,
          title: pageTitle, lessonTitle, fileBase,
          sectionTitles: [normTitleKey(pageTitle)], weights,
        });
      }
      continue;
    }
    if (String(manifest?.schema ?? "") === "medx-mindmap/1" && Array.isArray(manifest.sets)) {
      // پایلوت HTML (مثل پنومونی ۱۳۱): صفحات .html خودکفا با عنوان/شرح فارسی در مانیفست medx
      for (const set of manifest.sets) {
        const subject = MINDMAP_SUBJECT_DIRS[String(set.subject ?? "")] ? String(set.subject) : null;
        if (!subject) continue;
        const lessonNum = /(\d+)/.exec(toEnDigits(String(set.lesson ?? set.key ?? "")));
        const chapter = lessonNum ? +lessonNum[1] : null;
        const pages = [];
        if (set.lessonFile) pages.push({ file: set.lessonFile, title: set.title ?? "", lead: set.subtitle ?? "" });
        for (const mp of set.maps ?? []) pages.push(mp);
        for (const pg of pages) {
          const fileBase = basename(String(pg.file ?? ""));
          if (!fileBase) continue;
          const key = fileBase.toLowerCase();
          if (maps.has(key)) continue;
          const pageTitle = String(pg.title ?? fileBase);
          const weights = new Map();
          for (const t of tokenSet(pageTitle)) weights.set(t, Math.max(weights.get(t) ?? 0, 3));
          for (const t of tokenSet(String(pg.lead ?? ""))) weights.set(t, Math.max(weights.get(t) ?? 0, 2));
          for (const t of tokenSet(`${set.title ?? ""} ${fileBase}`)) weights.set(t, Math.max(weights.get(t) ?? 0, 2));
          maps.set(key, {
            subject, chapter, mapId: String(pg.id ?? ""), isHtml: /\.html?$/i.test(fileBase),
            title: pageTitle, lessonTitle: String(set.title ?? ""), fileBase,
            sectionTitles: [normTitleKey(pageTitle)], weights,
          });
        }
      }
      continue;
    }
    if (!Array.isArray(manifest?.lessons)) continue;
    for (const lesson of manifest.lessons) {
      for (const map of lesson.maps ?? []) {
        const fileBase = basename(String(map.file ?? ""));
        if (!fileBase) continue;
        const subject = mindmapSubjectOf(manifest, map);
        if (!subject) continue;
        const key = fileBase.toLowerCase();
        if (maps.has(key)) continue;
        const chapter = mapChapterOf(subject, lesson, map);
        const sectionTitles = [
          ...(Array.isArray(map.source_sections) ? map.source_sections : []),
          ...(Array.isArray(map.source_sections_selected) ? map.source_sections_selected : []),
          ...(Array.isArray(map.groups) ? map.groups.map((g) => g.source_section).filter(Boolean) : []),
        ].map(String);
        const titleText = [map.render_title, map.requested_title].filter(Boolean).join(" ");
        const groupText = (Array.isArray(map.groups) ? map.groups.flatMap((g) => [g.branch, g.source_section]) : []).filter(Boolean).join(" ");
        const weights = new Map();
        for (const t of tokenSet(sectionTitles.join(" "))) weights.set(t, Math.max(weights.get(t) ?? 0, 2));
        for (const t of tokenSet(groupText)) weights.set(t, Math.max(weights.get(t) ?? 0, 2));
        for (const t of tokenSet(titleText)) weights.set(t, Math.max(weights.get(t) ?? 0, 3));
        maps.set(key, {
          subject,
          chapter,
          mapId: String(map.map_id ?? ""),
          title: String(map.render_title ?? map.requested_title ?? map.map_id ?? fileBase),
          lessonTitle: String(map.lesson_title ?? lesson.title ?? ""),
          fileBase,
          sectionTitles: sectionTitles.map((s) => normTitleKey(s)),
          weights,
        });
      }
    }
  }

  // تصاویر بدون مانیفست (آزاد): فقط اگر نام‌شان الگوی فصل داشته باشد وارد می‌شوند تا
  // تصادفی هر فایلی به کارت نچسبد.
  for (const e of entries) {
    if (!/\.(png|webp|jpe?g)$/i.test(e.name)) continue;
    const key = basename(e.name).toLowerCase();
    if (maps.has(key)) continue;
    let subject = null, chapter = null;
    let m;
    if ((m = /^ent-(\d+)-/.exec(key))) { subject = "ent"; chapter = +m[1]; }
    else if ((m = /^chapter-(\d+)-/.exec(key))) { subject = "orthopedics"; chapter = +m[1]; }
    else if ((m = /^(\d{3})-/.exec(key))) { subject = "infectious"; chapter = +m[1]; }
    if (!subject) continue;
    const slugWeights = new Map();
    for (const t of tokenSet(basename(e.name).replace(/[-_]+/g, " "))) slugWeights.set(t, 2);
    maps.set(key, {
      subject, chapter, mapId: "", title: basename(e.name), lessonTitle: "",
      fileBase: basename(e.name), sectionTitles: [], weights: slugWeights,
    });
  }
  return { maps: [...maps.values()], byBasename };
}

// امتیاز یک کارت برای یک مایندمپِ همان فصل — هرچه بالاتر، اتصال دقیق‌تر
// وزن هر واژه با IDF درون فصل کم می‌شود: واژه‌ای که در همهٔ نماها هست
// (مثل «تشخیص» در عنوان همه) تبعیضی ندارد و نباید اتصال بسازد.
const LINK_THRESHOLD = 7;
function scoreCardForMap(cardTokens, noteSectionNorm, map, df, poolSize) {
  let score = 0;
  for (const t of cardTokens) {
    const w = map.weights.get(t);
    if (!w) continue;
    const idf = poolSize > 1 ? (poolSize - (df.get(t) ?? 1) + 1) / poolSize : 1;
    score += w * idf;
  }
  // تطابق دقیق عنوانِ بخشِ یادداشت کارت با بخشِ منبعِ مایندمپ (عفونی)
  if (noteSectionNorm && noteSectionNorm.length >= 8) {
    for (const st of map.sectionTitles) {
      if (st === noteSectionNorm || st.includes(noteSectionNorm) || noteSectionNorm.includes(st)) { score += 30; break; }
    }
  }
  return score;
}

// فصل‌هایی که در باندل مایندمپ ستِ اختصاصی ندارند ولی فصلِ هم‌موضوعِ مشخصی هست که بخش‌هایش
// دقیقاً به کارت‌های این فصل مربوط است. برای این فصل‌های جایگزین شرط سخت‌گیرانه‌تر است:
// یا تطابق دقیقِ بخش (همان +۳۰ امتیاز) یا امتیاز دست‌کم دوبرابر آستانهٔ عادی — تا تصویرِ نامربوط نچسبد.
// ‏131 پنومونی ← ۱۵۱ عفونت‌های پنوموکوکی (بخش‌های «تظاهر بالینی: پنومونی» و «درمان پنومونی» در همان نماها)
const CHAPTER_POOL_ALIASES = {
  "infectious:131": ["infectious:151"],
};

function linkMindmapsForCard(card, chapterRef, mapsByChapter) {
  if (!chapterRef) return [];
  const ownPool = mapsByChapter.get(`${chapterRef.subject}:${chapterRef.chapter}`) ?? [];
  // فقط وقتی فصل ستِ اختصاصی ندارد سراغ فصلِ هم‌موضوع می‌رویم؛ و فقط با شرط سخت‌گیرانه‌تر
  const pools = ownPool.length
    ? [{ pool: ownPool, strict: false }]
    : (CHAPTER_POOL_ALIASES[`${chapterRef.subject}:${chapterRef.chapter}`] ?? [])
        .map((k) => ({ pool: mapsByChapter.get(k) ?? [], strict: true }))
        .filter((x) => x.pool.length);
  if (!pools.length) return [];
  const noteMatch = /بخش:\s*([^|\n]+)/.exec(card.note ?? "");
  const noteSectionNorm = noteMatch ? normTitleKey(noteMatch[1]) : "";
  const cardText = [card.f, card.b, card.note ?? "", (card.h ?? []).join(" "), card.extraText ?? ""].join(" ");
  const tokens = tokenSet(cardText);
  const sectionHit = (m) =>
    !!noteSectionNorm &&
    noteSectionNorm.length >= 8 &&
    m.sectionTitles.some((st) => st === noteSectionNorm || st.includes(noteSectionNorm) || noteSectionNorm.includes(st));
  // هم‌پوشانیِ واژگانیِ بخشِ کارت با بخش‌های مایندمپ (برای پولِ جایگزین که عبارت‌بندیِ بخش‌ها دقیقاً یکی نیست)
  const noteTokens = tokenSet(noteSectionNorm);
  const sectionOverlap = (m) => {
    let ratio = 0, shared = 0;
    if (noteTokens.size < 2) return { ratio, shared };
    for (const st of m.sectionTitles) {
      const stoks = tokenSet(st);
      if (!stoks.size) continue;
      let s = 0;
      for (const t of noteTokens) if (stoks.has(t)) s++;
      const r = s / Math.min(noteTokens.size, stoks.size);
      if (r > ratio || (r === ratio && s > shared)) { ratio = r; shared = s; }
    }
    return { ratio, shared };
  };
  const picked = [];
  for (const { pool, strict } of pools) {
    const threshold = strict ? LINK_THRESHOLD * 2 : LINK_THRESHOLD;
    const df = new Map();
    for (const m of pool) for (const t of m.weights.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    const scored = pool
      .map((m) => {
        const ov = sectionOverlap(m);
        return { m, score: scoreCardForMap(tokens, noteSectionNorm, m, df, pool.length), hit: sectionHit(m), ov: ov.ratio, shared: ov.shared };
      })
      // در پولِ جایگزین: امتیازِ دوبرابر، یا تطابق دقیقِ بخش، یا هم‌پوشانیِ بخش با دست‌کم دو واژهٔ مشترک و امتیازِ کافی
      .filter((x) => x.score >= threshold || (strict && x.hit && x.score >= LINK_THRESHOLD) || (strict && x.ov >= 0.6 && x.shared >= 2 && x.score >= LINK_THRESHOLD * 0.6))
      .sort((a, b) => b.score - a.score);
    if (!scored.length) continue;
    picked.push(scored[0].m);
    if (scored[1] && scored[1].score >= threshold && scored[1].score >= scored[0].score * 0.8) picked.push(scored[1].m);
    if (picked.length >= 2) break;
  }
  return picked.slice(0, 2);
}

// ---------- استخراج/تبدیل تصاویر به public/mindmaps ----------
function detectImageMagick() {
  const r = spawnSync(process.platform === "win32" ? "magick" : "convert", ["-version"], { encoding: "utf8" });
  return !r.error && r.status === 0 ? (process.platform === "win32" ? "magick" : "convert") : null;
}
const IMAGEMAGICK = detectImageMagick(); // حتی در --no-images: برای پیش‌بینی پسوند WebP
let sharpMod = null;
async function loadSharp() {
  try { return (await import("sharp")).default; } catch { return null; }
}

function outputImageFor(map, srcData) {
  const dirName = MINDMAP_SUBJECT_DIRS[map.subject] ?? map.subject;
  if (map.isHtml || /\.html?$/i.test(map.fileBase)) {
    const stem = map.fileBase.replace(/\.html?$/i, "");
    const outRel = `mindmaps/${dirName}/${stem}.html`;
    return { outRel, outPath: join(ROOT, "public", outRel), ext: ".html" };
  }
  const stem = map.fileBase.replace(/\.(png|webp|jpe?g)$/i, "");
  const useWebp = Boolean(IMAGEMAGICK || sharpMod);
  const ext = useWebp ? ".webp" : extname(map.fileBase).toLowerCase() || ".png";
  const outRel = `mindmaps/${dirName}/${stem}${ext}`;
  return { outRel, outPath: join(ROOT, "public", outRel), ext };
}

async function materializeImages(maps, byBasename) {
  if (!NO_IMAGES && !IMAGEMAGICK && !sharpMod) {
    sharpMod = await loadSharp();
  }
  const done = new Map(); // map fileBase(lower) -> outRel
  let converted = 0, copied = 0, skipped = 0, missing = 0;
  for (const map of maps) {
    const entry = byBasename.get(map.fileBase.toLowerCase());
    if (!entry) { missing++; continue; }
    const { outRel, outPath, ext } = outputImageFor(map, entry.data);
    done.set(map.fileBase.toLowerCase(), outRel);
    if (!NO_IMAGES && !FORCE_IMAGES && existsSync(outPath) && statSync(outPath).size > 0) { skipped++; continue; }
    if (NO_IMAGES) { skipped++; continue; }
    mkdirSync(dirname(outPath), { recursive: true });
    if (ext === ".html") {
      // صفحهٔ HTML خودکفا (پایلوت medx): عیناً کپی می‌شود و در اپ داخل iframe با همان زوم/پن نمایش داده می‌شود
      writeFileSync(outPath, entry.data);
      copied++;
      continue;
    }
    let ok = false;
    if (sharpMod) {
      try {
        await sharpMod(entry.data).resize({ width: 1800, withoutEnlargement: true }).webp({ quality: 82 }).toFile(outPath);
        ok = true;
      } catch { ok = false; }
    }
    if (!ok && IMAGEMAGICK) {
      const tmp = `${outPath}.src${ext === ".webp" ? ".png" : ext}`;
      //convert: ورودی از stdin هم می‌تواند بیاید؛ برای اطمینان فایل موقت می‌گذاریم
      writeFileSync(tmp, entry.data);
      const r = spawnSync(IMAGEMAGICK, [tmp, "-resize", "1800x", "-quality", "82", outPath], { encoding: "utf8" });
      ok = r.status === 0 && existsSync(outPath);
      try { unlinkSync(tmp); } catch { /* ignore */ }
    }
    if (!ok) {
      // fallback: همان PNG ورودی
      const pngRel = outRel.replace(/\.webp$/, ".png");
      const pngPath = join(ROOT, "public", pngRel);
      mkdirSync(dirname(pngPath), { recursive: true });
      writeFileSync(pngPath, entry.data);
      done.set(map.fileBase.toLowerCase(), pngRel);
      copied++;
    } else converted++;
  }
  return { done, converted, copied, skipped, missing };
}

// ---------- ساخت پک‌ها ----------
const normCardKey = (f, b) => `${normTitleKey(f)}||${normTitleKey(b)}`;

const MINDMAP_SUBJECT_OF_PACK = { "ent-goldenberg": "ent", "infectious-harrison": "infectious", "orthopedics-alamiharandi": "orthopedics" };
// کلیدواژه‌های بخش (از نام فایل) برای امتیازِ پوشش وقتی وزن‌های مانیفست کافی نیستند
const SECTION_KEYWORDS = {
  classification: ["طبقهبندی", "طبقه", "تعریف"], etiology: ["اتیولوژی", "پاتوژن", "عامل"],
  pathogenesis: ["پاتوژنز", "ایمنی", "مکانیسم"], clinical: ["تظاهرات", "بالینی", "علائم"],
  diagnosis: ["تشخیص"], differential: ["افتراقی"], severity: ["شدت", "معیار"],
  treatment: ["درمان", "رژیم"], complications: ["عوارض"], nonresponse: ["عدم پاسخ", "شکست درمان"],
  empiric: ["تجربی", "رژیم"], location: ["محل درمان", "بستری", "سرپایی"], hap: ["بیمارستانی"],
  vap: ["ونتیلاتور"], imaging: ["رادیوگرافی", "تصویربرداری"], care: ["مراقبت"], site: ["محل درمان"],
};
function sectionKeywordTokens(map) {
  const slug = map.fileBase.toLowerCase();
  const out = new Set();
  for (const [k, words] of Object.entries(SECTION_KEYWORDS)) {
    if (!slug.includes(k)) continue;
    for (const w of words) for (const t of tokenSet(w)) out.add(t);
  }
  return out;
}

/**
 * پوشش کامل: هیچ مایندمپی (تصویر یا صفحهٔ HTML) بی‌لینک نمی‌ماند.
 * برای هر تصویرِ بدون لینک، بهترین کارت انتخاب می‌شود: اول کارت‌های همان فصل، وگرنه همان درس،
 * وگرنه کل بانک — با بیشترین هم‌پوشانی واژگانی (وزن‌های مانیفست + کلیدواژهٔ بخش از نام فایل).
 * سقف دو تصویر برای هر کارت همچنان رعایت می‌شود.
 */
function coveragePass(packs, packMeta, maps, srcOf) {
  const linkedSrcs = new Set();
  for (const p of packs) for (const c of p.cards) for (const t of c.m ?? []) linkedSrcs.add(t[0]);
  const usable = maps.filter((m) => srcOf(m));
  const entries = [];
  packs.forEach((p, pi) => {
    const meta = packMeta[pi] ?? {};
    const subj = MINDMAP_SUBJECT_OF_PACK[p.subjectKey] ?? null;
    for (const c of p.cards) {
      entries.push({ card: c, subj, chapterRef: meta.chapterRef, tokens: tokenSet([c.f, c.b, (c.h ?? []).join(" ")].join(" ")) });
    }
  });
  let linked = 0;
  const sortedMaps = [...usable].sort((a, b) => `${a.subject}:${a.chapter}:${a.fileBase}`.localeCompare(`${b.subject}:${b.chapter}:${b.fileBase}`));
  for (const m of sortedMaps) {
    const src = srcOf(m);
    if (linkedSrcs.has(src)) { linked++; continue; }
    const kw = sectionKeywordTokens(m);
    const scoreOf = (e) => {
      let s = 0;
      for (const t of e.tokens) { const w = m.weights.get(t); if (w) s += w; }
      for (const t of kw) if (e.tokens.has(t)) s += 4;
      return s;
    };
    const pools = [
      entries.filter((e) => e.chapterRef && e.chapterRef.subject === m.subject && e.chapterRef.chapter === m.chapter),
      entries.filter((e) => e.subj === m.subject),
      entries,
    ];
    let placed = false;
    for (const pool of pools) {
      if (!pool.length) continue;
      let best = null, bestScore = -Infinity;
      for (const e of pool) {
        if ((e.card.m?.length ?? 0) >= 2) continue;
        const s = scoreOf(e);
        if (s > bestScore) { bestScore = s; best = e; }
      }
      if (!best) continue;
      const title = [m.lessonTitle, m.title].filter(Boolean).join(" — ") || m.title;
      best.card.m = [...(best.card.m ?? []), [src, title]];
      linkedSrcs.add(src);
      linked++;
      placed = true;
      break;
    }
    if (!placed) console.warn(`⚠️ مایندمپ بدون کارت ماند: ${m.fileBase}`);
  }
  return { linked, total: usable.length };
}

async function main() {
  const { drafts, mode, sources } = collectFlashcardDrafts();
  console.log(`منبع فلش‌کارت: ${mode} — ${drafts.length} پکِ پیش‌نویس از ${sources} فایل/منبع`);

  const { maps, byBasename } = collectMindmaps();
  const mapsByChapter = new Map();
  for (const m of maps) {
    if (m.chapter == null) continue;
    const k = `${m.subject}:${m.chapter}`;
    if (!mapsByChapter.has(k)) mapsByChapter.set(k, []);
    mapsByChapter.get(k).push(m);
  }
  console.log(`مایندمپ: ${maps.length} تصویر در ${mapsByChapter.size} فصل (${[...new Set(maps.map((m) => m.subject))].join("، ")})`);

  // تبدیل/استخراج تصاویر (قبل از لینک، تا مسیر نهایی معلوم باشد)
  const img = await materializeImages(maps, byBasename);
  const srcOf = (m) => img.done.get(m.fileBase.toLowerCase());
  console.log(`تصاویر: تبدیل‌شده ${img.converted} · کپی PNG ${img.copied} · ردشده/موجود ${img.skipped} · نبود در زیپ ${img.missing}`);

  const packs = [];
  const packMeta = [];
  const targetCount = new Map();
  const globalSeen = new Set();
  const stats = { cards: 0, dupInPack: 0, dupGlobal: 0, linked0: 0, linked1: 0, linked2: 0, kinds: { mcq: 0, cloze: 0, classic: 0 } };
  const standaloneCount = new Map();

  for (const draft of drafts) {
    const subjectKey = draft.subjectKey;
    const catSubject = catalog.get(subjectKey);
    // تطبیق مبحث: صریح (اورولوژی) → override نورولوژی → خودکار هم‌درس → تساوی سراسری
    let topicSampleId = draft.topicSampleId && catalogTopicById.has(draft.topicSampleId) ? draft.topicSampleId : null;
    if (!topicSampleId && draft.neuroChapterNo && NEURO_OVERRIDES[draft.neuroChapterNo]) topicSampleId = NEURO_OVERRIDES[draft.neuroChapterNo];
    if (!topicSampleId && draft.entBundle && ENT_OVERRIDES[draft.entBundle]) topicSampleId = ENT_OVERRIDES[draft.entBundle];
    if (!topicSampleId) topicSampleId = matchTopic(subjectKey, draft.legacyTitle ?? draft.topicName);
    // پک‌های هم‌مبحث با عنوانِ متفاوتِ چندفصلی (اورولوژی) url‏ topicSampleId صریح دارند؛
    // بقیه اگر تطبیق نشد مستقل می‌مانند.

    const seenFronts = new Set();
    const cards = [];
    for (const c of draft.cards) {
      const f = String(c.f ?? "").trim();
      const b = String(c.b ?? "").trim();
      if (!f || !b) continue;
      const fk = normTitleKey(f);
      if (seenFronts.has(fk)) { stats.dupInPack++; continue; }
      seenFronts.add(fk);
      const gk = normCardKey(f, b);
      if (globalSeen.has(gk)) { stats.dupGlobal++; continue; }
      globalSeen.add(gk);

      const kind = classifyKind(f, b);
      stats.kinds[kind === "classic" ? "classic" : kind]++;
      const linked = linkMindmapsForCard({ ...c, f, b }, draft.chapterRef, mapsByChapter)
        .map((m) => srcOf(m) ? [srcOf(m), [m.lessonTitle, m.title].filter(Boolean).join(" — ") || m.title] : null)
        .filter(Boolean);
      if (linked.length === 0) stats.linked0++; else if (linked.length === 1) stats.linked1++; else stats.linked2++;

      const card = { f, b };
      if (kind === "cloze" || kind === "mcq") card.k = kind;
      if (linked.length) card.m = linked;
      if (c.h?.length) card.h = c.h;
      cards.push(card);
      stats.cards++;
    }
    if (!cards.length) continue;

    let id;
    if (draft.foreignId && !packs.some((p) => p.id === draft.foreignId)) {
      id = draft.foreignId;
    } else if (topicSampleId) {
      const seen = targetCount.get(topicSampleId) ?? 0;
      targetCount.set(topicSampleId, seen + 1);
      id = seen === 0 ? topicSampleId : `${topicSampleId}#${seen + 1}`;
    } else {
      const n = (standaloneCount.get(subjectKey) ?? 0) + 1;
      standaloneCount.set(subjectKey, n);
      id = `${subjectKey}:x${n}`;
    }
    const topicName = topicSampleId
      ? (catSubject?.topics.find((t) => t.id === topicSampleId)?.name ?? draft.topicName)
      : draft.topicName;
    packs.push({
      id,
      ...(topicSampleId ? { topicSampleId } : {}),
      subjectKey,
      subjectName: catSubject?.name ?? draft.subjectName,
      topicName,
      cards,
    });
    packMeta.push({ subjectKey, chapterRef: draft.chapterRef });
  }

  // پوشش کاملِ مایندمپ‌ها: هر تصویر/صفحه‌ای دست‌کم به یک کارت وصل شود (بهترین کارتِ همان فصل/درس)
  const coverage = coveragePass(packs, packMeta, maps, srcOf);
  stats.linked0 = stats.linked1 = stats.linked2 = 0;
  for (const p of packs) for (const c of p.cards) {
    const n = c.m?.length ?? 0;
    if (n === 0) stats.linked0++; else if (n === 1) stats.linked1++; else stats.linked2++;
  }
  console.log(`🧭 پوشش مایندمپ: ${coverage.linked} از ${coverage.total} تصویر/صفحه به کارت وصل شد`);

  pregenerateMcqOptions(packs, stats);

  const ids = packs.map((p) => p.id);
  if (new Set(ids).size !== ids.length) throw new Error("id تکراری بین پک‌ها!");

  // نمونه‌های بررسی (اختیاری با --samples)
  if (SAMPLES) {
    let shown = 0;
    for (const p of packs) {
      for (const c of p.cards) {
        if (c.m && shown < 12) {
          console.log(`\n🔗 ${p.subjectName} › ${p.topicName}\n   کارت: ${c.f.slice(0, 90)}…\n   ← ${c.m.map((x) => x[1]).join(" | ")}`);
          shown++;
        }
      }
      if (shown >= 12) break;
    }
  }

  const esc = (s) => JSON.stringify(String(s));
  let out = `// ===== GENERATED FILE — دستی ویرایش نکنید =====
// این فایل با «npm run gen:curated» از پوشه‌ی Flashcards/ ساخته می‌شود.
// منبع: ${mode} + مایندمپ‌های پوشه‌ی mindmaps/
// ${packs.length} پک · ${stats.cards} کارت · ${stats.linked1 + stats.linked2} کارت دارای مایندمپ مرتبط · ${stats.mcqReady ?? 0} سؤال چهارگزینه‌ای آماده
// قالب هر کارت: {f,b,k?:"mcq"|"cloze",m?:[src,title][],h?:highlights[]}

export interface GeneratedCard {
  /** روی کارت (سوال/جمله) */
  f: string;
  /** پشت کارت (پاسخ) */
  b: string;
  /** قالب پیشنهادی نمایش بر اساس محتوا: سوال مستقیم ← mcq، جمله خبری ← cloze */
  k?: "mcq" | "cloze";
  /** تصاویر مایندمپ/فلوچارت مرتبطِ دقیق همین کارت: [مسیر تحت public/, عنوان] */
  m?: [string, string][];
  /** عبارت‌های کلیدیِ مشخص‌شده در منبع (برای هایلایت) */
  h?: string[];
  /** گزینه‌های چهارگزینه‌ایِ ازپیش‌ساخته: o = هر ۴ گزینه، c = شاخص پاسخ درست */
  q?: { o: string[]; c: number };
}

export interface GeneratedPack {
  id: string;
  /** sampleId مبحث کاتالوگ برای وصل‌شدن به مبحث کاربر (پک مستقل = undefined) */
  topicSampleId?: string;
  subjectKey: string;
  subjectName: string;
  topicName: string;
  cards: GeneratedCard[];
}

export const GENERATED_PACKS: GeneratedPack[] = [
`;
  for (const p of packs) {
    out += `  {\n    id: ${esc(p.id)},\n`;
    if (p.topicSampleId) out += `    topicSampleId: ${esc(p.topicSampleId)},\n`;
    out += `    subjectKey: ${esc(p.subjectKey)},\n    subjectName: ${esc(p.subjectName)},\n    topicName: ${esc(p.topicName)},\n    cards: [\n`;
    for (const c of p.cards) {
      out += `      { f: ${esc(c.f)}, b: ${esc(c.b)}`;
      if (c.k) out += `, k: ${esc(c.k)}`;
      if (c.m) out += `, m: ${JSON.stringify(c.m)}`;
      if (c.h) out += `, h: ${JSON.stringify(c.h)}`;
      if (c.q) out += `, q: ${JSON.stringify(c.q)}`;
      out += ` },\n`;
    }
    out += `    ],\n  },\n`;
  }
  out += "];\n";
  writeFileSync(OUT, out, "utf8");

  const mapped = packs.filter((p) => p.topicSampleId).length;
  console.log(`\n✅ ${packs.length} پک · ${stats.cards} کارت (${mapped} پک وصل‌شده به مبحث، ${packs.length - mapped} مستقل)`);
  console.log(`🎯 قالب‌ها: چهارگزینه‌ای ${stats.kinds.mcq} · جاخالی ${stats.kinds.cloze} · کلاسیک ${stats.kinds.classic ?? 0}`);
  console.log(`🅰 گزینه‌های چهارگزینه‌ای آماده: ${stats.mcqReady} از ${stats.mcqAttempted} کارت چهارگزینه‌ای`);
  console.log(`🔗 مایندمپ: بدون تصویر ${stats.linked0} · یک تصویر ${stats.linked1} · دو تصویر ${stats.linked2}`);
  console.log(`🧹 تکراری حذف‌شده: درون‌پک ${stats.dupInPack} · سراسری ${stats.dupGlobal}`);
  const standalone = packs.filter((p) => !p.topicSampleId);
  if (standalone.length) console.log("پک‌های مستقل:", standalone.map((p) => `${p.subjectName} › ${p.topicName}`).join(" | "));
}

await main();
