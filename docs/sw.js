// v21: planner 1.21 — پاسخنامهٔ اختیاریِ AI، خروجی Anki سؤال‌ها، اولویت و چیدن دستیِ
//      روزهای برنامه، ثبت مرور بعد از جلسه و نشانگر مناسبت‌ها؛ کش تازه.
// v20: planner 1.20 — آزمون فلش‌کارت، بستهٔ اشتراک، بانک سؤال، ویرایش برنامه، مناسبت‌ها
//      و تولد؛ کش تازه.
// v19: planner 1.19 — «بادچیم» و «کاسه تبتی» واقعاً صدا دارند، چند صدا (شومینه/پنکه/
//      هواپیما/فضا) و «ساعت» که بی‌صدا مانده بودند درست شدند، میکسر فقط صداهای روشن
//      را می‌سازد، تم‌های آمادهٔ پس‌زمینه، قالب‌های سرویس‌های رایگانِ دستیار و
//      انتخابِ تعداد کارت (۱۲/۲۵/۵۰) آمدند. کش تازه.
// v17: planner 1.17 — دستیار سراسری با زمینهٔ اختیاری و پنل گفت‌وگوی تنبل؛ کش تازه برای چانک‌های جدید.
// v16: planner 1.16 — تم‌های مناسبتی حالا رنگِ کلِ اپ را عوض می‌کنند (نه فقط بنر و
//      چند ذره‌ی ریز)، PDF/چاپِ «روز من» سربرگ و آمار دارد و نمای هفته دیگر در کاغذ
//      قطع نمی‌شود، و باگِ «یخ‌زدگیِ Streak هیچ‌وقت مصرف نمی‌شد» رفع شده است.
// v15: planner 1.15 — جلسه‌ی خالی فلش‌کارت دیگر «۰ کارت مرور شد» نمی‌گوید و کارت‌های
//      منتخب با «افزودن همه» یک‌جا به کارت‌های کاربر اضافه می‌شوند.
// v14: planner 1.14 — «روز من» (تایم‌لاین و نمای هفتگی)؛ کش تازه برای چانک‌های جدید.
// v13: planner 1.13 — اصلاح منطق واریز مطالعه/مرور (مرور فقط با مرور جلو می‌رود).
// v12: کش اولیه‌ی چانک‌های برنامه تا صفحه‌های تنبل (از جمله آمار) بدون اینترنت هم باز شوند.
// v11: planner 1.9 — Web Push (اعلان واقعی وقتی اپ بسته است) + همان استراتژی v10.
// v10: planner 1.8 — decision tools, source notebook and safe storage.
// Offline-first service worker scoped to the app's deployed path (for example /planner/).
// v9: «آپدیتِ امن» — ریشه‌ی باگِ «بعد از آپدیت همه‌چیز شکست».
//  - قبلاً بلافاصله هنگام activate همه‌ی کش‌های قدیمی پاک می‌شد؛ درحالی‌که تبِ بازِ
//    کاربر هنوز JS قدیمی را اجرا می‌کرد و با اولین کلیکِ lazy دنبال چانکِ پاک‌شده
//    می‌گشت → کرشِ بخش‌ها. حالا اول claim می‌کنیم (اپ با شنیدن controllerchange خودش
//    را رفرش می‌کند — lib/appHealth) و پاک‌سازی کش قدیمی با تأخیر انجام می‌شود.
// v8: ناوبری «کش-اول + به‌روزرسانی در پس‌زمینه» (باز شدن آنی روی گوشی) و بیلد چانک‌دار.
// v24: پوستهٔ ۱٫۲۴ — کارتِ «📚 محتوای آمادهٔ مطالعه» در صفحهٔ اول، بانکِ ۱۷٬۹۳۶ سؤالی
//      و کتابخانهٔ درسنامه‌ها. (شاردهای /qbank/ عمداً هیچ‌وقت کشِ سرویس‌ورکر نمی‌شوند.)
// v25: پوستهٔ ۱٫۲۵ — منوی ☰، جست‌وجوی مبحث در فلش‌کارت‌ها، کتابخانهٔ درسنامه‌ی سبک‌تر
//      و 🎬 ویدیوهای راهنما در /guide/ (کشِ «فقط بعد از یک‌بار دیدن»، نه پیش‌دانلود).
//      + لینکِ مستقیمِ پنجره‌ها: ?open=simulator|exambank|guide|… (تبِ مقصد خودکار).
// v26: ۱٫۲۶٫۱ — رفعِ «تمِ بانک سؤال با اپ فرق دارد» (پالتِ تم + color-scheme + پس‌زمینه).
// v27: ۱٫۲۷٫۰ — اسکچ‌نوت و آزمایشگاهِ تعاملی.
// v28: ۱٫۲۷٫۱ — رفعِ بیرون‌زدگیِ صفحهٔ «دروس من» روی گوشی (هدر + ردیفِ مباحث).
// v37: planner 1.30.0 — بازطراحی سینمایی، اعلان بومی Capacitor و کش آفلاین محتوا؛ کش تازه.
// v36: planner 1.29.0 — پایلوت HTML پنومونی + پوشش کامل لینک مایندمپ‌ها؛ کش تازه.
// v35: planner 1.28.4 — پنومونی (۱۳۱) از فصل هم‌موضوع ۱۵۱ لینک می‌گیرد؛ کش تازه.
// v34: planner 1.28.3 — resolve مایندمپ در خودِ جلسه + آموزش داخل اپ؛ کش تازه.
// v33: planner 1.28.2 — تکمیل خودکار مایندمپ/گزینه روی کارت‌های منتخبِ قبلاً واردشده؛ کش تازه.
// v32: planner 1.28.1 — گزینه‌های چهارگزینه‌ایِ ازپیش‌ساختهٔ فلش‌کارت‌ها؛ کش تازه.
// v31: planner 1.28.0 — مجموعهٔ تازهٔ Flashcards/ با مایندمپ‌های مرتبط؛ تصاویر
//      /mindmaps/ عمداً هیچ‌وقت در کشِ سرویس‌ورکر نمی‌مانند (فقط با درخواست کاربر لود
//      و با رفتن به کارت بعد از حافظهٔ موقت آزاد می‌شوند — مثل /qbank/).
const CACHE = "study-planner-v41";
const BASE = self.registration.scope;
const appUrl = (path = "") => new URL(path, BASE).href;
const CORE = [
  appUrl(),
  appUrl("index.html"),
  appUrl("manifest.webmanifest"),
  appUrl("icon.svg"),
  // فونت خود-میزبان: با اولین نصب کش می‌شود تا آفلاین هم وزیرمتن داشته باشیم
  appUrl("fonts/Vazirmatn-Regular.woff2"),
  appUrl("fonts/Vazirmatn-Medium.woff2"),
  appUrl("fonts/Vazirmatn-Bold.woff2"),
  appUrl("fonts/Vazirmatn-ExtraBold.woff2"),
  appUrl("fonts/Vazirmatn-Black.woff2"),
];

