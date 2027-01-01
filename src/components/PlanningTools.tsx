import { lazy, Suspense, useState } from "react";
const PlanningLab = lazy(() => import("./PlanningLab"));
export default function PlanningTools() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ui-btn w-full my-3 flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-extrabold text-teal-800 dark:text-teal-200 bg-gradient-to-l from-teal-100 via-cyan-50 to-indigo-100/80 dark:from-teal-500/20 dark:via-cyan-500/10 dark:to-indigo-500/20 border border-teal-200/70 dark:border-white/10 shadow-sm"
      >
        <span className="ui-icon-tile w-7 h-7 text-sm bg-white/80 dark:bg-white/10">🧰</span>
        کارگاه برنامهٔ واقعی
      </button>
      {open && (
        <Suspense fallback={<p role="status">در حال آماده‌سازی کارگاه…</p>}>
          <PlanningLab onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
