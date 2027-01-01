// ===== مودال «چی جدیده؟ ✨» — یک خط برای هر آپدیت =====
import { Button, Modal } from "./ui";
import { faVersion } from "../lib/appVersion";
import { unseenChangelog } from "../lib/changelog";

export default function WhatsNewModal({
  open,
  lastSeen,
  lastSeenChangelog,
  onClose,
}: {
  open: boolean;
  lastSeen: string | undefined;
  lastSeenChangelog?: string;
  onClose: () => void;
}) {
  const entries = unseenChangelog(lastSeen, lastSeenChangelog);
  if (entries.length === 0) return null;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="✨ چی جدیده؟"
      panelClassName="overflow-hidden"
      footer={
        <Button className="w-full" size="lg" onClick={onClose}>
          بزن بریم! 🚀
        </Button>
      }
    >
      <div className="relative -mx-5 -mt-2 mb-3 px-5 py-3 bg-gradient-to-l from-teal-500/15 via-indigo-500/10 to-transparent dark:from-teal-400/15 dark:via-indigo-400/10 border-b border-slate-100 dark:border-white/10 flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300">تغییرات نسخه‌های تازه</span>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/80 dark:bg-white/10 text-slate-600 dark:text-slate-200 shadow-sm">
          نسخه‌ی {faVersion()}
        </span>
      </div>

      <div className="flex flex-col gap-2 max-h-[55vh] overflow-y-auto pl-1">
        {entries.map((e) => (
          <div
            key={e.version}
            className="flex items-start gap-2.5 rounded-2xl border border-slate-200/70 dark:border-white/10 bg-white dark:bg-white/[0.04] px-3 py-2.5 shadow-[0_2px_10px_-6px_rgba(15,23,42,0.15)]"
          >
            <span className="mt-0.5 shrink-0 w-1.5 h-1.5 rounded-full bg-teal-500 shadow-[0_0_0_3px_var(--acc-100)] dark:shadow-[0_0_0_3px_var(--acc-900)]" />
            <div className="min-w-0 flex-1 flex items-baseline gap-2">
              <span className="text-sm font-bold text-slate-800 dark:text-slate-100 leading-6">{e.title}</span>
              <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-300">
                {faVersion(e.version)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
