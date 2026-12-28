import { useCallback, useEffect, useRef, useState } from "react";
import {
  IDENTITY_TRANSFORM,
  gestureMove,
  gestureStart,
  mindmapUrl,
  zoomAtPoint,
  type GestureStart,
  type ViewTransform,
} from "../lib/mindmapImages";
import { fetchWithOfflineCache } from "../lib/offlineCache";
import { toFa } from "../lib/jalali";
import { useLoginBlocked, useRequireLogin } from "./LoginGate";
import { openAuthGate } from "../lib/appEvents";
import type { MindmapRef } from "../types";

/**
 * 🗺 نمایشگر مایندمپ/فلوچارت مرتبط با کارت.
 *
 * قواعد (نیازمندی‌های محصول):
 *  • تصویر فقط وقتی کاربر دکمه را می‌زند لود می‌شود (این کامپوننت تا قبل از بازشدن
 *    در درخت نیست) — با fetch ‏+ ‏blob و cache ‏no-store.
 *  • صفحات HTML پایلوت (medx، مثل پنومونی) به‌جای blob داخل iframe لود می‌شوند —
 *    باز هم فقط هنگام بازشدن و با همان ژست‌های زوم/پنِ والد (iframe‏‏ pointer-events ندارد).
 *  • با بستن نمایشگر، تغییر تصویر یا رفتن به کارت بعد (unmount شدن توسط جلسه)،
 *    ObjectURL فوراً revoke می‌شود تا حافظهٔ موقت آزاد شود؛ کش دائمی بین کارت‌ها نداریم.
 *  • زوم دو انگشتی (پینچ) + جابه‌جایی آزاد با یک انگشت، زوم با چرخ موس و دابل‌تپ،
 *    و دکمه‌های زوم/بازنشانی برای دسترس‌پذیری.
 */

type LoadState = "loading" | "ready" | "error";

/** لود تنبل یک تصویر به‌صورت blob — پاک‌سازی (revoke) هنگام unmount/تغییر src */
export function useLazyBlobImage(src: string | null, reloadNonce = 0): { url: string | null; state: LoadState | "idle" } {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<LoadState | "idle">("idle");

  useEffect(() => {
    if (!src) {
      setUrl(null);
      setState("idle");
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    const ctrl = new AbortController();
    setUrl(null);
    setState("loading");
    fetchWithOfflineCache(mindmapUrl(src), "cache-first", ctrl.signal)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(objectUrl);
          objectUrl = null;
          return;
        }
        setUrl(objectUrl);
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("error");
      });
    return () => {
      cancelled = true;
      ctrl.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setUrl(null);
      setState("idle");
    };
  }, [src, reloadNonce]);

  return { url, state };
}

interface Pt {
  x: number;
  y: number;
}

