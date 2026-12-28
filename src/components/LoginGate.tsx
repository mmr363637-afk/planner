// ===== قفل ورود برای امکانات تخصصی =====
// قاعده (تصمیم مالک اپ، ۱٫۳۲): فلش‌کارتِ ساخته‌ی خودِ کاربر رایگان و بدون لاگین است؛
// محتوای آماده‌ی اپ (کارت‌های منتخب و بانک سؤال)، دستیار هوشمند، صدا/استدیو صوتی،
// درسنامه‌ها، آزمایشگاه و اسکچ‌نوت/مایندمپ نیاز به حساب تلفنی دارند.
// در تست‌ها و وقتی سوپابیس پیکربندی نشده، هیچ‌چیز قفل نمی‌شود.

import { useCallback, useSyncExternalStore } from "react";
import { useStore } from "../store";
import { Button, Modal } from "./ui";
import { openAuthGate } from "../lib/appEvents";
import {
  getAccountSnapshot,
  isAccountGateBlocked,
  subscribeAccount,
} from "../lib/plannerAuth";
import { isSupabaseConfigured, shouldAutoConnect } from "../lib/supabaseSync";

/** آیا الان باید جلوی امکانات حسابی گرفته شود؟ (مهمان/ناشناسِ قدیمی، وقتی سوپابیس آماده است) */
export function useLoginBlocked(): boolean {
  const { state } = useStore();
  const account = useSyncExternalStore(subscribeAccount, getAccountSnapshot, getAccountSnapshot);
  if (!shouldAutoConnect()) return false;
  if (!isSupabaseConfigured(state.settings)) return false;
  return isAccountGateBlocked(account.status);
}

/** تابعی که قبل از بازکردن امکان تخصصی صدا می‌شود؛ اگر قفل بود مودال ورود را باز می‌کند و false برمی‌گرداند */
export function useRequireLogin(): (feature: string) => boolean {
  const blocked = useLoginBlocked();
  const { toast } = useStore();
  return useCallback(
    (feature: string) => {
      if (!blocked) return true;
      toast(`برای «${feature}» با شماره تلفنت وارد شو 🔐`, "📱");
      openAuthGate();
      return false;
    },
    [blocked, toast],
  );
}

export function LoginLockModal({
  open,
  onClose,
  feature,
  icon = "🔐",
  hint,
}: {
  open: boolean;
  onClose: () => void;
  feature: string;
  icon?: string;
  hint?: string;
}) {
  return (
    <Modal open={open} onClose={onClose} title={`${icon} ${feature}`}>
      <div className="flex flex-col items-center text-center gap-3 py-4">
        <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-teal-400 via-emerald-500 to-violet-600 text-white flex items-center justify-center text-3xl shadow-lg ring-1 ring-white/40 dark:ring-white/10" aria-hidden>
          {icon}
        </div>
        <p className="text-sm font-bold">«{feature}» نیاز به حساب دارد</p>
        <p className="text-[12px] leading-relaxed text-slate-500 dark:text-slate-400 max-w-xs">
          {hint ?? "این بخش از امکانات برنامه‌ریز با حساب تلفنی باز می‌شود — بدون ایمیل و کد تأیید. فلش‌کارت‌ها و برنامه‌ریزیِ خودت همچنان آزاد و بدون ورود کار می‌کنند."}
        </p>
        <Button
          variant="primary"
          size="lg"
          className="w-full"
          onClick={() => {
            onClose();
            openAuthGate();
          }}
        >
          📱 ورود / ثبت‌نام با شماره تلفن
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose}>
          فعلاً نه
        </Button>
      </div>
    </Modal>
  );
}
