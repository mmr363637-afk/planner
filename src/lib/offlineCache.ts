// ===== کش آفلاین محتوا (Cache Storage) =====
// کتابخانهٔ درسنامه/اسکچ‌نوت/آزمایشگاه از مخزن جدا (DATA روی GitHub Pages) می‌خواند و
// بانک سؤال هم می‌تواند آنلاین باشد. برای اینکه «دومین بازدید» واقعاً آفلاین کار کند،
// پاسخ‌های موفق در Cache Storage نگه داشته می‌شوند:
//  - network-first: اول شبکه، خطا → کش (برای مانیفست‌ها و شاردهای بانک که ممکن است به‌روز شوند)
//  - cache-first: اول کش (برای تصویرهای مایندمپ که تغییر نمی‌کنند)
// در محیط‌هایی بدون Cache API (تست/مرورگر قدیمی) دقیقاً مثل fetch معمولی رفتار می‌کند.

const CACHE_NAME = "sp-content-v1";

export type OfflineCacheMode = "cache-first" | "network-first";

function cacheStorage(): CacheStorage | undefined {
  try {
    return typeof caches !== "undefined" ? caches : undefined;
  } catch {
    return undefined;
  }
}

async function openCache(): Promise<Cache | undefined> {
  const cs = cacheStorage();
  if (!cs) return undefined;
  try {
    return await cs.open(CACHE_NAME);
  } catch {
    return undefined;
  }
}

/**
 * fetch با لایهٔ کش آفلاین. فقط GET‌های موفق (200) کش می‌شوند و خطای کش هرگز
 * مسیر اصلی را خراب نمی‌کند.
 */
export async function fetchWithOfflineCache(
  url: string,
  mode: OfflineCacheMode = "network-first",
  signal?: AbortSignal,
): Promise<Response> {
  const cache = await openCache();
  if (!cache) return fetch(url, { signal });

  const cached = async (): Promise<Response | undefined> => {
    try {
      return await cache.match(url, { ignoreVary: true });
    } catch {
      return undefined;
    }
  };
  const store = async (res: Response): Promise<Response> => {
    if (res.ok) {
      try {
        await cache.put(url, res.clone());
      } catch {
        /* سهمیهٔ کش پر است؛ اشکالی ندارد */
      }
    }
    return res;
  };

  if (mode === "cache-first") {
    const hit = await cached();
    if (hit) return hit;
    return store(await fetch(url, { signal }));
  }

  // network-first با پس‌افت آفلاین به کشِ نسخهٔ قبلی
  try {
    return await store(await fetch(url, { signal }));
  } catch (e) {
    const hit = await cached();
    if (hit) return hit;
    throw e;
  }
}
