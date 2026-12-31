// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ContentCoverageCard from "../components/ContentCoverageCard";
import { StoreProvider } from "../store";
import { clearLibraryCaches } from "../lib/libraryRepo";
import { APP_VERSION } from "../lib/appVersion";
import { LATEST_CHANGELOG_VERSION } from "../lib/changelog";

const MANIFEST = {
  version: "cov-1",
  updatedAt: "2026-12-01",
  counts: { subjects: 1, lessons: 2, minutes: 100 },
  subjects: [{ key: "cardio", name: "قلب و عروق", nameEn: "Cardiology", count: 2, minutes: 100, appSubjectKeys: ["cardio"] }],
  lessons: [
    { id: "cardio/as", subject: "cardio", title: "تنگی آئورت", path: "cardio/as.html", minutes: 58, appSubjectKeys: ["cardio"], sections: 10, words: 8000, flashcards: 40, tables: 4, mcq: 20 },
    { id: "cardio/mi", subject: "cardio", title: "سکتهٔ قلبی و سندرم کرونری حاد", path: "cardio/mi.html", minutes: 42, appSubjectKeys: ["cardio"], sections: 8, words: 6000, flashcards: 30, tables: 3, mcq: 15 },
  ],
};

function seed() {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(
    "study-planner-v1",
    JSON.stringify({
      subjects: [
        { id: "s1", name: "قلب", color: "#ef4444", priority: "high", createdAt: 0, sampleId: "cardio" },
        { id: "s2", name: "ریه", color: "#3b82f6", priority: "medium", createdAt: 0 },
      ],
      topics: [
        { id: "t1", subjectId: "s1", name: "تنگی آئورت", volume: 1, estimatedMinutes: 60, priority: "high", difficulty: 3, status: "learning", createdAt: 0 },
        { id: "t2", subjectId: "s1", name: "سندرم کرونری حاد", volume: 1, estimatedMinutes: 60, priority: "high", difficulty: 3, status: "learning", createdAt: 0 },
        { id: "t3", subjectId: "s2", name: "آسم و COPD", volume: 1, estimatedMinutes: 60, priority: "medium", difficulty: 2, status: "new", createdAt: 0 },
      ],
      tasks: [],
      settings: { onboarded: true, tourSeen: true, lastSeenVersion: APP_VERSION, lastSeenChangelogVersion: LATEST_CHANGELOG_VERSION, notifications: { enabled: false }, autoBackup: { enabled: false } },
    }),
  );
}

beforeEach(() => {
  seed();
  clearLibraryCaches();
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  clearLibraryCaches();
});

const renderCard = () =>
  render(
    <StoreProvider>
      <ContentCoverageCard />
    </StoreProvider>,
  );

describe("🗺 پوششِ محتوا (آفلاین)", () => {
  it("درسنامه‌های مخزن را با مبحث‌های خودِ اپ مقایسه می‌کند", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(MANIFEST), { status: 200 })));
    renderCard();
    expect(await screen.findByText(/پوششِ محتوا/)).toBeTruthy();
    // ۲ درسنامه در مخزن
    expect(screen.getByText("درسنامه در مخزن").nextSibling?.textContent).toBe("۲");
    // مبحثِ آسم درسنامهٔ نزدیک ندارد → هشدارِ درسِ بی‌درسنامه
    expect(screen.getByText(/در مخزنِ محتوا درسنامه‌ای تعریف نشده/).textContent).toContain("ریه");
  });

  it("در جزئیات، هر درس و مبحثِ بی‌درسنامه را جدا نشان می‌دهد", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(MANIFEST), { status: 200 })));
    renderCard();
    fireEvent.click(await screen.findByText("دیدنِ جزئیات به‌تفکیکِ درس"));
    expect(await screen.findByText("آسم و COPD (ریه)")).toBeTruthy();
    // درسِ قلب: ۲ درسنامه با زمانِ محتوا، و شمارشِ مبحث‌های پوشش‌داده‌شده
    expect(screen.getByText(/۲ درسنامه · /).textContent).toBeTruthy();
    expect(screen.getAllByText(/مبحث درسنامهٔ نزدیک دارد/).length).toBeGreaterThan(0);
    expect(screen.getByText("بدونِ درسنامه")).toBeTruthy();
  });

  it("بدونِ مخزن (آفلاین) کارت ساکت پنهان می‌شود و اپ خطا نمی‌دهد", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const { container } = renderCard();
    await waitFor(() => expect(container.textContent).toBe(""));
  });

  it("هیچ درخواستی به سرویسِ هوش مصنوعی نمی‌فرستد", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(MANIFEST), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    renderCard();
    await screen.findByText(/پوششِ محتوا/);
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls.every((url) => url.endsWith("manifest.json"))).toBe(true);
  });
});
