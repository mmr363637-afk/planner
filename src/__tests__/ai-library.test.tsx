// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "../App";
import AiAssistant, { AiAssistantFab, AiAssistantTrigger } from "../components/AiAssistant";
import { saveAiConfig } from "../lib/ai";
import { clearLibraryGroundingCache } from "../lib/aiLibrary";
import { APP_VERSION } from "../lib/appVersion";
import { LATEST_CHANGELOG_VERSION } from "../lib/changelog";
import { todayKey } from "../lib/jalali";
import { readUsage } from "../lib/usage";
import { NavContext, type NavApi, type NavState } from "../nav";
import { StoreProvider, ToastProvider } from "../store";

// ---------- دنیای آزمایش: مخزنِ DATA شبیه‌سازی می‌شود ----------

const LESSON_URL = "cardio/aortic-stenosis.html";

const MANIFEST = {
  version: "lib-test-1",
  updatedAt: "2026-12-01",
  counts: { subjects: 1, lessons: 1, minutes: 58 },
  subjects: [{ key: "cardio", name: "قلب و عروق", nameEn: "Cardiology", count: 1, minutes: 58 }],
  lessons: [
    {
      id: "cardio/aortic-stenosis",
      subject: "cardio",
      title: "آستنوز آئورت (Aortic Stenosis)",
      path: LESSON_URL,
      minutes: 58,
      sections: 14,
      words: 9000,
      flashcards: 60,
      tables: 6,
      mcq: 30,
    },
  ],
};

const LESSON_HTML = `<html><body>
  <nav>منوی مخزن</nav>
  <article><h2>علائم بالینی تنگی آئورت</h2><p>تریاد کلاسیک تنگی آئورت: سنکوپ، آنژین و دیسپنه.</p></article>
  <article><h2>مدیریت</h2><p>تنگی شدید علامت‌دار ⇒ جایگزینی دریچه.</p></article>
</body></html>`;

const ANSWER = "بر اساس [منبع ۱] تریاد کلاسیک شامل سنکوپ، آنژین و دیسپنه است.";

const chatOk = (text = ANSWER) => new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 });
const manifestOk = () => new Response(JSON.stringify(MANIFEST), { status: 200 });
const lessonOk = () => new Response(LESSON_HTML, { status: 200 });

function seed() {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("study-planner-v1", JSON.stringify({
    subjects: [{ id: "s1", name: "قلب", color: "#f00", priority: "high", createdAt: 0 }],
    topics: [{ id: "t1", subjectId: "s1", name: "نوار قلب", volume: 1, estimatedMinutes: 60, priority: "high", difficulty: 2, status: "learning", createdAt: 0 }],
    tasks: [{ id: "task", topicId: "t1", date: todayKey(), plannedMinutes: 60, doneMinutes: 15, status: "pending", order: 0, priority: "high" }],
    settings: { onboarded: true, tourSeen: true, lastSeenVersion: APP_VERSION, lastSeenChangelogVersion: LATEST_CHANGELOG_VERSION, notifications: { enabled: false }, autoBackup: { enabled: false } },
  }));
  saveAiConfig({ baseUrl: "https://ai.example/v1", apiKey: "private-key", model: "study-model" });
}

/** مسیرِ درخواست‌ها را از هم جدا می‌کند: مانیفست / درسنامه / گفت‌وگو */
function routedFetch() {
  return vi.fn().mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("manifest.json")) return Promise.resolve(manifestOk());
    if (url.endsWith(".html")) return Promise.resolve(lessonOk());
    return Promise.resolve(chatOk());
  });
}

function Harness({ withTrigger = true }: { withTrigger?: boolean }) {
  const [nav, setNav] = useState<NavState>({ tab: "home", planSub: "calendar", calendarDate: null });
  const go: NavApi["go"] = (tab, options) => setNav((current) => ({ tab, planSub: options?.planSub ?? current.planSub, calendarDate: options?.date ?? null }));
  return (
    <ToastProvider><StoreProvider><NavContext.Provider value={{ ...nav, go }}>
      {withTrigger && <AiAssistantTrigger />}
      <AiAssistantFab />
      <AiAssistant />
    </NavContext.Provider></StoreProvider></ToastProvider>
  );
}

async function ask(text: string) {
  fireEvent.click(screen.getByRole("button", { name: "دستیار هوشمند" }));
  const input = await screen.findByLabelText("سؤال از دستیار");
  fireEvent.change(input, { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "ارسال به دستیار" }));
}

beforeEach(() => {
  seed();
  clearLibraryGroundingCache();
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  clearLibraryGroundingCache();
});

