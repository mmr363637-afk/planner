#!/usr/bin/env node
// هم‌گام‌سازی نسخهٔ اندروید (Capacitor) با package.json
//
//   npm run android:cap:sync-version            # نسخه از package.json
//   npm run android:cap:sync-version -- --version 1.30.0
//
// فرمول versionCode همان قراردادِ قبلی پروژه است: major*10000 + minor*100 + patch
// (در scripts/twa/shared.mjs). بدونِ هم‌گام‌سازی، اندروید نسخهٔ جدید را روی نسخهٔ
// نصب‌شده نمی‌پذیرد یا آپدیت را تشخیص نمی‌دهد.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fail, ok, parseArgs, versionCodeFromVersion } from "../twa/shared.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = parseArgs();

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const version = String(args.version ?? pkg.version).trim().replace(/^v/i, "");
const code = versionCodeFromVersion(version);

const gradlePath = join(ROOT, "android", "app", "build.gradle");
let gradle = readFileSync(gradlePath, "utf8");

if (!/versionCode\s+\d+/.test(gradle) || !/versionName\s+"[^"]*"/.test(gradle)) {
  fail(`versionCode/versionName در ${gradlePath} پیدا نشد؛ قالبِ فایل عوض شده است.`);
}

gradle = gradle
  .replace(/versionCode\s+\d+/, `versionCode ${code}`)
  .replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);

writeFileSync(gradlePath, gradle);
ok(`نسخهٔ اندروید هم‌گام شد: versionName=${version} versionCode=${code}`);
