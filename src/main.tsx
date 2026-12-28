import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { applyAccentColor } from "./lib/accent";
import { installAppHealthGuards } from "./lib/appHealth";
import { installPersistFlush } from "./lib/persist";
import { isNativeShell } from "./lib/notify";

installAppHealthGuards();
installPersistFlush();

// قبل از اولین رندر، رنگ اصلی ذخیره‌شده را اعمال کن تا هنگام بازکردن اپ پرش رنگی نداشته باشیم.
// عمداً با regex (نه JSON.parse کامل) تا روی دیتای حجیم، بوت کند نشود.
try {
  const raw = localStorage.getItem("study-planner-v1");
  const m = raw?.match(/"accentColor"\s*:\s*"([^"]+)"/);
  if (m?.[1]) applyAccentColor(m[1]);
} catch {
  /* دسترسی به localStorage ممکن نیست؛ رنگ پیش‌فرض می‌ماند */
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// اسپلش بوت (#boot-splash) را React با mount خودش کنار می‌زند؛ این فقط کمربند ایمنی است:
// فقط وقتی پاکش می‌کنیم که اپ واقعاً رندر شده باشد تا هیچ‌وقت صفحه‌ی سفید نبینیم.
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    const root = document.getElementById("root");
    const splash = document.getElementById("boot-splash");
    if (splash && root && root.childElementCount > 1) splash.remove();
  }),
);

// اپ بسته‌بندی‌شده (اندروید/EXE): کد داخل باینری است و همیشه محلی اجرا می‌شود.
// سرویس‌ورکر این‌جا لازم نیست و بودنش پیامِ «نسخه‌ی جدید/به‌روز کنید» می‌داد؛
// اگر نسخه‌های قدیمی SW ثبت کرده بودند، همین‌جا بی‌سروصدا پاکش می‌کنیم تا
// کشِ کهنه‌ی وب‌ویو بعد از آپدیتِ APK صفحه را قدیمی نگه ندارد.
if (isNativeShell()) {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => regs.forEach((r) => void r.unregister()))
      .catch(() => undefined);
  }
  if (typeof caches !== "undefined") {
    caches
      .keys()
      .then((keys) => keys.forEach((k) => void caches.delete(k)))
      .catch(() => undefined);
  }
} else if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  // Offline-first (فقط وب/PWA): register the service worker (best-effort).
  // The URL is resolved against the document, never root-absolute, so it also works when the
  // app is served from a sub-path such as https://user.github.io/repo/.
  window.addEventListener("load", () => {
    const swUrl = new URL("sw.js", document.baseURI).href;
    navigator.serviceWorker.register(swUrl).catch(() => {
      /* offline caching unavailable in this environment */
    });
  });
}
