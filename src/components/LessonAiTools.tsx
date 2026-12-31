// ===== 🧰 ابزارهای درسنامه (کارت / آزمون / پادکست / بپرس) =====
//
// این پنجره از «درسنامه‌خوان» باز می‌شود و چهار کار روی همان درسنامه می‌کند:
//   🃏 ساختِ فلش‌کارت و افزودنش به مبحثِ متناظرِ درسنامه
//   📝 آزمونِ کوتاهِ چهارگزینه‌ای با پاسخِ مستند و ارجاع به بخش
//   🎧 متنِ پادکست + پخش با متن‌خوانِ آفلاینِ خودِ اپ
//   💬 پرسشِ آزاد، فقط با زمینهٔ همین درسنامه (با لینکِ منبع)
//
// قواعدِ UX که عمداً رعایت شده‌اند:
//   • هیچ درخواستی تا زدنِ دکمه نمی‌رود (هم‌رفتار با بقیهٔ ابزارهای AI اپ).
//   • اگر دستیار در تنظیمات وصل نباشد، راهنمای اتصال نشان داده می‌شود، نه خطا.
//   • هر خروجی «قابلِ بازبینی» است: کارت‌ها قبل از افزودن دیده می‌شوند، سؤال‌ها
//     یکی‌یکی با توضیح، و پادکست قبل از خوانده‌شدن.
//   • لغو/بستن، درخواستِ در جریان را abort می‌کند (پاسخِ دیررس جایی نمی‌نشیند).

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useStore } from "../store";
import { aiConfigured, subscribeAiConfig, normalizeCardCount, type AiCard } from "../lib/ai";
import {
  LESSON_SCENARIO_COUNT,
  askLesson,
  cardsFromLesson,
  podcastFromLesson,
  quizFromLesson,
  scenarioQuizFromLesson,
  summarizeLesson,
  type LessonQuizQuestion,
} from "../lib/aiLessonTools";
import { lessonUrl } from "../lib/lessonLibrary";
import { toFa } from "../lib/jalali";
import { trackFeature } from "../lib/usage";
import { cn } from "../utils/cn";
import { Button, Chip, Modal, Segmented, inputClass } from "./ui";
import type { LessonMeta } from "../types";

const TextReader = lazy(() => import("./TextReader"));

type Tool = "cards" | "quiz" | "summary" | "podcast" | "ask";

const TOOLS: { value: Tool; label: string }[] = [
  { value: "cards", label: "🃏 کارت" },
  { value: "quiz", label: "📝 آزمون" },
  { value: "summary", label: "🧾 خلاصه" },
  { value: "podcast", label: "🎧 پادکست" },
  { value: "ask", label: "💬 بپرس" },
];

interface Props {
  lesson: LessonMeta;
  /** تبِ بازشونده در اولین نمایش (مثلاً «خلاصه» از جست‌وجو) */
  initialTool?: Tool;
  /** مبحثِ متناظرِ درسنامه در اپ (اگر پیدا شده باشد) — کارت‌ها به همان می‌چسبند */
  topicId?: string | null;
  topicName?: string | null;
  subjectName?: string | null;
  onClose: () => void;
}

