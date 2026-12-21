import React, { useState } from 'react';
import { BookImage, ExternalLink, Maximize2, X } from 'lucide-react';
import type { ChapterIllustration } from '../types';

interface ChapterPlateProps {
  illustration: ChapterIllustration;
  figureNumber: number;
  invertInDark: boolean;
  compact?: boolean;
}

export const ChapterPlate: React.FC<ChapterPlateProps> = ({
  illustration,
  figureNumber,
  invertInDark,
  compact = false,
}) => {
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const isMonochromePlate =
    illustration.sourceName === 'Archival Plate' ||
    illustration.sourceName === 'Wikimedia Commons';

  const imgFilterClass = invertInDark && isMonochromePlate ? 'plate-invert-dark' : 'plate-dim-dark';

  return (
    <>
      <figure
        className={`my-4 select-none ${compact ? 'max-w-[96%] mx-auto' : 'w-full'}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="relative group overflow-hidden rounded-sm border border-[#E2DDD2] dark:border-[#2C313B] bg-[#F5F1E8] dark:bg-[#14171D]">
          {!failed ? (
            <>
              <img
                src={illustration.url}
                alt={illustration.title}
                referrerPolicy="no-referrer"
                loading="lazy"
                onError={() => setFailed(true)}
                className={`w-full object-contain transition-transform duration-300 ${
                  compact ? 'max-h-[195px]' : 'max-h-[240px]'
                } ${imgFilterClass}`}
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded(true);
                }}
                aria-label={`Expand illustration: ${illustration.title}`}
                className="absolute top-2 right-2 flex h-8 w-8 items-center justify-center rounded-md bg-[#FBF9F4]/85 dark:bg-[#181B21]/85 text-[#1C1917] dark:text-[#E6E2D8] border border-[#E2DDD2] dark:border-[#2C313B] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 py-10 px-4 text-center text-[#666057] dark:text-[#9BA0A8]">
              <BookImage className="h-6 w-6 opacity-60" />
              <span className="text-xs font-editorial italic">{illustration.title}</span>
              <span className="text-[11px] font-ui opacity-75">Plate unavailable offline</span>
            </div>
          )}
        </div>
        <figcaption className="mt-1.5 flex items-baseline justify-between gap-2 text-[11px] leading-snug text-[#666057] dark:text-[#9BA0A8] font-editorial italic">
          <span className="truncate">
            Fig. {figureNumber} — {illustration.caption || illustration.title}
          </span>
          {illustration.sourceUrl && (
            <a
              href={illustration.sourceUrl}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 font-ui not-italic text-[10px] hover:text-[#1E3A5F] dark:hover:text-[#8FB4D9] underline-offset-2 hover:underline"
            >
              {illustration.sourceName}
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          )}
        </figcaption>
      </figure>

      {expanded && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded(false);
          }}
        >
          <div
            className="relative max-w-3xl w-full rounded-lg bg-[#FBF9F4] dark:bg-[#181B21] border border-[#E2DDD2] dark:border-[#2C313B] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-4">
              <div>
                <h4 className="font-editorial text-lg font-medium text-[#1C1917] dark:text-[#E6E2D8]">
                  {illustration.title}
                </h4>
                <p className="text-xs text-[#666057] dark:text-[#9BA0A8] font-ui mt-0.5">
                  {[illustration.artist, illustration.sourceName, illustration.license]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Close plate preview"
                className="flex h-10 w-10 items-center justify-center rounded-md text-[#666057] hover:text-[#1C1917] dark:text-[#9BA0A8] dark:hover:text-[#E6E2D8] hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-hidden rounded border border-[#E2DDD2] dark:border-[#2C313B] bg-[#F5F1E8] dark:bg-[#111419] flex items-center justify-center max-h-[68vh]">
              <img
                src={illustration.url}
                alt={illustration.title}
                referrerPolicy="no-referrer"
                className={`max-h-[68vh] w-full object-contain ${imgFilterClass}`}
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#666057] dark:text-[#9BA0A8]">
              <span className="font-editorial italic">{illustration.caption}</span>
              {illustration.sourceUrl && (
                <a
                  href={illustration.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[#1E3A5F] dark:text-[#8FB4D9] hover:underline whitespace-nowrap shrink-0"
                >
                  Open original archive
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
