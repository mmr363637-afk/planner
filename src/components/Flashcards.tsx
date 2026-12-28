import SourceCitation from "./SourceCitation";
// ===== فلش‌کارت‌ها: مرور مبحث‌محور + جلسه‌ی SM-2 + پک‌های منتخب =====
import { useEffect, useMemo, useRef, useState } from "react";
import { useLookups, useStore } from "../store";
import { Button, Card, Chip, ConfirmDialog, EmptyState, Modal, PlusIcon, Segmented, Toggle, TrashIcon, inputClass } from "./ui";
import { classifyCards } from "../lib/sm2";
import { parseBulkCards, revealCloze } from "../lib/cloze";
import { formatJalaliShort, toFa, todayKey } from "../lib/jalali";
import { leafTopics } from "../lib/topics";
import { rankDecks } from "../lib/deckSearch";
import { mulberry32 } from "../lib/random";
import { curatedCardKey, curatedPacksOfTopic, curatedPacksReady, ensureCuratedPacks, getCuratedPacks, type CuratedPack } from "../lib/curatedPacks";
import CardSyncCard from "./CardSyncCard";
import { resolveTopicByName } from "../lib/cardSync";
import { lessonTitleScore } from "../lib/lessonTopic";
import FlashcardSession, { type SessionConfig } from "./FlashcardSession";
import type { SessionMode } from "../lib/cardQuiz";
import { BulkAddCuratedButton } from "./BulkAddCuratedButton";
export { BulkAddCuratedButton } from "./BulkAddCuratedButton";
import CardPackageModal from "./CardPackageModal";
import QuestionBank from "./QuestionBank";
import { useRequireLogin } from "./LoginGate";
import { useNav } from "../nav";
import ExamBank from "./ExamBank";
import SessionSetup from "./SessionSetup";
import AudioStudio from "./AudioStudio";
import SmartReviewCard from "./SmartReviewCard";
import AnnotatedText from "./AnnotatedText";
import { annotationsOf, remapAnnotationsForText } from "../lib/annotations";
import { ankiBasic, ankiCloze } from "../lib/ankiExport";
import { downloadTextFile } from "../lib/backup";
import { trackFeature } from "../lib/usage";
import type { Flashcard, Topic } from "../types";
import { cn } from "../utils/cn";

/** بر زدن قطعی بر اساس یک عدد (برای «مرور ترکیبی» هر روز متفاوت) */
export function shuffleSeededId<T extends { id: string }>(arr: T[], seed: number): T[] {
  const rnd = mulberry32(seed >>> 0);
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}



/** یک «مجموعه» (Deck) = یک مبحث؛ کارت‌های خودِ کاربر + پک(های) منتخب همان مبحث */
export interface Deck {
  /** کلید یکتا: t:<topicId> یا p:<packId> */
  key: string;
  topic?: Topic;
  /** پک‌های منتخبِ وصل به این مبحث (می‌تواند چند فصل باشد) */
  packs: CuratedPack[];
  title: string;
  subtitle?: string;
  color?: string;
  myCards: Flashcard[];
  dueCount: number;
  curatedTotal: number;
  curatedRemaining: number;
}

const deckCardKey = (packId: string, index: number) => `${packId}#${index}`;

/** ساخت مجموعه‌های مبحث‌محور از کارت‌های کاربر + پک‌های منتخب کاتالوگ */
export function buildDecks(flashcards: Flashcard[], topics: Topic[], today: string, packs: CuratedPack[] = getCuratedPacks()): Deck[] {
  const topicById = new Map(topics.map((t) => [t.id, t]));
  const byTopic = new Map<string, Flashcard[]>();
  const byPack = new Map<string, Flashcard[]>();
  for (const c of flashcards) {
    if (c.topicId && topicById.has(c.topicId)) {
      const arr = byTopic.get(c.topicId) ?? [];
      arr.push(c);
      byTopic.set(c.topicId, arr);
    } else if (c.packId) {
      // کارت منتخبی که مبحثش در فهرست کاربر نیست — با کلید پک گروه می‌شود
      const arr = byPack.get(c.packId) ?? [];
      arr.push(c);
      byPack.set(c.packId, arr);
    }
    // کارت‌های بدون مبحث فقط در «همه‌ی کارت‌ها» و مرور کلی دیده می‌شوند
  }

  const decks: Deck[] = [];

  const makeDeck = (topic: Topic | undefined, packs: CuratedPack[]): Deck => {
    const myCards = topic
      ? [...(byTopic.get(topic.id) ?? []), ...packs.flatMap((p) => byPack.get(p.id) ?? [])]
      : packs.flatMap((p) => byPack.get(p.id) ?? []);
    const dueCount = myCards.filter((c) => c.dueDate <= today).length;
    const remaining = packs.reduce(
      (sum, p) => sum + p.cards.filter((pc) => !myCards.some((c) => curatedCardKey(p.id, pc.f) === curatedCardKey(p.id, c.front))).length,
      0,
    );
    return {
      key: topic ? `t:${topic.id}` : `p:${packs[0].id}`,
      topic,
      packs,
      title: topic?.name ?? packs[0].topicName,
      subtitle: topic?.name ? undefined : packs[0].subjectName,
      myCards,
      dueCount,
      curatedTotal: packs.reduce((s, p) => s + p.cards.length, 0),
      curatedRemaining: remaining,
    };
  };

  const seenTopics = new Set<string>();

  // ۱) مباحثی که کاربر برایشان کارت دارد (یا پک منتخب دارند)
  for (const t of topics) {
    const cards = byTopic.get(t.id);
    const packs = curatedPacksOfTopic(t.sampleId);
    if ((!cards || cards.length === 0) && packs.length === 0) continue;
    seenTopics.add(t.id);
    decks.push(makeDeck(t, packs));
  }

  // ۲) کارت‌های منتخبِ بدون مبحث در فهرست کاربر (با نامِ ذخیره‌شده در پک)
  for (const pack of packs) {
    if (pack.topicSampleId && topics.some((t) => t.sampleId === pack.topicSampleId)) continue; // بالا اضافه شده
    if (packsHaveDeck(decks, pack)) continue;
    const orphan = byPack.get(pack.id);
    if (!orphan || orphan.length === 0) continue;
    decks.push(makeDeck(undefined, [pack]));
  }

  // ۳) پک‌های منتخبی که هنوز هیچ کارتی از آن‌ها اضافه نشده — بانک منتخب‌ها
  for (const pack of packs) {
    if (pack.topicSampleId && topics.some((t) => t.sampleId === pack.topicSampleId)) continue;
    if (packsHaveDeck(decks, pack)) continue;
    const topic = pack.topicSampleId ? topics.find((t) => t.sampleId === pack.topicSampleId) : undefined;
    const sameGroup = topic ? seenTopics.has(topic.id) : byPack.has(pack.id);
    if (sameGroup) continue;
    // پک‌های هم‌مبحث را یکجا بگذار تا یک ردیف بانک داشته باشند
    const siblings = pack.topicSampleId ? curatedPacksOfTopic(pack.topicSampleId) : [pack];
    if (siblings[0].id !== pack.id) continue;
    decks.push(makeDeck(topic, siblings));
  }

  return decks;
}

/** آیا پک قبلاً در یکی از مجموعه‌ها نشسته؟ */
function packsHaveDeck(decks: Deck[], pack: CuratedPack): boolean {
  return decks.some((d) => d.packs.some((p) => p.id === pack.id));
}

