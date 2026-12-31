// ===== 🆓 سرویس‌های رایگان، «بدون کلید» (برای دستیار اختیاری) =====
//
// درخواستِ دومِ کاربر: «من گفتم کلیدِ API را هم برای رایگان‌ها پیدا کن؛ اگر پیدا
// نمی‌شود حذفش کن.» — یعنی مدلِ «برو خودت از فلان سایت کلید بگیر» برای کاربر
// پذیرفتنی نیست. این فایل همان چیزی است که خواسته شد: هیچ کلیدی لازم نیست.
//
// سه مسیرِ بدونِ کلید:
//  • Pollinations (text.pollinations.ai) — درگاهِ بازِ متن با مدل‌های رایگان و
//    سطحِ «anonymous»؛ همان مسیرِ سازگارِ OpenAI را دارد و از مرورگر صدا زده
//    می‌شود (CORS باز). عملاً «بدونِ ثبت‌نام، بدونِ کلید».
//  • OVHcloud AI Endpoints — سطحِ ناشناسِ مستند (حدود ۲ درخواست در دقیقه برای هر
//    مدل)، سازگار با OpenAI، بدونِ ثبت‌نام و بدونِ کلید.
//  • Ollama لوکال — کاملاً رایگان و آفلاین؛ کلید ندارد.
//  • Kilo AI Gateway (ai-gateway.kilo.ai) — درگاهِ بازِ چندمدلی با لایهٔ `:free` و
//    روترِ `kilo-auto/free`؛ بدونِ کلید و بدونِ ثبت‌نام (سقفِ نرخش منتشر نشده).
//  • AI Horde (oai.aihorde.net) — شبکهٔ داوطلبانهٔ مدل‌های باز؛ بدونِ کلید، اما صفی.
//
// 🔎 بازبینیِ دسامبر ۲۰۲۶ (با تستِ زندهٔ خودِ endpointها):
//  • Pollinations هنوز بدونِ کلید جواب می‌دهد، ولی سخت‌گیر شده: ۱ پاسخ در ۴۵ ثانیه
//    و حدود ۱۰۰ پاسخ در روز برای هر IP؛ فقط یک مدل در لایهٔ anonymous (`openai-fast`).
//  • OVHcloud همان لایهٔ ناشناس را دارد (نرخِ رسمی ۲ درخواست در دقیقه).
//  • **GitHub Models بازنشسته شد (۲۰۲۶-۰۷-۳۰)** — به‌عنوان قالب اضافه نشد.
//  • Cerebras تریالِ کارت‌دار شد و Mistral در لایهٔ رایگان API نمی‌دهد؛ اضافه نشدند.
//  • GrexLabs (api.grexlabs.in) کلید نمی‌خواهد و ۲۱ مدلِ :free دارد، ولی در بازبینی
//    مشخص شد یک پروکسیِ واسط است که «دستورِ هویت» تزریق می‌کند و شناسهٔ مدل‌هایش
//    تضمینی نیست (حتی اسمِ مدلی که وجود ندارد) — به‌عنوان منبعِ محتوای درسی اضافه نشد.
//  • Zhipu z.ai مدل‌های Flash را «همیشه صفر» می‌دهد ولی کلیدِ ایمیل می‌خواهد → فقط
//    در راهنما آمده، نه به‌عنوان قالبِ بدونِ کلید.
//
// چرا هیچ کلیدی در خودِ اپ جاسازی نشده؟ چون اپ یک PWA سمتِ کلاینت است و هر
// کلیدی داخلِ باندل، در چند ساعت عمومی می‌شود و باطل می‌شود؛ درگاه‌های بالا دقیقاً
// همین مشکل را حل می‌کنند (هیچ کلیدی وجود ندارد که لو برود).
//
// اگر خودت کلیدِ یک سرویسِ دیگر را داری (Groq / Gemini / OpenRouter / …)، فیلدهای
// baseUrl/model/کلید را دستی پر کن؛ همان قراردادِ OpenAI کار می‌کند و کلید فقط در
// localStorage همین دستگاه می‌ماند. هیچ سرورِ واسطی در میان نیست و اپ آفلاین می‌ماند.

