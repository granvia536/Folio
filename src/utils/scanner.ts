import type { Book, ScannedFileItem } from '../types';
import { detectFormat } from './ebookParser';

export const ACCEPTED_EXTENSIONS = '.epub,.pdf,.txt,.md,.markdown,.html,.htm,.fb2';

interface FileSystemHandleLike {
  kind: 'file' | 'directory';
  name: string;
}

interface FileSystemFileHandleLike extends FileSystemHandleLike {
  kind: 'file';
  getFile: () => Promise<File>;
}

interface FileSystemDirectoryHandleLike extends FileSystemHandleLike {
  kind: 'directory';
  values: () => AsyncIterable<FileSystemHandleLike>;
}

type WindowWithDirectoryPicker = Window & {
  showDirectoryPicker?: (options?: { mode?: 'read' }) => Promise<FileSystemDirectoryHandleLike>;
};

export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as WindowWithDirectoryPicker).showDirectoryPicker === 'function';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function existingKeySet(existingBooks: Book[]): Set<string> {
  return new Set(existingBooks.map((b) => `${b.fileName.toLowerCase()}::${b.fileSizeBytes}`));
}

export async function scanDirectoryWithPicker(
  existingBooks: Book[],
  onProgress?: (folderName: string, foundCount: number) => void
): Promise<{ rootName: string; items: ScannedFileItem[] }> {
  const win = window as WindowWithDirectoryPicker;
  if (!win.showDirectoryPicker) {
    throw new Error('Directory picker not supported in this browser.');
  }

  const rootHandle = await win.showDirectoryPicker({ mode: 'read' });
  const existing = existingKeySet(existingBooks);
  const found: ScannedFileItem[] = [];

  async function walk(dir: FileSystemDirectoryHandleLike, prefix: string, depth: number) {
    if (depth > 5) return;
    // Skip hidden/system Android directories
    if (dir.name.startsWith('.') || dir.name === 'Android' && depth === 1 && prefix.includes('/data')) {
      return;
    }
    onProgress?.(prefix || dir.name, found.length);

    try {
      for await (const entry of dir.values()) {
        if (entry.name.startsWith('.')) continue;
        if (entry.kind === 'directory') {
          await walk(entry as FileSystemDirectoryHandleLike, `${prefix}${entry.name}/`, depth + 1);
        } else {
          const fmt = detectFormat(entry.name);
          if (!fmt) continue;
          const file = await (entry as FileSystemFileHandleLike).getFile();
          // Skip tiny accidental README/txt stubs under 120 bytes unless EPUB/PDF
          if (file.size < 120 && (fmt === 'TXT' || fmt === 'HTML')) continue;
          const relPath = `${prefix}${file.name}`;
          found.push({
            id: `${relPath}-${file.size}-${file.lastModified}`,
            file,
            name: file.name,
            relativePath: relPath,
            format: fmt,
            sizeBytes: file.size,
            lastModified: file.lastModified,
            alreadyImported: existing.has(`${file.name.toLowerCase()}::${file.size}`),
          });
          onProgress?.(prefix || dir.name, found.length);
        }
      }
    } catch {
      // Permission-restricted subfolder on Android storage — safely skip
    }
  }

  await walk(rootHandle, `${rootHandle.name}/`, 0);
  found.sort((a, b) => a.name.localeCompare(b.name));
  return { rootName: rootHandle.name, items: found };
}

export function scanFileList(files: FileList | File[], existingBooks: Book[]): ScannedFileItem[] {
  const existing = existingKeySet(existingBooks);
  const found: ScannedFileItem[] = [];

  for (const file of Array.from(files)) {
    const fmt = detectFormat(file.name);
    if (!fmt) continue;
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    found.push({
      id: `${rel}-${file.size}-${file.lastModified}`,
      file,
      name: file.name,
      relativePath: rel,
      format: fmt,
      sizeBytes: file.size,
      lastModified: file.lastModified,
      alreadyImported: existing.has(`${file.name.toLowerCase()}::${file.size}`),
    });
  }

  found.sort((a, b) => a.name.localeCompare(b.name));
  return found;
}
