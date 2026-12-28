// ===== انتقال دستی داده با فایل (بدون سرور) =====
// وقتی سرور همگام‌سازی (Supabase/Drive) در دسترس نیست — مثلاً دامنه‌ها فیلترند یا
// شبکه سال‌ها طول می‌کشد — کاربر روی یک دستگاه «دانلود فایل داده‌ها» می‌زند، فایل را
// می‌برد دستگاه دیگر و آن‌جا «اعمال فایل دانلودشده» را می‌زند. این مسیر کاملاً آفلاین
// است و هیچ درخواستی به سرور نمی‌زند؛ اعمال روی وضعیت محلی انجام می‌شود و همگام‌سازی
// ابری (اگر وصل باشد) طبق قانونِ CAS بعدی خودش انجام می‌شود.

import type { AppState } from "../types";
import { parseStateText } from "./stateIO";

/** سقف حجم فایل انتقال (همان سقفِ بازیابیِ تنظیمات) */
export const TRANSFER_MAX_BYTES = 20 * 1024 * 1024;

export interface TransferCounts {
  subjects: number;
  topics: number;
  sessions: number;
  tasks: number;
  flashcards: number;
}

/** شمارش‌های نمایشی برای پیش‌نمایش قبل از اعمال — روی خودِ وضعیتِ پارس‌شده */
export function transferCounts(state: AppState): TransferCounts {
  return {
    subjects: state.subjects.length,
    topics: state.topics.length,
    sessions: state.sessions.length,
    tasks: state.tasks.length,
    flashcards: state.flashcards.length,
  };
}

export interface ParsedTransferFile {
  state: AppState;
  /** تاریخ تهیهٔ فایل از روکشِ خروجیِ اپ ({exportedAt}) — برای فایل خام null */
  exportedAt: string | null;
  counts: TransferCounts;
}

/**
 * پارس و اعتبارسنجیِ متنِ فایل انتقال:
 * - خروجیِ اپ: { version, exportedAt, data: AppState }
 * - یا خودِ وضعیت به‌صورت خام (سازگار با فایل‌های قدیمی/دستی)
 * هر متنِ نامعتبر null می‌دهد تا UI بتواند بدون دست‌زدن به داده‌های فعلی خطا نشان دهد.
 */
export function parseTransferFile(text: string): ParsedTransferFile | null {
  try {
    const parsed = JSON.parse(text) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const raw = (parsed.data ?? parsed) as Partial<AppState> | null;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (!Array.isArray(raw.subjects) || !Array.isArray(raw.topics)) return null;
    const state = parseStateText(JSON.stringify(raw));
    if (!state) return null;
    const exp = (parsed as { exportedAt?: unknown }).exportedAt;
    const exportedAt =
      typeof exp === "string" && !Number.isNaN(Date.parse(exp)) ? exp : null;
    return { state, exportedAt, counts: transferCounts(state) };
  } catch {
    return null;
  }
}
