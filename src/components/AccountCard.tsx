// ===== کارت حساب کاربری (شماره تلفن) =====
// مهمان: دعوت به ورود شناور. واردشده: نیم‌رخ + دکمه‌ی بزرگ پشتیبان‌گیری روی
// حساب + کد تخفیف + رتبه‌بندی مطالعه. داده‌ی محلی هرگز با ورود پاک نمی‌شود؛
// اتصال داده‌ی این دستگاه به حساب با دکمه‌ی صریح انجام می‌شود.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useStore } from "../store";
import { Button, Card, inputClass } from "./ui";
import { openAuthGate } from "../lib/appEvents";
import {
  acceptedRevisionSettings,
  acknowledgeRemote,
  fetchRemoteUpdatedAt,
  getSupabaseClient,
  getSupabaseConfig,
  isNetworkErrorText,
  isSupabaseConfigured,
  NETWORK_ERROR_FA,
  pullStateFromCloud,
  pushStateToCloud,
  type RemoteSnapshot,
} from "../lib/supabaseSync";
import { saveHistory } from "../lib/history";
import {
  fetchLeaderboard,
  formatPhone,
  getAccountSnapshot,
  initPlannerAccount,
  isPremiumActive,
  redeemDiscountCode,
  reportDailyStudy,
  reportTopicStudy,
  signOutPlanner,
  subscribeAccount,
  updateMyDisplayName,
  type LeaderboardRow,
} from "../lib/plannerAuth";
import { formatJalaliLong, toDateKey, toFa } from "../lib/jalali";
import AdminPanel from "./AdminPanel";
import FileTransferBox from "./FileTransferBox";
import { cn } from "../utils/cn";

function fullDate(ms: number | null | undefined): string {
  if (!ms) return "";
  return formatJalaliLong(toDateKey(new Date(ms)), false);
}

function faDateIso(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : formatJalaliLong(toDateKey(d), false);
}

function usePlannerSb(): SupabaseClient | null {
  const { state } = useStore();
  const configured = isSupabaseConfigured(state.settings);
  const url = state.settings.supabase?.url;
  const anonKey = state.settings.supabase?.anonKey;
  return useMemo(() => {
    if (!configured) return null;
    return getSupabaseClient(getSupabaseConfig(state.settings));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured, url, anonKey]);
}