export default function FlashcardsView({ initialTopicId, initialMode }: { initialTopicId?: string; initialMode?: SessionMode }) {
  const { state, backfillCuratedLinks } = useStore();
  const today = todayKey();
  const [setup, setSetup] = useState<null | { deckKey?: string; deckTitle?: string; initial?: Partial<SessionConfig> }>(null);
  const startSession = (deckKey: string | undefined, deckTitle: string | undefined, config: SessionConfig) =>
    // محدودهٔ انتخاب‌شده در سرصفحهٔ جلسه هم دیده شود
    setSession({ deckKey, deckTitle: config.scopeLabel ?? deckTitle, config });
  // ورود از «مرور ← با فلش‌کارت» مثل قبل مستقیم جلسه را باز می‌کند (بدون مرحلهٔ تنظیم)
  const [session, setSession] = useState<null | { deckKey?: string; deckTitle?: string; config: SessionConfig }>(
    initialTopicId
      ? {
          deckKey: `t:${initialTopicId}`,
          deckTitle: state.topics.find((t) => t.id === initialTopicId)?.name,
          config: { mode: initialMode ?? "classic", count: 0, onlyDue: true, order: "due" },
        }
      : null,
  );
  const [tab, setTab] = useState<"decks" | "all">("decks");
  const [audioOpen, setAudioOpen] = useState(false);
  const [audioScope, setAudioScope] = useState<string | undefined>(undefined);
  const requireLogin = useRequireLogin();
  const groups = classifyCards(state.flashcards, today);
  const dueCount = groups.overdue.length + groups.due.length;
  const needsCheckCount = state.flashcards.filter((c) => c.needsCheck).length;
  const mindmapCount = state.flashcards.filter((c) => c.mindmaps?.length).length;
  // بانک منتخب‌ها حجیم است و تنبل لود می‌شود؛ تا آماده شدن، کارت‌های شخصی بی‌درنگ دیده می‌شوند
  const [curatedReady, setCuratedReady] = useState(() => curatedPacksReady());
  // اگر لود چانک بانک شکست بخورد (اینترنت ضعیف/کش قدیمی)، تا چند بار خودکار تلاش مجدد می‌کنیم؛
  // قبلاً بنر «در حال آماده‌سازی…» بی‌نهایت پالس می‌زد و بانک هرگز نمی‌آمد.
  const [bankLoadFailed, setBankLoadFailed] = useState(false);
  const [bankRetryTick, setBankRetryTick] = useState(0);
  useEffect(() => {
    if (curatedReady) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    const tryLoad = () => {
      ensureCuratedPacks()
        .then(() => {
          if (!cancelled) {
            setCuratedReady(true);
            setBankLoadFailed(false);
          }
        })
        .catch(() => {
          if (cancelled) return;
          attempt += 1;
          if (attempt >= 5) {
            setBankLoadFailed(true);
            return;
          }
          // backoff ملایم: ۱٫۵s, ۳s, ۶s, ۱۲s
          timer = setTimeout(tryLoad, 1500 * Math.pow(2, attempt - 1));
        });
    };
    tryLoad();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [curatedReady, bankRetryTick]);
  // 🗺 تکمیل خودکار لینک‌های کارت‌های منتخبِ قبلاً واردشده (مایندمپ/قالب/سؤال آماده): کارتِ واردشده
  // قبل از ۱.۲۸ این فیلدها را ندارد و در مودالِ ایمپورت هم «اضافه‌شده» و غیرقابل انتخاب است؛ با لودشدن
  // پک‌ها یک‌بار روی همان کارت‌ها patch می‌زنیم (idempotent، فقط این بار در هر ورودی به صفحه).
  const backfilledRef = useRef(false);
  useEffect(() => {
    if (!curatedReady || backfilledRef.current) return;
    backfilledRef.current = true;
    backfillCuratedLinks();
  }, [curatedReady, backfillCuratedLinks]);
  const decks = useMemo(
    () => buildDecks(state.flashcards, state.topics, today),
    [state.flashcards, state.topics, today, curatedReady],
  );

  if (audioOpen) {
    return (
      <>
        <AudioStudio open onClose={() => setAudioOpen(false)} initialScopeKey={audioScope} />
      </>
    );
  }

  if (session) {
    return (
      <FlashcardSession
        onExit={() => setSession(null)}
        deckKey={session.deckKey}
        deckTitle={session.deckTitle}
        config={session.config}
      />
    );
  }

  if (setup) {
    return (
      <SessionSetup
        deckKey={setup.deckKey}
        deckTitle={setup.deckTitle}
        initial={setup.initial}
        onCancel={() => setSetup(null)}
        onStart={(config) => {
          setSetup(null);
          setSession({ deckKey: setup.deckKey, deckTitle: setup.deckTitle, config });
        }}
      />
    );
  }

  return (
    <div>
      {/* خلاصه */}
      <div className="grid grid-cols-3 gap-2 mb-4">
        <Card className="text-center py-3">
          <div className="text-lg font-extrabold text-rose-500">{toFa(dueCount)}</div>
          <div className="text-[10px] text-slate-400">آماده‌ی مرور</div>
        </Card>
        <Card className="text-center py-3">
          <div className="text-lg font-extrabold text-slate-800 dark:text-slate-100">{toFa(state.flashcards.length)}</div>
          <div className="text-[10px] text-slate-400">کارت‌های من</div>
        </Card>
        <Card className="text-center py-3">
          <div className={cn("text-lg font-extrabold", needsCheckCount > 0 ? "text-amber-500" : "text-emerald-500")}>{toFa(needsCheckCount)}</div>
          <div className="text-[10px] text-slate-400">نیاز به بررسی</div>
        </Card>
      </div>

      {/* 🔄 همگام‌سازی با مباحثِ اپ — برای «بعداً کارت اضافه کردم» */}
      <CardSyncCard />

      {state.flashcards.length > 0 && (
        <SmartReviewCard
          onStartSmart={(cardIds) => setSession({ config: { mode: "classic", count: 0, onlyDue: false, order: "weak", cardIds, scopeLabel: "مرور هوشمند" } })}
          onStartTopic={(scopeKey) => setSetup({ initial: { mode: "mcq", onlyDue: false, scopeKey } })}
        />
      )}

      {state.flashcards.length > 0 && (
        <div className="grid grid-cols-3 gap-2 mb-4">
          <Button
            size="lg"
            className="col-span-1"
            onClick={() => startSession(undefined, undefined, { mode: "classic", count: 0, onlyDue: dueCount > 0, order: "due" })}
          >
            {dueCount > 0 ? `شروع ${toFa(dueCount)} کارت` : "شروع مرور"}
          </Button>
          <Button
            size="lg"
            variant="secondary"
            onClick={() => setSetup({ initial: { mode: "mcq", onlyDue: false } })}
            title="اول مبحث را انتخاب کن، بعد آزمون چهارگزینه‌ای همان مبحث (آفلاین یا با AI)"
          >
            🎯 آزمون
          </Button>
          <Button
            size="lg"
            variant="secondary"
            onClick={() => setSetup({ initial: { mode: "mixed", order: "random", onlyDue: dueCount > 0 } })}
            title="کارت‌ها از همه‌ی درس‌ها به‌هم‌ریخته — تکنیک Interleaving برای تثبیت بهتر"
          >
            🎲 ترکیبی
          </Button>
        </div>
      )}

      <Button
        size="lg"
        variant="secondary"
        className="w-full mb-4"
        onClick={() => {
          setAudioScope(undefined);
          if (requireLogin("استودیوی صوتی")) setAudioOpen(true);
        }}
        title="مرور صوتی کارت‌ها با موتور گفتار گوشی یا موتور آفلاین دلخواه"
      >
        🎧 مرور صوتی — پادکست، پرسش‌وپاسخ و پخش سریع
      </Button>

      <Segmented
        className="mb-4"
        value={tab}
        onChange={setTab}
        options={[
          { value: "decks", label: "📚 مبحث‌محور" },
          { value: "all", label: "🗂 همه‌ی کارت‌ها" },
        ]}
      />

      {!curatedReady && tab === "decks" && !bankLoadFailed && (
        <div className="mb-3 text-[11px] text-violet-600 dark:text-violet-300 bg-violet-50 dark:bg-violet-900/20 rounded-xl px-3 py-2 animate-pulse">
          ⭐ در حال آماده‌سازی بانک منتخب‌ها…
        </div>
      )}
      {!curatedReady && tab === "decks" && bankLoadFailed && (
        <div className="mb-3 text-[11px] text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-900/20 rounded-xl px-3 py-2 flex items-center gap-2">
          <span className="flex-1">⭐ بانک منتخب‌ها دانلود نشد (کارت‌های شخصی‌ات سالم است و همین‌پایین هست). اینترنتت را چک کن یا:</span>
          <button
            type="button"
            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-violet-600 text-white font-bold"
            onClick={() => {
              setBankLoadFailed(false);
              setBankRetryTick((t) => t + 1);
            }}
          >
            تلاش دوباره
          </button>
        </div>
      )}
      {curatedReady && state.flashcards.length > 0 && (
        <div className="mb-3 rounded-xl border border-teal-200 bg-teal-50 dark:bg-teal-900/20 dark:border-teal-800 px-3 py-2 text-[11px] leading-relaxed text-teal-800 dark:text-teal-200">
          {mindmapCount > 0 ? (
            <>🗺 <b>{toFa(mindmapCount)} کارت</b> از کارت‌های تو مایندمپِ مرتبط دارد؛ در جلسهٔ فلش‌کارت، بعد از نمایش پاسخِ هر کارت، دکمهٔ «مشاهدهٔ مایندمپ مرتبط» زیر پاسخ می‌آید.</>
          ) : (
            <>🗺 مایندمپ‌ها داخل <b>جلسهٔ فلش‌کارت</b> دیده می‌شوند: بعد از نمایش پاسخِ کارت، دکمهٔ «مشاهدهٔ مایندمپ مرتبط» زیر پاسخ ظاهر می‌شود. فعلاً هیچ‌کدام از کارت‌های تو لینک مایندمپ ندارند — از «بانک فلش‌کارت‌های منتخب» یک پکِ گوش‌وحلق‌وبینی، عفونی یا ارتوپدی اضافه کن (کنار کارت‌های پک که تصویر مرتبط دارند، نشان 🗺 می‌بینی).</>
          )}
        </div>
      )}
      {tab === "decks" ? (
        <DeckList
          decks={decks}
          onStartDeck={(deck, all) =>
            startSession(deck.key, deck.title, { mode: "classic", count: 0, onlyDue: !all, order: "due" })
          }
          onAudioDeck={(deck) => {
            // مبحثِ همان مجموعه در استودیوی صوتی انتخاب می‌شود
            setAudioScope(deck.key);
            if (requireLogin("استودیوی صوتی")) setAudioOpen(true);
          }}
        />
      ) : (
        <ManageCards />
      )}
    </div>
  );
}

// ================= فهرست مبحث‌محور =================

function DeckList({
  decks,
  onStartDeck,
  onAudioDeck,
}: {
  decks: Deck[];
  onStartDeck: (deck: Deck, all: boolean) => void;
  onAudioDeck?: (deck: Deck) => void;
}) {
  const { state } = useStore();
  const { subjectOfTopic } = useLookups();
  const [detail, setDetail] = useState<Deck | null>(null);
  const [onlyCheckable, setOnlyCheckable] = useState(false);
  const [openSubjects, setOpenSubjects] = useState<Set<string>>(new Set());
  /** 🔎 جست‌وجوی مبحث — دقیقاً همان کاری که «پیدا کردنِ مبحث برای کارتِ تازه» را ساده می‌کند */
  const [query, setQuery] = useState("");
  /** ساختِ کارتِ تازه از دلِ همان جست‌وجو (وقتی مبحث پیدا نشد) */
  const [creatingQuick, setCreatingQuick] = useState(false);
  const { addFlashcard, toast } = useStore();
  const checkCount = state.flashcards.filter((c) => c.needsCheck).length;

  const filterActive = onlyCheckable && checkCount > 0;
  const relevant = filterActive ? decks.filter((d) => d.myCards.some((c) => c.needsCheck)) : decks;
  // مرتب‌سازی: سررسیددارها اول، بعد مجموعه‌های دارای کارت
  const sorted = [...relevant].sort(
    (a, b) => b.dueCount - a.dueCount || (b.myCards.length > 0 ? 1 : 0) - (a.myCards.length > 0 ? 1 : 0) || a.title.localeCompare(b.title, "fa"),
  );
  /**
   * جست‌وجوی مبحث: نامِ مبحث، نامِ درس، زیرنویس و فصلِ پکِ منتخب همه جست‌وجو می‌شوند.
   * قبلاً هیچ راهی برای رسیدن به یک مبحث در فهرستِ بلند نبود؛ تنها ترتیب «سررسید»
   * بود و کاربر مجبور می‌شد همه را اسکرول کند.
   */
  const searching = query.trim().length > 0;
  const describeDeck = (d: Deck) => ({
    title: d.title,
    subtitle: d.subtitle,
    subjectName: d.topic ? subjectOfTopic(d.topic.id)?.name : d.packs[0]?.subjectName,
    packs: d.packs,
    myCount: d.myCards.length,
    dueCount: d.dueCount,
  });
  const ranked = rankDecks(sorted, query, describeDeck);
  const active = ranked.filter((d) => d.myCards.length > 0);

  // بانک منتخب‌ها: پک‌هایی که هنوز هیچ کارتی از آن‌ها اضافه نشده — گروه‌بندی بر اساس درس
  const bank = ranked.filter((d) => d.myCards.length === 0 && d.packs.length > 0);
  const bankGroups = useMemo(() => {
    const map = new Map<string, { name: string; decks: Deck[] }>();
    for (const d of bank) {
      const key = d.packs[0].subjectKey;
      if (!map.has(key)) map.set(key, { name: d.packs[0].subjectName, decks: [] });
      map.get(key)!.decks.push(d);
    }
    return [...map.values()];
  }, [bank]);
  const showLibrary = !filterActive;
  const toggleSubject = (key: string) =>
    setOpenSubjects((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div>
      {checkCount > 0 && (
        <Card className="mb-3 p-3 !bg-amber-50/70 dark:!bg-amber-900/20 !border-amber-200/70 dark:!border-amber-800/50">
          <div className="flex items-center gap-3">
            <span className="text-xl">🚩</span>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold text-amber-700 dark:text-amber-300">{toFa(checkCount)} کارت علامت «بررسی سوال» دارد</div>
              <div className="text-[11px] text-amber-600/80 dark:text-amber-400/80">جوابِ این کارت‌ها ممکن است اشتباه باشد؛ از «همه‌ی کارت‌ها» ویرایششان کن</div>
            </div>
            <button type="button" onClick={() => setOnlyCheckable((v) => !v)} className={cn("text-xs px-2.5 py-1.5 rounded-lg shrink-0 font-medium transition-colors", filterActive ? "bg-amber-500 text-white" : "bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700")}>
              {filterActive ? "نمایش همه" : "فقط این‌ها"}
            </button>
          </div>
        </Card>
      )}

      {/*
        🔎 جست‌وجوی مبحث — قلبِ «می‌خواهم به همین مبحث کارتِ تازه اضافه کنم».
        دنبالِ نامِ مبحث، نامِ درس یا فصلِ پک می‌گردد؛ نتیجه از بهترین تطبیق
        مرتب می‌شود و با یک تپ، همان مجموعه باز می‌شود (نه اسکرولِ بی‌پایان).
      */}
      {(decks.length > 0 || searching) && (
        <div className="sticky top-0 z-10 -mx-1 px-1 py-2 mb-2 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur rounded-xl">
          <div className="relative">
            <input
              className={cn(inputClass, "!pl-9 text-sm")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="🔍 کدام مبحث؟ نامِ مبحث یا درس را بنویس…"
              aria-label="جست‌وجوی مبحث در مجموعه‌ها"
              type="search"
              enterKeyHint="search"
            />
            {searching && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="پاک‌کردنِ جست‌وجوی مبحث"
                className="absolute left-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-200/80 dark:bg-slate-700 text-[11px] text-slate-500 dark:text-slate-300"
              >
                ✕
              </button>
            )}
          </div>
          {searching && (
            <div className="flex items-center justify-between gap-2 mt-1 px-0.5" aria-live="polite">
              <span className="text-[10.5px] text-slate-400">
                {toFa(active.length + bank.length)} مجموعه پیدا شد
              </span>
              {/* میان‌بُر: اگر مبحث پیدا نشد، همین‌جا کارتِ تازه بساز */}
              <button
                type="button"
                onClick={() => setCreatingQuick(true)}
                className="text-[10.5px] font-bold text-teal-600 dark:text-teal-300"
              >
                ➕ مبحث نبود؟ کارتِ تازه با همین نام بساز
              </button>
            </div>
          )}
        </div>
      )}

      {active.length === 0 ? (
        <EmptyState
          icon="📚"
          title={
            searching
              ? "مبحثی با این نام پیدا نشد"
              : filterActive
                ? "کارت علامت‌خورده‌ای در این مباحث نیست"
                : "هنوز کارتی در مجموعه‌هات نداری"
          }
          description={
            searching
              ? "املای نام را ساده‌تر کن (نیم‌فاصله و اعراب مهم نیست) یا با یک تپ، برای همین نام کارتِ تازه بساز."
              : filterActive
                ? "علامت «بررسی سوال» را از روی کارت‌ها بردار یا همه‌ی مجموعه‌ها را نشان بده."
                : "از «بانک منتخب‌ها» کارت‌های هر مبحث را انتخاب و اضافه کن، یا برای مبحث موردعلاقه‌ات کارت بساز."
          }
          action={
            searching ? (
              <Button size="sm" onClick={() => setCreatingQuick(true)}>
                <PlusIcon /> کارتِ تازه برای «{query.trim()}»
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-2">
          {active.map((deck) => (
            <DeckCard key={deck.key} deck={deck} onStart={(all) => onStartDeck(deck, all)} onOpen={() => setDetail(deck)} onAudio={onAudioDeck ? () => onAudioDeck(deck) : undefined} />
          ))}
        </div>
      )}

      {showLibrary && bankGroups.length > 0 && (
        <div className="mt-6">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200">⭐ بانک فلش‌کارت‌های منتخب</h2>
            <span className="text-[11px] text-slate-400">{toFa(bank.length)} مبحث</span>
          </div>
          <p className="text-[11px] text-slate-400 mb-3">درس را باز کن، مبحث را انتخاب کن و از فهرست، هر کارتی را خواستی تیک بزن و اضافه کن — لازم نیست همه را برداری.</p>
          <div className="flex flex-col gap-2">
            {bankGroups.map((g) => {
              const open = openSubjects.has(g.name);
              return (
                <div key={g.name} className="rounded-2xl border border-slate-200/70 dark:border-slate-700/60 overflow-hidden">
                  <button type="button" onClick={() => toggleSubject(g.name)} className="w-full flex items-center gap-2 px-4 py-3 bg-white dark:bg-slate-800/80 text-right">
                    <span className={cn("text-slate-400 text-xs transition-transform", open && "rotate-90")}>◀</span>
                    <span className="flex-1 text-sm font-bold text-slate-800 dark:text-slate-100">⭐ {g.name}</span>
                    <span className="text-[11px] text-slate-400">{toFa(g.decks.length)} مبحث</span>
                  </button>
                  {open && (
                    <div className="p-2 pt-0 flex flex-col gap-2 bg-slate-50/60 dark:bg-slate-900/30">
                      {g.decks.map((deck) => (
                        <DeckCard key={deck.key} deck={deck} onStart={(all) => onStartDeck(deck, all)} onOpen={() => setDetail(deck)} onAudio={onAudioDeck ? () => onAudioDeck(deck) : undefined} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {detail && <DeckDetail key={detail.key} deck={detail} onClose={() => setDetail(null)} />}

      {/*
        میان‌بُرِ «مبحث پیدا نشد»: کارت را همان‌جا با نامِ جست‌وجوشده می‌سازیم؛
        کارت بدونِ مبحث ساخته می‌شود تا کاربر مجبور نباشد اول مبحث بسازد.
      */}
      {creatingQuick && (
        <CardEditor
          key="quick-new"
          onClose={() => setCreatingQuick(false)}
          onSave={(front, back, topicId) => {
            addFlashcard({ front, back, topicId: topicId || undefined });
            setCreatingQuick(false);
            toast("کارت ساخته شد (+ مرور از امروز)", "🃏");
          }}
        />
      )}
    </div>
  );
}

function DeckCard({
  deck,
  onStart,
  onOpen,
  onAudio,
}: {
  deck: Deck;
  onStart: (all: boolean) => void;
  onOpen: () => void;
  onAudio?: () => void;
}) {
  const { subjectOfTopic } = useLookups();
  const subject = deck.topic ? subjectOfTopic(deck.topic.id) : undefined;
  const color = subject?.color ?? (deck.packs.length > 0 ? "#64748b" : undefined);
  const mineCount = deck.myCards.length;

  return (
    <div data-deck={deck.key}>
      <Card className="p-3.5">
      <div className="flex items-start gap-2.5">
        <div className="w-1 self-stretch rounded-full shrink-0" style={{ backgroundColor: color }} />
        <div className="flex-1 min-w-0" onClick={onOpen} role="button">
          {deck.subtitle && <div className="text-[11px] text-slate-400">{deck.subtitle}</div>}
          <div className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">{deck.title}</div>
          <div className="flex flex-wrap gap-1 mt-1.5">
            <Chip>🃏 کارت‌های من: {toFa(mineCount)}</Chip>
            {deck.curatedTotal > 0 && <Chip className="!bg-violet-100 !text-violet-700 dark:!bg-violet-900/40 dark:!text-violet-300">⭐ منتخب: {toFa(deck.curatedRemaining)} باقی‌مانده</Chip>}
            {deck.dueCount > 0 && <Chip className="!bg-rose-100 !text-rose-700 dark:!bg-rose-900/40 dark:!text-rose-300">🔴 {toFa(deck.dueCount)} سررسید</Chip>}
          </div>
        </div>
      </div>
      <div className="flex gap-2 mt-3">
        {deck.dueCount > 0 ? (
          <Button size="sm" className="flex-1" onClick={() => onStart(false)}>
            مرور این مبحث ({toFa(deck.dueCount)})
          </Button>
        ) : mineCount > 0 ? (
          <Button size="sm" variant="secondary" className="flex-1" onClick={() => onStart(true)} title="مرور همه‌ی کارت‌های این مبحث، حتی غیر سررسید">
            مرور همه‌ی {toFa(mineCount)} کارت
          </Button>
        ) : (
          // مجموعه‌ی بانک: یک تپ همه‌ی منتخب‌های این مبحث را اضافه می‌کند؛ انتخاب دستی هم سر جایش است
          <>
            <BulkAddCuratedButton
              packs={deck.packs}
              variant="primary"
              size="sm"
              className="flex-1"
              label={(n) => `➕ افزودن همه (${toFa(n)})`}
            />
            <Button size="sm" variant="outline" onClick={onOpen}>
              افزودن از منتخب‌ها
            </Button>
          </>
        )}
        {onAudio && mineCount > 0 && (
          <Button size="sm" variant="outline" onClick={onAudio} title="مرور صوتی کارت‌های همین مبحث">
            🎧
          </Button>
        )}
        {mineCount > 0 && (
          <Button size="sm" variant="outline" onClick={onOpen}>
            مدیریت
          </Button>
        )}
      </div>
      </Card>
    </div>
  );
}

// ================= جزئیات مجموعه (مبحث) =================

function DeckDetail({ deck, onClose }: { deck: Deck; onClose: () => void }) {
  const { state, addFlashcard, importCuratedCards, updateFlashcard, deleteFlashcard, toggleCardNeedsCheck, toast, importedCuratedKeys, existingCardFronts } = useStore();
  const requireLogin = useRequireLogin();
  const { subjectOfTopic } = useLookups();
  /** تیک‌های بانک: کلید «packId#index» */
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Flashcard | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Flashcard | null>(null);
  const subject = deck.topic ? subjectOfTopic(deck.topic.id) : undefined;
  const packs = deck.packs;

  // همیشه از state زنده بخوان تا ساخت/حذف/import در همان لحظه دیده شود
  const today = todayKey();
  const myCards = useMemo(() => {
    if (deck.topic) return state.flashcards.filter((c) => c.topicId === deck.topic!.id || packs.some((p) => c.packId === p.id));
    return packs.length ? state.flashcards.filter((c) => packs.some((p) => c.packId === p.id)) : [];
  }, [state.flashcards, deck.topic, packs]);

  /** ایندکس‌های اضافه‌شده‌ی هر پک */
  const addedInPacks = useMemo(() => {
    const map = new Map<string, Set<number>>();
    for (const p of packs) {
      const st = new Set<number>();
      p.cards.forEach((pc, i) => {
        if (importedCuratedKeys.has(curatedCardKey(p.id, pc.f)) || existingCardFronts.has(pc.f.trim().toLowerCase())) st.add(i);
      });
      map.set(p.id, st);
    }
    return map;
  }, [packs, importedCuratedKeys, existingCardFronts]);
  const remaining = packs.reduce((sum, p) => sum + (p.cards.length - (addedInPacks.get(p.id)?.size ?? 0)), 0);

  const toggleCheck = (key: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const doImport = () => {
    if (!requireLogin("کارت‌های منتخب اپ")) return;
    const byPack = new Map<string, number[]>();
    for (const key of checked) {
      const [packId, idx] = [key.slice(0, key.lastIndexOf("#")), Number(key.slice(key.lastIndexOf("#") + 1))];
      const arr = byPack.get(packId) ?? [];
      arr.push(idx);
      byPack.set(packId, arr);
    }
    let n = 0;
    for (const [packId, indices] of byPack) n += importCuratedCards(packId, indices);
    if (n > 0) toast(`${toFa(n)} کارت منتخب اضافه/تکمیل شد`, "⭐");
    else toast("کارت جدیدی اضافه نشد (تکراری)", "🃏");
    setChecked(new Set());
  };

  const checkedCount = checked.size;

  return (
    <Modal open onClose={onClose} title={`🃏 ${deck.title}`} footer={<Button variant="ghost" onClick={onClose}>بستن</Button>}>
      {subject && (
        <div className="flex items-center gap-2 mb-3">
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: subject.color }} />
          <span className="text-xs text-slate-400">{subject.name}</span>
        </div>
      )}

      {/* کارت‌های خودِ کاربر (ساخته یا واردشده از پک) */}
      <div className="flex items-center justify-between mb-2">
        <h4 className="text-xs font-bold text-slate-600 dark:text-slate-300">کارت‌های من ({toFa(myCards.length)})</h4>
        <Button size="sm" variant="secondary" onClick={() => setCreating(true)}>
          <PlusIcon /> کارت جدید برای این مبحث
        </Button>
      </div>
      {myCards.length === 0 ? (
        <div className="text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/50 rounded-xl px-3 py-3 mb-4">
          هنوز کارتی برای این مبحث نداری{packs.length > 0 ? " — از فهرست منتخب‌های پایین انتخاب کن یا خودت بساز" : ""}
        </div>
      ) : (
        <div className="flex flex-col gap-2 mb-4">
          {myCards.map((c) => {
            const due = c.dueDate <= today;
            return (
              <Card key={c.id} className="p-3" onClick={() => setEditing(c)}>
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{revealCloze(c.front)}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{revealCloze(c.back)}</div>
                  <SourceCitation evidence={c.evidence} />
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {c.origin === "curated" && <Chip className="!bg-violet-100 !text-violet-700 dark:!bg-violet-900/40 dark:!text-violet-300">⭐ منتخب</Chip>}
                      {c.needsCheck && <Chip className="!bg-amber-100 !text-amber-700 dark:!bg-amber-900/40 dark:!text-amber-300">🚩 بررسی سوال</Chip>}
                      <Chip className={cn(due && "!bg-rose-100 !text-rose-700 dark:!bg-rose-900/40 dark:!text-rose-300")}>{due ? "سررسید" : formatJalaliShort(c.dueDate)}</Chip>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCardNeedsCheck(c.id);
                    }}
                    title="جواب ممکن است اشتباه باشد — علامت بزن تا بعداً ویرایش کنی"
                    className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors", c.needsCheck ? "bg-amber-100 dark:bg-amber-900/40" : "text-slate-300 hover:text-amber-500")}
                  >
                    🚩
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleting(c);
                    }}
                    className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-500 flex items-center justify-center shrink-0"
                    title="حذف کارت"
                  >
                    <TrashIcon />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* پک(های) منتخب این مبحث — افزودنِ انتخابی */}
      {packs.length > 0 && (
        <>
          <div className="flex items-center justify-between mb-1 mt-2">
            <h4 className="text-xs font-bold text-violet-700 dark:text-violet-300">⭐ فلش‌کارت‌های منتخب سازنده ({toFa(remaining)} باقی‌مانده از {toFa(deck.curatedTotal)})</h4>
            {remaining > 0 && (
              <div className="flex gap-1">
                <button
                  type="button"
                  className="text-[11px] text-teal-600 dark:text-teal-400 px-1.5 py-1"
                  onClick={() => {
                    const all = new Set<string>();
                    for (const p of packs) p.cards.forEach((_, i) => { if (!(addedInPacks.get(p.id)?.has(i) ?? false)) all.add(deckCardKey(p.id, i)); });
                    setChecked(all);
                  }}
                >
                  انتخاب همه
                </button>
                <button type="button" className="text-[11px] text-slate-400 px-1.5 py-1" onClick={() => setChecked(new Set())}>
                  پاک‌کردن
                </button>
              </div>
            )}
          </div>
          <p className="text-[11px] text-slate-400 mb-2">فقط هر کارتی را که می‌خواهی تیک بزن و اضافه کن؛ لازم نیست همه را برداری.</p>
          <BulkAddCuratedButton
            packs={packs}
            variant="primary"
            className="w-full mb-3"
            label={(n) => `➕ افزودن همه‌ی ${toFa(n)} کارت باقی‌مانده (یک‌جا)`}
          />
          {packs.map((pack, pi) => {
            const added = addedInPacks.get(pack.id) ?? new Set<number>();
            return (
              <div key={pack.id} className={cn(pi > 0 && "mt-3")}>
                {packs.length > 1 && (
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1.5">{added.size === pack.cards.length ? "✅" : "📌"} {pack.topicName}</div>
                )}
                <div className="flex flex-col gap-1.5">
                  {pack.cards.map((pc, i) => {
                    const isAdded = added.has(i);
                    const key = deckCardKey(pack.id, i);
                    const isChecked = checked.has(key);
                    return (
                      <button
                        key={i}
                        type="button"
                        disabled={isAdded}
                        onClick={() => toggleCheck(key)}
                        className={cn(
                          "text-right rounded-xl border p-2.5 transition-colors flex items-start gap-2.5",
                          isAdded
                            ? "border-emerald-200/70 dark:border-emerald-800/50 bg-emerald-50/60 dark:bg-emerald-900/15 opacity-80"
                            : isChecked
                              ? "border-teal-400 dark:border-teal-600 bg-teal-50/60 dark:bg-teal-900/20"
                              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-teal-300",
                        )}
                      >
                        <span
                          className={cn(
                            "w-5 h-5 rounded-md border-2 shrink-0 mt-0.5 flex items-center justify-center text-[11px] font-bold",
                            isAdded ? "border-emerald-500 bg-emerald-500 text-white" : isChecked ? "border-teal-500 bg-teal-500 text-white" : "border-slate-300 dark:border-slate-600",
                          )}
                        >
                          {isAdded || isChecked ? "✓" : ""}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm text-slate-800 dark:text-slate-100">{revealCloze(pc.f)}</span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">{revealCloze(pc.b)}</span>
                          {isAdded && <span className="block text-[10px] text-emerald-600 dark:text-emerald-400 mt-1">به کارت‌های تو اضافه شده</span>}
                          {pc.m?.length ? <span className="block text-[10px] font-bold text-teal-600 dark:text-teal-400 mt-1">🗺 مایندمپ مرتبط دارد</span> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {remaining > 0 && (
            <Button className="w-full mt-3" disabled={checkedCount === 0} onClick={doImport}>
              افزودن {checkedCount > 0 ? toFa(checkedCount) : ""} کارت انتخابی به کارت‌های من
            </Button>
          )}
        </>
      )}

      {(creating || editing) && (
        <CardEditor
          key={editing?.id ?? "new"}
          card={editing ?? undefined}
          lockedTopicId={deck.topic?.id}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={(front, back, topicId) => {
            if (editing) {
              updateFlashcard(editing.id, { front, back, topicId: topicId || undefined });
              toast("کارت به‌روز شد", "🃏");
            } else {
              addFlashcard({ front, back, topicId: topicId || deck.topic?.id });
              toast("کارت ساخته شد (+ مرور از امروز)", "🃏");
            }
            setCreating(false);
            setEditing(null);
          }}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="حذف کارت"
        message={`کارت «${deleting?.front ?? ""}» حذف می‌شود.`}
        confirmLabel="حذف"
        danger
        onConfirm={() => {
          if (deleting) deleteFlashcard(deleting.id);
          setDeleting(null);
          toast("کارت حذف شد", "🗑");
        }}
      />
    </Modal>
  );
}

// ================= مدیریت کارت‌ها =================

function ManageCards() {
  const { state, addFlashcard, updateFlashcard, deleteFlashcard, toggleCardNeedsCheck, toast } = useStore();
  const { topicById, subjectOfTopic } = useLookups();
  const [query, setQuery] = useState("");
  const [onlyNeedsCheck, setOnlyNeedsCheck] = useState(false);
  const [noteFilter, setNoteFilter] = useState<"all" | "note" | "bookmark" | "highlight" | "orphan">("all");
  const [packageOpen, setPackageOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const requireLogin = useRequireLogin();
  // میان‌بُرهای منوی ☰: «سؤال‌های فلش‌کارت» و «بانکِ سؤال» مستقیم باز شوند
  const nav = useNav();
  useEffect(() => {
    if (!nav.open) return;
    if (nav.open === "qbank") { if (requireLogin("بانک سؤال")) setBankOpen(true); }
    else if (nav.open === "exambank") { if (requireLogin("بانک آزمون")) setExamBankOpen(true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav.open]);
  const [examBankOpen, setExamBankOpen] = useState(false);
  const [editing, setEditing] = useState<Flashcard | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Flashcard | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  /** ردیفِ بلندِ گزینه‌ها پشتِ دکمهٔ ☰ — پیش‌فرض بسته تا صفحه روی گوشی باریک بماند */
  const [optionsOpen, setOptionsOpen] = useState(false);
  const today = todayKey();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = [...state.flashcards].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    if (onlyNeedsCheck) list = list.filter((c) => c.needsCheck);
    if (noteFilter === "note") list = list.filter((c) => !!c.note?.trim());
    if (noteFilter === "bookmark") list = list.filter((c) => c.bookmark);
    if (noteFilter === "highlight") list = list.filter((c) => (c.highlights?.length ?? 0) > 0);
    // «بدونِ مبحث» یعنی مبحث ندارد یا مبحثش حذف شده — همین‌ها از آمار/مرورِ مبحث جا می‌مانند
    if (noteFilter === "orphan") list = list.filter((c) => c.topicId == null || !topicById.has(c.topicId));
    if (!q) return list;
    return list.filter(
      (c) =>
        c.front.toLowerCase().includes(q) ||
        c.back.toLowerCase().includes(q) ||
        c.note?.toLowerCase().includes(q) ||
        (c.topicId != null && topicById.get(c.topicId)?.name.includes(query)),
    );
  }, [state.flashcards, query, onlyNeedsCheck, noteFilter, topicById]);

  const checkCount = state.flashcards.filter((c) => c.needsCheck).length;
  const noteCount = state.flashcards.filter((c) => !!c.note?.trim()).length;
  const bookmarkCount = state.flashcards.filter((c) => c.bookmark).length;
  const orphanCount = state.flashcards.filter((c) => c.topicId == null || !topicById.has(c.topicId)).length;

  return (
    <div>
      {/*
       * 📱 ردیفِ گزینه‌ها قبلاً روی گوشی از عرضِ صفحه بیرون می‌زد (شش دکمه + عنوان +
       * «کارت جدید»): پاراگراف‌ها شکسته می‌شدند و لمسِ درست سخت بود. حالا فقط دو
       * دکمهٔ اصلی می‌مانند («کارت جدید» + ☰ گزینه‌ها) و بقیه پشتِ همان ☰ می‌روند —
       * همان الگویی که کاربر خواسته و در بقیهٔ اپ هم استفاده شده.
       */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200 min-w-0 truncate">
          همه‌ی کارت‌ها
          <span className="font-normal text-[11px] text-slate-400 mr-1">({toFa(state.flashcards.length)})</span>
        </h2>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button size="sm" variant="secondary" onClick={() => setCreating(true)}>
            <PlusIcon /> کارت جدید
          </Button>
          <button
            type="button"
            onClick={() => setOptionsOpen((v) => !v)}
            aria-expanded={optionsOpen}
            aria-controls="manage-cards-options"
            aria-label={optionsOpen ? "بستنِ گزینه‌های کارت‌ها" : "گزینه‌های کارت‌ها"}
            title="گزینه‌های بیشتر"
            className={cn(
              "w-9 h-9 shrink-0 rounded-xl border flex items-center justify-center transition-colors",
              optionsOpen
                ? "border-teal-400 bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300"
                : "border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-300",
            )}
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        </div>
      </div>

      {/* لیستِ گزینه‌ها — فقط با تپِ ☰ باز می‌شود و روی گوشی دو ستونی می‌نشیند */}
      {optionsOpen && (
        <div id="manage-cards-options" className="grid grid-cols-2 gap-1.5 mb-2 animate-slide-up">
          {state.flashcards.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              title="خروجی سازگار با Anki (فایل متنی — در Anki با File→Import باز می‌شود)"
              onClick={() => {
                const date = todayKey();
                const basic = ankiBasic(state.flashcards, state.topics, state.subjects);
                const cloze = ankiCloze(state.flashcards, state.topics, state.subjects);
                let n = 0;
                if (basic.count > 0 && downloadTextFile(`anki-basic-${date}.txt`, basic.text, "text/plain")) n += basic.count;
                if (cloze.count > 0 && downloadTextFile(`anki-cloze-${date}.txt`, cloze.text, "text/plain")) n += cloze.count;
                if (n > 0) {
                  trackFeature("anki_export");
                  toast(`${toFa(n)} کارت برای Anki دانلود شد — در Anki: File ← Import`, "📤");
                } else {
                  toast("کارتی برای خروجی گرفتن پیدا نشد", "⚠️");
                }
              }}
            >
              📤 Anki
            </Button>
          )}
          <Button size="sm" variant="outline" title="ورود/خروجی مبحث‌محور با حفظ ساختار برای اشتراک‌گذاری" onClick={() => setPackageOpen(true)}>
            📦 بسته
          </Button>
          <Button size="sm" variant="outline" title="سؤال‌های چهارگزینه‌ای/جاخالیِ ساخته‌شده از کارت‌ها" onClick={() => { if (requireLogin("بانک سؤال")) setBankOpen(true); }}>
            🧠 سؤال‌ها
          </Button>
          <Button size="sm" variant="outline" title="بانک سؤال پره‌انترنی/دستیاری (آنلاین، مبحث‌محور)" onClick={() => { if (requireLogin("بانک آزمون")) setExamBankOpen(true); }}>
            🏥 بانک آزمون
          </Button>
          <Button size="sm" variant="outline" onClick={() => setBulkOpen(true)}>
            📥 ورود گروهی
          </Button>
        </div>
      )}
      {state.flashcards.length > 6 && (
        <input className={cn(inputClass, "mb-2 text-sm")} placeholder="جستجو در کارت‌ها…" value={query} onChange={(e) => setQuery(e.target.value)} />
      )}
      <div className="flex flex-wrap gap-1.5 mb-2">
        {(
          [
            { id: "all", label: "همه" },
            { id: "note", label: `📝 یادداشت (${toFa(noteCount)})` },
            { id: "bookmark", label: `🔖 مرور مجدد (${toFa(bookmarkCount)})` },
            { id: "highlight", label: "🖍 هایلایت" },
            // کارت‌های بدونِ مبحث: نه در فهرستِ مبحث‌ها هستند نه در آمار؛ یک‌جا جمعشان کن
            { id: "orphan", label: `⚠️ بدونِ مبحث (${toFa(orphanCount)})` },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setNoteFilter(f.id)}
            className={cn(
              "text-[11px] px-2.5 py-1.5 rounded-lg border",
              noteFilter === f.id
                ? "border-teal-400 bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300"
                : "border-slate-200 dark:border-slate-600 text-slate-500",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      {checkCount > 0 && (
        <div className="flex items-center justify-between mb-2 px-1">
          <span className="text-[11px] text-slate-400">فقط کارت‌های علامت‌خورده را ببین</span>
          <label className="flex items-center gap-2 text-[11px] text-amber-600 dark:text-amber-400">
            🚩 فقط بررسی سوال
            <Toggle checked={onlyNeedsCheck} onChange={setOnlyNeedsCheck} label="فقط کارت‌های نیاز به بررسی" />
          </label>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {filtered.slice(0, 60).map((c) => {
          const topic = c.topicId != null ? topicById.get(c.topicId) : undefined;
          const subject = topic ? subjectOfTopic(topic.id) : undefined;
          const due = c.dueDate <= today;
          return (
            <Card key={c.id} className="p-3" onClick={() => setEditing(c)}>
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">{revealCloze(c.front)}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{revealCloze(c.back)}</div>
                  <SourceCitation evidence={c.evidence} />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {(subject || topic) && <Chip color={subject?.color}>{topic?.name ?? subject?.name}</Chip>}
                    {/* کارتِ بی‌مبحث در آمار/مرورِ هیچ مبحثی دیده نمی‌شود؛ به‌جای سکوت، نشانش بده */}
                    {!topic && <Chip className="!bg-slate-100 !text-slate-500 dark:!bg-slate-700/60 dark:!text-slate-300" title="با بازکردنِ کارت، مبحث را انتخاب کن">⚠️ بدونِ مبحث</Chip>}
                    {c.origin === "curated" && <Chip className="!bg-violet-100 !text-violet-700 dark:!bg-violet-900/40 dark:!text-violet-300">⭐ منتخب</Chip>}
                    <Chip className={cn(due && "!bg-rose-100 !text-rose-700 dark:!bg-rose-900/40 dark:!text-rose-300")}>
                      {due ? "سررسید" : formatJalaliShort(c.dueDate)}
                    </Chip>
                    {c.needsCheck && <Chip className="!bg-amber-100 !text-amber-700 dark:!bg-amber-900/40 dark:!text-amber-300">🚩 بررسی سوال</Chip>}
                    {c.note && <Chip className="!bg-sky-100 !text-sky-700 dark:!bg-sky-900/40 dark:!text-sky-300">📝 یادداشت</Chip>}
                    {c.bookmark && <Chip className="!bg-amber-100 !text-amber-700 dark:!bg-amber-900/40 dark:!text-amber-300">🔖 مرور مجدد</Chip>}
                    {c.annotations && c.annotations.length > 0 && <Chip className="!bg-amber-100 !text-amber-700 dark:!bg-amber-900/40 dark:!text-amber-300">🖍 {toFa(c.annotations.length)}</Chip>}
                    {c.sourceQuestion && (
                      <Chip
                        className="!bg-teal-100 !text-teal-700 dark:!bg-teal-900/40 dark:!text-teal-300"
                        title={`${c.sourceQuestion.stem}\n(${c.sourceQuestion.examType === "residency" ? "دستیاری" : "پره‌انترنی"} ${toFa(c.sourceQuestion.year)} · ${c.sourceQuestion.topicTitle})`}
                      >
                        🏥 از سؤال {toFa(c.sourceQuestion.year)}
                      </Chip>
                    )}
                    {c.lapses > 0 && <Chip>گزیده: {toFa(c.lapses)}</Chip>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCardNeedsCheck(c.id);
                  }}
                  title="جواب ممکن است اشتباه باشد — علامت بزن تا بعداً ویرایش کنی"
                  className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors", c.needsCheck ? "bg-amber-100 dark:bg-amber-900/40" : "text-slate-300 hover:text-amber-500")}
                >
                  🚩
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleting(c);
                  }}
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-500 flex items-center justify-center shrink-0"
                  title="حذف کارت"
                >
                  <TrashIcon />
                </button>
              </div>
            </Card>
          );
        })}
        {filtered.length > 60 && <div className="text-xs text-slate-400 text-center py-2">و {toFa(filtered.length - 60)} کارت دیگر…</div>}
        {filtered.length === 0 && <div className="text-xs text-slate-400 text-center py-4">{onlyNeedsCheck ? "کارت علامت‌خورده‌ای نیست 🎉" : "کارتی یافت نشد"}</div>}
      </div>

      {(creating || editing) && (
        <CardEditor
          key={editing?.id ?? "new"}
          card={editing ?? undefined}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSave={(front, back, topicId) => {
            if (editing) {
              updateFlashcard(editing.id, { front, back, topicId: topicId || undefined });
              toast("کارت به‌روز شد", "🃏");
            } else {
              addFlashcard({ front, back, topicId: topicId || undefined });
              toast("کارت ساخته شد (+ مرور از امروز)", "🃏");
            }
            setCreating(false);
            setEditing(null);
          }}
        />
      )}

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="حذف کارت"
        message={`کارت «${deleting?.front ?? ""}» حذف می‌شود.`}
        confirmLabel="حذف"
        danger
        onConfirm={() => {
          if (deleting) deleteFlashcard(deleting.id);
          setDeleting(null);
          toast("کارت حذف شد", "🗑");
        }}
      />

      <CardPackageModal open={packageOpen} onClose={() => setPackageOpen(false)} />
      <QuestionBank open={bankOpen} onClose={() => setBankOpen(false)} />
      <ExamBank open={examBankOpen} onClose={() => setExamBankOpen(false)} />

      <BulkImportModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        onImport={(rows) => {
          // ستونِ سومِ اختیاری = نامِ مبحث؛ اگر با مبحثِ خودِ اپ هم‌نام/نزدیک باشد،
          // کارت از همان اول به همان مبحث وصل می‌شود (به‌جای ماندنِ بی‌مبحث).
          let linked = 0;
          for (const row of rows) {
            const matched = row.topicName
              ? resolveTopicByName({ name: row.topicName }, { topics: state.topics, subjects: state.subjects })
              : undefined;
            if (matched) linked += 1;
            addFlashcard({ front: row.front, back: row.back, topicId: matched?.topicId });
          }
          setBulkOpen(false);
          toast(
            linked > 0
              ? `${toFa(rows.length)} کارت اضافه شد — ${toFa(linked)} کارت به مبحثِ اپ وصل شد`
              : `${toFa(rows.length)} کارت اضافه شد — مرور از امروز شروع می‌شود`,
            "🃏",
          );
        }}
      />
    </div>
  );
}

/** ورود گروهی کارت: هر سطر «رو؛پشت» (با ؛ یا تب یا | یا ویرگول) */
function BulkImportModal({ open, onClose, onImport }: { open: boolean; onClose: () => void; onImport: (rows: { front: string; back: string; topicName?: string }[]) => void }) {
  const [text, setText] = useState("");
  const parsed = useMemo(() => parseBulkCards(text), [text]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="📥 ورود گروهی کارت"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            انصراف
          </Button>
          <Button disabled={parsed.cards.length === 0} onClick={() => onImport(parsed.cards)}>
            افزودن {parsed.cards.length > 0 ? toFa(parsed.cards.length) : ""} کارت
          </Button>
        </>
      }
    >
      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mb-2">
        هر سطر یک کارت: <b>روی کارت</b> سپس <b>پشت کارت</b>، با <b>؛</b> یا تب یا <b>|</b> جدا شود. جاخالی هم می‌توانی بنویسی: کلمه‌ی
        پنهان را در <code dir="ltr">{"{{...}}"}</code> بگذار. برای وصل‌شدنِ خودکار به یک مبحثِ اپ، تهِ سطر بنویس{" "}
        <code dir="ltr">@نام مبحث</code> — مثلاً: <code dir="ltr">{"مکانیسم فوروزماید؛مهار پمپ Na/K؛@نارسایی قلب"}</code>.
      </p>
      <textarea
        dir="auto"
        autoFocus
        className={cn(inputClass, "min-h-40 font-mono text-[12px] leading-relaxed")}
        placeholder={"مکانیسم اثر فوروزماید؛مهار {{پمپ Na/K}} در لوله‌ی پروگزیمال\nپادتن عامل دفتر؛IgG\nانزیم محدودکننده‌ی سنتز کلسترول|HMG-CoA reductase"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="متن کارت‌ها برای ورود گروهی"
      />
      {text.trim() !== "" && (
        <div className="text-[11px] mt-2 text-slate-500 dark:text-slate-400">
          {parsed.cards.length > 0 ? <>✅ {toFa(parsed.cards.length)} کارت آماده است</> : "هنوز کارتِ معتبری پیدا نشد"}
          {parsed.skipped > 0 && <> · ⏭ {toFa(parsed.skipped)} سطر ناقص رد شد</>}
        </div>
      )}
    </Modal>
  );
}

/**
 * 🔄 «این کارت مربوط به کدام مبحث است؟» — از متنِ کارت حدسِ محافظه‌کارانه می‌زند و
 * فقط یک تپ برای وصل‌کردن می‌دهد. برای کارت‌های قدیمیِ بی‌مبحث (که در آمارِ مبحث
 * نمی‌آمدند) و برای کارتِ تازه‌ای که کاربر نمی‌خواهد از فهرستِ بلند دنبالش بگردد.
 */
function TopicSuggestions({ text, chosen, onPick }: { text: string; chosen: string; onPick: (topicId: string) => void }) {
  const { state } = useStore();
  const suggestions = useMemo(() => {
    const words = text.replace(/\s+/g, " ").trim();
    if (words.length < 8) return [];
    return state.topics
      .map((t) => ({ topic: t, score: lessonTitleScore(words, t.name) }))
      .filter((row) => row.score >= 0.55)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  }, [text, state.topics]);
  if (suggestions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1 mb-1">
      {suggestions.map(({ topic }) => (
        <button
          key={topic.id}
          type="button"
          onClick={() => onPick(topic.id)}
          className={cn(
            "text-[10px] px-2 py-1 rounded-full border transition-colors",
            chosen === topic.id
              ? "border-teal-500 bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 font-bold"
              : "border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:border-teal-300",
          )}
        >
          🎯 {topic.name}
        </button>
      ))}
    </div>
  );
}

function CardEditor({
  card,
  lockedTopicId,
  onClose,
  onSave,
}: {
  card?: Flashcard;
  /** وقتی از داخل یک مبحث باز شده، مبحث ثابت است */
  lockedTopicId?: string;
  onClose: () => void;
  onSave: (front: string, back: string, topicId: string | undefined) => void;
}) {
  const { state, updateCardAnnotations } = useStore();
  const { subjectOfTopic } = useLookups();
  const [front, setFront] = useState(card?.front ?? "");
  const [back, setBack] = useState(card?.back ?? "");
  const [topicId, setTopicId] = useState<string | "">(card?.topicId ?? lockedTopicId ?? "");
  const valid = front.trim().length > 0 && back.trim().length > 0;
  const topics = useMemo(() => leafTopics(state.topics), [state.topics]);
  /** نشانه‌گذاری فقط روی متنِ ذخیره‌شده معنا دارد؛ تا وقتی متن در فرم عوض نشده، قابل ویرایش است */
  const textUnchanged = !!card && front === card.front && back === card.back;
  const current = card ? state.flashcards.find((c) => c.id === card.id) ?? card : undefined;

  return (
    <Modal
      open
      onClose={onClose}
      title={card ? "ویرایش کارت" : "کارت جدید"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            انصراف
          </Button>
          <Button
            disabled={!valid}
            onClick={() => onSave(front.trim(), back.trim(), topicId || undefined)}
          >
            ذخیره
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="block">
          <span className="text-xs text-slate-500 dark:text-slate-400 block mb-1">روی کارت (سوال) *</span>
          <textarea autoFocus className={cn(inputClass, "min-h-[64px] resize-y")} value={front} onChange={(e) => setFront(e.target.value)} placeholder="مثلاً: مکانیسم اثر فوروزماید؟" />
          <span className="block text-[10px] text-slate-400 mt-1 leading-relaxed">
            برای کارتِ جاخالی، کلمه‌ی پنهان را در <code dir="ltr">{"{{...}}"}</code> بگذار — مثلاً: «داروی {"{{فوروزماید}}"} مدر چشمه‌ای است»
          </span>
        </label>
        <label className="block">
          <span className="text-xs text-slate-500 dark:text-slate-400 block mb-1">پشت کارت (پاسخ) *</span>
          <textarea className={cn(inputClass, "min-h-[64px] resize-y")} value={back} onChange={(e) => setBack(e.target.value)} placeholder="پاسخ کوتاه و دقیق بهتر یاد می‌ماند" />
          {card?.evidence && <p className="text-xs text-amber-700 dark:text-amber-300 mt-2">با تغییر پاسخ، ارجاع قبلی حذف می‌شود؛ پاسخ تازه دیگر به‌عنوان نقل‌قول تأییدشده نمایش داده نخواهد شد.</p>}
        </label>
        {current && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">🖍 نشانه‌گذاری متن</span>
              <span className="text-[10px] text-slate-400">{textUnchanged ? "متن را انتخاب کن" : "اول تغییرات متن را ذخیره کن"}</span>
            </div>
            {textUnchanged ? (
              <div className="mt-2 space-y-2">
                <div>
                  <div className="text-[10px] text-slate-400 mb-1">روی کارت</div>
                  <AnnotatedText
                    text={current.front}
                    annotations={annotationsOf(current, "front")}
                    side="front"
                    editable
                    onChange={(next) => {
                      // فقط سمتِ «روی کارت» را همین ویرایشگر برمی‌گرداند؛ پشت دست‌نخورده می‌ماند
                      const front = next.filter((a) => a.side === "front");
                      const backPreserved = (current.annotations ?? []).filter((a) => a.side === "back");
                      updateCardAnnotations(current.id, [...backPreserved, ...remapAnnotationsForText(front, current.front, "front")]);
                    }}
                  />
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 mb-1">پشت کارت</div>
                  <AnnotatedText
                    text={current.back}
                    annotations={annotationsOf(current, "back")}
                    side="back"
                    editable
                    onChange={(next) => {
                      const touched = new Set(next.map((a) => a.side));
                      const preserved = (current.annotations ?? []).filter((a) => !touched.has(a.side));
                      const backMapped = remapAnnotationsForText(next.filter((a) => a.side === "back"), current.back, "back");
                      updateCardAnnotations(current.id, [...preserved.filter((a) => a.side !== "back"), ...backMapped.filter((a) => a.side === "back")]);
                    }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1.5 leading-relaxed">
                متن کارت در فرم تغییر کرده؛ برای هایلایت/زیرخط/یادداشتِ عبارت، اول «ذخیره» را بزن. نشانه‌گذاری‌های قبلی با ذخیره حفظ می‌شوند.
              </p>
            )}
          </div>
        )}
        {!lockedTopicId ? (
          <div className="block">
            <span className="text-xs text-slate-500 dark:text-slate-400 block mb-1">مبحث مرتبط (اختیاری)</span>
            {/* 🔄 پیشنهادِ مبحث از متنِ خودِ کارت — برای کارت‌های بی‌مبحثِ قدیمی و تازه */}
            <TopicSuggestions
              text={`${front} ${back}`}
              chosen={topicId}
              onPick={(id) => setTopicId(id)}
            />
            <select className={inputClass} value={topicId} onChange={(e) => setTopicId(e.target.value)} aria-label="مبحث مرتبط">
              <option value="">— بدون مبحث —</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {subjectOfTopic(t.id)?.name ? `${subjectOfTopic(t.id)!.name} › ` : ""}
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="text-[11px] text-teal-600 dark:text-teal-400 bg-teal-50/60 dark:bg-teal-900/20 rounded-xl px-3 py-2">
            📚 این کارت به مبحث فعلی وصل می‌شود
          </div>
        )}
      </div>
    </Modal>
  );
}
