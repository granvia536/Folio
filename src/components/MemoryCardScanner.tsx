import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  FileText,
  FolderSearch,
  HardDrive,
  Loader2,
  Upload,
} from 'lucide-react';
import type { Book, BookFormat, ScannedFileItem } from '../types';
import { parseEbookFile } from '../utils/ebookParser';
import {
  ACCEPTED_EXTENSIONS,
  formatBytes,
  scanDirectoryWithPicker,
  scanFileList,
  supportsDirectoryPicker,
} from '../utils/scanner';

interface MemoryCardScannerProps {
  existingBooks: Book[];
  onBooksImported: (books: Book[], openFirst?: boolean) => void;
}

export const MemoryCardScanner: React.FC<MemoryCardScannerProps> = ({
  existingBooks,
  onBooksImported,
}) => {
  const [scanned, setScanned] = useState<ScannedFileItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [formatFilter, setFormatFilter] = useState<'ALL' | BookFormat>('ALL');
  const [scanLabel, setScanLabel] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const canPickDirectory = supportsDirectoryPicker();

  const applyDiscovered = (items: ScannedFileItem[], label: string) => {
    setScanned(items);
    setScanLabel(label);
    const fresh = new Set(items.filter((i) => !i.alreadyImported).map((i) => i.id));
    setSelectedIds(fresh);
    if (items.length === 0) {
      setError('No supported ebooks (.epub, .pdf, .fb2, .txt, .md, .html) were found in that folder.');
    } else {
      setError(null);
    }
  };

  const handleScanMemoryCard = async () => {
    setError(null);
    if (canPickDirectory) {
      setScanning(true);
      try {
        const result = await scanDirectoryWithPicker(existingBooks, (folder, count) => {
          setScanLabel(`Scanning ${folder} · ${count} found`);
        });
        applyDiscovered(result.items, result.rootName);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError('Could not access that folder directly. Try selecting a folder with the fallback picker below.');
        }
      } finally {
        setScanning(false);
      }
    } else {
      folderInputRef.current?.click();
    }
  };

  const handleFolderFallbackChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    setScanning(true);
    const items = scanFileList(e.target.files, existingBooks);
    const firstPath = (e.target.files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || 'Selected folder';
    const root = firstPath.includes('/') ? firstPath.split('/')[0] : 'Selected storage';
    applyDiscovered(items, root);
    setScanning(false);
    e.target.value = '';
  };

  const handlePickFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const items = scanFileList(e.target.files, existingBooks);
    applyDiscovered(items, 'Picked files');
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const items = scanFileList(e.dataTransfer.files, existingBooks);
      applyDiscovered(items, 'Dropped files');
    }
  };

  const filtered = useMemo(() => {
    if (formatFilter === 'ALL') return scanned;
    return scanned.filter((s) => s.format === formatFilter);
  }, [formatFilter, scanned]);

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllVisible = () => {
    const allSelected = filtered.every((f) => selectedIds.has(f.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const f of filtered) {
        if (allSelected) next.delete(f.id);
        else next.add(f.id);
      }
      return next;
    });
  };

  const handleImportSelected = async () => {
    const targets = scanned.filter((s) => selectedIds.has(s.id));
    if (targets.length === 0) return;
    setImporting(true);
    setError(null);
    const imported: Book[] = [];
    const failedNames: string[] = [];

    for (let i = 0; i < targets.length; i++) {
      const item = targets[i];
      setImportProgress({ done: i, total: targets.length, name: item.name });
      try {
        const folder = item.relativePath.includes('/')
          ? item.relativePath.slice(0, item.relativePath.lastIndexOf('/'))
          : undefined;
        const parsed = await parseEbookFile(item.file, folder);
        imported.push(parsed);
      } catch {
        failedNames.push(item.name);
      }
    }

    setImporting(false);
    setImportProgress(null);

    if (failedNames.length > 0) {
      setError(`Could not parse: ${failedNames.slice(0, 3).join(', ')}${failedNames.length > 3 ? '…' : ''}.`);
    }

    if (imported.length > 0) {
      onBooksImported(imported, imported.length === 1);
      setScanned((prev) =>
        prev.map((item) =>
          selectedIds.has(item.id) && !failedNames.includes(item.name)
            ? { ...item, alreadyImported: true }
            : item
        )
      );
      setSelectedIds(new Set());
    }
  };

  const formatCounts = useMemo(() => {
    const counts: Partial<Record<BookFormat, number>> = {};
    for (const s of scanned) {
      counts[s.format] = (counts[s.format] ?? 0) + 1;
    }
    return counts;
  }, [scanned]);

  return (
    <section className="mx-auto max-w-5xl px-4 sm:px-8 py-6 sm:py-10 pb-24 sm:pb-12">
      <div className="mb-8 max-w-2xl">
        <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1C1917] dark:text-[#F0EDE4] text-balance">
          Scan your memory card
        </h1>
        <p className="mt-2.5 text-sm sm:text-base leading-relaxed text-[#666057] dark:text-[#9BA0A8]">
          Point Folio at your Android SD card, Download, or Books folder to automatically discover every EPUB, PDF, FB2, TXT, Markdown, and HTML ebook and save them offline.
        </p>
      </div>

      {/* Primary Drop & Scan Surface */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`rounded-xl border transition-colors p-6 sm:p-8 ${
          dragActive
            ? 'border-[#1E3A5F] dark:border-[#8FB4D9] bg-[#1E3A5F]/[0.06] dark:bg-[#8FB4D9]/[0.1]'
            : 'border-[#E2DDD2] dark:border-[#2A2F38] bg-[#FBF9F4] dark:bg-[#181B21]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#1E3A5F]/[0.08] dark:bg-[#8FB4D9]/[0.12] text-[#1E3A5F] dark:text-[#8FB4D9]">
              <HardDrive className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-editorial text-xl font-medium text-[#1C1917] dark:text-[#F0EDE4]">
                Find ebooks on device storage
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-[#666057] dark:text-[#9BA0A8]">
                Reads recursively inside folders you approve. Files stay privately on your phone in offline storage.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleScanMemoryCard}
              disabled={scanning || importing}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-[#1E3A5F] dark:bg-[#8FB4D9] px-5 text-sm font-medium text-white dark:text-[#0E1014] transition-opacity hover:opacity-92 disabled:opacity-60 whitespace-nowrap"
            >
              {scanning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FolderSearch className="h-4 w-4" />
              )}
              {canPickDirectory ? 'Scan SD card folder' : 'Choose Books folder'}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={scanning || importing}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-[#D8D2C5] dark:border-[#2E3440] bg-transparent px-4 text-sm font-medium text-[#1C1917] dark:text-[#E6E2D8] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              Pick files
            </button>
          </div>
        </div>

        {/* Android Storage Tip row */}
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#ECE7DC] dark:border-[#262B34] pt-4 text-xs text-[#666057] dark:text-[#9BA0A8]">
          <span>Supported: EPUB · PDF · FB2 · TXT · MD · HTML</span>
          <span aria-hidden="true">·</span>
          <span>Android tip: open the menu in the file picker to select your SD card root or Download folder</span>
        </div>

        {/* Hidden native inputs */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED_EXTENSIONS}
          onChange={handlePickFilesChange}
          className="hidden"
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          webkitdirectory=""
          onChange={handleFolderFallbackChange}
          className="hidden"
        />
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-800 dark:text-red-300">
          {error}
        </div>
      )}

      {importProgress && (
        <div className="mt-5 rounded-lg border border-[#E2DDD2] dark:border-[#2A2F38] bg-[#FBF9F4] dark:bg-[#181B21] p-4">
          <div className="flex items-center justify-between text-xs text-[#1C1917] dark:text-[#E6E2D8] mb-2">
            <span className="truncate font-medium">Importing {importProgress.name}…</span>
            <span className="font-numeric shrink-0">
              {importProgress.done + 1}/{importProgress.total}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECE7DC] dark:bg-[#262B34]">
            <div
              className="h-full bg-[#1E3A5F] dark:bg-[#8FB4D9] transition-all"
              style={{ width: `${Math.round(((importProgress.done + 0.5) / importProgress.total) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Discovered Files Table */}
      {scanned.length > 0 && (
        <div className="mt-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E2DDD2] dark:border-[#262B34]">
            <div>
              <h3 className="font-editorial text-xl font-medium text-[#1C1917] dark:text-[#F0EDE4]">
                Found {scanned.length} ebook{scanned.length !== 1 ? 's' : ''}
              </h3>
              {scanLabel && (
                <p className="text-xs text-[#666057] dark:text-[#9BA0A8] mt-0.5">{scanLabel}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-md bg-[#EAE4D9] dark:bg-[#22262F] p-1">
                <button
                  type="button"
                  onClick={() => setFormatFilter('ALL')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-sm ${
                    formatFilter === 'ALL'
                      ? 'bg-white dark:bg-[#313744] text-[#1C1917] dark:text-[#F0EDE4]'
                      : 'text-[#666057] dark:text-[#9BA0A8]'
                  }`}
                >
                  All
                </button>
                {(Object.keys(formatCounts) as BookFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormatFilter(fmt)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-sm ${
                      formatFilter === fmt
                        ? 'bg-white dark:bg-[#313744] text-[#1C1917] dark:text-[#F0EDE4]'
                        : 'text-[#666057] dark:text-[#9BA0A8]'
                    }`}
                  >
                    {fmt} ({formatCounts[fmt]})
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleImportSelected}
                disabled={selectedIds.size === 0 || importing}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#1E3A5F] dark:bg-[#8FB4D9] px-4 text-xs font-medium text-white dark:text-[#0E1014] disabled:opacity-45 whitespace-nowrap"
              >
                Import selected ({selectedIds.size})
              </button>
            </div>
          </div>

          <div className="mt-2 divide-y divide-[#ECE7DC] dark:divide-[#232832]">
            <div className="flex items-center gap-3 py-2.5 px-2 text-xs text-[#666057] dark:text-[#9BA0A8]">
              <button
                type="button"
                onClick={toggleAllVisible}
                className="inline-flex items-center gap-2 hover:text-[#1C1917] dark:hover:text-[#E6E2D8]"
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded border ${
                    filtered.length > 0 && filtered.every((f) => selectedIds.has(f.id))
                      ? 'border-[#1E3A5F] bg-[#1E3A5F] dark:border-[#8FB4D9] dark:bg-[#8FB4D9] text-white dark:text-[#0E1014]'
                      : 'border-[#C8C1B3] dark:border-[#3A404D]'
                  }`}
                >
                  {filtered.length > 0 && filtered.every((f) => selectedIds.has(f.id)) && (
                    <Check className="h-3 w-3" />
                  )}
                </span>
                Select all visible
              </button>
            </div>

            {filtered.map((item) => {
              const checked = selectedIds.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  className="flex w-full items-center gap-3.5 py-3.5 px-2 text-left transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                      checked
                        ? 'border-[#1E3A5F] bg-[#1E3A5F] dark:border-[#8FB4D9] dark:bg-[#8FB4D9] text-white dark:text-[#0E1014]'
                        : 'border-[#C8C1B3] dark:border-[#3A404D]'
                    }`}
                  >
                    {checked && <Check className="h-3.5 w-3.5" />}
                  </span>

                  <FileText className="h-5 w-5 shrink-0 text-[#666057] dark:text-[#9BA0A8]" />

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#1C1917] dark:text-[#E6E2D8]">
                      {item.name}
                    </p>
                    <p className="truncate text-xs text-[#666057] dark:text-[#9BA0A8] mt-0.5">
                      {item.relativePath}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 text-xs text-[#666057] dark:text-[#9BA0A8]">
                    <span className="font-ui">{item.format}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-numeric">{formatBytes(item.sizeBytes)}</span>
                    {item.alreadyImported && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#1E3A5F] dark:text-[#8FB4D9] font-medium">Imported</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
