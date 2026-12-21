import JSZip from 'jszip';
import type { Book, BookFormat, Chapter, ChapterIllustration } from '../types';

const ACCENT_PALETTE = ['#1E3A5F', '#2C4A3E', '#4B364A', '#5C4033', '#36454F', '#3B4252'];

function pickAccent(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return ACCENT_PALETTE[Math.abs(hash) % ACCENT_PALETTE.length];
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function countWords(paragraphs: string[]): number {
  let total = 0;
  for (const p of paragraphs) {
    const trimmed = p.trim();
    if (trimmed) total += trimmed.split(/\s+/).length;
  }
  return total;
}

function cleanText(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s+\n/g, '\n')
    .replace(/\n\s+/g, '\n')
    .trim();
}

function titleFromFilename(fileName: string): string {
  return fileName
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectFormat(fileName: string): BookFormat | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.epub')) return 'EPUB';
  if (lower.endsWith('.pdf')) return 'PDF';
  if (lower.endsWith('.txt')) return 'TXT';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'MD';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'HTML';
  if (lower.endsWith('.fb2')) return 'FB2';
  return null;
}

function splitPlainTextIntoChapters(raw: string, fallbackTitle: string): Chapter[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');

  const headingRegex = /^(chapter\s+([ivxlcdm\d]+|[a-z]+)[:.\s\-–—]*(.*)|part\s+([ivxlcdm\d]+)[:.\s\-–—]*(.*)|book\s+([ivxlcdm\d]+)[:.\s\-–—]*(.*)|#{1,2}\s+(.+))$/i;

  const sections: Array<{ title: string; rawLines: string[] }> = [];
  let current: { title: string; rawLines: string[] } | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 0 && trimmed.length <= 90 && headingRegex.test(trimmed)) {
      if (current && current.rawLines.join(' ').trim().length > 20) {
        sections.push(current);
      }
      current = {
        title: trimmed.replace(/^#{1,3}\s+/, '').trim(),
        rawLines: [],
      };
    } else {
      if (!current) current = { title: fallbackTitle || 'Chapter 1', rawLines: [] };
      current.rawLines.push(line);
    }
  }
  if (current && current.rawLines.join(' ').trim().length > 0) {
    sections.push(current);
  }

  // Convert raw lines into clean paragraphs
  const chapters: Chapter[] = [];
  for (let i = 0; i < sections.length; i++) {
    const block = sections[i].rawLines.join('\n');
    const paras = block
      .split(/\n{2,}/)
      .map((p) => cleanText(p.replace(/\n/g, ' ')))
      .filter((p) => p.length > 0);
    if (paras.length === 0) continue;

    // If a single massive text had no chapter markers, split every ~18 paragraphs into readable sections
    if (sections.length === 1 && paras.length > 24) {
      const chunkSize = 16;
      for (let start = 0; start < paras.length; start += chunkSize) {
        const slice = paras.slice(start, start + chunkSize);
        const idx = chapters.length;
        chapters.push({
          id: makeId('ch'),
          index: idx,
          title: `Section ${idx + 1}`,
          paragraphs: slice,
          wordCount: countWords(slice),
          illustrations: [],
        });
      }
    } else {
      const idx = chapters.length;
      chapters.push({
        id: makeId('ch'),
        index: idx,
        title: sections[i].title || `Chapter ${idx + 1}`,
        paragraphs: paras,
        wordCount: countWords(paras),
        illustrations: [],
      });
    }
  }

  if (chapters.length === 0) {
    const fallbackPara = cleanText(normalized).slice(0, 5000) || 'Empty document.';
    return [
      {
        id: makeId('ch'),
        index: 0,
        title: fallbackTitle || 'Chapter 1',
        paragraphs: [fallbackPara],
        wordCount: countWords([fallbackPara]),
        illustrations: [],
      },
    ];
  }

  return chapters;
}

