// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  aiFallbackEnabled,
  clearAiConfig,
  fallbackPresets,
  requestAiChat,
  saveAiConfig,
  setAiFallbackEnabled,
  aiMaxTokens,
  setAiMaxTokens,
  AI_CARD_COUNT_DEFAULT,
  AI_CARD_COUNT_MAX,
  AI_CARD_COUNT_MIN,
  buildCardPrompt,
  normalizeCardCount,
  parseCardCountInput,
} from "../ai";
import {
  AI_PROVIDER_PRESETS,
  aiProviderPreset,
  fastestWorkingProvider,
  isKeylessBaseUrl,
  probeKeylessProviders,
  probeProvider,
} from "../aiProviders";

// ===== 🆓 «بدونِ کلید» + 🃏 تعداد کارتِ دستی =====
// درخواست کاربر: «کلید API را هم برای رایگان‌ها پیدا کن؛ اگر پیدا نمی‌شود حذفش کن»
// و «تعداد فلش‌کارت دستی وارد شود، بین سه گزینه نباشد».

describe("قالب‌های آمادهٔ سرویس‌های رایگان", () => {
  it("همه با قراردادِ فعلیِ اپ جورند: baseUrl معتبر + مدل غیرخالی", () => {
    expect(AI_PROVIDER_PRESETS.length).toBeGreaterThanOrEqual(3);
    for (const p of AI_PROVIDER_PRESETS) {
      expect(p.baseUrl.endsWith("/"), `${p.id} اسلش آخر`).toBe(false);
      expect(p.baseUrl).toMatch(/^https?:\/\//);
      expect(p.model.trim().length, `${p.id} مدل`).toBeGreaterThan(0);
      expect(p.label.trim()).not.toBe("");
      expect(p.quota.trim()).not.toBe("");
    }
  });

  it("شناسه‌ها یکتا و بدون تکرارند و آدرس‌ها تکراری نیستند", () => {
    const ids = AI_PROVIDER_PRESETS.map((p) => p.id);
    const urls = AI_PROVIDER_PRESETS.map((p) => p.baseUrl);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("همهٔ قالب‌ها «بدونِ کلید»اند — کاربر نباید برای کلید جایی برود", () => {
    expect(AI_PROVIDER_PRESETS.every((p) => p.keyless)).toBe(true);
    // و هیچ قالبِ کلیدداری نمانده که کاربر را دنبالِ کلید بفرستد
    expect(AI_PROVIDER_PRESETS.filter((p) => !p.keyless)).toEqual([]);
  });

  it("درگاه‌های بدونِ کلید همان آدرس‌های مستندشدهٔ سازگار با OpenAI‌اند", () => {
    expect(aiProviderPreset("pollinations")?.baseUrl).toBe("https://text.pollinations.ai/openai");
    // نامِ مدل باید همان باشد که درگاه در /v1/models اعلام می‌کند
    expect(aiProviderPreset("pollinations")?.model).toBe("openai-fast");
    expect(aiProviderPreset("ovh")?.baseUrl).toBe("https://oai.endpoints.kepler.ai.cloud.ovh.net/v1");
    expect(aiProviderPreset("ovh")?.model).toBe("gpt-oss-20b");
    // فقط Ollama قرار است http (لوکال) باشد
    const httpOnes = AI_PROVIDER_PRESETS.filter((p) => p.baseUrl.startsWith("http://")).map((p) => p.id);
    expect(httpOnes).toEqual(["ollama"]);
    expect(aiProviderPreset("nope")).toBeNull();
    expect(aiProviderPreset(undefined)).toBeNull();
  });

  it("isKeylessBaseUrl آدرس‌های قالب‌های بدونِ کلید را می‌شناسد (با اسلشِ اضافه هم)", () => {
    expect(isKeylessBaseUrl("https://text.pollinations.ai/openai")).toBe(true);
    expect(isKeylessBaseUrl("https://text.pollinations.ai/openai/")).toBe(true);
    expect(isKeylessBaseUrl("https://api.groq.com/openai/v1")).toBe(false);
    expect(isKeylessBaseUrl("")).toBe(false);
  });
});

describe("تعداد کارتِ ساخت هوشمند — دستی، بدونِ گزینه‌های آماده", () => {
  it("هر عددی در بازهٔ ۱..۶۰ پذیرفته می‌شود (نه فقط ۱۲/۲۵/۵۰)", () => {
    for (const n of [1, 3, 7, 18, 25, 33, 50, 59, AI_CARD_COUNT_MAX]) {
      expect(normalizeCardCount(n)).toBe(n);
      expect(parseCardCountInput(String(n))).toBe(n);
    }
  });

  it("عددهای خراب مهار می‌شوند (بدون NaN، بدون منفی، بدون انفجار هزینه)", () => {
    expect(normalizeCardCount(undefined)).toBe(AI_CARD_COUNT_DEFAULT);
    expect(normalizeCardCount(Number.NaN)).toBe(AI_CARD_COUNT_DEFAULT);
    expect(normalizeCardCount(0)).toBe(AI_CARD_COUNT_DEFAULT);
    expect(normalizeCardCount(-5)).toBe(AI_CARD_COUNT_DEFAULT);
    expect(normalizeCardCount("25")).toBe(25);
    expect(normalizeCardCount(3.9)).toBe(3);
    expect(normalizeCardCount(9999)).toBe(AI_CARD_COUNT_MAX);
    expect(AI_CARD_COUNT_MIN).toBe(1);
  });

  it("ورودیِ متنیِ کاربر (حتی با ارقامِ فارسی) درست خوانده می‌شود", () => {
    expect(parseCardCountInput("۳۰")).toBe(30);
    expect(parseCardCountInput(" 20 ")).toBe(20);
    expect(parseCardCountInput("")).toBe(AI_CARD_COUNT_DEFAULT); // خالی ⇒ پیش‌فرض
    expect(parseCardCountInput("abc")).toBe(AI_CARD_COUNT_DEFAULT);
    expect(parseCardCountInput("999")).toBe(AI_CARD_COUNT_MAX);
  });

  it("در UI هم فیلدِ عددیِ دستی هست (نگهبانِ رگرسیون: نه سه گزینهٔ آماده)", () => {
    const settings = readFileSync(resolve(process.cwd(), "src/components/SettingsExtras.tsx"), "utf8");
    const auto = readFileSync(resolve(process.cwd(), "src/components/AutoFlashcard.tsx"), "utf8");
    for (const [name, src] of [["SettingsExtras", settings], ["AutoFlashcard", auto]] as const) {
      expect(src, `${name}: ورودیِ عددیِ دستی`).toContain('type="number"');
      expect(src, `${name}: کیبوردِ عددی روی موبایل`).toContain('inputMode="numeric"');
      expect(src, `${name}: parse/commit دستی`).toMatch(/parseCardCountInput|normalizeCardCount/);
      // گزینه‌های از پیش تعیین‌شده نباید برگردند
      expect(src, `${name}: سه گزینهٔ آماده`).not.toContain("AI_CARD_COUNT_CHOICES");
    }
  });

  it("عددِ درخواستی به مدل هم اعلام می‌شود (پرامپت با آن هم‌خوان است)", () => {
    expect(buildCardPrompt("متن", 37)[0].content).toContain("37");
    expect(buildCardPrompt("متن", 37)[0].content).toContain("کارتِ تکراری");
    // ورودی خراب ⇒ همان پیش‌فرض در پرامپت
    expect(buildCardPrompt("متن", Number.NaN)[0].content).toContain(String(AI_CARD_COUNT_DEFAULT));
  });
});

// ===== 🧪 سنجشِ سرویس‌های بدونِ کلید =====
// درگاه‌های آزاد شلوغ می‌شوند؛ این سنجش می‌گوید همین حالا کدام‌ها جواب می‌دهند،
// با یک درخواستِ ۱۶ توکنی و بدونِ هیچ کلید و بدونِ هیچ داده‌ای از اپ.

describe("🧪 سنجشِ سلامتِ قالب‌های بدونِ کلید", () => {
  const preset = (id: string) => {
    const found = aiProviderPreset(id);
    if (!found) throw new Error(`قالبِ ${id} نیست`);
    return found;
  };

  it("قالبِ سالم: ok، زمانِ پاسخ و پیامِ فارسی", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 }),
    );
    const result = await probeProvider(preset("pollinations"), { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.ok).toBe(true);
    expect(result.detail).toContain("پاسخ داد");
    // درخواست دقیقاً به مسیرِ سازگار با OpenAI می‌رود و هیچ کلیدی نمی‌فرستد
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe("https://text.pollinations.ai/openai/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(result.preset.id).toBe("pollinations");
  });

  it("۴۲۹ یعنی سهمیه پر است (پیامِ روشن، نه خطای خام)", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("slow down", { status: 429 }));
    const result = await probeProvider(preset("kilo"), { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("۴۲۹");
  });

  it("خطای شبکه/CORS به فارسی ترجمه می‌شود", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const result = await probeProvider(preset("aihorde"), { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.ok).toBe(false);
    expect(result.detail).toMatch(/دسترس نبود|شبکه/);
  });

  it("همهٔ قالب‌ها یکی‌یکی سنجیده می‌شوند و سریع‌ترین سالم پیدا می‌شود", async () => {
    const fetchImpl = vi.fn((url: string) => {
      if (String(url).includes("kilo")) return Promise.reject(new TypeError("Failed to fetch"));
      return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 }));
    });
    const seen: string[] = [];
    const results = await probeKeylessProviders({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onResult: (result) => seen.push(result.id),
    });
    expect(results).toHaveLength(AI_PROVIDER_PRESETS.length);
    expect(seen).toHaveLength(AI_PROVIDER_PRESETS.length);
    // Ollama لوکال آخر بررسی می‌شود (سریع رد می‌شود)
    expect(seen[seen.length - 1]).toBe("ollama");
    const fastest = fastestWorkingProvider(results);
    expect(fastest).not.toBeNull();
    expect(fastest!.ok).toBe(true);
    expect(fastest!.preset.baseUrl).not.toContain("kilo");
  });

  it("و اگر هیچ‌کدام سالم نبود، سریع‌ترین «null» است (نه انتخابِ الکی)", () => {
    expect(fastestWorkingProvider([])).toBeNull();
    expect(
      fastestWorkingProvider([
        { id: "a", label: "a", emoji: "a", ok: false, ms: 10, detail: "", preset: preset("pollinations") },
      ]),
    ).toBeNull();
  });

  it("دو درگاهِ تازه‌ی بدونِ کلید (Kilo و AI Horde) با مدل و آدرسِ مستندشان قالب دارند", () => {
    expect(aiProviderPreset("kilo")?.baseUrl).toBe("https://ai-gateway.kilo.ai/api/v1");
    expect(aiProviderPreset("kilo")?.model).toBe("kilo-auto/free");
    expect(aiProviderPreset("aihorde")?.baseUrl).toBe("https://oai.aihorde.net/v1");
    expect(aiProviderPreset("aihorde")?.keyless).toBe(true);
    // GitHub Models بازنشسته شده (۲۰۲۶-۰۷-۳۰) و نباید به‌عنوان قالب برگردد
    expect(AI_PROVIDER_PRESETS.some((p) => /github|models\.github/i.test(p.baseUrl))).toBe(false);
  });
});

