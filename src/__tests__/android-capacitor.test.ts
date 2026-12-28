import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * نگهبانِ پروژهٔ اندروید (Capacitor — اپِ کاملِ داخلِ گوشی).
 *
 * برخلافِ TWA که فقط میان‌بری به سایت بود، این پروژه کلِ وب‌اپ را داخلِ APK
 * بسته‌بندی می‌کند؛ اگر شناسه، webDir یا نسخهٔ گریدل با package.json جدا شود،
 * APK اشتباه ساخته می‌شود یا اندروید اجازهٔ آپدیتِ نسخهٔ نصب‌شده را نمی‌دهد.
 *
 * رفعِ خطای نسخه:  npm run android:cap:sync-version
 */

const APP_ID = "ir.mahdimr.planner";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
const config = JSON.parse(readFileSync("capacitor.config.json", "utf8")) as Record<string, any>;
const gradle = readFileSync("android/app/build.gradle", "utf8");

describe("پروژهٔ اندروید (Capacitor) — هم‌گام با اپ وب", () => {
  it("شناسهٔ اپ همان شناسهٔ مستندشده است و در گریدل هم آمده", () => {
    expect(config.appId).toBe(APP_ID);
    expect(config.appName).toBeTruthy();
    expect(gradle).toContain(`applicationId "${APP_ID}"`);
    expect(gradle).toContain(`namespace = "${APP_ID}"`);
  });

  it("وب داخلِ APK بسته‌بندی می‌شود (webDir همان خروجیِ build است)", () => {
    expect(config.webDir).toBe("docs");
    // خروجیِ sync (کپیِ ~۸۳MB وب) نباید وارد git شود؛ در CI از build تازه ساخته می‌شود
    const androidGitignore = readFileSync("android/.gitignore", "utf8");
    expect(androidGitignore).toContain("app/src/main/assets/public");
  });

  it("نسخهٔ اندروید با package.json و فرمولِ versionCode یکی است", () => {
    const [major, minor, patch] = pkg.version.split(".").map(Number);
    const code = major * 10000 + minor * 100 + patch;
    expect(code).toBeGreaterThan(0);
    expect(gradle).toContain(`versionName "${pkg.version}"`);
    expect(gradle).toContain(`versionCode ${code}`);
    // versionCode باید با هر نسخه بزرگ‌تر شود تا اندروید آپدیت را بپذیرد
  });

  it("پروژهٔ بومی کامل است: مانیفست، اکتیویتی و سازوکارِ امضای release", () => {
    expect(existsSync(join("android", "app", "src", "main", "AndroidManifest.xml"))).toBe(true);
    expect(
      existsSync(join("android", "app", "src", "main", "java", "ir", "mahdimr", "planner", "MainActivity.java")),
    ).toBe(true);
    expect(gradle).toContain("keystore.properties");
    expect(gradle).toContain("signingConfigs.release");
  });
});
