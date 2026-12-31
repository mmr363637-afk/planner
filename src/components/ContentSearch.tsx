// ===== 🔎 پنجرهٔ «جست‌وجوی سراسری در محتوا» =====
//
// یک جا برای پیدا کردنِ یک موضوع در همهٔ کتابخانه، در دو لایه:
//
//   ۱) عنوان‌ها — بی‌درنگ و آفلاین، فقط روی مانیفستِ کش‌شده.
//   ۲) متنِ درسنامه‌ها — با دکمه، در دسته‌های ۶تایی. اگر عنوانی نزدیک بود، همان‌ها
//      خوانده می‌شوند؛ اگر عبارت در متن‌ها بود (نه در عنوان‌ها) اسکنِ کلِ کتابخانه
//      دسته‌به‌دسته جلو می‌رود و دکمهٔ «۶ درسنامهٔ بعدی» ادامه می‌دهد.
//
// چرا دسته‌ای؟ چون «جست‌وجوی سراسری» نباید به دانلودِ ۳۸۰ فایل (چند صد مگابایت)
// تبدیل شود. هر صفحه یک‌بار در همان نشست خوانده و در کشِ حافظه می‌ماند، و کاربر
// دقیقاً می‌بیند چند تا از چند تا بررسی شد. هیچ صفحه‌ای روی دیسک ذخیره نمی‌شود و
// هیچ سهمیه‌ای از هوش مصنوعی مصرف نمی‌شود.

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Button, Chip, Modal, inputClass } from "./ui";
import { toFa } from "../lib/jalali";
import {
  DEEP_SEARCH_HIT_LIMIT,
  DEEP_SEARCH_LESSON_LIMIT,
  deepSearch,
  localSearch,
  queryTerms,
  titleSearch,
  type ContentHit,
} from "../lib/contentSearch";
import { useStore } from "../store";
import { lessonUrl, loadLibraryManifest, type LibraryLoad } from "../lib/lessonLibrary";
import { trackFeature } from "../lib/usage";
import { cn } from "../utils/cn";
import type { LessonMeta } from "../types";

const LessonAiTools = lazy(() => import("./LessonAiTools"));

interface Props {
  open: boolean;
  onClose: () => void;
  /** عبارتِ اولیه (مثلاً از جست‌وجوی کتابخانه) */
  initialQuery?: string;
}

/** عبارت‌های پرسش را در بریدهٔ متن پررنگ می‌کند */
function Highlight({ text, query }: { text: string; query: string }) {
  const terms = useMemo(() => queryTerms(query), [query]);
  const pattern = useMemo(
    () => terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).filter(Boolean),
    [terms],
  );
  if (pattern.length === 0) return <>{text}</>;
  const parts = text.split(new RegExp(`(${pattern.join("|")})`, "gi"));
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <mark key={index} className="bg-amber-200/70 dark:bg-amber-500/30 text-inherit rounded px-0.5">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