/** سطح تصویرِ قابل زوم/پن — مختصات لمس نسبت به مرکز کانتینر نگه داشته می‌شوند */
export function ZoomableImage({ url, htmlUrl, alt }: { url?: string; htmlUrl?: string; alt: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointersRef = useRef(new Map<number, Pt>());
  const gestureRef = useRef<GestureStart | null>(null);
  const lastTapRef = useRef(0);
  const [transform, setTransform] = useState<ViewTransform>(IDENTITY_TRANSFORM);

  const centerOf = useCallback((clientX: number, clientY: number): Pt => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    return { x: clientX - (r.left + r.width / 2), y: clientY - (r.top + r.height / 2) };
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, centerOf(e.clientX, e.clientY));
    gestureRef.current = gestureStart(transform, [...pointersRef.current.values()]);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, centerOf(e.clientX, e.clientY));
    if (gestureRef.current) setTransform(gestureMove(gestureRef.current, [...pointersRef.current.values()]));
  };

  const endPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      gestureRef.current = null;
      // دابل‌تپ: دو ضربهٔ سریع پشت‌سرهم → بزرگ‌نمایی/بازنشانی
      const now = Date.now();
      if (now - lastTapRef.current < 320) {
        setTransform((t) => (t.scale > 1.05 ? IDENTITY_TRANSFORM : zoomAtPoint(t, 2.5, 0, 0)));
        lastTapRef.current = 0;
      } else {
        lastTapRef.current = now;
      }
    } else {
      gestureRef.current = gestureStart(transform, [...pointersRef.current.values()]);
    }
  };

  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const c = centerOf(e.clientX, e.clientY);
    setTransform((t) => zoomAtPoint(t, Math.exp(-e.deltaY * 0.0015), c.x, c.y));
  };

  const { scale, x, y } = transform;
  return (
    <div
      ref={containerRef}
      data-testid="zoomable-image"
      className="relative h-full w-full overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing"
      style={{ touchAction: "none" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onWheel={onWheel}
      onDoubleClick={() => setTransform((t) => (t.scale > 1.05 ? IDENTITY_TRANSFORM : zoomAtPoint(t, 2.5, 0, 0)))}
    >
      <div
        className="absolute inset-0 flex items-center justify-center"
        style={{ transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`, transformOrigin: "center center" }}
      >
        {htmlUrl ? (
          <iframe src={htmlUrl} title={alt} sandbox="allow-scripts" className="pointer-events-none h-full w-full border-0 bg-white" />
        ) : (
          <img src={url ?? ""} alt={alt} draggable={false} className="max-h-full max-w-full object-contain pointer-events-none" />
        )}
      </div>
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5" dir="ltr">
        <button
          type="button"
          aria-label="بزرگ‌نمایی بیشتر"
          className="rounded-full bg-white/90 dark:bg-slate-800/90 px-3 py-1 text-sm shadow"
          onClick={() => setTransform((t) => zoomAtPoint(t, 1.4, 0, 0))}
        >
          ＋
        </button>
        <span className="rounded-full bg-black/50 text-white px-2 py-1 text-[11px] tabular-nums">{toFa(Math.round(scale * 100))}٪</span>
        <button
          type="button"
          aria-label="کوچ‌نمایی"
          className="rounded-full bg-white/90 dark:bg-slate-800/90 px-3 py-1 text-sm shadow"
          onClick={() => setTransform((t) => zoomAtPoint(t, 1 / 1.4, 0, 0))}
        >
          −
        </button>
        <button
          type="button"
          aria-label="بازنشانی زوم"
          className="rounded-full bg-white/90 dark:bg-slate-800/90 px-3 py-1 text-sm shadow"
          onClick={() => setTransform(IDENTITY_TRANSFORM)}
        >
          ⟲
        </button>
      </div>
    </div>
  );
}

function MindmapViewerInner({ images, onClose }: { images: MindmapRef[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const current = images[Math.min(index, images.length - 1)];
  const [reloadNonce, setReloadNonce] = useState(0);
  const isHtml = !!current && /\.html?$/i.test(current.src);
  const { url, state } = useLazyBlobImage(isHtml ? null : (current?.src ?? null), reloadNonce);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!current) return null;
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black/90" role="dialog" aria-modal="true" aria-label={`مایندمپ مرتبط: ${current.title}`}>
      <div className="flex items-center gap-2 px-3 py-2 text-white">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold">🗺 {current.title}</div>
          <div className="text-[11px] text-white/60">با دو انگشت زوم کن و با یک انگشت جابه‌جا شو</div>
        </div>
        {images.length > 1 && (
          <span className="text-[11px] text-white/70 shrink-0">
            {toFa(index + 1)} از {toFa(images.length)}
          </span>
        )}
        <button type="button" onClick={onClose} aria-label="بستن مایندمپ" className="rounded-full bg-white/15 px-3 py-1.5 text-sm shrink-0">
          ✕ بستن
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        {state === "loading" && <div className="absolute inset-0 flex items-center justify-center text-white/80 text-sm">در حال بارگذاری تصویر…</div>}
        {state === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/85 text-sm px-6 text-center">
            <span>تصویر مایندمپ بارگذاری نشد.</span>
            <span className="text-[11px] text-white/50">اتصال اینترنت را بررسی کن و دوباره تلاش کن.</span>
            <button
              type="button"
              className="rounded-full bg-white/15 px-4 py-1.5 text-sm"
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              تلاش دوباره
            </button>
          </div>
        )}
        {isHtml ? (
          <ZoomableImage key={`${current.src}`} htmlUrl={mindmapUrl(current.src)} alt={current.title} />
        ) : url && state === "ready" ? (
          <ZoomableImage key={`${current.src}`} url={url} alt={current.title} />
        ) : null}
      </div>

      {images.length > 1 && (
        <div className="flex items-center justify-center gap-2 px-3 py-2">
          <button
            type="button"
            aria-label="تصویر قبلی"
            className="rounded-full bg-white/15 text-white px-3 py-1.5 text-sm disabled:opacity-40"
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
          >
            قبلی
          </button>
          <div className="flex gap-1.5">
            {images.map((im, i) => (
              <button
                key={`${im.src}-${i}`}
                type="button"
                aria-label={`تصویر ${toFa(i + 1)}: ${im.title}`}
                aria-current={i === index}
                className={`h-2.5 rounded-full transition-all ${i === index ? "w-6 bg-teal-300" : "w-2.5 bg-white/40"}`}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
          <button
            type="button"
            aria-label="تصویر بعدی"
            className="rounded-full bg-white/15 text-white px-3 py-1.5 text-sm disabled:opacity-40"
            disabled={index >= images.length - 1}
            onClick={() => setIndex((i) => Math.min(images.length - 1, i + 1))}
          >
            بعدی
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * دکمهٔ «مشاهدهٔ مایندمپ مرتبط» — در جلسه فقط بعد از نمایش پاسخ دیده می‌شود.
 * با key={card.id} از طرف والد باید ساخته شود تا با رفتن به کارت بعد، نمایشگر بسته
 * و تصویرِ موقت آزاد شود.
 */
export function MindmapOpenButton({ images }: { images: MindmapRef[] }) {
  const [open, setOpen] = useState(false);
  const requireLogin = useRequireLogin();
  if (!images.length) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => { if (requireLogin("مایندمپ و اسکچ‌نوت")) setOpen(true); }}
        className="w-full rounded-2xl border border-teal-300 bg-teal-50 dark:bg-teal-900/25 dark:border-teal-700 px-3 py-2.5 text-sm font-bold text-teal-700 dark:text-teal-300 active:scale-[0.99]"
      >
        🗺 مشاهدهٔ مایندمپ مرتبط{images.length > 1 ? ` (${toFa(images.length)} تصویر)` : ""}
        <span className="block text-[10px] font-normal text-teal-600/80 dark:text-teal-400/80 mt-0.5">بعد از بازشدن، تصویر فقط همان لحظه لود می‌شود</span>
      </button>
      {open && <MindmapViewer images={images} onClose={() => setOpen(false)} />}
    </>
  );
}

/** اسکچ‌نوت/مایندمپ محتوای آماده‌ی اپ است و نیازمند حساب تلفنی (دفاع دوم؛ قفل اصلی در دکمه‌ی بازکننده است) */
export default function MindmapViewer({ images, onClose }: { images: MindmapRef[]; onClose: () => void }) {
  const blocked = useLoginBlocked();
  if (blocked) {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4" role="dialog" aria-modal="true" aria-label="مایندمپ نیازمند ورود">
        <div className="rounded-3xl bg-white dark:bg-slate-900 p-5 max-w-sm w-full text-center flex flex-col items-center gap-3 shadow-2xl">
          <div className="text-4xl" aria-hidden>🔐</div>
          <p className="text-sm font-bold">مایندمپ و اسکچ‌نوت نیازمند حساب است</p>
          <p className="text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">تصاویر آماده‌ی اپ با حساب تلفنی باز می‌شوند.</p>
          <button type="button" onClick={() => { onClose(); openAuthGate(); }} className="w-full rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold py-2.5 text-sm">📱 ورود / ثبت‌نام با شماره تلفن</button>
          <button type="button" onClick={onClose} className="text-sm text-slate-500 hover:underline">بستن</button>
        </div>
      </div>
    );
  }
  return <MindmapViewerInner images={images} onClose={onClose} />;
}
