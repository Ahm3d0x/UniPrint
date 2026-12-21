import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  FilePlus2,
  FileText,
  GripVertical,
  Image as ImageIcon,
  Plus,
  Receipt,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { summarizeBatch } from '../engine/batchComposer';
import type { Translations } from '../engine/i18n';
import { formatBytes } from '../engine/pageRange';
import type { DocumentKind, PrintDocument } from '../engine/types';

interface DocumentPickerViewProps {
  t: Translations;
  library: PrintDocument[];
  batch: PrintDocument[];
  onImportFiles: (files: FileList) => void;
  onAddFromLibrary: (doc: PrintDocument) => void;
  onAddBlankPage: () => void;
  onReorderBatch: (fromIndex: number, toIndex: number) => void;
  onRemoveFromBatch: (index: number) => void;
  onClearBatch: () => void;
  onProceed: () => void;
}

function getKindLabel(kind: DocumentKind, t: Translations): string {
  switch (kind) {
    case 'image':
      return t.kindImage;
    case 'pdf':
      return t.kindPdf;
    case 'blank':
      return t.kindBlank;
    case 'mixed':
      return t.kindMixed;
    default:
      return t.kindReceipt;
  }
}

function DocThumbnail({ doc }: { doc: PrintDocument }) {
  const firstPage = doc.pages[0];
  if (doc.kind === 'blank') {
    return (
      <div className="flex h-12 w-10 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-200/90">
        <Square className="h-3.5 w-3.5 text-slate-300 dark:text-slate-500" />
      </div>
    );
  }
  if (doc.kind === 'image' && firstPage?.dataUrl) {
    return (
      <img
        src={firstPage.dataUrl}
        alt={doc.name}
        className="h-12 w-10 shrink-0 rounded-md border border-slate-200 object-cover dark:border-slate-700"
      />
    );
  }
  if (doc.kind === 'pdf') {
    return (
      <div className="flex h-12 w-10 shrink-0 items-center justify-center rounded-md bg-sky-50 text-sky-600 ring-1 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30">
        <FileText className="h-5 w-5" />
      </div>
    );
  }
  return (
    <div className="flex h-12 w-10 shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-600 ring-1 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
      <Receipt className="h-5 w-5" />
    </div>
  );
}