// پیام از اپ: فعال‌سازی بی‌درنگِ نسخه‌ی تازه (بعد از تپ روی بنر «به‌روزرسانی»)
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

async function precacheOfflineUi(cache) {
  try {
    const response = await fetch(appUrl("precache-manifest.json"), { cache: "no-cache" });
    if (!response.ok) return; // در dev یا نصب آفلاین، manifest ممکن است در دسترس نباشد
    const manifest = await response.json();
    if (!Array.isArray(manifest.assets)) return;
    await Promise.all(
      manifest.assets.slice(0, 100).map(async (path) => {
        if (typeof path !== "string") return;
        try {
          const url = new URL(path, BASE);
          if (url.origin !== self.location.origin || !url.href.startsWith(BASE) || !/\.(js|css)$/.test(url.pathname)) return;
          await cache.add(url.href);
        } catch {
          // یک چانکِ ناموجود/قطع‌شده نباید نصبِ سرویس‌ورکر را خراب کند.
        }
      }),
    );
  } catch {
    // نسخه‌ی قبلی همچنان کار می‌کند؛ precache فقط برای آفلاین بهتر است.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE);
        await cache.addAll(CORE).catch(() => {});
        // چانک‌های routeهای lazy را هم از همان نصب کش کن تا آمار و برنامه‌ها بدون شبکه باز شوند.
        await precacheOfflineUi(cache);
      } catch {
        // شکست کش‌سازی نباید نصبِ اپ یا سرویس‌ورکر را از کار بیندازد.
      }
    })(),
  );
  // عمداً skipWaiting نمی‌کنیم؛ کاربر با بنر داخل اپ، خودش نسخه‌ی تازه را فعال می‌کند
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // اول کنترل تب‌ها را بگیر؛ اپ با رویداد controllerchange خودش را یک‌بار رفرش می‌کند
      // و به نسخه‌ی جدید می‌نشیند — بعد از آن پاک‌سازی کش قدیمی بی‌خطر است.
      await self.clients.claim();
      // مهلتِ رفرشِ تب‌های زامبی (SW با waitUntil زنده می‌ماند). اگر تب قدیمی هنوز باز بود،
      // ناوبری بعدی‌اش index تازه می‌گیرد و چانک‌های جدید در کشِ تازه ذخیره می‌شوند.
      await new Promise((resolve) => setTimeout(resolve, 15000));
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    })(),
  );
});

