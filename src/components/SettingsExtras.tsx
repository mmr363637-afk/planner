import { useEffect, useState } from "react";
import { useStore } from "../store";
import { Button, Card, Segmented, inputClass } from "./ui";
import { toFa } from "../lib/jalali";
import { cn } from "../utils/cn";
import { getSupabaseConfig } from "../lib/supabaseSync";
import { pushSupport, subscribePush, unsubscribePush } from "../lib/webpush";
import { AI_CARD_COUNT_MAX, AI_CARD_COUNT_MIN, aiFallbackEnabled, aiMaxTokens, clearAiConfig, loadAiConfig, normalizeCardCount, parseCardCountInput, saveAiConfig, setAiFallbackEnabled, setAiMaxTokens, testAiConnection, type AiConfig } from "../lib/ai";
import { chatStats, clearStoredChats, exportChatsJson } from "../lib/chatStore";
import { AI_PROVIDER_PRESETS, isKeylessBaseUrl } from "../lib/aiProviders";
import ProviderHealthCard from "./ProviderHealthCard";
import { libraryGroundingEnabled, setLibraryGroundingEnabled } from "../lib/aiLibrary";
import { getLibraryBase, loadLibraryManifest } from "../lib/lessonLibrary";
import { resetUsage, usageReport } from "../lib/usage";
import { openAiAssistant } from "./AiAssistant";

/* ============ الگوریتم زمان‌بندی فلش‌کارت ============ */

export function SrsAlgorithmRow() {
  const { state, updateSettings, toast } = useStore();
  const value = state.settings.srsAlgorithm ?? "sm2";
  return (
    <div className="mb-4 pb-4 border-b border-slate-100 dark:border-slate-700/60">
      <div className="text-sm text-slate-700 dark:text-slate-200 mb-2">🧮 الگوریتم فلش‌کارت‌ها</div>
      <Segmented
        value={value}
        onChange={(v) => {
          updateSettings({ srsAlgorithm: v });
          toast(v === "fsrs" ? "FSRS فعال شد — از مرور بعدی" : "SM-2 کلاسیک فعال شد", "🧮");
        }}
        options={[
          { value: "sm2", label: "SM-2 کلاسیک" },
          { value: "fsrs", label: "FSRS پیشرفته ✨" },
        ]}
      />
      <p className="text-[11px] text-slate-400 leading-relaxed mt-2">
        SM-2 همان الگوریتم معروف و آزموده‌شده است. FSRS نسل جدید است: «پایداری حافظه» را برای هر
        کارت تخمین می‌زند و فاصله‌ها را شخصی‌سازی می‌کند — برای هزاران کارتِ پزشکی معمولاً مرورِ کمتر
        با یادآوریِ همان‌قدر. هر دو آفلاین‌اند؛ دکمه‌های ارزیابی عوض نمی‌شوند و تاریخچه‌ات هم حفظ می‌شود.
      </p>
    </div>
  );
}

/* ============ 📲 اعلان واقعی (Web Push) ============ */

