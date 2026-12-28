import { Suspense, lazy, memo, useEffect, useMemo, useRef, useState } from "react";
import { useLookups, useStore } from "../store";
import { useNav } from "../nav";
import { Button, Card, ConfirmDialog, Modal, PauseIcon, PlayIcon, PlusIcon, SectionTitle, Segmented, TimerIcon } from "../components/ui";
import { KindPicker, RatingPicker } from "../components/shared";
import { AmbientQuickCard } from "../components/ambient";
import { beep, notify } from "../lib/notify";
import { useWakeLock } from "../lib/wakeLock";
import { formatClock, formatJalaliShort, formatMinutes, relativeDayLabel, toFa, todayKey } from "../lib/jalali";
import { goldenHours } from "../lib/goldenHours";
import { leafTopics } from "../lib/topics";
import { RATING_LABEL, TASK_KIND_ICON, type ActiveSession, type Rating, type SessionMode, type StudyKind } from "../types";
import { phaseDurationMs, phaseElapsedMs, totalStudyMs } from "../lib/sessionTime";
import { cn } from "../utils/cn";
import FocusTree from "../components/FocusTree";
import VoiceLog from "../components/VoiceLog";
import { useRequireLogin } from "../components/LoginGate";
import NotesPanel from "../components/NotesPanel";
import TestLogModal from "../components/TestLogModal";
// ⚡ ابزارهای سنگین (تماشای آسمان، متن‌خوان، اتاق دونفره) فقط با باز کردنشان لود می‌شوند
const FocusMode = lazy(() => import("../components/FocusMode"));
const TextReader = lazy(() => import("../components/TextReader"));
const StudyRoomModal = lazy(() => import("../components/StudyRoom"));

const PHASE_LABEL = { work: "زمان مطالعه", short: "استراحت کوتاه", long: "استراحت طولانی" } as const;

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

interface SessionSummary {
  minutes: number;
  rating: Rating | null;
  due: string | null;
  distractions?: number;
  /** مبحثِ جلسه (برای پیشنهاد ثبت تست) */
  topicId?: string | null;
  /** مرورِ در انتظارِ همین مبحث که دست‌نخورده سر جایش ماند (جلسه مرور نبود) */
  keptReviewDue?: string | null;
}

export default function StudyPage() {
  const { state } = useStore();
  const { go } = useNav();
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [testLogOpen, setTestLogOpen] = useState(false);
  return (
    <>
      {state.activeSession?.targetMinutes && <p className="text-sm text-teal-700 mb-3">هدف این نوبت: {toFa(state.activeSession.targetMinutes)} دقیقه؛ پایان و ثبت جلسه با انتخاب توست.</p>}
      {state.activeSession ? <ActiveSessionView session={state.activeSession} onFinished={setSummary} /> : <StartView />}
      <Modal
        open={!!summary && !testLogOpen}
        onClose={() => setSummary(null)}
        title="جلسه ثبت شد 🎉"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSummary(null)}>
              جلسه جدید
            </Button>
            <Button
              onClick={() => {
                setSummary(null);
                go("home");
              }}
            >
              بازگشت به خانه
            </Button>
          </>
        }
      >
        {summary && (
          <div className="text-sm text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
            <div>⏱ {formatMinutes(summary.minutes)} مطالعه ثبت شد (+{toFa(summary.minutes)} XP)</div>
            {summary.rating != null && <div>🧠 ارزیابی: {RATING_LABEL[summary.rating]}</div>}
            {(summary.distractions ?? 0) > 0 && <div>🙈 حواس‌پرتی ثبت‌شده: {toFa(summary.distractions!)} بار — در آمار می‌بینی روندش کمتر می‌شود یا نه</div>}
            {summary.due ? (
              <div>🔁 مرور بعدی: <b>{formatJalaliShort(summary.due)}</b> ({relativeDayLabel(summary.due)})</div>
            ) : summary.keptReviewDue ? (
              <div>
                🔁 مرورِ این مبحث دست‌نخورده ماند: <b>{formatJalaliShort(summary.keptReviewDue)}</b> ({relativeDayLabel(summary.keptReviewDue)})
                <span className="block text-[10px] text-slate-400 mt-0.5">
                  خواندن جای مرور کردن را نمی‌گیرد؛ زنجیره‌ی مرور با ثبت «🔁 مرور» جلو می‌رود.
                </span>
              </div>
            ) : (
              <div>زمان این جلسه بدون درس در آمار ثبت شد؛ مروری برای آن ساخته نمی‌شود.</div>
            )}
            <button
              type="button"
              onClick={() => setTestLogOpen(true)}
              className="w-full mt-2 py-2.5 rounded-xl bg-gradient-to-l from-teal-600 to-emerald-600 text-white text-sm font-bold hover:opacity-90 transition-opacity flex items-center justify-center gap-2"
            >
              🧪 تست هم زدم؟ ثبتش کن
            </button>
            <div className="text-[10px] text-slate-400 text-center">دقت تست‌هات در «آمار ← تمرینِ تست» رسم می‌شود</div>
          </div>
        )}
      </Modal>
      {summary && (
        <TestLogModal open={testLogOpen} presetTopicId={summary.topicId ?? undefined} onClose={() => { setTestLogOpen(false); }} />
      )}
    </>
  );
}

