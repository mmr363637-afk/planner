import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { aiConfigured, subscribeAiConfig } from "../lib/ai";
import { summarizeLesson } from "../lib/aiLessonTools";
import { titleSearch } from "../lib/contentSearch";
import { lessonUrl, loadLibraryManifest } from "../lib/lessonLibrary";
import { chatPersistenceEnabled, clearStoredChats, loadChats, saveChats, setChatPersistenceEnabled } from "../lib/chatStore";
import { gatherLibraryGrounding, libraryGroundingEnabled, setLibraryGroundingEnabled, type LibraryGrounding, type LibrarySource } from "../lib/aiLibrary";
import { aiAssistantReply, assistantSection, ASSISTANT_HISTORY_LIMIT, ASSISTANT_QUESTION_LIMIT, ASSISTANT_SECTIONS, buildAssistantContext, type AssistantMessage, type AssistantSection } from "../lib/studyAssistant";
import { toFa } from "../lib/jalali";
import { trackFeature } from "../lib/usage";
import { useNav } from "../nav";
import { useStore } from "../store";
import { cn } from "../utils/cn";
import { Button, Modal, inputClass } from "./ui";
import type { LessonMeta, LibraryManifest } from "../types";

/** پیامِ گفت‌وگو + منابعِ کتابخانه‌ای که پاسخ بر پایهٔ آن‌ها ساخته شده */
type UiMessage = AssistantMessage & { sources?: LibrarySource[] };

const EMPTY_MESSAGES: UiMessage[] = [];
const DISPLAY_HISTORY_LIMIT = 20;

