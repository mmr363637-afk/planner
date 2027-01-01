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

type UiMessage = AssistantMessage & { sources?: LibrarySource[] };
const EMPTY_MESSAGES: UiMessage[] = [];
const DISPLAY_HISTORY_LIMIT = 20;

export default function AiAssistantDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state } = useStore();
  const nav = useNav();
  const section = assistantSection(nav);
  const info = ASSISTANT_SECTIONS[section];
  const [connected, setConnected] = useState(aiConfigured);
  const [conversations, setConversations] = useState<Partial<Record<AssistantSection, UiMessage[]>>>(() => loadChats() as Partial<Record<AssistantSection, UiMessage[]>>);
  const [keepChats, setKeepChats] = useState(chatPersistenceEnabled);
  const [question, setQuestion] = useState("");
  const [includeContext, setIncludeContext] = useState(false);
  const [useLibrary, setUseLibrary] = useState(libraryGroundingEnabled);
  const [stage, setStage] = useState<"search" | "answer" | null>(null);
  const [libraryNote, setLibraryNote] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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
          { role: "assistant", content: text, sources: [{ index: 1, id: lesson.id, title: lesson.title, subject: subjectName, url: lessonUrl(lesson) }] },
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

  useEffect(() => { cancel(); setIncludeContext(false); setError(null); setLibraryNote(null); }, [open, section, cancel]);
  useEffect(() => { setQuestion(""); }, [section]);
  useEffect(() => {
    if (!open || !summaryOpen || manifest) return;
    let cancelled = false;
    loadLibraryManifest().then((value) => { if (!cancelled) setManifest(value.manifest); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [open, summaryOpen, manifest]);
  useEffect(() => subscribeAiConfig(() => {
    cancel(); setConnected(aiConfigured()); setConversations({}); setQuestion("");
    setError(null); setLibraryNote(null); setIncludeContext(false);
  }), [cancel]);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);
  useEffect(() => { if (open && connected && !busy) questionRef.current?.focus(); }, [open, connected, busy]);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [messages, pending, open]);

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
          setLibraryNote(grounding.note || "در کتابخانهٔ درسنامه‌ها چیزی مرتبط پیدا نشد.");
          grounding = null;
        } else setLibraryNote(null);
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
  const suggestions = (
    <div className="flex flex-wrap gap-1.5">
      {info.suggestions.map((suggestion) => (
        <button
          key={suggestion}
          type="button"
          disabled={busy}
          onClick={() => { setQuestion(suggestion); setError(null); questionRef.current?.focus(); }}
          className="rounded-full border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 px-3 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-teal-500 hover:text-teal-700 dark:hover:text-teal-300 transition-colors disabled:opacity-40"
        >
          {suggestion}
        </button>
      ))}
    </div>
  );

  return (
    <Modal
      open={open}
      title="🤖 دستیار هوشمند"
      onClose={close}
      panelClassName="sm:max-w-2xl overflow-hidden"
      bodyClassName="px-0 pb-0 overflow-hidden flex-1"
    >
      <div className="flex flex-col h-[min(76vh,660px)] min-h-[420px]">
        <div className="flex items-center justify-between gap-2 px-5 py-2.5 border-y border-slate-100 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02]">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">همراهِ بخش {info.title}</span>
          <div className="flex items-center gap-1.5">
            <span className={cn("inline-flex items-center gap-1.5 text-[10px] font-bold", connected ? "text-teal-700 dark:text-teal-300" : "text-slate-400")}>
              <span className={cn("w-1.5 h-1.5 rounded-full", connected ? "bg-teal-500" : "bg-slate-400")} />
              {connected ? "متصل" : "متصل نیست"}
            </span>
            {connected && messages.length > 0 && (
              <Button variant="ghost" size="sm" className="text-[11px] px-2 py-1" onClick={() => { setConversations((previous) => ({ ...previous, [section]: [] })); setError(null); clearStoredChats(); }}>
                پاک‌کردن گفت‌وگو
              </Button>
            )}
          </div>
        </div>

        {!connected ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
            <span className="ui-icon-tile w-12 h-12 text-2xl bg-slate-100 dark:bg-white/10">🤖</span>
            <div className="font-bold text-slate-800 dark:text-slate-100">دستیار متصل نیست</div>
            <Button onClick={() => { close(); nav.go("settings"); }}>رفتن به تنظیمات دستیار</Button>
          </div>
        ) : (
          <>
            <div ref={logRef} role="log" aria-label={`گفت‌وگوی بخش ${info.title}`} aria-live="polite" aria-relevant="additions" className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {messages.length === 0 && !busy && (
                <div className="h-full flex flex-col items-center justify-center gap-4 text-center">
                  <span className="ui-icon-tile w-11 h-11 text-xl bg-slate-100 dark:bg-white/10">✨</span>
                  <div className="font-bold text-slate-800 dark:text-slate-100">از کجا شروع کنیم؟</div>
                  <div className="max-w-md">{suggestions}</div>
                  <button
                    type="button"
                    onClick={() => { setSummaryOpen((value) => !value); setError(null); }}
                    className="text-xs font-bold text-teal-700 dark:text-teal-300 hover:underline"
                  >
                    🧾 خلاصهٔ یک درسنامهٔ مشخص
                  </button>
                </div>
              )}

              {messages.map((message, index) => (
                <div key={index} className={cn("flex", message.role === "user" ? "justify-start" : "justify-end")}>
                  <div className={cn("max-w-[92%] rounded-xl px-3.5 py-2.5 text-sm leading-7 whitespace-pre-wrap break-words", message.role === "user" ? "bg-teal-600 text-white" : "bg-slate-50 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/10 text-slate-800 dark:text-slate-100")}>
                    {message.content}
                    {message.sources && message.sources.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-slate-200 dark:border-white/10 space-y-1" aria-label="منابع کتابخانه">
                        <div className="text-[10px] font-bold text-teal-700 dark:text-teal-300">📚 از کتابخانهٔ درسنامه‌ها (ریپوی DATA)</div>
                        {message.sources.map((source) => (
                          <div key={`${source.index}-${source.id}`} className="flex items-baseline gap-1.5 text-[11px] leading-5">
                            <span className="text-slate-400 shrink-0">[{toFa(source.index)}]</span>
                            <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-teal-700 dark:text-teal-300 hover:underline break-words">
                              {source.title}
                            </a>
                            {source.subject && <span className="text-slate-400 shrink-0">— {source.subject}</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {busy && (
                <div className="flex justify-end">
                  <div className="max-w-[92%] rounded-xl bg-slate-50 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/10 px-3.5 py-2.5">
                    <p className="text-sm leading-7 whitespace-pre-wrap break-words">{pending}</p>
                    <p role="status" className="text-[11px] font-medium text-teal-700 dark:text-teal-300 mt-1.5 animate-pulse">{stage === "search" ? "در کتابخانهٔ درسنامه‌ها می‌گردم…" : "در حال پاسخ…"}</p>
                  </div>
                </div>
              )}
              {error && <p role="alert" className="text-xs leading-6 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 px-3 py-2">{error}</p>}
              {libraryNote && <p role="status" className="text-[11px] rounded-lg bg-slate-50 dark:bg-white/5 text-slate-500 px-3 py-2">📚 {libraryNote}</p>}
            </div>

            {summaryOpen && (
              <div className="px-5 py-2.5 border-t border-slate-100 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] space-y-2">
                <div className="flex items-center gap-2">
                  <input className={cn(inputClass, "text-xs py-1.5")} placeholder="🔍 نامِ درسنامه…" aria-label="نامِ درسنامه برای خلاصه" value={summaryQuery} onChange={(event) => setSummaryQuery(event.target.value)} />
                  <Button variant="ghost" size="sm" onClick={() => { setSummaryOpen(false); setSummaryQuery(""); }}>بستن</Button>
                </div>
                {summaryQuery.trim() && summaryHits.length === 0 && (
                  <p className="text-[11px] text-slate-500">{manifest ? "درسنامه‌ای پیدا نشد." : "فهرستِ کتابخانه در دسترس نیست (آفلاین؟)."}</p>
                )}
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {summaryHits.map((hit) => (
                    <button key={hit.lesson.id} type="button" disabled={summaryBusy !== null} onClick={() => void runSummary(hit.lesson)} className="rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 px-2.5 py-1 text-[11px] font-medium hover:border-teal-500 disabled:opacity-40">
                      {summaryBusy === hit.lesson.id ? "⏳…" : `📄 ${hit.lesson.title}`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={submit} className="border-t border-slate-100 dark:border-white/10 px-5 py-3 space-y-2">
              {messages.length > 0 && suggestions}
              <div className="flex items-end gap-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/[0.03] px-3 py-2 focus-within:border-teal-500">
                <textarea
                  ref={questionRef}
                  className="flex-1 bg-transparent outline-none resize-none text-sm leading-6 min-h-10 max-h-32 text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
                  aria-label="سؤال از دستیار"
                  placeholder="سؤالت را بنویس…"
                  value={question}
                  disabled={busy}
                  maxLength={ASSISTANT_QUESTION_LIMIT}
                  onChange={(event) => setQuestion(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); }
                  }}
                />
                <Button type="submit" size="sm" disabled={busy || !question.trim()}>ارسال به دستیار</Button>
                {busy && <Button variant="outline" size="sm" onClick={cancel}>لغو</Button>}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-full border border-slate-200 dark:border-white/15 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-teal-500">
                  <input type="checkbox" checked={useLibrary} disabled={busy} onChange={(event) => { setUseLibrary(event.target.checked); setLibraryGroundingEnabled(event.target.checked); }} className="accent-teal-600" />
                  📚 اول در کتابخانهٔ درسنامه‌ها بگرد
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-full border border-slate-200 dark:border-white/15 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-teal-500">
                  <input type="checkbox" checked={includeContext} disabled={busy} onChange={(event) => setIncludeContext(event.target.checked)} className="accent-teal-600" />
                  خلاصهٔ این بخش را هم بفرست
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-full border border-slate-200 dark:border-white/15 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-teal-500">
                  <input
                    type="checkbox"
                    checked={keepChats}
                    onChange={(event) => {
                      const on = event.target.checked;
                      setKeepChats(on);
                      setChatPersistenceEnabled(on);
                      if (!on) setConversations({});
                    }}
                    className="accent-teal-600"
                  />
                  💾 ذخیرهٔ گفت‌وگو روی همین دستگاه
                </label>
                <button type="button" onClick={() => { setSummaryOpen((value) => !value); setError(null); }} className="text-[11px] font-bold text-teal-700 dark:text-teal-300 px-1.5 py-1">
                  🧾 خلاصهٔ درسنامه
                </button>
                {includeContext && (
                  <details className="text-[11px]">
                    <summary className="cursor-pointer font-bold text-teal-700 dark:text-teal-300">پیش‌نمایش خلاصهٔ ارسالی</summary>
                    <pre aria-label="خلاصهٔ ارسالی" dir="ltr" className="mt-1 max-h-32 max-w-xs overflow-auto rounded-lg bg-slate-50 dark:bg-slate-900 p-2 text-[10px] whitespace-pre-wrap break-words">{JSON.stringify(context, null, 2)}</pre>
                  </details>
                )}
                <span className="text-[10px] text-slate-400 mr-auto">{toFa(ASSISTANT_HISTORY_LIMIT / 2)} پیام اخیر</span>
              </div>
            </form>
          </>
        )}
      </div>
    </Modal>
  );
}
