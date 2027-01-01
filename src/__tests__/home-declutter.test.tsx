// @vitest-environment jsdom
// صفحهٔ اصلی سبک‌تر است: ثبت فوق‌سریع، چالش هفتگی (گروه مطالعه) و کارتِ
// «محتوای آمادهٔ مطالعه» از خانه حذف شده‌اند. این تست همان را قفل می‌کند.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "../App";
import { STORAGE_KEY } from "../lib/persist";
import { APP_VERSION } from "../lib/appVersion";
import { clearLibraryCache } from "../lib/lessonLibrary";

const LONG = { timeout: 25_000 };

function seed(homeLayout?: unknown[]) {
  localStorage.clear();
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      subjects: [],
      topics: [],
      flashcards: [],
      settings: { onboarded: true, lastSeenVersion: APP_VERSION, lastSeenChangelogVersion: APP_VERSION, ...(homeLayout ? { homeLayout } : {}) },
    }),
  );
}

beforeEach(() => {
  clearLibraryCache();
  globalThis.fetch = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }) as unknown as Response) as typeof fetch;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openHome() {
  render(<App />);
  const dismiss = screen.queryByRole("button", { name: "بزن بریم! 🚀" });
  if (dismiss) fireEvent.click(dismiss);
  await screen.findByText("کارهای امروز", undefined, LONG);
}

describe("صفحهٔ اصلی بدون شلوغی", () => {
  it("ثبت فوق‌سریع، چالش هفتگی و محتوای آماده روی خانه نیستند", async () => {
    seed();
    await openHome();
    expect(screen.queryByText("⚡ ثبت فوق‌سریع")).toBeNull();
    expect(screen.queryByText(/گروه و چالش هفتگی/)).toBeNull();
    expect(screen.queryByText("محتوای آمادهٔ مطالعه")).toBeNull();
    expect(screen.queryByTestId("home-content-library")).toBeNull();
    expect(screen.queryByRole("button", { name: "🏥 بانکِ سؤال" })).toBeNull();
    expect(screen.queryByRole("button", { name: "📖 درسنامه‌ها" })).toBeNull();
  });

  it("چیدمانِ قدیمیِ ذخیره‌شده با کارتِ حذف‌شده، خطا نمی‌دهد", async () => {
    seed([{ id: "contentLibrary", visible: true }, { id: "tasks", visible: true }]);
    await openHome();
    expect(screen.queryByTestId("home-content-library")).toBeNull();
  });
});