export interface AiProviderPreset {
  id: string;
  label: string;
  emoji: string;
  baseUrl: string;
  model: string;
  /** «بدونِ کلید» — یعنی برای همین قالب هیچ کلیدی لازم نیست */
  keyless: boolean;
  /**
   * کلیدِ عمومیِ «ناشناس» برای درگاه‌هایی که هدرِ Authorization می‌خواهند ولی
   * ثبت‌نام لازم ندارند (AI Horde: 0000000000) یا هر مقدارِ جایگزین (LLM7: unused).
   * این یک راز نیست و مالِ کاربر هم نیست؛ فقط برای عبور از بررسیِ هدر است.
   */
  apiKey?: string;
  /** صفحه‌ی گرفتنِ کلید — فقط برای سرویس‌های کلیدداری */
  keyUrl?: string;
  /** سهمیه‌ی رایگان به‌زبانِ ساده */
  quota: string;
  /** توضیح یک‌خطی برای راهنما */
  note: string;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "pollinations",
    label: "بدونِ کلید (Pollinations)",
    emoji: "🆓",
    baseUrl: "https://text.pollinations.ai/openai",
    // نامِ مدل همان است که خودِ درگاه در /v1/models برمی‌گرداند (GPT-OSS 20B رایگان)
    model: "openai-fast",
    keyless: true,
    quota: "رایگان و بدونِ کلید — حدود ۱ پاسخ در ۴۵ ثانیه و ~۱۰۰ در روز (هر IP)",
    note: "هیچ کلیدی نمی‌خواهد؛ همین قالب را بزن و «اتصال» را بزن. لایهٔ anonymous فقط یک مدل دارد (openai-fast). اگر ۴۲۹ گرفتی چند دقیقه صبر کن یا قالبِ دیگری را امتحان کن.",
  },
  {
    id: "ovh",
    label: "بدونِ کلید (OVHcloud)",
    emoji: "🇪🇺",
    baseUrl: "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1",
    model: "gpt-oss-20b",
    keyless: true,
    quota: "رایگان و بدونِ کلید — حدود ۲ درخواست در دقیقه",
    note: "گزینه‌ی دومِ بدونِ کلید؛ اگر اولی شلوغ بود این را امتحان کن (سرورهای اروپا).",
  },
  {
    id: "ollama",
    label: "Ollama (روی کامپیوتر خودت)",
    emoji: "🏠",
    baseUrl: "http://localhost:11434/v1",
    model: "llama3.2",
    keyless: true,
    keyUrl: "https://ollama.com/download",
    quota: "کاملاً رایگان و آفلاین — بدون هیچ سهمیه‌ای",
    note: "بدون اینترنت و بدون کلید؛ فقط روی همان دستگاهی که Ollama نصب است کار می‌کند.",
  },
  {
    id: "kilo",
    label: "بدونِ کلید (Kilo Gateway)",
    emoji: "🟢",
    baseUrl: "https://ai-gateway.kilo.ai/api/v1",
    model: "kilo-auto/free",
    keyless: true,
    quota: "رایگان و بدونِ کلید — مدل‌های :free با چرخشِ خودکار",
    note: "چند مدلِ آزاد پشتِ یک آدرس؛ خودِ «kilo-auto/free» مدلِ آزاد را انتخاب می‌کند. سقفِ نرخ منتشر نشده — اگر ۴۲۹ گرفتی کمی بعد امتحان کن.",
  },
  {
    id: "aihorde",
    label: "بدونِ کلید (AI Horde)",
    emoji: "🐝",
    baseUrl: "https://oai.aihorde.net/v1",
    model: "koboldcpp/Llama-3.2-3B-Instruct",
    keyless: true,
    // کلیدِ ناشناسِ خودِ Horde (نه ثبت‌نام، نه کلیدِ کاربر)
    apiKey: "0000000000",
    quota: "رایگان و بدونِ ثبت‌نام — صفِ داوطلبانه (ممکن است چند ثانیه معطل شوی)",
    note: "شبکهٔ داوطلبانهٔ مدل‌های باز؛ کلید لازم نیست ولی چون در صف می‌ایستد برای پرسش‌های کوتاه و خلاصه‌سازی مناسب‌تر است.",
  },
  {
    id: "llm7",
    label: "بدونِ کلید (LLM7)",
    emoji: "🦙",
    baseUrl: "https://api.llm7.io/v1",
    model: "gpt-oss:20b",
    keyless: true,
    // LLM7 هر مقدارِ جایگزینی را به‌عنوان کلید می‌پذیرد (ثبت‌نام لازم نیست)
    apiKey: "unused",
    quota: "رایگان و بدونِ ثبت‌نام — سهمیهٔ روزانهٔ کوچک و اعلام‌نشده",
    note: "دو مدلِ باز (gpt-oss:20b و gemma4:31b) بدونِ حساب؛ چون سهمیه‌اش منتشر نشده، اگر جواب نداد قالبِ دیگری را بزن.",
  },
];

