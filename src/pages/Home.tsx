import NextActionCard from "../components/NextActionCard";
import BirthdayBanner from "../components/BirthdayBanner";
import PlanningTools from "../components/PlanningTools";
import { eisenhowerQuads } from "../lib/decisions";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useStore } from "../store";
import { CramCard } from "../components/CramMode";
import { useNav } from "../nav";
import { openGuideVideos, openWhatsNew } from "../lib/appEvents";
import { Button, Card, Chip, ConfirmDialog, Modal, ProgressBar, RingProgress, SectionTitle, StatTile, Toggle } from "../components/ui";
import { faVersion } from "../lib/appVersion";
import { MonthlyGoalCard } from "../components/MonthlyGoalCard";
import StudyBuddy from "../components/StudyBuddy";
import FocusTree from "../components/FocusTree";
import HabitsCard from "../components/HabitsCard";
import JournalCard from "../components/JournalCard";
import NightPlanCard from "../components/NightPlanCard";
import { StudyGroupCard } from "../components/StudyGroupCard";
import { ExamCountdownCard, ExamTimeChip, SortableTasks, TaskRow } from "../components/shared";
import { diffDays, formatGregorian, formatJalaliLong, formatMinutes, toFa, todayKey } from "../lib/jalali";
import { compareExams, nextExam } from "../lib/exam";
import { QUOTES, quoteOfTheDay } from "../lib/quotes";
import { classifyReviews } from "../lib/srs";
import { completedTopics, computeStreak, dailyGoalProgress, daysBehind, minutesOnDate, plannedMinutesOnDate, totalMinutes, weeklyAdherence } from "../lib/stats";
import { catchUpSummary } from "../lib/catchUp";
import { seasonOf } from "../lib/seasons";
import { levelFromXp, levelTitle, xpStreakMultiplier } from "../lib/gamification";
import { DEFAULT_HOME_LAYOUT, HOME_CARD_META, moveHomeCard, resolveHomeLayout } from "../lib/homeLayout";
import { backupFileName, backupStatus, downloadTextFile, hasMeaningfulData } from "../lib/backup";
import { cn } from "../utils/cn";
import type { HomeCardId, StudyTask } from "../types";

function topicNameOf(state: { topics: { id: string; name: string }[] }, t: StudyTask): string {
  return state.topics.find((x) => x.id === t.topicId)?.name ?? "مبحث";
}

function streakGardenStage(streak: number): { icon: string; label: string; nextAt: number | null } {
  if (streak >= 30) return { icon: "🌸", label: "باغ پرشکوفه", nextAt: null };
  if (streak >= 14) return { icon: "🌲", label: "درخت تنومند", nextAt: 30 };
  if (streak >= 7) return { icon: "🌳", label: "درختچه", nextAt: 14 };
  if (streak >= 3) return { icon: "🪴", label: "نهال", nextAt: 7 };
  if (streak >= 1) return { icon: "🌿", label: "جوانه", nextAt: 3 };
  return { icon: "🌱", label: "بذر آماده", nextAt: 1 };
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "شب‌بخیر";
  if (h < 12) return "صبح‌بخیر";
  if (h < 17) return "ظهر‌بخیر";
  if (h < 21) return "عصر‌بخیر";
  return "شب‌بخیر";
}

/** یادآور بکاپ در خانه — فقط وقتی بکاپ خودکار خاموش و سررسید گذشته است */
function BackupNudge() {
  const { state, exportData, markBackupDone, toast } = useStore();
  const [snoozed, setSnoozed] = useState(false);
  const ab = state.settings.autoBackup;
  // بکاپ خودکارِ روشن، خودش دانلود + اطلاع‌رسانی می‌کند؛ این بنر برای حالت خاموش است
  const eff = backupStatus({ ...ab, enabled: true });
  if (snoozed || !ab.enabled || !eff.due || !hasMeaningfulData(state)) return null;
  const takeBackup = () => {
    try {
      if (downloadTextFile(backupFileName(todayKey()), exportData())) {
        markBackupDone();
        toast("دانلود درخواست شد؛ فایل را در دانلودها بررسی و جای امنی نگه دار", "✅");
      } else toast("دانلود ناموفق بود؛ از تنظیمات ← داده‌ها تلاش کن", "⚠️");
    } catch {
      toast("دانلود ناموفق بود؛ از تنظیمات ← داده‌ها تلاش کن", "⚠️");
    }
  };
  return (
    <Card className="mb-4 border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20">
      <div className="text-[13px] font-bold text-amber-800 dark:text-amber-200">
        🕐 {eff.daysSince == null ? "هنوز هیچ بکاپی نداری!" : `${toFa(eff.daysSince)} روز از آخرین بکاپ گذشته`}
      </div>
      <p className="text-[11px] text-amber-700/80 dark:text-amber-300/70 mt-1 leading-relaxed">
        ذخیرهٔ محلی جای بکاپ خارج از دستگاه را نمی‌گیرد. فایل را در دانلودها بررسی کن؛ اپ نمی‌تواند ذخیره‌شدن آن را تأیید کند.
      </p>
      <div className="flex gap-2 mt-2.5">
        <Button size="sm" onClick={takeBackup}>💾 بکاپ بگیر</Button>
        <Button size="sm" variant="ghost" onClick={() => setSnoozed(true)}>بعداً</Button>
      </div>
    </Card>
  );
}

