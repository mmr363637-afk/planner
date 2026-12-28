// ===== پنل مدیریت (بخش سرور با RLS + RPC) =====
// همه‌ی عملیات فقط برای کاربری با role='admin' در جدول profiles جواب می‌دهند؛
// امنیت واقعی روی سرور است (RLS)، نه مخفی‌کردن دکمه‌ها در اپ. کلید service_role
// هرگز وارد اپ نمی‌شود.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlannerProfile } from "./plannerAuth";
import { formatPhone, normalizePhone } from "./plannerAuth";

export interface DiscountCode {
  id: string;
  code: string;
  discountPercent: number;
  durationDays: number;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  active: boolean;
  note: string | null;
  createdAt: string | null;
}

export interface DiscountRedemption {
  id: string;
  code: string | null;
  userId: string;
  redeemedAt: string | null;
}

const CODE_ERRORS: Record<string, string> = {
  admin_only: "فقط ادمین می‌تواند این کار را انجام دهد.",
  cannot_ban_self: "نمی‌توانی خودت را مسدود کنی.",
  cannot_change_own_role: "نقش خودت را نمی‌توانی تغییر بدهی.",
  last_admin: "این آخرین ادمین است و قابل تنزل نیست.",
  user_not_found: "کاربر پیدا نشد.",
  invalid_role: "نقش معتبر نیست.",
  account_banned: "حساب تو مسدود شده است.",
};

function faAdminError(error: { message?: string; code?: string } | null, fallback: string): string {
  if (!error?.message) return fallback;
  const key = Object.keys(CODE_ERRORS).find((k) => error.message!.includes(k));
  if (key) return CODE_ERRORS[key];
  if (/does not exist|42P01|PGRST205|42703/i.test(`${error.code ?? ""} ${error.message}`))
    return "جدول‌های مدیریت هنوز روی سرور ساخته نشده‌اند؛ فایل supabase/planner-auth.sql را یک بار اجرا کن.";
  if (/duplicate|23505/i.test(`${error.code ?? ""} ${error.message}`)) return "این کد تخفیف قبلاً ساخته شده است.";
  if (/permission denied|42501/i.test(`${error.code ?? ""} ${error.message}`)) return "دسترسی ادمین نداری؛ نقش حسابت را در جدول profiles بررسی کن.";
  return error.message;
}

type ProfileRow = {
  user_id: string;
  phone_norm: string | null;
  display_name: string | null;
  role: string | null;
  plan: string | null;
  premium_until: string | null;
  banned_at: string | null;
  ban_reason: string | null;
  created_at: string | null;
};

function rowToProfile(r: ProfileRow): PlannerProfile {
  return {
    userId: r.user_id,
    phoneNorm: r.phone_norm,
    displayName: (r.display_name ?? "").trim() || "کاربر برنامه‌ریز",
    role: r.role === "admin" ? "admin" : "user",
    plan: r.plan === "premium" ? "premium" : "free",
    premiumUntil: r.premium_until,
    bannedAt: r.banned_at,
    banReason: r.ban_reason,
    createdAt: r.created_at,
  };
}

const PROFILE_COLS = "user_id, phone_norm, display_name, role, plan, premium_until, banned_at, ban_reason, created_at";

/** فهرست کاربران برای پنل مدیریت — جستجو روی شماره یا نام نمایشی */
export async function listPlannerUsers(sb: SupabaseClient, search = "", limit = 200): Promise<PlannerProfile[]> {
  let query = sb.from("profiles").select(PROFILE_COLS).order("created_at", { ascending: false }).limit(limit);
  const q = search.trim();
  if (q) {
    const safe = q.replace(/[%_,()]/g, "").trim();
    if (safe) {
      const phone = normalizePhone(safe);
      const parts: string[] = [];
      if (phone) parts.push(`phone_norm.ilike.%${phone}%`);
      parts.push(`display_name.ilike.%${safe}%`);
      query = query.or(parts.join(","));
    }
  }
  const { data, error } = await query;
  if (error) throw new Error(faAdminError(error, "خواندن فهرست کاربران ناموفق بود."));
  return ((data ?? []) as ProfileRow[]).map(rowToProfile);
}

export async function setUserBan(sb: SupabaseClient, userId: string, reason: string | null): Promise<void> {
  const { error } = await sb.rpc("admin_set_user_ban", {
    p_user_id: userId,
    p_reason: reason && reason.trim() ? reason.trim().slice(0, 200) : null,
  });
  if (error) throw new Error(faAdminError(error, "تغییر وضعیت بن ناموفق بود."));
}

