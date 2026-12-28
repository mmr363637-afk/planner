// ===== انتقال دستی داده با فایل — «دانلود کن ← اعمال کن ← فایل پاک شود» =====
// راهِ فرعیِ کاملاً آفلاین برای وقتی سرورِ سینک در دسترس نیست: روی دستگاه مبدأ فایل
// داده‌ها دانلود می‌شود؛ روی دستگاه مقصد همان فایل انتخاب و — بعد از پیش‌نمایش و
// تأیید — اعمال می‌شود. بعد از انتخاب، ارجاع فایل از ورودی و از حافظهٔ برنامه کنار
// گذاشته می‌شود (مرورگر اجازهٔ حذف فایل از پوشهٔ دانلودهای دستگاه را ندارد و این را
// به کاربر می‌گوییم). اعمال با replaceData انجام می‌شود: اول نسخهٔ فعلی
// در تاریخچه ذخیره می‌شود تا برگشت‌پذیر باشد و تنظیمات اتصال سرور همین دستگاه
// حفظ می‌شود. هیچ درخواستی به سرور زده نمی‌شود.

import { useRef, useState } from "react";
import { useStore } from "../store";
import { Button } from "./ui";
import { backupFileName, downloadTextFile } from "../lib/backup";
import {
  parseTransferFile,
  TRANSFER_MAX_BYTES,
  transferCounts,
  type ParsedTransferFile,
} from "../lib/stateTransfer";
import { formatJalaliLong, toDateKey, toFa, todayKey } from "../lib/jalali";
import { cn } from "../utils/cn";

interface PendingFile {
  name: string;
  text: string;
  info: ParsedTransferFile;
}

function countsLine(c: ReturnType<typeof transferCounts>): string {
  return `${toFa(c.subjects)} درس · ${toFa(c.topics)} مبحث · ${toFa(c.sessions)} جلسه · ${toFa(c.tasks)} کار · ${toFa(c.flashcards)} کارت`;
}

