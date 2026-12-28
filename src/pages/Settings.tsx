import AboutAppButton from "../components/AboutAppButton";
import { openGuideVideos, openWhatsNew } from "../lib/appEvents";
import StorageHealth from "../components/StorageHealth";
import { useEffect, useRef, useState } from "react";
import { useStore } from "../store";
import { useAmbient } from "../ambient";
import { Button, Card, ConfirmDialog, Modal, ProgressBar, SectionTitle, Segmented, Toggle, inputClass } from "../components/ui";
import { AiAssistantCard, SrsAlgorithmRow, UsageReportCard, WebPushCard } from "../components/SettingsExtras";
import { LevelSlider } from "../components/ambient";
import GoogleDriveSyncCard from "../components/GoogleDriveSyncCard";
import SupabaseSyncCard from "../components/SupabaseSyncCard";
import AccountCard from "../components/AccountCard";
import { AMBIENT_SOUNDS } from "../lib/ambientMeta";
import { buildICS, downloadICS, eventsFromState } from "../lib/calendar";
import QrTransfer from "../components/QrTransfer";
import TrashView from "../components/TrashView";
import { isNativeApp, notificationPermission, notify, refreshNotificationPermission, requestNotificationPermission } from "../lib/notify";
import { usePwaInstall } from "../lib/pwaInstall";
import AudioSettings from "../components/AudioSettings";
import { ACCENT_PRESETS, isLightAccent } from "../lib/accent";
import { THEME_FAMILIES, THEME_PACKS, matchedThemeFamily } from "../lib/themePacks";
import { SEASONS } from "../lib/seasons";
import { downloadTextFile, backupFileName, backupStatus } from "../lib/backup";
import { JALALI_MONTHS, formatJalaliLong, toDateKey, toFa, todayKey } from "../lib/jalali";
import { formatBirthday, isValidBirthday } from "../lib/birthday";
import { APP_VERSION, faVersion } from "../lib/appVersion";
import { RELEASES_PAGE_URL, fetchLatestDownloads, formatDownloadSize, loadCachedDownloads, type AppDownloadInfo } from "../lib/appDownloads";
import { POMODORO_PRESETS, matchPomodoroPreset } from "../lib/pomodoroPresets";
import { cn } from "../utils/cn";
import { DEFAULT_SETTINGS, type ExamTimerSettings, type NotificationSettings } from "../types";

/** حافظه‌سنج: این اپ آفلاین چقدر از فضای دستگاه را گرفته است */
function formatBytes(n: number): string {
  if (n < 1024) return `${toFa(n)} بایت`;
  const kb = n / 1024;
  if (kb < 1024) return `${toFa(kb.toFixed(1))} کیلوبایت`;
  const mb = kb / 1024;
  if (mb < 1024) return `${toFa(mb.toFixed(1))} مگابایت`;
  return `${toFa((mb / 1024).toFixed(2))} گیگابایت`;
}

function StorageMeter() {
  const [info, setInfo] = useState<{ usage: number; quota: number } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    if (typeof navigator === "undefined" || !navigator.storage?.estimate) {
      setFailed(true);
      return;
    }
    navigator.storage
      .estimate()
      .then((e) => {
        if (alive && e.usage != null && e.quota) setInfo({ usage: e.usage, quota: e.quota });
        else if (alive) setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);
  if (failed) return null;
  const pct = info && info.quota > 0 ? Math.min(100, Math.round((info.usage / info.quota) * 100)) : 0;
  return (
    <Card className="mb-2">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm font-bold text-slate-800 dark:text-slate-100">💽 فضای استفاده‌شده روی دستگاه</div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">{info ? `${formatBytes(info.usage)} از ${formatBytes(info.quota)}` : "…"}</div>
      </div>
      <ProgressBar value={pct} className="mt-2" />
      <p className="text-[10px] text-slate-400 mt-1.5 leading-relaxed">همه‌ی داده‌ها آفلاین همین‌جاست — اگر گوشی عوض کردی، اول با QR یا فایل JSON منتقل کن.</p>
    </Card>
  );
}

/** کارت نصب اپ: دکمه‌ی نصب (اندروید/کروم) یا راهنمای دستی (آیفون) */
function InstallCard() {
  const { toast } = useStore();
  const { installed, canPrompt, promptInstall, isIos } = usePwaInstall();
  return (
    <Card className="mb-2">
      <div className="text-sm font-bold text-slate-800 dark:text-slate-100">📲 نصب اپ روی گوشی</div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
        با نصب، اپ آیکون خودش را می‌گیرد، تمام‌صفحه باز می‌شود و اعلان‌ها بهتر کار می‌کنند.
      </p>
      {installed ? (
        <div className="mt-2 text-[13px] font-bold text-emerald-600 dark:text-emerald-400">✓ نصب شده — داری از نسخه‌ی نصبی استفاده می‌کنی</div>
      ) : canPrompt ? (
        <Button
          variant="secondary"
          className="mt-2 w-full"
          onClick={async () => {
            const ok = await promptInstall();
            toast(ok ? "در حال نصب… 📲" : "نصب لغو شد — هر وقت خواستی از همین‌جا نصب کن", ok ? "✅" : "ℹ️");
          }}
        >
          📲 نصب برنامه‌ریز مطالعه
        </Button>
      ) : isIos ? (
        <ol className="mt-2 text-[12px] text-slate-600 dark:text-slate-300 leading-relaxed list-decimal pr-5 flex flex-col gap-1">
          <li>دکمه‌ی <b>اشتراک‌گذاری</b> سافاری (مربع با فلش بالا) را بزن</li>
          <li>گزینه‌ی <b>«افزودن به صفحه اصلی» (Add to Home Screen)</b> را انتخاب کن</li>
          <li>از این به بعد از آیکونش بازش کن — اعلان‌ها هم فعال می‌شوند 🔔</li>
        </ol>
      ) : (
        <p className="mt-2 text-[12px] text-slate-600 dark:text-slate-300 leading-relaxed">
          از منوی مرورگر (⋮) گزینه‌ی <b>«نصب برنامه» / «افزودن به صفحه اصلی»</b> را بزن.
        </p>
      )}
      <AppDownloadsRow />
    </Card>
  );
}

/** لینک مستقیم دانلود آخرین نسخه‌ها (APK اندروید و EXE ویندوز) از GitHub Release */
function AppDownloadsRow() {
  const [info, setInfo] = useState<AppDownloadInfo | null>(() => loadCachedDownloads());
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    fetchLatestDownloads(ctrl.signal)
      .then((d) => { if (alive) setInfo(d); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; ctrl.abort(); };
  }, []);

  const linkCls =
    "mt-2 w-full inline-flex items-center justify-center gap-2 font-medium transition-colors select-none text-xs px-3 py-2 rounded-xl bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50";

  return (
    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700/60">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[13px] font-bold text-slate-800 dark:text-slate-100">📥 دانلود مستقیم آخرین نسخه</div>
        {info && (
          <span className="text-[11px] text-slate-400 shrink-0">
            نسخه {toFa(info.version)}{info.publishedAt ? ` · ${formatJalaliLong(toDateKey(new Date(info.publishedAt)), false)}` : ""}
          </span>
        )}
      </div>
      {info?.apk ? (
        <a href={info.apk.url} className={linkCls} download>
          📱 اندروید — APK مستقیم{info.apk.size ? ` (${formatDownloadSize(info.apk.size)})` : ""}
        </a>
      ) : null}
      {info?.exe ? (
        <a href={info.exe.url} className={linkCls} download>
          💻 ویندوز — EXE مستقیم{info.exe.size ? ` (${formatDownloadSize(info.exe.size)})` : ""}
        </a>
      ) : null}
      {!info?.apk && !info?.exe && (
        <a href={(info?.pageUrl ?? RELEASES_PAGE_URL)} target="_blank" rel="noreferrer" className={linkCls}>
          📦 مشاهدهٔ همهٔ دانلودها در گیت‌هاب
        </a>
      )}
      {(info?.apk || info?.exe) && (
        <p className="text-[10px] text-slate-400 mt-2 leading-relaxed">
          نصب APK از مرورگر رو گوشی هشدار Play Protect می‌دهد (چون از پلی نیست)؛ ویندوز هم برای EXE بدون امضای دیجیتال، SmartScreen نشان می‌دهد. هر دو را «با این حال نصب کن» بزن.
          {info?.aab ? " نسخهٔ مخصوص انتشار در گوگل‌پلی (AAB) هم در صفحهٔ Release موجود است." : ""}
        </p>
      )}
      {!info && failed && (
        <p className="text-[10px] text-slate-400 mt-1.5 leading-relaxed">لینک‌ها بار نشدند (شبکه/محدودیت) — از دکمهٔ بالا به صفحهٔ Release برو.</p>
      )}
    </div>
  );
}