export async function setUserRole(sb: SupabaseClient, userId: string, role: "user" | "admin"): Promise<void> {
  const { error } = await sb.rpc("admin_set_user_role", { p_user_id: userId, p_role: role });
  if (error) throw new Error(faAdminError(error, "تغییر نقش ناموفق بود."));
}

// ---------- کدهای تخفیف ----------

type DiscountRow = {
  id: string;
  code: string;
  discount_percent: number;
  duration_days: number;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  active: boolean;
  note: string | null;
  created_at: string | null;
};

function rowToDiscount(r: DiscountRow): DiscountCode {
  return {
    id: r.id,
    code: r.code,
    discountPercent: r.discount_percent,
    durationDays: r.duration_days,
    maxUses: r.max_uses,
    usedCount: r.used_count,
    expiresAt: r.expires_at,
    active: r.active,
    note: r.note,
    createdAt: r.created_at,
  };
}

export async function listDiscountCodes(sb: SupabaseClient, limit = 200): Promise<DiscountCode[]> {
  const { data, error } = await sb
    .from("discount_codes")
    .select("id, code, discount_percent, duration_days, max_uses, used_count, expires_at, active, note, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(faAdminError(error, "خواندن کدهای تخفیف ناموفق بود."));
  return ((data ?? []) as DiscountRow[]).map(rowToDiscount);
}

export interface NewDiscountCode {
  code?: string;
  discountPercent: number;
  durationDays: number;
  maxUses?: number | null;
  expiresAt?: string | null;
  note?: string | null;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateDiscountCode(prefix = "PLN"): string {
  let tail = "";
  const bytes = new Uint8Array(6);
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  for (const b of bytes) tail += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return `${prefix}-${tail}`;
}

export async function createDiscountCode(sb: SupabaseClient, input: NewDiscountCode): Promise<DiscountCode> {
  const percent = Math.trunc(input.discountPercent);
  if (!(percent >= 1 && percent <= 100)) throw new Error("درصد تخفیف باید بین ۱ تا ۱۰۰ باشد.");
  const days = Math.trunc(input.durationDays);
  if (!(days >= 1 && days <= 3650)) throw new Error("مدت اشتراک باید بین ۱ تا ۳۶۵۰ روز باشد.");
  const code = (input.code?.trim().toUpperCase() || generateDiscountCode()).replace(/\s+/g, "-");
  if (!/^[A-Z0-9-]{3,32}$/.test(code)) throw new Error("کد فقط می‌تواند حرف انگلیسی، رقم و خط تیره باشد (۳ تا ۳۲ نویسه).");
  const { data: userData } = await sb.auth.getSession();
  const createdBy = userData.session?.user.id ?? null;
  const { data, error } = await sb
    .from("discount_codes")
    .insert({
      code,
      discount_percent: percent,
      duration_days: days,
      max_uses: input.maxUses && input.maxUses > 0 ? Math.trunc(input.maxUses) : null,
      expires_at: input.expiresAt || null,
      note: input.note?.trim().slice(0, 200) || null,
      created_by: createdBy,
    })
    .select("id, code, discount_percent, duration_days, max_uses, used_count, expires_at, active, note, created_at")
    .maybeSingle();
  if (error) throw new Error(faAdminError(error, "ساخت کد تخفیف ناموفق بود."));
  if (!data) throw new Error("ساخت کد تخفیف ناموفق بود؛ دوباره کوشش کن.");
  return rowToDiscount(data as DiscountRow);
}

export async function setDiscountActive(sb: SupabaseClient, id: string, active: boolean): Promise<void> {
  const { error } = await sb.from("discount_codes").update({ active }).eq("id", id);
  if (error) throw new Error(faAdminError(error, "تغییر وضعیت کد ناموفق بود."));
}

export async function listDiscountRedemptions(sb: SupabaseClient, limit = 200): Promise<DiscountRedemption[]> {
  const { data, error } = await sb
    .from("discount_redemptions")
    .select("id, user_id, redeemed_at, discount_codes(code)")
    .order("redeemed_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(faAdminError(error, "خواندن مصرف کدها ناموفق بود."));
  return ((data ?? []) as unknown as {
    id: string; user_id: string; redeemed_at: string | null;
    discount_codes?: { code?: string } | { code?: string }[] | null;
  }[]).map((r) => {
    const rel = Array.isArray(r.discount_codes) ? r.discount_codes[0] : r.discount_codes;
    return { id: r.id, code: rel?.code ?? null, userId: r.user_id, redeemedAt: r.redeemed_at };
  });
}

export function maskPhoneForAdmin(phoneNorm: string | null): string {
  if (!phoneNorm) return "بدون شماره";
  return formatPhone(phoneNorm);
}
