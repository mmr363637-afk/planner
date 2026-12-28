import { syncScope } from "./lib/supabaseSync";
import { getSyncStatus, setSyncStatus } from "./lib/syncStatus";
import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactElement } from "react";
import { StoreProvider, ToastProvider, useLookups, useStore, useToasts } from "./store";
import { AmbientProvider } from "./ambient";
import { NavContext, useNav, type NavState, type OpenTarget, type PlanSubTab, type Tab } from "./nav";
import { CalendarIcon, ChartIcon, ChevronIcon, ExamIcon, HomeIcon, IconButton, Modal, RepeatIcon, SettingsIcon, TimerIcon } from "./components/ui";
import { AmbientMixerModal, AmbientTrigger } from "./components/ambient";
import { CommandPalette, SearchTrigger } from "./components/CommandPalette";
import { PageBackdrop } from "./components/PageBackdrop";
import WhatsNewModal from "./components/WhatsNewModal";
import QuickAddFab from "./components/QuickAddFab";
import MoreMenu, { MORE_MENU_LAYOUT, MoreMenuButton, type MoreMenuSection } from "./components/MoreMenu";
import GuideVideos from "./components/GuideVideos";
import ShortcutModals, { isShortcutTarget } from "./components/ShortcutModals";
import { OPEN_GUIDE_EVENT, OPEN_WHATS_NEW_EVENT } from "./lib/appEvents";
import AiAssistant, { AiAssistantTrigger } from "./components/AiAssistant";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { APP_VERSION } from "./lib/appVersion";
import { LATEST_CHANGELOG_VERSION } from "./lib/changelog";
import { seasonOf } from "./lib/seasons";
import { readStringArray, writeStringArray } from "./lib/safeJson";
import HomePage from "./pages/Home";
import { phaseDurationMs, phaseElapsedMs, totalStudyMs } from "./lib/sessionTime";
// ⚡ همه‌ی صفحه‌ها به‌جز خانه تنبل لود می‌شوند: باندل اولیه فقط «خانه + پوسته» است و
// بقیه با اولین ورود به هر تب دانلود می‌شوند (و بعد در کش سرویس‌ورکر می‌مانند).
const PlanPage = lazy(() => import("./pages/Plan"));
const StudyPage = lazy(() => import("./pages/Study"));
const ReviewsPage = lazy(() => import("./pages/Reviews"));
const StatsPage = lazy(() => import("./pages/Stats"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const ExamsPage = lazy(() => import("./pages/Exams"));
const Onboarding = lazy(() => import("./components/Onboarding"));
const FirstUseTour = lazy(() => import("./components/FirstUseTour"));

/** اسکلت سبکِ انتظار برای چانکِ تنبل — بدون هیچ ایمپورتی تا بی‌درنگ رندر شود */
function PageSkeleton() {
  return (
    <div className="animate-pulse flex flex-col gap-3 pt-2" aria-label="در حال بارگذاری…">
      <div className="h-8 w-40 rounded-xl bg-slate-200 dark:bg-slate-700" />
      <div className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-700/60" />
      <div className="h-20 rounded-2xl bg-slate-200/70 dark:bg-slate-700/60" />
      <div className="h-20 rounded-2xl bg-slate-200/70 dark:bg-slate-700/60" />
    </div>
  );
}
import { beep, initNativeNotifications, isNativeApp, notify, refreshNotificationPermission, syncNativeSchedules, type NativeScheduleItem } from "./lib/notify";
import { applyAccentColor } from "./lib/accent";
import { syncStatusBarTheme } from "./lib/statusBar";
import { applyThemePack, themePackBackground } from "./lib/themePacks";
import { setReviewBadge } from "./lib/appBadge";
import { backupFileName, downloadTextFile } from "./lib/backup";
import { quoteOfTheDay } from "./lib/quotes";
import { diffDays, formatClock, formatJalaliLong, todayKey } from "./lib/jalali";
import { examStartMs, formatExamTime } from "./lib/exam";
import { reviewLoad } from "./lib/srs";
import { classifyCards } from "./lib/sm2";
import { cn } from "./utils/cn";
import { acceptedRevisionSettings, ensureSyncIdentity, getSupabaseClient, getSupabaseConfig, isSupabaseConfigured, pushStateToCloud, shouldAutoConnect } from "./lib/supabaseSync";
import AuthModalHost from "./components/AuthModal";
import { openAuthGate } from "./lib/appEvents";
import { aggregateDailySeconds, getAccountSnapshot, initPlannerAccount, reportDailyStudy, reportTopicStudy, subscribeAccount } from "./lib/plannerAuth";
import type { ActiveSession, AppState, PomodoroSettings } from "./types";

const TABS: { id: Tab; label: string; icon: () => ReactElement }[] = [
  { id: "home", label: "خانه", icon: HomeIcon },
  { id: "plan", label: "برنامه", icon: CalendarIcon },
  { id: "study", label: "مطالعه", icon: TimerIcon },
  { id: "reviews", label: "مرور", icon: RepeatIcon },
  { id: "stats", label: "آمار", icon: ChartIcon },
  { id: "exams", label: "امتحانات", icon: ExamIcon },
];

function useTheme() {
  const { state } = useStore();
  const { theme, accentColor, dayStart, dayEnd, seasonalThemes, themePack } = state.settings;
  const seasonOn = seasonalThemes !== false;
  useEffect(() => {
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const apply = () => {
      let dark = false;
      if (theme === "dark") dark = true;
      else if (theme === "system") dark = !!mq?.matches;
      else if (theme === "auto") {
        // حالت خودکار: بر اساس ساعت — تاریک بعد از غروب
        const now = new Date();
        const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        // بعد از dayEnd یا قبل از dayStart = تاریک
        dark = hhmm >= dayEnd || hhmm < dayStart;
      }
      document.documentElement.classList.toggle("dark", dark);
      // 🎨 همان روزِ مناسبتی (نوروز/یلدا/مهرگان/…) کلِ تمِ رنگی اپ را به رنگ خودش
      // می‌برد؛ رنگِ انتخابیِ کاربر در تنظیمات دست‌نخورده می‌ماند و فردا برمی‌گردد.
      const season = seasonOn ? seasonOf(todayKey()) : null;
      const effectiveAccent = season?.accent ?? accentColor;
      document.documentElement.classList.toggle("season-active", !!season);
      if (season) document.documentElement.setAttribute("data-season", season.id);
      else document.documentElement.removeAttribute("data-season");
      const shades = applyAccentColor(effectiveAccent);
      // 🎨 تمِ آمادهٔ پس‌زمینه: فقط attribute روی <html> عوض می‌شود؛ پالتِ روشن و تیره
      // هرکدام جدا در index.css تعریف شده‌اند، پس نه فلشِ رنگ داریم و نه محاسبه‌ی JS.
      applyThemePack(themePack);
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? themePackBackground(themePack, true) : (shades[600] ?? effectiveAccent));
      void syncStatusBarTheme(dark);
    };
    apply();
    mq?.addEventListener?.("change", apply);
    // در حالت auto، هر دقیقه بررسی کن تا تم با تغییر ساعت عوض شود
    let autoTimer: ReturnType<typeof setInterval> | undefined;
    if (theme === "auto") {
      autoTimer = setInterval(apply, 60_000);
    }
    // تم فصلی باید دقیقاً نیمه‌شب هم بدون بستن اپ عوض/برگردد؛ هر چند دقیقه بررسی کن
    let seasonTimer: ReturnType<typeof setInterval> | undefined;
    if (seasonOn) seasonTimer = setInterval(apply, 5 * 60_000);
    // هنگام چاپ/ذخیره PDF همیشه تم روشن چاپ شود و بعد از چاپ برگردد
    const beforePrint = () => document.documentElement.classList.remove("dark");
    const afterPrint = apply;
    window.addEventListener?.("beforeprint", beforePrint);
    window.addEventListener?.("afterprint", afterPrint);
    return () => {
      mq?.removeEventListener?.("change", apply);
      window.removeEventListener?.("beforeprint", beforePrint);
      window.removeEventListener?.("afterprint", afterPrint);
      if (autoTimer) clearInterval(autoTimer);
      if (seasonTimer) clearInterval(seasonTimer);
    };
  }, [theme, accentColor, themePack, dayStart, dayEnd, seasonOn]);
}

/** Global watcher: auto-advance pomodoro phases even when the study page is not visible */
function usePomodoroWatcher() {
  const { state, advancePhase } = useStore();
  const { topicById } = useLookups();
  const a = state.activeSession;
  useEffect(() => {
    if (!a || a.mode !== "pomodoro" || !a.running) return;
    const id = setInterval(() => {
      const now = Date.now();
      const elapsed = phaseElapsedMs(a, now);
      const dur = phaseDurationMs(a, state.settings.pomodoro);
      if (elapsed >= dur) {
        const n = state.settings.notifications;
        const topicName = (a.topicId != null ? topicById.get(a.topicId)?.name : null) ?? "مطالعه بدون درس";
        if (a.phase === "work") {
          beep("break");
          if (n.enabled && n.studyStart) notify("وقت استراحت ☕", `سیکل مطالعه «${topicName}» تمام شد.`, "pomodoro");
        } else {
          beep("end");
          if (n.enabled && n.breakEnd) notify("پایان استراحت 📖", a.topicId == null ? "وقت ادامهٔ مطالعه است؛ تایمرت آماده است." : `برگرد سر «${topicName}».`, "pomodoro");
        }
        advancePhase();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [a, state.settings.pomodoro, state.settings.notifications, advancePhase, topicById]);
}

/** Daily reminders while the app is open (best-effort; a PWA has no background scheduler) */
function useDailyReminders() {
  const { state } = useStore();
  useEffect(() => {
    const n = state.settings.notifications;
    const examTimer = state.settings.examTimer;
    if (!n.enabled) return;
    const check = () => {
      const today = todayKey();
      const key = `reminders-${today}`;
      // 🧯 قبلاً JSON.parse مستقیم بود: کلیدِ خراب ⇒ استثنا ⇒ همهٔ یادآورهای آن روز
      // بی‌صدا از کار می‌افتادند. حالا خواندن/نوشتن همیشه امن است.
      const sent = new Set<string>(readStringArray(key));
      const mark = (k: string) => {
        sent.add(k);
        writeStringArray(key, [...sent]);
      };
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      // اعلان‌ها هم باید تسک‌های «مرور» برنامه را ببینند، نه فقط مرورهای فاصله‌دار
      const load = reviewLoad(state.reviews, state.tasks, today, state.activeSession?.taskId);
      const todayTasks = state.tasks.filter((t) => t.date === today && t.status === "pending");

      // جمله‌ی انگیزشیِ همان روز؛ فقط به اولین اعلانِ صبحگاهی می‌چسبد تا تکراری نشود
      const quote = quoteOfTheDay(today);
      const quoteSuffix = (attach: boolean) =>
        attach && !sent.has("quote") ? `\n💪 ${quote.text}${quote.author ? ` — ${quote.author}` : ""}` : "";

      // Each reminder is independent (no else-if) so every enabled type can fire on its own day.
      if (n.dailyPlan && !sent.has("plan") && hhmm >= n.dailyReminderTime && todayTasks.length > 0) {
        const attachQuote = !sent.has("quote");
        if (notify("برنامه امروز 🗓️", `${todayTasks.length} مبحث برای امروز برنامه‌ریزی شده است.${quoteSuffix(attachQuote)}`, "daily")) {
          mark("plan");
          if (attachQuote) mark("quote");
        }
      }
      if (n.reviewsToday && !sent.has("reviews") && hhmm >= n.dailyReminderTime && load.today > 0) {
        const attachQuote = !sent.has("quote");
        if (notify("مرورهای امروز 🔁", `${load.today} مرور برای امروز داری.${quoteSuffix(attachQuote)}`, "reviews")) {
          mark("reviews");
          if (attachQuote) mark("quote");
        }
      }
      if (n.overdueReviews && !sent.has("overdue") && load.overdue > 0) {
        if (notify("مرور عقب‌افتاده ⚠️", `${load.overdue} مرور عقب‌افتاده داری.`, "overdue")) mark("overdue");
      }
      if (n.examReminder) {
        const nowMs = now.getTime();
        for (const ex of state.exams) {
          const d = diffDays(today, ex.date);
          const at = formatExamTime(ex.time);
          const when = at ? ` ساعت ${at}` : "";
          if (d === 1 && !sent.has(`exam-tmr-${ex.id}`)) {
            if (notify("فردا امتحان داری 📝", `«${ex.title}» فردا${when} برگزار می‌شود. آماده‌اش باش.`, `exam-tmr-${ex.id}`)) mark(`exam-tmr-${ex.id}`);
          } else if (d === 0 && !sent.has(`exam-today-${ex.id}`)) {
            if (notify("امروز امتحان داری 📝", `«${ex.title}» امروز${when} برگزار می‌شود. موفق باشی!`, `exam-today-${ex.id}`)) mark(`exam-today-${ex.id}`);
          }
          // یادآوری یک ساعت مانده به شروع — فقط وقتی ساعت امتحان ثبت شده باشد
          if (d === 0 && at && examTimer.oneHourAlert && !sent.has(`exam-1h-${ex.id}`)) {
            const left = examStartMs(ex) - nowMs;
            if (left > 0 && left <= 60 * 60 * 1000) {
              if (notify("یک ساعت تا امتحان ⏳", `«${ex.title}» ساعت ${at} شروع می‌شود. نفس عمیق بکش و برو سر جلسه.`, `exam-1h-${ex.id}`)) mark(`exam-1h-${ex.id}`);
            }
          }
        }
      }
    };
    check();
    const id = setInterval(check, 60_000);
    // Re-check when the app becomes visible again (e.g. user reopens the tab after the reminder time).
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [state.settings.notifications, state.settings.examTimer, state.reviews, state.tasks, state.exams]);
}


/**
 * اعلان‌های بومی زمان‌بندی‌شده (فقط اپ Capacitor):
 * خلاصهٔ صبحگاهی امروز و ۶ روز آینده + یادآور امتحان‌ها با AlarmManager سیستم اجرا
 * می‌شوند؛ یعنی حتی وقتی اپ بسته است. در وب این هوک هیچ کاری نمی‌کند و همان
 * useDailyReminders قبلی فعال است.
 */
function useNativeNotificationSchedules(go: (tab: Tab) => void) {
  const { state } = useStore();
  const n = state.settings.notifications;
  const examTimer = state.settings.examTimer;

  // لمس اعلان ← باز شدن تب مربوطه (یک‌بار)
  useEffect(() => {
    if (!isNativeApp()) return;
    void initNativeNotifications((tab) => {
      if (tab === "reviews" || tab === "exams" || tab === "home" || tab === "plan" || tab === "study" || tab === "stats" || tab === "settings") go(tab);
    });
  }, [go]);

  useEffect(() => {
    if (!isNativeApp()) return;
    let cancelled = false;
    void (async () => {
      if (!n.enabled) {
        await syncNativeSchedules([]);
        return;
      }
      const perm = await refreshNotificationPermission();
      if (cancelled || perm !== "granted") return;

      const items: NativeScheduleItem[] = [];
      const [hhRaw, mmRaw] = n.dailyReminderTime.split(":").map(Number);
      const hh = Number.isFinite(hhRaw) ? hhRaw : 8;
      const mm = Number.isFinite(mmRaw) ? mmRaw : 0;
      const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const atTime = (base: Date) => {
        const d = new Date(base);
        d.setHours(hh, mm, 0, 0);
        return d;
      };

      // خلاصهٔ صبحگاهی: امروز با اعداد دقیق + ۶ روز آینده به‌صورت عمومی
      const load = reviewLoad(state.reviews, state.tasks, todayKey(), state.activeSession?.taskId);
      const todayTasks = state.tasks.filter((t) => t.date === todayKey() && t.status === "pending");
      for (let i = 0; i < 7; i++) {
        const day = new Date();
        day.setHours(0, 0, 0, 0);
        day.setDate(day.getDate() + i);
        const at = atTime(day);
        if (at.getTime() <= Date.now()) continue;
        let body: string;
        if (i === 0) {
          const parts: string[] = [];
          if (n.dailyPlan && todayTasks.length > 0) parts.push(`${todayTasks.length} مبحث برای امروز برنامه‌ریزی شده است.`);
          if (n.reviewsToday && load.today > 0) parts.push(`${load.today} مرور برای امروز داری.`);
          if (n.overdueReviews && load.overdue > 0) parts.push(`${load.overdue} مرور عقب‌افتاده داری.`);
          if (parts.length === 0) continue;
          body = parts.join(" ");
        } else {
          body = "امروز رو با یه قدم کوچیک شروع کن؛ برنامه و مرورها منتظرتن.";
        }
        items.push({ key: `digest-${keyOf(day)}`, title: "برنامه امروز 🗓️", body, at, tab: "home" });
      }

      // یادآور امتحان‌ها: روز قبل + روز امتحان/یک ساعت مانده
      if (n.examReminder) {
        for (const ex of state.exams) {
          const d = diffDays(todayKey(), ex.date);
          if (d < 0 || d > 30) continue;
          const at = formatExamTime(ex.time);
          const when = at ? ` ساعت ${at}` : "";
          const examDay = new Date(`${ex.date}T00:00:00`);
          if (d >= 1) {
            const dayBefore = new Date(examDay);
            dayBefore.setDate(dayBefore.getDate() - 1);
            items.push({ key: `exam-tmr-${ex.id}-${ex.date}`, title: "فردا امتحان داری 📝", body: `«${ex.title}» فردا${when} برگزار می‌شود. آماده‌اش باش.`, at: atTime(dayBefore), tab: "exams" });
          }
          const oneHourBefore = at ? new Date(examStartMs(ex) - 60 * 60 * 1000) : null;
          if (at && examTimer.oneHourAlert && oneHourBefore && oneHourBefore.getTime() > Date.now()) {
            items.push({ key: `exam-1h-${ex.id}-${ex.date}`, title: "یک ساعت تا امتحان ⏳", body: `«${ex.title}» ساعت ${at} شروع می‌شود. نفس عمیق بکش و برو سر جلسه.`, at: oneHourBefore, tab: "exams" });
          } else if (d === 0) {
            items.push({ key: `exam-today-${ex.id}-${ex.date}`, title: "امروز امتحان داری 📝", body: `«${ex.title}» امروز${when} برگزار می‌شود. موفق باشی!`, at: atTime(examDay), tab: "exams" });
          }
        }
      }

      if (!cancelled) await syncNativeSchedules(items);
    })();
    return () => {
      cancelled = true;
    };
  }, [n.enabled, n.dailyReminderTime, n.dailyPlan, n.reviewsToday, n.overdueReviews, n.examReminder, examTimer.oneHourAlert, state.tasks, state.reviews, state.exams, state.activeSession?.taskId]);
}

/**
 * سینک خودکار ابری (Supabase): با هر تغییر وضعیت، نسخه‌ی تازه با چند ثانیه تأخیر
 * روی ابر ذخیره می‌شود. شناسه‌ی ناشناس خودکار ساخته می‌شود — کاربر هیچ کاری نمی‌کند.
 * حلقه‌شکن: اگر تنها تفاوتِ وضعیت نسبت به آخرین وضعیتِ سینک‌شده، زمان‌نگارهای خودِ
 * سینک باشد، دوباره push نمی‌کنیم.
 */
function useSupabaseAutoSync() {
  const store = useStore();
  const { state, updateSettings } = store;
  const lastPushedRef = useRef<AppState | null>(null);
  const live = useRef(state); live.current = state;
  const [networkTick, setNetworkTick] = useState(0);
  useEffect(() => {
    const online = () => { setNetworkTick(n => n + 1); };
    window.addEventListener("online", online); window.addEventListener("offline", online);
    return () => { window.removeEventListener("online",online); window.removeEventListener("offline",online); };
  }, []);
  const cfgKey = `${getSupabaseConfig(state.settings).url}|${getSupabaseConfig(state.settings).anonKey}`;
  useEffect(() => { lastPushedRef.current = null; }, [cfgKey]);
  useEffect(() => {
    if ((state.settings.cloudProvider ?? "drive") !== "supabase" || !isSupabaseConfigured(state.settings) || !shouldAutoConnect() || state.settings.supabase?.autoSync === false) return;
    if (navigator.onLine === false) { setSyncStatus({phase:"offline",message:"آفلاین هستی؛ دادهٔ محلی باقی است و پس از اتصال دوباره تلاش می‌کنیم."}); return; }
    if (lastPushedRef.current && !needsPush(lastPushedRef.current,state)) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const s = live.current;
      if (s.settings.supabase?.autoSync === false || (s.settings.cloudProvider ?? "drive") !== "supabase") return;
      try {
        const sb = getSupabaseClient(getSupabaseConfig(s.settings));
        // Never reuse an identity across sign-out/sign-in on this device.
        const identity = await ensureSyncIdentity(sb);
        if (cancelled) return;
        if (getSyncStatus().phase === "conflict" && getSyncStatus().scope === syncScope(sb,identity.userId)) return;
        const at = await pushStateToCloud(sb,identity.userId,s);
        lastPushedRef.current = s;
        updateSettings({supabase:{...acceptedRevisionSettings(sb,identity.userId),lastSyncAt:at,lastRemoteSeenAt:at}});
      } catch (error) {
        if (getSyncStatus().phase !== "conflict") setSyncStatus({phase:"error",message:error instanceof Error ? error.message : "ارتباط با ابر ناموفق بود."});
      }
    },6000);
    return () => { cancelled = true; clearTimeout(timer); };
  },[state,cfgKey,networkTick,updateSettings]);
}

/** راه‌اندازی شنونده‌ی حساب تلفنی (فقط اگر سوپابیس پیکربندی شده باشد). ورود هرگز داده‌ی محلی را دست نمی‌زند. */
function usePlannerAccountInit() {
  const { state } = useStore();
  const cfgKey = `${getSupabaseConfig(state.settings).url}|${getSupabaseConfig(state.settings).anonKey}`;
  useEffect(() => {
    if (!shouldAutoConnect() || !isSupabaseConfigured(state.settings)) return;
    initPlannerAccount(getSupabaseClient(getSupabaseConfig(state.settings)));
    // cfgKey تغییر پیکربندی را می‌گیرد؛ settings آبجکت هر رندر عوض می‌شود و نباید effect را صدا کند
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfgKey]);
}

/** گزارش خودکار مجموع مطالعه‌ی روزانه برای رتبه‌بندی — فقط وقتی با حساب تلفنی وارد شده‌ایم */
function useStudyReporting() {
  const { state } = useStore();
  const account = useSyncExternalStore(subscribeAccount, getAccountSnapshot, getAccountSnapshot);
  const sessionsRef = useRef(state.sessions);
  sessionsRef.current = state.sessions;
  const settingsRef = useRef(state.settings);
  settingsRef.current = state.settings;
  const lastReportedRef = useRef("");
  useEffect(() => {
    if (account.status !== "phone" || account.banned) return;
    if (!shouldAutoConnect() || !isSupabaseConfigured(settingsRef.current)) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      try {
        const sb = getSupabaseClient(getSupabaseConfig(settingsRef.current));
        const recent = sessionsRef.current.filter((s) => Date.now() - s.startedAt < 21 * 24 * 3600_000);
        const fingerprint = JSON.stringify(aggregateDailySeconds(recent));
        if (fingerprint === lastReportedRef.current) return;
        await reportDailyStudy(sb, recent);
        // مجموع مطالعه‌ی هر مبحث هم روی حساب ذخیره می‌شود (مثلاً «جراحی چقدر خوانده شده»)
        await reportTopicStudy(sb, sessionsRef.current).catch(() => undefined);
        lastReportedRef.current = fingerprint;
      } catch {
        /* گزارش رتبه‌بندی هرگز نباید اپ را متوقف کند */
      }
    }, 8000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [account.status, account.userId, account.banned, state.sessions, state.settings]);
}

/** آیکون حساب در هدر: مهمان ← ورود شناور؛ واردشده ← تنظیمات */
function AccountChip({ onOpenSettings }: { onOpenSettings: () => void }) {
  const account = useSyncExternalStore(subscribeAccount, getAccountSnapshot, getAccountSnapshot);
  if (account.status === "phone") {
    const initial = (account.displayName ?? "ک").trim().charAt(0) || "ک";
    return (
      <button
        type="button"
        onClick={onOpenSettings}
        title={account.banned ? "حساب کاربری (مسدود)" : `حساب کاربری: ${account.displayName ?? ""}`}
        aria-label="حساب کاربری"
        className={`w-9 h-9 shrink-0 rounded-full inline-flex items-center justify-center text-white text-sm font-black shadow-sm bg-gradient-to-br from-teal-400 via-emerald-500 to-violet-600 ring-2 ${account.banned ? "ring-rose-400" : "ring-white/50 dark:ring-white/15"}`}
      >
        {initial}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => openAuthGate()}
      title="ورود با شماره تلفن"
      aria-label="ورود با شماره تلفن"
      className="w-9 h-9 shrink-0 rounded-full inline-flex items-center justify-center text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
    >
      <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c1.2-3.6 4.2-5.4 8-5.4s6.8 1.8 8 5.4" />
      </svg>
    </button>
  );
}

/**
 * آیا بین دو وضعیت تغییر «معناداری» هست که ارزش push داشته باشد؟
 * ⚡ مقایسه‌ی ارجاعیِ سطح-کلید (کلکسیون‌ها immutable آپدیت می‌شوند) تا اثرِ هر تغییر state،
 * یک stringify سنگین نباشد..activeSession و زمان‌نگارها/ایمیلِ سینک نادیده گرفته می‌شوند
 * (در payload ابری هم نیستند — stripStateForCloud).
 */
const PUSH_DATA_KEYS = [
  "subjects", "topics", "flashcards", "plans", "tasks", "sessions", "reviews", "achievements",
  "exams", "notes", "testLogs", "classBlocks", "mistakes", "habits", "journal", "capsules",
  "focusTree", "trash", "cram", "sourceDocuments", "remediationAttempts",
] as const;

export function needsPush(a: AppState, b: AppState): boolean {
  for (const k of PUSH_DATA_KEYS) {
    if (a[k] !== b[k]) return true;
  }
  const strip = (st: AppState["settings"]["supabase"]) =>
    st ? { ...st, lastSyncAt: 0, lastRemoteSeenAt: 0, email: "", baseRevision: 0, baseUserId: "", baseProject: "" } : st;
  const sa = { ...a.settings, supabase: strip(a.settings.supabase) };
  const sb = { ...b.settings, supabase: strip(b.settings.supabase) };
  return JSON.stringify(sa) !== JSON.stringify(sb);
}

/**
 * نسخه‌ی تازه‌ی اپ (سرویس‌ورکر در انتظار) را پیدا می‌کند تا بنر «به‌روزرسانی» نشان دهیم.
 * چون ناوبری کش-اول است، باز شدن همیشه آنی است و تازه‌سازی با انتخاب خود کاربر انجام می‌شود.
 */
function useSwUpdate() {
  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let cancelled = false;
    const watch = async () => {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg || cancelled) return;
        if (reg.waiting) {
          setUpdateReady(true);
          return;
        }
        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller && !cancelled) {
              setUpdateReady(true);
            }
          });
        });
      } catch {
        /* بدون سرویس‌ورکر هم اپ کار می‌کند */
      }
    };
    void watch();
    // هر بار که کاربر به اپ برمی‌گردد، یک‌بار دنبال نسخه‌ی تازه بگرد
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      navigator.serviceWorker
        .getRegistration()
        .then((r) => r?.update().catch(() => {}))
        .catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  const applyUpdate = useCallback(() => {
    try {
      const onChange = () => window.location.reload();
      navigator.serviceWorker.addEventListener("controllerchange", onChange, { once: true });
      void navigator.serviceWorker
        .getRegistration()
        .then((reg) => reg?.waiting?.postMessage({ type: "SKIP_WAITING" }))
        .catch(() => window.location.reload());
      // کمربند ایمنی: اگر تا ۳ ثانیه کنترلر عوض نشد، خودمان رفرش کن
      setTimeout(() => window.location.reload(), 3000);
    } catch {
      window.location.reload();
    }
  }, []);
  return { updateReady, applyUpdate };
}

