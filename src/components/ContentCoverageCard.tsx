// ===== 🗺 پوششِ محتوا: کدام مبحث درسنامهٔ آماده دارد و کدام ندارد؟ =====
//
// این کارت **کاملاً آفلاین** است و هیچ درخواستی به دستیار یا جای دیگری نمی‌فرستد؛
// فقط مانیفستِ کتابخانه (که همان کشِ ۶ ساعته را دارد) + دروس و مباحثِ خودِ اپ را
// کنارِ هم می‌گذارد. هدف: قبل از برنامه‌ریزی بدانی برای کدام مبحث «متنِ آماده»
// داری و برای کدام نداری — تا وقتت را جای اشتباه نگذاری.
//
// قاعده‌ها:
//   • تطبیقِ مبحث↔درسنامه «کلمه‌ای/ریشه‌ای» است (همان `searchLessonsRanked`)، پس
//     برچسبش صادقانه «درسنامهٔ نزدیک» است، نه «قطعاً همین درسنامه».
//   • اگر مخزن در دسترس نبود، کارت ساکت پنهان می‌شود (اپ مثلِ قبل کار می‌کند).
//   • لینکِ هر درسنامه در تبِ تازه باز می‌شود؛ هیچ محتوایی در اپ باندل نمی‌شود.

import { useEffect, useMemo, useState } from "react";
import { useStore } from "../store";
import { Button, Card, Chip } from "./ui";
import { toFa } from "../lib/jalali";
import { formatDurationFa, lessonUrl, lessonsForSubject, loadLibraryManifest, searchLessonsRanked, type LibraryLoad } from "../lib/lessonLibrary";
import type { LessonMeta } from "../types";

/** چند مبحثِ بی‌درسنامه حداکثر فهرست شود (بقیه با عدد خلاصه می‌شوند) */
const GAP_LIMIT = 6;

interface Row {
  subjectId: string;
  subjectName: string;
  color: string;
  topics: { id: string; name: string; lesson: LessonMeta | null }[];
  lessonCount: number;
  minutes: number;
}

