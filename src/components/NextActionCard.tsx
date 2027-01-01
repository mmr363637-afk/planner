import { useMemo, useState } from "react";
import { useStore } from "../store";
import { useNav } from "../nav";
import { recommendNext } from "../lib/decisions";
import { todayKey, toFa } from "../lib/jalali";
import { Button, Card } from "./ui";

export default function NextActionCard() {
  const { state, startSession, updateSettings } = useStore(),
    { go } = useNav();
  const [budget, setBudget] = useState(25),
    [energy, setEnergy] = useState<"normal" | "low">(() => {
      const h = new Date().getHours();
      return h < 6 || h >= 23 ? "low" : "normal";
    });
  const today = todayKey();
  const dismissed =
    state.settings.dismissedRecommendations?.date === today
      ? state.settings.dismissedRecommendations.keys
      : [];
  const list = useMemo(
    () => recommendNext(state, today, budget, energy),
    [state, today, budget, energy],
  );
  const next = list.find((r) => !dismissed.includes(r.key));
  const labels = {
    study: "مطالعه",
    review: "مرور مبحث",
    cards: "مرور کارت",
    mistakes: "تمرین اشتباهات",
  };
  if (state.activeSession)
    return (
      <Card className="mb-4 !border-teal-400/60 flex items-center gap-3">
        <span className="ui-icon-tile w-11 h-11 shrink-0 text-xl bg-teal-100 dark:bg-teal-500/20">⏳</span>
        <div className="flex-1 min-w-0 font-extrabold text-slate-800 dark:text-slate-100">مطالعه‌ات در جریان است</div>
        <Button onClick={() => go("study")}>ادامهٔ جلسه</Button>
      </Card>
    );
  return (
    <Card className="mb-4 !border-teal-300/70 dark:!border-teal-600/40 !bg-gradient-to-l from-teal-50/80 via-white to-white dark:!from-teal-950/40 dark:!via-slate-800/80 dark:!to-slate-800/80 overflow-hidden">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 text-xs font-extrabold text-teal-700 dark:text-teal-300">
          <span className="w-2 h-2 rounded-full bg-teal-500 shadow-[0_0_0_3px_var(--acc-100)] dark:shadow-[0_0_0_3px_var(--acc-900)]" />
          یک قدم روشن، همین حالا
        </div>
        <div className="flex items-center gap-1.5">
          <select
            aria-label="وقت آزاد برای پیشنهاد"
            className="rounded-lg border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/5 px-2 py-1 text-[11px] font-bold"
            value={budget}
            onChange={(e) => setBudget(Number(e.target.value))}
          >
            {[10, 15, 25, 45, 60].map((n) => (
              <option key={n} value={n}>{toFa(n)} د</option>
            ))}
          </select>
          <select
            aria-label="انرژی برای پیشنهاد"
            className="rounded-lg border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/5 px-2 py-1 text-[11px] font-bold"
            value={energy}
            onChange={(e) => setEnergy(e.target.value as typeof energy)}
          >
            <option value="normal">انرژی معمولی</option>
            <option value="low">انرژی کم</option>
          </select>
        </div>
      </div>
      {next ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="ui-icon-tile w-11 h-11 shrink-0 text-xl bg-teal-100 dark:bg-teal-500/20">🎯</span>
          <div className="flex-1 min-w-[160px]">
            <div className="font-extrabold text-slate-800 dark:text-slate-100 leading-snug">
              {labels[next.kind]}: {next.title}
            </div>
            <div className="text-[11px] font-medium text-teal-700 dark:text-teal-300 mt-0.5">
              یک نوبت {toFa(next.minutes)} دقیقه‌ای
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => {
                if (next.kind === "study") {
                  startSession(next.topicId ?? null, "free", next.taskId, next.minutes);
                  go("study");
                } else
                  go("reviews", {
                    reviewSub: next.kind === "review" ? "reviews" : next.kind,
                    reviewTopic: next.topicId,
                  });
              }}
            >
              {next.kind === "study" ? "شروع پیشنهاد" : "باز کردن تمرین"}
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                updateSettings({
                  dismissedRecommendations: { date: today, keys: [...dismissed, next.key] },
                })
              }
            >
              بعدی
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="ui-icon-tile w-11 h-11 shrink-0 text-xl bg-teal-100 dark:bg-teal-500/20">✨</span>
          <div className="flex-1 min-w-[160px] font-extrabold text-slate-800 dark:text-slate-100">
            {list.length ? "همهٔ پیشنهادها را کنار گذاشتی" : "از یک جلسهٔ کوتاه شروع کن"}
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() => {
                startSession(null, "free", undefined, 20);
                go("study");
              }}
            >
              شروع ۲۰ دقیقه
            </Button>
            {list.length > 0 && (
              <Button
                variant="ghost"
                onClick={() => updateSettings({ dismissedRecommendations: { date: today, keys: [] } })}
              >
                بازگرداندن
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
