#!/usr/bin/env node
// فعال‌سازیِ workflow ساختِ APK با Capacitor: کپیِ قالب به .github/workflows/
//
//   npm run android:cap:install-workflow
//
// چرا لازم است؟ GitHub فقط فایل‌های داخلِ .github/workflows/ را اجرا می‌کند و
// push به آن مسیر مجوزِ «Workflows» می‌خواهد؛ پس نسخهٔ کامل در
// scripts/capacitor/android-capacitor.yml نگه داشته می‌شود (همان الگوی TWA).

import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = join(ROOT, "scripts", "capacitor", "android-capacitor.yml");
const targetDir = join(ROOT, ".github", "workflows");
const target = join(targetDir, "android-capacitor.yml");

if (!existsSync(source)) {
  console.error(`✖ قالبِ workflow پیدا نشد: ${source}`);
  process.exit(1);
}

mkdirSync(targetDir, { recursive: true });

if (existsSync(target) && readFileSync(target, "utf8") === readFileSync(source, "utf8")) {
  console.log("✔ از قبل نصب و هم‌گام است: .github/workflows/android-capacitor.yml");
  process.exit(0);
}

copyFileSync(source, target);
console.log("✔ کپی شد: scripts/capacitor/android-capacitor.yml → .github/workflows/android-capacitor.yml");
console.log(`
قدمِ بعد (push باید با حسابی انجام شود که مجوزِ «Workflows» دارد):

  git add .github/workflows/android-capacitor.yml
  git commit -m "اندروید: فعال‌سازی workflow ساختِ APK (Capacitor)"
  git push

سپس در GitHub: تبِ Actions → «Build Android APK (Capacitor)» → Run workflow
(یا بدونِ رابط: gh workflow run android-capacitor.yml)
`);
