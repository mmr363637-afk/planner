import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { aiConfigured, subscribeAiConfig } from "../lib/ai";
import { cn } from "../utils/cn";
import { Modal } from "./ui";
import { useStore } from "../store";
import { openAuthGate } from "../lib/appEvents";
import { getAccountSnapshot } from "../lib/plannerAuth";
import { isSupabaseConfigured, shouldAutoConnect } from "../lib/supabaseSync";

const OPEN_EVENT = "sp:open-ai-assistant";
const AiAssistantDialog = lazy(() => import("./AiAssistantDialog"));

/** Shared by the header, command palette and connection settings. */
export function openAiAssistant(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function AiAssistantTrigger() {
  const connected = useSyncExternalStore(subscribeAiConfig, aiConfigured, () => false);
  return (
    <button
      type="button"
      onClick={openAiAssistant}
      aria-label="دستیار هوشمند"
      title={connected ? "دستیار هوشمند — متصل" : "دستیار هوشمند — اتصال در تنظیمات"}
      data-connected={connected}
      className={cn("relative w-9 h-9 shrink-0 rounded-full inline-flex items-center justify-center transition-colors", connected ? "text-violet-600 dark:text-violet-300 bg-violet-50 dark:bg-violet-900/30 hover:bg-violet-100 dark:hover:bg-violet-900/50" : "text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60")}
    >
      <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="7" width="16" height="13" rx="4" />
        <path d="M12 3v4M2 12v4m20-4v4M9 15h6" />
        <circle cx="9" cy="11" r=".8" fill="currentColor" />
        <circle cx="15" cy="11" r=".8" fill="currentColor" />
      </svg>
      {connected && <span aria-hidden="true" className="absolute top-0.5 left-0.5 w-1.5 h-1.5 rounded-full bg-emerald-500" />}
    </button>
  );
}

/**
 * 🤖 دکمهٔ شناورِ دستیار — گوشهٔ پایین-چپ.
 *
 * آیکونِ سربرگ سرِ جایش می‌ماند؛ این فقط مسیرِ دوم و در دسترس‌ترِ گوشی است:
 * پایینِ صفحه، هم‌ارتفاعِ دکمهٔ شناورِ ➕ (که پایین-راست است) تا با آن قاطی نشود
 * و روی دکمه‌های شناورِ صفحه‌ها (که bottom-24 هستند) نیفتد. با
 * `env(safe-area-inset-bottom)` از نوارِ خانهٔ آیفون هم فاصله می‌گیرد.
 *
 * برچسبِ دسترس‌پذیری‌اش عمداً با آیکونِ سربرگ یکی نیست تا برای صفحه‌خوان و
 * تست‌ها دو دکمهٔ متفاوت باشند.
 */
export function AiAssistantFab() {
  const connected = useSyncExternalStore(subscribeAiConfig, aiConfigured, () => false);
  return (
    <button
      type="button"
      onClick={openAiAssistant}
      aria-label="گفت‌وگو با دستیار هوشمند"
      title={connected ? "دستیار هوشمند — متصل" : "دستیار هوشمند — اتصال در تنظیمات"}
      data-connected={connected}
      style={{ bottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))" }}
      className={cn(
        "no-print fixed left-4 z-40 w-14 h-14 rounded-full inline-flex items-center justify-center text-white shadow-xl transition-all duration-200 active:scale-95",
        connected
          ? "bg-gradient-to-br from-violet-600 to-indigo-600 shadow-violet-600/40 hover:from-violet-500 hover:to-indigo-500"
          : "bg-slate-500/90 shadow-slate-700/30 hover:bg-slate-500",
      )}
    >
      <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="7" width="16" height="13" rx="4" />
        <path d="M12 3v4M2 12v4m20-4v4M9 15h6" />
        <circle cx="9" cy="11" r=".8" fill="currentColor" />
        <circle cx="15" cy="11" r=".8" fill="currentColor" />
      </svg>
      <span
        aria-hidden="true"
        className={cn("absolute top-0.5 left-0.5 w-2 h-2 rounded-full ring-2", connected ? "bg-emerald-400 ring-white/70" : "bg-amber-300 ring-white/60")}
      />
    </button>
  );
}

/** Mounted once in Shell, outside the sticky header's stacking context. */
export default function AiAssistant() {
  const { state, toast } = useStore();
  const [open, setOpen] = useState(false);
  const [openedOnce, setOpenedOnce] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    const show = () => {
      // دستیار هوشمند امکان تخصصی است: با حساب تلفنی باز می‌شود (امکانات پایه آزادند).
      // فقط وقتی قطعاً مهمانیم قفل می‌کنیم تا در شروع کار یا تست‌ها مزاحم نباشد.
      if (shouldAutoConnect() && isSupabaseConfigured(state.settings) && getAccountSnapshot().status === "guest") {
        openAuthGate();
        toast("برای استفاده از دستیار هوشمند با شماره تلفنت وارد شو 🔐", "📱");
        return;
      }
      setOpenedOnce(true); setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, [state.settings, toast]);
  if (!openedOnce) return null;
  return (
    <Suspense fallback={<Modal open={open} title="🤖 دستیار هوشمند" onClose={close}><p role="status" className="text-sm text-slate-500 py-6 text-center">در حال آماده‌سازی دستیار…</p></Modal>}>
      <AiAssistantDialog open={open} onClose={close} />
    </Suspense>
  );
}
