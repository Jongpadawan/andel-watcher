// andelsboliger.dk lists andelsboliger sold privately (without a realtor),
// which never show up on Boligsiden. No API, so we parse the listing pages.
import { get, sleep } from '../http.js';

const BASE = 'https://www.andelsboliger.dk';
const PAGE_DELAY_MS = 1500;

const decode = (s) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** "Ca. 2.350.000 kr." -> 2350000, "Ca. 90 m2" -> 90, anything else -> null */
function parseNumber(text) {
  const m = text?.match(/(\d{1,3}(?:\.\d{3})+|\d+)/);
  return m ? Number(m[1].replace(/\./g, '')) : null;
}

export function parseListPage(html) {
  const marker = 'class="ad-list-table-item" data-ad-id="';
  const chunks = html.split(marker).slice(1);
  const listings = [];
  for (const chunk of chunks) {
    const id = chunk.match(/^(\d+)"/)?.[1];
    const path = chunk.match(/data-ad-url="([^"]+)"/)?.[1];
    if (!id || !path) continue;

    const fields = {};
    for (const m of chunk.matchAll(
      /grid-item__label">([\s\S]*?)<\/span>\s*<span class="ad-list-table-item-grid-item__value[^"]*"[^>]*>([\s\S]*?)<\/span>\s*(?:<\/span>\s*)?<\/div>/g,
    )) {
      fields[decode(m[1])] = decode(m[2]);
    }
    const title = decode(chunk.match(/ad-list-table-item__title">([\s\S]*?)<\/div>/)?.[1] ?? '');
    const description = decode(chunk.match(/ad-list-table-item__description">([\s\S]*?)<\/div>/)?.[1] ?? '');
    const zip = Number(description.match(/\b(\d{4})\b/)?.[1]) || null;
    const img = chunk.match(/<img src="([^"]+)"/)?.[1];

    listings.push({
      id: `andelsboliger:${id}`,
      source: 'andelsboliger.dk',
      type: fields['Type'] ?? null,
      address: [fields['Område'], description.replace(/^.*?til salg (på|i) /i, '')].filter(Boolean).join(' – ') || title,
      zip,
      price: parseNumber(fields['Pris']),
      area: parseNumber(fields['Areal']),
      rooms: null,
      monthly: null,
      title,
      realtor: null,
      url: BASE + path,
      image: img ? new URL(img, BASE).href : null,
    });
  }
  const lastPage = Math.max(1, ...[...html.matchAll(/\/pageindex(\d+)"/g)].map((m) => Number(m[1])));
  return { listings, lastPage };
}

/**
 * The site has no "newest first" sort, so normal runs read the first
 * `pagesPerRun` pages and a daily deep run (deep=true) reads all of them.
 */
export async function fetchAndelsboliger(config, { deep = false } = {}) {
  const { areaPath, pagesPerRun } = config.andelsboliger;
  const first = parseListPage(await get(BASE + areaPath, { accept: 'text/html' }));
  const lastPage = deep ? first.lastPage : Math.min(first.lastPage, pagesPerRun);
  const listings = [...first.listings];
  for (let page = 2; page <= lastPage; page++) {
    await sleep(PAGE_DELAY_MS);
    const { listings: more } = parseListPage(await get(`${BASE}${areaPath}/pageindex${page}`, { accept: 'text/html' }));
    listings.push(...more);
  }
  if (listings.length === 0) throw new Error('andelsboliger.dk: parsed 0 listings, the page layout may have changed');
  return { listings, complete: lastPage === first.lastPage };
}
