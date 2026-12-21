import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared Gemini client for grounded web search & query curation
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS narration
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const ALLOWED_PROXY_HOSTS = new Set([
  'upload.wikimedia.org',
  'commons.wikimedia.org',
  'www.artic.edu',
  'images.metmuseum.org',
  'collectionapi.metmuseum.org',
]);

const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

interface IllustrationCandidate {
  id: string;
  title: string;
  artist?: string;
  sourceName: 'Wikimedia Commons' | 'Art Institute of Chicago';
  imageUrl: string;
  proxiedUrl: string;
  sourceUrl: string;
  license?: string;
  width?: number;
  height?: number;
  caption: string;
  queryUsed: string;
}

interface CitationLink {
  url: string;
  title?: string;
}

function makeProxiedUrl(rawUrl: string): string {
  return `/api/illustrations/proxy?url=${encodeURIComponent(rawUrl)}`;
}

function stripHtmlTags(input: string): string {
  return input.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractFallbackQueries(
  bookTitle: string,
  chapterTitle: string,
  chapterExcerpt: string,
  customQuery?: string
): string[] {
  if (customQuery && customQuery.trim().length > 0) {
    const clean = customQuery.trim().slice(0, 80);
    return [`${clean} engraving drawing`, clean];
  }
  const stop = new Set([
    'chapter', 'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'were',
    'was', 'have', 'had', 'been', 'their', 'they', 'when', 'where', 'which', 'about',
    'would', 'could', 'should', 'through', 'before', 'after', 'under', 'over', 'again',
    'part', 'book', 'section', 'page', 'one', 'two', 'three', 'four', 'five',
  ]);
  const combined = `${chapterTitle} ${chapterExcerpt.slice(0, 260)}`
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !stop.has(w));
  const unique = Array.from(new Set(combined)).slice(0, 5);
  const shortPhrase = unique.slice(0, 3).join(' ');
  const altPhrase = `${bookTitle.split(/\s+/).slice(0, 3).join(' ')} ${unique.slice(0, 2).join(' ')}`.trim();
  const list = [
    shortPhrase ? `${shortPhrase} engraving` : `${bookTitle} illustration`,
    altPhrase ? `${altPhrase} drawing` : 'vintage literary ink illustration',
  ];
  return Array.from(new Set(list.filter(Boolean)));
}