// ===== 🔁 زنجیرهٔ جانشین (پیش‌فرض خاموش) =====
// درگاه‌های رایگان سهمیه‌شان پر می‌شود؛ با این گزینه همان پیام به قالبِ رایگانِ
// بعدی می‌رود. عمداً خاموش است تا هیچ پیامی بی‌اجازه به سرویسِ دوم نرود.
describe("🔁 جانشینِ خودکارِ سرویس‌ها", () => {
  it("پیش‌فرض خاموش است و می‌توان روشن/خاموش کرد", () => {
    localStorage.removeItem("sp_ai_fallback");
    expect(aiFallbackEnabled()).toBe(false);
    setAiFallbackEnabled(true);
    expect(aiFallbackEnabled()).toBe(true);
    setAiFallbackEnabled(false);
    expect(aiFallbackEnabled()).toBe(false);
  });

  it("قالب‌های جانشین فقط «بدونِ کلید»اند و سرویسِ فعلی حذف می‌شود", () => {
    const list = fallbackPresets("https://text.pollinations.ai/openai");
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list.every((preset) => preset.keyless)).toBe(true);
    expect(list.some((preset) => preset.baseUrl === "https://text.pollinations.ai/openai")).toBe(false);
  });

  it("اگر خاموش باشد، خطا همان‌جا برمی‌گردد و درخواستِ دومی زده نمی‌شود", async () => {
    saveAiConfig({ baseUrl: "https://text.pollinations.ai/openai", apiKey: "", model: "openai-fast" });
    setAiFallbackEnabled(false);
    const fetchMock = vi.fn().mockResolvedValue(new Response("busy", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(requestAiChat([{ role: "user", content: "سلام" }])).rejects.toThrow(/سهمیه|۴۲۹/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("اگر روشن باشد و سرویسِ اول ۴۲۹ بدهد، همان پیام به قالبِ بدونِ کلیدِ بعدی می‌رود", async () => {
    saveAiConfig({ baseUrl: "https://text.pollinations.ai/openai", apiKey: "", model: "openai-fast" });
    setAiFallbackEnabled(true);
    const calls: string[] = [];
    const inits: (RequestInit | undefined)[] = [];
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      calls.push(String(url));
      inits.push(init);
      if (String(url).includes("pollinations")) return Promise.resolve(new Response("busy", { status: 429 }));
      return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: "از سرویسِ دوم" } }] }), { status: 200 }));
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(requestAiChat([{ role: "user", content: "سلام" }])).resolves.toBe("از سرویسِ دوم");
    expect(calls.length).toBeGreaterThan(1);
    expect(calls[1]).not.toContain("pollinations");
    // کلیدِ ناشناسِ درگاه (مثلاً AI Horde) همراهِ درخواست می‌رود
    expect(inits[1]?.headers).toBeTruthy();
    setAiFallbackEnabled(false);
    clearAiConfig();
  });

  it("کلیدِ رد‌شده دلیلِ رفتن به سرویسِ دیگر نیست (خطای تنظیماتِ کاربر)", async () => {
    saveAiConfig({ baseUrl: "https://api.groq.com/openai/v1", apiKey: "bad", model: "x" });
    setAiFallbackEnabled(true);
    const fetchMock = vi.fn().mockResolvedValue(new Response("unauthorized", { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(requestAiChat([{ role: "user", content: "سلام" }])).rejects.toThrow(/کلید/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    setAiFallbackEnabled(false);
    clearAiConfig();
  });
});

// ===== 🧮 سقفِ طولِ پاسخ =====
describe("🧮 سقفِ طولِ پاسخ (اختیاری)", () => {
  it("پیش‌فرض هیچ max_tokens نمی‌فرستد و با تعیینِ سقف در بدنهٔ درخواست می‌آید", async () => {
    saveAiConfig({ baseUrl: "https://ai.example/v1", apiKey: "k", model: "m" });
    setAiFallbackEnabled(false);
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
        return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: "باشه" } }] }), { status: 200 }));
      }),
    );

    setAiMaxTokens(null);
    expect(aiMaxTokens()).toBeNull();
    await requestAiChat([{ role: "user", content: "سلام" }]);
    expect(bodies[0]).not.toHaveProperty("max_tokens");

    setAiMaxTokens(512);
    expect(aiMaxTokens()).toBe(512);
    await requestAiChat([{ role: "user", content: "سلام" }]);
    expect(bodies[1].max_tokens).toBe(512);

    // مقدارِ بی‌معنی نادیده گرفته می‌شود
    localStorage.setItem("sp_ai_max_tokens", "999999");
    expect(aiMaxTokens()).toBeNull();
    setAiMaxTokens(null);
    clearAiConfig();
  });
});
