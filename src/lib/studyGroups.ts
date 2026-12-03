import { getSupabaseClient, getSupabaseConfig } from "./supabaseSync";
import type { UserSettings } from "../types";

export interface StudyGroup {
  id: string;
  code: string;
  name: string;
  created_by: string;
  created_at: string;
}

export interface StudyGroupMember {
  group_id: string;
  user_id: string;
  display_name: string;
  weekly_minutes: number;
  today_minutes: number;
  streak_days: number;
  updated_at: string;
}

export interface GroupStatsInput {
  weeklyMinutes: number;
  todayMinutes: number;
  streakDays: number;
}

const STORAGE_KEY = "study_planner_active_group_v1";

export interface SavedGroupRef {
  groupId: string;
  code: string;
  name: string;
  displayName: string;
}

export function loadSavedGroup(): SavedGroupRef | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedGroupRef;
    return parsed?.groupId && parsed?.code ? parsed : null;
  } catch {
    return null;
  }
}

export function saveGroupRef(ref: SavedGroupRef | null): void {
  try {
    if (!ref) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(ref));
  } catch {
    // ignore storage errors
  }
}

function randomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

async function ensureAuthUserId(settings?: UserSettings): Promise<{ userId: string; client: ReturnType<typeof getSupabaseClient> }> {
  const cfg = getSupabaseConfig(settings);
  const client = getSupabaseClient(cfg);
  const { data: sessionData } = await client.auth.getSession();
  if (sessionData.session?.user?.id) {
    return { userId: sessionData.session.user.id, client };
  }
  const { data, error } = await client.auth.signInAnonymously();
  if (error || !data.user?.id) {
    throw new Error(error?.message || "ورود ناشناس به Supabase ناموفق بود");
  }
  return { userId: data.user.id, client };
}

export async function createStudyGroup(
  name: string,
  displayName: string,
  stats: GroupStatsInput,
  settings?: UserSettings,
): Promise<{ group: StudyGroup; members: StudyGroupMember[]; userId: string }> {
  const { userId, client } = await ensureAuthUserId(settings);
  const code = randomCode();
  const cleanName = name.trim() || "گروه مطالعه";
  const cleanDisplay = displayName.trim() || "هم‌مسیر";

  const { data: group, error: gErr } = await client
    .from("study_groups")
    .insert({ code, name: cleanName, created_by: userId })
    .select("*")
    .single();

  if (gErr || !group) {
    throw new Error(gErr?.message || "ساخت گروه ناموفق بود");
  }

  const { error: mErr } = await client.from("study_group_members").upsert({
    group_id: group.id,
    user_id: userId,
    display_name: cleanDisplay,
    weekly_minutes: Math.max(0, Math.round(stats.weeklyMinutes)),
    today_minutes: Math.max(0, Math.round(stats.todayMinutes)),
    streak_days: Math.max(0, Math.round(stats.streakDays)),
    updated_at: new Date().toISOString(),
  });

  if (mErr) {
    throw new Error(mErr.message);
  }

  saveGroupRef({ groupId: group.id, code: group.code, name: group.name, displayName: cleanDisplay });
  const members = await fetchGroupMembers(group.id, settings);
  return { group: group as StudyGroup, members, userId };
}

export async function joinStudyGroup(
  code: string,
  displayName: string,
  stats: GroupStatsInput,
  settings?: UserSettings,
): Promise<{ group: StudyGroup; members: StudyGroupMember[]; userId: string }> {
  const { userId, client } = await ensureAuthUserId(settings);
  const cleanCode = code.trim().toUpperCase();
  const cleanDisplay = displayName.trim() || "هم‌مسیر";

  const { data: group, error: gErr } = await client
    .from("study_groups")
    .select("*")
    .eq("code", cleanCode)
    .maybeSingle();

  if (gErr || !group) {
    throw new Error("گروهی با این کد پیدا نشد");
  }

  const { error: mErr } = await client.from("study_group_members").upsert({
    group_id: group.id,
    user_id: userId,
    display_name: cleanDisplay,
    weekly_minutes: Math.max(0, Math.round(stats.weeklyMinutes)),
    today_minutes: Math.max(0, Math.round(stats.todayMinutes)),
    streak_days: Math.max(0, Math.round(stats.streakDays)),
    updated_at: new Date().toISOString(),
  });

  if (mErr) {
    throw new Error(mErr.message);
  }

  saveGroupRef({ groupId: group.id, code: group.code, name: group.name, displayName: cleanDisplay });
  const members = await fetchGroupMembers(group.id, settings);
  return { group: group as StudyGroup, members, userId };
}

export async function fetchGroupMembers(groupId: string, settings?: UserSettings): Promise<StudyGroupMember[]> {
  const { client } = await ensureAuthUserId(settings);
  const { data, error } = await client
    .from("study_group_members")
    .select("*")
    .eq("group_id", groupId)
    .order("weekly_minutes", { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as StudyGroupMember[];
}

export async function syncMyGroupStats(
  groupId: string,
  displayName: string,
  stats: GroupStatsInput,
  settings?: UserSettings,
): Promise<StudyGroupMember[]> {
  const { userId, client } = await ensureAuthUserId(settings);
  const { error } = await client.from("study_group_members").upsert({
    group_id: groupId,
    user_id: userId,
    display_name: displayName.trim() || "هم‌مسیر",
    weekly_minutes: Math.max(0, Math.round(stats.weeklyMinutes)),
    today_minutes: Math.max(0, Math.round(stats.todayMinutes)),
    streak_days: Math.max(0, Math.round(stats.streakDays)),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  return fetchGroupMembers(groupId, settings);
}

export async function leaveStudyGroup(groupId: string, settings?: UserSettings): Promise<void> {
  const { userId, client } = await ensureAuthUserId(settings);
  await client.from("study_group_members").delete().eq("group_id", groupId).eq("user_id", userId);
  saveGroupRef(null);
}