export default function HomePage() {
  const { state, startSession, logManualSession, replanPlan, toast, reorderTasks, updateSettings } = useStore();
  const { go } = useNav();
  const today = todayKey();
  const [replanOpen, setReplanOpen] = useState(false);
  const [quoteOffset, setQuoteOffset] = useState(0);
  const [taskView, setTaskView] = useState<"list" | "matrix">("list");
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [quickTopicId, setQuickTopicId] = useState<string>(() => {
    const last = [...state.sessions].reverse().find((s) => s.topicId)?.topicId;
    return last ?? state.topics[0]?.id ?? "";
  });

  const todayTasks = useMemo(
    () => state.tasks.filter((t) => t.date === today).sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || a.order - b.order),
    [state.tasks, today],
  );
  const overdueTasks = useMemo(() => state.tasks.filter((t) => t.date < today && t.status === "pending"), [state.tasks, today]);
  const pendingAll = useMemo(() => state.tasks.filter((t) => t.status === "pending").sort((a, b) => a.date.localeCompare(b.date)), [state.tasks]);
  const quads = useMemo(() => eisenhowerQuads(pendingAll, today), [pendingAll, today]);
  const planned = plannedMinutesOnDate(state.tasks, today);
  const studied = minutesOnDate(state.sessions, today);
  const pct = planned > 0 ? Math.min(100, Math.round((studied / planned) * 100)) : 0;
  const goal = state.settings.dailyGoalMinutes;
  const goalState = dailyGoalProgress(studied, goal);
  const ringPct = planned > 0 ? pct : goalState.pct;
  const reviews = classifyReviews(state.reviews, today);
  const reviewsCount = reviews.today.length + reviews.overdue.length;
  const streak = computeStreak(state.sessions, today, state.settings.streakFreezes, state.settings.streakFreezeDates, state.settings.streakFreezeBoughtOn);
  const behind = daysBehind(state.tasks, today);
  const catchUp = useMemo(() => catchUpSummary(state.tasks, state.plans, today), [state.tasks, state.plans, today]);
  const activePlans = state.plans.filter((p) => !p.archived && p.endDate >= today);
  const level = levelFromXp(state.settings.xp);
  const upcomingExams = useMemo(() => state.exams.filter((e) => e.date >= today).sort(compareExams), [state.exams, today]);
  /** نزدیک‌ترین امتحان برای تایمر شمارش معکوس (بر اساس ساعت، اگر ثبت شده باشد) */
  const nextExamTarget = useMemo(() => nextExam(state.exams), [state.exams]);
  const layout = useMemo(() => resolveHomeLayout(state.settings.homeLayout), [state.settings.homeLayout]);
  const examCountdown = (date: string) => {
    const d = diffDays(today, date);
    if (d === 0) return { text: "امروز", urgent: true };
    if (d === 1) return { text: "فردا", urgent: true };
    return { text: `${toFa(d)} روز دیگر`, urgent: d <= 3 };
  };

  const onStart = (task: StudyTask) => {
    if (state.activeSession) {
      toast("یک جلسه مطالعه فعال داری. ابتدا آن را پایان بده.", "⏳");
      go("study");
      return;
    }
    startSession(task.topicId, "free", task.id);
    go("study");
  };

  const handleReplan = () => {
    const planIds = new Set(overdueTasks.map((t) => t.planId).filter(Boolean) as string[]);
    if (planIds.size === 0) {
      toast("این تسک‌ها به برنامه‌ای متصل نیستند؛ از منوی هر تسک آن را جابه‌جا کن.", "ℹ️");
      return;
    }
    planIds.forEach((id) => replanPlan(id));
    toast("برنامه با توجه به زمان باقی‌مانده دوباره توزیع شد", "✅");
  };

  const setLayout = (next: { id: HomeCardId; visible: boolean }[]) => updateSettings({ homeLayout: next });

  // کارت‌های خانه — ترتیب و دیده‌شدن‌شان از چیدمان شخصی کاربر می‌آید
  const blocks: Record<HomeCardId, ReactNode> = {
    quote: (
      <Card className="mb-4 overflow-hidden border-teal-200/70 dark:border-teal-800/40 bg-gradient-to-l from-teal-50/90 via-white to-white dark:from-teal-950/40 dark:via-slate-800/80 dark:to-slate-800/80">
        <div className="flex items-start gap-3">
          <span className="text-2xl leading-none text-teal-500 dark:text-teal-400 select-none">❝</span>
          <div className="flex-1 min-w-0">
            <p className="text-[15px] leading-7 font-medium text-slate-700 dark:text-slate-100">{quoteOfTheDay(today, quoteOffset).text}</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-teal-600 dark:text-teal-300">{quoteOfTheDay(today, quoteOffset).author ?? "انگیزه‌ی امروز"}</div>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                <span className="hidden sm:inline">هر روز یک جمله‌ی تازه · {toFa(QUOTES.length)} جمله آماده داریم</span>
                <button
                  type="button"
                  onClick={() => setQuoteOffset((o) => o + 1)}
                  className="px-2 py-1 rounded-lg bg-teal-50 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300 font-medium hover:bg-teal-100 dark:hover:bg-teal-900/60 transition-colors text-[11px]"
                  title="نمایش جمله‌ی بعدی"
                >
                  🔄 بعدی
                </button>
              </div>
            </div>
          </div>
        </div>
      </Card>
    ),
    buddy: <StudyBuddy />,
    tree: (
      <div className="mt-4">
        <FocusTree />
      </div>
    ),
    replan: behind > 0 ? (
      <Card className="mb-4 border-amber-200 dark:border-amber-800/50 bg-amber-50/70 dark:bg-amber-900/20">
        <div className="flex items-center gap-3">
          <span className="text-2xl">⚠️</span>
          <div className="flex-1">
            <div className="font-bold text-amber-800 dark:text-amber-200 text-sm">{toFa(behind)} روز از برنامه عقب افتاده‌ای</div>
            <div className="text-xs text-amber-700/80 dark:text-amber-300/80 mt-0.5 leading-relaxed">
              {catchUp.feasible ? (
                <>
                  {toFa(overdueTasks.length)} مبحث انجام‌نشده ≈ {formatMinutes(catchUp.overdueMinutes)}.
                  {" "}با <b>{formatMinutes(catchUp.dailyExtra)}</b> اضافه در روز، ظرف {toFa(catchUp.daysLeft)} روز جمع می‌شود.
                </>
              ) : (
                <>{toFa(overdueTasks.length)} مبحث انجام‌نشده ≈ {formatMinutes(catchUp.overdueMinutes)} — با فشرده‌سازی واقع‌بینانه از بازه‌ی فعلی بیشتر است؛ برنامه را مجدد تنظیم کنم؟</>
              )}
            </div>
          </div>
          <Button size="sm" onClick={() => setReplanOpen(true)}>
            تنظیم مجدد
          </Button>
        </div>
      </Card>
    ) : null,
    progress: (
      <Card className="mb-4 bg-gradient-to-br from-teal-600 to-teal-700 dark:from-teal-700 dark:to-teal-900 text-white border-0">
        <div className="flex items-center gap-4">
          <RingProgress value={ringPct} size={96} stroke={9} color="#ffffff">
            <div className="text-center">
              <div className="text-xl font-extrabold">{toFa(ringPct)}٪</div>
            </div>
          </RingProgress>
          <div className="flex-1">
            <div className="text-teal-100 text-xs mb-1">مطالعه امروز</div>
            <div className="text-lg font-bold leading-snug">
              {formatMinutes(studied)}
              {planned > 0 && <span className="text-teal-100 font-normal text-sm"> از {formatMinutes(planned)}</span>}
            </div>
            <div className="mt-3">
              <ProgressBar value={pct} color="#ffffff" className="bg-white/25" height="h-2" />
            </div>
            {goal > 0 ? (
              <div className="mt-2.5">
                <div className="flex items-center justify-between text-[11px] text-teal-100 mb-1">
                  <span>🎯 هدف روزانه: {formatMinutes(studied)} از {formatMinutes(goal)}</span>
                  <span className={cn(goalState.done && "font-bold")}>{goalState.done ? "✅ انجام شد" : `${toFa(goalState.remaining)} دقیقه مانده`}</span>
                </div>
                <ProgressBar value={goalState.pct} color="#ffffff" className="bg-white/25" height="h-1.5" />
              </div>
            ) : (
              <button type="button" onClick={() => go("settings")} className="text-[11px] text-teal-100 underline underline-offset-4 mt-2">
                🎯 برای امروزت هدف مطالعه تعیین کن
              </button>
            )}
            {planned === 0 && goal === 0 && <div className="text-[11px] text-teal-100 mt-2">برای امروز برنامه‌ای ثبت نشده است.</div>}
          </div>
        </div>
      </Card>
    ),
    examCountdown: state.settings.examTimer.enabled && nextExamTarget ? (
      <ExamCountdownCard exam={nextExamTarget} onOpen={() => go("exams")} />
    ) : null,
    monthlyGoal: <MonthlyGoalCard />,
    quickActions: (
      <div className="grid grid-cols-2 gap-3 mb-2">
        <Card onClick={() => go("reviews")} className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center text-xl">🔁</div>
          <div>
            <div className="font-bold text-slate-800 dark:text-slate-100">{toFa(reviewsCount)} مرور</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              برای امروز{reviews.overdue.length > 0 && <span className="text-rose-500"> ({toFa(reviews.overdue.length)} عقب‌افتاده)</span>}
            </div>
          </div>
        </Card>
        <Card onClick={() => go("study")} className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-teal-100 dark:bg-teal-900/40 flex items-center justify-center text-xl">{state.activeSession ? "⏳" : "▶️"}</div>
          <div>
            <div className="font-bold text-slate-800 dark:text-slate-100">{state.activeSession ? "جلسه فعال" : "مطالعه آزاد"}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{state.activeSession ? "ادامه بده" : "شروع تایمر"}</div>
          </div>
        </Card>
      </div>
    ),
    // 📚 ورودیِ محتوای آمادهٔ مطالعه — بانکِ سؤال و درسنامه‌های کتابخانه.
    // عمداً در صفحهٔ اول است تا فیچرهای محتوا زیرِ تب‌ها گم نشوند؛ کاربر می‌تواند
    // از «چیدمانِ صفحهٔ خانه» خاموشش کند یا جابه‌جایش کند.
    contentLibrary: (
      <Card className="mb-4" data-testid="home-content-library">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-50">📚 محتوای آمادهٔ مطالعه</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              بانکِ سؤالِ پره‌انترنی/دستیاری، درسنامه‌ها و اسکچ‌نوت‌های رفرنس و شبیه‌سازهای بالینی — با ثبتِ زمانِ مطالعه در اپ
            </p>
          </div>
          <Chip color="#6366f1" className="shrink-0 font-bold">تازه در {faVersion()}</Chip>
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3">
          <Button size="sm" onClick={() => go("exams", { open: "exambank" })}>🏥 بانکِ سؤال</Button>
          <Button size="sm" variant="outline" onClick={() => go("plan", { planSub: "subjects", library: true })}>
            📖 درسنامه‌ها
          </Button>
          <Button size="sm" variant="outline" onClick={() => go("plan", { planSub: "subjects", hub: "sketches" })}>
            🎨 اسکچ‌نوت‌ها
          </Button>
          <Button size="sm" variant="outline" onClick={() => go("plan", { planSub: "subjects", hub: "labs" })}>
            🧪 آزمایشگاه
          </Button>
          {/* 🎬 راهنما برای کاربرِ تازه — پخشِ داخلِ اپ، نه لینکِ بیرونی */}
          <Button size="sm" variant="outline" className="col-span-2" onClick={() => openGuideVideos()}>
            🎬 ویدیوهای راهنمای اپ
          </Button>
        </div>
        <button
          type="button"
          onClick={() => openWhatsNew()}
          className="mt-2 text-[11px] text-indigo-600 dark:text-indigo-300 underline underline-offset-4"
        >
          ✨ چه چیزهایی در این نسخه تازه شد؟
        </button>
      </Card>
    ),
    night: <NightPlanCard />,
    exams: upcomingExams.length > 0 ? (
      <>
        <SectionTitle
          action={
            <button type="button" onClick={() => go("exams")} className="text-xs text-teal-600 dark:text-teal-400 font-medium">
              تقویم ←
            </button>
          }
        >
          امتحانات پیش‌رو
        </SectionTitle>
        {upcomingExams.length === 0 ? (
          <Card onClick={() => go("exams")} className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-rose-100 dark:bg-rose-900/40 flex items-center justify-center text-xl">📝</div>
            <div>
              <div className="font-bold text-slate-800 dark:text-slate-100">هنوز امتحانی ثبت نشده</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">روی تقویم علامتشان بزن تا روزهای مانده را اینجا ببینی.</div>
            </div>
          </Card>
        ) : (
          <div className="flex flex-col gap-2">
            {upcomingExams.slice(0, 3).map((e, i) => {
              const c = examCountdown(e.date);
              return (
                <Card key={e.id} onClick={() => go("exams")} className={cn("flex items-center gap-3", i === 0 && "ring-1 ring-rose-300/60 dark:ring-rose-700/40")}>
                  <div className="w-11 h-11 rounded-2xl flex items-center justify-center text-lg shrink-0" style={{ backgroundColor: (e.color ?? "#ef4444") + "22" }}>
                    📝
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-slate-800 dark:text-slate-100 text-sm flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{e.title}</span>
                      <ExamTimeChip exam={e} />
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{formatJalaliLong(e.date)}</div>
                  </div>
                  <span className={cn("text-xs px-2.5 py-1 rounded-full font-bold shrink-0", c.urgent ? "bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-300" : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300")}>
                    {c.text}
                  </span>
                </Card>
              );
            })}
          </div>
        )}
      </>
    ) : null,
    tasks: (
      <>
        <SectionTitle
          action={
            <div className="flex items-center gap-2">
              <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px]">
                <button type="button" onClick={() => setTaskView("list")} className={cn("px-2.5 py-1 rounded-lg font-medium", taskView === "list" ? "bg-white dark:bg-slate-700 shadow text-teal-600 dark:text-teal-300" : "text-slate-400")}>فهرست</button>
                <button type="button" onClick={() => setTaskView("matrix")} className={cn("px-2.5 py-1 rounded-lg font-medium", taskView === "matrix" ? "bg-white dark:bg-slate-700 shadow text-teal-600 dark:text-teal-300" : "text-slate-400")}>ماتریس</button>
              </div>
              <button type="button" onClick={() => go("plan", { planSub: "day" })} className="text-xs text-teal-600 dark:text-teal-400 font-medium">
                🌤️ روز من ←
              </button>
              <button type="button" onClick={() => go("plan", { planSub: "calendar", date: today })} className="text-xs text-teal-600 dark:text-teal-400 font-medium">
                تقویم ←
              </button>
            </div>
          }
        >
          کارهای امروز
        </SectionTitle>
        {taskView === "list" && todayTasks.length === 0 ? (
          <Card className="text-center py-8">
            <div className="text-3xl mb-2">🗓️</div>
            <div className="font-semibold text-slate-700 dark:text-slate-200 text-sm">برای امروز کاری برنامه‌ریزی نشده</div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
              {state.subjects.length === 0 ? "ابتدا درس و مبحث اضافه کن، سپس یک برنامه بساز." : "یک برنامه بساز یا از تقویم مبحث اضافه کن."}
            </p>
            <div className="flex justify-center gap-2">
              {state.subjects.length === 0 ? (
                <Button size="sm" onClick={() => go("plan", { planSub: "subjects" })}>
                  افزودن اولین درس
                </Button>
              ) : (
                <>
                  <Button size="sm" onClick={() => go("plan", { planSub: "plans" })}>
                    ساخت برنامه
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => go("plan", { planSub: "calendar", date: today })}>
                    افزودن دستی
                  </Button>
                </>
              )}
            </div>
          </Card>
        ) : taskView === "list" ? (
          <SortableTasks tasks={todayTasks} onReorder={reorderTasks} renderRow={(t) => <TaskRow key={t.id} task={t} onStart={onStart} />} />
        ) : (
          <div>
            <div className="grid grid-cols-2 gap-2">
              {quads.map((q) => (
                <div key={q.key} className="rounded-2xl border border-slate-200/70 dark:border-slate-700/60 bg-white dark:bg-slate-800/80 p-2.5 min-h-28">
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: q.color }} />
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 leading-tight">{q.icon} {q.label}</span>
                  </div>
                  <div className="text-[9px] text-slate-400 mb-2">{q.hint}</div>
                  <div className="flex flex-col gap-1">
                    {q.items.slice(0, 3).map((t) => (
                      <div key={t.id} className="text-[10px] text-slate-600 dark:text-slate-300 truncate bg-slate-50 dark:bg-slate-700/50 rounded-lg px-1.5 py-1">
                        {topicNameOf(state, t)}
                      </div>
                    ))}
                    {q.items.length > 3 && <div className="text-[9px] text-slate-400">و {toFa(q.items.length - 3)} مورد دیگر…</div>}
                    {q.items.length === 0 && <div className="text-[10px] text-slate-300 dark:text-slate-600 text-center py-1.5">خالی</div>}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-slate-400 mt-2 leading-relaxed">
              فوری یعنی امروز یا عقب‌افتاده؛ مهم را از منوی هر کار با ⭐ علامت بزن. همه‌ی کارهای در انتظار (نه فقط امروز) اینجا دیده می‌شوند.
            </p>
          </div>
        )}
      </>
    ),
    overdue: overdueTasks.length > 0 ? (
      <>
        <SectionTitle>عقب‌افتاده‌ها</SectionTitle>
        <div className="flex flex-col gap-2">
          {overdueTasks.slice(0, 5).map((t) => (
            <TaskRow key={t.id} task={t} onStart={onStart} compact />
          ))}
          {overdueTasks.length > 5 && <div className="text-xs text-slate-400 text-center">و {toFa(overdueTasks.length - 5)} مورد دیگر…</div>}
        </div>
      </>
    ) : null,
    habits: <HabitsCard />,
    journal: <JournalCard />,
    stats: (
      <>
        <SectionTitle>وضعیت کلی</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          {(() => {
            const garden = streakGardenStage(streak);
            const subText =
              state.settings.streakFreezes > 0
                ? `${garden.label} · ❄️ ${toFa(state.settings.streakFreezes)} یخ‌زدگی`
                : garden.nextAt != null
                  ? `${garden.label} (${toFa(garden.nextAt - streak)} روز تا مرحله بعد)`
                  : `${garden.label} · ادامه بده!`;
            return <StatTile icon={`🔥 ${garden.icon}`} label="Streak و باغچه" value={`${toFa(streak)} روز`} sub={subText} />;
          })()}
          <StatTile icon="⏱" label="مجموع مطالعه" value={formatMinutes(totalMinutes(state.sessions))} />
          <StatTile icon="✅" label="مباحث تکمیل‌شده" value={`${toFa(completedTopics(state.topics))} از ${toFa(state.topics.length)}`} />
          <StatTile icon="📈" label="تحقق برنامه هفتگی" value={`${toFa(weeklyAdherence(state.tasks, today))}٪`} sub={activePlans.length > 0 ? `${toFa(activePlans.length)} برنامه فعال` : undefined} />
        </div>
      </>
    ),
  };

  const season = state.settings.seasonalThemes !== false ? seasonOf(today) : null;

  return (
    <div className="pb-6">
      <CramCard />
      <BirthdayBanner />

      <Card className="mb-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">⚡ ثبت فوق‌سریع</div>
          {state.topics.length > 0 && (
            <select
              value={quickTopicId}
              onChange={(e) => setQuickTopicId(e.target.value)}
              className="max-w-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs"
            >
              <option value="">مطالعه عمومی</option>
              {state.topics.slice(0, 40).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="grid grid-cols-4 gap-2">
          {[15, 30, 45, 60].map((mins) => (
            <button
              key={mins}
              type="button"
              onClick={() => {
                logManualSession(quickTopicId || null, mins);
                toast(`✅ ${toFa(mins)} دقیقه مطالعه ثبت شد`);
              }}
              className="rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 py-2 text-xs font-extrabold transition-colors"
            >
              +{toFa(mins)} د
            </button>
          ))}
        </div>
      </Card>

      <StudyGroupCard />

      {season && (
        <div className={cn("mb-4 rounded-2xl border p-3.5", season.banner)}>
          <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
            {season.emoji} {season.greeting}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mt-1">{season.note}</p>
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between mb-5">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-800 dark:text-slate-50">{greeting()} 👋</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {formatJalaliLong(today)} <span className="text-[11px] text-slate-400" dir="ltr">· {formatGregorian(today)}</span>
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLayoutOpen(true)}
              title="شخصی‌سازی خانه"
              className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-700/70 text-slate-500 dark:text-slate-300 text-sm hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              ⚙️
            </button>
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 font-medium">
              ⭐ سطح {toFa(level.level)} · {levelTitle(level.level)}
            </span>
          </div>
          <span className="text-[10px] text-slate-400">
            {toFa(state.settings.xp)} XP
            {xpStreakMultiplier(streak) > 1 && (
              <span className="text-amber-600 dark:text-amber-400 font-bold" title="ضریب پاداش زنجیره برای امتیازِ دقیقه‌های مطالعه">
                {" "}· ⚡ ×{toFa(String(xpStreakMultiplier(streak)).replace(".", "٫"))} زنجیره
              </span>
            )}
          </span>
        </div>
      </div>

      <NextActionCard />
      <PlanningTools />
      {/* کارت‌ها با چیدمان شخصی کاربر — در دسکتاپ (lg) دو ستونه می‌شوند */}
      <div className="lg:grid lg:grid-cols-2 lg:gap-x-4 lg:items-start">
        {layout
          .filter((l) => l.visible)
          .map((l) => (
            <Fragment key={l.id}>{blocks[l.id]}</Fragment>
          ))}
      </div>

      <BackupNudge />
      <ConfirmDialog
        open={replanOpen}
        onClose={() => setReplanOpen(false)}
        title="تنظیم مجدد برنامه"
        message={`${toFa(behind)} روز عقب افتاده‌ای. مباحث انجام‌نشده با توجه به روزهای باقی‌مانده تا پایان برنامه دوباره توزیع می‌شوند. کارهای انجام‌شده دست‌نخورده می‌مانند.`}
        confirmLabel="بله، دوباره برنامه‌ریزی کن"
        onConfirm={handleReplan}
      />

      {/* ویرایش چیدمان خانه */}
      <Modal
        open={layoutOpen}
        onClose={() => setLayoutOpen(false)}
        title="🏠 چیدمان خانه"
        footer={
          <Button
            variant="ghost"
            onClick={() => {
              setLayout(DEFAULT_HOME_LAYOUT.map((c) => ({ ...c })));
              toast("چیدمان به حالت پیش‌فرض برگشت", "🏠");
            }}
          >
            بازگشت به پیش‌فرض
          </Button>
        }
      >
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3 leading-relaxed">
          کارت‌هایی که نمی‌خواهی خاموش کن و با ↑↓ ترتیبشان را عوض کن تا خانه دقیقاً همان‌طور شود که دوست داری.
        </p>
        <div className="flex flex-col gap-1.5 max-h-[55vh] overflow-y-auto">
          {layout.map((l) => {
            const meta = HOME_CARD_META.find((m) => m.id === l.id)!;
            return (
              <div
                key={l.id}
                className="flex items-center gap-2 rounded-xl border border-slate-200/70 dark:border-slate-700/60 bg-white dark:bg-slate-800/60 px-3 py-2"
              >
                <span className="text-lg w-7 text-center">{meta.icon}</span>
                <span className="flex-1 text-sm font-medium text-slate-700 dark:text-slate-200">{meta.label}</span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    title="بالا"
                    onClick={() => setLayout(moveHomeCard(layout, l.id, -1))}
                    className="w-7 h-7 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-600 dark:hover:text-slate-200 text-xs"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    title="پایین"
                    onClick={() => setLayout(moveHomeCard(layout, l.id, 1))}
                    className="w-7 h-7 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-600 dark:hover:text-slate-200 text-xs"
                  >
                    ↓
                  </button>
                </div>
                <Toggle
                  checked={l.visible}
                  label={meta.label}
                  onChange={(v) => setLayout(layout.map((c) => (c.id === l.id ? { ...c, visible: v } : c)))}
                />
              </div>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
