import { useState } from "react";
import { useStore } from "../store";
import { normalizeFaName } from "../lib/readiness";
import { toFa } from "../lib/jalali";
import { Button, Card, Modal } from "./ui";
import { aiConfigured, aiTutorMistake } from "../lib/ai";
import { gatherLibraryGrounding, type LibrarySource } from "../lib/aiLibrary";
import { trackFeature } from "../lib/usage";
import type { Mistake } from "../types";
export default function RemediationCoach() {
  const { state, reviewMistake, recordRemediation } = useStore();
  const [practice, setPractice] = useState<{
      cause: string;
      items: Mistake[];
    } | null>(null),
    [index, setIndex] = useState(0),
    [revealed, setRevealed] = useState(false),
    [answer, setAnswer] = useState(""),
    [correct, setCorrect] = useState(0),
    [finished, setFinished] = useState(false);
  /** 🤖 توضیح هوشمندِ یک علت مشترک (اختیاری — فقط وقتی دستیار در تنظیمات وصل باشد) */
  const [aiFor, setAiFor] = useState<{ cause: string; busy: boolean; text?: string; error?: string; sources?: LibrarySource[]; note?: string } | null>(null);
  const askAi = async (cause: string, items: Mistake[]) => {
    const rep = items[0];
    if (!rep) return;
    setAiFor({ cause, busy: true });
    try {
      // 📚 اول در کتابخانهٔ درسنامه‌های مخزنِ DATA بگرد؛ سؤالِ همان اشتباه متنِ جست‌وجو است.
      // اگر چیزی پیدا نشد، منتور مثل قبل (بدونِ منبع) جواب می‌دهد و همان جملهٔ صادقانه
      // زیرِ پاسخ می‌آید — نه خطا.
      const grounding = await gatherLibraryGrounding(rep.question);
      const text = await aiTutorMistake(
        { question: rep.question, answer: rep.answer, cause },
        grounding.sources.length > 0 ? grounding : undefined,
      );
      trackFeature("ai_tutor");
      if (grounding.sources.length > 0) trackFeature("ai_library");
      setAiFor({ cause, busy: false, text, sources: grounding.sources, note: grounding.note });
    } catch (e) {
      setAiFor({ cause, busy: false, error: e instanceof Error ? e.message : "خطای ناشناخته" });
    }
  };

  const groups = new Map<string, Mistake[]>();
  for (const m of state.mistakes) {
    if (!m.cause?.trim() || !m.answer?.trim()) continue;
    const cause = normalizeFaName(m.cause);
    groups.set(cause, [...(groups.get(cause) ?? []), m]);
  }
  const repeated = [...groups].filter(([, items]) => items.length >= 2);
  if (!repeated.length) return null;
  const current = practice?.items[index];
  const respond = (remembered: boolean) => {
    if (!practice || !current) return;
    reviewMistake(current.id, remembered);
    const n = correct + (remembered ? 1 : 0);
    setCorrect(n);
    setAnswer("");
    setRevealed(false);
    if (index === practice.items.length - 1) {
      recordRemediation({
        cause: practice.cause,
        mistakeIds: practice.items.map((m) => m.id),
        correct: n,
        total: practice.items.length,
      });
      setFinished(true);
    } else setIndex(index + 1);
  };
  return (
    <Card className="mb-4 border-amber-200">
      <h3 className="font-bold mb-2">از اشتباه مشترک تا تمرین هدفمند</h3>
      <p className="text-xs leading-6 text-slate-500 mb-3">
        بر اساس علت‌هایی که خودت ثبت کرده‌ای؛ تشخیص خودکارِ علت پنهان نیست. پاسخ
        پیش از تلاش تو پنهان می‌ماند.
      </p>
      {repeated.map(([cause, items]) => {
        const attempts = (state.remediationAttempts ?? []).filter(
            (a) => a.cause === cause,
          ),
          last = attempts.at(-1),
          previous = attempts.at(-2);
        return (
          <div
            key={cause}
            className="border-t border-slate-200 dark:border-slate-700 pt-3 mt-3"
          >
            <p className="text-sm font-bold">
              {cause} · {toFa(items.length)} اشتباه
            </p>
            {last && (
              <p className="text-xs my-2">
                آخرین تمرین: {toFa(last.correct)} از {toFa(last.total)}
                {previous
                  ? ` · قبلی: ${toFa(previous.correct)} از ${toFa(previous.total)}`
                  : ""}
                ؛ خودارزیابی روی سؤال‌های قبلی، نه اثبات رفع ضعف.
              </p>
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setPractice({
                  cause,
                  items: [...items]
                    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
                    .slice(0, 5),
                });
                setIndex(0);
                setCorrect(0);
                setRevealed(false);
                setFinished(false);
                setAnswer("");
              }}
            >
              تمرین کوتاه این علت
            </Button>
            {aiConfigured() && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void askAi(cause, items)}
              >
                🤖 توضیح هوشمند
              </Button>
            )}
          </div>
        );
      })}
      {aiFor && (
        <Modal open title={`🤖 منتور هوشمند: ${aiFor.cause}`} onClose={() => setAiFor(null)}>
          {aiFor.busy ? (
            <p className="text-sm text-slate-500 py-6 text-center">دستیار در حال جست‌وجو در کتابخانه و فکر کردن…</p>
          ) : aiFor.error ? (
            <p className="text-sm text-rose-500 leading-7 py-2">{aiFor.error}</p>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-8 whitespace-pre-wrap py-1">{aiFor.text}</p>
              {aiFor.sources && aiFor.sources.length > 0 ? (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5" aria-label="منابع کتابخانه">
                  <div className="text-[10px] font-bold text-violet-600 dark:text-violet-300 mb-1">📚 از کتابخانهٔ درسنامه‌ها (ریپوی DATA)</div>
                  <ul className="space-y-1">
                    {aiFor.sources.map((source) => (
                      <li key={`${source.index}-${source.id}`} className="text-[11px] leading-5">
                        <span className="text-slate-400">[منبع {toFa(source.index)}]</span>{" "}
                        <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-violet-700 dark:text-violet-300 underline break-words">
                          {source.title}
                        </a>
                        <span className="text-slate-500 dark:text-slate-400"> — {source.subject}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : aiFor.note ? (
                <p className="text-[10px] leading-5 text-slate-500">📚 {aiFor.note}</p>
              ) : null}
            </div>
          )}
          <p className="text-[10px] text-slate-400 mt-3 leading-relaxed">
            توضیحِ مدل زبانی است، نه واقعیتِ مرجع — همیشه با منبع درسیت چک کن. متن فقط به سرویسِ وصل‌شده در تنظیمات رفت.
          </p>
          <div className="mt-3">
            <Button variant="ghost" onClick={() => setAiFor(null)}>بستن</Button>
          </div>
        </Modal>
      )}
      {practice && (
        <Modal
          open
          title={`تمرین: ${practice.cause}`}
          onClose={() => setPractice(null)}
        >
          {finished ? (
            <>
              <p className="text-lg font-bold">
                {toFa(correct)} از {toFa(practice.items.length)} پاسخ را درست
                ارزیابی کردی.
              </p>
              <p className="text-sm leading-7 my-3">
                نتیجه ثبت شد و موعد مرور اشتباه‌ها به‌روز شد. برای سنجش انتقال
                یادگیری، بعداً سؤال تازه‌ای از همین مهارت حل کن.
              </p>
              <Button onClick={() => setPractice(null)}>پایان تمرین</Button>
            </>
          ) : current ? (
            <>
              <p className="text-xs text-slate-500 mb-3">
                سؤال {toFa(index + 1)} از {toFa(practice.items.length)}
              </p>
              <h4 className="font-bold leading-7">{current.question}</h4>
              <label className="text-sm block mt-4">
                پاسخ تو
                <textarea
                  aria-label="پاسخ تمرین"
                  className="w-full border rounded-xl p-3 bg-transparent mt-2"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                />
              </label>
              {!revealed ? (
                <Button className="mt-3" onClick={() => setRevealed(true)}>
                  پاسخ دادم؛ مقایسه با پاسخ ثبت‌شده
                </Button>
              ) : (
                <>
                  <p className="text-sm leading-7 bg-teal-50 dark:bg-teal-950/30 p-3 rounded-xl my-3">
                    {current.answer}
                  </p>
                  <div className="flex gap-2">
                    <Button onClick={() => respond(true)}>
                      درست پاسخ دادم
                    </Button>
                    <Button variant="secondary" onClick={() => respond(false)}>
                      نیاز به تمرین دارم
                    </Button>
                  </div>
                </>
              )}
            </>
          ) : (
            <p>سؤالی باقی نمانده است.</p>
          )}
        </Modal>
      )}
    </Card>
  );
}
