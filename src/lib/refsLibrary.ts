// ===== 📑 مراجع دوزبانه — خواندنِ `refs/manifest.json` از مخزنِ DATA =====
//
// مخزن فهرست را در `content/refs/manifest.json` می‌سازد (schema: medx-refs/1) و روی
// آدرسِ کتابخانه (`<base>/refs/manifest.json`) منتشر می‌کند. متنِ هر مرجع در
// `<base>/refs/<slug>.html` است. اپ فقط فهرست را می‌خواند؛ متن کتاب‌ها ذخیره نمی‌شود.
// نمونه‌های `_` (مثل `_example`) آموزشی‌اند و در فهرست نشان داده نمی‌شوند.

import { loadHubManifest } from "./contentHub";
import { REFS_CACHE_KEY, cleanText, libraryUrl, toInt } from "./libraryRepo";

export interface RefEntry {
  slug: string;
  /** مسیرِ نسبی به پایهٔ کتابخانه، مثل `refs/harrison-ch001.html` */
  path: string;
  titleFa: string;
  titleEn: string;
  /** مثل «Harrison's … · ویراست 22 · ۲۰۲۵ · فصل ۱» */
  sourceLine: string;
  subject: string;
  /** `licensed` | `private` | … — فقط برای نمایش؛ نمونه‌ها حذف می‌شوند */
  rights: string;
  pairs: number;
  figures: number;
  /** درصدِ بندهای ترجمه‌شده (۰–۱۰۰) */
  coverage: number;
}

export interface RefsManifest {
  updatedAt: string;
  refs: RefEntry[];
}

export type RefsLoad = import("./contentHub").HubLoad<RefsManifest>;

/** مانیفستِ مراجع؛ اگر هیچ مرجع واقعی‌ای نبود، null */
export function normalizeRefsManifest(raw: unknown): RefsManifest | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.refs)) return null;

  const refs: RefEntry[] = [];
  const seen = new Set<string>();
  for (const item of r.refs as unknown[]) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const slug = cleanText(o.slug, 120);
    // نمونه‌ها (`_example`…) و بی‌نشان‌ها کنار گذاشته می‌شوند
    if (!slug || slug.startsWith("_") || seen.has(slug)) continue;
    const path = cleanText(o.path, 300).replace(/^\/+/, "");
    if (!path) continue;
    seen.add(slug);
    refs.push({
      slug,
      path,
      titleFa: cleanText(o.title_fa, 240) || slug,
      titleEn: cleanText(o.title_en, 240),
      sourceLine: cleanText(o.source_line, 240),
      subject: cleanText(o.subject, 60) || "general",
      rights: cleanText(o.rights, 20) || "licensed",
      pairs: toInt(o.pairs),
      figures: toInt(o.figures),
      coverage: Math.min(100, toInt(o.coverage)),
    });
  }
  if (refs.length === 0) return null;
  return { updatedAt: cleanText(r.updatedAt, 20), refs };
}

let refsMemory: RefsLoad | null = null;

/** خواندنِ فهرستِ مراجع (کشِ حافظه ← کشِ تازه ← شبکه ← کشِ کهنه در حالتِ آفلاین) */
export function loadRefsManifest(opts: { force?: boolean; timeoutMs?: number } = {}): Promise<RefsLoad> {
  return loadHubManifest(
    "refs/manifest.json",
    REFS_CACHE_KEY,
    normalizeRefsManifest,
    () => refsMemory,
    (v) => {
      refsMemory = v;
    },
    opts,
  );
}

export function clearRefsMemory(): void {
  refsMemory = null;
}

/** آدرسِ کاملِ متنِ یک مرجع در مخزن */
export function refUrl(entry: Pick<RefEntry, "path">, base?: string): string {
  return libraryUrl(entry.path, base);
}