/** میان‌بُرهای صفحه‌کلید: ۱..۶ تب‌ها · t تم · ? راهنما */
function useKeyboardShortcuts(go: (tab: Tab, opts?: { planSub?: PlanSubTab }) => void, toggleHelp: () => void) {
  const { state, updateSettings } = useStore();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const tabKeys: Record<string, Tab> = { "1": "home", "2": "plan", "3": "study", "4": "reviews", "5": "stats", "6": "exams" };
      const k = e.key === "?" || (e.shiftKey && e.key === "/") ? "?" : e.key;
      if (tabKeys[k]) {
        go(tabKeys[k]);
      } else if (k === "t" || k === "T") {
        const cur = state.settings.theme;
        updateSettings({ theme: cur === "dark" ? "light" : "dark" });
      } else if (k === "?") {
        e.preventDefault();
        toggleHelp();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, toggleHelp, state.settings.theme, updateSettings]);
}

function ShortcutsHelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const rows: { k: string; d: string }[] = [
    { k: "Ctrl/⌘ + K", d: "پالت فرمان و جستجوی سراسری" },
    { k: "1", d: "خانه" },
    { k: "2", d: "برنامه" },
    { k: "3", d: "مطالعه" },
    { k: "4", d: "مرور" },
    { k: "5", d: "آمار" },
    { k: "6", d: "امتحانات" },
    { k: "t", d: "تعویض تم روشن/تیره" },
    { k: "Esc", d: "بستن مودال/خروج از حالت تمرکز" },
    { k: "Space", d: "توقف/ادامه‌ی تایمر در حالت تمرکز عمیق" },
    { k: "؟", d: "همین راهنما" },
  ];
  return (
    <Modal open={open} onClose={onClose} title="⌨️ میان‌بُرهای صفحه‌کلید">
      <div className="flex flex-col divide-y divide-slate-100 dark:divide-slate-700/50">
        {rows.map((r) => (
          <div key={r.k} className="flex items-center justify-between py-2.5 text-sm">
            <span className="text-slate-600 dark:text-slate-300">{r.d}</span>
            <kbd className="text-[11px] px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-mono border border-slate-200 dark:border-slate-600" dir="ltr">{r.k}</kbd>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate-400 mt-3 leading-relaxed">میان‌برها وقتی داخل فیلدها هستی، کار نمی‌کنند.</p>
    </Modal>
  );
}

function Shell() {
  const { state, lastDeleted, undoDelete, updateSettings, exportData, markBackupDone, toast } = useStore();
  const { toasts } = useToasts();
  // 🌸 تم فصلی — فقط اگر کاربر خاموشش نکرده باشد و امروز، روزِ فصلی باشد
  const season = state.settings.seasonalThemes !== false ? seasonOf(todayKey()) : null;
  // بکاپ اضطراریِ صفحه‌ی کرش: داده را نجات می‌دهد و سررسید را هم به‌روز می‌کند
  const emergencyBackup = useCallback(() => {
    try {
      if (downloadTextFile(backupFileName(todayKey()), exportData())) {
        markBackupDone();
        toast("بکاپ اضطراری دانلود شد 💾", "✅");
      } else toast("دانلود ناموفق بود؛ دوباره تلاش کن", "⚠️");
    } catch {
      toast("دانلود ناموفق بود؛ دوباره تلاش کن", "⚠️");
    }
  }, [exportData, markBackupDone, toast]);
  const { topicById } = useLookups();
  // عمق‌لینک PWA: میانبرهای صفحه‌ی اصلی (?page=study|reviews|exams) صفحه‌ی مربوطه را باز می‌کنند
  const [nav, setNav] = useState<NavState>(() => {
    const params = typeof location !== "undefined" ? new URLSearchParams(location.search) : null;
    const page = params?.get("page") ?? null;
    const valid: Tab[] = ["home", "plan", "study", "reviews", "stats", "exams", "settings"];
    const tab = (valid as string[]).includes(page ?? "") ? (page as Tab) : "home";
    // لینکِ اشتراکی/دمی: ?open=simulator&demo=1 هم صفحه را باز می‌کند هم آن پنجره را.
    // اگر فقط `open` آمده باشد و صفحه‌ای مشخص نشده، صفحهٔ درست خودکار انتخاب می‌شود
    // (مثلاً لینکِ «شبیه‌ساز» نباید کاربر را روی خانهٔ بی‌ربط بگذارد).
    const open = (params?.get("open") ?? undefined) as OpenTarget | undefined;
    const tabForOpen: Partial<Record<OpenTarget, Tab>> = {
      exambank: "exams",
      simulator: "exams",
      cram: "exams",
      audio: "reviews",
      podcast: "reviews",
      autocard: "reviews",
      sources: "reviews",
      qbank: "reviews",
      tests: "study",
    };
    const finalTab = page ? tab : (open && tabForOpen[open]) || tab;
    return { tab: finalTab, planSub: "calendar", calendarDate: null, open };
  });
  const tabName = TABS.find((x) => x.id === nav.tab)?.label ?? "صفحه";
  useTheme();
  usePomodoroWatcher();
  useDailyReminders();
  useSupabaseAutoSync();
  usePlannerAccountInit();
  useStudyReporting();
  const { updateReady, applyUpdate } = useSwUpdate();

  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const go = useCallback((tab: Tab, opts?: { planSub?: PlanSubTab; date?: string; reviewSub?: "reviews" | "cards" | "mistakes"; reviewTopic?: string; library?: boolean; hub?: "sketches" | "labs"; open?: OpenTarget }) => {
    setNav((n) => ({ tab, planSub: opts?.planSub ?? n.planSub, calendarDate: opts?.date ?? null, reviewSub: opts?.reviewSub, reviewTopic: opts?.reviewTopic, library: opts?.library, hub: opts?.hub, open: opts?.open }));
    window.scrollTo({ top: 0 });
  }, []);
  useKeyboardShortcuts(go, useCallback(() => setShortcutsOpen((v) => !v), []));
  useNativeNotificationSchedules(go);

  const navApi = useMemo(() => ({ ...nav, go }), [nav, go]);

  const a = state.activeSession;

  // تعداد مرورهای سررسید (مبحث + کارت) — هم برای نشانِ تب مرور، هم برای App Badge روی آیکون PWA
  // ⚡ حفظ‌شده: طبقه‌بندیِ هزاران مرور/کارت نباید با هر رندرِ Shell تکرار شود
  // مرورهای فاصله‌دار + تسک‌های «مرور» خودِ برنامه (همان‌هایی که در تب مرورها دیده می‌شوند)
  const dueReviews = useMemo(
    () => reviewLoad(state.reviews, state.tasks, todayKey(), state.activeSession?.taskId),
    [state.reviews, state.tasks, state.activeSession?.taskId],
  );
  const reviewsBadgeCount = useMemo(() => {
    const c = classifyCards(state.flashcards, todayKey());
    return dueReviews.overdue + dueReviews.today + c.overdue.length + c.due.length;
  }, [dueReviews, state.flashcards]);
  useEffect(() => {
    setReviewBadge(reviewsBadgeCount);
  }, [reviewsBadgeCount]);

  // لینکِ مستقیم: ?open=guide / ?open=whatsnew هم همان پنجرهٔ سراسری را باز می‌کند
  useEffect(() => {
    if (nav.open === "guide") setGuideOpen(true);
    else if (nav.open === "whatsnew") setWhatsNewOpen(true);
  }, [nav.open]);

  // هر صفحه‌ای می‌تواند با این رویدادها دیالوگِ سراسری را باز کند (بدونِ prop-drilling)
  useEffect(() => {
    const open = () => setGuideOpen(true);
    const openNotes = () => setWhatsNewOpen(true);
    window.addEventListener(OPEN_GUIDE_EVENT, open);
    window.addEventListener(OPEN_WHATS_NEW_EVENT, openNotes);
    return () => {
      window.removeEventListener(OPEN_GUIDE_EVENT, open);
      window.removeEventListener(OPEN_WHATS_NEW_EVENT, openNotes);
    };
  }, []);

  // ☰ منوی «همهٔ امکانات» — یک‌جا برای همه‌ی ویژگی‌هایی که جای اصلی در تب‌ها ندارند
  const [moreOpen, setMoreOpen] = useState(false);
  /** صفحهٔ راهنمای ویدیویی — از منو یا کارتِ خانه باز می‌شود */
  const [guideOpen, setGuideOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const moreSections: MoreMenuSection[] = useMemo(
    () =>
      MORE_MENU_LAYOUT.map((section) => ({
        id: section.id,
        title: section.title,
        items: section.items.map((item) => {
          const base = { id: item.id, label: item.label, icon: item.icon, hint: item.hint, desktopOnly: item.desktopOnly };
          switch (item.id) {
            case "library":
              return { ...base, onClick: () => go("plan", { planSub: "subjects", library: true }) };
            case "sketches":
              return { ...base, onClick: () => go("plan", { planSub: "subjects", hub: "sketches" }) };
            case "labs":
              return { ...base, onClick: () => go("plan", { planSub: "subjects", hub: "labs" }) };
            case "exambank":
              return { ...base, onClick: () => go("exams", { open: "exambank" }) };
            case "simulator":
              return { ...base, onClick: () => go("exams", { open: "simulator" }) };
            case "cram":
              return { ...base, onClick: () => go("exams", { open: "cram" }) };
            case "qbank":
              return { ...base, onClick: () => go("reviews", { reviewSub: "cards", open: "qbank" }) };
            case "audiostudio":
              return { ...base, onClick: () => go("reviews", { reviewSub: "reviews", open: "audio" }) };
            case "podcast":
              return { ...base, onClick: () => go("reviews", { reviewSub: "reviews", open: "podcast" }) };
            case "autocard":
              return { ...base, onClick: () => go("reviews", { reviewSub: "cards", open: "autocard" }) };
            case "sources":
              return { ...base, onClick: () => go("reviews", { reviewSub: "reviews", open: "sources" }) };
            case "tests":
              return { ...base, onClick: () => go("study", { open: "tests" }) };
            case "guide":
              return { ...base, onClick: () => setGuideOpen(true) };
            case "whatsnew":
              return { ...base, onClick: () => setWhatsNewOpen(true) };
            case "shortcuts":
              return { ...base, onClick: () => setShortcutsOpen(true) };
            case "settings":
              return { ...base, onClick: () => go("settings") };
            // پنجره‌های بدونِ تب (داخلِ ShortcutModals باز می‌شوند)
            case "journey":
            case "wrapped":
            case "skills":
            case "focus":
            case "textreader":
            case "studyroom":
              return { ...base, onClick: () => go(nav.tab, { open: item.id as OpenTarget }) };
            default:
              return { ...base, onClick: () => go("home") };
          }
        }),
      })).filter((section) => section.items.length > 0),
    [go, nav.tab],
  );

  return (
    <NavContext.Provider value={navApi}>
      <div className="relative isolate min-h-dvh text-slate-800 dark:text-slate-100 transition-colors" dir="rtl">
        {state.settings.pageBackgrounds && <PageBackdrop tab={nav.tab} planSub={nav.planSub} animated={state.settings.animateBackgrounds !== false} season={season ? season.id : null} />}
        {/* Top bar */}
        <header className="no-print sticky top-0 z-40 pt-[env(safe-area-inset-top)] bg-slate-50/70 dark:bg-slate-950/60 backdrop-blur-xl saturate-150 border-b border-slate-200/50 dark:border-white/10 shadow-[0_12px_40px_-18px_rgba(2,6,23,0.5)]">
          <div className="max-w-xl lg:max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
            {nav.tab === "settings" ? (
              <IconButton onClick={() => go("home")} title="بازگشت">
                <ChevronIcon dir="right" />
              </IconButton>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 shrink-0 rounded-2xl bg-gradient-to-br from-teal-400 via-teal-600 to-violet-600 text-white flex items-center justify-center font-black text-base shadow-[0_10px_24px_-8px_var(--acc-500)] ring-1 ring-white/40 dark:ring-white/20">م</div>
                <span className="font-extrabold truncate text-slate-800 dark:text-slate-50">برنامه‌ریز مطالعه</span>
              </div>
            )}
            <div className="flex items-center gap-1 shrink-0">
              <AccountChip onOpenSettings={() => go("settings")} />
              <AiAssistantTrigger />
              {nav.tab !== "settings" && <SearchTrigger />}
              {/* ☰ همهٔ امکانات — جای یک‌جایِ ویژگی‌هایی که «گوشه» افتاده بودند */}
              <MoreMenuButton onClick={() => setMoreOpen(true)} />
              {nav.tab !== "settings" && <AmbientTrigger />}
              {nav.tab !== "settings" && (
                <IconButton onClick={() => go("settings")} title="تنظیمات">
                  <SettingsIcon />
                </IconButton>
              )}
            </div>
          </div>
        </header>

        {/* بنر نسخه‌ی تازه — وقتی سرویس‌ورکر جدید در انتظار فعال‌سازی است */}
        {updateReady && (
          <div className="no-print sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-30 w-full bg-gradient-to-l from-violet-600 to-indigo-600 text-white text-sm shadow-md">
            <div className="max-w-xl mx-auto px-4 py-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-medium">✨ نسخه‌ی جدید آماده است!</span>
              <button
                type="button"
                onClick={applyUpdate}
                className="shrink-0 px-3 py-1 rounded-full bg-white/20 hover:bg-white/30 font-bold text-xs transition-colors"
              >
                🔄 به‌روزرسانی
              </button>
            </div>
          </div>
        )}

        {/* Active session banner */}
        {a && nav.tab !== "study" && (
          <SessionBanner session={a} topicName={(a.topicId != null ? topicById.get(a.topicId)?.name : null) ?? "مطالعه بدون درس"} pomodoro={state.settings.pomodoro} />
        )}

        {/* سربرگ چاپی — فقط در خروجی چاپ/PDF دیده می‌شود */}
        <div className="print-only max-w-xl mx-auto px-4 pt-2 pb-4">
          <div style={{ fontWeight: 800, fontSize: 16 }}>برنامه‌ریز مطالعه</div>
          <div style={{ fontSize: 11, color: "#475569" }}>{formatJalaliLong(todayKey())}</div>
          <hr style={{ marginTop: 8, borderColor: "#cbd5e1" }} />
        </div>

        <main key={nav.tab} className="animate-rise max-w-xl lg:max-w-4xl mx-auto px-4 pt-4 pb-36">
          {/* مرز خطا: کرشِ یک تب، بقیه‌ی اپ (ناوبری، بنر جلسه) را از کار نمی‌اندازد */}
          <ErrorBoundary key={nav.tab} tabName={tabName} onHome={() => go("home")} onBackup={emergencyBackup}>
            {nav.tab === "home" && <HomePage />}
            {nav.tab !== "home" && (
              <Suspense fallback={<PageSkeleton />}>
                {nav.tab === "plan" && <PlanPage />}
                {nav.tab === "study" && <StudyPage />}
                {nav.tab === "reviews" && <ReviewsPage key={`${nav.reviewSub ?? "reviews"}:${nav.reviewTopic ?? "all"}`} />}
                {nav.tab === "stats" && <StatsPage />}
                {nav.tab === "exams" && <ExamsPage />}
                {nav.tab === "settings" && <SettingsPage />}
              </Suspense>
            )}
          </ErrorBoundary>
        </main>

        {/* Bottom navigation */}
        <nav className="no-print fixed bottom-0 inset-x-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pointer-events-none">
          <div className="pointer-events-auto max-w-xl mx-auto grid grid-cols-6 h-16 rounded-[1.75rem] bg-white/80 dark:bg-slate-900/75 backdrop-blur-2xl saturate-150 border border-slate-200/70 dark:border-white/10 shadow-[0_20px_50px_-14px_rgba(2,6,23,0.5)] ring-1 ring-white/50 dark:ring-white/5">
            {TABS.map((t) => {
              const active = nav.tab === t.id;
              const Icon = t.icon;
                  const badge = t.id === "reviews" ? reviewsBadgeCount : 0;
              return (
                <button key={t.id} type="button" onClick={() => go(t.id)} className={cn("relative flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors", active ? "text-teal-600 dark:text-teal-400" : "text-slate-400 dark:text-slate-500")}>
                  <span className={cn("px-4 py-0.5 rounded-full transition-colors", active && "bg-gradient-to-l from-teal-500/15 to-violet-500/15 ring-1 ring-teal-500/30 dark:ring-teal-400/30")}>
                    <Icon />
                  </span>
                  <span className={cn(active && "font-bold")}>{t.label}</span>
                  {badge > 0 && <span className="absolute top-2 right-1/2 translate-x-4 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] flex items-center justify-center">{badge > 9 ? "۹+" : badge.toLocaleString("fa-IR")}</span>}
                </button>
              );
            })}
          </div>
        </nav>

        {/* دکمه‌ی شناور افزودن سریع — همه‌جا به‌جز تنظیمات */}
        {nav.tab !== "settings" && <QuickAddFab />}

        {/* نوار بازگردانی آخرین حذف (Undo) */}
        {lastDeleted && (
          <div className="no-print fixed bottom-36 inset-x-0 z-50 flex justify-center px-4">
            <div className="animate-slide-up bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-sm pl-2 pr-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-3">
              <span>{lastDeleted.action === "change" ? "برنامه بازچینی شد" : `«${lastDeleted.label}» حذف شد`}</span>
              <button type="button" onClick={undoDelete} className="font-bold text-teal-300 dark:text-teal-600 px-2 py-1 rounded-lg bg-white/10 dark:bg-slate-900/10">
                ↩️ بازگردانی
              </button>
            </div>
          </div>
        )}

        {/* Toasts */}
        <div className="no-print fixed bottom-20 inset-x-0 z-50 flex flex-col items-center gap-2 pointer-events-none px-4">
          {toasts.slice(-2).map((t) => (
            <div key={t.id} className="animate-slide-up bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-sm px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 max-w-sm">
              {t.icon && <span>{t.icon}</span>}
              {t.message}
            </div>
          ))}
        </div>

        {/* میکسر صداهای محیطی — سراسری است تا صدا بین صفحه‌ها ادامه داشته باشد */}
        <AmbientMixerModal />

        {/* جستجوی سراسری Commander (Ctrl+K) */}
        <CommandPalette />

        {/* یک دستیار مشترک برای همهٔ بخش‌ها؛ پنل گفت‌وگو فقط هنگام نیاز لود می‌شود */}
        <AiAssistant />
        <AuthModalHost />

        {/* راهنمای میان‌بُرهای صفحه‌کلید (؟) */}
        <ShortcutsHelpModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

        {/* ☰ منوی همهٔ امکانات — دسته‌بندی‌شده، بدونِ شلوغ‌کردنِ نوارِ پایین */}
        <MoreMenu open={moreOpen} onClose={() => setMoreOpen(false)} sections={moreSections} />

        {/* 🎬 ویدیوهای راهنما — از منو، از کارتِ خانه و با رویدادِ سراسری */}
        <GuideVideos open={guideOpen} onClose={() => setGuideOpen(false)} />

        {/* 🧭 پنجره‌های بدونِ تب (سفر، جمع‌بندی، نقشه، تمرکز، متن‌خوان، اتاقِ مطالعه، ثبتِ تست) */}
        {isShortcutTarget(nav.open) && (
          <ShortcutModals target={nav.open} onClose={() => go(nav.tab)} />
        )}

        {/* ✨ یادداشت‌های همین نسخه — وقتی از منو یا کارتِ خانه خواسته شود */}
        {whatsNewOpen && (
          <WhatsNewModal
            open
            // دستی باز شده: باید همیشه آخرین نسخه را نشان بدهد، نه فقط «دیده‌نشده»ها
            lastSeen={undefined}
            lastSeenChangelog={undefined}
            onClose={() => {
              setWhatsNewOpen(false);
              // همان رفتارِ «دیده شد» تا سیلِ خودکارِ بعدی دوباره بازش نکند
              updateSettings({ lastSeenVersion: APP_VERSION, lastSeenChangelogVersion: LATEST_CHANGELOG_VERSION });
            }}
          />
        )}

        {/* آنبوردینگ اولین نصب (کاربران قدیمی در store به‌صورت خودکار onboarded می‌شوند) */}
        {!state.settings.onboarded && (
          <Suspense fallback={null}>
            <Onboarding />
          </Suspense>
        )}

        {/* 🧭 تور ده دقیقه‌ی اول — یک‌بار بعد از آنبوردینگ */}
        {state.settings.onboarded && !state.settings.tourSeen && (
          <Suspense fallback={null}>
            <FirstUseTour />
          </Suspense>
        )}

        {/* «چی جدیده؟» — یک‌بار بعد از هر آپدیت (و فقط وقتی آنبوردینگ تمام شده) */}
        {state.settings.onboarded && (
          state.settings.lastSeenVersion !== APP_VERSION ||
          state.settings.lastSeenChangelogVersion !== LATEST_CHANGELOG_VERSION
        ) && (
          <WhatsNewModal
            open
            lastSeen={state.settings.lastSeenVersion}
            lastSeenChangelog={state.settings.lastSeenChangelogVersion}
            onClose={() => updateSettings({
              lastSeenVersion: APP_VERSION,
              lastSeenChangelogVersion: LATEST_CHANGELOG_VERSION,
            })}
          />
        )}
      </div>
    </NavContext.Provider>
  );
}

// ===== بنر جلسه‌ی فعال (بالای همه‌ی تب‌ها به‌جز مطالعه) =====
// ⚡ تیکِ ۱ ثانیه‌ای فقط همین بنرِ کوچک را رندر می‌کند، نه کل Shell را؛
// وقتی تایمر متوقف است اصلاً تیکی وجود ندارد.
const SessionBanner = memo(function SessionBanner({ session: a, topicName, pomodoro }: { session: ActiveSession; topicName: string; pomodoro: PomodoroSettings }) {
  const { go } = useNav();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!a.running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [a.running]);
  const ms = a.mode === "pomodoro" ? Math.max(0, phaseDurationMs(a, pomodoro) - phaseElapsedMs(a, now)) : totalStudyMs(a, now);
  return (
    <button type="button" onClick={() => go("study")} className="no-print sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-30 w-full bg-teal-600 text-white text-sm">
      <div className="max-w-xl mx-auto px-4 py-2 flex items-center justify-between">
        <span className="flex items-center gap-2">
          <span className={cn("w-2 h-2 rounded-full bg-white", a.running && "animate-pulse")} />
          {a.running ? "در حال مطالعه" : "متوقف"} · {topicName}
        </span>
        <span className="font-bold tabular-nums">{formatClock(ms)}</span>
      </div>
    </button>
  );
});

export default function App() {
  return (
    <ToastProvider>
      <StoreProvider>
        <AmbientProvider>
          <Shell />
        </AmbientProvider>
      </StoreProvider>
    </ToastProvider>
  );
}
