import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  aggregateDailySeconds,
  aggregateTopicSeconds,
  formatPhone,
  isAccountGateBlocked,
  isPremiumActive,
  normalizePhone,
  phoneOfUser,
  phoneToEmail,
  signInWithPhone,
  getAccountSnapshot,
  initPlannerAccount,
} from "../plannerAuth";
import type { StudySession } from "../../types";

describe("normalizePhone", () => {
  it("accepts plain, Persian-digit and spaced formats", () => {
    expect(normalizePhone("09123456789")).toBe("09123456789");
    expect(normalizePhone("۰۹۱۲۳۴۵۶۷۸۹")).toBe("09123456789");
    expect(normalizePhone("0912 345 6789")).toBe("09123456789");
    expect(normalizePhone("٠٩١٢٣٤٥٦٧٨٩")).toBe("09123456789");
  });

  it("normalizes international prefixes to the Iranian mobile form", () => {
    expect(normalizePhone("+989123456789")).toBe("09123456789");
    expect(normalizePhone("00989123456789")).toBe("09123456789");
    expect(normalizePhone("989123456789")).toBe("09123456789");
    expect(normalizePhone("9123456789")).toBe("09123456789");
  });

  it("rejects landlines and wrong lengths", () => {
    expect(normalizePhone("02123456789")).toBeNull();
    expect(normalizePhone("0912345678")).toBeNull();
    expect(normalizePhone("091234567890")).toBeNull();
    expect(normalizePhone("hello")).toBeNull();
    expect(normalizePhone("")).toBeNull();
  });
});

describe("phone email mapping (hidden from the user)", () => {
  it("builds the synthetic email", () => {
    expect(phoneToEmail("09123456789")).toBe("09123456789@phone.planner.app");
  });

  it("detects phone accounts from metadata or synthetic email", () => {
    const byMeta = { id: "1", user_metadata: { phone_norm: "۰۹۱۲۳۴۵۶۷۸۹" } } as unknown as User;
    const byEmail = { id: "2", email: "09129876543@phone.planner.app", user_metadata: {} } as unknown as User;
    const anon = { id: "3", is_anonymous: true, user_metadata: {} } as unknown as User;
    const umsa = { id: "4", email: "someone@example.com", user_metadata: {} } as unknown as User;
    expect(phoneOfUser(byMeta)).toBe("09123456789");
    expect(phoneOfUser(byEmail)).toBe("09129876543");
    expect(phoneOfUser(anon)).toBeNull();
    expect(phoneOfUser(umsa)).toBeNull();
    expect(phoneOfUser(null)).toBeNull();
  });

  it("formats for display without changing digits", () => {
    expect(formatPhone("09123456789")).toBe("0912 345 6789");
  });
});

describe("signInWithPhone with a fake client", () => {
  it("maps the phone to the synthetic email and rejects invalid input before any network call", async () => {
    const signInWithPassword = vi.fn(async () => ({
      data: { user: { id: "u1", email: "09123456789@phone.planner.app", user_metadata: { phone_norm: "09123456789", display_name: "مهدی" } }, session: {} },
      error: null,
    }));
    const getSession = vi.fn(async () => ({ data: { session: null } }));
    const sb = {
      auth: { signInWithPassword, getSession, onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }) },
      from: () => ({
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        }),
        insert: () => ({
          select: () => ({
            maybeSingle: async () => ({
              data: {
                user_id: "u1", phone_norm: "09123456789", display_name: "مهدی",
                role: "user", plan: "free", premium_until: null, banned_at: null, ban_reason: null, created_at: null,
              },
              error: null,
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const ok = await signInWithPhone(sb, "۰۹۱۲ ۳۴۵ ۶۷۸۹", "secret6");
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "09123456789@phone.planner.app",
      password: "secret6",
    });
    expect(ok.phoneNorm).toBe("09123456789");

    signInWithPassword.mockClear();
    await expect(signInWithPhone(sb, "123", "secret6")).rejects.toThrow(/شماره تلفن معتبر نیست/);
    expect(signInWithPassword).not.toHaveBeenCalled();
  });
});

describe("ورود روی شبکه‌ی کند هنگ نمی‌کند (نشست فوری، پروفایل پس‌زمینه)", () => {
  const phoneUser = {
    id: "u-phone",
    email: "09123456789@phone.planner.app",
    user_metadata: { phone_norm: "09123456789", display_name: "مهدی" },
  } as unknown as User;

  function fakeSb(maybeSingle: () => Promise<unknown>) {
    return {
      auth: {
        getSession: async () => ({ data: { session: { user: phoneUser } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
      },
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle }) }),
        insert: () => ({ select: () => ({ maybeSingle }) }),
      }),
    } as unknown as SupabaseClient;
  }

  const flush = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };

  it("حتی وقتی پروفایلِ سرور هیچ‌وقت جواب نمی‌دهد، وضعیت «واردشده» فوری ست می‌شود", async () => {
    const sb = fakeSb(() => new Promise(() => undefined));
    initPlannerAccount(sb);
    await flush();
    const snap = getAccountSnapshot();
    expect(snap.status).toBe("phone");
    expect(snap.userId).toBe("u-phone");
    expect(snap.phoneNorm).toBe("09123456789");
    expect(snap.displayName).toBe("مهدی");
  });

  it("خطای خامِ Failed to fetch به پیامِ فارسیِ شبکه تبدیل می‌شود", async () => {
    const sb = {
      auth: {
        signInWithPassword: async () => ({
          data: { user: null, session: null },
          error: { message: "Failed to fetch", code: "fetch_error" },
        }),
        getSession: async () => ({ data: { session: null } }),
      },
      from: () => {
        throw new Error("from() نباید صدا زده شود");
      },
    } as unknown as SupabaseClient;
    await expect(signInWithPhone(sb, "09123456789", "secret6")).rejects.toThrow(/اتصال به سرور برقرار نشد/);
  });
});