export default function FileTransferBox() {
  const { state, exportData, replaceData, markBackupDone, toast } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<PendingFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const handleDownload = () => {
    if (downloadTextFile(backupFileName(todayKey()), exportData())) {
      markBackupDone();
      setMsg({
        text: "فایل داده‌ها دانلود شد؛ آن را نگه دار و روی دستگاه دیگر «اعمال فایل» را بزن. برای برگرداندن همین فایل روی این دستگاه هم از «اعمال فایل دانلودشده» استفاده کن.",
      });
      toast("فایل داده‌ها دانلود شد", "💾");
    } else {
      setMsg({ text: "دانلود انجام نشد؛ دوباره تلاش کن.", error: true });
    }
  };

  const onFile = (file: File) => {
    if (file.size > TRANSFER_MAX_BYTES) {
      setMsg({ text: "فایل بیش از ۲۰ مگابایت است؛ اعمال انجام نشد.", error: true });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      const info = parseTransferFile(text);
      if (!info) {
        setPending(null);
        setMsg({
          text: "این فایل معتبر نیست؛ فایل باید همان خروجیِ «دانلود فایل داده‌ها» باشد. داده‌های فعلی دست‌نخورده‌اند.",
          error: true,
        });
        return;
      }
      setPending({ name: file.name, text, info });
      setMsg(null);
    };
    reader.onerror = () =>
      setMsg({ text: "خواندن فایل ناموفق بود؛ دوباره تلاش کن.", error: true });
    reader.readAsText(file);
  };

  const applyPending = async () => {
    if (!pending || busy) return;
    setBusy(true);
    try {
      const ok = await replaceData(pending.text, "پیش از اعمال فایل دانلودشده (انتقال دستی)");
      if (ok) {
        // فایلِ انتخاب‌شده از برنامه کنار گذاشته می‌شود و نگه داشته نمی‌شود.
        setPending(null);
        setMsg({
          text: "فایل اعمال شد ✅ داده‌ها روی این دستگاه ذخیره‌اند و فایل از برنامه کنار گذاشته شد. نسخهٔ دانلودشده هنوز در پوشهٔ دانلودهای دستگاه هست؛ اگر نمی‌خواهی بماند، دستی پاکش کن. همگام‌سازی ابری وقتی سرور در دسترس باشد خودش انجام می‌شود.",
        });
        toast("فایل داده‌ها اعمال شد", "✅");
      } else {
        setMsg({
          text: "اعمال انجام نشد؛ فایل معتبر نیست یا ذخیرهٔ نسخهٔ ایمنی ناموفق بود. داده‌های فعلی دست‌نخورده‌اند.",
          error: true,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const localCounts = transferCounts(state);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-3 flex flex-col gap-2">
      <div className="text-[12px] font-bold text-slate-700 dark:text-slate-200">
        📦 انتقال دستی با فایل (وقتی سرور در دسترس نیست)
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
        «دانلود فایل داده‌ها» یک فایل از داده‌های این دستگاه می‌سازد؛ آن فایل را به دستگاه
        دیگر ببر و آن‌جا «اعمال فایل دانلودشده» را بزن. کاملاً آفلاین و بدون سرور انجام
        می‌شود. برای برگرداندنِ فایل روی همین دستگاه هم همین مسیر است.
      </p>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" size="sm" onClick={handleDownload}>
          ⬇️ دانلود فایل داده‌ها
        </Button>
        <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
          📂 اعمال فایل دانلودشده…
        </Button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="انتخاب فایل داده‌ها برای اعمال"
        onChange={(e) => {
          const f = e.target.files?.[0];
          // انتخاب بلافاصله از ورودی خالی می‌شود؛ خودِ فایل فقط برای پیش‌نمایش/اعمال نگه داشته می‌شود.
          e.target.value = "";
          if (f) onFile(f);
        }}
      />

      {pending && (
        <div role="alert" className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 text-[12px] leading-6 text-amber-800 dark:text-amber-200">
          <p className="font-bold">فایل انتخاب‌شده آمادهٔ اعمال است</p>
          <p className="mt-1">
            فایل: <span dir="ltr" className="font-mono text-[11px]">{pending.name}</span>
            {" · "}تاریخ تهیه:{" "}
            {pending.info.exportedAt
              ? formatJalaliLong(toDateKey(new Date(pending.info.exportedAt)), false)
              : "نامشخص"}
          </p>
          <p>داخل فایل: {countsLine(pending.info.counts)}</p>
          <p>داده‌های فعلی این دستگاه: {countsLine(localCounts)}</p>
          <p className="text-[11px]">
            با اعمال، داده‌های فعلی با این فایل جایگزین می‌شوند؛ اول نسخهٔ فعلی در تاریخچه
            ذخیره می‌شود و قابل برگشت است. تنظیمات اتصال سرور این دستگاه تغییر نمی‌کند.
          </p>
          <div className="flex flex-wrap gap-2 mt-2">
            <Button size="sm" disabled={busy} onClick={applyPending}>
              {busy ? "در حال اعمال…" : "✅ اعمال این فایل"}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPending(null)}>
              انصراف
            </Button>
          </div>
        </div>
      )}

      {msg && <Note msg={msg} />}
      <p className="text-[10px] text-slate-400 leading-relaxed">
        بعد از اعمال، فایل از برنامه کنار گذاشته می‌شود؛ نسخهٔ آن در پوشهٔ دانلودهای دستگاه
        می‌ماند و اگر نمی‌خواهی، دستی پاکش کن.
      </p>
    </div>
  );
}

function Note({ msg }: { msg: { text: string; error?: boolean } }) {
  return (
    <div
      className={cn(
        "text-[11px] p-2 rounded-lg leading-relaxed border",
        msg.error
          ? "bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border-rose-200 dark:border-rose-900"
          : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900",
      )}
    >
      {msg.text}
    </div>
  );
}