export default function ContentSearch({ open, onClose, initialQuery = "" }: Props) {
  const { state } = useStore();
  const [query, setQuery] = useState(initialQuery);
  const [load, setLoad] = useState<LibraryLoad | null>(null);
  const [loading, setLoading] = useState(false);
  const [hits, setHits] = useState<ContentHit[]>([]);
  const [deepBusy, setDeepBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** چند درسنامه از ابتدای کتابخانه برای دستهٔ بعدی بررسی شد (اسکنِ کل) */
  const [scanned, setScanned] = useState(0);
  const [toolsFor, setToolsFor] = useState<{ lesson: LessonMeta; tool: "cards" | "summary" } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    loadLibraryManifest()
      .then((value) => {
        if (!cancelled) setLoad(value);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // عبارت عوض شد ⇒ نتیجهٔ قبلی معتبر نیست
  useEffect(() => {
    setHits([]);
    setScanned(0);
    setError(null);
    setNote(null);
  }, [query]);

  const manifest = load?.manifest ?? null;
  const allLessons = manifest?.lessons ?? [];
  const quick = useMemo(() => titleSearch(manifest, query), [manifest, query]);
  // 🗂 دادهٔ خودِ کاربر (کارت‌ها و یادداشت‌ها) — محلی و بدونِ هیچ درخواستی
  const local = useMemo(() => {
    const items = [
      ...(state.flashcards ?? []).map((card) => ({ kind: "card" as const, id: card.id, title: card.front, body: card.back })),
      ...(state.topics ?? [])
        .filter((topic) => (topic.description ?? "").trim().length > 0)
        .map((topic) => ({ kind: "note" as const, id: topic.id, title: topic.name, body: topic.description ?? "" })),
    ];
    return localSearch(query, items);
  }, [query, state.flashcards, state.topics]);
  const titlePool = useMemo(() => quick.map((hit) => hit.lesson), [quick]);
  const libraryPool = titlePool.length > 0 ? titlePool : allLessons;
  const batchStart = titlePool.length > 0 ? 0 : scanned;
  const batch = useMemo(
    () => libraryPool.slice(batchStart, batchStart + DEEP_SEARCH_LESSON_LIMIT),
    [libraryPool, batchStart],
  );
  const remaining = Math.max(0, libraryPool.length - (batchStart + batch.length));

  const runDeep = () => {
    if (deepBusy || batch.length === 0) return;
    const ctl = new AbortController();
    controller.current = ctl;
    const isFirst = scanned === 0 && hits.length === 0;
    setDeepBusy(true);
    setError(null);
    setNote(null);
    setProgress({ done: 0, total: batch.length, title: "" });
    trackFeature("lesson_library");
    deepSearch(query, batch, {
      signal: ctl.signal,
      lessonLimit: batch.length,
      hitLimit: DEEP_SEARCH_HIT_LIMIT,
      onProgress: (done, total, lesson) => {
        if (alive.current) setProgress({ done, total: Math.min(total, batch.length), title: lesson.title });
      },
    })
      .then((found) => {
        if (!alive.current || ctl.signal.aborted) return;
        const merged = isFirst ? found : [...hits, ...found];
        // یکتا کردن بر اساس درسنامه+بخش+بریده
        const seen = new Set<string>();
        const unique = merged.filter((hit) => {
          const key = `${hit.lesson.id}|${hit.section}|${hit.snippet.slice(0, 40)}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setHits(unique.slice(0, DEEP_SEARCH_HIT_LIMIT * 2));
        setScanned(batchStart + batch.length);
        if (unique.length === 0) {
          setError(
            remaining > 0
              ? "در این دسته پیدا نشد — «درسنامه‌های بعدی» را بزن تا ادامهٔ کتابخانه بررسی شود."
              : "در متنِ درسنامه‌ها پیدا نشد؛ عبارتِ کوتاه‌تر یا واژهٔ کلیدی‌تری را امتحان کن.",
          );
        } else if (remaining > 0) {
          setNote(`${toFa(scanned + batch.length)} درسنامه بررسی شد؛ ${toFa(remaining)} درسنامهٔ دیگر مانده.`);
        }
      })
      .catch((e) => {
        if (alive.current && !ctl.signal.aborted) setError(e instanceof Error ? e.message : "جست‌وجو ناموفق بود.");
      })
      .finally(() => {
        if (!alive.current) return;
        setDeepBusy(false);
        setProgress(null);
        if (controller.current === ctl) controller.current = null;
      });
  };

  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    setDeepBusy(false);
    setProgress(null);
  };

  const close = () => {
    cancel();
    onClose();
  };

  const batchLabel = titlePool.length > 0
    ? `🔎 جست‌وجوی عمیق در متنِ ${toFa(batch.length)} درسنامهٔ نزدیک`
    : scanned === 0
      ? `🔎 جست‌وجو در متنِ ${toFa(batch.length)} درسنامهٔ اولِ کتابخانه`
      : `🔎 ${toFa(batch.length)} درسنامهٔ بعدی`;

  return (
    <Modal open={open} onClose={close} title="🔎 جست‌وجوی سراسری در محتوا">
      <div className="space-y-3">
        <input
          autoFocus
          className={cn(inputClass, "text-sm")}
          placeholder="مثلاً: آمبولی ریه، سندرم کرونری حاد، هیپرکالمی…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="عبارتِ جست‌وجو در محتوا"
        />

        {loading && <p className="text-[11px] text-slate-500 animate-pulse">فهرستِ کتابخانه را می‌آورم…</p>}
        {!loading && !manifest && (
          <p role="status" className="text-[11px] leading-6 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 p-2.5">
            فهرستِ کتابخانه در دسترس نیست (آفلاین؟). جست‌وجوی عمیق در متن به این فهرست نیاز دارد؛
            خودِ کتابخانه و درسنامه‌های کش‌شده همچنان کار می‌کنند.
          </p>
        )}

        {query.trim() && manifest && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                📚 درسنامه‌های نزدیک به عنوان ({toFa(quick.length)})
              </span>
              {load?.source === "cache" && <span className="text-[10px] text-slate-400">از کشِ مانیفست</span>}
            </div>
            {quick.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                عنوانِ نزدیکی پیدا نشد؛ لایهٔ عمیق می‌تواند متنِ همهٔ درسنامه‌ها را دسته‌به‌دسته بگردد.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {quick.map((hit) => (
                  <li key={hit.lesson.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-2">
                    <div className="flex items-start justify-between gap-2">
                      <a
                        href={lessonUrl(hit.lesson)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[12px] font-bold text-slate-800 dark:text-slate-100 hover:text-violet-700 dark:hover:text-violet-300 min-w-0 break-words"
                      >
                        {hit.lesson.title}
                      </a>
                      <button
                        type="button"
                        onClick={() => setToolsFor({ lesson: hit.lesson, tool: "cards" })}
                        className="shrink-0 text-[10px] px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:border-violet-300"
                        title="کارت، آزمون، پادکست و پرسش از همین درسنامه"
                      >
                        🧰
                      </button>
                      <button
                        type="button"
                        onClick={() => setToolsFor({ lesson: hit.lesson, tool: "summary" })}
                        className="shrink-0 text-[10px] px-2 py-0.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:border-violet-300"
                        title="خلاصهٔ امتحان‌محورِ همین درسنامه"
                      >
                        🧾
                      </button>
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {hit.section} · {hit.snippet}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" disabled={deepBusy || batch.length === 0} onClick={runDeep}>
                {deepBusy ? "در حال جست‌وجو…" : batchLabel}
              </Button>
              {deepBusy && (
                <Button size="sm" variant="ghost" onClick={cancel}>
                  لغو
                </Button>
              )}
              {progress && (
                <span className="text-[10px] text-slate-500">
                  {toFa(progress.done)} از {toFa(progress.total)}
                  {progress.title ? ` — ${progress.title}` : ""}
                </span>
              )}
            </div>
            <p className="text-[10px] leading-5 text-slate-400">
              هر بار فقط یک دسته (حداکثر {toFa(DEEP_SEARCH_LESSON_LIMIT)} درسنامه) خوانده می‌شود،
              هر صفحه یک‌بار در همین نشست و بدونِ ذخیره روی دستگاه. این جست‌وجو هیچ سهمیه‌ای از هوش مصنوعی مصرف نمی‌کند.
            </p>
          </div>
        )}

        {query.trim() && local.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">🗂 در کارت‌ها و یادداشت‌های من ({toFa(local.length)})</span>
              <Chip>محلی — بدونِ ارسال به هیچ سرویسی</Chip>
            </div>
            <ul className="space-y-1.5 max-h-48 overflow-y-auto">
              {local.map((hit) => (
                <li key={`${hit.kind}-${hit.id}`} className="rounded-xl border border-slate-200 dark:border-slate-700 p-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 min-w-0 break-words">
                      {hit.kind === "card" ? "🃏 " : "📝 "}
                      {hit.title}
                    </span>
                    <span className="shrink-0 text-[10px] text-slate-400">{hit.kind === "card" ? "کارت" : "یادداشتِ مبحث"}</span>
                  </div>
                  <p className="text-[10px] leading-5 text-slate-500 dark:text-slate-400 mt-0.5">
                    <Highlight text={hit.snippet} query={query} />
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && <p role="alert" className="text-[11px] leading-6 rounded-xl bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-300 p-2.5">{error}</p>}
        {note && !error && <p className="text-[10px] text-slate-500">{note}</p>}

        {hits.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                📖 در متنِ درسنامه‌ها ({toFa(hits.length)})
              </span>
              <Chip>از {toFa(scanned)} درسنامهٔ بررسی‌شده</Chip>
            </div>
            <ul className="space-y-1.5 max-h-72 overflow-y-auto">
              {hits.map((hit, index) => (
                <li key={`${hit.lesson.id}-${index}`} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <a
                      href={lessonUrl(hit.lesson)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-violet-700 dark:text-violet-300 underline-offset-2 hover:underline min-w-0 break-words"
                    >
                      {hit.lesson.title}
                    </a>
                    <span className="shrink-0 text-[10px] text-slate-400">{hit.section}</span>
                  </div>
                  <p className="text-[11px] leading-6 text-slate-600 dark:text-slate-300 mt-1">
                    <Highlight text={hit.snippet} query={query} />
                  </p>
                  <div className="flex gap-3 mt-1">
                    <button
                      type="button"
                      onClick={() => setToolsFor({ lesson: hit.lesson, tool: "cards" })}
                      className="text-[10px] text-slate-500 hover:text-violet-600 dark:text-slate-400"
                    >
                      🧰 ابزارهای این درسنامه
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolsFor({ lesson: hit.lesson, tool: "summary" })}
                      className="text-[10px] text-slate-500 hover:text-violet-600 dark:text-slate-400"
                    >
                      🧾 خلاصهٔ همین درسنامه
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {toolsFor && (
        <Suspense fallback={null}>
          <LessonAiTools
            lesson={toolsFor.lesson}
            initialTool={toolsFor.tool}
            onClose={() => setToolsFor(null)}
          />
        </Suspense>
      )}
    </Modal>
  );
}
