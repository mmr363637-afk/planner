// ===== حساب کاربری با شماره تلفن (بدون ایمیل، بدون کد تأیید) =====
// امکانات پایه‌ی اپ بدون ورود آزادند؛ حساب تلفنی برای سینک ابری روی حساب،
// رتبه‌بندی مطالعه و امکانات پولی آینده (کد تخفیف) لازم است.
//
// پشت صحنه: Supabase Auth به یک شناسه‌ی ایمیلی نیاز دارد؛ برای هر شماره یک
// ایمیل مصنوعی ساخته می‌شود: 09123456789@phone.planner.app
// رمز عبور فقط روی سرور (هشِ خودِ Supabase) نگهداری می‌شود و روی دستگاه هیچ
// رمزی ذخیره نمی‌شود. تأیید ایمیل روی پروژه خاموش است (autoconfirm) پس نه
// کد می‌آید و نه هزینه‌ی پیامک دارد. ورود هرگز داده‌ی محلی را پاک یا جایگزین
// نمی‌کند؛ اتصال داده‌ی این دستگاه به حساب جداگانه و با دکمه انجام می‌شود.
//
// مهاجرت دیتابیس: supabase/planner-auth.sql (جدول profiles + توابع RPC).

import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { StudySession } from "../types";
import { toDateKey } from "./jalali";

export const PHONE_EMAIL_DOMAIN = "phone.planner.app";

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** تبدیل ارقام فارسی/عربی و حذف فاصله‌ها؛ خروجی نرمال: 09xxxxxxxxx یا null */
export function normalizePhone(raw: string): string | null {
  let s = String(raw ?? "");
  s = s.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)));
  s = s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
  s = s.replace(/[\s\-()]/g, "");
  if (s.startsWith("+98")) s = "0" + s.slice(3);
  else if (s.startsWith("0098")) s = "0" + s.slice(4);
  else if (s.startsWith("98") && s.length === 12) s = "0" + s.slice(2);
  else if (s.length === 10 && s.startsWith("9")) s = "0" + s;
  return /^09\d{9}$/.test(s) ? s : null;
}

export function isValidPhone(raw: string): boolean {
  return normalizePhone(raw) !== null;
}

/** ایمیل مصنوعیِ پشت صحنه — کاربر هرگز این را نمی‌بیند */
export function phoneToEmail(phoneNorm: string): string {
  return `${phoneNorm}@${PHONE_EMAIL_DOMAIN}`;
}

/** آیا این کاربرِ Auth یک حساب تلفنیِ planner است؟ (ایمیل مصنوعی یا متادیتای phone_norm) */
export function phoneOfUser(user: User | null | undefined): string | null {
  if (!user) return null;
  const metaPhone = typeof user.user_metadata?.phone_norm === "string" ? user.user_metadata.phone_norm : "";
  if (metaPhone && isValidPhone(metaPhone)) return normalizePhone(metaPhone);
  const email = (user.email ?? "").toLowerCase();
  if (email.endsWith(`@${PHONE_EMAIL_DOMAIN}`)) {
    const prefix = email.split("@")[0];
    return isValidPhone(prefix) ? normalizePhone(prefix) : null;
  }
  return null;
}

/** نمایش خوانای شماره: 0912 345 6789 */
export function formatPhone(phoneNorm: string): string {
  const p = normalizePhone(phoneNorm) ?? phoneNorm;
  return p.replace(/^(\d{4})(\d{3})(\d{4})$/, "$1 $2 $3");
}