export function DocumentPickerView({
  t,
  library,
  batch,
  onImportFiles,
  onAddFromLibrary,
  onAddBlankPage,
  onReorderBatch,
  onRemoveFromBatch,
  onClearBatch,
  onProceed,
}: DocumentPickerViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const summary = summarizeBatch(batch);

  const handleDragStart = (idx: number, e: React.DragEvent) => {
    setDragIndex(idx);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(idx));
  };

  const handleDragOver = (idx: number, e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (overIndex !== idx) setOverIndex(idx);
  };

  const handleDrop = (idx: number, e: React.DragEvent) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData('text/plain');
    const from = dragIndex !== null ? dragIndex : Number(raw);
    if (!Number.isNaN(from) && from !== idx) {
      onReorderBatch(from, idx);
    }
    setDragIndex(null);
    setOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setOverIndex(null);
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-4 sm:px-6 sm:pt-4">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3.5">
          {/* Action Header */}
          <section className="glass-panel rounded-2xl p-3.5 sm:p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-baseline justify-between gap-2.5 sm:justify-start">
                <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {t.batchTitle}
                </h1>
                <span className="num-tabular text-xs font-medium text-slate-500 dark:text-slate-400">
                  {summary.itemCount} {summary.itemCount === 1 ? t.fileWord : t.filesWord} ·{' '}
                  {summary.pageCount} {summary.pageCount === 1 ? t.pageWord : t.pagesWord}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="application/pdf,image/jpeg,image/png,image/webp,image/bmp,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onImportFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  data-testid="add-files-btn"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-500 active:scale-[0.98] whitespace-nowrap sm:flex-none sm:px-3.5 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {t.addFiles}
                </button>
                <button
                  type="button"
                  data-testid="add-blank-page-btn"
                  onClick={onAddBlankPage}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 active:scale-[0.98] whitespace-nowrap sm:flex-none sm:px-3.5 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <FilePlus2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  {t.addBlankPage}
                </button>
                {batch.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearBatch}
                    aria-label={t.clearBatch}
                    title={t.clearBatch}
                    className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-[#EDF1F6] px-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 sm:px-3 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{t.clearBatch}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Active Batch List (Reorderable) */}
            <div className="mt-3.5">
              {batch.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-[#EDF1F6]/60 px-4 py-10 text-center transition-colors hover:border-sky-500/60 hover:bg-sky-50/40 dark:border-slate-700 dark:bg-[#0D1117]/70 dark:hover:border-sky-400/50"
                >
                  <ImageIcon className="h-7 w-7 text-slate-400 dark:text-slate-500" />
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    {t.batchEmpty}
                  </span>
                </button>
              ) : (
                <ul className="space-y-2" data-testid="batch-list">
                  {batch.map((doc, idx) => {
                    const isOver = overIndex === idx && dragIndex !== null && dragIndex !== idx;
                    return (
                      <li
                        key={`${doc.id}-${idx}`}
                        draggable
                        onDragStart={(e) => handleDragStart(idx, e)}
                        onDragOver={(e) => handleDragOver(idx, e)}
                        onDrop={(e) => handleDrop(idx, e)}
                        onDragEnd={handleDragEnd}
                        data-testid={`batch-item-${idx}`}
                        className={`flex flex-col gap-2 rounded-xl border px-3 py-2.5 transition-all sm:flex-row sm:items-center sm:gap-3 ${
                          isOver
                            ? 'border-sky-500 bg-sky-50/70 shadow-sm dark:border-sky-400 dark:bg-sky-500/15'
                            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1117]'
                        } ${dragIndex === idx ? 'opacity-50' : ''}`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                          <span
                            className="hidden cursor-grab text-slate-300 hover:text-slate-500 sm:inline-flex dark:text-slate-600 dark:hover:text-slate-400"
                            aria-hidden="true"
                          >
                            <GripVertical className="h-4 w-4" />
                          </span>

                          <span
                            dir="ltr"
                            className="num-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#EDF1F6] font-mono text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {idx + 1}
                          </span>

                          <DocThumbnail doc={doc} />

                          <div className="min-w-0 flex-1">
                            <p
                              dir={doc.kind === 'blank' ? undefined : 'ltr'}
                              className="truncate text-start text-sm font-semibold text-slate-900 dark:text-slate-100"
                            >
                              {doc.kind === 'blank' ? t.blankPageLabel : doc.name}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-medium text-sky-700 dark:text-sky-300">
                                {getKindLabel(doc.kind, t)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="num-tabular">
                                {doc.pageCount} {doc.pageCount === 1 ? t.pageWord : t.pagesWord}
                              </span>
                              {doc.sizeBytes > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span dir="ltr" className="num-tabular font-mono">
                                    {formatBytes(doc.sizeBytes)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center justify-end gap-1 border-t border-slate-100 pt-2 sm:border-t-0 sm:pt-0 dark:border-slate-800/70">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onReorderBatch(idx, idx - 1)}
                            aria-label={t.moveUp}
                            data-testid={`move-up-${idx}`}
                            className="flex h-8 w-9 items-center justify-center rounded-lg border border-slate-200 bg-[#F4F6F9] text-slate-600 transition-colors hover:bg-slate-200/70 disabled:opacity-30 sm:w-8 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === batch.length - 1}
                            onClick={() => onReorderBatch(idx, idx + 1)}
                            aria-label={t.moveDown}
                            data-testid={`move-down-${idx}`}
                            className="flex h-8 w-9 items-center justify-center rounded-lg border border-slate-200 bg-[#F4F6F9] text-slate-600 transition-colors hover:bg-slate-200/70 disabled:opacity-30 sm:w-8 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveFromBatch(idx)}
                            aria-label={t.delete}
                            data-testid={`remove-item-${idx}`}
                            className="flex h-8 w-9 items-center justify-center rounded-lg border border-slate-200 bg-[#F4F6F9] text-slate-500 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 sm:w-8 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          {/* Quick Sample Library (only rendered if library has entries) */}
          {library.length > 0 && (
            <section className="glass-panel rounded-2xl p-3.5 sm:p-4">
              <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.libraryTitle}
              </h2>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {library.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onAddFromLibrary(doc)}
                    className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-[#EDF1F6]/60 p-2.5 text-start transition-colors hover:border-sky-500/60 hover:bg-white dark:border-slate-800 dark:bg-[#0D1117] dark:hover:border-sky-400/50 dark:hover:bg-slate-900"
                  >
                    <DocThumbnail doc={doc} />
                    <div className="min-w-0 flex-1">
                      <p
                        dir="ltr"
                        className="truncate text-start text-xs font-semibold text-slate-800 dark:text-slate-200"
                      >
                        {doc.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {getKindLabel(doc.kind, t)} · {doc.pageCount}p
                      </p>
                    </div>
                    <Plus className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Pinned Proceed Action Bar */}
      <div className="shrink-0 border-t border-slate-200/90 bg-white/95 px-3 py-2.5 backdrop-blur-md sm:px-6 dark:border-slate-800/80 dark:bg-[#0A0D12]/95">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="num-tabular flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {summary.itemCount} {summary.itemCount === 1 ? t.fileWord : t.filesWord}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {summary.pageCount} {summary.pageCount === 1 ? t.pageWord : t.pagesWord}
            </span>
            {summary.totalBytes > 0 && (
              <>
                <span aria-hidden="true" className="hidden sm:inline">
                  ·
                </span>
                <span dir="ltr" className="hidden font-mono sm:inline">
                  {formatBytes(summary.totalBytes)}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            data-testid="proceed-to-preview-btn"
            disabled={batch.length === 0}
            onClick={onProceed}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white transition-all hover:bg-sky-500 active:scale-[0.98] disabled:opacity-40 sm:px-5 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            {t.nextToPreview}
            <ArrowLeft className="h-4 w-4 ltr:rotate-180" />
          </button>
        </div>
      </div>
    </div>
  );
}