async function generateSearchQueriesWithGrounding(
  bookTitle: string,
  author: string,
  chapterTitle: string,
  chapterExcerpt: string,
  customQuery?: string
): Promise<{ queries: string[]; citations: CitationLink[]; note?: string }> {
  if (!process.env.GEMINI_API_KEY) {
    return {
      queries: extractFallbackQueries(bookTitle, chapterTitle, chapterExcerpt, customQuery),
      citations: [],
      note: 'Using direct archive keyword search.',
    };
  }

  try {
    const prompt = customQuery?.trim()
      ? `The reader wants authentic drawings, engravings, etchings, or classic ink illustrations matching: "${customQuery.trim()}" (from the book "${bookTitle}" by ${author || 'Unknown'}, chapter "${chapterTitle}").
Search the web briefly for visual motifs and historic illustration terms, then return ONLY a JSON object with this exact shape (no markdown fences):
{"queries":["query 1","query 2","query 3"]}
Each query should be 2 to 4 concrete visual nouns (plus a style word like engraving, woodcut, etching, or drawing) suitable for searching Wikimedia Commons and museum print archives. Avoid abstract words.`
      : `You are helping illustrate a chapter of "${bookTitle}" by ${author || 'Unknown'}.
Chapter title: "${chapterTitle}"
Excerpt: "${chapterExcerpt.slice(0, 750).replace(/\s+/g, ' ')}"

Use web search if helpful to identify classic literary imagery or historic engravings associated with this book and chapter.
Return ONLY a JSON object with this exact shape (no markdown fences):
{"queries":["query 1","query 2","query 3"]}
Each query should be 2 to 4 concrete visual nouns (e.g., "Victorian steamship ocean engraving", "sled dog snowy forest woodcut", "antique brass pocket watch drawing") ideal for searching Wikimedia Commons and Art Institute of Chicago public-domain drawings.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      tools: [{ type: 'google_search' }],
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const citations: CitationLink[] = [];
    const seenUrls = new Set<string>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                seenUrls.add(ann.url);
                citations.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }

    const rawText = (interaction.output_text ?? '').trim();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as { queries?: unknown };
      if (Array.isArray(parsed.queries)) {
        const cleanQueries = parsed.queries
          .filter((q): q is string => typeof q === 'string' && q.trim().length > 2)
          .map((q) => q.trim().slice(0, 80))
          .slice(0, 3);
        if (cleanQueries.length > 0) {
          return { queries: cleanQueries, citations: citations.slice(0, 6) };
        }
      }
    }

    return {
      queries: extractFallbackQueries(bookTitle, chapterTitle, chapterExcerpt, customQuery),
      citations: citations.slice(0, 6),
    };
  } catch (err) {
    console.warn('Gemini grounded query generation fallback:', err instanceof Error ? err.message : err);
    return {
      queries: extractFallbackQueries(bookTitle, chapterTitle, chapterExcerpt, customQuery),
      citations: [],
      note: 'Web grounding was unavailable; searched public archives directly.',
    };
  }
}

async function searchWikimediaCommons(query: string): Promise<IllustrationCandidate[]> {
  const endpoint = new URL('https://commons.wikimedia.org/w/api.php');
  endpoint.searchParams.set('action', 'query');
  endpoint.searchParams.set('generator', 'search');
  endpoint.searchParams.set('gsrnamespace', '6');
  endpoint.searchParams.set('gsrlimit', '8');
  endpoint.searchParams.set('gsrsearch', `${query} filetype:bitmap`);
  endpoint.searchParams.set('prop', 'imageinfo');
  endpoint.searchParams.set('iiprop', 'url|size|mime|extmetadata');
  endpoint.searchParams.set('iiurlwidth', '960');
  endpoint.searchParams.set('format', 'json');
  endpoint.searchParams.set('origin', '*');

  const resp = await fetch(endpoint.toString(), {
    headers: {
      'User-Agent': 'FolioEbookReader/1.0 (https://folio.local; editorial archive lookup)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(7000),
  });

  if (!resp.ok) return [];
  const data = (await resp.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid: number;
          title: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            width?: number;
            height?: number;
            mime?: string;
            descriptionurl?: string;
            extmetadata?: Record<string, { value?: string }>;
          }>;
        }
      >;
    };
  };

  const pages = Object.values(data.query?.pages ?? {});
  const badTitlePattern = /\b(logo|icon|flag|coat of arms|seal|map|chart|diagram|signature|stamp|coin|button|banner|pdf)\b/i;

  const results: IllustrationCandidate[] = [];
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const imgUrl = info.thumburl || info.url;
    if (!imgUrl) continue;
    try {
      const parsed = new URL(imgUrl);
      if (!ALLOWED_PROXY_HOSTS.has(parsed.hostname)) continue;
    } catch {
      continue;
    }
    if (!info.mime || !/^image\/(jpeg|png|webp)$/i.test(info.mime)) continue;
    const cleanTitle = page.title.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim();
    if (badTitlePattern.test(cleanTitle)) continue;

    const w = info.width ?? 0;
    const h = info.height ?? 0;
    if (w < 320 || h < 220) continue;
    const ratio = w / h;
    if (ratio > 2.4 || ratio < 0.45) continue;

    const artist = stripHtmlTags(info.extmetadata?.Artist?.value ?? '').slice(0, 80);
    const license = stripHtmlTags(info.extmetadata?.LicenseShortName?.value ?? 'Public domain').slice(0, 48);
    const desc = stripHtmlTags(info.extmetadata?.ImageDescription?.value ?? '').slice(0, 140);

    results.push({
      id: `wm-${page.pageid}`,
      title: cleanTitle.slice(0, 90),
      artist: artist || undefined,
      sourceName: 'Wikimedia Commons',
      imageUrl: imgUrl,
      proxiedUrl: makeProxiedUrl(imgUrl),
      sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/?curid=${page.pageid}`,
      license,
      width: w,
      height: h,
      caption: desc || cleanTitle,
      queryUsed: query,
    });
  }
  return results;
}

