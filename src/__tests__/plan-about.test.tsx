// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, configure, fireEvent, render, screen } from "@testing-library/react";
import { openTab } from "./openTab";
configure({ asyncUtilTimeout: 10000 });
afterEach(cleanup);
import App from "../App";
import { ABOUT_DEVELOPER_TEXT } from "../pages/Plan";

describe("Plan page › درباره سازنده", () => {
  it("shows the developer credit on every plan sub-tab", async () => {
    localStorage.clear();
    render(<App />);

    await openTab(/📅برنامه/);
    expect(await screen.findByText("درباره سازنده")).toBeTruthy();
    expect(screen.getByText(ABOUT_DEVELOPER_TEXT)).toBeTruthy();

    // «دروس»
    fireEvent.click(screen.getByText("دروس"));
    expect(screen.getByText(ABOUT_DEVELOPER_TEXT)).toBeTruthy();

    // «برنامه‌ها»
    fireEvent.click(screen.getByText("برنامه‌ها"));
    expect(screen.getByText(ABOUT_DEVELOPER_TEXT)).toBeTruthy();
  });

  // 🐛→✅ قبلاً ردیفِ زیرتب‌ها (روز من/تقویم/برنامه‌ها/…) و «دربارهٔ سازنده» بدون
  // no-print بودند؛ موقع چاپ «روز من» همین‌ها هم در فایل PDF ظاهر می‌شدند.
  it("sub-tab navigation and developer credit are hidden from print output", async () => {
    localStorage.clear();
    const { container } = render(<App />);
    await openTab(/📅برنامه/);
    const subTabNav = screen.getByText("🌤️ روز من").closest(".no-print");
    expect(subTabNav).toBeTruthy();
    const creditSection = screen.getByText(ABOUT_DEVELOPER_TEXT).closest("section.no-print");
    expect(creditSection).toBeTruthy();
    expect(container).toBeTruthy();
  });
});