export function WebPushCard() {
  const { state, updateSettings, toast } = useStore();
  const cfg = state.settings.webPush ?? {};
  const [vapid, setVapid] = useState(cfg.vapidKey ?? "");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const support = pushSupport();
  const sb = getSupabaseConfig(state.settings);

  useEffect(() => {
    if (support === "unsupported") setStatus("این مرورگر از Web Push پشتیبانی نمی‌کند.");
    else if (support === "no-sw") setStatus("سرویس‌ورکر فعال نیست — یک بار اپ را آنلاین باز کن.");
  }, [support]);

  const enable = async () => {
    setBusy(true);
    setStatus(null);
    const r = await subscribePush({ vapidKey: vapid, supabaseUrl: sb.url, anonKey: sb.anonKey });
    setBusy(false);
    if (r.ok) {
      updateSettings({ webPush: { ...cfg, vapidKey: vapid.trim(), enabled: true, lastSubAt: Date.now() } });
      setStatus("✅ پوش فعال شد — از این پس حتی با اپِ بسته، یادآورها می‌رسند.");
      toast("اعلان واقعی فعال شد 📲", "✅");
    } else {
      setStatus(`⚠️ ${r.error}`);
    }
  };

  const disable = async () => {
    setBusy(true);
    await unsubscribePush({ supabaseUrl: sb.url, anonKey: sb.anonKey });
    setBusy(false);
    updateSettings({ webPush: { ...cfg, enabled: false } });
    setStatus("پوش خاموش شد — اعلان‌های داخل اپ مثل قبل کار می‌کنند.");
  };

  return (
    <details className="mb-2 group">
      <summary className="cursor-pointer select-none list-none rounded-2xl border border-slate-200/70 dark:border-slate-700/60 bg-white dark:bg-slate-800/60 px-4 py-3 text-sm font-bold text-slate-600 dark:text-slate-300 flex items-center justify-between">
        <span>📲 اعلان واقعی (پوش) — پیشرفته</span>
        <span className="text-[10px] font-normal text-slate-400">فقط با راه‌اندازی شخصی سرور ▾</span>
      </summary>
      <div className="mt-2">
      <Card>
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="text-sm font-bold text-slate-800 dark:text-slate-100">📲 اعلان واقعی (پوش)</div>
        <span className={cn("text-[10px] px-2 py-0.5 rounded-full", cfg.enabled ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300")}>
          {cfg.enabled ? "روشن" : "خاموش"}
        </span>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mb-3">
        با پوش، یادآور صبحگاهی/روز امتحان/مرورها حتی وقتی <b>اپ بسته است</b> هم می‌رسند (روی اندروید و
        PWA نصب‌شده). کاملاً اختیاری است — بدون آن، همه‌ی اعلان‌های داخل اپ مثل قبل کار می‌کنند و اپ
        صددرصد آفلاین می‌ماند. نیاز به راه‌اندازی یک‌باره‌ی سرور دارد (کلید VAPID + سه تابع Supabase؛
        راهنما در README ریپو). اگر نمی‌خواهی راه‌اندازی کنی، همین بخش را بسته بگذار — هیچ‌چیز از دست
        نمی‌رود و اعلان‌های داخل‌اپ کامل‌اند.
      </p>
      {support !== "ready" ? (
        <div className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded-xl p-2.5">{status}</div>
      ) : cfg.enabled ? (
        <div className="space-y-2">
          {status && <div className="text-[11px] text-slate-500 dark:text-slate-400">{status}</div>}
          <div className="text-[11px] text-slate-400">آخرین ثبت: {cfg.lastSubAt ? toFa(new Date(cfg.lastSubAt).toLocaleString("fa-IR")) : "—"}</div>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void disable()}>خاموش کردن پوش</Button>
        </div>
      ) : (
        <div className="space-y-2">
          <input
            className={cn(inputClass, "text-xs")}
            dir="ltr"
            placeholder="کلید عمومی VAPID (از سازنده/سرور خودت)"
            value={vapid}
            onChange={(e) => setVapid(e.target.value)}
          />
          <Button size="sm" disabled={busy || !vapid.trim()} onClick={() => void enable()}>
            {busy ? "در حال ثبت…" : "فعال‌سازی پوش"}
          </Button>
          {status && <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">{status}</div>}
        </div>
      )}
    </Card>
      </div>
    </details>
  );
}

/* ============ 🤖 دستیار هوشمند (بدونِ کلید یا با کلیدِ خودت) ============ */

export function AiAssistantCard() {
  const { state, updateSettings, toast } = useStore();
  const cardCount = normalizeCardCount(state.settings.aiCardCount);
  // 🃏 تعداد کارت «دستی» وارد می‌شود: متنِ فیلد تا وقتی معتبر نشده دست‌نخورده می‌ماند
  const [countText, setCountText] = useState<string>(String(cardCount));
  const [presetNote, setPresetNote] = useState<string | null>(null);
  const [cfg, setCfg] = useState<AiConfig | null>(() => loadAiConfig());
  const [baseUrl, setBaseUrl] = useState(cfg?.baseUrl ?? "");
  const [apiKey, setApiKey] = useState(cfg?.apiKey ?? "");
  const [model, setModel] = useState(cfg?.model ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const keyless = isKeylessBaseUrl(baseUrl);
  // 📚 منبعِ دانش (ریپوی DATA): سوئیچِ بازیابی + تستِ دسترسیِ همان مخزن
  const [libraryOn, setLibraryOn] = useState(libraryGroundingEnabled);
  const [fallbackOn, setFallbackOn] = useState(aiFallbackEnabled);
  const [maxTokens, setMaxTokensState] = useState<number | null>(aiMaxTokens);
  const [chats, setChats] = useState(chatStats);
  const [libraryProbe, setLibraryProbe] = useState<{ ok: boolean; msg: string } | null>(null);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const testLibrary = async () => {
    setLibraryBusy(true);
    setLibraryProbe(null);
    const load = await loadLibraryManifest({ force: true });
    setLibraryBusy(false);
    if (load.manifest) {
      setLibraryProbe({ ok: true, msg: `✅ مخزن در دسترس است — ${toFa(load.manifest.lessons.length)} درسنامه و ${toFa(load.manifest.subjects.length)} درس.` });
    } else {
      setLibraryProbe({ ok: false, msg: `مخزن در دسترس نبود (${load.error ?? "خطای شبکه"}). دستیار بدونِ منبعِ کتابخانه هم کار می‌کند.` });
    }
  };

  const commitCount = (raw: string) => {
    const n = parseCardCountInput(raw);
    setCountText(String(n));
    if (n !== cardCount) updateSettings({ aiCardCount: n });
  };

  const test = async () => {
    setBusy(true);
    setResult(null);
    const next: AiConfig = { baseUrl, apiKey: apiKey.trim(), model };
    const r = await testAiConnection(next);
    setBusy(false);
    if (r.ok) {
      saveAiConfig(next);
      setCfg(next);
      setResult({ ok: true, msg: "✅ اتصال برقرار است — با دکمهٔ 🤖 بالای همهٔ صفحه‌ها گفت‌وگو کن؛ ساخت فلش‌کارت، منتور اشتباهات و روایت هفته هم فعال‌اند." });
      toast("دستیار هوشمند وصل شد 🤖", "✅");
    } else {
      setResult({ ok: false, msg: r.error ?? "خطا" });
    }
  };

  const disconnect = () => {
    clearAiConfig();
    setCfg(null);
    setBaseUrl(""); setApiKey(""); setModel("");
    setResult({ ok: true, msg: "دستیار قطع شد — همه‌ی سازنده‌های آفلاین مثل قبل کار می‌کنند." });
  };

  return (
    <Card className="mb-2">
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="text-sm font-bold text-slate-800 dark:text-slate-100">🤖 دستیار هوشمند (اختیاری)</div>
        <span className={cn("text-[10px] px-2 py-0.5 rounded-full", cfg ? "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300" : "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300")}>
          {cfg ? "متصل" : "قطع"}
        </span>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mb-3">
        حالا <b>حتی یک کلید هم نمی‌خواهد</b>: دکمه‌های <b>🆓 بدونِ کلید</b> پایین را بزن و همان را ذخیره کن —
        بدونِ ثبت‌نام، بدونِ کارت بانکی و بدونِ گرفتنِ کلید. اگر خودت کلیدِ سرویسِ دیگری داری
        (Groq، Gemini، OpenRouter، …) فیلدها را دستی پر کن؛ هر سرویسِ سازگار با OpenAI کار می‌کند.
        با دکمهٔ 🤖 بالای همهٔ صفحه‌ها برای برنامه‌ریزی، مطالعه، مرور، آمار و امتحانات گفت‌وگو کن؛
        ساخت فلش‌کارت هوشمند، توضیح اشتباه‌ها و روایت هفته هم فعال‌اند. کلید (اگر بدهی) فقط در
        localStorage همین دستگاه می‌ماند و با بکاپ/سینک جابه‌جا نمی‌شود. بدونِ دستیار هم همهٔ
        مسیرهای آفلاین (کارتِ قاعده‌محور، منتور اشتباهات، گزارش‌های عددی) کامل کار می‌کنند.
      </p>
      <div className="space-y-2">
        {/* 🆓 قالب‌های آماده: سرویس‌های «بدونِ کلید» (Pollinations/OVH) و Ollama لوکال.
            فقط baseUrl و model را پر می‌کنند؛ کلیدی لازم نیست. */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">🆓 سرویس‌های رایگانِ بدونِ کلید (یک‌تپ پر می‌شود)</span>
            {baseUrl.trim() && (
              <button
                type="button"
                className="text-[10px] text-slate-400 underline"
                onClick={() => { setBaseUrl(""); setModel(""); setPresetNote(null); }}
              >
                پاک کردن
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {AI_PROVIDER_PRESETS.map((preset) => {
              const active = baseUrl.trim().replace(/\/$/, "") === preset.baseUrl;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={`${preset.label} — ${preset.quota}`}
                  aria-pressed={active}
                  onClick={() => {
                    setBaseUrl(preset.baseUrl);
                    setModel(preset.model);
                    // قالب‌های «بدونِ کلید» حداکثر یک مقدارِ جایگزینِ عمومی دارند (نه رازِ کاربر)
                    if (preset.keyless) setApiKey(preset.apiKey ?? "");
                    const keyLine = preset.keyless
                      ? preset.apiKey
                        ? "ثبت‌نام لازم نیست (این درگاه یک مقدارِ جایگزینِ عمومی می‌خواهد که خودکار پر شد)."
                        : "کلید لازم نیست."
                      : preset.keyUrl
                        ? `کلید را از ${preset.keyUrl} بگیر.`
                        : "";
                    setPresetNote(`${preset.emoji} ${preset.label}: ${preset.quota}\n${keyLine} ${preset.note}`.trim());
                    setResult(null);
                  }}
                  className={cn(
                    "text-[11px] px-2.5 py-1 rounded-lg border transition-colors",
                    active
                      ? "border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-violet-300",
                  )}
                >
                  {preset.emoji} {preset.label}
                </button>
              );
            })}
          </div>
          {presetNote && (
            <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed mt-2 whitespace-pre-line bg-slate-50 dark:bg-slate-800/50 rounded-xl p-2.5">
              {presetNote}
              {baseUrl.startsWith("http://") && (
                <span className="block mt-1 text-amber-600 dark:text-amber-400">
                  ⚠️ آدرس http فقط وقتی کار می‌کند که سرویس روی همین دستگاه بالا باشد (مثل Ollama).
                </span>
              )}
            </div>
          )}
        </div>

        {/* 🔁 زنجیرهٔ جانشین: اگر سرویسِ انتخابی ۴۲۹/شبکه داد، قالبِ رایگانِ بعدی */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
          <label className="flex items-start gap-2 cursor-pointer text-[11px] leading-6 text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={fallbackOn}
              onChange={(event) => { setFallbackOn(event.target.checked); setAiFallbackEnabled(event.target.checked); }}
              className="mt-1.5 accent-violet-600"
            />
            <span>
              🔁 اگر سرویسِ فعلی جواب نداد، قالبِ رایگانِ بعدی را امتحان کن
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                پیش‌فرض خاموش. با روشن‌کردنش، همان پیام (و فقط همان پیام) به‌ترتیب به درگاه‌های «بدونِ کلید» می‌رود
                تا یکی پاسخ بدهد — برای وقتی سهمیهٔ یک درگاه پر می‌شود (۴۲۹) یا شبکه قطع است.
              </span>
            </span>
          </label>
        </div>
        {/* 💾 گفت‌وگوهای ذخیره‌شده روی همین دستگاه (خروجی/پاک‌کردن) */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">💾 گفت‌وگوهای ذخیره‌شده</span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              {chats.messages > 0 ? `${toFa(chats.messages)} پیام در ${toFa(chats.sections)} بخش` : "خالی"}
            </span>
          </div>
          <p className="text-[10px] leading-5 text-slate-500 dark:text-slate-400">
            فقط روی همین دستگاه می‌مانند (در بکاپ/سینکِ ابری نمی‌روند). حداکثر ۴۰ پیام در هر بخش نگه داشته می‌شود.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={chats.messages === 0}
              onClick={() => {
                const blob = new Blob([exportChatsJson()], { type: "application/json;charset=utf-8" });
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = url;
                link.download = "planner-chats.json";
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 2000);
              }}
            >
              📤 خروجیِ گفت‌وگوها
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={chats.messages === 0}
              onClick={() => { clearStoredChats(); setChats(chatStats()); }}
            >
              🗑 پاک‌کردنِ همه
            </Button>
          </div>
        </div>
        {/* 🧪 سنجشِ سرویس‌ها: کدام قالبِ بدونِ کلید همین حالا جواب می‌دهد؟ */}
        <ProviderHealthCard
          onPick={(preset) => {
            setBaseUrl(preset.baseUrl);
            setModel(preset.model);
            if (preset.keyless) setApiKey(preset.apiKey ?? "");
            setPresetNote(`${preset.emoji} ${preset.label}: ${preset.quota}\nکلید لازم نیست. ${preset.note}`.trim());
            setResult(null);
          }}
        />
        <input className={cn(inputClass, "text-xs")} dir="ltr" placeholder="baseUrl — مثلاً https://openrouter.ai/api/v1" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
        <input className={cn(inputClass, "text-xs")} dir="ltr" type="password" placeholder={keyless ? "API Key — لازم نیست (قالبِ بدونِ کلید)" : "API Key (فقط روی این دستگاه ذخیره می‌شود)"} value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
        <input className={cn(inputClass, "text-xs")} dir="ltr" placeholder="model — مثلاً openai/gpt-4o-mini" value={model} onChange={(e) => setModel(e.target.value)} />
        {/* 🧮 سقفِ طولِ پاسخ — خالی یعنی پیش‌فرضِ سرویس */}
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="ai-max-tokens" className="text-[11px] text-slate-500 dark:text-slate-400">🧮 سقفِ طولِ پاسخ</label>
          <select
            id="ai-max-tokens"
            className={cn(inputClass, "text-xs w-40")}
            value={maxTokens === null ? "default" : String(maxTokens)}
            onChange={(event) => {
              const value = event.target.value === "default" ? null : Number(event.target.value);
              setMaxTokensState(value);
              setAiMaxTokens(value);
            }}
          >
            <option value="default">پیش‌فرضِ سرویس</option>
            <option value="256">۲۵۶ توکن (خیلی کوتاه)</option>
            <option value="512">۵۱۲ توکن (کوتاه)</option>
            <option value="1024">۱۰۲۴ توکن (معمولی)</option>
            <option value="2048">۲۰۴۸ توکن (مفصل)</option>
          </select>
        </div>
        {/* 🃏 تعداد کارت را خودت دستی وارد کن (۱ تا ۶۰) — نه سه گزینهٔ از پیش تعیین‌شده */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <label htmlFor="ai-card-count" className="text-[11px] text-slate-500 dark:text-slate-400">🃏 تعداد کارتِ ساخت هوشمند</label>
          <div className="flex items-center gap-2">
            <input
              id="ai-card-count"
              className={cn(inputClass, "text-xs w-20 text-center")}
              dir="ltr"
              inputMode="numeric"
              type="number"
              min={AI_CARD_COUNT_MIN}
              max={AI_CARD_COUNT_MAX}
              value={countText}
              onChange={(e) => setCountText(e.target.value)}
              onBlur={(e) => commitCount(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitCount(e.currentTarget.value);
              }}
            />
            <span className="text-[10px] text-slate-400">بین {toFa(AI_CARD_COUNT_MIN)} و {toFa(AI_CARD_COUNT_MAX)} — دلخواه</span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" disabled={busy || !baseUrl.trim() || !model.trim()} onClick={() => void test()}>
            {busy ? "در حال تست…" : cfg ? "تست و ذخیره" : "اتصال"}
          </Button>
          {cfg && <Button size="sm" variant="outline" disabled={busy} onClick={disconnect}>قطع کردن</Button>}
          {cfg && <Button size="sm" variant="ghost" disabled={busy} onClick={openAiAssistant}>🤖 گفت‌وگو</Button>}
        </div>
        {result && (
          <div className={cn("text-[11px] leading-relaxed rounded-xl p-2.5", result.ok ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300" : "bg-rose-50 text-rose-600 dark:bg-rose-950/30 dark:text-rose-300")}>
            {result.msg}
          </div>
        )}
        {/* 📚 اتصال به ریپوی داده: کتابخانهٔ درسنامه‌های مخزنِ DATA منبعِ دانشِ دستیار است */}
        <div className="rounded-xl border border-violet-200/70 dark:border-violet-800/60 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">📚 منبعِ دانش: ریپوی محتوا (DATA)</span>
            <span className={cn("text-[10px] px-2 py-0.5 rounded-full", libraryOn ? "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300" : "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300")}>
              {libraryOn ? "جست‌وجو روشن" : "جست‌وجو خاموش"}
            </span>
          </div>
          <label className="flex items-start gap-2 cursor-pointer text-[11px] leading-6 text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={libraryOn}
              onChange={(event) => { setLibraryOn(event.target.checked); setLibraryGroundingEnabled(event.target.checked); }}
              className="mt-1.5 accent-violet-600"
            />
            <span>
              📖 هنگام هر پرسش، اول در درسنامه‌های مخزن بگرد
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                پاسخ‌هایی که «📚 منبع» دارند از متنِ واقعیِ همان مخزن آمده‌اند و لینکِ درسنامه زیرِ پاسخ است.
                خودِ سؤال به مخزن فرستاده نمی‌شود و HTML هیچ‌جا ذخیره نمی‌ماند؛ آفلاین فقط بدونِ منبع جواب می‌دهد.
              </span>
            </span>
          </label>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 break-all" dir="ltr">{getLibraryBase()}</div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={libraryBusy} onClick={() => void testLibrary()}>
              {libraryBusy ? "در حال تست…" : "تست دسترسی به مخزن"}
            </Button>
            <span className="text-[10px] text-slate-400">آدرس را از «کتابخانهٔ درسنامه‌ها» عوض کن؛ هر دو یکی است.</span>
          </div>
          {libraryProbe && (
            <div className={cn("text-[11px] leading-relaxed rounded-xl p-2.5", libraryProbe.ok ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300")}>
              {libraryProbe.msg}
            </div>
          )}
        </div>
        <p className="text-[10px] text-slate-400 leading-relaxed">
          نکته‌ی فنی: سرویس باید CORS مرورگر را قبول کند (قالب‌های بدونِ کلید و OpenRouter/Groq/Gemini قبول دارند).
          در گفت‌وگوی سراسری، پیام و چند پیام قبلیِ همان بخش ارسال می‌شود؛ خلاصهٔ محدود فقط با انتخاب
          خودت و با پیش‌نمایش فرستاده می‌شود. کل دادهٔ اپ، فایل‌ها و اطلاعات حساب خودکار ارسال نمی‌شوند.
          درخواست آنلاین ممکن است از سهمیهٔ سرویس خودت مصرف کند؛ گفت‌وگوها در بکاپ/سینک ذخیره نمی‌شوند.
        </p>
      </div>
    </Card>
  );
}

/* ============ 📈 گزارش استفاده‌ی محلی ============ */

export function UsageReportCard() {
  const [tick, setTick] = useState(0);
  const report = usageReport(14);
  return (
    <Card className="mb-2">
      <div className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-1">📈 گزارش استفاده‌ی محلی</div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mb-3">
        فقط روی همین دستگاه شمرده می‌شود (نه در بکاپ، نه در سینک ابر، نه هیچ سروری) — تا بدانی کدام
        قابلیت‌ها واقعاً برایت جا افتاده‌اند. اگر اسکرین‌شاتش را برای سازنده بفرستی، به او کمک کرده‌ای
        بفهمد چه چیزی را نگه دارد و چه چیزی را ساده‌تر کند.
      </p>
      {report.length === 0 ? (
        <div className="text-xs text-slate-400 py-2">هنوز داده‌ای نیست — بعد از چند روز استفاده پر می‌شود.</div>
      ) : (
        <div key={tick} className="flex flex-col gap-1.5">
          {report.map((r) => (
            <div key={r.key} className="flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-300">{r.label}</span>
              <span className="font-bold tabular-nums text-slate-800 dark:text-slate-100">{toFa(r.count)}×</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2 mt-3">
        <Button size="sm" variant="ghost" onClick={() => { resetUsage(); setTick((t) => t + 1); }}>
          صفر کردن شمارنده‌ها
        </Button>
      </div>
    </Card>
  );
}