export default function AiAssistantDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state } = useStore();
  const nav = useNav();
  const section = assistantSection(nav);
  const info = ASSISTANT_SECTIONS[section];
  const [connected, setConnected] = useState(aiConfigured);
  // 💾 گفت‌وگوها در حافظهٔ همین دستگاه ذخیره می‌شوند (کلیدِ جدا از AppState، پس در
  // بکاپ/سینکِ داده‌های درسی نمی‌روند). با سوییچِ «ذخیرهٔ گفت‌وگو» خاموش می‌شود و
  // خاموش‌کردن، هر چه ذخیره شده را پاک می‌کند.
  const [conversations, setConversations] = useState<Partial<Record<AssistantSection, UiMessage[]>>>(() => loadChats() as Partial<Record<AssistantSection, UiMessage[]>>);
  const [keepChats, setKeepChats] = useState(chatPersistenceEnabled);
  const [question, setQuestion] = useState("");
  const [includeContext, setIncludeContext] = useState(false);
  // 📚 پیش‌فرض روشن است: پرسش اول در کتابخانهٔ درسنامه‌های مخزنِ DATA می‌گردد.
  const [useLibrary, setUseLibrary] = useState(libraryGroundingEnabled);
  const [stage, setStage] = useState<"search" | "answer" | null>(null);
  const [libraryNote, setLibraryNote] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 🧾 خلاصهٔ یک درسنامهٔ مشخص (کاربر اسمش را می‌گوید/انتخاب می‌کند)
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryQuery, setSummaryQuery] = useState("");
  const [manifest, setManifest] = useState<LibraryManifest | null>(null);
  const [summaryBusy, setSummaryBusy] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const scope = useRef({ open, section });
  scope.current = { open, section };
  const questionRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const messages = conversations[section] ?? EMPTY_MESSAGES;
  const summaryHits = useMemo(() => (summaryQuery.trim() ? titleSearch(manifest, summaryQuery, 5) : []), [manifest, summaryQuery]);

  /** 🧾 خلاصهٔ درسنامه‌ای که کاربر اسمش را گفت/انتخاب کرد، مستقیم در گفت‌وگو */
  const runSummary = async (lesson: LessonMeta) => {
    if (summaryBusy) return;
    setSummaryBusy(lesson.id);
    setError(null);
    try {
      const text = await summarizeLesson(lesson);
      const subjectName = manifest?.subjects.find((item) => item.key === lesson.subject)?.name ?? lesson.subject;
      setConversations((previous) => ({
        ...previous,
        [section]: [
          ...(previous[section] ?? []),
          { role: "user", content: `🧾 خلاصهٔ درسنامهٔ «${lesson.title}»` },
          {
            role: "assistant",
            content: text,
            sources: [{ index: 1, id: lesson.id, title: lesson.title, subject: subjectName, url: lessonUrl(lesson) }],
          },
        ],
      }));
      setSummaryOpen(false);
      setSummaryQuery("");
      trackFeature("ai_report");
    } catch (e) {
      setError(e instanceof Error ? e.message : "خلاصه‌سازی ناموفق بود.");
    } finally {
      setSummaryBusy(null);
    }
  };
  const busy = pending !== null;
  const context = useMemo(() => open && includeContext ? buildAssistantContext(state, section) : undefined, [state, section, open, includeContext]);

  // هر تغییری در گفت‌وگو ⇒ نوشتن روی دستگاه (با سقف‌های chatStore)
  useEffect(() => {
    if (!keepChats) return;
    saveChats(conversations as Record<string, { role: "user" | "assistant"; content: string; sources?: LibrarySource[] }[]>);
  }, [conversations, keepChats]);

  const cancel = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setPending(null);
    setStage(null);
  }, []);
  const close = () => { cancel(); onClose(); };

  useEffect(() => {
    cancel();
    setIncludeContext(false);
    setError(null);
    setLibraryNote(null);
  }, [open, section, cancel]);
  useEffect(() => { setQuestion(""); }, [section]);
  // فهرستِ کتابخانه فقط وقتی پنجرهٔ خلاصه باز می‌شود گرفته می‌شود (و از کشِ ۶ساعته می‌آید)
  useEffect(() => {
    if (!open || !summaryOpen || manifest) return;
    let cancelled = false;
    loadLibraryManifest()
      .then((value) => { if (!cancelled) setManifest(value.manifest); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [open, summaryOpen, manifest]);
  useEffect(() => subscribeAiConfig(() => {
    cancel();
    setConnected(aiConfigured());
    setConversations({});
    setQuestion("");
    setError(null);
    setLibraryNote(null);
    setIncludeContext(false);
  }), [cancel]);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);
  useEffect(() => {
    if (open && connected && !busy) questionRef.current?.focus();
  }, [open, connected, busy]);
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages, pending, open]);

  const send = async () => {
    const text = question.trim();
    if (!text || !open || !connected || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(text);
    setError(null);
    const current = () => request.current === controller && scope.current.open && scope.current.section === section && aiConfigured();
    try {
      let grounding: LibraryGrounding | null = null;
      if (useLibrary) {
        setStage("search");
        grounding = await gatherLibraryGrounding(text, { signal: controller.signal });
        if (!current()) return;
        if (grounding.sources.length === 0) {
          // کتابخانه چیزی نداشت — این خطا نیست؛ فقط صادقانه گفته می‌شود.
          setLibraryNote(grounding.note || "در کتابخانهٔ درسنامه‌ها چیزی مرتبط با این سؤال پیدا نشد.");
          grounding = null;
        } else {
          setLibraryNote(null);
        }
        setStage("answer");
      }
      const reply = await aiAssistantReply(section, text, context, messages, controller.signal, grounding ?? undefined);
      if (!current()) return;
      setConversations((previous) => ({
        ...previous,
        [section]: [
          ...(previous[section] ?? []),
          { role: "user" as const, content: text },
          { role: "assistant" as const, content: reply, ...(grounding ? { sources: grounding.sources } : {}) },
        ].slice(-DISPLAY_HISTORY_LIMIT),
      }));
      setQuestion("");
      trackFeature("ai_assistant");
      if (grounding) trackFeature("ai_library");
    } catch (e) {
      if (current() && !controller.signal.aborted) setError(e instanceof Error ? e.message : "ارتباط با دستیار ناموفق بود؛ دوباره تلاش کن.");
    } finally {
      if (request.current === controller) { request.current = null; setPending(null); setStage(null); }
    }
  };
  const submit = (event: FormEvent) => { event.preventDefault(); void send(); };

  return (
    <Modal open={open} title="🤖 دستیار هوشمند" onClose={close}>
      <div className="space-y-4">
        <div className="rounded-2xl bg-violet-50 dark:bg-violet-950/30 p-3">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-bold text-violet-700 dark:text-violet-300">همراهِ بخش {info.title}</span>
            <span className="text-[10px] text-slate-500">{connected ? "آنلاین · با اتصال خودت" : "هنوز متصل نیست"}</span>
          </div>
          <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">{info.description}</p>
        </div>

        {!connected ? (
          <div className="space-y-3">
            <p className="text-sm leading-7 text-slate-600 dark:text-slate-300">
              برای استفاده، در «تنظیمات ← هوشمند و استفاده ← دستیار هوشمند» سرویس خودت را وصل کن.
              همان اتصال برای همهٔ بخش‌ها استفاده می‌شود؛ نیازی به کلید جداگانه نیست.
              بدون اتصال، همهٔ ابزارهای آفلاین مثل قبل کار می‌کنند.
            </p>
            <Button onClick={() => { close(); nav.go("settings"); }}>رفتن به تنظیمات دستیار</Button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1.5" aria-label="پیشنهادهای این بخش">
              {info.suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={busy}
                  onClick={() => { setQuestion(suggestion); setError(null); questionRef.current?.focus(); }}
                  className="text-right text-xs leading-6 rounded-xl px-3 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/20 transition-colors disabled:opacity-40"
                >
                  ✨ {suggestion}
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => { setSummaryOpen((value) => !value); setError(null); }}
                  className="text-[11px] font-medium text-violet-700 dark:text-violet-300"
                  aria-expanded={summaryOpen}
                >
                  🧾 خلاصهٔ یک درسنامهٔ مشخص
                </button>
                <span className="text-[10px] text-slate-400">{summaryOpen ? "ببند" : "اسمِ درسنامه را انتخاب کن"}</span>
              </div>
              {summaryOpen && (
                <div className="space-y-2">
                  <input
                    className={cn(inputClass, "text-xs")}
                    placeholder="🔍 نامِ درسنامه (مثلاً تنگی آئورت)…"
                    aria-label="نامِ درسنامه برای خلاصه"
                    value={summaryQuery}
                    onChange={(event) => setSummaryQuery(event.target.value)}
                  />
                  {summaryQuery.trim() && summaryHits.length === 0 && (
                    <p className="text-[10px] text-slate-500">
                      {manifest ? "درسنامه‌ای با این نام پیدا نشد؛ عبارتِ کوتاه‌تری بنویس." : "فهرستِ کتابخانه در دسترس نیست (آفلاین؟)."}
                    </p>
                  )}
                  <div className="flex flex-col gap-1">
                    {summaryHits.map((hit) => (
                      <button
                        key={hit.lesson.id}
                        type="button"
                        disabled={summaryBusy !== null}
                        onClick={() => void runSummary(hit.lesson)}
                        className="text-right text-[11px] leading-6 rounded-lg px-2 py-1.5 border border-slate-200 dark:border-slate-700 hover:border-violet-300 hover:bg-violet-50 dark:hover:bg-violet-950/20 disabled:opacity-40"
                      >
                        {summaryBusy === hit.lesson.id ? "⏳ در حال خلاصه‌کردن…" : `📄 ${hit.lesson.title}`}
                        <span className="block text-[10px] text-slate-400">{hit.section}</span>
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] leading-5 text-slate-500">
                    متنِ همان درسنامه از مخزن گرفته و در حافظهٔ همین نشست خلاصه می‌شود؛ خروجی همیشه با «📚 منبع» به همان درسنامه لینک است.
                  </p>
                </div>
              )}
            </div>

            {(messages.length > 0 || busy) && (
              <div ref={logRef} role="log" aria-label={`گفت‌وگوی بخش ${info.title}`} aria-live="polite" aria-relevant="additions" className="max-h-72 overflow-y-auto space-y-3 rounded-xl border border-slate-100 dark:border-slate-700 p-2">
                {messages.map((message, index) => (
                  <div key={index} className={cn("rounded-xl px-3 py-2 text-sm leading-7 whitespace-pre-wrap break-words", message.role === "user" ? "bg-violet-50 dark:bg-violet-950/30 text-violet-900 dark:text-violet-200" : "bg-slate-50 dark:bg-slate-900/40 text-slate-700 dark:text-slate-200")}>
                    <div className="text-[10px] font-bold mb-1 opacity-60">{message.role === "user" ? "تو" : "دستیار"}</div>
                    {message.content}
                    {message.sources && message.sources.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60" aria-label="منابع کتابخانه">
                        <div className="text-[10px] font-bold text-violet-600 dark:text-violet-300 mb-1">📚 از کتابخانهٔ درسنامه‌ها (ریپوی DATA)</div>
                        <ul className="space-y-1">
                          {message.sources.map((source) => (
                            <li key={`${source.index}-${source.id}`} className="text-[11px] leading-5">
                              <span className="text-slate-400">[منبع {toFa(source.index)}]</span>{" "}
                              <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-violet-700 dark:text-violet-300 underline break-words">
                                {source.title}
                              </a>
                              {source.subject && <span className="text-slate-500 dark:text-slate-400"> — {source.subject}</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))}
                {busy && (
                  <div className="rounded-xl bg-violet-50 dark:bg-violet-950/30 px-3 py-2">
                    <p className="text-sm leading-7 whitespace-pre-wrap break-words">{pending}</p>
                    <p role="status" className="text-xs text-violet-600 dark:text-violet-300 mt-2 animate-pulse">
                      {stage === "search" ? "در کتابخانهٔ درسنامه‌ها می‌گردم…" : "دستیار در حال فکر کردن…"}
                    </p>
                  </div>
                )}
              </div>
            )}

            {error && <p role="alert" className="text-xs leading-7 rounded-xl bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-300 p-3">{error} سؤال حفظ شده؛ می‌توانی دوباره ارسال کنی.</p>}

            {libraryNote && <p role="status" className="text-[11px] leading-6 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 p-2.5">📚 {libraryNote}</p>}

            <form onSubmit={submit} className="space-y-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">سؤال یا درخواستت</span>
                <textarea
                  ref={questionRef}
                  className={cn(inputClass, "mt-1.5 min-h-24 leading-7 resize-y")}
                  aria-label="سؤال از دستیار"
                  placeholder="سؤالت را بنویس یا یکی از پیشنهادهای بالا را انتخاب کن…"
                  value={question}
                  disabled={busy}
                  maxLength={ASSISTANT_QUESTION_LIMIT}
                  onChange={(event) => setQuestion(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); }
                  }}
                />
              </label>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                <label className="flex items-start gap-2 cursor-pointer text-xs leading-6 text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={useLibrary}
                    disabled={busy}
                    onChange={(event) => { setUseLibrary(event.target.checked); setLibraryGroundingEnabled(event.target.checked); }}
                    className="mt-1.5 accent-violet-600"
                  />
                  <span>
                    📚 اول در کتابخانهٔ درسنامه‌ها بگرد
                    <span className="block text-[10px] text-slate-500">
                      از ریپوی محتوای اپ (DATA) فقط درسنامهٔ مرتبط گرفته می‌شود؛ خودِ سؤال به مخزن فرستاده نمی‌شود و چیزی از محتوا در دستگاه ذخیره نمی‌ماند.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer text-xs leading-6 text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={includeContext} disabled={busy} onChange={(event) => setIncludeContext(event.target.checked)} className="mt-1.5 accent-violet-600" />
                  <span>خلاصهٔ این بخش را هم بفرست<span className="block text-[10px] text-slate-500">{info.summaryLabel}؛ فقط همراهِ ارسال پیام.</span></span>
                </label>
                {includeContext && (
                  <details>
                    <summary className="cursor-pointer text-[11px] font-medium text-violet-600 dark:text-violet-300">پیش‌نمایش خلاصهٔ ارسالی</summary>
                    <pre aria-label="خلاصهٔ ارسالی" dir="ltr" className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-50 dark:bg-slate-900 p-2 text-[10px] leading-5 whitespace-pre-wrap break-words text-slate-600 dark:text-slate-300">{JSON.stringify(context, null, 2)}</pre>
                  </details>
                )}
                <label className="flex items-start gap-2 cursor-pointer text-xs leading-6 text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={keepChats}
                    onChange={(event) => {
                      const on = event.target.checked;
                      setKeepChats(on);
                      setChatPersistenceEnabled(on);
                      if (!on) setConversations({});
                    }}
                    className="mt-1.5 accent-violet-600"
                  />
                  <span>
                    💾 ذخیرهٔ گفت‌وگو روی همین دستگاه
                    <span className="block text-[10px] text-slate-500">
                      {keepChats
                        ? "حداکثر ۴۰ پیام در هر بخش نگه داشته می‌شود؛ در بکاپ/سینکِ ابری نمی‌رود. برای پاک‌کردن، تیک را بردار."
                        : "خاموش است: با بستنِ اپ، گفت‌وگو از بین می‌رود."}
                    </span>
                  </span>
                </label>
                <p className="text-[10px] leading-5 text-slate-500">
                  پیام و حداکثر {toFa(ASSISTANT_HISTORY_LIMIT / 2)} رفت‌وبرگشت آخرِ همین بخش به سرویس وصل‌شده می‌رود.
                  ارسال خلاصه پیش‌فرض خاموش است؛ فایل‌ها، یادداشت‌ها و اطلاعات حساب خودکار ارسال نمی‌شوند.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" disabled={busy || !question.trim()} className="bg-violet-600 hover:bg-violet-700 shadow-violet-600/20">{busy ? "در حال ارسال…" : "ارسال به دستیار"}</Button>
                {busy ? <Button variant="outline" onClick={cancel}>لغو درخواست</Button> : messages.length > 0 && <Button variant="ghost" size="sm" onClick={() => { setConversations((previous) => ({ ...previous, [section]: [] })); setError(null); clearStoredChats(); }}>پاک‌کردن گفت‌وگو</Button>}
              </div>
              <p className="text-[10px] text-slate-400">Enter برای ارسال · Shift+Enter برای خط جدید</p>
            </form>
          </>
        )}
        <p className="text-[10px] leading-6 text-slate-500">
          پاسخ مدل ممکن است اشتباه باشد؛ با منبع درسیت بررسی کن. پاسخ‌های دارای «📚 منبع» از متنِ واقعیِ کتابخانهٔ درسنامه‌های مخزنِ DATA آمده‌اند و لینکِ همان درسنامه زیرِ پاسخ است. دستیار فقط پیشنهاد می‌دهد و چیزی را در برنامه تغییر نمی‌دهد.
          گفت‌وگوها فقط تا باز بودن همین اپ در حافظه می‌مانند؛ در بکاپ یا سینک ذخیره نمی‌شوند.
        </p>
      </div>
    </Modal>
  );
}
