// ===== Notifications & sound =====
// دو مسیر:
//  - وب/PWA: Notification API + سرویس‌ورکر (بهترین تلاش؛ فقط وقتی اپ باز است یا SW کنترل دارد)
//  - اپ بومی (Capacitor): LocalNotifications — اعلان واقعی سیستم که حتی با اپ بسته هم
//    با AlarmManager اجرا می‌شود. این همان چیزی است که در نسخهٔ وب ممکن نبود.

import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

/** آیا روی پلتفرم بومی (Capacitor) اجرا می‌شویم؟ */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** آیا پوسته‌ی دسکتاپ (Electron با پروتکل app://) هستیم؟ */
export function isDesktopShell(): boolean {
  try {
    if (typeof location !== "undefined" && location.protocol === "app:") return true;
    return typeof navigator !== "undefined" && /electron/i.test(navigator.userAgent);
  } catch {
    return false;
  }
}

/**
 * پوسته‌ی بسته‌بندی‌شده (اپ اندروید Capacitor یا EXE دسکتاپ).
 * در این پوسته‌ها کد داخل باینری است و همیشه آفلاین/محلی اجرا می‌شود:
 * سرویس‌ورکر، بنر «نسخه‌ی جدید» و چکِ خودکارِ آپدیت از گیت‌هاب نباید فعال باشند
 * (روی شبکه‌های فیلترشده فقط هنگ و پیامِ به‌روز کنید می‌دادند).
 */
export function isNativeShell(): boolean {
  return isNativeApp() || isDesktopShell();
}

let nativePerm: NotificationPermission | "default" = "default";
let nativePermKnown = false;

function permissionFromNative(display: string): NotificationPermission | "default" {
  if (display === "granted") return "granted";
  if (display === "denied") return "denied";
  return "default";
}

/** تازه‌سازی همگامِ وضعیت مجوز (در وب همان notificationPermission فعلی است). */
export async function refreshNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (isNativeApp()) {
    try {
      const p = await LocalNotifications.checkPermissions();
      nativePerm = permissionFromNative(p.display);
      nativePermKnown = true;
    } catch {
      /* وضعیت قبلی می‌ماند */
    }
    return nativePermKnown ? nativePerm : "default";
  }
  return notificationPermission();
}

export function notificationsSupported(): boolean {
  if (isNativeApp()) return true;
  return typeof window !== "undefined" && "Notification" in window;
}

export function notificationPermission(): NotificationPermission | "unsupported" {
  if (isNativeApp()) return nativePermKnown ? nativePerm : "default";
  return typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported";
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (isNativeApp()) {
    try {
      const p = await LocalNotifications.requestPermissions();
      nativePerm = permissionFromNative(p.display);
      nativePermKnown = true;
      return nativePerm === "granted";
    } catch {
      return false;
    }
  }
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  try {
    return (await Notification.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

/** آی‌دی پایدار ۳۲بیتی از روی کلید اعلان — برای جلوگیری از تکرار و لغو دقیق نسخه‌های قبلی. */
export function stableNotificationId(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 1) % 900_000_000) + 1000;
}

const NATIVE_CHANNEL = "reminders";
const NATIVE_ICON = "ic_notification_icon";

let nativeInitDone = false;

/** ساخت کانال اندروید + شنود لمس اعلان (یک‌بار، هنگام شروع اپ بومی). */
export async function initNativeNotifications(onTap?: (tab: string) => void): Promise<void> {
  if (!isNativeApp() || nativeInitDone) return;
  nativeInitDone = true;
  try {
    if (Capacitor.getPlatform() === "android") {
      await LocalNotifications.createChannel({
        id: NATIVE_CHANNEL,
        name: "یادآورهای مطالعه",
        description: "یادآور برنامهٔ روزانه، مرورها و امتحان‌ها",
        importance: 5,
        visibility: 1,
      });
    }
  } catch {
    /* کانال پیش‌فرض پلاگین هم کار می‌کند */
  }
  if (onTap) {
    try {
      await LocalNotifications.addListener("localNotificationActionPerformed", (action) => {
        const extra = action.notification.extra as Record<string, unknown> | undefined;
        const tab = extra?.tab;
        if (typeof tab === "string" && tab) onTap(tab);
      });
    } catch {
      /* شنود لمس اختیاری است */
    }
  }
  void refreshNotificationPermission();
}

function notifyNativeNow(title: string, body?: string, tag?: string): boolean {
  if (nativePerm !== "granted") {
    void refreshNotificationPermission();
    return false;
  }
  const id = stableNotificationId(tag ?? `${title}|${body ?? ""}`);
  void LocalNotifications.schedule({
    notifications: [
      {
        id,
        title,
        body: body ?? "",
        channelId: NATIVE_CHANNEL,
        smallIcon: NATIVE_ICON,
        foreground: true,
        // exact alarm لازم نیست و صفحهٔ تنظیمات گوشی را باز می‌کند؛ یادآور مطالعه با alarm غیرexact هم سر وقت می‌رسد.
        isExactNotification: false,
        extra: { tag: tag ?? "" },
        schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true },
      },
    ],
  }).catch(() => {
    /* ارسال اعلان بهترین تلاش است */
  });
  return true;
}

export interface NativeScheduleItem {
  /** کلید پایدار (نوع + تاریخ + شناسه) برای آی‌دی و هم‌گام‌سازی */
  key: string;
  title: string;
  body: string;
  at: Date;
  /** تب مقصد هنگام لمس اعلان (اختیاری) */
  tab?: string;
}