export interface PlannerProfile {
  userId: string;
  phoneNorm: string | null;
  displayName: string;
  role: "user" | "admin";
  plan: "free" | "premium";
  premiumUntil: string | null;
  bannedAt: string | null;
  banReason: string | null;
  createdAt: string | null;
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

// ---------- خطاهای فارسی ----------

/** پیام یکپارچه‌ی قطع شبکه — عیناً در ensureMyProfile برای تشخیص «تلاش دوباره نکن» استفاده می‌شود */
const NETWORK_FA =
  "اتصال به سرور برقرار نشد؛ اینترنت (یا فیلترشکن) را بررسی کن و دوباره تلاش کن. داده‌های محلی‌ات امن‌اند و پاک نمی‌شوند.";

function isNetworkText(m: string): boolean {
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|terminated|timeout|timed\s?out|operation was aborted|aborterror/i.test(m);
}

function faError(error: { message?: string; code?: string } | null, fallback: string): string {
  if (!error?.message) return fallback;
  const m = error.message;
  if (isNetworkText(m)) return NETWORK_FA;
  if (/account_banned/i.test(m)) return "این حساب مسدود شده است؛ برای راهنمایی با پشتیبانی در تماس باش.";
  if (/already.*(registered|exists)|user.*exists/i.test(m)) return "این شماره قبلاً ثبت‌نام کرده است؛ وارد شو.";
  if (/invalid login credentials|invalid email or password/i.test(m)) return "شماره یا رمز عبور درست نیست.";
  if (/email rate limit|rate limit/i.test(m)) return "تلاش‌های زیادی انجام شد؛ چند دقیقه بعد دوباره کوشش کن.";
  if (/password.*(short|weak|at least)|weak password/i.test(m)) return "رمز عبور خیلی کوتاه است؛ دست‌کم ۶ نویسه بگذار (بهتر: ۸ نویسه یا بیشتر).";
  if (/invalid phone|phone.*invalid/i.test(m)) return "شماره تلفن معتبر نیست.";
  if (/not.*found|user_not_found/i.test(m)) return "کاربر پیدا نشد.";
  if (/does not exist|42P01|PGRST205|42703/i.test(m))
    return "جدول‌های حساب هنوز روی سرور ساخته نشده‌اند؛ فایل supabase/planner-auth.sql را یک بار در SQL Editor اجرا کن.";
  return m;
}

const CODE_ERRORS: Record<string, string> = {
  invalid_code: "این کد تخفیف معتبر نیست.",
  code_expired: "مهلت این کد تخفیف تمام شده است.",
  code_exhausted: "ظرفیت این کد تخفیف تکمیل شده است.",
  already_redeemed: "این کد را قبلاً استفاده کرده‌ای.",
  admin_only: "فقط ادمین می‌تواند این کار را انجام دهد.",
  cannot_ban_self: "نمی‌توانی خودت را مسدود کنی.",
  cannot_change_own_role: "نقش خودت را نمی‌توانی تغییر بدهی.",
  last_admin: "این آخرین ادمین است و قابل تنزل نیست.",
  user_not_found: "کاربر پیدا نشد.",
  invalid_role: "نقش معتبر نیست.",
  account_banned: "این حساب مسدود شده است؛ امکانات ابری و پولی قفل‌اند.",
  not_authenticated: "نشست تو منقضی شده؛ دوباره وارد شو.",
};

// ---------- ثبت‌نام / ورود ----------

export interface AuthOk {
  userId: string;
  phoneNorm: string;
  displayName: string;
}

function validateCredentials(phoneRaw: string, password: string): string {
  const phone = normalizePhone(phoneRaw);
  if (!phone) throw new Error("شماره تلفن معتبر نیست؛ شمارهٔ موبایل ۱۱ رقمی وارد کن (مثل ۰۹۱۲۳۴۵۶۷۸۹).");
  if (!password || password.length < 6) throw new Error("رمز عبور باید دست‌کم ۶ نویسه باشد.");
  return phone;
}

export async function signUpWithPhone(
  sb: SupabaseClient,
  phoneRaw: string,
  password: string,
  displayNameRaw: string,
): Promise<AuthOk> {
  const phone = validateCredentials(phoneRaw, password);
  const displayName = displayNameRaw.trim().slice(0, 40);
  if (displayName.length < 2) throw new Error("نام نمایشی را وارد کن (حداقل ۲ نویسه).");
  const { data, error } = await sb.auth.signUp({
    email: phoneToEmail(phone),
    password,
    options: { data: { phone_norm: phone, display_name: displayName } },
  });
  if (error) throw new Error(faError(error, "ثبت‌نام ناموفق بود."));
  if (!data.user) throw new Error("ثبت‌نام ناموفق بود؛ دوباره کوشش کن.");
  if (!data.session) {
    // روی پروژه autoconfirm روشن است و باید نشست بیاید؛ اگر نیامد یک ورود مستقیم امتحان می‌کنیم
    const { error: signInError } = await sb.auth.signInWithPassword({ email: phoneToEmail(phone), password });
    if (signInError) throw new Error("حساب ساخته شد اما ورود خودکار نشد؛ حالا با همین رمز وارد شو.");
  }
  await profileWithin(ensureMyProfile(sb, data.user, phone, displayName));
  await refreshPlannerAccount(sb);
  return { userId: data.user.id, phoneNorm: phone, displayName };
}

/**
 * پروفایل نباید مسیرِ ورود را گروگان بگیرد: روی شبکه‌ی کند درخواست پروفایل
 * دقیقه‌ها طول می‌کشید و صفحه‌ی ورود «هنگ» کرده به نظر می‌رسید. حداکثر چند ثانیه
 * صبر می‌کنیم؛ بقیه‌اش در پس‌زمینه (applySession) کامل می‌شود و نام از متادیتا می‌آید.
 */
const PROFILE_WAIT_MS = 6_000;
async function profileWithin<T>(p: Promise<T>, ms = PROFILE_WAIT_MS): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((res) => {
    timer = setTimeout(() => res(null), ms);
  });
  try {
    return await Promise.race([p.catch(() => null), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function signInWithPhone(
  sb: SupabaseClient,
  phoneRaw: string,
  password: string,
): Promise<AuthOk> {
  const phone = validateCredentials(phoneRaw, password);
  const { data, error } = await sb.auth.signInWithPassword({ email: phoneToEmail(phone), password });
  if (error || !data.user) throw new Error(faError(error, "ورود ناموفق بود."));
  const profile = await profileWithin(ensureMyProfile(sb, data.user, phone));
  await refreshPlannerAccount(sb);
  return {
    userId: data.user.id,
    phoneNorm: phone,
    displayName: profile?.displayName ?? metaDisplayName(data.user) ?? "کاربر برنامه‌ریز",
  };
}

export async function signOutPlanner(sb: SupabaseClient): Promise<void> {
  try {
    await sb.auth.signOut();
  } catch {
    /* خروج محلی در هر حال انجام می‌شود */
  }
  setSnapshot({ status: "guest", userId: null, phoneNorm: null, displayName: null, role: null, plan: "free", premiumUntil: null, banned: false, banReason: null });
}

function metaDisplayName(user: User): string | null {
  const n = typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name.trim() : "";
  return n || null;
}

// ---------- پروفایل من ----------

export async function fetchMyProfile(sb: SupabaseClient, userId: string): Promise<PlannerProfile | null> {
  const { data, error } = await sb
    .from("profiles")
    .select("user_id, phone_norm, display_name, role, plan, premium_until, banned_at, ban_reason, created_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (/does not exist|42P01|PGRST205|42703/i.test(`${error.code ?? ""} ${error.message ?? ""}`)) return null;
    throw new Error(faError(error, "خواندن پروفایل ناموفق بود."));
  }
  return data ? rowToProfile(data as ProfileRow) : null;
}

/** اگر تریگر سرور پروفایل را نساخته بود (کاربر قدیمی)، همین‌جا تعمیرش کن — بدون دست‌زدن به داده‌ها */
export async function ensureMyProfile(
  sb: SupabaseClient,
  user: User,
  phoneNorm?: string | null,
  displayName?: string | null,
): Promise<PlannerProfile | null> {
  let existing: PlannerProfile | null = null;
  try {
    existing = await fetchMyProfile(sb, user.id);
  } catch (e) {
    // شبکه قطع است: درجِ پروفایل هم بی‌فایده است؛ سه درخواستِ هنگ‌دارِ پشت‌سرهم نزن
    if (e instanceof Error && e.message === NETWORK_FA) return null;
  }
  if (existing) return existing;
  const phone = phoneNorm ?? phoneOfUser(user);
  const name = displayName ?? metaDisplayName(user) ?? "کاربر برنامه‌ریز";
  const { data, error } = await sb
    .from("profiles")
    .insert({ user_id: user.id, phone_norm: phone, display_name: name })
    .select("user_id, phone_norm, display_name, role, plan, premium_until, banned_at, ban_reason, created_at")
    .maybeSingle();
  if (error) {
    // رقابت ثبت‌نام موازی یا یکتایی شماره — پروفایل موجود را دوباره بخوان
    return fetchMyProfile(sb, user.id).catch(() => null);
  }
  return data ? rowToProfile(data as ProfileRow) : null;
}

export async function updateMyDisplayName(sb: SupabaseClient, nameRaw: string): Promise<string> {
  const name = nameRaw.trim().slice(0, 40);
  if (name.length < 2) throw new Error("نام نمایشی باید دست‌کم ۲ نویسه باشد.");
  const { data: sessionData } = await sb.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error("نشست تو منقضی شده؛ دوباره وارد شو.");
  const { error } = await sb
    .from("profiles")
    .update({ display_name: name, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (error) throw new Error(faError(error, "تغییر نام ناموفق بود."));
  await refreshPlannerAccount(sb);
  return name;
}

// ---------- وضعیت سراسری حساب (برای useSyncExternalStore) ----------

export type AccountStatus = "unknown" | "guest" | "anon" | "phone";

export interface AccountSnapshot {
  status: AccountStatus;
  userId: string | null;
  phoneNorm: string | null;
  displayName: string | null;
  role: "user" | "admin" | null;
  plan: "free" | "premium";
  premiumUntil: string | null;
  banned: boolean;
  banReason: string | null;
}

let snapshot: AccountSnapshot = {
  status: "unknown",
  userId: null,
  phoneNorm: null,
  displayName: null,
  role: null,
  plan: "free",
  premiumUntil: null,
  banned: false,
  banReason: null,
};

const listeners = new Set<() => void>();

function setSnapshot(next: AccountSnapshot): void {
  snapshot = next;
  listeners.forEach((fn) => fn());
}

export function getAccountSnapshot(): AccountSnapshot {
  return snapshot;
}

export function subscribeAccount(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

const initializedClients = new WeakSet<object>();

/** راه‌اندازی شنونده‌ی نشست — یک بار برای هر کلاینت. داده‌ی محلی هرگز دست نمی‌خورد. */
export function initPlannerAccount(sb: SupabaseClient): void {
  if (initializedClients.has(sb)) return;
  initializedClients.add(sb);
  sb.auth.onAuthStateChange((_event, session) => {
    void applySession(sb, session?.user ?? null);
  });
  void sb.auth.getSession().then(({ data }) => {
    void applySession(sb, data.session?.user ?? null);
  }).catch(() => undefined);
}

async function applySession(sb: SupabaseClient, user: User | null): Promise<void> {
  if (!user) {
    setSnapshot({ status: "guest", userId: null, phoneNorm: null, displayName: null, role: null, plan: "free", premiumUntil: null, banned: false, banReason: null });
    return;
  }
  const phone = phoneOfUser(user);
  const email = (user.email ?? "").toLowerCase();
  if (!phone && !user.is_anonymous && email.endsWith("@umsa.ir")) {
    // نشستِ سایت UMSA (پروژه‌ی مشترک) — حساب برنامه‌ریز نیست؛ پاکش کن و مهمان شو
    // تا سینک هرگز زیر شناسه‌ی اشتباه نرود. (با کلید ذخیره‌ی اختصاصی عملاً پیش نمی‌آید؛ دفاع دوم است.)
    try { await sb.auth.signOut(); } catch { /* بی‌صدا */ }
    setSnapshot({ status: "guest", userId: null, phoneNorm: null, displayName: null, role: null, plan: "free", premiumUntil: null, banned: false, banReason: null });
    return;
  }
  if (!phone) {
    // نشست ناشناس قدیمی (سینک ابری قبلی) — دست‌نخورده می‌ماند؛ حساب تلفنی جداست
    setSnapshot({ status: "anon", userId: user.id, phoneNorm: null, displayName: null, role: null, plan: "free", premiumUntil: null, banned: false, banReason: null });
    return;
  }
  const metaName = metaDisplayName(user);
  // ⚡ وضعیت «واردشده» فوری از روی خودِ نشست محلی ست می‌شود تا روی شبکه‌ی کند،
  // ورود و بازشدنِ امکانات حسابی دقیقه‌ها منتظر چند درخواستِ پروفایل نمانَد.
  // پروفایلِ سرور در پس‌زمینه خوانده/تعمیر و اسنپ‌شات بعداً با داده‌ی کامل به‌روز می‌شود.
  setSnapshot({
    status: "phone",
    userId: user.id,
    phoneNorm: phone,
    displayName: metaName ?? "کاربر برنامه‌ریز",
    role: "user",
    plan: "free",
    premiumUntil: null,
    banned: false,
    banReason: null,
  });
  void ensureMyProfile(sb, user, phone)
    .then((profile) => {
      if (!profile || snapshot.status !== "phone" || snapshot.userId !== user.id) return;
      setSnapshot({
        ...snapshot,
        phoneNorm: profile.phoneNorm ?? phone,
        displayName: profile.displayName,
        role: profile.role,
        plan: profile.plan,
        premiumUntil: profile.premiumUntil,
        banned: !!profile.bannedAt,
        banReason: profile.banReason,
      });
    })
    .catch(() => undefined);
}

export async function refreshPlannerAccount(sb: SupabaseClient): Promise<AccountSnapshot> {
  const { data } = await sb.auth.getSession();
  await applySession(sb, data.session?.user ?? null);
  return snapshot;
}

// ---------- آمار مطالعه و رتبه‌بندی ----------

/** جمع ثانیه‌ی مطالعه به‌ازای هر روز (از روی جلسه‌های ثبت‌شده) — خالص و تست‌پذیر */
export function aggregateDailySeconds(sessions: StudySession[], today: Date = new Date()): { day: string; seconds: number }[] {
  const byDay = new Map<string, number>();
  for (const s of sessions) {
    const day = s.date && /^\d{4}-\d{2}-\d{2}$/.test(s.date) ? s.date : toDateKey(new Date(s.startedAt));
    const seconds = Math.max(0, Math.round((s.durationMinutes ?? 0) * 60));
    if (!seconds) continue;
    byDay.set(day, (byDay.get(day) ?? 0) + seconds);
  }
  const todayKey = toDateKey(today);
  const cutoff = new Date(today);
  cutoff.setDate(cutoff.getDate() - 366);
  const cutoffKey = toDateKey(cutoff);
  return [...byDay.entries()]
    .filter(([day]) => day >= cutoffKey && day <= todayKey)
    .map(([day, seconds]) => ({ day, seconds: Math.min(seconds, 86400) }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** گزارش مجموع روزهای اخیر به سرور (سرور فقط مقدار بزرگ‌تر را نگه می‌دارد) — شکست یک روز بقیه را متوقف نمی‌کند */
export async function reportDailyStudy(sb: SupabaseClient, sessions: StudySession[]): Promise<number> {
  // فقط ۹۰ روز اخیر برای رتبه‌بندی لازم است؛ گزارش قدیمی‌تر ترافیک بیهوده می‌سازد
  const days = aggregateDailySeconds(sessions).slice(-90);
  if (!days.length) return 0;
  const results = await Promise.allSettled(
    days.map(({ day, seconds }) => sb.rpc("report_study_seconds", { p_day: day, p_seconds: seconds })),
  );
  return results.filter((r) => r.status === "fulfilled").length;
}

/**
 * آیا برای امکاناتِ «حسابی» باید جلوی کاربر گرفته شود؟ (منطق خالص — تست‌پذیر)
 * مهمان (بدون نشست) و حساب ناشناسِ قدیمی قفل‌اند؛ حساب تلفنی و حالت نامشخصِ اولیه آزادند
 * (نامشخص در تست‌ها و چند لحظه‌ی اول اجرا جلوی صفحه‌ها را نمی‌گیرد).
 */
export function isAccountGateBlocked(status: AccountStatus): boolean {
  return status === "guest" || status === "anon";
}

/** جمع ثانیه‌ی مطالعه به‌ازای هر مبحث (topicId) از روی جلسه‌ها — خالص و تست‌پذیر */
export function aggregateTopicSeconds(sessions: StudySession[]): { topicKey: string; seconds: number }[] {
  const byTopic = new Map<string, number>();
  for (const s of sessions) {
    const key = s.topicId?.trim();
    if (!key) continue;
    const seconds = Math.max(0, Math.round((s.durationMinutes ?? 0) * 60));
    if (!seconds) continue;
    byTopic.set(key, (byTopic.get(key) ?? 0) + seconds);
  }
  return [...byTopic.entries()]
    .map(([topicKey, seconds]) => ({ topicKey, seconds: Math.min(seconds, 31_536_000) }))
    .sort((a, b) => b.seconds - a.seconds);
}

/** گزارش مجموع مطالعه‌ی هر مبحث به سرور (topic_study_totals) — برای تحلیل «هر مبحث چقدر خوانده شده» */
export async function reportTopicStudy(sb: SupabaseClient, sessions: StudySession[]): Promise<number> {
  const rows = aggregateTopicSeconds(sessions).slice(0, 80);
  if (!rows.length) return 0;
  const results = await Promise.allSettled(
    rows.map(({ topicKey, seconds }) => sb.rpc("report_topic_seconds", { p_topic_key: topicKey, p_seconds: seconds })),
  );
  return results.filter((r) => r.status === "fulfilled").length;
}

export interface LeaderboardRow {
  displayName: string;
  totalSeconds: number;
}

export async function fetchLeaderboard(sb: SupabaseClient, days = 7, limit = 10): Promise<LeaderboardRow[]> {
  const { data, error } = await sb.rpc("get_study_leaderboard", { p_days: days, p_limit: limit });
  if (error) throw new Error(faError(error, "خواندن رتبه‌بندی ناموفق بود."));
  const rows = (data ?? []) as { display_name?: string; total_seconds?: number }[];
  return rows.map((r) => ({
    displayName: (r.display_name ?? "").trim() || "کاربر برنامه‌ریز",
    totalSeconds: Math.max(0, Number(r.total_seconds ?? 0)),
  }));
}

// ---------- کد تخفیف ----------

export interface RedeemResult {
  code: string;
  discountPercent: number;
  durationDays: number;
  premiumUntil: string;
}

export async function redeemDiscountCode(sb: SupabaseClient, codeRaw: string): Promise<RedeemResult> {
  const code = codeRaw.trim().toUpperCase();
  if (!code) throw new Error("کد تخفیف را وارد کن.");
  const { data, error } = await sb.rpc("redeem_discount_code", { p_code: code });
  if (error) {
    const key = Object.keys(CODE_ERRORS).find((k) => (error.message ?? "").includes(k));
    throw new Error(key ? CODE_ERRORS[key] : faError(error, "مصرف کد تخفیف ناموفق بود."));
  }
  const d = (data ?? {}) as { code?: string; discount_percent?: number; duration_days?: number; premium_until?: string };
  await refreshPlannerAccount(sb);
  return {
    code: d.code ?? code,
    discountPercent: Number(d.discount_percent ?? 0),
    durationDays: Number(d.duration_days ?? 0),
    premiumUntil: d.premium_until ?? "",
  };
}

/** آیا اشتراک پولی هنوز معتبر است؟ */
export function isPremiumActive(snapshotLike: Pick<AccountSnapshot, "plan" | "premiumUntil">, now = Date.now()): boolean {
  if (!snapshotLike.premiumUntil) return snapshotLike.plan === "premium";
  const until = Date.parse(snapshotLike.premiumUntil);
  return Number.isFinite(until) && until > now;
}
