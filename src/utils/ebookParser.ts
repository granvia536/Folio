import JSZip from 'jszip';
import type { Book, BookFormat, Chapter, ChapterIllustration } from '../types';
import { lookupBookCover } from './coverLookup';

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

  // Remove non-content elements
  doc.querySelectorAll('script, style, nav, head, svg, noscript').forEach((el) => el.remove());

  const headingEl = doc.querySelector('h1, h2, h3');
  const title = headingEl ? cleanText(headingEl.textContent || '') : '';

  const BLOCK_TAGS = new Set([
    'P', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'PRE', 'DT', 'DD',
  ]);
  const CONTAINER_TAGS = new Set(['DIV', 'SECTION', 'ARTICLE', 'MAIN', 'ASIDE', 'BODY', 'CENTER']);

  const blocks: string[] = [];

  const hasBlockChild = (el: Element): boolean => {
    for (const child of Array.from(el.children)) {
      if (BLOCK_TAGS.has(child.tagName) || hasBlockChild(child)) return true;
    }
    return false;
  };

  const walk = (node: Element) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const txt = cleanText(child.textContent || '');
        if (txt.length >= 2 && node === doc.body) {
          blocks.push(txt);
        }
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as Element;
      if (el === headingEl) continue;

      if (BLOCK_TAGS.has(el.tagName)) {
        if (hasBlockChild(el)) {
          walk(el);
        } else {
          const text = cleanText(el.textContent || '');
          if (text.length >= 2) blocks.push(text);
        }
      } else if (CONTAINER_TAGS.has(el.tagName)) {
        if (hasBlockChild(el)) {
          walk(el);
        } else {
          const html = el.innerHTML || '';
          if (/<br\s*\/?>/i.test(html)) {
            html
              .split(/<br\s*\/?>/i)
              .map((chunk) => {
                const tmp = parser.parseFromString(chunk, 'text/html');
                return cleanText(tmp.body.textContent || '');
              })
              .filter((t) => t.length >= 2)
              .forEach((t) => blocks.push(t));
          } else {
            const text = cleanText(el.textContent || '');
            if (text.length >= 2) blocks.push(text);
          }
        }
      } else if (el.tagName === 'BR') {
        continue;
      } else {
        const text = cleanText(el.textContent || '');
        if (text.length >= 2) blocks.push(text);
      }
    }
  };

  if (doc.body) {
    walk(doc.body);
  }

  // Final safety fallback if HTML was non-standard
  if (blocks.length === 0 && doc.body) {
    const raw = doc.body.textContent || '';
    raw
      .split(/\n{2,}/)
      .map((p) => cleanText(p))
      .filter((p) => p.length > 0)
      .forEach((p) => blocks.push(p));
  }

  // Deduplicate exact adjacent repeats
  const deduped: string[] = [];
  for (const b of blocks) {
    if (deduped[deduped.length - 1] !== b) {
      deduped.push(b);
    }
  }

  return { title, paragraphs: deduped };
}