function resolveZipPath(baseFilePath: string, relativeRef: string): string {
  const cleanRef = decodeURIComponent(relativeRef.split('#')[0]);
  if (cleanRef.startsWith('/')) return cleanRef.slice(1);
  const parts = baseFilePath.split('/');
  parts.pop();
  for (const seg of cleanRef.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

function extractParagraphsFromHtml(htmlString: string): { title: string; paragraphs: string[] } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlString, 'text/html');

  // Remove script/style/nav boilerplate
  doc.querySelectorAll('script, style, nav, head').forEach((el) => el.remove());

  const headingEl = doc.querySelector('h1, h2, h3');
  const title = headingEl ? cleanText(headingEl.textContent || '') : '';

  const blocks: string[] = [];
  const candidates = doc.querySelectorAll('p, blockquote, h2, h3, li');
  candidates.forEach((el) => {
    // Avoid duplicating nested paragraphs inside blockquotes
    if (el.tagName === 'BLOCKQUOTE' && el.querySelector('p')) return;
    if (el === headingEl) return;
    const text = cleanText(el.textContent || '');
    if (text.length >= 2) {
      blocks.push(text);
    }
  });

  if (blocks.length === 0 && doc.body) {
    const raw = doc.body.textContent || '';
    raw
      .split(/\n{2,}/)
      .map((p) => cleanText(p))
      .filter((p) => p.length > 0)
      .forEach((p) => blocks.push(p));
  }

  return { title, paragraphs: blocks };
}

function mimeFromName(pathName: string): string {
  const lower = pathName.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

async function parseEpub(file: File, folderPath?: string): Promise<Book> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  // Locate OPF path from META-INF/container.xml
  const containerEntry = zip.file('META-INF/container.xml');
  if (!containerEntry) {
    throw new Error('Invalid EPUB: missing container.xml');
  }
  const containerXml = await containerEntry.async('text');
  const xmlParser = new DOMParser();
  const containerDoc = xmlParser.parseFromString(containerXml, 'application/xml');
  const rootfileEl = containerDoc.querySelector('rootfile');
  const opfPath = rootfileEl?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('Invalid EPUB: could not locate package OPF file');
  }

  const opfEntry = zip.file(opfPath);
  if (!opfEntry) {
    throw new Error(`Invalid EPUB: missing ${opfPath}`);
  }
  const opfXml = await opfEntry.async('text');
  const opfDoc = xmlParser.parseFromString(opfXml, 'application/xml');

  const getMetaText = (tagNames: string[]): string => {
    for (const tag of tagNames) {
      const el = opfDoc.getElementsByTagName(tag)[0];
      if (el?.textContent?.trim()) return cleanText(el.textContent);
    }
    return '';
  };

  const title = getMetaText(['dc:title', 'title']) || titleFromFilename(file.name);
  const author = getMetaText(['dc:creator', 'creator']) || 'Unknown author';
  const description = getMetaText(['dc:description', 'description']) || undefined;

  // Build manifest map
  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  const itemEls = opfDoc.querySelectorAll('manifest > item');
  itemEls.forEach((item) => {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) {
      manifest.set(id, {
        href,
        mediaType: item.getAttribute('media-type') || '',
        properties: item.getAttribute('properties') || '',
      });
    }
  });

  // Extract cover image if available
  let coverUrl: string | undefined;
  let coverHref: string | undefined;
  manifest.forEach((m) => {
    if (!coverHref && m.properties.includes('cover-image')) {
      coverHref = m.href;
    }
  });
  if (!coverHref) {
    const metaCover = opfDoc.querySelector('meta[name="cover"]');
    const coverId = metaCover?.getAttribute('content');
    if (coverId && manifest.has(coverId)) {
      coverHref = manifest.get(coverId)!.href;
    }
  }
  if (!coverHref) {
    manifest.forEach((m, id) => {
      if (!coverHref && m.mediaType.startsWith('image/') && /cover/i.test(`${id} ${m.href}`)) {
        coverHref = m.href;
      }
    });
  }
  if (coverHref) {
    const resolvedCover = resolveZipPath(opfPath, coverHref);
    const coverFile = zip.file(resolvedCover);
    if (coverFile) {
      const b64 = await coverFile.async('base64');
      coverUrl = `data:${mimeFromName(resolvedCover)};base64,${b64}`;
    }
  }

  // Extract chapters along spine
  const spineIds: string[] = [];
  opfDoc.querySelectorAll('spine > itemref').forEach((ref) => {
    const idref = ref.getAttribute('idref');
    if (idref) spineIds.push(idref);
  });

  const chapters: Chapter[] = [];
  for (const id of spineIds) {
    const item = manifest.get(id);
    if (!item) continue;
    const itemPath = resolveZipPath(opfPath, item.href);
    const entry = zip.file(itemPath);
    if (!entry) continue;
    const xhtml = await entry.async('text');
    const parsed = extractParagraphsFromHtml(xhtml);

    // Check for embedded chapter images (keep up to 2 lightweight ones if present)
    const illustrations: ChapterIllustration[] = [];
    const htmlDoc = new DOMParser().parseFromString(xhtml, 'text/html');
    const imgs = Array.from(htmlDoc.querySelectorAll('img')).slice(0, 2);
    for (let imgIdx = 0; imgIdx < imgs.length; imgIdx++) {
      const src = imgs[imgIdx].getAttribute('src');
      if (!src || src.startsWith('http')) continue;
      const imgPath = resolveZipPath(itemPath, src);
      const imgFile = zip.file(imgPath);
      if (imgFile) {
        const b64 = await imgFile.async('base64');
        // Skip tiny icons or massive >2MB inline assets
        if (b64.length > 4000 && b64.length < 2_500_000) {
          illustrations.push({
            id: makeId('emb'),
            title: imgs[imgIdx].getAttribute('alt') || `Plate ${imgIdx + 1}`,
            sourceName: 'Embedded',
            url: `data:${mimeFromName(imgPath)};base64,${b64}`,
            caption: imgs[imgIdx].getAttribute('alt') || 'Original edition plate',
            afterParagraphIndex: imgIdx === 0 ? 0 : Math.min(4, Math.max(1, parsed.paragraphs.length - 1)),
          });
        }
      }
    }

    const words = countWords(parsed.paragraphs);
    // Skip empty or ultra-short cover/nav stubs
    if (words < 20 && illustrations.length === 0) continue;

    chapters.push({
      id: makeId('ch'),
      index: chapters.length,
      title: parsed.title || `Chapter ${chapters.length + 1}`,
      paragraphs: parsed.paragraphs.length > 0 ? parsed.paragraphs : ['(Illustrated plate)'],
      wordCount: words,
      illustrations,
    });
  }

  if (chapters.length === 0) {
    throw new Error('No readable chapters found inside this EPUB.');
  }

  const totalWords = chapters.reduce((acc, ch) => acc + ch.wordCount, 0);
  return {
    id: makeId('book'),
    title,
    author,
    format: 'EPUB',
    fileName: file.name,
    fileSizeBytes: file.size,
    sourceType: 'imported',
    folderPath,
    coverUrl,
    accentColor: pickAccent(title),
    description,
    addedAt: Date.now(),
    currentChapterIndex: 0,
    currentPageInChapter: 0,
    chapters,
    totalWords,
  };
}

