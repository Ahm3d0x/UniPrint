import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RotateCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { Translations } from '../engine/i18n';
import { formatBytes } from '../engine/pageRange';
import type { PrintJob, PrintJobStatus, PrinterDevice } from '../engine/types';
import { useFeedback } from './ToastProvider';

interface QueueViewProps {
  t: Translations;
  jobs: PrintJob[];
  printers: PrinterDevice[];
  onPauseJob: (jobId: string) => void;
  onResumeJob: (jobId: string) => void;
  onCancelJob: (jobId: string) => void;
  onRetryJob: (jobId: string) => void;
  onDeleteJob: (jobId: string) => void;
  onGoToStudio: () => void;
}

type QueueFilter = 'all' | 'active' | 'completed' | 'failed';

export function QueueView({
  t,
  jobs,
  printers,
  onPauseJob,
  onResumeJob,
  onCancelJob,
  onRetryJob,
  onDeleteJob,
  onGoToStudio,
}: QueueViewProps) {
  const { confirm } = useFeedback();
  const [filter, setFilter] = useState<QueueFilter>('all');

  const formatRelativeTime = (ts: number) => {
    const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return t.agoSec(diffSec);
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return t.agoMin(diffMin);
    return t.agoHr(Math.floor(diffMin / 60));
  };

  const filtered = jobs.filter((job) => {
    if (filter === 'active') {
      return job.status === 'queued' || job.status === 'printing' || job.status === 'paused';
    }
    if (filter === 'completed') return job.status === 'completed';
    if (filter === 'failed') return job.status === 'failed' || job.status === 'cancelled';
    return true;
  });

  const activeCount = jobs.filter(
    (j) => j.status === 'queued' || j.status === 'printing' || j.status === 'paused',
  ).length;
  const completedCount = jobs.filter((j) => j.status === 'completed').length;
  const failedCount = jobs.filter((j) => j.status === 'failed' || j.status === 'cancelled').length;

  const statusMeta = (status: PrintJobStatus) => {
    switch (status) {
      case 'printing':
        return { icon: Clock, cls: 'text-sky-700 dark:text-sky-300' };
      case 'queued':
        return { icon: Clock, cls: 'text-slate-600 dark:text-slate-300' };
      case 'paused':
        return { icon: Pause, cls: 'text-amber-700 dark:text-amber-300' };
      case 'completed':
        return { icon: CheckCircle2, cls: 'text-emerald-700 dark:text-emerald-300' };
      case 'cancelled':
        return { icon: XCircle, cls: 'text-slate-500 dark:text-slate-400' };
      default:
        return { icon: AlertTriangle, cls: 'text-rose-700 dark:text-rose-300' };
    }
  };

  const handleCancelClick = async (job: PrintJob) => {
    const ok = await confirm({
      title: t.cancelJobTitle,
      description: job.documentName,
      confirmLabel: t.cancelJobAction,
      cancelLabel: t.keepPrinting,
      destructive: true,
    });
    if (ok) onCancelJob(job.id);
  };

  const handleDeleteClick = async (job: PrintJob) => {
    const ok = await confirm({
      title: t.deleteJobTitle,
      description: job.documentName,
      confirmLabel: t.removeAction,
      cancelLabel: t.cancel,
      destructive: true,
    });
    if (ok) onDeleteJob(job.id);
  };

  const alertPrinters = printers.filter(
    (p) =>
      p.status === 'low_ink' ||
      p.status === 'out_of_paper' ||
      p.status === 'paper_jam' ||
      p.status === 'cover_open' ||
      p.status === 'offline',
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="glass-panel grid grid-cols-3 divide-x divide-slate-200 rounded-2xl p-4 rtl:divide-x-reverse lg:col-span-5 dark:divide-slate-800">
          <div className="px-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.statActive}</p>
            <p className="num-tabular mt-1 font-mono text-2xl font-semibold text-sky-700 dark:text-sky-300">
              {activeCount}
            </p>
          </div>
          <div className="px-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.statCompleted}</p>
            <p className="num-tabular mt-1 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-300">
              {completedCount}
            </p>
          </div>
          <div className="px-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.statFailed}</p>
            <p className="num-tabular mt-1 font-mono text-2xl font-semibold text-rose-700 dark:text-rose-300">
              {failedCount}
            </p>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 lg:col-span-7">
          <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {t.alertsTitle}
          </h2>
          {printers.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              {t.noPrinters}
            </p>
          ) : alertPrinters.length === 0 ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              {t.allReady}
            </p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {alertPrinters.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-2 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span dir="ltr" className="font-semibold text-slate-900 dark:text-slate-100">
                    {p.name}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{t.statusLabels[p.status]}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <section className="glass-panel rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.queueTitle}
          </h1>
          <div className="flex items-center gap-1 rounded-xl bg-[#EDF1F6] p-1 dark:bg-[#0D1117]">
            {(
              [
                ['all', t.filterAll],
                ['active', t.filterActive],
                ['completed', t.filterCompleted],
                ['failed', t.filterFailed],
              ] as Array<[QueueFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  filter === id
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-300 py-12 text-center dark:border-slate-700">
            <p className="text-sm text-slate-600 dark:text-slate-300">{t.emptyQueue}</p>
            <button
              type="button"
              onClick={onGoToStudio}
              className="mt-4 min-h-[42px] rounded-xl bg-sky-600 px-5 text-xs font-semibold text-white hover:bg-sky-500 dark:bg-sky-500 dark:text-slate-950"
            >
              {t.navDocuments}
            </button>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800/80">
            {filtered.map((job) => {
              const meta = statusMeta(job.status);
              const StatusIcon = meta.icon;
              const pct =
                job.bytesTotal > 0 ? Math.min(100, Math.round((job.bytesSent / job.bytesTotal) * 100)) : 0;

              return (
                <article key={job.id} className="py-4 first:pt-2 last:pb-1">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 dir="ltr" className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {job.documentName}
                        </h3>
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${meta.cls}`}>
                          <StatusIcon className="h-3.5 w-3.5" />
                          {t.jobStatusLabels[job.status]}
                          {job.status === 'printing' &&
                            ` (${t.printingPageOf(Math.min(job.totalPages, job.pagesSent + 1), job.totalPages)})`}
                        </span>
                      </div>

                      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span dir="ltr">{job.printerName}</span>
                        <span aria-hidden="true">·</span>
                        <span dir="ltr">{t.protocolLabels[job.protocol]}</span>
                        <span aria-hidden="true">·</span>
                        <span dir="ltr">{t.pdlLabels[job.pdlUsed]}</span>
                        <span aria-hidden="true">·</span>
                        <span dir="ltr">
                          {job.settingsSnapshot.paperSize === 'thermal_80'
                            ? '80 mm'
                            : job.settingsSnapshot.paperSize === 'thermal_58'
                              ? '58 mm'
                              : job.settingsSnapshot.paperSize === 'custom'
                                ? `${job.settingsSnapshot.customWidthMm}×${job.settingsSnapshot.customHeightMm} mm`
                                : job.settingsSnapshot.paperSize}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span dir="ltr">{job.settingsSnapshot.copies}x</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(job.createdAt)}</span>
                      </p>

                      <div className="mt-2.5">
                        <div className="num-tabular flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          <span dir="ltr">
                            {formatBytes(job.bytesSent)} / {formatBytes(job.bytesTotal)} ·{' '}
                            {job.chunksSent}/{job.chunkCount}
                          </span>
                          <span>{pct}%</span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              job.status === 'completed'
                                ? 'bg-emerald-500 dark:bg-emerald-400'
                                : job.status === 'failed'
                                  ? 'bg-rose-500 dark:bg-rose-400'
                                  : job.status === 'paused'
                                    ? 'bg-amber-500 dark:bg-amber-400'
                                    : 'bg-sky-600 dark:bg-sky-400'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      {job.errorReason && (
                        <p dir="ltr" className="mt-2 text-start text-xs text-rose-700 dark:text-rose-300">
                          {job.errorReason}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2 sm:ps-4">
                      {job.status === 'printing' && (
                        <button
                          type="button"
                          onClick={() => onPauseJob(job.id)}
                          aria-label={`${t.pause} ${job.documentName}`}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
                        >
                          <Pause className="h-3.5 w-3.5" />
                          {t.pause}
                        </button>
                      )}
                      {job.status === 'paused' && (
                        <button
                          type="button"
                          onClick={() => onResumeJob(job.id)}
                          aria-label={`${t.resume} ${job.documentName}`}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 text-xs font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {t.resume}
                        </button>
                      )}
                      {(job.status === 'printing' || job.status === 'queued' || job.status === 'paused') && (
                        <button
                          type="button"
                          onClick={() => handleCancelClick(job)}
                          aria-label={`${t.cancel} ${job.documentName}`}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-rose-200"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {t.cancel}
                        </button>
                      )}
                      {(job.status === 'failed' || job.status === 'cancelled') && (
                        <button
                          type="button"
                          onClick={() => onRetryJob(job.id)}
                          aria-label={`${t.retry} ${job.documentName}`}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 text-xs font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                          {t.retry}
                        </button>
                      )}
                      {(job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') && (
                        <button
                          type="button"
                          onClick={() => handleDeleteClick(job)}
                          aria-label={`${t.delete} ${job.documentName}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-rose-600 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