/**
 * 🧪 سنجشِ سلامتِ قالب‌های «بدونِ کلید».
 * یک درخواستِ کوچک (۱۶ توکن) به هر قالب می‌رود و زمانِ پاسخ اندازه‌گیری می‌شود؛
 * نتیجه فقط در حافظهٔ همان صفحه می‌ماند. برای این ساخته شده که وقتی یک درگاه
 * شلوغ/۴۲۹ است، بدانی کدام یکی همین حالا کار می‌کند — بدونِ اینکه کلیدی بخواهد.
 */
export interface ProviderProbeResult {
  id: string;
  label: string;
  emoji: string;
  ok: boolean;
  ms: number;
  detail: string;
  /** خودِ قالب — برای «همین را انتخاب کن» */
  preset: AiProviderPreset;
}

/** سقفِ صبر برای هر قالب در سنجش (Ollama لوکال سریع رد می‌شود) */
export const PROVIDER_PROBE_TIMEOUT_MS = 25_000;

function probeError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  if (e instanceof Error && e.name === "AbortError") return "پاسخ نداد (زمانِ انتظار تمام شد)";
  if (/Failed to fetch|NetworkError/i.test(msg)) return "از مرورگر در دسترس نبود (شبکه/CORS)";
  return msg.slice(0, 120) || "خطای ناشناخته";
}

/** یک قالب را با کمترین مصرف تست می‌کند */
export async function probeProvider(
  preset: AiProviderPreset,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<ProviderProbeResult> {
  const doFetch = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? (preset.baseUrl.startsWith("http://") ? 4_000 : PROVIDER_PROBE_TIMEOUT_MS);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await doFetch(`${preset.baseUrl}/chat/completions`, {
      method: "POST",
      signal: ctl.signal,
      headers: {
        "Content-Type": "application/json",
        ...(preset.apiKey ? { Authorization: `Bearer ${preset.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: preset.model,
        messages: [{ role: "user", content: "Reply with exactly: OK" }],
        max_tokens: 16,
        temperature: 0,
      }),
    });
    const ms = Date.now() - started;
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const detail =
        res.status === 429
          ? "سهمیه/نرخ پر است (۴۲۹) — کمی بعد یا قالبِ دیگر"
          : res.status === 401 || res.status === 403
            ? "اجازه نداد (۴۰۱/۴۰۳)"
            : res.status === 404
              ? "آدرس/مدل پیدا نشد (۴۰۴)"
              : `خطای ${res.status} ${body.slice(0, 80)}`;
      return { id: preset.id, label: preset.label, emoji: preset.emoji, ok: false, ms, detail, preset };
    }
    const data = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
    const text = data?.choices?.[0]?.message?.content ?? "";
    return {
      id: preset.id,
      label: preset.label,
      emoji: preset.emoji,
      ok: true,
      ms,
      detail: text.trim() ? `پاسخ داد در ${(ms / 1000).toFixed(1)} ثانیه` : "پاسخ خالی بود",
      preset,
    };
  } catch (e) {
    return { id: preset.id, label: preset.label, emoji: preset.emoji, ok: false, ms: Date.now() - started, detail: probeError(e), preset };
  } finally {
    clearTimeout(timer);
  }
}

/** همهٔ قالب‌های بدونِ کلید را یکی‌یکی می‌سنجد (Ollama لوکال آخر) */
export async function probeKeylessProviders(
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch; onResult?: (result: ProviderProbeResult) => void } = {},
): Promise<ProviderProbeResult[]> {
  const presets = [...AI_PROVIDER_PRESETS].sort((a, b) => Number(a.baseUrl.startsWith("http://")) - Number(b.baseUrl.startsWith("http://")));
  const out: ProviderProbeResult[] = [];
  for (const preset of presets) {
    const result = await probeProvider(preset, opts);
    out.push(result);
    opts.onResult?.(result);
  }
  return out;
}

/** سریع‌ترین قالبِ سالم (برای دکمهٔ «همین را انتخاب کن») */
export function fastestWorkingProvider(results: ProviderProbeResult[]): ProviderProbeResult | null {
  const ok = results.filter((r) => r.ok).sort((a, b) => a.ms - b.ms);
  return ok[0] ?? null;
}

export function aiProviderPreset(id: string | undefined | null): AiProviderPreset | null {
  if (!id) return null;
  return AI_PROVIDER_PRESETS.find((p) => p.id === id) ?? null;
}

/** آیا این آدرس یکی از قالب‌های «بدونِ کلید» است؟ (برای پیام‌های راهنمای UI) */
export function isKeylessBaseUrl(baseUrl: string): boolean {
  const normalized = baseUrl.trim().replace(/\/$/, "");
  return AI_PROVIDER_PRESETS.some((p) => p.keyless && p.baseUrl === normalized);
}
