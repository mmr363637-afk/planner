import { afterEach, describe, expect, it, vi } from "vitest";
import { isNativeApp, stableNotificationId } from "../notify";
import { fetchWithOfflineCache } from "../offlineCache";

/**
 * نگهبان مسیرهای بومی/آفلاین تازه:
 * - آی‌دی اعلان بومی باید از روی کلید پایدار و در بازهٔ مجاز اندروید (int32 مثبت) باشد
 *   تا زمان‌بندی و لغو نسخه‌های قبلی دقیق کار کند.
 * - کش آفلاین: پاسخ موفق ذخیره می‌شود و در حالت آفلاین از کش برمی‌گردد.
 */

class FakeCache {
  store = new Map<string, Response>();
  async match(req: RequestInfo | URL): Promise<Response | undefined> {
    const hit = this.store.get(String(req));
    return hit ? hit.clone() : undefined;
  }
  async put(req: RequestInfo | URL, res: Response): Promise<void> {
    this.store.set(String(req), res.clone());
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("stableNotificationId", () => {
  it("برای یک کلید همیشه یک آی‌دی می‌دهد و بین کلیدها فرق دارد", () => {
    expect(stableNotificationId("digest-2026-01-01")).toBe(stableNotificationId("digest-2026-01-01"));
    expect(stableNotificationId("digest-2026-01-01")).not.toBe(stableNotificationId("digest-2026-01-02"));
    expect(stableNotificationId("exam-tmr-42-2026-02-01")).not.toBe(stableNotificationId("exam-1h-42-2026-02-01"));
  });

  it("داخل بازهٔ مجاز آی‌دی اندروید (مثبت و کوچک‌تر از ۲^۳۱) می‌ماند", () => {
    for (const key of ["a", "plan", "exam-today-7-2026-03-01", "🔔".repeat(20)]) {
      const id = stableNotificationId(key);
      expect(id).toBeGreaterThan(0);
      expect(id).toBeLessThan(2 ** 31);
    }
  });
});

describe("محیط وب در تست", () => {
  it("isNativeApp در محیط تست false است تا مسیر وب دست‌نخورده بماند", () => {
    expect(isNativeApp()).toBe(false);
  });
});

describe("fetchWithOfflineCache", () => {
  it("network-first: پاسخ موفق کش می‌شود و در آفلاین از کش برمی‌گردد", async () => {
    const fake = new FakeCache();
    vi.stubGlobal("caches", { open: async () => fake });
    const okFetch = vi.fn(async () => new Response("v1", { status: 200 }));
    vi.stubGlobal("fetch", okFetch);

    const first = await fetchWithOfflineCache("https://example.test/manifest.json", "network-first");
    expect(await first.text()).toBe("v1");
    expect(okFetch).toHaveBeenCalledTimes(1);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const second = await fetchWithOfflineCache("https://example.test/manifest.json", "network-first");
    expect(await second.text()).toBe("v1");
  });

  it("cache-first: بار دوم بدون شبکه از کش می‌خواند", async () => {
    const fake = new FakeCache();
    vi.stubGlobal("caches", { open: async () => fake });
    const okFetch = vi.fn(async () => new Response("img", { status: 200 }));
    vi.stubGlobal("fetch", okFetch);

    expect(await (await fetchWithOfflineCache("https://example.test/a.webp", "cache-first")).text()).toBe("img");
    expect(await (await fetchWithOfflineCache("https://example.test/a.webp", "cache-first")).text()).toBe("img");
    expect(okFetch).toHaveBeenCalledTimes(1);
  });
});
