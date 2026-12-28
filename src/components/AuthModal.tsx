// ===== مودال شناور ورود / ثبت‌نام با شماره تلفن =====
// مثل صفحه‌ی شناور UMSA: فقط شماره تلفن + رمز عبور (+ نام نمایشی در ثبت‌نام).
// نه ایمیل، نه کد تأیید. ورود هرگز داده‌ی محلی روی گوشی را پاک یا جایگزین نمی‌کند؛
// «اتصال داده‌ی این دستگاه به حساب» دکمه‌ی جدا در کارت حساب است.

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useStore } from "../store";
import { Button, Modal, Segmented, inputClass } from "./ui";
import { OPEN_AUTH_EVENT } from "../lib/appEvents";
import {
  getSupabaseClient,
  getSupabaseConfig,
  isSupabaseConfigured,
} from "../lib/supabaseSync";
import {
  initPlannerAccount,
  normalizePhone,
  signInWithPhone,
  signUpWithPhone,
} from "../lib/plannerAuth";
import { cn } from "../utils/cn";

type AuthMode = "login" | "register";

export default function AuthModalHost() {
  const { state, updateSettings, toast } = useStore();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<AuthMode>("login");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const configured = isSupabaseConfigured(state.settings);
  const sb = useMemo(
    () => (configured ? getSupabaseClient(getSupabaseConfig(state.settings)) : null),
    // پیکربندی عملاً ثابت است (پیش‌فرض بیلد)؛ وابستگی به settings کامل رندر اضافی نمی‌سازد چون memo کلیدش همان آبجکت است
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [configured, state.settings.supabase?.url, state.settings.supabase?.anonKey],
  );

  useEffect(() => {
    if (sb) initPlannerAccount(sb);
  }, [sb]);

  useEffect(() => {
    const show = () => {
      setError(null);
      setOpen(true);
    };
    window.addEventListener(OPEN_AUTH_EVENT, show);
    return () => window.removeEventListener(OPEN_AUTH_EVENT, show);
  }, []);

  useEffect(() => {
    if (!open) {
      setPassword("");
      setShowPassword(false);
      setBusy(false);
    }
  }, [open]);

  const close = () => setOpen(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!sb || busy) return;
    setError(null);
    const phoneNorm = normalizePhone(phone);
    if (!phoneNorm) {
      setError("شماره تلفن معتبر نیست؛ شمارهٔ موبایل ۱۱ رقمی وارد کن.");
      return;
    }
    if (password.length < 6) {
      setError("رمز عبور باید دست‌کم ۶ نویسه باشد.");
      return;
    }
    if (mode === "register" && name.trim().length < 2) {
      setError("نام نمایشی را وارد کن (حداقل ۲ نویسه).");
      return;
    }
    setBusy(true);
    try {
      if (mode === "register") {
        await signUpWithPhone(sb, phoneNorm, password, name);
        toast("حساب ساخته شد 🎉 حالا داده‌های این دستگاه را با یک دکمه به حسابت وصل کن", "✅");
      } else {
        await signInWithPhone(sb, phoneNorm, password);
        toast("خوش برگشتی! 👋", "✅");
      }
      // از این به بعد سینک ابری روی همین حساب است؛ داده هچیز دست نخورده و فقط provider عوض می‌شود
      updateSettings({ cloudProvider: "supabase" });
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطایی رخ داد؛ دوباره کوشش کن.");
    } finally {
      setBusy(false);
    }
  }

  if (!sb) return null;

  const ltrField =
    "text-left tracking-wide placeholder:text-right";

  return (
    <Modal
      open={open}
      onClose={close}
      title={mode === "login" ? "ورود به حساب" : "ساخت حساب"}
      panelClassName="bg-white/85 dark:bg-slate-900/80 backdrop-blur-2xl border border-white/60 dark:border-white/10 shadow-[0_28px_90px_-24px_rgba(2,6,23,0.6)] overflow-hidden"
    >
      <div className="-mx-5 -mt-4 mb-4 px-5 pt-5 pb-4 bg-gradient-to-l from-teal-500/90 via-emerald-500/80 to-violet-600/90 text-white relative overflow-hidden">
        <div className="absolute -top-8 -left-8 w-28 h-28 rounded-full bg-white/15 blur-xl" aria-hidden />
        <div className="absolute -bottom-10 right-6 w-32 h-32 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="relative flex items-center gap-3">
          <div className="w-11 h-11 shrink-0 rounded-2xl bg-white/20 ring-1 ring-white/40 flex items-center justify-center text-xl shadow-inner" aria-hidden>
            📱
          </div>
          <div className="min-w-0">
            <div className="font-black text-[15px]">حساب برنامه‌ریز مطالعه</div>
            <div className="text-[11px] text-white/85 leading-relaxed">
              پشتیبان ابری روی حساب خودت، رتبه‌بندی مطالعه و امکانات ویژه — بدون ایمیل و کد تأیید
            </div>
          </div>
        </div>
      </div>

      <Segmented<AuthMode>
        value={mode}
        onChange={(v) => {
          setMode(v);
          setError(null);
        }}
        options={[
          { value: "login", label: "ورود" },
          { value: "register", label: "ثبت‌نام" },
        ]}
        className="mb-4"
      />

      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        {mode === "register" && (
          <label className="block">
            <span className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">نام نمایشی</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثلاً مهدی"
              autoComplete="name"
              maxLength={40}
              className={inputClass}
            />
          </label>
        )}

        <label className="block">
          <span className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">شماره تلفن</span>
          <input
            type="tel"
            dir="ltr"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0912 345 6789"
            className={cn(inputClass, ltrField)}
          />
        </label>

        <label className="block">
          <span className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">رمز عبور</span>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              dir="ltr"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={cn(inputClass, ltrField, "pr-3 pl-14")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-teal-600 dark:text-teal-300 px-2 py-1 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-900/40"
              aria-label={showPassword ? "پنهان‌کردن رمز" : "نشان‌دادن رمز"}
            >
              {showPassword ? "پنهان" : "نمایش"}
            </button>
          </div>
          {mode === "register" && (
            <span className="block text-[11px] text-slate-400 mt-1">دست‌کم ۶ نویسه؛ رمزت فقط روی سرور و به‌صورت هش ذخیره می‌شود.</span>
          )}
        </label>

        {error && (
          <div role="alert" className="text-[12px] leading-relaxed p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-900">
            {error}
          </div>
        )}

        <Button type="submit" variant="primary" size="lg" disabled={busy} className="w-full mt-1">
          {busy ? "در حال اتصال به سرور…" : mode === "login" ? "🔐 ورود" : "✨ ساخت حساب"}
        </Button>
        <p className="text-[11px] leading-relaxed text-slate-400">
          ⏱ ورود فقط یک‌بار در هر دستگاه لازم است؛ بعد از آن برنامه آفلاین هم باز می‌شود. اگر اتصال طول کشید، اینترنت (یا فیلترشکن) را بررسی کن.
        </p>
      </form>

      <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 mt-4">
        امکانات پایه (برنامه، مطالعه، مرور و فلش‌کارت) بدون ورود آزادند و داده‌های فعلی روی گوشی‌ات دست نمی‌خورند.
        بعد از ورود، با دکمهٔ «پشتیبان‌گیری» داده‌ها به حسابت وصل می‌شوند.
      </p>
    </Modal>
  );
}
