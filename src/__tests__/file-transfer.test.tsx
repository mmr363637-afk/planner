// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import FileTransferBox from "../components/FileTransferBox";
import { StoreProvider, ToastProvider, useStore } from "../store";
import { EMPTY_STATE } from "../lib/stateIO";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Probe() {
  const { state } = useStore();
  return <div data-testid="probe">{state.subjects.map((s) => s.name).join(",")}</div>;
}

function Harness() {
  return (
    <ToastProvider>
      <StoreProvider>
        <FileTransferBox />
        <Probe />
      </StoreProvider>
    </ToastProvider>
  );
}

function seedOld() {
  localStorage.clear();
  localStorage.setItem(
    "study-planner-v1",
    JSON.stringify({
      ...EMPTY_STATE,
      subjects: [{ id: "s-old", name: "درس قدیمی", color: "#00f", priority: "low", createdAt: 1 }],
      topics: [],
      settings: { ...EMPTY_STATE.settings, onboarded: true },
    }),
  );
}

const FILE_TEXT = JSON.stringify({
  version: 1,
  exportedAt: "2026-12-28T10:00:00.000Z",
  data: {
    subjects: [{ id: "s1", name: "درس از فایل", color: "#f00", priority: "high", createdAt: 1 }],
    topics: [{
      id: "t1", subjectId: "s1", name: "مبحث فایل", volume: 1, estimatedMinutes: 60,
      priority: "high", difficulty: 2, status: "learning", createdAt: 1,
    }],
    sessions: [],
  },
});

async function renderReady() {
  const utils = render(<Harness />);
  // StoreProvider تا آماده‌شدن هیدریشن، در حال بارگذاری نشان می‌دهد
  await screen.findByRole("button", { name: /دانلود فایل داده‌ها/ });
  expect((await screen.findByTestId("probe")).textContent).toContain("درس قدیمی");
  return utils;
}

function pickFile(container: HTMLElement, name: string, text: string) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  expect(input).toBeTruthy();
  fireEvent.change(input!, {
    target: { files: [new File([text], name, { type: "application/json" })] },
  });
  return input!;
}

describe("انتقال دستی با فایل (دانلود ← اعمال ← پاک‌شدن ارجاع فایل)", () => {
  beforeEach(seedOld);

  it("فایل معتبر: پیش‌نمایش با شمارش‌ها، اعمال روی دادهٔ محلی، و کنارگذاشته‌شدن فایل", async () => {
    const { container } = await renderReady();

    const input = pickFile(container, "study-planner-backup-2026-12-28.json", FILE_TEXT);

    // پیش‌نمایش قبل از اعمال: هم محتوای فایل، هم دادهٔ فعلی دیده می‌شود
    expect(await screen.findByText(/فایل انتخاب‌شده آمادهٔ اعمال است/)).toBeTruthy();
    expect(screen.getByText(/داخل فایل: ۱ درس/)).toBeTruthy();
    expect(screen.getByText(/داده‌های فعلی این دستگاه:/)).toBeTruthy();
    // انتخاب از ورودی صفر شده است (ارجاعی به فایل در ورودی نمی‌ماند)
    expect(input.value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "✅ اعمال این فایل" }));

    expect(await screen.findByText(/فایل اعمال شد/)).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("probe").textContent).toContain("درس از فایل"));
    // بعد از اعمال، پیش‌نمایش و در نتیجه خودِ دادهٔ فایل هم کنار گذاشته شده‌اند
    expect(screen.queryByText(/فایل انتخاب‌شده آمادهٔ اعمال است/)).toBeNull();
  });

  it("فایل نامعتبر رد می‌شود و داده‌های فعلی دست نمی‌خورند", async () => {
    const { container } = await renderReady();
    pickFile(container, "broken.json", "{این json نیست");
    expect(await screen.findByText(/این فایل معتبر نیست/)).toBeTruthy();
    expect(screen.getByTestId("probe").textContent).toContain("درس قدیمی");
    expect(screen.queryByText(/فایل انتخاب‌شده آمادهٔ اعمال است/)).toBeNull();
  });

  it("انصراف از پیش‌نمایش، هیچ تغییری ایجاد نمی‌کند", async () => {
    const { container } = await renderReady();
    pickFile(container, "data.json", FILE_TEXT);
    expect(await screen.findByText(/فایل انتخاب‌شده آمادهٔ اعمال است/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "انصراف" }));
    expect(screen.queryByText(/فایل انتخاب‌شده آمادهٔ اعمال است/)).toBeNull();
    expect(screen.getByTestId("probe").textContent).toContain("درس قدیمی");
  });

  it("دانلود فایل داده‌ها یک Blob از خروجیِ کامل وضعیت می‌سازد", async () => {
    const seenBlobs: Blob[] = [];
    const createObjectURL = vi.fn((blob: Blob) => {
      seenBlobs.push(blob);
      return "blob:fake-url";
    });
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    await renderReady();
    fireEvent.click(screen.getByRole("button", { name: /دانلود فایل داده‌ها/ }));

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(seenBlobs[0]).toBeInstanceOf(Blob);
    expect(clickSpy).toHaveBeenCalled();
    expect(await screen.findByText(/فایل داده‌ها دانلود شد/)).toBeTruthy();
  });
});
