import { useEffect, useState } from "react";
import { useStore } from "../store";
import { Card } from "./ui";
import { formatMinutes, todayKey, toFa } from "../lib/jalali";
import { computeStreak } from "../lib/stats";
import {
  createStudyGroup,
  fetchGroupMembers,
  joinStudyGroup,
  leaveStudyGroup,
  loadSavedGroup,
  syncMyGroupStats,
  type SavedGroupRef,
  type StudyGroupMember,
} from "../lib/studyGroups";

function computeWeeklyMinutes(sessions: { date: string; durationMinutes: number }[], today: string): number {
  const end = new Date(`${today}T00:00:00`);
  const start = new Date(end);
  start.setDate(start.getDate() - 6);
  const startStr = start.toISOString().slice(0, 10);
  return sessions
    .filter((s) => s.date >= startStr && s.date <= today)
    .reduce((acc, s) => acc + (s.durationMinutes || 0), 0);
}

export function StudyGroupCard() {
  const { state } = useStore();
  const today = todayKey();
  const streak = computeStreak(
    state.sessions,
    today,
    state.settings.streakFreezes,
    state.settings.streakFreezeDates,
    state.settings.streakFreezeBoughtOn,
  );
  const todayMinutes = state.sessions
    .filter((s) => s.date === today)
    .reduce((acc, s) => acc + (s.durationMinutes || 0), 0);
  const weeklyMinutes = computeWeeklyMinutes(state.sessions, today);

  const [saved, setSaved] = useState<SavedGroupRef | null>(() => loadSavedGroup());
  const [members, setMembers] = useState<StudyGroupMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [mode, setMode] = useState<"join" | "create">("join");
  const [displayName, setDisplayName] = useState(() => loadSavedGroup()?.displayName || "هم‌مسیر");
  const [groupName, setGroupName] = useState("");
  const [inviteCode, setInviteCode] = useState("");

  useEffect(() => {
    if (!saved) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    syncMyGroupStats(saved.groupId, saved.displayName, { weeklyMinutes, todayMinutes, streakDays: streak }, state.settings)
      .then((list) => {
        if (!cancelled) setMembers(list);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "خطا در ارتباط با گروه");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [saved?.groupId]);

  const handleCreate = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await createStudyGroup(
        groupName,
        displayName,
        { weeklyMinutes, todayMinutes, streakDays: streak },
        state.settings,
      );
      setSaved({ groupId: res.group.id, code: res.group.code, name: res.group.name, displayName: displayName.trim() || "هم‌مسیر" });
      setMembers(res.members);
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطا در ساخت گروه");
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    if (!inviteCode.trim()) {
      setError("کد دعوت را وارد کن");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await joinStudyGroup(
        inviteCode,
        displayName,
        { weeklyMinutes, todayMinutes, streakDays: streak },
        state.settings,
      );
      setSaved({ groupId: res.group.id, code: res.group.code, name: res.group.name, displayName: displayName.trim() || "هم‌مسیر" });
      setMembers(res.members);
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطا در پیوستن به گروه");
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    if (!saved) return;
    setLoading(true);
    setError(null);
    try {
      const list = await syncMyGroupStats(
        saved.groupId,
        saved.displayName,
        { weeklyMinutes, todayMinutes, streakDays: streak },
        state.settings,
      );
      setMembers(list);
    } catch (e) {
      try {
        const list = await fetchGroupMembers(saved.groupId, state.settings);
        setMembers(list);
      } catch {
        setError(e instanceof Error ? e.message : "خطا در به‌روزرسانی");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLeave = async () => {
    if (!saved) return;
    setLoading(true);
    try {
      await leaveStudyGroup(saved.groupId, state.settings);
    } catch {
      // ignore network error on leave
    } finally {
      setSaved(null);
      setMembers([]);
      setLoading(false);
    }
  };

  if (!saved) {
    return (
      <Card className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-800 dark:text-slate-100">
            <span className="ui-icon-tile w-8 h-8 text-base bg-indigo-100 dark:bg-indigo-500/20" aria-hidden="true">🤝</span>
            گروه و چالش هفتگی
          </div>
          <div className="flex gap-1 text-[11px]">
            <button
              type="button"
              onClick={() => setMode("join")}
              className={`px-2 py-0.5 rounded-lg font-bold ${mode === "join" ? "bg-indigo-600 text-white" : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300"}`}
            >
              عضویت با کد
            </button>
            <button
              type="button"
              onClick={() => setMode("create")}
              className={`px-2 py-0.5 rounded-lg font-bold ${mode === "create" ? "bg-indigo-600 text-white" : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300"}`}
            >
              ساخت گروه
            </button>
          </div>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">فقط نام، استریک و ساعت هفته به اشتراک گذاشته می‌شود.</p>

        <div className="flex flex-col gap-2">
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="نام نمایشی شما"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
          />
          {mode === "join" ? (
            <div className="flex gap-2">
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="کد ۶ رقمی گروه (مثلاً A7K9P2)"
                dir="ltr"
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-center tracking-widest uppercase"
              />
              <button
                type="button"
                disabled={loading}
                onClick={handleJoin}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {loading ? "…" : "ورود"}
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="نام گروه (مثلاً چالش پره‌انترنی)"
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={loading}
                onClick={handleCreate}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {loading ? "…" : "ساخت"}
              </button>
            </div>
          )}
          {error && <div className="text-[11px] text-rose-500">{error}</div>}
        </div>
      </Card>
    );
  }

  return (
    <Card className="mb-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div>
          <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">🤝 {saved.name}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
            <span>کد دعوت:</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(saved.code).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-indigo-600 dark:text-indigo-300"
              dir="ltr"
            >
              {saved.code}
            </button>
            {copied && <span className="text-emerald-600">کپی شد</span>}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={loading}
            onClick={handleRefresh}
            className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300 text-[11px] font-bold"
          >
            {loading ? "…" : "🔄 همگام‌سازی"}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleLeave}
            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300 text-[11px]"
          >
            خروج
          </button>
        </div>
      </div>

      {error && <div className="text-[11px] text-rose-500 mb-2">{error}</div>}

      <div className="flex flex-col gap-1.5 mt-2">
        {members.length === 0 ? (
          <div className="text-xs text-slate-400 py-2 text-center">در حال بارگذاری اعضا…</div>
        ) : (
          members.map((m, idx) => (
            <div
              key={m.user_id}
              className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-slate-400 w-4">{toFa(idx + 1)}</span>
                <span className="font-bold text-slate-800 dark:text-slate-100">{m.display_name}</span>
                <span className="text-[11px] text-amber-600 dark:text-amber-400">🔥 {toFa(m.streak_days)}</span>
              </div>
              <div className="text-left">
                <span className="font-extrabold text-indigo-600 dark:text-indigo-400">{formatMinutes(m.weekly_minutes)}</span>
                <span className="text-[10px] text-slate-400 mr-1.5">(امروز {formatMinutes(m.today_minutes)})</span>
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
