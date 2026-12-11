import { AlertCircle, CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import { Button } from './ui/button';

export type StageStatus = 'pending' | 'active' | 'done' | 'error';

export interface ProgressStage {
  id: string;
  label: string;
  status: StageStatus;
}

export function StagedProgressCard({
  title,
  subtitle,
  stages,
  error,
  onRetry,
  retryLabel = 'Retry',
}: {
  title: string;
  subtitle?: string;
  stages: ProgressStage[];
  error?: string | null;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
      role="status"
      aria-live="polite"
    >
      <div>
        <h2 className="font-display text-lg font-semibold text-[#172554]">{title}</h2>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
      </div>

      <ol className="space-y-3">
        {stages.map((stage) => {
          const isActive = stage.status === 'active';
          const isDone = stage.status === 'done';
          const isError = stage.status === 'error';
          return (
            <li
              key={stage.id}
              className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${
                isActive
                  ? 'border-[#6D5AE6]/50 bg-[#6D5AE6]/5 text-[#172554] font-medium'
                  : isDone
                    ? 'border-emerald-200/80 bg-emerald-50/50 text-slate-800'
                    : isError
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-slate-200/80 bg-[#F8FAFC] text-slate-400'
              }`}
            >
              {isActive && (
                <Loader2 className="h-4 w-4 text-[#6D5AE6] shrink-0 motion-safe:animate-spin motion-reduce:animate-none" />
              )}
              {isDone && <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" />}
              {isError && <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />}
              {stage.status === 'pending' && (
                <span className="h-4 w-4 rounded-full border border-slate-300 bg-white shrink-0" />
              )}
              <span>{stage.label}</span>
            </li>
          );
        })}
      </ol>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>{error}</span>
          {onRetry && (
            <Button type="button" variant="outline" size="sm" onClick={onRetry} className="shrink-0 bg-white">
              <RotateCcw className="h-3.5 w-3.5" />
              {retryLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
