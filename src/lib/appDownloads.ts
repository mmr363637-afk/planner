// ===== لینک دانلود مستقیم آخرین نسخه‌های اپ از GitHub Release =====
// در وب‌اپ (تنظیمات ← کارت نصب) لینک مستقیم APK اندروید و EXE ویندوز نشان داده می‌شود
// تا کاربر برای دانلود لازم نباشد صفحه‌ی Releaseها را بگردد. آخرین پاسخ کش می‌شود
// تا آفلاین هم لینک‌ها در دسترس باشند (کش فقط یک URL است، نه خودِ فایل).

import { toFa } from "./jalali";

export interface DownloadAsset {
  url: string;
  name: string;
  size: number;
}

export interface AppDownloadInfo {
  version: string;
  publishedAt: string | null;
  apk: DownloadAsset | null;
  exe: DownloadAsset | null;
  aab: DownloadAsset | null;
  pageUrl: string | null;
  fetchedAt: number;
}

export const RELEASES_PAGE_URL = "https://github.com/mmr363637-afk/planner/releases/latest";
const LATEST_API_URL = "https://api.github.com/repos/mmr363637-afk/planner/releases/latest";
const CACHE_KEY = "sp-app-downloads-v1";

interface GhAsset {
  name?: unknown;
  size?: unknown;
  browser_download_url?: unknown;
}

function toAsset(a: GhAsset): DownloadAsset | null {
  const name = typeof a.name === "string" ? a.name : "";
  const url = typeof a.browser_download_url === "string" ? a.browser_download_url : "";
  if (!name || !url.startsWith("https://")) return null;
  return { name, url, size: typeof a.size === "number" && Number.isFinite(a.size) ? a.size : 0 };
}

/** تبدیل پاسخ API گیت‌هاب به اطلاعات دانلود — خالص و تست‌پذیر */
export function parseLatestRelease(json: unknown): AppDownloadInfo | null {
  if (!json || typeof json !== "object") return null;
  const rel = json as { tag_name?: unknown; published_at?: unknown; html_url?: unknown; assets?: unknown };
  const tag = typeof rel.tag_name === "string" ? rel.tag_name.trim() : "";
  if (!tag) return null;
  const assets = (Array.isArray(rel.assets) ? rel.assets : []).map((a) => toAsset(a as GhAsset)).filter(Boolean) as DownloadAsset[];
  const bySuffix = (suffix: string) => assets.find((a) => a.name.toLowerCase().endsWith(suffix)) ?? null;
  const exeCandidates = assets.filter((a) => a.name.toLowerCase().endsWith(".exe"));
  const exe = exeCandidates.find((a) => a.name.toLowerCase().includes("portable")) ?? exeCandidates[0] ?? null;
  return {
    version: tag.replace(/^v/i, ""),
    publishedAt: typeof rel.published_at === "string" ? rel.published_at : null,
    apk: bySuffix(".apk"),
    exe,
    aab: bySuffix(".aab"),
    pageUrl: typeof rel.html_url === "string" && rel.html_url.startsWith("https://") ? rel.html_url : RELEASES_PAGE_URL,
    fetchedAt: Date.now(),
  };
}

export function loadCachedDownloads(): AppDownloadInfo | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppDownloadInfo;
    if (!parsed || typeof parsed !== "object" || typeof parsed.version !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

function cacheDownloads(info: AppDownloadInfo): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(info));
  } catch {
    /* حالت ناشناس/پر: بی‌سروصدا رد شو */
  }
}

/** سقف انتظار برای API گیت‌هاب — روی شبکه‌ی فیلترشده نباید صفحه‌ی تنظیمات هنگ کند */
const FETCH_TIMEOUT_MS = 8_000;

/** تازه‌ترین Release را می‌گیرد و کش می‌کند؛ خطای شبکه → کش قبلی (اگر بود) وگرنه پرتاب خطا */
export async function fetchLatestDownloads(signal?: AbortSignal): Promise<AppDownloadInfo> {
  const ctrl = new AbortController();
  const forwardAbort = () => ctrl.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) ctrl.abort(signal.reason);
    else signal.addEventListener("abort", forwardAbort, { once: true });
  }
  const timer = setTimeout(() => ctrl.abort(new Error("timeout")), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(LATEST_API_URL, {
      headers: { Accept: "application/vnd.github+json" },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`github api ${res.status}`);
    const info = parseLatestRelease(await res.json());
    if (!info) throw new Error("پاسخ گیت‌هاب نامعتبر بود");
    cacheDownloads(info);
    return info;
  } catch (e) {
    const cached = loadCachedDownloads();
    if (cached) return cached;
    throw e instanceof Error ? e : new Error("دریافت لینک دانلود ناموفق بود");
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", forwardAbort);
  }
}

/** «۷۶٫۷ مگابایت» */
export function formatDownloadSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  const text = mb >= 10 ? mb.toFixed(0) : mb.toFixed(1);
  return `${toFa(text)} مگابایت`;
}