function session(partial: Partial<StudySession>): StudySession {
  return {
    id: "s",
    topicId: null,
    startedAt: Date.UTC(2026, 11, 20, 8),
    endedAt: Date.UTC(2026, 11, 20, 9),
    durationMinutes: 60,
    rating: null,
    mode: "free",
    date: "2026-12-20",
    ...partial,
  } as StudySession;
}

describe("aggregateDailySeconds", () => {
  it("sums minutes per day and caps a day at 86400 seconds", () => {
    const now = new Date("2026-12-28T12:00:00Z");
    const rows = aggregateDailySeconds(
      [
        session({ id: "a", durationMinutes: 30 }),
        session({ id: "b", durationMinutes: 45 }),
        session({ id: "c", durationMinutes: 2000, date: "2026-12-21" }),
        session({ id: "d", durationMinutes: 10, date: "2020-01-01" }),
      ],
      now,
    );
    expect(rows).toContainEqual({ day: "2026-12-20", seconds: 4500 });
    expect(rows).toContainEqual({ day: "2026-12-21", seconds: 86400 });
    expect(rows.some((r) => r.day === "2020-01-01")).toBe(false);
  });
});

describe("isAccountGateBlocked (قفل امکانات ویژه)", () => {
  it("blocks guests and legacy anonymous accounts only", () => {
    expect(isAccountGateBlocked("guest")).toBe(true);
    expect(isAccountGateBlocked("anon")).toBe(true);
    expect(isAccountGateBlocked("phone")).toBe(false);
    expect(isAccountGateBlocked("unknown")).toBe(false);
  });
});

describe("aggregateTopicSeconds", () => {
  it("sums study seconds per topic, skips topic-less sessions, sorts descending", () => {
    const rows = aggregateTopicSeconds([
      session({ id: "a", topicId: "t-surgery", durationMinutes: 40 }),
      session({ id: "b", topicId: "t-surgery", durationMinutes: 20 }),
      session({ id: "c", topicId: "t-cardio", durationMinutes: 90 }),
      session({ id: "d", topicId: null, durationMinutes: 600 }),
    ]);
    expect(rows).toEqual([
      { topicKey: "t-cardio", seconds: 5400 },
      { topicKey: "t-surgery", seconds: 3600 },
    ]);
  });
});

describe("isPremiumActive", () => {
  it("honors premium_until expiry", () => {
    const now = Date.parse("2026-12-28T00:00:00Z");
    expect(isPremiumActive({ plan: "premium", premiumUntil: "2027-01-01T00:00:00Z" }, now)).toBe(true);
    expect(isPremiumActive({ plan: "premium", premiumUntil: "2026-01-01T00:00:00Z" }, now)).toBe(false);
    expect(isPremiumActive({ plan: "premium", premiumUntil: null }, now)).toBe(true);
    expect(isPremiumActive({ plan: "free", premiumUntil: null }, now)).toBe(false);
  });
});
