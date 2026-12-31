// @vitest-environment jsdom
// 🧾 خلاصهٔ یک درسنامهٔ مشخص — هم در ابزارهای درسنامه (با ذخیره در یادداشتِ مبحث)
// و هم در گفت‌وگوی دستیار (کاربر اسمِ درسنامه را انتخاب می‌کند و خلاصه را همان‌جا می‌بیند).
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AiAssistantDialog from "../components/AiAssistantDialog";
import LessonAiTools from "../components/LessonAiTools";
import { StoreProvider, ToastProvider } from "../store";
import { clearAiConfig, saveAiConfig } from "../lib/ai";
import { clearLibraryGroundingCache } from "../lib/aiLibrary";
import { clearLibraryCache } from "../lib/lessonLibrary";
import { clearLibraryCaches } from "../lib/libraryRepo";
import { APP_VERSION } from "../lib/appVersion";
import { LATEST_CHANGELOG_VERSION } from "../lib/changelog";
import { NavContext, type NavApi, type NavState } from "../nav";
import type { LessonMeta } from "../types";

const LESSON: LessonMeta = {
  id: "cardio/as",
  subject: "cardio",
  title: "تنگی آئورت",
  path: "cardio/as.html",
  minutes: 45,
  sections: 3,
  words: 900,
  flashcards: 20,
  tables: 1,
  mcq: 8,
  appSubjectKeys: ["cardio"],
};

const MANIFEST = {
  version: "sum-1",
  updatedAt: "2026-12-31",
  counts: { subjects: 1, lessons: 1, minutes: 45 },
  subjects: [{ key: "cardio", name: "قلب و عروق", count: 1, minutes: 45, appSubjectKeys: ["cardio"] }],
  lessons: [LESSON],
};

const LESSON_HTML = `<html><body><nav>منو</nav><article><h2>علائم</h2><p>تریاد تنگی آئورت: سنکوپ، آنژین و تنگی نفس.</p></article><article><h2>درمان</h2><p>جایگزینی دریچه با SAVR یا TAVR.</p></article></body></html>`;

const SUMMARY = "• تریاد: سنکوپ، آنژین، تنگی نفس\n• درمانِ تنگی شدید: جایگزینی دریچه (SAVR/TAVR)";

function routedFetch() {
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("manifest.json")) return Promise.resolve(new Response(JSON.stringify(MANIFEST), { status: 200 }));
    if (url.endsWith(".html")) return Promise.resolve(new Response(LESSON_HTML, { status: 200 }));
    return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: SUMMARY } }] }), { status: 200 }));
  });
}

function seed() {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(
    "study-planner-v1",
    JSON.stringify({
      subjects: [{ id: "s1", name: "قلب", color: "#ef4444", priority: "high", createdAt: 0 }],
      topics: [{ id: "t1", subjectId: "s1", name: "تنگی آئورت", volume: 1, estimatedMinutes: 60, priority: "high", difficulty: 3, status: "learning", createdAt: 0 }],
      tasks: [],
      settings: { onboarded: true, tourSeen: true, lastSeenVersion: APP_VERSION, lastSeenChangelogVersion: LATEST_CHANGELOG_VERSION, notifications: { enabled: false }, autoBackup: { enabled: false } },
    }),
  );
  saveAiConfig({ baseUrl: "https://ai.example/v1", apiKey: "k", model: "m" });
}

const topicNote = () => {
  const raw = localStorage.getItem("study-planner-v1");
  const topics = (JSON.parse(raw ?? "{}") as { topics?: { id: string; description?: string }[] }).topics ?? [];
  return topics.find((topic) => topic.id === "t1")?.description ?? "";
};

beforeEach(() => {
  clearLibraryCaches();
  clearLibraryCache();
  clearLibraryGroundingCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  clearAiConfig();
});