// ===== Start view =====
function StartView() {
  const { state, startSession } = useStore();
  const { topicById, subjectById } = useLookups();
  const { go } = useNav();
  const [mode, setMode] = useState<SessionMode>("free");
  // undefined = no choice yet; null = an explicit time-only session.
  const [topicId, setTopicId] = useState<string | null | undefined>(() => state.topics.length === 0 ? null : undefined);
  const [query, setQuery] = useState("");
  const [readerOpen, setReaderOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const requireLogin = useRequireLogin();
  const today = todayKey();
  const golden = useMemo(() => goldenHours(state.sessions).bestWindow, [state.sessions]);
  const goldenNow = golden != null && new Date().getHours() >= golden.startHour && new Date().getHours() < golden.endHour;

  const todayTasks = useMemo(
    () => state.tasks.filter((t) => t.date === today && t.status !== "done").sort((a, b) => a.order - b.order),
    [state.tasks, today],
  );
  const topics = useMemo(
    () => leafTopics(state.topics).filter((t) => t.status !== "mastered" && (query === "" || t.name.toLowerCase().includes(query.toLowerCase()) || subjectById.get(t.subjectId)?.name.includes(query))),
    [state.topics, query, subjectById],
  );
  const selectedTask = todayTasks.find((t) => t.topicId === topicId);
  const selectedTopic = topicId != null ? state.topics.find((t) => t.id === topicId) : undefined;
  const p = state.settings.pomodoro;

  return (
    <div className="pb-6">
      <h1 className="text-xl font-extrabold text-slate-800 dark:text-slate-50 mb-4">شروع مطالعه</h1>
      {goldenNow && golden && (
        <div className="mb-4 rounded-2xl bg-gradient-to-l from-amber-400 to-orange-400 text-white px-4 py-3 text-sm font-bold shadow-md shadow-amber-500/25">
          ☀️ معمولاً حوالی {toFa(golden.startHour)} تا {toFa(golden.endHour)} مطالعه کرده‌ای. این الگوی زمانی است، نه سنجش آمادگی مغز.
        </div>
      )}
      <Card className="mb-4">
        <FocusTree compact />
      </Card>
      <Segmented value={mode} onChange={setMode} options={[{ value: "free", label: "تایمر آزاد" }, { value: "pomodoro", label: `پومودورو ${toFa(p.work)}/${toFa(p.shortBreak)}` }]} className="mb-5" />

      <button
        type="button"
        aria-label="مطالعه بدون درس"
        aria-pressed={topicId === null}
        onClick={() => setTopicId(null)}
        className={cn("w-full flex items-center gap-3 rounded-2xl border p-4 text-right transition-colors", topicId === null ? "border-teal-500 bg-teal-50 dark:bg-teal-900/30" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80")}
      >
        <span className="w-11 h-11 shrink-0 rounded-xl bg-teal-100 dark:bg-teal-900/50 text-teal-600 dark:text-teal-300 flex items-center justify-center"><TimerIcon /></span>
        <span className="flex-1">
          <span className="block text-sm font-bold text-slate-800 dark:text-slate-100">مطالعه بدون درس</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">فقط زمان مطالعه‌ات را ثبت کن؛ بدون انتخاب درس و مبحث.</span>
        </span>
        <span aria-hidden="true" className={cn("w-5 h-5 shrink-0 rounded-full border flex items-center justify-center text-xs", topicId === null ? "bg-teal-600 border-teal-600 text-white" : "border-slate-300 dark:border-slate-600")}>{topicId === null ? "✓" : ""}</span>
      </button>

      {todayTasks.length > 0 && (
        <>
          <SectionTitle>از برنامه امروز</SectionTitle>
          <div className="flex flex-col gap-2 mb-2">
            {todayTasks.map((t) => {
              const topic = topicById.get(t.topicId);
              const subject = topic ? subjectById.get(topic.subjectId) : undefined;
              if (!topic || !subject) return null;
              const on = topicId === t.topicId;
              return (
                <button key={t.id} type="button" aria-pressed={on} onClick={() => setTopicId(t.topicId)} className={cn("flex items-center gap-3 rounded-2xl border p-3 text-right transition-colors", on ? "border-teal-500 bg-teal-50 dark:bg-teal-900/30" : "border-slate-200/70 dark:border-slate-700/60 bg-white dark:bg-slate-800/80")}>
                  <span className="w-1.5 h-8 rounded-full" style={{ backgroundColor: subject.color }} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[11px]" style={{ color: subject.color }}>{subject.name}</span>
                    <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {t.kind && t.kind !== "learn" ? `${TASK_KIND_ICON[t.kind]} ` : ""}{topic.name}
                      {t.label && <span className="font-normal text-[10px] text-slate-400"> · {t.label}</span>}
                    </span>
                  </span>
                  <span className="text-[11px] text-slate-400">{formatMinutes(Math.max(0, t.plannedMinutes - t.doneMinutes))}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <SectionTitle action={<Button variant="ghost" size="sm" onClick={() => go("plan", { planSub: "subjects" })}><PlusIcon /> افزودن درس</Button>}>انتخاب مبحث</SectionTitle>
      {state.topics.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-600 dark:text-slate-300">هنوز مبحثی نداری؛ برای ثبت زمان نیازی به ساختن درس نیست.</p>
          <p className="text-xs text-slate-400 mt-2">اگر خواستی مطالعه‌ات را دسته‌بندی کنی، از «افزودن درس» درس و مبحث دلخواهت را بساز.</p>
        </Card>
      ) : (
        <>
          <input className="w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-teal-500/40 mb-2 text-slate-800 dark:text-slate-100" aria-label="جستجوی مبحث" placeholder="جستجو…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="rounded-2xl border border-slate-200/70 dark:border-slate-700/60 bg-white dark:bg-slate-800/80 divide-y divide-slate-100 dark:divide-slate-700/60 max-h-64 overflow-y-auto">
            {topics.length === 0 && <div className="text-xs text-slate-400 text-center py-5">مبحثی یافت نشد</div>}
            {topics.map((t) => {
              const subject = subjectById.get(t.subjectId);
              const on = topicId === t.id;
              return (
                <button key={t.id} type="button" aria-pressed={on} onClick={() => setTopicId(t.id)} className={cn("w-full flex items-center gap-3 px-3 py-2.5 text-right text-sm", on && "bg-teal-50 dark:bg-teal-900/30")}>
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: subject?.color }} />
                  <span className="flex-1 text-slate-800 dark:text-slate-100">{t.name}</span>
                  <span className="text-[11px] text-slate-400">{subject?.name}</span>
                </button>
              );
            })}
          </div>

        </>
      )}

      {/* منابعِ مبحثِ انتخاب‌شده */}
      {selectedTopic != null && (selectedTopic.links?.length ?? 0) > 0 && (
        <Card className="mt-4 bg-sky-50/60 dark:bg-sky-900/20 border-sky-100 dark:border-sky-900/40">
          <div className="text-[11px] font-bold text-sky-700 dark:text-sky-300 mb-2">🔗 منابعِ «{selectedTopic.name}»</div>
          <div className="flex flex-wrap gap-1.5">
            {selectedTopic.links!.map((l, i) => (
              <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" className="text-[11px] px-2.5 py-1.5 rounded-full bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-800/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/40 transition-colors">
                {l.label} ↗
              </a>
            ))}
          </div>
        </Card>
      )}

      <AmbientQuickCard className="mt-5" />

      {/* ابزارهای مطالعه: متن‌خوان در دسترس باشد؛ بقیه داخل جلسه */}
      <Card className="mt-3">
        <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-2">ابزارهای مطالعه</div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setReaderOpen(true)}
            className="w-full py-2.5 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 text-sm font-medium hover:border-teal-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors flex items-center justify-center gap-2"
          >
            🔊 متن‌خوان هوشمند
          </button>
          <button
            type="button"
            onClick={() => setRoomOpen(true)}
            title="مطالعه‌ی هم‌زمان با دوستت — اتصال مستقیم P2P بدون هیچ سروری (WebRTC + کد دعوت)"
            className="w-full py-2.5 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 text-sm font-medium hover:border-violet-400 hover:text-violet-600 dark:hover:text-violet-400 transition-colors flex items-center justify-center gap-2"
          >
            🤝 اتاق مطالعه‌ی دونفره
          </button>
        </div>
        <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
          🌙 حالت تمرکز عمیق و 📝 یادداشت/برچسب مبحث، بعد از زدنِ «شروع مطالعه» در همین صفحه ظاهر می‌شوند.
        </p>
      </Card>
      <Modal open={readerOpen} onClose={() => setReaderOpen(false)} title="🔊 متن‌خوان هوشمند">
        <Suspense fallback={<div className="animate-pulse h-24 rounded-xl bg-slate-200/70 dark:bg-slate-700/60" />}>
          <TextReader onClose={() => setReaderOpen(false)} />
        </Suspense>
      </Modal>
      {roomOpen && (
        <Suspense fallback={null}>
          <StudyRoomModal open={roomOpen} onClose={() => setRoomOpen(false)} />
        </Suspense>
      )}

      <div className="sticky bottom-20 mt-5 flex flex-col gap-2">
        <Button size="lg" className="w-full" disabled={topicId === undefined} onClick={() => { if (topicId !== undefined) startSession(topicId, mode, selectedTask?.id); }}>
          <PlayIcon size={20} /> شروع {mode === "pomodoro" ? "پومودورو" : "مطالعه"}
        </Button>
        <Button variant="secondary" className="w-full" onClick={() => { if (requireLogin("یادداشت صوتی")) setVoiceOpen(true); }}>
          🎙️ قبلاً خوندم؛ با صدا ثبتش کن
        </Button>
      </div>
      <VoiceLog open={voiceOpen} onClose={() => setVoiceOpen(false)} />
    </div>
  );
}

// ===== Active session view =====
function ActiveSessionView({ session, onFinished }: { session: ActiveSession; onFinished: (s: SessionSummary) => void }) {
  const { state, pauseSession, resumeSession, endSession, advancePhase, discardSession, markTreeWilted, toast } = useStore();
  const { topicById, subjectById } = useLookups();
  const [rateOpen, setRateOpen] = useState(false);
  const [rateTotal, setRateTotal] = useState(0);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  // «چه شکلی خواندی؟» — پیش‌فرض از نوع تسکِ جلسه می‌آید و چند انتخابی است
  const [kinds, setKinds] = useState<StudyKind[]>(() =>
    session.kinds ?? (session.kind ? [session.kind] : []),
  );

  // تا وقتی تایمر در حال اجراست، صفحه‌ی گوشی قفل/خاموش نشود (Wake Lock)
  useWakeLock(session.running);

  // اگر وسط جلسه‌ی فعال بیش از یک دقیقه اپ را رها کنی، درخت امروز پژمرده می‌شود
  // Focus Lock: هشدار تغییر عنوان تب برای برگرداندن تمرکز کاربر
  const hiddenAt = useRef<number | null>(null);
  useEffect(() => {
    const originalTitle = document.title;
    const onVis = () => {
      if (document.hidden && session.running && session.phase === "work") {
        hiddenAt.current = Date.now();
        document.title = "⚠️ برگرد به مطالعه! | تایمر فعاله";
      } else if (!document.hidden && hiddenAt.current != null) {
        document.title = originalTitle;
        if (Date.now() - hiddenAt.current > 60_000) {
          markTreeWilted();
          toast("درخت تمرکزت پژمرد! 🥀 وسط جلسه رفتی جای دیگه.", "🌳");
        }
        hiddenAt.current = null;
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      document.title = originalTitle;
    };
  }, [session.running, session.phase, markTreeWilted, toast]);

  // ---- یادآور استراحت: بعد از X دقیقه مطالعه‌ی پیوسته ----
  const breakAfterMin = state.settings.breakReminderMinutes;

  const topic = session.topicId != null ? topicById.get(session.topicId) : undefined;
  const subject = topic ? subjectById.get(topic.subjectId) : undefined;
  const accent = state.settings.accentColor || "#0d9488"; // رنگ اصلی برنامه وقتی درس/مبحثی انتخاب نشده
  const isPomo = session.mode === "pomodoro";
  const isBreak = session.phase !== "work";

  const finish = (rating: Rating | null) => {
    const res = endSession(rating, kinds);
    setRateOpen(false);
    if (res) onFinished({
      minutes: res.session.durationMinutes,
      rating: res.session.rating,
      due: res.review?.dueDate ?? null,
      distractions: res.session.distractions,
      topicId: res.session.topicId,
      keptReviewDue: res.keptReviewDue ?? null,
    });
  };

  return (
    <div className="pb-6 flex flex-col min-h-[70vh]">
      <div className="text-center mt-2 mb-6">
        <div className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1 rounded-full" style={{ backgroundColor: (subject?.color ?? accent) + "22", color: subject?.color ?? accent }}>
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: subject?.color ?? accent }} />
          {subject?.name ?? "بدون درس"}
        </div>
        <h1 className="text-2xl font-extrabold text-slate-800 dark:text-slate-50 mt-2">{topic?.name ?? "مطالعه بدون درس"}</h1>
        {isPomo && (
          <div className={cn("text-sm mt-1 font-medium", isBreak ? "text-emerald-600 dark:text-emerald-400" : "text-teal-600 dark:text-teal-400")}>
            {isBreak ? "☕ " : "📖 "}
            {PHASE_LABEL[session.phase]}
          </div>
        )}
      </div>

      {/* ناحیه‌ی زنده‌ی تایمر: فقط همین بخش هر ۵۰۰ms رندر می‌شود تا کل صفحه تکان نخورد */}
      <SessionLiveZone
        session={session}
        subjectColor={subject?.color}
        accent={accent}
        pomo={state.settings.pomodoro}
        breakAfterMin={breakAfterMin}
        notifications={state.settings.notifications}
      />

      {/* صداهای محیطی (White Noise) برای تمرکز بیشتر حین مطالعه */}
      <AmbientQuickCard className="mb-5" />

      {/* حالت تمرکز عمیق */}
      <button
        type="button"
        onClick={() => setFocusOpen(true)}
        className="w-full mb-3 py-2.5 rounded-xl bg-slate-900 dark:bg-black text-white/70 text-sm font-medium hover:text-white transition-colors flex items-center justify-center gap-2"
      >
        🌙 حالت تمرکز عمیق
      </button>
      {focusOpen && (
        <Suspense fallback={null}>
          <FocusMode open={focusOpen} onClose={() => setFocusOpen(false)} />
        </Suspense>
      )}

      {/* یادداشت‌برداری حین مطالعه */}
      <button
        type="button"
        onClick={() => setNotesOpen(true)}
        className="w-full mb-5 py-2.5 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 text-sm font-medium hover:border-teal-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors flex items-center justify-center gap-2"
      >
        📝 یادداشت‌برداری حین مطالعه
      </button>
      <Modal open={notesOpen} onClose={() => setNotesOpen(false)} title="📝 یادداشت‌های مطالعه">
        <NotesPanel topicId={session.topicId ?? undefined} onClose={() => setNotesOpen(false)} />
      </Modal>

      {/* متن‌خوان هوشمند */}
      <button
        type="button"
        onClick={() => setReaderOpen(true)}
        className="w-full mb-5 py-2.5 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 text-sm font-medium hover:border-teal-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors flex items-center justify-center gap-2"
      >
        🔊 متن‌خوان هوشمند
      </button>
      <Modal open={readerOpen} onClose={() => setReaderOpen(false)} title="🔊 متن‌خوان هوشمند">
        <Suspense fallback={<div className="animate-pulse h-24 rounded-xl bg-slate-200/70 dark:bg-slate-700/60" />}>
          <TextReader
            initialText={topic ? [topic.name, topic.description].filter(Boolean).join(" — ") : ""}
            onClose={() => setReaderOpen(false)}
          />
        </Suspense>
      </Modal>

      {/* Controls */}
      <div className="flex items-center justify-center gap-4 mt-auto">
        <button type="button" onClick={() => setDiscardOpen(true)} className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center text-xs font-medium" title="انصراف">
          لغو
        </button>
        <button
          type="button"
          onClick={() => (session.running ? pauseSession() : resumeSession())}
          aria-label={session.running ? "توقف تایمر" : "ادامه تایمر"}
          className="w-20 h-20 rounded-full text-white flex items-center justify-center shadow-xl active:scale-95 transition"
          style={{ backgroundColor: isBreak ? "#10b981" : subject?.color ?? accent }}
        >
          {session.running ? <PauseIcon size={32} /> : <PlayIcon size={32} />}
        </button>
        <button type="button" onClick={() => { setRateTotal(totalStudyMs(session, Date.now())); setRateOpen(true); }} className="w-14 h-14 rounded-full bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-300 flex items-center justify-center text-xs font-bold" title="پایان">
          پایان
        </button>
      </div>
      {isPomo && (
        <button type="button" onClick={() => { advancePhase(); toast(isBreak ? "شروع سیکل بعدی" : "شروع استراحت", "⏭"); }} className="text-xs text-slate-500 dark:text-slate-400 text-center mt-4 underline underline-offset-4">
          رد کردن این مرحله
        </button>
      )}

      <Modal
        open={rateOpen}
        onClose={() => setRateOpen(false)}
        title={topic ? "چقدر از این مبحث را یاد گرفتی؟" : "ثبت زمان مطالعه"}
        footer={!topic && <><Button variant="ghost" onClick={() => setRateOpen(false)}>بازگشت</Button><Button onClick={() => finish(null)}>ثبت مطالعه</Button></>}
      >
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          مدت مطالعه خالص: <b>{formatMinutes(Math.max(1, Math.round(rateTotal / 60000)))}</b>.
          {topic ? " بر اساس پاسخت، زمان مرور بعدی تعیین می‌شود." : " این زمان در آمار و مجموع مطالعه حساب می‌شود، بدون ارزیابی مبحث یا ساخت مرور."}
        </p>
        {topic && (
          <div className="mb-5">
            <KindPicker value={kinds} onChange={setKinds} />
          </div>
        )}
        {topic && <RatingPicker onPick={finish} />}
      </Modal>

      <ConfirmDialog open={discardOpen} onClose={() => setDiscardOpen(false)} title="لغو جلسه" message="این جلسه بدون ثبت زمان حذف می‌شود. مطمئنی؟" confirmLabel="بله، لغو کن" danger onConfirm={discardSession} />
    </div>
  );
}

// ===== ناحیه‌ی زنده‌ی جلسه: ساعت بزرگ + یادآور استراحت + ردیف آمار =====
// ⚡ تیکِ ۵۰۰ms فقط این کامپوننتِ کوچک را رندر می‌کند، نه کل صفحه‌ی جلسه را.
// وقتی تایمر متوقف است اصلاً تیکی وجود ندارد (صرفه‌جویی باتری + بدون هنگ).
const SessionLiveZone = memo(function SessionLiveZone({
  session,
  subjectColor,
  accent,
  pomo,
  breakAfterMin,
  notifications,
}: {
  session: ActiveSession;
  subjectColor?: string;
  accent: string;
  pomo: { cycles: number; work: number; shortBreak: number; longBreak: number };
  breakAfterMin: number;
  notifications: { enabled: boolean; breakReminder: boolean };
}) {
  const { pauseSession, logDistraction } = useStore();
  const now = useNow(session.running);
  const [breakAckMs, setBreakAckMs] = useState(0);
  const [breakAlert, setBreakAlert] = useState(false);

  const isPomo = session.mode === "pomodoro";
  const isBreak = session.phase !== "work";
  const elapsed = phaseElapsedMs(session, now);
  const total = totalStudyMs(session, now);
  const phaseMs = phaseDurationMs(session, pomo);
  const remaining = Math.max(0, phaseMs - elapsed);
  const pct = isPomo ? Math.min(100, (elapsed / phaseMs) * 100) : 0;
  const color = subjectColor ?? accent;

  const totalRef = useRef(total);
  totalRef.current = total;
  useEffect(() => {
    if (session.phase !== "work") {
      setBreakAckMs(totalRef.current);
      setBreakAlert(false);
    }
  }, [session.phase]);
  const continuousWorkMs = session.phase === "work" ? Math.max(0, total - breakAckMs) : 0;
  const breakDue = breakAfterMin > 0 && session.running && continuousWorkMs >= breakAfterMin * 60_000;
  useEffect(() => {
    if (!breakDue || breakAlert) return;
    setBreakAlert(true);
    beep("break");
    if (notifications.enabled && notifications.breakReminder) {
      notify("چند دقیقه استراحت؟ 🫖", `${toFa(breakAfterMin)} دقیقه بدون وقفه مطالعه کردی؛ کمی به خودت استراحت بده.`, "break-reminder");
    }
  }, [breakDue, breakAlert, breakAfterMin, notifications]);

  const ackBreak = () => {
    setBreakAckMs(totalRef.current);
    setBreakAlert(false);
  };

  return (
    <>
      {/* Big timer */}
      <div className="relative mx-auto mb-6" style={{ width: 260, height: 260 }}>
        <svg width={260} height={260} className="-rotate-90">
          <circle cx={130} cy={130} r={118} strokeWidth={12} fill="none" className="stroke-slate-100 dark:stroke-slate-700" />
          <circle
            cx={130}
            cy={130}
            r={118}
            strokeWidth={12}
            fill="none"
            strokeLinecap="round"
            stroke={isBreak ? "#10b981" : color}
            strokeDasharray={2 * Math.PI * 118}
            strokeDashoffset={2 * Math.PI * 118 * (1 - (isPomo ? pct / 100 : (elapsed % 3_600_000) / 3_600_000))}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className={cn("text-5xl font-extrabold tabular-nums tracking-wider text-slate-800 dark:text-slate-50", !session.running && "animate-pulse opacity-70")} style={{ fontVariantNumeric: "tabular-nums" }}>
            {formatClock(isPomo ? remaining : elapsed)}
          </div>
          <div className="text-xs text-slate-400 mt-2">{session.running ? (isBreak ? "در حال استراحت" : "در حال مطالعه") : "متوقف شده"}</div>
          {isPomo && (
            <div className="flex gap-1.5 mt-3">
              {Array.from({ length: pomo.cycles }, (_, k) => (
                <span key={k} className={cn("w-2 h-2 rounded-full", k < session.cycle % pomo.cycles || (session.cycle > 0 && session.cycle % pomo.cycles === 0) ? "bg-teal-500" : "bg-slate-200 dark:bg-slate-600")} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* هشدار یادآور استراحت */}
      {breakAlert && (
        <Card className="mb-5 border-amber-200 dark:border-amber-800/50 bg-amber-50/80 dark:bg-amber-900/20">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🫖</span>
            <div className="flex-1 min-w-0">
              <div className="font-bold text-amber-800 dark:text-amber-200 text-sm">{toFa(breakAfterMin)} دقیقه بدون وقفه مطالعه کردی</div>
              <div className="text-[11px] text-amber-700/80 dark:text-amber-300/80 mt-0.5">چند دقیقه قدم بزن و آب بخور؛ بعد با ذهن تازه ادامه بده.</div>
            </div>
          </div>
          <div className="flex gap-2 mt-3">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                pauseSession();
                ackBreak();
              }}
            >
              ⏸ استراحت کوتاه
            </Button>
            <Button size="sm" variant="ghost" onClick={ackBreak}>
              ادامه می‌دهم
            </Button>
          </div>
        </Card>
      )}

      <Card className="mb-5 flex items-center justify-around text-center">
        <div>
          <div className="text-[11px] text-slate-400">مطالعه خالص</div>
          <div className="font-bold text-slate-800 dark:text-slate-100">{formatMinutes(Math.floor(total / 60000))}</div>
        </div>
        {isPomo && (
          <div>
            <div className="text-[11px] text-slate-400">سیکل</div>
            <div className="font-bold text-slate-800 dark:text-slate-100">{toFa(session.cycle)}</div>
          </div>
        )}
        <div>
          <div className="text-[11px] text-slate-400">حالت</div>
          <div className="font-bold text-slate-800 dark:text-slate-100">{isPomo ? "پومودورو" : "آزاد"}</div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!session.running) return;
            logDistraction();
            try {
              navigator.vibrate?.(25);
            } catch {
              /* لرزش اختیاری است */
            }
          }}
          disabled={!session.running}
          title={session.running ? "الان حواسم پریت شد — با هر لمس یک‌بار ثبت می‌شود" : "وقتی تایمر اجراست فعال می‌شود"}
          aria-label="ثبت حواس‌پرتی"
          className={cn("rounded-xl px-2 py-1 -mx-2 transition active:scale-95", session.running ? "hover:bg-amber-50 dark:hover:bg-amber-900/20" : "opacity-50")}
        >
          <div className="text-[11px] text-slate-400">حواس‌پرتی 🙈</div>
          <div className="font-bold text-amber-600 dark:text-amber-400">{toFa(session.distractions ?? 0)}</div>
        </button>
      </Card>
    </>
  );
});
