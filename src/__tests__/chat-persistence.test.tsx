// @vitest-environment jsdom
// 💾 چت‌ها باید بسته‌شدن/رفرش را دوام بیاورند (نیازِ نسخهٔ آفلاین)، ولی نه در AppState
// و نه در بکاپ/سینک. خاموش‌کردنِ تیک هم باید داده را پاک کند.
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AiAssistantDialog from "../components/AiAssistantDialog";
import { StoreProvider, ToastProvider } from "../store";
import { clearAiConfig, saveAiConfig } from "../lib/ai";
import { CHAT_STORE_KEY, loadChats, setChatPersistenceEnabled } from "../lib/chatStore";
import { APP_VERSION } from "../lib/appVersion";
import { LATEST_CHANGELOG_VERSION } from "../lib/changelog";
import { NavContext, type NavApi, type NavState } from "../nav";

function seed() {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(
    "study-planner-v1",
    JSON.stringify({
      subjects: [{ id: "s1", name: "قلب", color: "#ef4444", priority: "high", createdAt: 0 }],
      topics: [],
      tasks: [],
      settings: {
        onboarded: true,
        tourSeen: true,
        lastSeenVersion: APP_VERSION,
        lastSeenChangelogVersion: LATEST_CHANGELOG_VERSION,
        notifications: { enabled: false },
        autoBackup: { enabled: false },
      },
    }),
  );
  saveAiConfig({ baseUrl: "https://ai.example/v1", apiKey: "k", model: "m" });
}

const ANSWER = "📚 پاسخِ آزمایشی: با ۲۵ دقیقه تمرینِ تمرکز شروع کن.";

function Harness() {
  const [nav, setNav] = useState<NavState>({ tab: "home", planSub: "calendar", calendarDate: null });
  const go: NavApi["go"] = (tab, options) => setNav((current) => ({ ...current, tab, planSub: options?.planSub ?? current.planSub }));
  return (
    <ToastProvider>
      <StoreProvider>
        <NavContext.Provider value={{ ...nav, go }}>
          <AiAssistantDialog open onClose={() => {}} />
        </NavContext.Provider>
      </StoreProvider>
    </ToastProvider>
  );
}

async function ask(text: string) {
  const box = await screen.findByLabelText("سؤال از دستیار");
  fireEvent.change(box, { target: { value: text } });
  fireEvent.click(screen.getByText("ارسال به دستیار"));
  await waitFor(() => expect(screen.getByText(new RegExp(text))).toBeTruthy());
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: ANSWER } }] }), { status: 200 }))),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  clearAiConfig();
  setChatPersistenceEnabled(true);
  localStorage.clear();
});

describe("💾 دوامِ گفت‌وگوی دستیار", () => {
  it("پس از بستن و بازکردنِ دوباره، گفت‌وگو همان‌جا هست و در AppState ذخیره نشده", async () => {
    seed();
    const first = render(<Harness />);
    await ask("سؤالِ یکتای آزمایشی ۹۸۷");
    expect(await screen.findByText(new RegExp(ANSWER.trim().slice(0, 20)))).toBeTruthy();
    expect(loadChats().home.length).toBeGreaterThanOrEqual(2);

    // بستنِ کامل (مثل بستنِ اپ) و بازکردنِ دوباره
    first.unmount();
    render(<Harness />);
    await waitFor(() => expect(screen.getAllByText(/سؤالِ یکتای آزمایشی ۹۸۷/).length).toBeGreaterThan(0));
    expect(screen.getAllByText(new RegExp(ANSWER.trim().slice(0, 20))).length).toBeGreaterThan(0);

    // کلیدِ جدا از دادهٔ درسی ⇒ در بکاپ/سینک نمی‌رود
    const appState = localStorage.getItem("study-planner-v1") ?? "";
    expect(appState).not.toContain("سؤالِ یکتای آزمایشی ۹۸۷");
    expect(localStorage.getItem(CHAT_STORE_KEY)).toContain("سؤالِ یکتای آزمایشی ۹۸۷");
  });

  it("برداشتنِ تیکِ ذخیره، گفت‌وگوهای ذخیره‌شده را پاک می‌کند و دیگر چیزی نمی‌نویسد", async () => {
    seed();
    render(<Harness />);
    await ask("سؤالِ اول");
    expect(localStorage.getItem(CHAT_STORE_KEY)).toBeTruthy();

    fireEvent.click(screen.getByLabelText(/ذخیرهٔ گفت‌وگو روی همین دستگاه/));
    await waitFor(() => expect(localStorage.getItem(CHAT_STORE_KEY)).toBeNull());

    await ask("سؤالِ دوم");
    expect(localStorage.getItem(CHAT_STORE_KEY)).toBeNull();
    expect(loadChats()).toEqual({});
  });
});