async function searchArtInstituteOfChicago(query: string): Promise<IllustrationCandidate[]> {
  const endpoint = new URL('https://api.artic.edu/api/v1/artworks/search');
  endpoint.searchParams.set('q', query);
  endpoint.searchParams.set('fields', 'id,title,artist_title,image_id,artwork_type_title,medium_display,date_display,is_public_domain');
  endpoint.searchParams.set('query[term][is_public_domain]', 'true');
  endpoint.searchParams.set('limit', '6');

  const resp = await fetch(endpoint.toString(), {
    headers: {
      'User-Agent': 'FolioEbookReader/1.0',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(7000),
  });
  if (!resp.ok) return [];

  const data = (await resp.json()) as {
    config?: { iiif_url?: string };
    data?: Array<{
      id: number;
      title?: string;
      artist_title?: string;
      image_id?: string;
      artwork_type_title?: string;
      medium_display?: string;
      date_display?: string;
    }>;
  };

  const iiifBase = data.config?.iiif_url || 'https://www.artic.edu/iiif/2';
  const results: IllustrationCandidate[] = [];

  for (const item of data.data ?? []) {
    if (!item.image_id) continue;
    const typeAndMedium = `${item.artwork_type_title ?? ''} ${item.medium_display ?? ''}`.toLowerCase();
    // Prefer drawings, prints, engravings, etchings, lithographs, woodcuts, watercolors
    if (
      typeAndMedium &&
      !/(print|drawing|engraving|etching|woodcut|lithograph|ink|graphite|chalk|charcoal|book|watercolor|plate)/i.test(
        typeAndMedium
      )
    ) {
      continue;
    }
    const imgUrl = `${iiifBase}/${item.image_id}/full/843,/0/default.jpg`;
    try {
      const parsed = new URL(imgUrl);
      if (!ALLOWED_PROXY_HOSTS.has(parsed.hostname)) continue;
    } catch {
      continue;
    }
    const title = (item.title || 'Untitled plate').trim().slice(0, 90);
    const caption = [title, item.date_display, item.medium_display].filter(Boolean).join(' · ').slice(0, 140);

    results.push({
      id: `artic-${item.id}`,
      title,
      artist: item.artist_title || undefined,
      sourceName: 'Art Institute of Chicago',
      imageUrl: imgUrl,
      proxiedUrl: makeProxiedUrl(imgUrl),
      sourceUrl: `https://www.artic.edu/artworks/${item.id}`,
      license: 'Public domain (CC0)',
      caption,
      queryUsed: query,
    });
  }
  return results;
}

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    ttsAvailable: Boolean(process.env.GEMINI_API_KEY),
    groundingAvailable: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.post('/api/illustrations/search', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      bookTitle?: string;
      author?: string;
      chapterTitle?: string;
      chapterExcerpt?: string;
      customQuery?: string;
      limit?: number;
    };

    const bookTitle = typeof body.bookTitle === 'string' ? body.bookTitle.slice(0, 140) : '';
    const author = typeof body.author === 'string' ? body.author.slice(0, 100) : '';
    const chapterTitle = typeof body.chapterTitle === 'string' ? body.chapterTitle.slice(0, 140) : '';
    const chapterExcerpt = typeof body.chapterExcerpt === 'string' ? body.chapterExcerpt.slice(0, 1200) : '';
    const customQuery = typeof body.customQuery === 'string' ? body.customQuery.slice(0, 120) : undefined;
    const limit = Math.min(Math.max(Number(body.limit) || 6, 1), 10);

    const { queries, citations, note } = await generateSearchQueriesWithGrounding(
      bookTitle,
      author,
      chapterTitle,
      chapterExcerpt,
      customQuery
    );

    const batchPromises = queries.flatMap((q) => [
      searchWikimediaCommons(q).catch(() => [] as IllustrationCandidate[]),
      searchArtInstituteOfChicago(q).catch(() => [] as IllustrationCandidate[]),
    ]);

    const settled = await Promise.all(batchPromises);
    const merged: IllustrationCandidate[] = [];
    const seen = new Set<string>();

    // Interleave Wikimedia + Art Institute for richer variety
    for (const list of settled) {
      for (const item of list) {
        if (!seen.has(item.id) && !seen.has(item.imageUrl)) {
          seen.add(item.id);
          seen.add(item.imageUrl);
          merged.push(item);
        }
      }
    }

    // If strict search yielded very few results, run one broader Wikimedia drawing query
    if (merged.length < 2) {
      const broadTerm = customQuery?.trim() || `${bookTitle.split(/\s+/).slice(0, 2).join(' ')} illustration`;
      const extra = await searchWikimediaCommons(broadTerm).catch(() => []);
      for (const item of extra) {
        if (!seen.has(item.id) && !seen.has(item.imageUrl)) {
          seen.add(item.id);
          seen.add(item.imageUrl);
          merged.push(item);
        }
      }
    }

    res.json({
      queries,
      candidates: merged.slice(0, limit),
      citations,
      note,
    });
  } catch (err) {
    console.error('Illustration search failed:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to search for chapter drawings right now.',
    });
  }
});

