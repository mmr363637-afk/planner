// ===== 🧪 سنجشِ سرویس‌های رایگان (بدونِ کلید) =====
//
// درگاه‌های آزاد شلوغ می‌شوند: یکی ۴۲۹ می‌دهد، یکی صف دارد، یکی CORS را قبول
// نمی‌کند. این کارت یک درخواستِ ۱۶ توکنی به هر قالب می‌زند و می‌گوید همین حالا
// کدام‌ها جواب می‌دهند و کدام سریع‌تر است — بعد با یک دکمه همان انتخاب می‌شود.
//
// عمداً:
//   • فقط با زدنِ دکمه اجرا می‌شود (هیچ درخواستِ پس‌زمینه‌ای در تنظیمات نیست).
//   • نتیجه در حافظهٔ همین صفحه می‌ماند؛ نه در AppState، نه در localStorage.
//   • هیچ کلیدی نمی‌خواهد و هیچ داده‌ای از اپ نمی‌فرستد (فقط «Reply with exactly: OK»).

import { useState } from "react";
import { Button, Chip } from "./ui";
import { toFa } from "../lib/jalali";
import { cn } from "../utils/cn";
import { fastestWorkingProvider, probeKeylessProviders, type AiProviderPreset, type ProviderProbeResult } from "../lib/aiProviders";

interface Props {
  /** انتخابِ قالبِ برنده در فرمِ تنظیمات */
  onPick: (preset: AiProviderPreset) => void;
}

export default function ProviderHealthCard({ onPick }: Props) {
  const [results, setResults] = useState<ProviderProbeResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setDone(false);
    setResults([]);
    try {
      await probeKeylessProviders({
        onResult: (result) => setResults((previous) => [...previous, result]),
      });
      setDone(true);
    } finally {
      setBusy(false);
    }
  };

  const fastest = fastestWorkingProvider(results);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">🧪 کدام سرویسِ رایگان همین حالا کار می‌کند؟</span>
        {busy && <Chip>در حال سنجش…</Chip>}
        {done && <Chip>{toFa(results.filter((result) => result.ok).length)} از {toFa(results.length)} سالم</Chip>}
      </div>
      <p className="text-[10px] leading-5 text-slate-500 dark:text-slate-400">
        یک پیامِ کوچک («Reply with exactly: OK») به هر قالبِ بدونِ کلید می‌فرستد و زمانِ پاسخ را می‌سنجد.
        هیچ داده‌ای از برنامه نمی‌رود و نتیجه فقط در همین صفحه می‌ماند.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run()}>
          {busy ? "در حال سنجش…" : "🧪 سنجشِ همه"}
        </Button>
        {fastest && (
          <Button
            size="sm"
            onClick={() => onPick(fastest.preset)}
            disabled={busy}
          >
            استفاده از سریع‌ترین ({fastest.emoji} {toFa(Math.round(fastest.ms / 100) / 10)} ثانیه)
          </Button>
        )}
      </div>
      {results.length > 0 && (
        <ul className="space-y-1">
          {results.map((result) => (
            <li key={result.id} className="flex items-start justify-between gap-2 text-[11px] leading-6">
              <span className={cn("min-w-0 break-words", result.ok ? "text-emerald-700 dark:text-emerald-300" : "text-rose-600 dark:text-rose-300")}>
                {result.ok ? "✅" : "❌"} {result.emoji} {result.label}
              </span>
              <span className="shrink-0 text-[10px] text-slate-500 dark:text-slate-400 text-left">{result.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
