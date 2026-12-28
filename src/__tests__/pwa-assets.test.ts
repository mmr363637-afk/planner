import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * فایل‌های PWA که مستقیماً از public/ سرو می‌شوند و توسط Vite بررسی نمی‌شوند.
 * یک بار public/sw.js در اثر یک merge بد به JavaScript نامعتبر تبدیل شد و چون خطای
 * ثبتِ سرویس‌ورکر بی‌صدا catch می‌شود، هیچ‌کس متوجه نشد که حالت آفلاین از کار افتاده است.
 */
describe("فایل‌های PWA", () => {
  const sw = readFileSync("public/sw.js", "utf8");

  it("public/sw.js باید JavaScript معتبر و قابل parse باشد", () => {
    expect(sw.length).toBeGreaterThan(200);
    expect(() => new Function(sw)).not.toThrow();
  });

  it("سرویس‌ورکر هیچ مسیر مطلقِ ریشه ندارد (اپ زیر یک زیرمسیر سرو می‌شود)", () => {
    expect(sw).not.toMatch(/["'`]\//);
    expect(sw).toContain("registration.scope");
  });

  it("نسخهٔ کشِ سرویس‌ورکر ریشه با فایل منتشرشونده یکسان است", () => {
    expect(readFileSync("sw.js", "utf8")).toBe(sw);
    expect(readFileSync("docs/sw.js", "utf8")).toBe(sw);
    // هر build جدید باید نسخهٔ کش را بالا ببرد، وگرنه کش‌های قدیمی پاک نمی‌شوند.
    expect(sw).toContain('const CACHE = "study-planner-v43"');
    expect(sw).toContain('precache-manifest.json'); // چانک‌های صفحه‌های lazy برای آفلاین
    // صفحهٔ اپ باید «شبکه‌اول» باشد تا فیچرهای تازه بدون پاک‌کردن کش دیده شوند.
    expect(sw).toMatch(/request\.mode === "navigate"/);
  });

  it("نسخه‌های ریشهٔ منیفست/آیکون‌ها با public/ یکی است (فقط کپیِ دست‌رسِ محلی)", () => {
    // یک بار منیفست ریشه نسخهٔ قدیمی بود و کسی همان را ویرایش کرد؛ انتشار از public/ می‌آید.
    for (const file of ["manifest.webmanifest", "icon.svg", "icon-512.png"]) {
      expect(readFileSync(file, "utf8")).toBe(
        readFileSync(`public/${file}`, "utf8"),
      );
    }
  });

  it("منیفست و آیکون‌ها در public/ وجود دارند", () => {
    const manifest = JSON.parse(
      readFileSync("public/manifest.webmanifest", "utf8"),
    );
    expect(manifest.dir).toBe("rtl");
    expect(manifest.lang).toBe("fa");
    expect(readFileSync("public/icon.svg", "utf8")).toContain("<svg");
  });
  it("ویدیوهای راهنما از کش با Rangeِ درست (206) سرو می‌شوند تا آفلاین پخش شوند", () => {
    expect(sw).toContain("Content-Range");
    expect(sw).toContain("Accept-Ranges");
    expect(sw).toContain("206");
    // پاسخِ ناقصِ 206 هرگز نباید به‌عنوان فایلِ کامل کش شود
    expect(sw).toContain("fresh.status !== 200");
  });

  it("مسیرهای کوتاهِ تولید صفحه‌ی ریدایرکتِ ثابت دارند (GitHub Pages برایشان 404 نمی‌دهد)", () => {
    for (const [name, target] of [["simulator", "simulator"], ["sim", "simulator"], ["exambank", "exambank"], ["guide", "guide"]] as const) {
      const html = readFileSync(`public/${name}/index.html`, "utf8");
      expect(html).toContain(`?open=${target}`);
      expect(readFileSync(`docs/${name}/index.html`, "utf8")).toBe(html);
    }
  });

  it("آیکون adaptive اندروید به foreground استاندارد اشاره می‌کند و فایل‌هایش وجود دارند", () => {
    const xml = readFileSync("android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml", "utf8");
    expect(xml).toContain("@mipmap/ic_launcher_foreground");
    expect(xml).toContain("@color/ic_launcher_background");
    for (const d of ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"]) {
      expect(readFileSync(`android/app/src/main/res/mipmap-${d}/ic_launcher_foreground.png`).length).toBeGreaterThan(1000);
      expect(readFileSync(`android/app/src/main/res/mipmap-${d}/ic_launcher.png`).length).toBeGreaterThan(1000);
    }
  });

  it("ships both OCR languages and local workers in the production build", () => {
    for (const lang of ["fas", "eng"]) {
      const model = readFileSync(
        `docs/assets/ocr-models-1.0.0/${lang}.traineddata.gz`,
      );
      expect([...model.subarray(0, 2)]).toEqual([31, 139]);
      expect(model.length).toBeGreaterThan(100_000);
    }
    const assets = readdirSync("docs/assets");
    expect(assets.some((n) => n.startsWith("sourceOcr.worker-"))).toBe(true);
    expect(assets.some((n) => n.startsWith("tesseract-core-lstm.wasm-"))).toBe(
      true,
    );
    expect(assets.some((n) => n.startsWith("worker.min-"))).toBe(true);
  });
});
