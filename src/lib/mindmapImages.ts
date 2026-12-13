// ===== تصاویر مایندمپ/فلوچارت: مسیر فایل + ریاضیات زوم لمسی (کاملاً خالص/قابل تست) =====
// تصاویر در public/mindmaps/ منتشر می‌شوند و فقط وقتی کاربر در جلسهٔ فلش‌کارت
// بعد از دیدن پاسخ دکمهٔ «مایندمپ مرتبط» را می‌زند لود می‌شوند
// (components/MindmapViewer با fetch ‏+ ‏blob لود می‌کند و با رفتن به کارت بعد
// ObjectURL را revoke می‌کند تا از کش موقت آزاد شود).

/** آدرس قابل‌fetch یک فایل مایندمپ نسبت به پایهٔ اپ (با base ‏"./" در build و "/" در dev) */
export function mindmapUrl(src: string): string {
  if (/^(https?:|data:|blob:)/i.test(src)) return src;
  const base = (import.meta.env?.BASE_URL as string | undefined) || "./";
  const cleanBase = base.endsWith("/") ? base : `${base}/`;
  return `${cleanBase}${src.replace(/^\/+/, "")}`;
}

export interface ViewTransform {
  /** بزرگ‌نمایی (۱ = اندازهٔ پایه) */
  scale: number;
  /** جابه‌جایی افقی/عمودی بر حسب px نسبت به مرکز */
  x: number;
  y: number;
}

export const IDENTITY_TRANSFORM: ViewTransform = { scale: 1, x: 0, y: 0 };
export const MIN_SCALE = 1;
export const MAX_SCALE = 8;

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return MIN_SCALE;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/**
 * بزرگ‌نمایی حول یک نقطه (مثلاً مرکز پینچ یا نشانگر): نقطهٔ زیرِ اشاره‌گر
 * بعد از زوم همان‌جا می‌ماند. مختصات نسبت به مرکز تصویر فرض می‌شوند.
 */
export function zoomAtPoint(t: ViewTransform, factor: number, cx: number, cy: number): ViewTransform {
  const scale = clampScale(t.scale * factor);
  const eff = t.scale > 0 ? scale / t.scale : 1;
  return clampPan({ scale, x: cx - (cx - t.x) * eff, y: cy - (cy - t.y) * eff });
}

/**
 * یک گام زوم دو انگشتی: از وضعیت شروعِ ژست (start)، فاصلهٔ دو انگشت
 * startDist→dist و مرکز startCenter→center را اعمال می‌کند؛ هم‌زمان
 * تصویر زیرِ مرکز ژست ثابت می‌ماند و با حرکت مرکز، پن هم انجام می‌شود.
 */
export function applyPinch(
  start: ViewTransform,
  startCenter: { x: number; y: number },
  center: { x: number; y: number },
  scaleFactor: number,
): ViewTransform {
  const scale = clampScale(start.scale * scaleFactor);
  const eff = start.scale > 0 ? scale / start.scale : 1;
  return clampPan({
    scale,
    x: center.x - (startCenter.x - start.x) * eff,
    y: center.y - (startCenter.y - start.y) * eff,
  });
}

/** جابه‌جایی آزاد با یک انگشت/کشیدن — فقط وقتی زوم شده‌ایم معنی دارد */
export function panBy(t: ViewTransform, dx: number, dy: number): ViewTransform {
  return clampPan({ ...t, x: t.x + dx, y: t.y + dy });
}

/**
 * محدودکردن جابه‌جایی: در مقیاس ۱ مرکز برمی‌گردد و در مقیاس بالا اجازه می‌دهیم
 * تصویر تا حوالیِ ۶۰٪ اندازه‌اش از مرکز دور شود (جابه‌جایی «آزاد» ولی بدون گم‌شدن تصویر).
 * اندازهٔ کانتینر در دسترس نیست، پس سقف بر حسب scale و یک واحد پایهٔ ۶۰۰px تقریب زده می‌شود.
 */
export function clampPan(t: ViewTransform): ViewTransform {
  const scale = clampScale(t.scale);
  if (scale <= MIN_SCALE) return { scale: MIN_SCALE, x: 0, y: 0 };
  const limit = 320 * (scale - 1) + 120;
  return {
    scale,
    x: Math.min(limit, Math.max(-limit, t.x)),
    y: Math.min(limit, Math.max(-limit, t.y)),
  };
}

export function pointerDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function pointerMidpoint(a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number } {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** وضعیت شروع یک ژست لمسی — برای محاسبهٔ پینچ/پن در طول حرکت */
export interface GestureStart {
  transform: ViewTransform;
  /** مرکز ژست نسبت به مرکز کانتینر */
  center: { x: number; y: number };
  distance: number;
}

export function gestureStart(transform: ViewTransform, points: { x: number; y: number }[]): GestureStart | null {
  if (points.length === 0) return null;
  if (points.length === 1) return { transform: { ...transform }, center: { ...points[0] }, distance: 0 };
  const [a, b] = points;
  return { transform: { ...transform }, center: pointerMidpoint(a, b), distance: pointerDistance(a, b) };
}

export function gestureMove(start: GestureStart, points: { x: number; y: number }[]): ViewTransform {
  if (points.length >= 2 && start.distance > 0) {
    const [a, b] = points;
    const dist = pointerDistance(a, b);
    return applyPinch(start.transform, start.center, pointerMidpoint(a, b), dist / start.distance);
  }
  if (points.length === 1) {
    return panBy(start.transform, points[0].x - start.center.x, points[0].y - start.center.y);
  }
  return start.transform;
}