/**
 * تاریخ تولد — محلی و آفلاین ذخیره می‌شود؛ فقط ماه/روز لازم است و سال اختیاری است.
 * نه به سرور می‌رود و نه در بکاپ‌های عمومی اجباری است؛ کاربر هر وقت بخواهد پاکش می‌کند.
 */
function BirthdayRow() {
  const { state, updateSettings, toast } = useStore();
  const b = state.settings.birthday;
  const [editing, setEditing] = useState(false);
  const [month, setMonth] = useState(b?.month ?? 1);
  const [day, setDay] = useState(b?.day ?? 1);
  const [year, setYear] = useState<string>(b?.year ? String(b.year) : "");
  const yearNum = year.trim() === "" ? undefined : Number(year);
  const valid = isValidBirthday(month, day) && (yearNum == null || (yearNum >= 1300 && yearNum <= 1499));

  return (
    <div className="py-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-medium text-slate-700 dark:text-slate-200">🎂 تاریخ تولد</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {b ? `${formatBirthday(b, JALALI_MONTHS, toFa)} — روز تولد، پیام تبریک نشان داده می‌شود` : "اختیاری؛ فقط برای نمایش تبریک در روز تولد روی همین دستگاه ذخیره می‌شود"}
          </div>
        </div>
        <div className="flex gap-1 shrink-0">
          {b && (
            <button
              type="button"
              onClick={() => {
                updateSettings({ birthday: undefined, lastBirthdayGreeted: undefined });
                setEditing(false);
                toast("تاریخ تولد پاک شد", "🗑");
              }}
              className="text-[11px] px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-600 text-slate-500"
            >
              حذف
            </button>
          )}
          <Button size="sm" variant="outline" onClick={() => setEditing((v) => !v)}>
            {editing ? "بستن" : b ? "ویرایش" : "ثبت"}
          </Button>
        </div>
      </div>
      {editing && (
        <div className="mt-2.5 rounded-xl border border-slate-200 dark:border-slate-600 p-2.5">
          <div className="grid grid-cols-3 gap-2">
            <select className={cn(inputClass, "text-xs")} value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="ماه تولد">
              {JALALI_MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
            <select className={cn(inputClass, "text-xs")} value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label="روز تولد">
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>{toFa(d)}</option>
              ))}
            </select>
            <input
              className={cn(inputClass, "text-xs")}
              inputMode="numeric"
              placeholder="سال (اختیاری)"
              value={year}
              onChange={(e) => setYear(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
              aria-label="سال تولد (اختیاری)"
            />
          </div>
          {!valid && <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-1.5">این تاریخ معتبر نیست؛ روز را با ماه هماهنگ کن.</div>}
          <div className="flex gap-2 mt-2">
            <Button
              size="sm"
              disabled={!valid}
              onClick={() => {
                updateSettings({ birthday: { month, day, year: yearNum } });
                setEditing(false);
                toast("تاریخ تولد ذخیره شد 🎂", "✅");
              }}
            >
              ذخیرهٔ تاریخ تولد
            </Button>
            <span className="text-[10px] text-slate-400 self-center">سال تولد برای محاسبهٔ سن است و اجباری نیست.</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SettingsPage() {
  const { state, updateSettings, exportData, replaceData, resetAll, loadSampleData, markBackupDone, toast } = useStore();
  const exportIcs = () => {
    const events = eventsFromState(state.exams, state.tasks, state.topics, state.sessions);
    if (events.length === 0) {
      toast("رویدادی برای خروجی نیست؛ اول امتحان یا برنامه بساز", "📅");
      return;
    }
    downloadICS(buildICS(events), `study-planner-${toDateKey(new Date())}.ics`);
    toast(`${events.length} رویداد در فایل تقویم ذخیره شد`, "📅");
  };
  const { master, setMaster, openMixer, resetLevels, levels, playing } = useAmbient();
  const s = state.settings;
  const backupInfo = backupStatus(s.autoBackup);
  const [resetOpen, setResetOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [perm, setPerm] = useState<ReturnType<typeof notificationPermission>>(() => notificationPermission());

  // وضعیت مجوز را هنگام برگشتن کاربر به تب/برنامه همگام کن
  useEffect(() => {
    const sync = () => { void refreshNotificationPermission().then(setPerm); };
    sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);

  const setPomodoro = (patch: Partial<typeof s.pomodoro>) => updateSettings({ pomodoro: { ...s.pomodoro, ...patch } });
  const setNotif = (patch: Partial<NotificationSettings>) => updateSettings({ notifications: { ...s.notifications, ...patch } });
  const setExamTimer = (patch: Partial<ExamTimerSettings>) => updateSettings({ examTimer: { ...s.examTimer, ...patch } });

  // اگر کلید اعلان‌ها روشن است ولی مرورگر مجوز واقعی نداده (مثلاً بعد از بازیابی
  // پشتیبان در مرورگر/دستگاه دیگر یا پاک شدن دسترسی سایت)، کلید را خودکار خاموش
  // کن تا کاربر با پیام گمراه‌کننده «مجوز صادر نشد» مواجه نشود.
  useEffect(() => {
    if (!s.notifications.enabled) return;
    let alive = true;
    void (async () => {
      const p = await refreshNotificationPermission();
      if (!alive || p === "granted") return;
      setNotif({ enabled: false });
      if (isNativeApp()) toast("دسترسی اعلان در تنظیمات گوشی داده نشده؛ اعلان‌ها خاموش شد", "🔕");
      else if (p === "unsupported") toast("این مرورگر از اعلان پشتیبانی نمی‌کند؛ اعلان‌ها خاموش شد (در iPhone باید اپ را نصب کنی)", "🔕");
      else if (p === "denied") toast("دسترسی اعلان در مرورگر مسدود شده؛ اعلان‌ها خاموش شد", "🔕");
      else toast("مجوز اعلان هنوز صادر نشده؛ کلید را دوباره روشن کن تا درخواست شود", "🔕");
    })();
    return () => {
      alive = false;
    };
    // فقط وابسته به وضعیت کلید؛ چون setNotif/toast پایدارند
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.notifications.enabled]);

  const toggleNotifications = async (on: boolean) => {
    if (on) {
      // وضعیت مجوز را همین لحظه بخوان، نه مقداری که هنگام رندر گرفته شده
      const before = notificationPermission();
      if (before === "unsupported") {
        toast("مرورگر شما از اعلان پشتیبانی نمی‌کند؛ در iPhone باید اپ را نصب کنی (اشتراک‌گذاری ← افزودن به صفحه اصلی)", "⚠️");
        return;
      }
      const ok = await requestNotificationPermission();
      const now = notificationPermission();
      setPerm(now);
      if (!ok) {
        if (now === "denied") toast(isNativeApp() ? "دسترسی اعلان در تنظیمات گوشی مسدود شده؛ از تنظیمات سیستم مجازش کن" : "دسترسی اعلان در مرورگر مسدود شده؛ از آیکون قفل/تنظیمات کنار نوار آدرس، اعلان‌ها را مجاز کن", "⚠️");
        else if (now === "default") toast("درخواست مجوز رد شد؛ می‌توانی دوباره کلید را بزنی تا دوباره درخواست شود", "⚠️");
        else toast("مرورگر شما از اعلان پشتیبانی نمی‌کند؛ در iPhone باید اپ را نصب کنی (اشتراک‌گذاری ← افزودن به صفحه اصلی)", "⚠️");
        setNotif({ enabled: false });
        return;
      }
      setNotif({ enabled: true });
      notify("اعلان‌ها فعال شد ✅", "برنامه مطالعه به شما یادآوری خواهد کرد.");
    } else setNotif({ enabled: false });
  };

  const sendTestNotification = async () => {
    if (!s.notifications.enabled) {
      toast("ابتدا اعلان‌ها را فعال کن", "⚠️");
      return;
    }
    // وضعیت واقعی مجوز در لحظه‌ی کلیک
    let state = notificationPermission();
    if (state === "unsupported") {
      toast("مرورگر شما از اعلان پشتیبانی نمی‌کند؛ در iPhone باید اپ را نصب کنی (اشتراک‌گذاری ← افزودن به صفحه اصلی)", "⚠️");
      return;
    }
    if (state === "default") {
      // کلید روشن است ولی مجوز هنوز صادر نشده (مثلاً بعد از بازیابی پشتیبان
      // در دستگاه جدید)؛ همین‌جا دوباره درخواست کن — کلیک کاربر فرصت مناسبی است.
      toast("درخواست مجوز اعلان…", "🔔");
      const ok = await requestNotificationPermission();
      state = notificationPermission();
      setPerm(state);
      if (!ok) {
        if (state === "denied") toast(isNativeApp() ? "دسترسی اعلان در تنظیمات گوشی مسدود شده؛ از تنظیمات سیستم مجازش کن" : "دسترسی اعلان در مرورگر مسدود شده؛ از آیکون قفل/تنظیمات کنار نوار آدرس، اعلان‌ها را مجاز کن", "⚠️");
        else toast("مجوز اعلان داده نشد؛ دوباره روی «ارسال اعلان تست» بزن تا دوباره درخواست شود", "⚠️");
        return;
      }
    }
    if (state === "denied") {
      toast(isNativeApp() ? "دسترسی اعلان در تنظیمات گوشی مسدود شده؛ از تنظیمات سیستم مجازش کن" : "دسترسی اعلان در مرورگر مسدود شده؛ از آیکون قفل/تنظیمات کنار نوار آدرس، اعلان‌ها را مجاز کن", "⚠️");
      return;
    }
    const ok = notify("اعلان تست 🔔", "اگر این پیام را می‌بینی، اعلان‌ها به‌درستی کار می‌کنند.", "test");
    if (ok) toast("اعلان تست ارسال شد", "🔔");
    else toast("ساخت اعلان با خطا مواجه شد؛ لطفاً دوباره تلاش کن", "⚠️");
  };

  const download = () => {
    if (downloadTextFile(backupFileName(todayKey()), exportData())) {
      markBackupDone(); toast("دانلود درخواست شد؛ ذخیره‌شدن فایل را در دانلودها بررسی کن.","💾");
    } else toast("دانلود انجام نشد؛ دوباره تلاش کن.","⚠️");
  };

  const onImport = (file: File) => {
    if (file.size > 20*1024*1024) { toast("فایل بیش از ۲۰ مگابایت است؛ بازیابی انجام نشد.","⚠️"); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      const ok = await replaceData(String(reader.result));
      toast(ok ? "داده‌ها بازیابی شد" : "فایل معتبر نیست", ok ? "✅" : "⚠️");
    };
    reader.readAsText(file);
  };

  const NumberRow = ({ label, value, onChange, min = 1, max = 180, unit = "دقیقه" }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; unit?: string }) => (
    <div className="flex items-center justify-between py-2.5">
      <span className="text-sm text-slate-700 dark:text-slate-200">{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200" onClick={() => onChange(Math.max(min, value - 1))}>
          −
        </button>
        <span className="w-16 text-center text-sm font-bold text-slate-800 dark:text-slate-100">
          {toFa(value)} <span className="text-[10px] font-normal text-slate-400">{unit}</span>
        </span>
        <button type="button" className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200" onClick={() => onChange(Math.min(max, value + 1))}>
          +
        </button>
      </div>
    </div>
  );

  const ToggleRow = ({ label, checked, onChange, disabled, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; hint?: string }) => (
    <div className="flex items-center justify-between py-2.5">
      <div>
        <div className="text-sm text-slate-700 dark:text-slate-200">{label}</div>
        {hint && <div className="text-[11px] text-slate-400">{hint}</div>}
      </div>
      <Toggle checked={checked} onChange={onChange} disabled={disabled} label={label} />
    </div>
  );

  return (
    <div className="pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-xl font-extrabold text-slate-800 dark:text-slate-50">تنظیمات</h1>
        <AboutAppButton />
      </div>

      <SectionTitle>ظاهر</SectionTitle>
      <Card>
        <div className="text-sm text-slate-700 dark:text-slate-200 mb-2">حالت نمایش</div>
        <Segmented value={s.theme} onChange={(v) => updateSettings({ theme: v })} options={[{ value: "light", label: "روشن" }, { value: "dark", label: "تیره" }, { value: "system", label: "سیستم" }, { value: "auto", label: "خودکار 🌙" }]} />
        <div className="text-[11px] text-slate-400 leading-relaxed mt-1">
          «خودکار» بر اساس ساعت روز: روز روشن، شب تیره. ساعات از «روز مطالعه» بالا خوانده می‌شوند.
        </div>

        <div className="flex items-center justify-between gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-slate-700/60">
          <div className="flex-1">
            <div className="text-sm font-medium text-slate-700 dark:text-slate-200">تم‌های مناسبتی 🌸</div>
            <div className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">
              نوروز سبز، یلدا رنگِ انار، مهرگان نارنجِ پاییزی، چهارشنبه‌سوری آتشین و … — در روز مناسبت، رنگ اصلی کلِ اپ (نه فقط بنر) موقتاً همین‌طور می‌شود و فردا خودکار به رنگ انتخابی خودت برمی‌گردد (محلی و آفلاین).
            </div>
          </div>
          <Toggle checked={s.seasonalThemes !== false} onChange={(v) => updateSettings({ seasonalThemes: v })} label="تم‌های فصلی" />
        </div>
        {s.seasonalThemes !== false && (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" aria-hidden="true">
            {Object.values(SEASONS).map((theme) => (
              <div
                key={theme.id}
                title={`${theme.label} — ${theme.accent}`}
                className="shrink-0 flex flex-col items-center gap-1 rounded-xl border border-slate-100 dark:border-slate-700/60 px-2.5 py-2 w-16"
              >
                <span className="w-6 h-6 rounded-full border border-black/5 shadow-sm" style={{ backgroundColor: theme.accent }} />
                <span className="text-[9px] text-slate-500 dark:text-slate-400 text-center leading-tight">{theme.emoji} {theme.label}</span>
              </div>
            ))}
          </div>
        )}

        {/* 🎨 خانوادهٔ تمِ یکپارچه — پس‌زمینه + رنگ برنامه با هم */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-700/60">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">🎨 تم یکپارچه</span>
            <span className="text-[10px] text-slate-400 text-left">کلِ محیط (پس‌زمینه + رنگ دکمه‌ها) با هم عوض می‌شود</span>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-3">
            {THEME_FAMILIES.map((fam) => {
              const selected = matchedThemeFamily(s.themePack, s.accentColor)?.id === fam.id;
              const isDarkNow = document.documentElement.classList.contains("dark");
              return (
                <button
                  key={fam.id}
                  type="button"
                  title={`${fam.label} — ${fam.hint}`}
                  onClick={() => updateSettings({ themePack: fam.pack, accentColor: fam.accent, themeFamily: fam.id })}
                  className={cn(
                    "rounded-xl border p-2 text-center transition-all",
                    selected
                      ? "border-slate-700 dark:border-slate-200 ring-2 ring-slate-700/30 dark:ring-white/40"
                      : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500",
                  )}
                >
                  <span
                    className="block h-9 rounded-lg overflow-hidden border border-black/5 relative"
                    style={{ backgroundColor: isDarkNow ? fam.pack === "oled" ? "#050505" : THEME_PACKS.find((p) => p.id === fam.pack)?.background.dark : THEME_PACKS.find((p) => p.id === fam.pack)?.background.light }}
                    aria-hidden="true"
                  >
                    <span className="absolute left-1.5 top-1.5 w-3.5 h-3.5 rounded-full border border-white/60" style={{ backgroundColor: fam.accent }} />
                    <span className="absolute inset-x-3 top-1/2 h-2 rounded bg-white/80 dark:bg-white/20" />
                  </span>
                  <span className="block text-[10px] mt-1 leading-tight text-slate-600 dark:text-slate-300">{fam.emoji} {fam.label}</span>
                </button>
              );
            })}
          </div>
          <div className="text-[10px] text-slate-400 mt-2 leading-relaxed">
            با یک انتخاب، هم رنگ صفحه/کارت‌ها و هم رنگ دکمه‌ها و نمودارها هم‌خانواده می‌شوند؛ اگر خواستی، پایین‌تر می‌توانی هر کدام را جدا تنظیم کنی.
          </div>
        </div>

        {/* 🎨 خانوادهٔ تمِ یکپارچه — پس‌زمینه + رنگ برنامه با هم */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-700/60">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">🎨 تم یکپارچه</span>
            <span className="text-[10px] text-slate-400 text-left">کلِ محیط (پس‌زمینه + رنگ دکمه‌ها) با هم عوض می‌شود</span>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-3">
            {THEME_FAMILIES.map((fam) => {
              const selected = matchedThemeFamily(s.themePack, s.accentColor)?.id === fam.id;
              const isDarkNow = document.documentElement.classList.contains("dark");
              return (
                <button
                  key={fam.id}
                  type="button"
                  title={`${fam.label} — ${fam.hint}`}
                  onClick={() => updateSettings({ themePack: fam.pack, accentColor: fam.accent, themeFamily: fam.id })}
                  className={cn(
                    "rounded-xl border p-2 text-center transition-all",
                    selected
                      ? "border-slate-700 dark:border-slate-200 ring-2 ring-slate-700/30 dark:ring-white/40"
                      : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500",
                  )}
                >
                  <span
                    className="block h-9 rounded-lg overflow-hidden border border-black/5 relative"
                    style={{ backgroundColor: isDarkNow ? fam.pack === "oled" ? "#050505" : THEME_PACKS.find((p) => p.id === fam.pack)?.background.dark : THEME_PACKS.find((p) => p.id === fam.pack)?.background.light }}
                    aria-hidden="true"
                  >
                    <span className="absolute left-1.5 top-1.5 w-3.5 h-3.5 rounded-full border border-white/60" style={{ backgroundColor: fam.accent }} />
                    <span className="absolute inset-x-3 top-1/2 h-2 rounded bg-white/80 dark:bg-white/20" />
                  </span>
                  <span className="block text-[10px] mt-1 leading-tight text-slate-600 dark:text-slate-300">{fam.emoji} {fam.label}</span>
                </button>
              );
            })}
          </div>
          <div className="text-[10px] text-slate-400 mt-2 leading-relaxed">
            با یک انتخاب، هم رنگ صفحه/کارت‌ها و هم رنگ دکمه‌ها و نمودارها هم‌خانواده می‌شوند؛ اگر خواستی، پایین‌تر می‌توانی هر کدام را جدا تنظیم کنی.
          </div>
        </div>

        {/* 🎨 تم‌های آمادهٔ پس‌زمینه (رنگ صفحه/کارت‌ها) — جدا از «رنگ برنامه» */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-700/60">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">🎨 تم پس‌زمینه</span>
            <span className="text-[10px] text-slate-400 text-left">رنگ صفحه و کارت‌ها — روشن و تیره جدا</span>
          </div>
          <div className="grid grid-cols-4 gap-2 mt-3">
            {THEME_PACKS.map((pack) => {
              const selected = (s.themePack ?? "default") === pack.id;
              const isDarkNow = document.documentElement.classList.contains("dark");
              return (
                <button
                  key={pack.id}
                  type="button"
                  title={`${pack.label} — ${pack.hint}`}
                  onClick={() => updateSettings({ themePack: pack.id })}
                  className={cn(
                    "rounded-xl border p-2 text-center transition-all",
                    selected
                      ? "border-teal-500 ring-2 ring-teal-500/40 bg-teal-50 dark:bg-teal-900/20"
                      : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-500",
                  )}
                >
                  {/* پیش‌نمایش: نیمهٔ بالا = پس‌زمینهٔ حالِ حاضر، نیمهٔ پایین = کارت */}
                  <span
                    className="block h-8 rounded-lg overflow-hidden border border-black/5"
                    style={{ backgroundColor: isDarkNow ? pack.background.dark : pack.background.light }}
                    aria-hidden="true"
                  >
                    <span className="block h-4 w-full bg-white/90 dark:bg-white/10" />
                  </span>
                  <span className="block text-[10px] mt-1 leading-tight text-slate-600 dark:text-slate-300">
                    {pack.emoji} {pack.label}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="text-[10px] text-slate-400 mt-2 leading-relaxed">
            تم فقط رنگ پس‌زمینه و کارت‌ها را عوض می‌کند؛ خوانایی متن‌ها دقیقاً حفظ می‌شود (نیازی به تنظیم دستی رنگ نوشته نیست).
          </div>
        </div>

        {/* تم رنگی (accent color) */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-700/60">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">🎨 رنگ برنامه</span>
            <span className="text-[10px] text-slate-400 text-left">دکمه‌ها، نوارها، نمودارها و … هماهنگ عوض می‌شوند</span>
          </div>
          <div className="grid grid-cols-6 gap-2 mt-3">
            {ACCENT_PRESETS.map((p) => {
              const selected = s.accentColor.toLowerCase() === p.color.toLowerCase();
              return (
                <button
                  key={p.color}
                  type="button"
                  title={p.label}
                  onClick={() => updateSettings({ accentColor: p.color })}
                  className={cn(
                    "aspect-square rounded-full transition-all",
                    selected ? "ring-2 ring-offset-2 ring-slate-700 dark:ring-white dark:ring-offset-slate-800 scale-110" : "hover:scale-110",
                  )}
                  style={{ backgroundColor: p.color }}
                />
              );
            })}
          </div>
          <label className="flex items-center gap-3 mt-3 cursor-pointer">
            <span className="relative inline-block w-9 h-9 rounded-full overflow-hidden border border-slate-200 dark:border-slate-600">
              <input
                type="color"
                value={s.accentColor}
                onChange={(e) => updateSettings({ accentColor: e.target.value })}
                className="absolute -inset-2 w-16 h-16 cursor-pointer"
                title="انتخاب هر رنگ دلخواه"
              />
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              رنگ دلخواه خودت را انتخاب کن
              <span className="block text-[10px] mt-0.5" style={{ color: s.accentColor }}>نمونه: دکمه‌ها و نشانگرها به این رنگ درمی‌آیند</span>
            </span>
          </label>
          {isLightAccent(s.accentColor) && (
            <div className="mt-2 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 rounded-xl px-3 py-2 leading-relaxed">
              ⚠️ این رنگ خیلی روشن است و نوشته‌های سفید روی دکمه‌ها خوانا نیستند؛ رنگ تیره‌تری انتخاب کن.
            </div>
          )}
        </div>

        <div className="flex items-center justify-between mt-4">
          <span className="text-sm text-slate-700 dark:text-slate-200">زبان</span>
          <select className={inputClass + " w-32"} value="fa" onChange={() => toast("در نسخه فعلی فقط فارسی در دسترس است", "ℹ️")}>
            <option value="fa">فارسی</option>
            <option value="en">English (به‌زودی)</option>
          </select>
        </div>
      </Card>

      <SectionTitle>صدا</SectionTitle>
      <AudioSettings />

      <Card className="mt-4">
        <ToggleRow
          label="گرافیک پس‌زمینهٔ صفحه‌ها"
          checked={s.pageBackgrounds}
          onChange={(v) => updateSettings({ pageBackgrounds: v })}
          hint="طرح‌های سه‌بعدی، محو و متناسب با هر صفحه؛ قابل استفاده آفلاین"
        />
        {s.pageBackgrounds && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700/60">
            <ToggleRow
              label="✨ پس‌زمینه‌ی زنده و متحرک"
              checked={s.animateBackgrounds !== false}
              onChange={(v) => updateSettings({ animateBackgrounds: v })}
              hint="شناور شدن، ذرات چشمک‌زن و چرخش آهسته — فقط با CSS، بدون مصرف باتری. به تنظیم «کاهش حرکت» گوشی هم احترام می‌گذارد."
            />
          </div>
        )}
      </Card>

      <SectionTitle>پومودورو</SectionTitle>
      <Card>
        <div className="text-sm text-slate-700 dark:text-slate-200 mb-2">ریتم آماده 🍅</div>
        <div className="flex flex-wrap gap-1.5 mb-1">
          {POMODORO_PRESETS.map((preset) => {
            const active = matchPomodoroPreset(s.pomodoro) === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.hint}
                onClick={() => {
                  setPomodoro({ ...preset.value });
                  toast(`ریتم «${preset.label}» فعال شد`, preset.icon);
                }}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-medium border transition-colors",
                  active
                    ? "bg-teal-600 border-teal-600 text-white"
                    : "border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:border-teal-400",
                )}
              >
                {preset.icon} {preset.label}
              </button>
            );
          })}
        </div>
        <div className="text-[10px] text-slate-400 mb-2">یا دستی دقیقش کن:</div>
      </Card>
      <Card className="divide-y divide-slate-100 dark:divide-slate-700/60 mt-2">
        <NumberRow label="زمان مطالعه" value={s.pomodoro.work} onChange={(v) => setPomodoro({ work: v })} min={5} max={120} />
        <NumberRow label="استراحت کوتاه" value={s.pomodoro.shortBreak} onChange={(v) => setPomodoro({ shortBreak: v })} min={1} max={30} />
        <NumberRow label="استراحت طولانی" value={s.pomodoro.longBreak} onChange={(v) => setPomodoro({ longBreak: v })} min={5} max={60} />
        <NumberRow label="تعداد سیکل تا استراحت طولانی" value={s.pomodoro.cycles} onChange={(v) => setPomodoro({ cycles: v })} min={2} max={8} unit="سیکل" />
      </Card>

      <SectionTitle>هدف و تداوم</SectionTitle>
      <Card className="divide-y divide-slate-100 dark:divide-slate-700/60">
        <NumberRow label="🎯 هدف مطالعه‌ی روزانه" value={s.dailyGoalMinutes} onChange={(v) => updateSettings({ dailyGoalMinutes: v })} min={0} max={720} unit="دقیقه" />
        <div className="text-[11px] text-slate-400 leading-relaxed pb-2">
          ۰ یعنی خاموش. وقتی به هدف روزانه برسی پاداش XP می‌گیری و پیشرفتت در صفحه‌ی خانه نمایش داده می‌شود.
        </div>
        <NumberRow label="📅 هدف مطالعه‌ی ماهانه" value={s.monthlyGoalMinutes} onChange={(v) => updateSettings({ monthlyGoalMinutes: v })} min={0} max={10000} unit="دقیقه" />
        <div className="text-[11px] text-slate-400 leading-relaxed pb-2">
          مجموع ساعت مطالعه‌ای که می‌خواهی در ماه بخوانی. پیشرفتش در خانه نشان داده می‌شود. ۰ یعنی خاموش.
        </div>
        <NumberRow label="🫖 یادآور استراحت بعد از مطالعه‌ی پیوسته" value={s.breakReminderMinutes} onChange={(v) => updateSettings({ breakReminderMinutes: v })} min={0} max={120} unit="دقیقه" />
        <div className="text-[11px] text-slate-400 leading-relaxed pb-2">
          حین تایمر مطالعه (آزاد یا پومودورو) بعد از این مدت بدون وقفه، یادت می‌آورد کمی استراحت کنی. ۰ یعنی خاموش.
        </div>
        <BirthdayRow />
      </Card>

      <SectionTitle>مرور فاصله‌دار</SectionTitle>
      <Card>
        <SrsAlgorithmRow />
        <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-3">فاصله مرورها (روز). بر اساس عملکرد شما این فاصله‌ها کوتاه‌تر یا بلندتر می‌شوند.</div>
        <div className="grid grid-cols-5 gap-2">
          {s.reviewIntervals.map((v, i) => (
            <div key={i} className="text-center">
              <div className="text-[10px] text-slate-400 mb-1">مرور {toFa(i + 1)}</div>
              <input
                type="number"
                min={1}
                className={inputClass + " text-center px-1"}
                value={v}
                onChange={(e) => {
                  const arr = [...s.reviewIntervals];
                  arr[i] = Math.max(1, Number(e.target.value) || 1);
                  updateSettings({ reviewIntervals: arr });
                }}
              />
            </div>
          ))}
        </div>
        <button type="button" className="text-xs text-teal-600 dark:text-teal-400 mt-3" onClick={() => updateSettings({ reviewIntervals: DEFAULT_SETTINGS.reviewIntervals })}>
          بازگشت به پیش‌فرض (۱، ۳، ۷، ۱۴، ۳۰)
        </button>
      </Card>

      <SectionTitle>امتحانات</SectionTitle>
      <Card className="divide-y divide-slate-100 dark:divide-slate-700/60">
        <ToggleRow
          label="تایمر شمارش معکوس امتحان"
          checked={s.examTimer.enabled}
          onChange={(v) => setExamTimer({ enabled: v })}
          hint="کارت زنده‌ی روز/ساعت/دقیقه/ثانیه تا نزدیک‌ترین امتحان در صفحه اصلی و صفحه امتحانات"
        />
        <ToggleRow
          label="نمایش ساعت امتحان"
          checked={s.examTimer.showTime}
          onChange={(v) => setExamTimer({ showTime: v })}
          hint="ساعت شروع کنار تاریخ امتحان در فهرست‌ها"
        />
        <ToggleRow
          label="یادآوری یک ساعت مانده به امتحان"
          checked={s.examTimer.oneHourAlert}
          onChange={(v) => setExamTimer({ oneHourAlert: v })}
          hint="فقط برای امتحانی که ساعت دارد و وقتی اعلان‌ها روشن باشند"
        />
      </Card>

      <SectionTitle>صداهای تمرکز</SectionTitle>
      <Card>
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 mb-3">
          صداهای محیطی و نویز قهوه‌ای (White & Brown Noise) برای تمرکز حین مطالعه:{" "}
          {AMBIENT_SOUNDS.map((a) => `${a.icon} ${a.label}`).join("، ")}. همه با هم میکس می‌شوند و هر کدام حجم جداگانه
          دارند. صداها روی خود دستگاه ساخته می‌شوند: بی‌پایان و بدون درزِ تکرار، بدون مصرف اینترنت و آفلاین.
        </p>
        <div className="flex items-center justify-between gap-3 mb-1">
          <span className="text-sm text-slate-700 dark:text-slate-200">حجم کلی</span>
          <span className="text-[11px] tabular-nums text-slate-400">{toFa(Math.round(master * 100))}٪</span>
        </div>
        <LevelSlider value={master} onChange={setMaster} ariaLabel="حجم کلی صداهای تمرکز" />
        <div className="flex flex-col gap-2 mt-3">
          <Button variant="secondary" onClick={openMixer}>
            🎛️ باز کردن میکسر صداها
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              resetLevels();
              toast("ترکیب صداها به حالت پیش‌فرض برگشت", "🎧");
            }}
          >
            بازگشت به ترکیب پیش‌فرض
          </Button>
        </div>
        <div className="text-[10px] text-slate-400 mt-3 leading-relaxed">
          ترکیب فعلی:{" "}
          {AMBIENT_SOUNDS.map((a) => (
            <span key={a.id} className="inline-flex items-center gap-1 ml-2">
              {a.icon} {toFa(Math.round(levels[a.id] * 100))}٪
            </span>
          ))}
          {playing && <span className="text-teal-600 dark:text-teal-400">· در حال پخش</span>}
        </div>
      </Card>

      <SectionTitle>اعلان‌ها</SectionTitle>
      <InstallCard />
      <Card className="divide-y divide-slate-100 dark:divide-slate-700/60">
        <ToggleRow
          label="فعال‌سازی اعلان‌ها"
          checked={s.notifications.enabled}
          onChange={toggleNotifications}
          hint={
            perm === "denied"
              ? "دسترسی در مرورگر مسدود شده است"
              : perm === "unsupported"
                ? "در iPhone: اپ را نصب کن (اشتراک‌گذاری ← افزودن به صفحه اصلی)"
                : "اعلان‌های داخل مرورگر / اپ نصب‌شده"
          }
        />
        <ToggleRow label="شروع زمان مطالعه" checked={s.notifications.studyStart} onChange={(v) => setNotif({ studyStart: v })} disabled={!s.notifications.enabled} />
        <ToggleRow label="مرورهای امروز" checked={s.notifications.reviewsToday} onChange={(v) => setNotif({ reviewsToday: v })} disabled={!s.notifications.enabled} />
        <ToggleRow label="مرورهای عقب‌افتاده" checked={s.notifications.overdueReviews} onChange={(v) => setNotif({ overdueReviews: v })} disabled={!s.notifications.enabled} />
        <ToggleRow label="یادآوری برنامه روزانه" checked={s.notifications.dailyPlan} onChange={(v) => setNotif({ dailyPlan: v })} disabled={!s.notifications.enabled} />
        <ToggleRow label="یادآوری امتحانات" checked={s.notifications.examReminder} onChange={(v) => setNotif({ examReminder: v })} disabled={!s.notifications.enabled} hint="روز قبل و روز امتحان" />
        <ToggleRow label="پایان زمان استراحت" checked={s.notifications.breakEnd} onChange={(v) => setNotif({ breakEnd: v })} disabled={!s.notifications.enabled} />
        <ToggleRow label="یادآور استراحت بعد از مطالعه‌ی پیوسته" checked={s.notifications.breakReminder} onChange={(v) => setNotif({ breakReminder: v })} disabled={!s.notifications.enabled} hint="مدتش از بخش «هدف و تداوم» تنظیم می‌شود" />
        <div className="flex items-center justify-between py-2.5">
          <span className="text-sm text-slate-700 dark:text-slate-200">ساعت یادآوری روزانه</span>
          <input type="time" className={inputClass + " w-32"} value={s.notifications.dailyReminderTime} onChange={(e) => setNotif({ dailyReminderTime: e.target.value })} disabled={!s.notifications.enabled} />
        </div>
        {perm === "denied" && (
          <div className="py-3 text-[11px] leading-relaxed text-rose-600 dark:text-rose-300 bg-rose-50 dark:bg-rose-900/20 rounded-xl px-3 mt-2">
            دسترسی اعلان در مرورگر مسدود شده است. از آیکون قفل/تنظیمات کنار نوار آدرس، «اعلان‌ها» را روی «مجاز» بگذار، صفحه را بارگذاری کن و دوباره کلید اعلان‌ها را روشن کن.
          </div>
        )}
        <button
          type="button"
          onClick={sendTestNotification}
          disabled={!s.notifications.enabled}
          className="w-full mt-3 text-sm py-2.5 rounded-xl bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 font-medium disabled:opacity-40 disabled:cursor-not-allowed"
        >
          🔔 ارسال اعلان تست
        </button>
        <p className="text-[10px] text-slate-400 leading-relaxed px-1 pt-2">
          ⚠️ شفاف باشیم: اعلان‌های عادی فقط وقتی اپ باز باشد ارسال می‌شوند (محدودیت مرورگر است، نه باگ).
          راه‌حلش «📲 اعلان واقعی (پوش)» پایین است که با اپِ بسته هم کار می‌کند — تا پوش را فعال نکرده‌ای،
          نصب اپ + سر زدن روزانه بهترین ترکیب است.
        </p>
      </Card>
      <WebPushCard />

      <SectionTitle>روز مطالعه</SectionTitle>
      <Card>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-slate-500 dark:text-slate-400 block mb-1">ساعت شروع روز</span>
            <input type="time" className={inputClass} value={s.dayStart} onChange={(e) => updateSettings({ dayStart: e.target.value })} />
          </label>
          <label className="block">
            <span className="text-xs text-slate-500 dark:text-slate-400 block mb-1">ساعت پایان روز</span>
            <input type="time" className={inputClass} value={s.dayEnd} onChange={(e) => updateSettings({ dayEnd: e.target.value })} />
          </label>
        </div>
      </Card>

      <SectionTitle>داده‌ها</SectionTitle>
      <StorageHealth />

      {/* یادآور پشتیبان‌گیری */}
      <Card className="mb-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex-1">
            <div className="text-sm font-bold text-slate-800 dark:text-slate-100">🕐 یادآور پشتیبان‌گیری</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {backupInfo.due
                ? backupInfo.daysSince == null
                  ? "تا حالا بکاپی نداشتی — همین حالا یکی بگیر!"
                  : `${toFa(backupInfo.daysSince)} روز از آخرین بکاپ گذشته — بکاپ بگیر!`
                : s.autoBackup.lastBackupAt != null
                ? `آخرین بکاپ: ${formatJalaliLong(toDateKey(new Date(s.autoBackup.lastBackupAt)), false)}`
                : "دانلود فقط با انتخاب تو انجام می‌شود؛ فایل را در دانلودها بررسی کن."}
            </div>
          </div>
          <Toggle checked={s.autoBackup.enabled} onChange={(v) => updateSettings({ autoBackup: { ...s.autoBackup, enabled: v } })} label="یادآور پشتیبان‌گیری" />
        </div>
        {s.autoBackup.enabled && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700/60">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">هر چند روز؟</div>
            <Segmented
              value={String(s.autoBackup.intervalDays)}
              onChange={(v) => updateSettings({ autoBackup: { ...s.autoBackup, intervalDays: Number(v) } })}
              options={[{ value: "3", label: "۳ روز" }, { value: "7", label: "۷ روز" }, { value: "14", label: "۱۴ روز" }, { value: "30", label: "۳۰ روز" }]}
            />
            <p className="text-[10px] text-slate-400 mt-2 leading-relaxed">
              ذخیرهٔ محلی، فایل بکاپ و نسخهٔ ابری جدا هستند. اپ سررسید بکاپ را یادآوری می‌کند؛ ذخیره‌شدن فایل دانلودی قابل تأیید خودکار نیست. فایل را گاهی به جای امنی (درایو/کامپیوتر) منتقل کن.
            </p>
          </div>
        )}
      </Card>

      {/* حساب کاربری با شماره تلفن — ورود شناور، پشتیبان روی حساب، کد تخفیف و پنل مدیریت */}
      <AccountCard />

      {/* همگام‌سازی ابری — گوگل درایو (پیش‌فرض) یا Supabase */}
      <div className="mb-2">
        <Segmented
          value={s.cloudProvider ?? "drive"}
          onChange={(v) => updateSettings({ cloudProvider: v })}
          options={[
            { value: "drive", label: "☁️ Google Drive" },
            { value: "supabase", label: "⚡ Supabase" },
          ]}
        />
      </div>
      {(s.cloudProvider ?? "drive") === "supabase" ? <SupabaseSyncCard /> : <GoogleDriveSyncCard />}

      <StorageMeter />

      <Card className="flex flex-col gap-2">
        <Button variant="secondary" onClick={download}>
          💾 پشتیبان‌گیری (دانلود JSON)
        </Button>
        <Button variant="outline" onClick={() => fileRef.current?.click()}>
          📂 بازیابی از فایل پشتیبان
        </Button>
        <Button variant="outline" onClick={exportIcs}>
          📅 خروجی تقویم (.ics) — امتحانات و برنامه
        </Button>
        <Button variant="outline" onClick={() => setQrOpen(true)}>
          📱 انتقال داده به دستگاه دیگر (QR)
        </Button>
        <Button variant="outline" onClick={() => setTrashOpen(true)}>
          🗑 سطل زباله ({toFa((state.trash ?? []).length)} مورد · ۳۰ روزه)
        </Button>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed px-1">
          فایل ICS را در Google Calendar، Apple Calendar یا Outlook import کن تا امتحانات و جلسات مطالعه داخل تقویم خودت دیده شوند.
          انتقال QR هم بدون سرور و مستقیم بین دو دستگاه انجام می‌شود.
        </p>
        <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />
        <Button variant="ghost" onClick={loadSampleData}>
          افزودن نمونه دروس پزشکی
        </Button>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed px-2">
          فقط درس‌ها و مباحث جدید اضافه می‌شوند؛ ویرایش‌ها و پیشرفت قبلی حفظ می‌شوند.
          سرفصل‌ها پیشنهادی‌اند و می‌توانی آن‌ها را با ویرایش کتاب خودت تطبیق بدهی.
        </p>
        <Button variant="danger" onClick={() => setResetOpen(true)}>
          🗑 حذف تمام داده‌ها
        </Button>
      </Card>

      <SectionTitle>راهنما</SectionTitle>
      <Card className="!p-3">
        <button
          type="button"
          onClick={() => openGuideVideos()}
          className="w-full flex items-center gap-3 text-right"
        >
          <span className="w-10 h-10 shrink-0 rounded-2xl bg-teal-100 dark:bg-teal-900/40 flex items-center justify-center text-lg">🎬</span>
          <span className="flex-1 min-w-0">
            <span className="block text-[12.5px] font-bold text-slate-800 dark:text-slate-100">ویدیوهای راهنمای اپ</span>
            <span className="block text-[10.5px] text-slate-500 dark:text-slate-400">۱۰ قسمت کوتاه — داخلِ اپ پخش می‌شود</span>
          </span>
          <span className="text-teal-600 dark:text-teal-300 text-lg" aria-hidden="true">▷</span>
        </button>
        <div className="h-px bg-slate-100 dark:bg-slate-700/50 my-2.5" />
        <button
          type="button"
          onClick={() => openWhatsNew()}
          className="w-full flex items-center gap-3 text-right"
        >
          <span className="w-10 h-10 shrink-0 rounded-2xl bg-indigo-100 dark:bg-indigo-900/40 flex items-center justify-center text-lg">✨</span>
          <span className="flex-1 min-w-0">
            <span className="block text-[12.5px] font-bold text-slate-800 dark:text-slate-100">چه چیزهایی تازه شد؟</span>
            <span className="block text-[10.5px] text-slate-500 dark:text-slate-400">تغییراتِ همین نسخه، دسته‌بندی‌شده</span>
          </span>
        </button>
        <div className="h-px bg-slate-100 dark:bg-slate-700/50 my-2.5" />
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 shrink-0 rounded-2xl bg-slate-100 dark:bg-slate-700/60 flex items-center justify-center text-lg">☰</span>
          <span className="flex-1 min-w-0 text-[10.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
            همهٔ امکانات (بانکِ سؤال، استودیوی صوتی، جزوه، نقشهٔ درس‌ها…) از دکمهٔ ☰ بالای صفحه در دسترس‌اند — لازم نیست دنبالشان بگردی.
          </span>
        </div>
      </Card>

      <SectionTitle>هوشمند و استفاده</SectionTitle>
      <AiAssistantCard />
      <UsageReportCard />

      <div className="text-center text-[11px] text-slate-400 mt-8 leading-relaxed">
        برنامه‌ریز مطالعه · نسخه {faVersion(APP_VERSION)}
        <br />
        ذخیره روی دستگاه · همگام‌سازی ابری اختیاری
      </div>

      <Modal open={qrOpen} onClose={() => setQrOpen(false)} title="انتقال داده با QR">
        <QrTransfer />
      </Modal>

      <TrashView open={trashOpen} onClose={() => setTrashOpen(false)} />

      <ConfirmDialog open={resetOpen} onClose={() => setResetOpen(false)} title="حذف تمام داده‌ها" message="تمام دروس، مباحث، برنامه‌ها، جلسات و مرورها برای همیشه حذف می‌شوند. این عمل قابل بازگشت نیست." confirmLabel="حذف همه" danger onConfirm={() => { resetAll(); toast("همه داده‌ها حذف شد", "🗑"); }} />
    </div>
  );
}