describe("دستیار + کتابخانهٔ درسنامه‌های ریپوی DATA", () => {
  it("پرسشِ درسی، اول درسنامهٔ مرتبط را می‌گیرد و پاسخ با «📚 منبع» می‌آید", async () => {
    const fetchMock = routedFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(<Harness />);
    await ask("علائم تنگی آئورت چیست؟");

    const reply = await screen.findByText(ANSWER);
    expect(reply).toBeTruthy();

    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls[0]).toMatch(/manifest\.json$/);
    expect(urls[1]).toContain(LESSON_URL);
    expect(urls[2]).toContain("/chat/completions");

    // زمینهٔ واقعیِ درسنامه در همان درخواستِ مدل رفته است
    const body = JSON.parse(fetchMock.mock.calls[2][1].body as string);
    const prompt = JSON.stringify(body.messages);
    expect(prompt).toContain("زمینهٔ کتابخانه");
    expect(prompt).toContain("تریاد کلاسیک");
    expect(prompt).toContain("آستنوز آئورت");
    // و همان سؤال هم دست‌نخورده رسیده
    expect(body.messages.at(-1).content).toContain("علائم تنگی آئورت چیست؟");

    // منابعِ کتابخانه زیرِ پاسخ، به همان درسنامه لینک می‌دهند
    expect(screen.getByText("📚 از کتابخانهٔ درسنامه‌ها (ریپوی DATA)")).toBeTruthy();
    const link = screen.getByRole("link", { name: "آستنوز آئورت (Aortic Stenosis)" }) as HTMLAnchorElement;
    expect(link.href).toContain(LESSON_URL);
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noopener");
    expect(screen.getByText("قلب و عروق", { exact: false })).toBeTruthy();

    // شمارنده‌های محلی: هم گفت‌وگو، هم پاسخِ دارای منبع
    await waitFor(() => expect(readUsage().ai_assistant.count).toBe(1));
    expect(readUsage().ai_library.count).toBe(1);
  });

  it("پرسشِ برنامه‌ریزی هیچ صفحه‌ای از مخزن نمی‌گیرد و صادقانه می‌گوید چیزی پیدا نشد", async () => {
    const fetchMock = routedFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(<Harness />);
    await ask("امروز از کجا شروع کنم؟");

    await waitFor(() => expect(readUsage().ai_assistant.count).toBe(1));
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.endsWith(".html"))).toBe(false);
    const body = JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string);
    expect(JSON.stringify(body.messages)).not.toContain("زمینهٔ کتابخانه");
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.queryByText("📚 از کتابخانهٔ درسنامه‌ها (ریپوی DATA)")).toBeNull();
  });

  it("با خاموش‌کردنِ سوئیچ، حتی مانیفست هم گرفته نمی‌شود", async () => {
    localStorage.setItem("sp_ai_library_grounding", "0");
    clearLibraryGroundingCache();
    const fetchMock = routedFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(<Harness />);
    await ask("علائم تنگی آئورت چیست؟");
    await screen.findByText(ANSWER);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/chat/completions");
  });

  it("اگر مخزن در دسترس نباشد، پاسخ مثل قبل می‌آید و خطا نشان داده نمی‌شود", async () => {
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("manifest.json")) return Promise.reject(new TypeError("Failed to fetch"));
      return Promise.resolve(chatOk());
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<Harness />);
    await ask("علائم تنگی آئورت چیست؟");
    await screen.findByText(ANSWER);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("کتابخانه");
  });
});

describe("دکمهٔ شناورِ دستیار (پایین-چپ)", () => {
  it("جدا از آیکونِ سربرگ است، گفت‌وگو را باز می‌کند و در تنظیمات پنهان می‌شود", async () => {
    vi.stubGlobal("fetch", routedFetch());
    render(<App />);

    const fab = screen.getByRole("button", { name: "گفت‌وگو با دستیار هوشمند" });
    expect(fab.className).toContain("fixed");
    expect(fab.className).toContain("left-4");
    expect(fab.className).toContain("w-14");
    // ارتفاعِ شناور از safe-area هم فاصله می‌گیرد (نوار خانهٔ آیفون)
    expect(fab.getAttribute("style") ?? "").toContain("safe-area-inset-bottom");
    expect(fab.dataset.connected).toBe("true");
    // آیکونِ سربرگ سرِ جایش است و دو دکمهٔ متفاوت‌اند
    expect(screen.getByRole("button", { name: "دستیار هوشمند" })).toBeTruthy();

    fireEvent.click(fab);
    expect(await screen.findByRole("dialog", { name: "🤖 دستیار هوشمند" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "بستن" }));

    fireEvent.click(screen.getByTitle("تنظیمات"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "گفت‌وگو با دستیار هوشمند" })).toBeNull());
    expect(screen.getByRole("button", { name: "دستیار هوشمند" })).toBeTruthy();
  });

  it("اتصالِ قطع را هم نشان می‌دهد و همچنان راهنمای اتصال را باز می‌کند", async () => {
    localStorage.removeItem("sp_ai_config");
    const fetchMock = routedFetch();
    vi.stubGlobal("fetch", fetchMock);
    render(<Harness withTrigger={false} />);
    const fab = screen.getByRole("button", { name: "گفت‌وگو با دستیار هوشمند" });
    expect(fab.dataset.connected).toBe("false");
    fireEvent.click(fab);
    expect(await screen.findByRole("button", { name: "رفتن به تنظیمات دستیار" })).toBeTruthy();
    // باز کردن پنجره هیچ درخواستی نمی‌فرستد (نه به سرویس، نه به مخزن)
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