const REGISTRY_KEY = "sp_native_notif_registry_v1";

function readRegistry(): number[] {
  try {
    const raw = localStorage.getItem(REGISTRY_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === "number") : [];
  } catch {
    return [];
  }
}

/**
 * هم‌گام‌سازی زمان‌بندی‌های اعلان بومی با وضعیت فعلی اپ:
 * آینده‌های جدید ساخته می‌شوند، قبلی‌های منسوخ لغو می‌شوند. در وب هیچ کاری نمی‌کند.
 */
export async function syncNativeSchedules(items: NativeScheduleItem[]): Promise<void> {
  if (!isNativeApp()) return;
  if (nativePerm !== "granted") {
    const perm = await refreshNotificationPermission();
    if (perm !== "granted") return;
  }
  const now = Date.now();
  const wanted = new Map<number, NativeScheduleItem>();
  for (const item of items) {
    if (item.at.getTime() > now) wanted.set(stableNotificationId(item.key), item);
  }
  const prev = readRegistry();
  const prevSet = new Set(prev);
  try {
    const toCancel = prev.filter((id) => !wanted.has(id));
    if (toCancel.length > 0) {
      await LocalNotifications.cancel({ notifications: toCancel.map((id) => ({ id })) });
    }
    const fresh = [...wanted.entries()].filter(([id]) => !prevSet.has(id));
    if (fresh.length > 0) {
      await LocalNotifications.schedule({
        notifications: fresh.map(([id, item]) => ({
          id,
          title: item.title,
          body: item.body,
          channelId: NATIVE_CHANNEL,
          smallIcon: NATIVE_ICON,
          foreground: true,
          isExactNotification: false,
          extra: { tab: item.tab ?? "", tag: item.key },
          schedule: { at: item.at, allowWhileIdle: true },
        })),
      });
    }
  } catch {
    /* زمان‌بندی بهترین تلاش است؛ دفعهٔ بعد دوباره هم‌گام می‌شود */
  }
  try {
    localStorage.setItem(REGISTRY_KEY, JSON.stringify([...wanted.keys()]));
  } catch {
    /* ignore */
  }
}

function notificationIcon(): string | undefined {
  try {
    return new URL("icon.svg", document.baseURI).href;
  } catch {
    return undefined;
  }
}



/**
 * ارسال اعلان. فقط وقتی true برمی‌گرداند که واقعاً اعلان ساخته/فرستاده شده باشد.
 * - اگر صفحه باز و قابل‌مشاهده باشد، مستقیم Notification ساخته می‌شود (خطاها همان‌لحظه
 *   دیده می‌شوند و نتیجه صادقانه است).
 * - اگر برنامه در پس‌زمینه باشد و سرویس‌ورکر کنترلش کند، از showNotification سرویس‌ورکر
 *   استفاده می‌شود تا اعلان در پس‌زمینه هم کار کند.
 */
function notifyWeb(title: string, body?: string, tag?: string): boolean {
  if (typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted") return false;
  const icon = notificationIcon();
  const opts: NotificationOptions = { body, tag, dir: "rtl", lang: "fa" };
  if (icon) opts.icon = icon;
  const swAvailable = typeof navigator !== "undefined" && !!navigator.serviceWorker?.controller;
  const visible = typeof document !== "undefined" ? document.visibilityState !== "hidden" : true;

  try {
    if (!visible && swAvailable) {
      // پس‌زمینه: اعلان را از طریق سرویس‌ورکر بفرست
      navigator.serviceWorker.ready
        .then((reg) => {
          if (reg.showNotification) return reg.showNotification(title, opts);
          // سرویس‌ورکر قدیمی بدون showNotification → ساخت مستقیم
          new Notification(title, opts);
        })
        .catch(() => {
          try {
            new Notification(title, opts);
          } catch (e) {
            console.warn("notification failed", e);
          }
        });
      return true;
    }
    // پیش‌زمینه: ساخت مستقیم؛ اگر خطا بدهد همین‌جا false برمی‌گردد
    new Notification(title, opts);
    return true;
  } catch (e) {
    console.warn("notification failed", e);
    // آخرین تلاش: اگر سرویس‌ورکر هست شاید آنجا موفق شود
    if (swAvailable) {
      navigator.serviceWorker.ready
        .then((reg) => {
          if (reg.showNotification) return reg.showNotification(title, opts);
        })
        .catch(() => {
          /* ignored */
        });
    }
    return false;
  }
}


/**
 * ارسال اعلان فوری. در اپ بومی از اعلان سیستم استفاده می‌شود (حتی اگر اپ باز باشد)،
 * در وب همان Notification API قبلی.
 */
export function notify(title: string, body?: string, tag?: string): boolean {
  if (isNativeApp()) return notifyNativeNow(title, body, tag);
  return notifyWeb(title, body, tag);
}

let audioCtx: AudioContext | null = null;

export function beep(pattern: "end" | "break" = "end") {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audioCtx = audioCtx ?? new Ctx();
    const ctx = audioCtx;
    const notes = pattern === "end" ? [660, 880, 990] : [523, 659];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.18);
    });
    if (navigator.vibrate) navigator.vibrate(pattern === "end" ? [120, 60, 120] : [80]);
  } catch {
    /* ignore */
  }
}