// آخرین باری که دنبال نسخه‌ی تازه‌ی خودِ سرویس‌ورکر گشتیم (درون حافظه — نه persistent)
let lastUpdateCheck = 0;

/** در پس‌زمینه چک کن آیا sw.js تازه‌ای روی سرور هست (حداکثر هر ۵ دقیقه) */
function maybeCheckForSwUpdate() {
  const now = Date.now();
  if (now - lastUpdateCheck < 5 * 60 * 1000) return;
  lastUpdateCheck = now;
  try {
    const p = self.registration.update();
    if (p && typeof p.catch === "function") p.catch(() => {});
  } catch {
    /* ignore */
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  // صفحهٔ اپ (navigation): اگر کش داریم بی‌درنگ همان؛ تازه‌سازی در پس‌زمینه.
  // این یعنی باز شدنِ آنی روی گوشی، حتی با اینترنت ضعیف.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const cached = await cache.match(appUrl("index.html"));
        const networkUpdate = fetch(request)
          .then((response) => {
            if (response && response.status === 200) {
              const copy = response.clone();
              cache.put(appUrl("index.html"), copy).catch(() => {});
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => null);
        if (cached) {
          // پس‌زمینه: صفحه را تازه کن + ببین نسخه‌ی تازه‌ای از خودِ SW هست یا نه
          event.waitUntil(
            (async () => {
              await networkUpdate;
              maybeCheckForSwUpdate();
            })(),
          );
          return cached;
        }
        // اولین بازدید (بدون کش): منتظر شبکه بمان
        const fresh = await networkUpdate;
        if (fresh) return fresh;
        return new Response("آفلاین هستی و هنوز این برنامه یک‌بار هم باز نشده. یک‌بار با اینترنت بازش کن.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      })(),
    );
    return;
  }

  // فقط همان origin کش می‌شود؛ بقیه مستقیم از شبکه
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 🏥 بانک سؤال: همیشه از شبکه (و کشِ HTTP مرورگر)، هیچ‌وقت در کشِ سرویس‌ورکر.
  // چرا؟ پاسخ‌ها می‌توانند با بازبینیِ محتوا عوض شوند و از طرفی شاردهای بانک
  // چند مگابایت‌اند؛ نگه‌داشتنشان در کش اپ، حافظهٔ گوشی را بی‌دلیل پر می‌کند.
  // نتیجه: محتوای بانک همیشه تازه است و آفلاین هم مثل قبل به نمونهٔ داخلی می‌رسد.
  if (/\/qbank\//.test(url.pathname)) return;

  // 🗺 مایندمپ‌های فلش‌کارت: فقط از شبکه (با cache:no-store سمت اپ). این تصاویر
  // بعد از پاسخِ کارت و فقط با درخواست کاربر باز می‌شوند و با رفتن به کارتِ بعد
  // باید از کش موقت آزاد شوند؛ پس در کشِ سرویس‌ورکر نگهشان نمی‌داریم.
  if (/\/mindmaps\//.test(url.pathname)) return;

  // 🎬 ویدیوهای راهنما: **هیچ‌وقت پیش‌دانلود نمی‌شوند**، ولی وقتی کاربر قسمتی را
  // باز کرد و مرورگر آن را گرفت، همان پاسخ در کش می‌ماند تا بارِ دوم (و آفلاین)
  // بی‌درنگ پخش شود. بدون این شاخه، ویدیوها با تغییرِ کشِ نسخه هر بار دوباره
  // دانلود می‌شدند؛ با کش‌کردنِ ۱۰ فایلِ ~۱۲ مگابایتی هم نصب کند می‌شد. راهِ
  // میانه: فقط قسمتی که واقعاً دیده شد.
  if (/\/guide\/[^/]+\.mp4$/.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const key = url.href;
        let full = await cache.match(key);
        if (!full) {
          // پخش‌کننده معمولاً با Range درخواست می‌دهد و پاسخِ 206 را نمی‌شود کش کرد.
          // فایلِ کامل (بدونِ Range) را یک‌بار می‌گیریم و کش می‌کنیم تا پخشِ آفلاینِ
          // بعدی از کش بیاید؛ این برشِ Range از همان نسخه‌ی کامل سرو می‌شود.
          const fresh = await fetch(key);
          if (!fresh || fresh.status !== 200) return fresh;
          event.waitUntil(cache.put(key, fresh.clone()).catch(() => {}));
          full = fresh;
        } else {
          // تازه‌سازی بی‌صدا برای پخشِ بعدی؛ خطا مهم نیست
          event.waitUntil(
            fetch(key)
              .then((r) => (r && r.status === 200 ? cache.put(key, r.clone()) : null))
              .catch(() => null),
          );
        }
        const range = request.headers.get("range");
        if (!range) return full;
        const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        // رنجِ چندبخشی یا نامفهوم: نسخه‌ی کامل را بده (پخش‌کننده خودش کنار می‌آید)
        if (!m || (m[1] === "" && m[2] === "")) return full;
        const buf = await full.arrayBuffer();
        const size = buf.byteLength;
        let sliceStart, sliceEnd;
        if (m[1] === "") {
          const suffix = Number(m[2]);
          if (!Number.isFinite(suffix) || suffix <= 0) return full;
          sliceStart = Math.max(0, size - suffix);
          sliceEnd = size - 1;
        } else {
          sliceStart = Number(m[1]);
          sliceEnd = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
        }
        if (sliceStart > sliceEnd || sliceStart >= size) {
          return new Response(null, {
            status: 416,
            headers: { "Content-Range": `bytes */${size}`, "Accept-Ranges": "bytes" },
          });
        }
        const headers = new Headers();
        const ct = full.headers.get("Content-Type");
        if (ct) headers.set("Content-Type", ct);
        headers.set("Content-Range", `bytes ${sliceStart}-${sliceEnd}/${size}`);
        headers.set("Accept-Ranges", "bytes");
        headers.set("Content-Length", String(sliceEnd - sliceStart + 1));
        return new Response(buf.slice(sliceStart, sliceEnd + 1), { status: 206, statusText: "Partial Content", headers });
      })(),
    );
    return;
  }

  // فایل‌ها (چانک‌های JS/CSS هش‌دار، فونت، آیکون، manifest):
  // کش-اول برای سرعت + تازه‌سازی در پس‌زمینه برای تازگی.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      const networkUpdate = fetch(request)
        .then((response) => {
          if (response && response.status === 200) cache.put(request, response.clone()).catch(() => {});
          return response;
        })
        .catch(() => null);
      if (cached) {
        event.waitUntil(networkUpdate);
        return cached;
      }
      const fresh = await networkUpdate;
      return fresh || Response.error();
    })(),
  );
});

// ===== 📲 Web Push — اعلان واقعی وقتی اپ بسته است =====
// اختیاری است: اگر کاربر پوش را فعال نکرده باشد، هیچ پیامی نمی‌رسد و اعلان‌های
// داخل اپ (Notification API) مثل قبل کار می‌کنند. payload قراردادیِ Edge Function:
// { title, body, tag, url? } — url یعنی بعد از تپ کجای اپ باز شود (مثلاً ?page=reviews).
self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "برنامه‌ریز مطالعه", body: event.data.text() };
  }
  const title = payload.title || "برنامه‌ریز مطالعه";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || "",
      tag: payload.tag || "planner-push",
      icon: appUrl("icon-192.png"),
      badge: appUrl("icon.svg"),
      dir: "rtl",
      lang: "fa",
      data: { url: payload.url || "" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = appUrl(event.notification.data && event.notification.data.url ? event.notification.data.url : "");
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of all) {
        if ("focus" in client) {
          try {
            await client.navigate(target);
            return client.focus();
          } catch {
            return client.focus();
          }
        }
      }
      return self.clients.openWindow(target);
    })(),
  );
});