export default function LessonAiTools({ lesson, topicId, topicName, subjectName, initialTool = "cards", onClose }: Props) {
  const { state, addFlashcard, addMistake, updateTopic, toast } = useStore();
  const [tool, setTool] = useState<Tool>(initialTool);
  const [connected, setConnected] = useState(aiConfigured);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const alive = useRef(true);

  // 🃏 کارت‌ها
  const [cards, setCards] = useState<AiCard[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [countText, setCountText] = useState(String(normalizeCardCount(state.settings.aiCardCount)));

  // 📝 آزمون (معمولی یا سناریوی بالینی)
  const [quizMode, setQuizMode] = useState<"plain" | "scenario">("plain");
  const [quiz, setQuiz] = useState<LessonQuizQuestion[] | null>(null);
  const [quizIndex, setQuizIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  /** پاسخ‌های انتخاب‌شده برای هر سؤال (null = بی‌پاسخ) — برای ثبتِ سؤال‌های غلط */
  const [picks, setPicks] = useState<(number | null)[]>([]);

  // 🧾 خلاصه
  const [summary, setSummary] = useState<string | null>(null);

  // 🎧 پادکست
  const [script, setScript] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  // 💬 پرسش
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<{ reply: string; sources: { title: string; section: string; url: string }[] } | null>(null);

  useEffect(() => subscribeAiConfig(() => setConnected(aiConfigured())), []);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current?.abort();
    };
  }, []);

  const cancel = () => {
    request.current?.abort();
    request.current = null;
    setBusy(false);
  };
  const close = () => {
    cancel();
    onClose();
  };

  /** اجرای یک کارِ AI با مدیریتِ busy/abort/خطا */
  const run = async (job: (signal: AbortSignal) => Promise<void>) => {
    if (busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      await job(controller.signal);
    } catch (e) {
      if (alive.current && !controller.signal.aborted) setError(e instanceof Error ? e.message : "ارتباط با دستیار ناموفق بود؛ دوباره تلاش کن.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  };

  const url = lessonUrl(lesson);

  const generateCards = () =>
    void run(async () => {
      const list = await cardsFromLesson(lesson, normalizeCardCount(countText));
      if (!alive.current) return;
      setCards(list);
      setPicked(new Set(list.map((_, index) => index)));
      trackFeature("ai_card");
    });

  const addCards = () => {
    if (!cards) return;
    const chosen = cards.filter((_, index) => picked.has(index));
    if (chosen.length === 0) return;
    for (const card of chosen) addFlashcard({ front: card.front, back: card.back, topicId: topicId ?? undefined });
    toast(`${toFa(chosen.length)} کارت به ${topicName ? `«${topicName}»` : "کارت‌ها"} اضافه شد`, "🃏");
    setCards(null);
    setPicked(new Set());
  };

  const score = picks.reduce<number>(
    (sum, pick, index) => (pick !== null && quiz && pick === quiz[index]?.answerIndex ? sum + 1 : sum),
    0,
  );
  const wrongPicks = quiz ? quiz.filter((question, index) => picks[index] !== null && picks[index] !== question.answerIndex) : [];

  const generateQuiz = () =>
    void run(async () => {
      const list = quizMode === "scenario" ? await scenarioQuizFromLesson(lesson, LESSON_SCENARIO_COUNT) : await quizFromLesson(lesson);
      if (!alive.current) return;
      setQuiz(list);
      setQuizIndex(0);
      setChoice(null);
      setPicks(list.map(() => null));
      trackFeature("exam_sim");
    });

  /** 📥 سؤال‌های غلط مستقیم به دفتر اشتباهات می‌روند تا در مرورِ فردا بیایند */
  const saveWrongToMistakes = () => {
    if (wrongPicks.length === 0) return;
    for (const question of wrongPicks) {
      addMistake({
        question: question.question,
        answer: question.options[question.answerIndex],
        cause: quizMode === "scenario" ? "سناریوی بالینیِ درسنامه" : "آزمونِ درسنامه",
        ...(topicId ? { topicId } : {}),
      });
    }
    trackFeature("mistakes");
    toast(`${toFa(wrongPicks.length)} سؤالِ غلط به دفتر اشتباهات رفت`, "📥");
  };

  /** 📄 دانلودِ متنِ پادکست برای شنیدنِ بعدی (فایلِ ساده، بدونِ سرور) */
  const downloadScript = () => {
    if (!script) return;
    const blob = new Blob([`# پادکستِ «${lesson.title}»\n\n${script}\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `podcast-${lesson.id.replace(/\//g, "-")}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast("متنِ پادکست ذخیره شد", "📄");
  };

  const generateSummary = () =>
    void run(async () => {
      const text = await summarizeLesson(lesson);
      if (!alive.current) return;
      setSummary(text);
      trackFeature("ai_report");
    });

  /** 🃏 از هر سؤالِ غلط یک کارت می‌سازیم (جلو: صورتِ سؤال، پشت: پاسخ + توضیح) */
  const cardsFromWrong = () => {
    if (wrongPicks.length === 0) return;
    for (const question of wrongPicks) {
      addFlashcard({
        front: question.question,
        back: `${question.options[question.answerIndex]}${question.explanation ? ` — ${question.explanation}` : ""}`,
        topicId: topicId ?? undefined,
      });
    }
    trackFeature("ai_card");
    toast(`${toFa(wrongPicks.length)} کارت از سؤال‌های غلط ساخته شد`, "🃏");
  };

  /** 📝 خلاصه مستقیم در یادداشتِ مبحث می‌نشیند (همان یادداشتی که در «دروس من» می‌بینی) */
  const saveSummaryToNote = () => {
    if (!summary || !topicId) return;
    const topic = state.topics.find((item) => item.id === topicId);
    const existing = (topic?.description ?? "").trim();
    const block = `📄 خلاصهٔ درسنامه (${lesson.title})\n${summary}`;
    updateTopic(topicId, { description: existing ? `${existing}\n\n${block}` : block });
    trackFeature("notes");
    toast(`خلاصه در یادداشتِ ${topic ? `«${topic.name}»` : "مبحث"} ذخیره شد`, "📝");
  };

  const downloadSummary = () => {
    if (!summary) return;
    const blob = new Blob([`# خلاصهٔ «${lesson.title}»\n\n${summary}\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `summary-${lesson.id.replace(/\//g, "-")}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast("خلاصه ذخیره شد", "📄");
  };

  const generatePodcast = () =>
    void run(async () => {
      const text = await podcastFromLesson(lesson);
      if (!alive.current) return;
      setScript(text);
      trackFeature("ai_report");
    });

  const send = () =>
    void run(async (signal) => {
      const result = await askLesson(lesson, question, { signal, lessonUrl: url, subject: subjectName ?? undefined });
      if (!alive.current) return;
      setAnswer(result);
      trackFeature("ai_assistant");
    });

  const current = quiz?.[quizIndex];
  const quizDone = quiz != null && quizIndex >= quiz.length;

  return (
    <Modal open title={`🧰 ابزارهای درسنامه: ${lesson.title}`} onClose={close}>
      {!connected ? (
        <div className="space-y-3">
          <p className="text-sm leading-7 text-slate-600 dark:text-slate-300">
            این ابزارها از دستیار هوشمند استفاده می‌کنند. در «تنظیمات ← دستیار هوشمند» یکی از سرویس‌های
            رایگانِ بدونِ کلید را وصل کن؛ بعد با همین دکمه کارت، آزمون، پادکست و پرسش از همین درسنامه فعال می‌شود.
          </p>
          <div className="flex flex-wrap gap-2">
            <a href={url} target="_blank" rel="noopener noreferrer">
              <Button size="sm" variant="outline">↗ خواندنِ درسنامه در تبِ تازه</Button>
            </a>
            <Button size="sm" variant="ghost" onClick={close}>بستن</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl bg-violet-50 dark:bg-violet-950/30 p-2.5 text-[11px] leading-6 text-slate-600 dark:text-slate-300">
            هر چهار ابزار فقط از <b>متنِ همین درسنامه</b> می‌سازند
            {topicName ? <> و کارت‌ها به مبحثِ <b>«{topicName}»</b> می‌چسبند</> : " (مبحثی برای این درسنامه وصل نشده، پس کارت‌ها بی‌مبحث ذخیره می‌شوند)"}.
          </div>

          <Segmented value={tool} onChange={(value) => { setTool(value as Tool); setError(null); }} options={TOOLS} />

          {error && <p role="alert" className="text-xs leading-7 rounded-xl bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-300 p-3">{error}</p>}

          {busy && (
            <p role="status" className="text-xs text-violet-600 dark:text-violet-300 animate-pulse">
              {tool === "cards" ? "در حال ساختنِ کارت از متنِ درسنامه…" : tool === "quiz" ? "در حال ساختنِ آزمون…" : tool === "podcast" ? "در حال نوشتنِ پادکست…" : "دستیار در حال فکر کردن…"}
            </p>
          )}

          {tool === "cards" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="lesson-card-count" className="text-[11px] text-slate-500">تعداد کارت</label>
                <input
                  id="lesson-card-count"
                  className={cn(inputClass, "text-xs w-20 text-center")}
                  dir="ltr"
                  inputMode="numeric"
                  value={countText}
                  disabled={busy}
                  onChange={(event) => setCountText(event.target.value)}
                />
                <Button size="sm" disabled={busy} onClick={generateCards}>{cards ? "ساختنِ دوباره" : "🃏 ساختِ کارت از این درسنامه"}</Button>
              </div>
              {cards && cards.length > 0 && (
                <>
                  <div className="max-h-64 overflow-y-auto space-y-1.5 rounded-xl border border-slate-200 dark:border-slate-700 p-2">
                    {cards.map((card, index) => (
                      <label key={index} className="flex items-start gap-2 text-[11px] leading-6 rounded-lg p-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                        <input
                          type="checkbox"
                          className="mt-1.5 accent-violet-600"
                          checked={picked.has(index)}
                          onChange={(event) => {
                            setPicked((previous) => {
                              const next = new Set(previous);
                              if (event.target.checked) next.add(index);
                              else next.delete(index);
                              return next;
                            });
                          }}
                        />
                        <span className="flex-1 min-w-0">
                          <b className="block text-slate-700 dark:text-slate-200 break-words">{card.front}</b>
                          <span className="text-slate-500 dark:text-slate-400 break-words">{card.back}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={picked.size === 0} onClick={addCards}>افزودن {toFa(picked.size)} کارت</Button>
                    <Button size="sm" variant="ghost" onClick={() => setCards(null)}>دور ریختن</Button>
                  </div>
                </>
              )}
            </div>
          )}

          {tool === "quiz" && (
            <div className="space-y-3">
              <Segmented
                value={quizMode}
                onChange={(value) => {
                  setQuizMode(value as "plain" | "scenario");
                  setQuiz(null);
                  setPicks([]);
                  setChoice(null);
                  setQuizIndex(0);
                }}
                options={[
                  { value: "plain", label: "📝 چهارگزینه‌ای" },
                  { value: "scenario", label: "🩺 سناریوی بالینی" },
                ]}
              />
              {!quiz && (
                <Button size="sm" disabled={busy} onClick={generateQuiz}>
                  {quizMode === "scenario" ? "🩺 ساختِ سناریو از این درسنامه" : "📝 ساختِ آزمون از این درسنامه"}
                </Button>
              )}
              {current && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>سؤال {toFa(quizIndex + 1)} از {toFa(quiz!.length)}</span>
                    <Chip>✅ {toFa(score)} درست</Chip>
                  </div>
                  <p className="text-sm font-bold leading-7 text-slate-800 dark:text-slate-100">{current.question}</p>
                  {current.section && <p className="text-[10px] text-slate-500">بخش: {current.section}</p>}
                  <div className="flex flex-col gap-1.5">
                    {current.options.map((option, index) => {
                      const isAnswer = index === current.answerIndex;
                      const isPicked = choice === index;
                      const revealed = choice !== null;
                      return (
                        <button
                          key={index}
                          type="button"
                          disabled={revealed}
                          onClick={() => {
                            setChoice(index);
                            setPicks((previous) => {
                              const next = [...previous];
                              next[quizIndex] = index;
                              return next;
                            });
                          }}
                          className={cn(
                            "text-right text-[12px] leading-6 rounded-xl border px-3 py-2 transition-colors",
                            revealed && isAnswer && "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200",
                            revealed && isPicked && !isAnswer && "border-rose-400 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-200",
                            !revealed && "border-slate-200 dark:border-slate-700 hover:border-violet-300",
                          )}
                        >
                          {option}
                          {revealed && isAnswer && " ✔"}
                          {revealed && isPicked && !isAnswer && " ✖"}
                        </button>
                      );
                    })}
                  </div>
                  {choice !== null && (
                    <div className="space-y-2">
                      <p className="text-[11px] leading-6 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5 text-slate-600 dark:text-slate-300">
                        {choice === current.answerIndex ? "✅ درست." : "❌ پاسخِ درست مشخص شد."}
                        {current.explanation ? ` ${current.explanation}` : ""}
                      </p>
                      <Button
                        size="sm"
                        onClick={() => {
                          setChoice(null);
                          setQuizIndex((index) => index + 1);
                        }}
                      >
                        {quizIndex + 1 >= quiz!.length ? "پایانِ آزمون" : "سؤالِ بعدی"}
                      </Button>
                    </div>
                  )}
                </div>
              )}
              {quiz && quizDone && (
                <div className="space-y-2">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    نتیجه: {toFa(score)} از {toFa(quiz.length)}
                  </p>
                  <p className="text-[11px] leading-6 text-slate-500">
                    {score === quiz.length ? "همه درست — این بخش را بلدی." : "سؤال‌های خطا را با بخشِ همان سؤال در درسنامه مرور کن."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {wrongPicks.length > 0 && (
                      <>
                        <Button size="sm" onClick={saveWrongToMistakes}>📥 ثبتِ {toFa(wrongPicks.length)} سؤالِ غلط در دفتر اشتباهات</Button>
                        <Button size="sm" variant="secondary" onClick={cardsFromWrong}>🃏 کارت از سؤال‌های غلط</Button>
                      </>
                    )}
                    <Button size="sm" variant="outline" onClick={generateQuiz} disabled={busy}>آزمونِ تازه</Button>
                    <a href={url} target="_blank" rel="noopener noreferrer"><Button size="sm" variant="ghost">↗ خودِ درسنامه</Button></a>
                  </div>
                </div>
              )}
            </div>
          )}

          {tool === "summary" && (
            <div className="space-y-3">
              {!summary && (
                <>
                  <Button size="sm" disabled={busy} onClick={generateSummary}>
                    🧾 خلاصهٔ امتحان‌محورِ این درسنامه
                  </Button>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">۴۰ تا ۸۰ خط، به‌ترتیبِ سرفصل‌های همان متن (تعریف، علائم، تشخیص، درمان، نکتهٔ آزمونی).</p>
                </>
              )}
              {summary && (
                <>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                    <span>🧾 خلاصهٔ بلند: ۴۰ تا ۸۰ خط، فقط از متنِ همین درسنامه</span>
                    <span className="shrink-0">{toFa(summary.trim().split("\n").length)} خط</span>
                  </div>
                  <div className="max-h-96 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-[12px] leading-7 whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                    {summary}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {topicId ? (
                      <Button size="sm" onClick={saveSummaryToNote}>📝 افزودن به یادداشتِ {topicName ? `«${topicName}»` : "مبحث"}</Button>
                    ) : (
                      <span className="text-[10px] text-slate-500 self-center">برای ذخیره در یادداشت، اول این درسنامه را به یک مبحث وصل کن.</span>
                    )}
                    <Button size="sm" variant="outline" onClick={() => setReading(true)}>🔊 خواندن</Button>
                    <Button size="sm" variant="outline" onClick={downloadSummary}>📄 ذخیرهٔ متن</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={generateSummary}>خلاصهٔ تازه</Button>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    خلاصه فقط از متنِ همین درسنامه ساخته می‌شود و در یادداشتِ مبحث، همراهِ بکاپ/سینکِ خودت می‌ماند.
                    {" "}اگر «🧮 سقفِ طولِ پاسخ» را در تنظیمات پایین گذاشته باشی، خلاصه کوتاه‌تر از ۴۰ خط می‌آید؛ سقف را روی ۱۰۲۴ یا ۲۰۴۸ بگذار.
                  </p>
                </>
              )}
            </div>
          )}

          {tool === "podcast" && (
            <div className="space-y-3">
              {!script && <Button size="sm" disabled={busy} onClick={generatePodcast}>🎧 نوشتنِ پادکستِ این درسنامه</Button>}
              {script && (
                <>
                  <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-[12px] leading-7 whitespace-pre-wrap text-slate-700 dark:text-slate-200">{script}</div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => setReading(true)}>🔊 پخش با متن‌خوان</Button>
                    <Button size="sm" variant="outline" onClick={downloadScript}>📄 ذخیرهٔ متن</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={generatePodcast}>نوشتنِ دوباره</Button>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    متن‌خوان از موتور گفتارِ خودِ دستگاه استفاده می‌کند: آفلاین، بدونِ سرور و بدونِ مصرفِ سهمیه.
                  </p>
                </>
              )}
            </div>
          )}

          {tool === "ask" && (
            <div className="space-y-3">
              <label className="block">
                <span className="text-[11px] text-slate-500">سؤالت از همین درسنامه</span>
                <textarea
                  className={cn(inputClass, "mt-1.5 min-h-20 leading-7 resize-y")}
                  placeholder="مثلاً: چرا در این بخش TAVR برای بیمارِ پرخطر ترجیح داده می‌شود؟"
                  value={question}
                  disabled={busy}
                  onChange={(event) => setQuestion(event.target.value)}
                />
              </label>
              <Button size="sm" disabled={busy || !question.trim()} onClick={send}>پرسیدن از همین درسنامه</Button>
              {answer && (
                <div className="space-y-2">
                  <p className="text-[12px] leading-7 whitespace-pre-wrap rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 text-slate-700 dark:text-slate-200">{answer.reply}</p>
                  {answer.sources.length > 0 && (
                    <div className="text-[10px] leading-5 text-slate-500">
                      📚 منبع:{" "}
                      {answer.sources.map((source) => (
                        <a key={source.title} href={source.url || url} target="_blank" rel="noopener noreferrer" className="text-violet-700 dark:text-violet-300 underline">
                          «{source.title}»
                        </a>
                      ))}
                      {answer.sources[0]?.section ? ` — بخشِ ${answer.sources[0].section}` : ""}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {reading && script && (
        <Modal open onClose={() => setReading(false)} title="🔊 پادکستِ درسنامه">
          <Suspense fallback={<div className="animate-pulse h-24 rounded-xl bg-slate-200/70 dark:bg-slate-700/60" />}>
            <TextReader initialText={script} onClose={() => setReading(false)} />
          </Suspense>
        </Modal>
      )}
    </Modal>
  );
}
