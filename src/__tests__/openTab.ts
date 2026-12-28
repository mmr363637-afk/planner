// هلپرِ ناوبریِ تست‌ها: بخش‌های اصلی داخل منوی ☰ بالای صفحه‌اند (نوار پایین در ۱٫۳۲٫۲ حذف شد).
// کلیک روی دکمه‌ی «همهٔ امکانات» منو را باز می‌کند و آیتمِ بخش بلافاصله ناوبری می‌کند؛
// await اختیاری است و فقط برای خواناییِ سایت‌ها نگه داشته شده.
import { fireEvent, screen, within } from "@testing-library/react";

export async function openTab(name: RegExp): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: "همهٔ امکانات" }));
  const menu = screen.getByRole("dialog", { name: /همهٔ امکانات/ });
  fireEvent.click(within(menu).getByRole("button", { name }));
}