export default function AccountCard() {
  const { state, updateSettings, replaceData, toast } = useStore();
  const account = useSyncExternalStore(subscribeAccount, getAccountSnapshot, getAccountSnapshot);
  const sb = usePlannerSb();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [remoteAt, setRemoteAt] = useState<number | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [codeDraft, setCodeDraft] = useState("");
  const [showAdmin, setShowAdmin] = useState(false);
  const [showBoard, setShowBoard] = useState(false);
  const [board, setBoard] = useState<LeaderboardRow[]>([]);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [conflictRemote, setConflictRemote] = useState<RemoteSnapshot | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (sb) initPlannerAccount(sb);
  }, [sb]);

  const userId = account.userId;
  useEffect(() => {
    setRemoteAt(null);
    setMsg(null);
    if (!sb || !userId || account.status !== "phone") return;
    let alive = true;
    fetchRemoteUpdatedAt(sb, userId)
      .then((at) => {
        if (alive) setRemoteAt(at);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sb, userId, account.status]);

  const localHasData =
    state.topics.length + state.sessions.length + state.flashcards.length + state.subjects.length > 0;
  const syncedWithThisAccount =
    account.status === "phone" && state.settings.supabase?.baseUserId === account.userId;
  const lastSyncAt = syncedWithThisAccount ? state.settings.supabase?.lastSyncAt : undefined;
  const premium = isPremiumActive(account);
  const needsAttach = account.status === "phone" && remoteAt === null && localHasData && !account.banned;

  async function guard(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      const raw = e instanceof Error ? e.message : "خطایی رخ داد.";
      if (mounted.current) setMsg({ text: isNetworkErrorText(raw) ? NETWORK_ERROR_FA : raw, error: true });
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  async function handleBackup() {
    if (!sb || account.status !== "phone" || !account.userId) return;
    let at: number;
    try {
      at = await pushStateToCloud(sb, account.userId, state);
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      // تعارض یعنی روی ابر نسخه‌ای هست که این دستگاه قبلاً ندیده — خودکار جایگزین نمی‌کنیم؛
      // انتخاب را همان‌جا به کاربر می‌دهیم (پایین کارت) تا لازم نباشد دنبال «مقایسه» بگردد.
      if (message.includes("تعارض نسخه‌ها")) {
        const remote = await pullStateFromCloud(sb, account.userId).catch(() => null);
        if (remote) {
          setConflictRemote(remote);
          if (mounted.current) {
            setMsg({ text: "روی ابر نسخه‌ای هست که این دستگاه ندیده است. پایین انتخاب کن کدام نسخه بماند؛ بدون انتخاب تو هیچ‌کدام جایگزین نمی‌شوند.", error: true });
          }
          return;
        }
      }
      throw e;
    }
    updateSettings({
      cloudProvider: "supabase",
      supabase: {
        ...state.settings.supabase,
        ...acceptedRevisionSettings(sb, account.userId),
        lastSyncAt: at,
        lastRemoteSeenAt: at,
      },
    });
    setRemoteAt(at);
    if (mounted.current) setMsg({ text: "داده‌ها روی حسابت ذخیره شد ☁️" });
    toast("پشتیبان ابری روی حساب ذخیره شد", "☁️");
    // آمار مطالعه برای رتبه‌بندی (بی‌سروصدا؛ سرور فقط مقدار بزرگ‌تر را نگه می‌دارد)
    void reportDailyStudy(sb, state.sessions).catch(() => undefined);
    void reportTopicStudy(sb, state.sessions).catch(() => undefined);
  }

  async function resolveConflict(useCloud: boolean) {
    if (!sb || account.status !== "phone" || !account.userId || !conflictRemote) return;
    if (state.activeSession) throw new Error("ابتدا جلسهٔ فعال را پایان بده.");
    if (!window.confirm(useCloud
      ? "نسخهٔ ابری جایگزین داده‌های این دستگاه شود؟ نسخهٔ فعلی این دستگاه در تاریخچه می‌ماند و قابل بازیابی است."
      : "داده‌های این دستگاه جایگزین نسخهٔ ابری شود؟ نسخهٔ ابری قبلی در تاریخچه‌ی سرور می‌ماند.")) return;
    if (useCloud) {
      const ok = await replaceData(JSON.stringify(conflictRemote.state), "پیش از دریافت نسخهٔ ابری (حل تعارض بکاپ)");
      if (!ok) throw new Error("بازخوانی دادهٔ ابری انجام نشد.");
      acknowledgeRemote(sb, account.userId, conflictRemote.revision);
      updateSettings({
        cloudProvider: "supabase",
        supabase: {
          ...state.settings.supabase,
          ...acceptedRevisionSettings(sb, account.userId),
          lastSyncAt: Date.now(),
          lastRemoteSeenAt: conflictRemote.updatedAt,
        },
      });
    } else {
      await saveHistory(conflictRemote.state, "نسخهٔ ابری پیش از جایگزینی با این دستگاه (حل تعارض بکاپ)");
      acknowledgeRemote(sb, account.userId, conflictRemote.revision);
      const at = await pushStateToCloud(sb, account.userId, {
        ...state,
        settings: { ...state.settings, supabase: { ...state.settings.supabase, ...acceptedRevisionSettings(sb, account.userId) } },
      });
      updateSettings({
        cloudProvider: "supabase",
        supabase: {
          ...state.settings.supabase,
          ...acceptedRevisionSettings(sb, account.userId),
          lastSyncAt: at,
          lastRemoteSeenAt: at,
        },
      });
      setRemoteAt(at);
    }
    setConflictRemote(null);
    if (mounted.current) setMsg({ text: "تعارض حل شد؛ نسخهٔ ابری و این دستگاه همگام‌اند ☁️" });
    toast("تعارض نسخه‌ها حل شد", "☁️");
  }

  async function handleSaveName() {
    if (!sb) return;
    await guard(async () => {
      const name = await updateMyDisplayName(sb, nameDraft);
      setEditingName(false);
      if (mounted.current) setMsg({ text: `نام نمایشی شد: ${name}` });
    });
  }

  async function handleRedeem() {
    if (!sb) return;
    await guard(async () => {
      const res = await redeemDiscountCode(sb, codeDraft);
      setCodeDraft("");
      if (mounted.current) {
        setMsg({
          text: `🎉 کد «${res.code}» اعمال شد؛ اشتراک پریمیوم تا ${faDateIso(res.premiumUntil)} فعال است.`,
        });
      }
      toast("اشتراک پریمیوم فعال شد 🎉", "🎟");
    });
  }

  async function toggleBoard() {
    const next = !showBoard;
    setShowBoard(next);
    if (next && sb && board.length === 0) {
      setBoardError(null);
      try {
        const rows = await fetchLeaderboard(sb, 7, 10);
        if (mounted.current) setBoard(rows);
      } catch (e) {
        if (mounted.current) setBoardError(e instanceof Error ? e.message : "خواندن رتبه‌بندی ناموفق بود.");
      }
    }
  }

  if (!sb) return null;

  if (account.status === "unknown") {
    return (
      <Card className="mb-2">
        <div className="text-sm text-slate-500 dark:text-slate-400">در حال بررسی حساب…</div>
      </Card>
    );
  }

  if (account.status === "guest" || account.status === "anon") {
    return (
      <Card className="mb-2">
        <div className="flex items-center gap-2">
          <span className="text-base" aria-hidden>📱</span>
          <div className="text-sm font-bold text-slate-800 dark:text-slate-100">حساب کاربری با شماره تلفن</div>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
          همهٔ امکانات پایه بدون ورود آزادند. با حساب تلفنی، پشتیبان ابری روی حساب خودت قفل می‌شود،
          در رتبه‌بندی مطالعه شرکت می‌کنی و کد تخفیف می‌توانی مصرف کنی — بدون ایمیل و کد تأیید.
        </p>
        {account.status === "anon" && (
          <p className="text-[11px] text-amber-600 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl p-2.5 mt-2 leading-relaxed">
            الان یک حساب ناشناس ابری داری و سینک قبلی‌ات سر جایش است. با ساخت حساب تلفنی، دادهٔ این دستگاه
            (محلی و ابری قبلی) پاک نمی‌شود؛ بعد از ثبت‌نام با یک دکمه به حسابت وصلش کن.
          </p>
        )}
        <Button variant="primary" className="mt-3 w-full" onClick={() => openAuthGate()}>
          🔐 ورود / ثبت‌نام با شماره تلفن
        </Button>
        {msg && <Note msg={msg} />}
      </Card>
    );
  }

  // واردشده با حساب تلفنی
  const initial = (account.displayName ?? "ک").trim().charAt(0) || "ک";
  return (
    <Card className="mb-2">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 shrink-0 rounded-2xl bg-gradient-to-br from-teal-400 via-emerald-500 to-violet-600 text-white flex items-center justify-center font-black text-lg shadow-md ring-1 ring-white/40 dark:ring-white/10" aria-hidden>
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          {editingName ? (
            <div className="flex gap-1.5">
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                maxLength={40}
                className={cn(inputClass, "text-xs py-1.5 flex-1")}
                aria-label="نام نمایشی تازه"
              />
              <Button size="sm" variant="primary" disabled={busy} onClick={handleSaveName}>ذخیره</Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditingName(false)}>لغو</Button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold truncate">{account.displayName}</span>
              <button
                type="button"
                className="text-[11px] text-teal-600 dark:text-teal-300 hover:underline shrink-0"
                onClick={() => {
                  setNameDraft(account.displayName ?? "");
                  setEditingName(true);
                }}
              >
                ✏️ ویرایش نام
              </button>
            </div>
          )}
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
            {account.phoneNorm && <span dir="ltr">{formatPhone(account.phoneNorm)}</span>}
            {account.role === "admin" && (
              <span className="px-1.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300 font-bold">ادمین</span>
            )}
            {premium ? (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 font-bold">
                پریمیوم{account.premiumUntil ? ` تا ${faDateIso(account.premiumUntil)}` : ""}
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300">رایگان</span>
            )}
            {lastSyncAt ? <span>آخرین پشتیبان: {fullDate(lastSyncAt)}</span> : <span>هنوز روی این حساب پشتیبان نگرفتی</span>}
          </div>
        </div>
      </div>

      {account.banned && (
        <div role="alert" className="mt-3 text-[12px] leading-relaxed p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-900">
          🚫 این حساب مسدود شده است و امکانات ابری/پولی قفل‌اند؛ استفادهٔ محلی از اپ همچنان ممکن است.
          {account.banReason ? ` دلیل: ${account.banReason}` : ""}
        </div>
      )}

      {needsAttach && (
        <div className="mt-3 text-[12px] leading-relaxed p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
          داده‌های این دستگاه هنوز به حسابت وصل نشده‌اند. با یک دکمه روی حسابت پشتیبان بگیر تا روی دستگاه‌های
          دیگر هم با همین شماره واردشان کنی — هیچ داده‌ای پاک نمی‌شود.
        </div>
      )}

      {conflictRemote && (
        <div role="alert" className="mt-3 text-[12px] leading-relaxed p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
          <p className="font-bold">☁️ دو نسخه داری — کدام بماند؟</p>
          <p className="mt-1">این دستگاه: {toFa(state.topics.length)} مبحث، {toFa(state.sessions.length)} جلسه، {toFa(state.flashcards.length)} کارت</p>
          <p>ابر (نسخهٔ {toFa(conflictRemote.revision)}): {toFa(conflictRemote.state.topics.length)} مبحث، {toFa(conflictRemote.state.sessions.length)} جلسه، {toFa(conflictRemote.state.flashcards.length)} کارت</p>
          <p className="text-[11px] mt-1">با هر انتخاب، نسخهٔ کنارگذاشته‌شده در تاریخچه می‌ماند و قابل بازیابی است.</p>
          <div className="flex flex-wrap gap-2 mt-2.5">
            <Button size="sm" disabled={busy} onClick={() => guard(() => resolveConflict(false))}>نگه‌داشتن این دستگاه روی ابر</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => guard(() => resolveConflict(true))}>دریافت نسخهٔ ابر</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConflictRemote(null)}>بعداً</Button>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-col gap-2">
        <Button variant="primary" size="lg" disabled={busy || account.banned} onClick={() => guard(handleBackup)} className="w-full">
          {busy ? "در حال ذخیره…" : needsAttach ? "📎 اتصال داده‌های این دستگاه به حساب" : "💾 پشتیبان‌گیری در سوپابیس"}
        </Button>
        <FileTransferBox />
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy || account.banned}
            onClick={toggleBoard}
            className="flex-1"
          >
            🏆 رتبه‌بندی مطالعه (۷ روز اخیر)
          </Button>
          {account.role === "admin" && (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setShowAdmin((v) => !v)} className="flex-1">
              🛠 پنل مدیریت
            </Button>
          )}
        </div>

        {showBoard && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3">
            {boardError ? (
              <p className="text-[12px] text-rose-500 leading-relaxed">{boardError}</p>
            ) : board.length === 0 ? (
              <p className="text-[12px] text-slate-400 leading-relaxed">هنوز دادهٔ مطالعه‌ای ثبت نشده؛ جلسه‌های مطالعه‌ات به‌صورت خودکار برای رتبه‌بندی گزارش می‌شوند.</p>
            ) : (
              <ol className="flex flex-col gap-1">
                {board.map((row, i) => (
                  <li key={`${row.displayName}-${i}`} className="flex items-center gap-2 text-[12px]">
                    <span className="w-6 shrink-0 font-black text-slate-400">{toFa(i + 1)}</span>
                    <span className="flex-1 truncate font-bold">{i === 0 ? "👑 " : ""}{row.displayName}</span>
                    <span className="text-slate-500 dark:text-slate-400">{toFa(Math.round(row.totalSeconds / 60))} دقیقه</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}

        {showAdmin && account.role === "admin" && <AdminPanel sb={sb} />}

        <div className="pt-1">
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1.5" htmlFor="sp-discount-code">
            🎟 کد تخفیف داری؟
          </label>
          <div className="flex gap-2">
            <input
              id="sp-discount-code"
              type="text"
              dir="ltr"
              value={codeDraft}
              onChange={(e) => setCodeDraft(e.target.value.toUpperCase())}
              placeholder="PLN-XXXXXX"
              className={cn(inputClass, "flex-1 text-xs py-2 text-left uppercase")}
            />
            <Button size="sm" variant="secondary" disabled={busy || account.banned || !codeDraft.trim()} onClick={handleRedeem}>
              اعمال کد
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-[11px] text-slate-400 leading-relaxed">
            دریافت از ابر و مقایسهٔ نسخه‌ها در کارت «همگام‌سازی ابری» پایین‌تر است.
          </span>
          <button
            type="button"
            className="text-[11px] text-rose-500 hover:underline shrink-0"
            disabled={busy}
            onClick={() =>
              guard(async () => {
                await signOutPlanner(sb);
                if (mounted.current) setMsg({ text: "از حساب خارج شدی؛ داده‌های روی دستگاه دست‌نخورده ماندند." });
              })
            }
          >
            خروج از حساب
          </button>
        </div>
        {msg && <Note msg={msg} />}
      </div>
    </Card>
  );
}

function Note({ msg }: { msg: { text: string; error?: boolean } }) {
  return (
    <div
      className={cn(
        "mt-2 text-[11px] p-2 rounded-lg leading-relaxed border",
        msg.error
          ? "bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border-rose-200 dark:border-rose-900"
          : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900",
      )}
    >
      {msg.text}
    </div>
  );
}