function mimeFromName(pathName: string): string {
  const lower = pathName.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

function findZipFile(zip: JSZip, targetPath: string): JSZip.JSZipObject | null {
  const direct = zip.file(targetPath);
  if (direct) return direct;
  const normalized = targetPath.replace(/\\/g, '/').replace(/^\//, '').toLowerCase();
  const decoded = decodeURIComponent(normalized);
  for (const name of Object.keys(zip.files)) {
    const key = name.replace(/\\/g, '/').toLowerCase();
    if (key === normalized || key === decoded) {
      return zip.files[name];
    }
  }
  return null;
}

async function parseEpub(file: File, folderPath?: string): Promise<Book> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  // Locate OPF path from META-INF/container.xml
  const containerEntry = findZipFile(zip, 'META-INF/container.xml');
  if (!containerEntry) {
    throw new Error('Invalid EPUB: missing container.xml');
  }
  const containerXml = await containerEntry.async('text');
  const xmlParser = new DOMParser();
  const containerDoc = xmlParser.parseFromString(containerXml, 'application/xml');
  const rootfileEl = containerDoc.getElementsByTagName('rootfile')[0] || containerDoc.querySelector('rootfile');
  const opfPath = rootfileEl?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('Invalid EPUB: could not locate package OPF file');
  }

  const opfEntry = findZipFile(zip, opfPath);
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

  // Build namespace-safe manifest map
  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  const itemEls = Array.from(opfDoc.getElementsByTagName('item'));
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
    const metas = Array.from(opfDoc.getElementsByTagName('meta'));
    const metaCover = metas.find((m) => m.getAttribute('name') === 'cover');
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
    const coverFile = findZipFile(zip, resolvedCover);
    if (coverFile) {
      const b64 = await coverFile.async('base64');
      coverUrl = `data:${mimeFromName(resolvedCover)};base64,${b64}`;
    }
  }

  if (!coverUrl) coverUrl = await lookupBookCover(title, author);

  // Extract chapters along spine (namespace-safe)
  const spineIds: string[] = [];
  Array.from(opfDoc.getElementsByTagName('itemref')).forEach((ref) => {
    const idref = ref.getAttribute('idref');
    if (idref) spineIds.push(idref);
  });

  const chapters: Chapter[] = [];
  for (const id of spineIds) {
    const item = manifest.get(id);
    if (!item) continue;
    const itemPath = resolveZipPath(opfPath, item.href);
    const entry = findZipFile(zip, itemPath);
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
      const imgFile = findZipFile(zip, imgPath);
      if (imgFile) {
        const b64 = await imgFile.async('base64');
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
    // Keep any meaningful section or illustrated plate
    if (words < 5 && illustrations.length === 0) continue;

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
    coverLookupAttempted: true,
    coverLookupVersion: 2,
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

  let coverUrl = await lookupBookCover(docTitle, docAuthor);
  if (!coverUrl && pdf.numPages > 0) {
    try {
      const firstPage = await pdf.getPage(1);
      const viewport = firstPage.getViewport({ scale: 1.15 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext('2d');
      if (context) {
        await firstPage.render({ canvas, canvasContext: context, viewport }).promise;
        coverUrl = canvas.toDataURL('image/jpeg', 0.88);
      }
      canvas.width = 0;
      canvas.height = 0;
    } catch {
      // If the PDF page cannot be rendered, the library uses its normal fallback cover.
    }
  }

  const pagesPerChapter = 6;
  const maxPages = pdf.numPages;
  const chapters: Chapter[] = [];
  let collected: string[] = [];

  for (let p = 1; p <= maxPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();

    // Group text items into real paragraphs using Y-coordinate gaps
    let lastY: number | null = null;
    let paraBuf = '';
    const pageParas: string[] = [];

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = Array.isArray(item.transform) ? Number(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 16) {
        const flushed = cleanText(paraBuf);
        if (flushed) pageParas.push(flushed);
        paraBuf = item.str;
      } else {
        if (paraBuf && !paraBuf.endsWith('-') && !paraBuf.endsWith(' ')) {
          paraBuf += ' ';
        } else if (paraBuf.endsWith('-')) {
          paraBuf = paraBuf.slice(0, -1);
        }
        paraBuf += item.str;
      }
      if (y !== null) lastY = y;
      if (item.hasEOL) {
        paraBuf += ' ';
      }
    }
    const lastFlushed = cleanText(paraBuf);
    if (lastFlushed) pageParas.push(lastFlushed);

    for (const rawP of pageParas) {
      if (rawP.length > 520) {
        const sentences = rawP.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [rawP];
        let buf = '';
        for (const s of sentences) {
          if ((buf + s).length > 460 && buf.trim().length > 80) {
            collected.push(buf.trim());
            buf = s;
          } else {
            buf += s;
          }
        }
        if (buf.trim()) collected.push(buf.trim());
      } else if (rawP.length > 0) {
        collected.push(rawP);
      }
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
    coverUrl,
    coverLookupAttempted: true,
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

  if (format === 'EPUB') return parseEpub(file, folderPath);
  if (format === 'PDF') return parsePdf(file, folderPath);

  let book: Book;
  if (format === 'FB2') {
    book = await parseFb2(file, folderPath);
  } else if (format === 'HTML') {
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
    book = {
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
  } else {
    // TXT or MD
    const raw = await file.text();
    const title = titleFromFilename(file.name);
    const chapters = splitPlainTextIntoChapters(raw, title);
    book = {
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

  book.coverUrl = await lookupBookCover(book.title, book.author);
  book.coverLookupAttempted = true;
  book.coverLookupVersion = 2;
  return book;
}