async function parsePdf(file: File, folderPath?: string): Promise<Book> {
  const pdfjsLib = await import('pdfjs-dist');
  const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;

  const buffer = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;

  let docTitle = titleFromFilename(file.name);
  let docAuthor = 'Unknown author';
  try {
    const meta = await pdf.getMetadata();
    const info = meta.info as Record<string, unknown> | undefined;
    if (info?.Title && typeof info.Title === 'string' && info.Title.trim()) {
      docTitle = cleanText(info.Title);
    }
    if (info?.Author && typeof info.Author === 'string' && info.Author.trim()) {
      docAuthor = cleanText(info.Author);
    }
  } catch {
    // ignore missing metadata
  }

  const pagesPerChapter = 4;
  const maxPages = Math.min(pdf.numPages, 120);
  const chapters: Chapter[] = [];
  let collected: string[] = [];

  for (let p = 1; p <= maxPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    for (const item of content.items) {
      if ('str' in item) {
        currentLine += item.str;
        if (item.hasEOL) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = '';
        } else {
          currentLine += ' ';
        }
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const joined = cleanText(lines.join(' '));
    if (joined.length > 0) {
      // Split long page strings into readable paragraph chunks
      const sentences = joined.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [joined];
      let buf = '';
      for (const s of sentences) {
        if ((buf + s).length > 480 && buf.trim().length > 80) {
          collected.push(buf.trim());
          buf = s;
        } else {
          buf += s;
        }
      }
      if (buf.trim()) collected.push(buf.trim());
    }

    if (p % pagesPerChapter === 0 || p === maxPages) {
      if (collected.length > 0) {
        const startPage = Math.max(1, p - ((p - 1) % pagesPerChapter));
        chapters.push({
          id: makeId('ch'),
          index: chapters.length,
          title: `Pages ${startPage}–${p}`,
          paragraphs: collected,
          wordCount: countWords(collected),
          illustrations: [],
        });
        collected = [];
      }
    }
  }

  if (chapters.length === 0) {
    throw new Error('Could not extract selectable text from this PDF.');
  }

  return {
    id: makeId('book'),
    title: docTitle,
    author: docAuthor,
    format: 'PDF',
    fileName: file.name,
    fileSizeBytes: file.size,
    sourceType: 'imported',
    folderPath,
    accentColor: pickAccent(docTitle),
    addedAt: Date.now(),
    currentChapterIndex: 0,
    currentPageInChapter: 0,
    chapters,
    totalWords: chapters.reduce((acc, ch) => acc + ch.wordCount, 0),
  };
}

async function parseFb2(file: File, folderPath?: string): Promise<Book> {
  const xml = await file.text();
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const title = cleanText(doc.querySelector('book-title')?.textContent || '') || titleFromFilename(file.name);
  const first = cleanText(doc.querySelector('author first-name')?.textContent || '');
  const last = cleanText(doc.querySelector('author last-name')?.textContent || '');
  const author = [first, last].filter(Boolean).join(' ') || 'Unknown author';

  const sections = Array.from(doc.querySelectorAll('body > section'));
  const chapters: Chapter[] = sections
    .map((sec, idx) => {
      const secTitle = cleanText(sec.querySelector(':scope > title')?.textContent || '') || `Chapter ${idx + 1}`;
      const paragraphs = Array.from(sec.querySelectorAll('p'))
        .map((p) => cleanText(p.textContent || ''))
        .filter((p) => p.length > 0);
      return {
        id: makeId('ch'),
        index: idx,
        title: secTitle,
        paragraphs,
        wordCount: countWords(paragraphs),
        illustrations: [],
      };
    })
    .filter((ch) => ch.paragraphs.length > 0);

  if (chapters.length === 0) {
    return {
      id: makeId('book'),
      title,
      author,
      format: 'FB2',
      fileName: file.name,
      fileSizeBytes: file.size,
      sourceType: 'imported',
      folderPath,
      accentColor: pickAccent(title),
      addedAt: Date.now(),
      currentChapterIndex: 0,
      currentPageInChapter: 0,
      chapters: splitPlainTextIntoChapters(doc.body?.textContent || xml, title),
      totalWords: 0,
    };
  }

  return {
    id: makeId('book'),
    title,
    author,
    format: 'FB2',
    fileName: file.name,
    fileSizeBytes: file.size,
    sourceType: 'imported',
    folderPath,
    accentColor: pickAccent(title),
    addedAt: Date.now(),
    currentChapterIndex: 0,
    currentPageInChapter: 0,
    chapters,
    totalWords: chapters.reduce((acc, ch) => acc + ch.wordCount, 0),
  };
}

export async function parseEbookFile(file: File, folderPath?: string): Promise<Book> {
  const format = detectFormat(file.name);
  if (!format) {
    throw new Error(`Unsupported file format: ${file.name}`);
  }

  if (format === 'EPUB') {
    return parseEpub(file, folderPath);
  }
  if (format === 'PDF') {
    return parsePdf(file, folderPath);
  }
  if (format === 'FB2') {
    return parseFb2(file, folderPath);
  }
  if (format === 'HTML') {
    const raw = await file.text();
    const extracted = extractParagraphsFromHtml(raw);
    const title = extracted.title || titleFromFilename(file.name);
    const chapters: Chapter[] = [
      {
        id: makeId('ch'),
        index: 0,
        title,
        paragraphs: extracted.paragraphs.length > 0 ? extracted.paragraphs : ['Empty document.'],
        wordCount: countWords(extracted.paragraphs),
        illustrations: [],
      },
    ];
    return {
      id: makeId('book'),
      title,
      author: 'Local document',
      format: 'HTML',
      fileName: file.name,
      fileSizeBytes: file.size,
      sourceType: 'imported',
      folderPath,
      accentColor: pickAccent(title),
      addedAt: Date.now(),
      currentChapterIndex: 0,
      currentPageInChapter: 0,
      chapters,
      totalWords: chapters.reduce((acc, ch) => acc + ch.wordCount, 0),
    };
  }

  // TXT or MD
  const raw = await file.text();
  const title = titleFromFilename(file.name);
  const chapters = splitPlainTextIntoChapters(raw, title);
  return {
    id: makeId('book'),
    title,
    author: 'Local manuscript',
    format,
    fileName: file.name,
    fileSizeBytes: file.size,
    sourceType: 'imported',
    folderPath,
    accentColor: pickAccent(title),
    addedAt: Date.now(),
    currentChapterIndex: 0,
    currentPageInChapter: 0,
    chapters,
    totalWords: chapters.reduce((acc, ch) => acc + ch.wordCount, 0),
  };
}
