// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, configure, fireEvent, render, screen } from "@testing-library/react";
import { openTab } from "./openTab";
import App from "../App";

afterEach(cleanup);
configure({ asyncUtilTimeout: 10000 });

describe("برنامه هوشمند (سرتاسری)", () => {
  it("با ویزارد هوشمند برنامه می‌سازد و تسک‌ها نوع‌دار می‌شوند", async () => {
    localStorage.clear();
    render(<App />);

    // آنبوردینگ: قالب کنکور، کتابخانه می‌سازد
    fireEvent.click(await screen.findByText("بعدی"));
    fireEvent.click(screen.getByText("بعدی"));
    fireEvent.click(screen.getByText("🚀 بساز و شروع کن"));
    fireEvent.click(screen.getByText("فعلاً خودم می‌گردم"));
    // تور اولین استفاده بفراصت بعد از آنبوردینگ می‌آید — کاربر واقعی هم ردش می‌کند
    fireEvent.click(await screen.findByText(/رد کردن/)); // lazy chunk

    // رفتن به برنامه‌ها و باز کردن ویزارد هوشمند
    await openTab(/📅برنامه/);
    fireEvent.click(await screen.findByText("برنامه‌ها"));
    fireEvent.click(await screen.findByText("✨ ساخت برنامه هوشمند"));

    // قدم ۱: هدف و زمان در دسترس
    fireEvent.change(screen.getByPlaceholderText("مثلاً جمع‌بندی قلب برای امتحان ارتقا"), { target: { value: "تست هوشمند" } });
    fireEvent.click(screen.getByText("زمان آزادم در همه‌ی روزها یکسان نیست"));
    const dailySliders = document.querySelectorAll<HTMLInputElement>('input[type="range"]');
    fireEvent.change(dailySliders[1], { target: { value: "180" } }); // شنبه، جدا از زمان پایه
    fireEvent.click(screen.getByText("بعدی"));

    // قدم ۲: انتخاب درس
    fireEvent.click(screen.getByText("زیست‌شناسی"));
    expect(screen.getByText(/مجموع:/)).toBeTruthy();
    fireEvent.click(screen.getByText("بعدی"));

    // قدم ۳: پرسش‌های سبک مطالعه
    fireEvent.click(screen.getByText("یک درس · تمرکز"));
    fireEvent.click(screen.getByText("بیشتر · سه مرور"));
    fireEvent.click(screen.getByText("بعدی"));

    // قدم ۴: پیش‌نمایش هوشمند با توضیح «چرا»
    expect(screen.getByText("🧠 چرا این‌طور چیده شد؟")).toBeTruthy();
    // دکمه‌ی فوتر مودال (دکمه‌ی هم‌نامِ پس‌زمینه هم در DOM هست)
    const smartBtns = screen.getAllByText("✨ ساخت برنامه هوشمند");
    fireEvent.click(smartBtns[smartBtns.length - 1]);

    // بررسی ذخیره‌سازی
    const saved = JSON.parse(localStorage.getItem("study-planner-v1")!);
    expect(saved.plans.length).toBe(1);
    expect(saved.plans[0].goal).toBe("تست هوشمند");
    expect(saved.plans[0].smart).toBeTruthy();
    expect(saved.plans[0].smart.maxSubjectsPerDay).toBe(1);
    expect(saved.plans[0].smart.maxSessionMinutes).toBe(45);
    expect(saved.plans[0].smart.reviewGaps).toEqual([1, 3, 7]);
    expect(saved.plans[0].smart.dailyMinutesByWeekday[6]).toBe(180);
    expect(saved.plans[0].smartNotes.length).toBeGreaterThan(0);
    expect(Array.isArray(saved.plans[0].smartDayReasons)).toBe(true);
    const tasks = saved.tasks.filter((t: { planId: string }) => t.planId === saved.plans[0].id);
    expect(tasks.length).toBeGreaterThan(5);
    // همه‌ی تسک‌ها نوع و برچسب دارند
    expect(tasks.every((t: { kind: string; label: string }) => t.kind && t.label)).toBe(true);
    const kinds = new Set(tasks.map((t: { kind: string }) => t.kind));
    expect(kinds.has("learn")).toBe(true);
    expect(kinds.has("test")).toBe(true); // زیست تست‌محور است
    expect(kinds.has("review")).toBe(true); // مرور خودکار
    // مدل درس روی خودِ درس هم ذخیره شده
    expect(saved.subjects.find((s: { name: string }) => s.name === "زیست‌شناسی").approach).toBe("qbank");
  });
});
