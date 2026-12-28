// ===== پنل مدیریت برنامه‌ریز (فقط برای role='admin') =====
// امنیت روی سرور است (RLS + RPC)؛ این پنل فقط رابط آن‌هاست. بن‌کردن کاربر،
// سینک ابری و مصرف کد تخفیف او را قفل می‌کند ولی داده‌ی محلی‌اش دست نمی‌خورد.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useStore } from "../store";
import { Button, inputClass } from "./ui";
import { formatJalaliLong, toDateKey, toFa } from "../lib/jalali";
import type { PlannerProfile } from "../lib/plannerAuth";
import { formatPhone } from "../lib/plannerAuth";
import {
  createDiscountCode,
  generateDiscountCode,
  listDiscountCodes,
  listDiscountRedemptions,
  listPlannerUsers,
  setDiscountActive,
  setUserBan,
  setUserRole,
  type DiscountCode,
  type DiscountRedemption,
} from "../lib/plannerAdmin";
import { cn } from "../utils/cn";

type AdminTab = "users" | "codes" | "redemptions";

function faDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : formatJalaliLong(toDateKey(d), false);
}

export default function AdminPanel({ sb }: { sb: SupabaseClient }) {
  const { toast } = useStore();
  const [tab, setTab] = useState<AdminTab>("users");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [users, setUsers] = useState<PlannerProfile[]>([]);
  const [search, setSearch] = useState("");
  const [banFor, setBanFor] = useState<string | null>(null);
  const [banReason, setBanReason] = useState("");

  const [codes, setCodes] = useState<DiscountCode[]>([]);
  const [redemptions, setRedemptions] = useState<DiscountRedemption[]>([]);

  const [newCode, setNewCode] = useState("");
  const [newPercent, setNewPercent] = useState("20");
  const [newDays, setNewDays] = useState("30");
  const [newMaxUses, setNewMaxUses] = useState("");
  const [newExpires, setNewExpires] = useState("");
  const [newNote, setNewNote] = useState("");

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(
    async (fn: () => Promise<void>, okMsg?: string) => {
      if (busy) return;
      setBusy(true);
      setError(null);
      try {
        await fn();
        if (okMsg && mounted.current) toast(okMsg, "✅");
      } catch (e) {
        if (mounted.current) setError(e instanceof Error ? e.message : "خطا رخ داد.");
      } finally {
        if (mounted.current) setBusy(false);
      }
    },
    [busy, toast],
  );

  const reloadUsers = useCallback(
    async (q = search) => {
      const list = await listPlannerUsers(sb, q);
      if (mounted.current) setUsers(list);
    },
    [sb, search],
  );

  const reloadCodes = useCallback(async () => {
    const list = await listDiscountCodes(sb);
    if (mounted.current) setCodes(list);
  }, [sb]);

  const reloadRedemptions = useCallback(async () => {
    const list = await listDiscountRedemptions(sb);
    if (mounted.current) setRedemptions(list);
  }, [sb]);

  useEffect(() => {
    setError(null);
    (async () => {
      try {
        if (tab === "users") await reloadUsers("");
        else if (tab === "codes") await reloadCodes();
        else await reloadRedemptions();
      } catch (e) {
        if (mounted.current) setError(e instanceof Error ? e.message : "خطا در خواندن اطلاعات.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, sb]);

  const userLabel = useCallback(
    (userId: string) => {
      const u = users.find((x) => x.userId === userId);
      return u ? `${u.displayName}${u.phoneNorm ? ` · ${formatPhone(u.phoneNorm)}` : ""}` : `${userId.slice(0, 8)}…`;
    },
    [users],
  );

  const tabs: { id: AdminTab; label: string }[] = useMemo(
    () => [
      { id: "users", label: "👥 کاربران" },
      { id: "codes", label: "🎟 کدهای تخفیف" },
      { id: "redemptions", label: "🧾 مصرف کدها" },
    ],
    [],
  );

  return (
    <div className="mt-3 pt-3 border-t border-dashed border-slate-200 dark:border-slate-700/70">
      <div className="flex gap-1.5 mb-3" role="tablist" aria-label="بخش‌های پنل مدیریت">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "text-xs font-bold px-3 py-1.5 rounded-full transition-colors",
              tab === t.id
                ? "bg-teal-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="text-[12px] leading-relaxed p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-900 mb-3">
          {error}
        </div>
      )}

      {tab === "users" && (
        <div>
          <div className="flex gap-2 mb-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") run(() => reloadUsers());
              }}
              placeholder="جستجو با شماره یا نام…"
              className={cn(inputClass, "flex-1 text-xs py-2")}
            />
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => reloadUsers())}>
              جستجو
            </Button>
          </div>
          {users.length === 0 ? (
            <p className="text-[12px] text-slate-400 leading-relaxed">کاربری پیدا نشد. (حساب ناشناس قدیمی پروفایل تلفنی ندارد.)</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {users.map((u) => (
                <li key={u.userId} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold truncate">
                        {u.displayName}
                        {u.role === "admin" && <span className="mr-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300">ادمین</span>}
                        {u.plan === "premium" && <span className="mr-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300">پریمیوم</span>}
                        {u.bannedAt && <span className="mr-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-300">مسدود</span>}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {u.phoneNorm ? <span dir="ltr">{formatPhone(u.phoneNorm)}</span> : "بدون شماره"} · عضویت: {faDate(u.createdAt)}
                        {u.premiumUntil ? ` · پریمیوم تا ${faDate(u.premiumUntil)}` : ""}
                      </div>
                      {u.bannedAt && u.banReason && (
                        <div className="text-[11px] text-rose-500 mt-0.5">دلیل بن: {u.banReason}</div>
                      )}
                    </div>
                    <div className="flex gap-1.5 shrink-0 flex-wrap">
                      {u.bannedAt ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              await setUserBan(sb, u.userId, null);
                              await reloadUsers();
                            }, "بن کاربر برداشته شد.")
                          }
                        >
                          آن‌بن
                        </Button>
                      ) : (
                        <Button size="sm" variant="danger" disabled={busy} onClick={() => { setBanFor(u.userId); setBanReason(""); }}>
                          بن کردن
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            const next = u.role === "admin" ? "user" : "admin";
                            if (!window.confirm(next === "admin" ? `«${u.displayName}» ادمین شود؟` : `ادمین‌بودن «${u.displayName}» گرفته شود؟`)) return;
                            await setUserRole(sb, u.userId, next);
                            await reloadUsers();
                          }, "نقش کاربر تغییر کرد.")
                        }
                      >
                        {u.role === "admin" ? "حذف ادمین" : "ادمین کردن"}
                      </Button>
                    </div>
                  </div>
                  {banFor === u.userId && (
                    <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-slate-700 flex flex-col gap-2">
                      <label className="text-[11px] text-slate-500 dark:text-slate-400">
                        دلیل بن (در پروفایل کاربر دیده می‌شود):
                        <input
                          type="text"
                          value={banReason}
                          onChange={(e) => setBanReason(e.target.value)}
                          placeholder="مثلاً تخلف از قوانین"
                          maxLength={200}
                          className={cn(inputClass, "mt-1 text-xs py-2")}
                        />
                      </label>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              await setUserBan(sb, u.userId, banReason || "تخلف از قوانین");
                              setBanFor(null);
                              await reloadUsers();
                            }, "کاربر مسدود شد.")
                          }
                        >
                          تأیید بن
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setBanFor(null)}>
                          انصراف
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === "codes" && (
        <div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3 mb-3">
            <div className="text-[13px] font-bold mb-2">🎟 کد تخفیف جدید</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="col-span-2 text-[11px] text-slate-500 dark:text-slate-400">
                کد (خالی = خودکار)
                <input type="text" dir="ltr" value={newCode} onChange={(e) => setNewCode(e.target.value.toUpperCase())} placeholder={generateDiscountCode()} className={cn(inputClass, "mt-1 text-xs py-2 text-left")} />
              </label>
              <label className="text-[11px] text-slate-500 dark:text-slate-400">
                درصد تخفیف
                <input type="number" min={1} max={100} value={newPercent} onChange={(e) => setNewPercent(e.target.value)} className={cn(inputClass, "mt-1 text-xs py-2")} />
              </label>
              <label className="text-[11px] text-slate-500 dark:text-slate-400">
                مدت اشتراک (روز)
                <input type="number" min={1} value={newDays} onChange={(e) => setNewDays(e.target.value)} className={cn(inputClass, "mt-1 text-xs py-2")} />
              </label>
              <label className="text-[11px] text-slate-500 dark:text-slate-400">
                سقف مصرف (خالی = نامحدود)
                <input type="number" min={1} value={newMaxUses} onChange={(e) => setNewMaxUses(e.target.value)} className={cn(inputClass, "mt-1 text-xs py-2")} />
              </label>
              <label className="text-[11px] text-slate-500 dark:text-slate-400">
                انقضای کد (اختیاری)
                <input type="date" value={newExpires} onChange={(e) => setNewExpires(e.target.value)} className={cn(inputClass, "mt-1 text-xs py-2")} />
              </label>
              <label className="col-span-2 text-[11px] text-slate-500 dark:text-slate-400">
                یادداشت (اختیاری)
                <input type="text" value={newNote} onChange={(e) => setNewNote(e.target.value)} placeholder="مثلاً کمپین عید" maxLength={200} className={cn(inputClass, "mt-1 text-xs py-2")} />
              </label>
            </div>
            <Button
              size="sm"
              variant="primary"
              className="mt-2.5 w-full"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const created = await createDiscountCode(sb, {
                    code: newCode || undefined,
                    discountPercent: Number(newPercent),
                    durationDays: Number(newDays),
                    maxUses: newMaxUses ? Number(newMaxUses) : null,
                    expiresAt: newExpires ? new Date(`${newExpires}T23:59:59`).toISOString() : null,
                    note: newNote || null,
                  });
                  toast(`کد «${created.code}» ساخته شد 🎟`, "🎟");
                  setNewCode("");
                  setNewNote("");
                  await reloadCodes();
                })
              }
            >
              ساخت کد تخفیف
            </Button>
          </div>

          {codes.length === 0 ? (
            <p className="text-[12px] text-slate-400 leading-relaxed">هنوز کدی ساخته نشده است.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {codes.map((c) => (
                <li key={c.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[13px] font-black truncate" dir="ltr" style={{ textAlign: "right" }}>
                      {c.code}
                      {!c.active && <span className="mr-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-500">غیرفعال</span>}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {toFa(c.discountPercent)}٪ تخفیف · {toFa(c.durationDays)} روز اشتراک · مصرف: {toFa(c.usedCount)}{c.maxUses ? ` از ${toFa(c.maxUses)}` : " (نامحدود)"}
                      {c.expiresAt ? ` · انقضا: ${faDate(c.expiresAt)}` : ""}
                      {c.note ? ` · ${c.note}` : ""}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={c.active ? "ghost" : "secondary"}
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await setDiscountActive(sb, c.id, !c.active);
                        await reloadCodes();
                      }, c.active ? "کد غیرفعال شد." : "کد فعال شد.")
                    }
                  >
                    {c.active ? "غیرفعال‌کردن" : "فعال‌کردن"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === "redemptions" && (
        <div>
          {redemptions.length === 0 ? (
            <p className="text-[12px] text-slate-400 leading-relaxed">هنوز کدی مصرف نشده است.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {redemptions.map((r) => (
                <li key={r.id} className="text-[12px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 px-3 py-2 flex justify-between gap-2 flex-wrap">
                  <span className="font-bold" dir="ltr">{r.code ?? "—"}</span>
                  <span className="text-slate-500 dark:text-slate-400">{userLabel(r.userId)}</span>
                  <span className="text-slate-400">{faDate(r.redeemedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
