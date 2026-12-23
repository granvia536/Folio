import React from 'react';
import { BookOpen, HardDrive, Trash2 } from 'lucide-react';
import type { Book } from '../types';

interface LibraryViewProps {
  books: Book[];
  onOpenBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
  onGoScanner: () => void;
  onSelectFolder: () => void;
  folderStatus: string;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  books,
  onOpenBook,
  onDeleteBook,
  onGoScanner,
  onSelectFolder,
  folderStatus,
}) => {
  const sorted = [...books].sort((a, b) => (b.lastReadAt ?? b.addedAt) - (a.lastReadAt ?? a.addedAt));

  return (
    <main className="min-h-[100dvh] bg-[#080B10] px-4 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))] text-[#E6E2D8]">
      <div className="mx-auto max-w-2xl">
        <h1 className="mb-5 text-xl font-semibold">Folio</h1>
        <div className="divide-y divide-white/10">
          {sorted.map((book) => (
            <div key={book.id} className="flex min-h-16 items-center gap-3 py-3">
              <button
                type="button"
                onClick={() => onOpenBook(book.id)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <BookOpen className="h-5 w-5 shrink-0 text-white/65" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{book.title}</span>
                  <span className="mt-0.5 block truncate text-xs text-white/55">{book.author}</span>
                </span>
              </button>
              {book.sourceType === 'imported' && (
                <button
                  type="button"
                  onClick={() => onDeleteBook(book.id)}
                  aria-label={`Remove ${book.title}`}
                  className="flex h-10 w-10 shrink-0 items-center justify-center text-white/55"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={onSelectFolder}
          className="mt-6 flex h-12 w-full items-center justify-center gap-2 border border-white/15 text-sm text-white"
        >
          <HardDrive className="h-4 w-4" />
          Select books and voice folder
        </button>
        <p className="mt-2 text-xs text-white/55">{folderStatus || 'Choose the folder containing your PDF books and vits-piper-es_ES-davefx-medium.tar.bz2.'}</p>
        <button
          type="button"
          onClick={onGoScanner}
          className="mt-3 flex h-10 w-full items-center justify-center border border-white/10 text-xs text-white/70"
        >
          Import EPUB, TXT and other files
        </button>
      </div>
    </main>
  );
};
