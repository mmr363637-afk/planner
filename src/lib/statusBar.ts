// ===== نوار وضعیت گوشی (Capacitor StatusBar) =====
// مشکل گزارش‌شده: با viewport-fit=cover محتوای هدر زیر ساعت/باتری گوشی می‌رفت.
// CSS با safe-area-inset-top آن را حل می‌کند؛ این ماژول مکملش است: هم‌رنگ کردن
// پس‌زمینه و آیکون‌های نوار وضعیت با تم فعال اپ تا خوانا و یکدست دیده شود.
// در وب هیچ اتفاقی نمی‌افتد.

import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";

/** هم‌گام‌سازی رنگ/سبک نوار وضعیت با تم فعلی (تیره/روشن). */
export async function syncStatusBarTheme(dark: boolean): Promise<void> {
  try {
    if (!Capacitor.isNativePlatform()) return;
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: dark ? "#05070f" : "#f6f7fb" });
  } catch {
    /* نبود پلاگین/پلتفرم — CSS safe-area به‌تنهایی هم کار می‌کند */
  }
}