describe("🧾 خلاصهٔ درسنامه در ابزارهای درسنامه", () => {
  it("خلاصه می‌سازد و با یک دکمه در یادداشتِ مبحث می‌نشیند", async () => {
    seed();
    vi.stubGlobal("fetch", routedFetch());
    render(
      <ToastProvider>
        <StoreProvider>
          <LessonAiTools lesson={LESSON} topicId="t1" topicName="تنگی آئورت" initialTool="summary" onClose={() => {}} />
        </StoreProvider>
      </ToastProvider>,
    );
    fireEvent.click(await screen.findByText("🧾 خلاصهٔ امتحان‌محورِ این درسنامه"));
    expect(await screen.findByText(/تریاد: سنکوپ، آنژین، تنگی نفس/)).toBeTruthy();
    fireEvent.click(screen.getByText(/افزودن به یادداشتِ/));
    await waitFor(() => expect(topicNote()).toContain("تریاد"));
    expect(topicNote()).toContain("خلاصهٔ درسنامه (تنگی آئورت)");
  });

  it("خلاصهٔ بلندِ ۶۰ خطی کامل می‌آید، شمارشِ خط را نشان می‌دهد و تمامش در یادداشت می‌نشیند", async () => {
    seed();
    const longSummary = Array.from({ length: 60 }, (_, index) => `• نکتهٔ ${index + 1}: جزئیاتِ همان متن`).join("\n");
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("manifest.json")) return Promise.resolve(new Response(JSON.stringify(MANIFEST), { status: 200 }));
        if (url.endsWith(".html")) return Promise.resolve(new Response(LESSON_HTML, { status: 200 }));
        return Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: longSummary } }] }), { status: 200 }));
      }),
    );
    render(
      <ToastProvider>
        <StoreProvider>
          <LessonAiTools lesson={LESSON} topicId="t1" topicName="تنگی آئورت" initialTool="summary" onClose={() => {}} />
        </StoreProvider>
      </ToastProvider>,
    );
    fireEvent.click(await screen.findByText("🧾 خلاصهٔ امتحان‌محورِ این درسنامه"));
    expect(await screen.findByText(/نکتهٔ 60/)).toBeTruthy();
    expect(screen.getByText("۶۰ خط")).toBeTruthy();
    fireEvent.click(screen.getByText(/افزودن به یادداشتِ/));
    await waitFor(() => expect(topicNote()).toContain("نکتهٔ 60"));
    // هیچ خطی جا نیفتاده
    expect(topicNote().split("\n").filter((line) => line.includes("نکتهٔ")).length).toBe(60);
  });

  it("بدونِ مبحث، دکمهٔ ذخیره نمایش داده نمی‌شود و فقط متن می‌مانَد", async () => {
    seed();
    vi.stubGlobal("fetch", routedFetch());
    render(
      <ToastProvider>
        <StoreProvider>
          <LessonAiTools lesson={LESSON} initialTool="summary" onClose={() => {}} />
        </StoreProvider>
      </ToastProvider>,
    );
    fireEvent.click(await screen.findByText("🧾 خلاصهٔ امتحان‌محورِ این درسنامه"));
    expect(await screen.findByText(/درمانِ تنگی شدید/)).toBeTruthy();
    expect(screen.queryByText(/افزودن به یادداشتِ/)).toBeNull();
    expect(screen.getByText(/برای ذخیره در یادداشت/)).toBeTruthy();
  });
});

describe("🧾 خلاصهٔ درسنامهٔ مشخص در گفت‌وگوی دستیار", () => {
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

  it("کاربر اسمِ درسنامه را می‌نویسد، انتخاب می‌کند و خلاصه با منبعِ همان درسنامه می‌آید", async () => {
    seed();
    vi.stubGlobal("fetch", routedFetch());
    render(<Harness />);
    fireEvent.click(await screen.findByText(/خلاصهٔ یک درسنامهٔ مشخص/));
    fireEvent.change(screen.getByLabelText("نامِ درسنامه برای خلاصه"), { target: { value: "تنگی آئورت" } });
    fireEvent.click(await screen.findByText(/📄 تنگی آئورت/));
    expect(await screen.findByText(/تریاد: سنکوپ، آنژین، تنگی نفس/)).toBeTruthy();
    expect(screen.getByText(/از کتابخانهٔ درسنامه‌ها/)).toBeTruthy();
    expect(screen.getByText("تنگی آئورت")).toBeTruthy();
  });

  it("اگر فهرستِ کتابخانه نیاید، پیامِ صادقانه می‌دهد نه خطا", async () => {
    seed();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).endsWith("manifest.json")
          ? Promise.reject(new Error("offline"))
          : Promise.resolve(new Response("{}", { status: 200 })),
      ),
    );
    render(<Harness />);
    fireEvent.click(await screen.findByText(/خلاصهٔ یک درسنامهٔ مشخص/));
    fireEvent.change(screen.getByLabelText("نامِ درسنامه برای خلاصه"), { target: { value: "تنگی" } });
    expect(await screen.findByText(/فهرستِ کتابخانه در دسترس نیست/)).toBeTruthy();
  });
});