export default function ContentCoverageCard() {
  const { state } = useStore();
  const [load, setLoad] = useState<LibraryLoad | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    setBusy(true);
    loadLibraryManifest()
      .then((value) => {
        if (alive) setLoad(value);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setBusy(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const manifest = load?.manifest ?? null;

  const rows = useMemo<Row[]>(() => {
    if (!manifest) return [];
    return state.subjects.map((subject) => {
      const lessons = lessonsForSubject(manifest, subject);
      const inSubject = new Set(lessons.map((lesson) => lesson.id));
      const topics = state.topics
        .filter((topic) => topic.subjectId === subject.id)
        .map((topic) => {
          // اول در همان درس بگرد، بعد در کلِ کتابخانه — «نزدیک‌ترین عنوان»
          const local = searchLessonsRanked(manifest, topic.name).find((lesson) => inSubject.has(lesson.id)) ?? null;
          const nearest = local ?? searchLessonsRanked(manifest, topic.name)[0] ?? null;
          return { id: topic.id, name: topic.name, lesson: nearest };
        });
      return {
        subjectId: subject.id,
        subjectName: subject.name,
        color: subject.color,
        topics,
        lessonCount: lessons.length,
        minutes: lessons.reduce((sum, lesson) => sum + lesson.minutes, 0),
      };
    });
  }, [manifest, state.subjects, state.topics]);

  const totals = useMemo(() => {
    const topics = rows.flatMap((row) => row.topics);
    const withLesson = topics.filter((topic) => topic.lesson).length;
    const lessons = rows.reduce((sum, row) => sum + row.lessonCount, 0);
    const minutes = rows.reduce((sum, row) => sum + row.minutes, 0);
    const gaps = rows.filter((row) => row.lessonCount === 0);
    return { topics: topics.length, withLesson, lessons, minutes, gaps };
  }, [rows]);

  // بدونِ مانیفست یا بدونِ درس/مبحث، کارت هیچ چیزی نمی‌گوید: پنهان می‌ماند.
  if (busy || !manifest || state.subjects.length === 0) return null;

  const missing = rows.flatMap((row) => row.topics.filter((topic) => !topic.lesson).map((topic) => ({ ...topic, subjectName: row.subjectName })));
  const pct = totals.topics > 0 ? Math.round((totals.withLesson / totals.topics) * 100) : 0;

  return (
    <Card className="mb-4">
      <div className="flex items-center justify-between gap-2 mb-1">
        <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">🗺 پوششِ محتوا: مبحث‌ها در برابر کتابخانه</h3>
        <Chip>{toFa(pct)}٪ مبحث‌ها درسنامهٔ نزدیک دارند</Chip>
      </div>
      <p className="text-[11px] leading-6 text-slate-500 dark:text-slate-400 mb-3">
        آفلاین و بدونِ هوش مصنوعی: فقط دروس و مباحثِ خودت را با مانیفستِ کتابخانه مقایسه می‌کند.
        «درسنامهٔ نزدیک» بر اساسِ تطبیقِ عنوان است؛ برای اطمینان، خودِ درسنامه را باز کن.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
        <Stat label="درسنامه در مخزن" value={toFa(totals.lessons)} />
        <Stat label="زمانِ محتوا" value={formatDurationFa(totals.minutes, toFa)} />
        <Stat label="مبحث با درسنامه" value={`${toFa(totals.withLesson)} از ${toFa(totals.topics)}`} />
        <Stat label="درسِ بی‌درسنامه" value={toFa(totals.gaps.length)} />
      </div>

      {totals.gaps.length > 0 && (
        <p className="text-[11px] leading-6 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 p-2.5 mb-3">
          ⚠️ برای {totals.gaps.map((row) => row.subjectName).slice(0, 4).join("، ")}
          {totals.gaps.length > 4 ? ` و ${toFa(totals.gaps.length - 4)} درسِ دیگر` : ""} در مخزنِ محتوا درسنامه‌ای تعریف نشده —
          مطالعه‌شان با جزوه/کتابِ خودت است.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" onClick={() => setOpen((value) => !value)}>
          {open ? "بستنِ جزئیات" : "دیدنِ جزئیات به‌تفکیکِ درس"}
        </Button>
        {load?.source === "cache" && <span className="text-[10px] text-slate-400">آفلاین — از نسخهٔ کش‌شدهٔ مانیفست</span>}
      </div>

      {open && (
        <div className="mt-3 space-y-2">
          {rows.map((row) => {
            const rowMissing = row.topics.filter((topic) => !topic.lesson).length;
            return (
              <div key={row.subjectId} className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: row.color }} aria-hidden="true" />
                    {row.subjectName}
                  </span>
                  <span className={row.lessonCount === 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-500"}>
                    {row.lessonCount === 0 ? "بدونِ درسنامه" : `${toFa(row.lessonCount)} درسنامه · ${formatDurationFa(row.minutes, toFa)}`}
                  </span>
                </div>
                {row.topics.length > 0 && (
                  <p className="text-[10px] leading-5 text-slate-500 mt-1">
                    {toFa(row.topics.length - rowMissing)} از {toFa(row.topics.length)} مبحث درسنامهٔ نزدیک دارد
                    {rowMissing > 0 ? ` · ${toFa(rowMissing)} مبحث دست‌نخورده` : ""}
                  </p>
                )}
              </div>
            );
          })}

          {missing.length > 0 && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
              <div className="text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1">مبحث‌های بی‌درسنامه (نزدیک‌ترین درسنامه پیدا نشد)</div>
              <p className="text-[11px] leading-6 text-slate-600 dark:text-slate-300">
                {missing.slice(0, GAP_LIMIT).map((topic) => `${topic.name} (${topic.subjectName})`).join(" · ")}
                {missing.length > GAP_LIMIT ? ` و ${toFa(missing.length - GAP_LIMIT)} موردِ دیگر` : ""}
              </p>
            </div>
          )}

          {manifest.lessons.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5">
              <div className="text-[10px] font-bold text-slate-600 dark:text-slate-300 mb-1">پیشنهادِ شروع</div>
              <div className="flex flex-wrap gap-1.5">
                {manifest.lessons.slice(0, 4).map((lesson) => (
                  <a key={lesson.id} href={lessonUrl(lesson)} target="_blank" rel="noopener noreferrer" className="text-[10px] px-2 py-1 rounded-lg bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 underline-offset-2 hover:underline">
                    {lesson.title}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-2.5 py-2">
      <div className="text-[10px] text-slate-500 dark:text-slate-400">{label}</div>
      <div className="text-[12px] font-bold text-slate-800 dark:text-slate-100 tabular-nums">{value}</div>
    </div>
  );
}
