/**
 * Finds a cover for an imported book. Spanish-language editions are preferred
 * first, then broader catalogue matches. Images are stored as data URLs when
 * the image host permits downloading, so they remain available offline.
 */
function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function titleScore(wanted: string, candidate: string): number {
  const a = normalize(wanted);
  const b = normalize(candidate);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (b.includes(a) || a.includes(b)) return 0.88;
  const aw = new Set(a.split(' '));
  const bw = new Set(b.split(' '));
  const overlap = [...aw].filter((word) => bw.has(word)).length;
  return overlap / Math.max(aw.size, bw.size);
}

async function fetchJson(url: string): Promise<any | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

async function makeOfflineImage(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, { mode: 'cors', signal: controller.signal });
    if (!response.ok) return url;
    const blob = await response.blob();
    if (!blob.type.startsWith('image/') || blob.size > 8 * 1024 * 1024) return url;
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : url);
      reader.onerror = () => resolve(url);
      reader.readAsDataURL(blob);
    });
  } catch {
    // Keep a usable online URL if the image host blocks cross-origin downloads.
    return url;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function lookupBookCover(title: string, author: string): Promise<string | undefined> {
  const cleanTitle = title.trim();
  if (!cleanTitle || cleanTitle.length < 2) return undefined;
  const authorPart = author && author !== 'Unknown author' ? ` inauthor:"${author.replace(/"/g, '')}"` : '';
  const query = encodeURIComponent(`intitle:"${cleanTitle.replace(/"/g, '')}"${authorPart}`);

  // Prefer the Spanish edition where the catalogue has one.
  const googleSpanish = await fetchJson(
    `https://www.googleapis.com/books/v1/volumes?q=${query}&langRestrict=es&maxResults=12&printType=books&projection=lite`
  );
  const googleItems = Array.isArray(googleSpanish?.items) ? googleSpanish.items : [];
  const googleMatch = googleItems
    .map((item: any) => {
      const info = item.volumeInfo ?? {};
      const candidateTitle = [info.title, info.subtitle].filter(Boolean).join(' ');
      const authorMatch = !author || author === 'Unknown author' ||
        (info.authors ?? []).some((name: string) => normalize(name) === normalize(author));
      return { info, score: titleScore(cleanTitle, candidateTitle) + (authorMatch ? 0.12 : -0.5) };
    })
    .filter((item: any) => item.info.imageLinks && item.score >= 0.65)
    .sort((a: any, b: any) => b.score - a.score)[0];

  if (googleMatch?.info?.imageLinks) {
    const links = googleMatch.info.imageLinks;
    const imageUrl = links.extraLarge || links.large || links.medium || links.thumbnail || links.smallThumbnail;
    if (imageUrl) return makeOfflineImage(imageUrl.replace(/^http:/, 'https:'));
  }

  // Open Library is a second source, with Spanish-language editions preferred.
  const openUrl = `https://openlibrary.org/search.json?title=${encodeURIComponent(cleanTitle)}` +
    `${author && author !== 'Unknown author' ? `&author=${encodeURIComponent(author)}` : ''}` +
    `&language=spa&fields=title,author_name,cover_i,language&limit=12`;
  const openData = await fetchJson(openUrl);
  const docs = Array.isArray(openData?.docs) ? openData.docs : [];
  const openMatch = docs
    .map((doc: any) => ({
      doc,
      score: titleScore(cleanTitle, doc.title || '') +
        ((!author || author === 'Unknown author' || (doc.author_name ?? []).some((name: string) =>
          normalize(name) === normalize(author))) ? 0.12 : -0.5),
    }))
    .filter((item: any) => item.doc.cover_i && item.score >= 0.65)
    .sort((a: any, b: any) => b.score - a.score)[0];

  if (openMatch?.doc?.cover_i) {
    return makeOfflineImage(`https://covers.openlibrary.org/b/id/${openMatch.doc.cover_i}-L.jpg`);
  }

  // Broader Google Books fallback for titles without a Spanish catalogue record.
  const googleAny = await fetchJson(
    `https://www.googleapis.com/books/v1/volumes?q=${query}&maxResults=12&printType=books&projection=lite`
  );
  const anyItems = Array.isArray(googleAny?.items) ? googleAny.items : [];
  const anyMatch = anyItems
    .map((item: any) => {
      const info = item.volumeInfo ?? {};
      const candidateTitle = [info.title, info.subtitle].filter(Boolean).join(' ');
      const authorMatch = !author || author === 'Unknown author' ||
        (info.authors ?? []).some((name: string) => normalize(name) === normalize(author));
      return { info, score: titleScore(cleanTitle, candidateTitle) + (authorMatch ? 0.12 : 0) };
    })
    .filter((item: any) => item.info.imageLinks && item.score >= 0.65)
    .sort((a: any, b: any) => b.score - a.score)[0];
  if (anyMatch?.info?.imageLinks) {
    const links = anyMatch.info.imageLinks;
    const imageUrl = links.extraLarge || links.large || links.medium || links.thumbnail || links.smallThumbnail;
    if (imageUrl) return makeOfflineImage(imageUrl.replace(/^http:/, 'https:'));
  }
  return undefined;
}
