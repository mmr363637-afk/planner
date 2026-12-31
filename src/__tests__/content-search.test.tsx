// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ContentSearch from "../components/ContentSearch";
import { StoreProvider } from "../store";
import { clearLibraryCaches } from "../lib/libraryRepo";
import { clearLibraryCache } from "../lib/lessonLibrary";

const MANIFEST = {
  version: "cs-1",
  updatedAt: "2026-12-01",
  counts: { subjects: 1, lessons: 2, minutes: 90 },
  subjects: [
    { key: "cardio", name: "قلب و عروق", count: 2, minutes: 90, appSubjectKeys: ["cardio"] },
  ],
  lessons: [
    { id: "cardio/as", subject: "cardio", title: "تنگی آئورت", path: "cardio/as.html", minutes: 58, sections: 10, words: 8000, flashcards: 40, tables: 4, mcq: 20, appSubjectKeys: ["cardio"] },
    { id: "cardio/mi", subject: "cardio", title: "سندرم کرونری حاد", path: "cardio/mi.html", minutes: 32, sections: 8, words: 6000, flashcards: 30, tables: 3, mcq: 15, appSubjectKeys: ["cardio"] },
  ],
};

const PAGES: Record<string, string> = {
  "cardio/as.html": `<html><body><nav>منوی مخزن</nav><article><h2>درمان</h2><p>در تنگی شدیدِ علامت‌دار، جایگزینی دریچه با SAVR یا TAVR انجام می‌شود.</p></article></body></html>`,
  "cardio/mi.html": `<html><body><article><h2>اقدامات اولیه</h2><p>در سندرم کرونری حاد، آسپرین و آنژیوگرافی فوری.</p></article></body></html>`,
};

function routedFetch() {
  return vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("manifest.json")) return Promise.resolve(new Response(JSON.stringify(MANIFEST), { status: 200 }));
    const key = url.split("/").slice(-2).join("/");
    const html = PAGES[key];
    return Promise.resolve(html ? new Response(html, { status: 200 }) : new Response("", { status: 404 }));
  });
}

const renderSearch = (initialQuery = "") =>
  render(
    <StoreProvider>
      <ContentSearch open onClose={() => {}} initialQuery={initialQuery} />
    </StoreProvider>,
  );

beforeEach(() => {
  clearLibraryCaches();
  clearLibraryCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  clearLibraryCaches();
  clearLibraryCache();
});

describe("🔎 جست‌وجوی سراسری در محتوا", () => {
  it("با تایپ، درسنامه‌های نزدیکِ عنوان را بی‌درنگ نشان می‌دهد و تا زدنِ دکمه هیچ صفحه‌ای را نمی‌خواند", async () => {
    const fetchMock = routedFetch();
    vi.stubGlobal("fetch", fetchMock);
    renderSearch();
    await screen.findByLabelText("عبارتِ جست‌وجو در محتوا");
    fireEvent.change(screen.getByLabelText("عبارتِ جست‌وجو در محتوا"), { target: { value: "تنگی آئورت" } });
    expect(await screen.findByText("تنگی آئورت")).toBeTruthy();
    // فقط مانیفست خواسته شده؛ هیچ HTML درسنامه‌ای
    const htmlCalls = fetchMock.mock.calls.filter((call) => String(call[0]).endsWith(".html"));
    expect(htmlCalls).toHaveLength(0);
  });

  it("با «جست‌وجوی عمیق» در متن می‌گردد، بخش و بریدهٔ متن را با لینکِ همان درسنامه می‌دهد", async () => {
    vi.stubGlobal("fetch", routedFetch());
    renderSearch("جایگزینی دریچه");
    // عنوانِ نزدیکی نیست ⇒ لایهٔ عمیق، کتابخانه را دسته‌به‌دسته می‌گردد
    const deepButton = await screen.findByRole("button", { name: /در متنِ/ });
    fireEvent.click(deepButton);
    expect(await screen.findByText(/در متنِ درسنامه‌ها/)).toBeTruthy();
    expect(screen.getByText("درمان")).toBeTruthy();
    // بریدهٔ متن با عبارتِ برجسته‌شده
    const marks = document.querySelectorAll("mark");
    expect(marks.length).toBeGreaterThan(0);
    const link = screen.getAllByRole("link").find((anchor) => anchor.getAttribute("href")?.endsWith("cardio/as.html"));
    expect(link).toBeTruthy();
  });

  it("اگر در متن پیدا نشد، پیامِ روشن می‌دهد نه صفحهٔ خالی", async () => {
    vi.stubGlobal("fetch", routedFetch());
    // «آئورت» در عنوانِ درسنامه هست ولی در متنِ همان صفحه نه ⇒ باید صادقانه بگوید
    renderSearch("آئورت");
    fireEvent.click(await screen.findByRole("button", { name: /در متنِ/ }));
    expect(await screen.findByText(/در متنِ درسنامه‌ها پیدا نشد/)).toBeTruthy();
  });

  it("آفلاین: مانیفست در دسترس نیست، پیامِ صادقانه می‌دهد و پنجره نمی‌شکند", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    renderSearch("تنگی");
    expect(await screen.findByText(/فهرستِ کتابخانه در دسترس نیست/)).toBeTruthy();
    // دکمهٔ عمیق اصلاً نمی‌آید (فهرستی برای خواندن نیست)
    await waitFor(() => expect(screen.queryByRole("button", { name: /در متنِ/ })).toBeNull());
  });

  it("از هر نتیجه می‌توان ابزارهای همان درسنامه را باز کرد", async () => {
    vi.stubGlobal("fetch", routedFetch());
    renderSearch("تنگی آئورت");
    fireEvent.click((await screen.findAllByTitle("کارت، آزمون، پادکست و پرسش از همین درسنامه"))[0]);
    expect(await screen.findByText(/ابزارهای درسنامه: تنگی آئورت/)).toBeTruthy();
  });
});