app.get('/api/illustrations/proxy', async (req: Request, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  if (!rawUrl) {
    res.status(400).send('Missing url');
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).send('Invalid url');
    return;
  }

  if (parsed.protocol !== 'https:' || !ALLOWED_PROXY_HOSTS.has(parsed.hostname)) {
    res.status(403).send('Host not permitted');
    return;
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'FolioEbookReader/1.0 (https://folio.local; editorial archive proxy)',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!upstream.ok) {
      res.status(upstream.status).send('Image unavailable');
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      res.status(415).send('Unexpected content type');
      return;
    }

    const arrayBuf = await upstream.arrayBuffer();
    if (arrayBuf.byteLength > 8 * 1024 * 1024) {
      res.status(413).send('Image too large');
      return;
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(Buffer.from(arrayBuf));
  } catch (err) {
    console.warn('Proxy image fetch error:', err instanceof Error ? err.message : err);
    res.status(502).send('Image proxy failed');
  }
});

app.post('/api/tts/narrate', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Studio voice narration requires a Gemini API key configured in Settings > Secrets. Use Device Voice for instant offline reading.',
      });
      return;
    }

    const body = req.body as {
      text?: string;
      voice?: string;
      style?: string;
    };

    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Text is required for narration.' });
      return;
    }

    const safeText = text.slice(0, 1800);
    const voice = typeof body.voice === 'string' && ALLOWED_VOICES.has(body.voice) ? body.voice : 'Kore';
    const style =
      typeof body.style === 'string' && body.style.trim().length > 0
        ? body.style.trim().slice(0, 120)
        : 'Warm, calm, articulate audiobook narrator with natural pacing';

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: safeText,
          annotations: [
            {
              type: 'speech_metadata',
              style,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'en-US',
            voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'No audio returned from speech engine.' });
      return;
    }

    const wavBuffer = Buffer.from(audio.data, 'base64');
    res.setHeader('Content-Type', audio.mime_type || 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.send(wavBuffer);
  } catch (err) {
    console.error('TTS narration error:', err);
    const msg = err instanceof Error ? err.message : 'Unable to generate narration audio.';
    const status = /429|RESOURCE_EXHAUSTED/i.test(msg)
      ? 429
      : /403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)
      ? 403
      : 500;
    res.status(status).json({ error: msg });
  }
});

async function start() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const clientDir = fs.existsSync(path.join(distDir, 'index.html'))
      ? distDir
      : path.resolve(__dirname, 'dist');
    app.use(express.static(clientDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(clientDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Folio server running at http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
