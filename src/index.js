import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchBoligsiden } from './sources/boligsiden.js';
import { fetchAndelsboliger } from './sources/andelsboliger.js';
import { sendNtfy, sendText } from './notify.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATE_FILE = path.join(ROOT, 'data', 'seen.json');
const FORGET_AFTER_DAYS = 45; // drop listings we haven't seen for this long
const MAX_PUSHES_PER_RUN = 10;

const SOURCES = {
  boligsiden: fetchBoligsiden,
  andelsboliger: fetchAndelsboliger,
};

const env = (k) => (process.env[k] ?? '').trim();
const truthy = (v) => ['1', 'true', 'yes'].includes(v.toLowerCase());

function matches(l, c) {
  const inRange = (v, min, max) => v == null || ((min == null || v >= min) && (max == null || v <= max));
  if (l.type && !/andel/i.test(l.type)) return false;
  if (l.zip && c.zipRanges?.length && !c.zipRanges.some(([lo, hi]) => l.zip >= lo && l.zip <= hi)) return false;
  return inRange(l.price, c.minPrice, c.maxPrice) && inRange(l.area, c.minArea, c.maxArea) && inRange(l.rooms, c.minRooms, null);
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return { initialized: {}, seen: {} };
  }
}

async function main() {
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
  const state = loadState();
  // Day precision: seen.json then only changes (and gets committed) when a
  // listing appears or once a day, not on every 10-minute run.
  const now = new Date().toISOString().slice(0, 10);
  const ntfy = {
    server: env('NTFY_SERVER') || 'https://ntfy.sh/',
    topic: env('NTFY_TOPIC'),
    dryRun: truthy(env('DRY_RUN')),
  };
  if (!ntfy.topic && !ntfy.dryRun) throw new Error('Set NTFY_TOPIC (or DRY_RUN=1 to just print).');
  const deepRun = truthy(env('DEEP'));

  let failed = false;
  const newlyInitialized = [];

  for (const [name, fetchSource] of Object.entries(SOURCES)) {
    const firstRun = !state.initialized[name];
    let result;
    try {
      // The first run must read everything so existing listings are recorded, not pushed.
      result = await fetchSource(config, { deep: deepRun || firstRun });
    } catch (err) {
      console.error(`✗ ${name}: ${err.message}`);
      failed = true;
      continue;
    }
    const unique = [...new Map(result.listings.map((l) => [l.id, l])).values()];
    const fresh = unique.filter((l) => !state.seen[l.id]);
    const wanted = fresh.filter((l) => matches(l, config));
    console.log(`✓ ${name}: ${unique.length} listings, ${fresh.length} unseen, ${wanted.length} match your criteria`);

    for (const l of unique) {
      if (state.seen[l.id]) state.seen[l.id].last = now;
    }

    if (firstRun) {
      for (const l of fresh) state.seen[l.id] = { first: now, last: now };
      state.initialized[name] = now;
      newlyInitialized.push(`${name}: ${unique.length}`);
      continue;
    }

    // Unwanted listings are remembered too, so loosening criteria later won't flood you.
    for (const l of fresh.filter((l) => !wanted.includes(l))) state.seen[l.id] = { first: now, last: now };

    if (wanted.length > MAX_PUSHES_PER_RUN) {
      await sendText(`${wanted.length} nye andelsboliger`, `Fra ${name}. For mange til at sende én ad gangen – se ${wanted[0].url}`, ntfy);
      for (const l of wanted) state.seen[l.id] = { first: now, last: now };
      continue;
    }
    for (const l of wanted) {
      try {
        await sendNtfy(l, ntfy);
        state.seen[l.id] = { first: now, last: now }; // only mark seen once delivered
      } catch (err) {
        console.error(`✗ push failed for ${l.url}: ${err.message}`);
        failed = true;
      }
    }
  }

  if (newlyInitialized.length) {
    await sendText('Andel-watcher kører ✅', `Nu overvåget (eksisterende annoncer sendes ikke): ${newlyInitialized.join(', ')}. Du får besked, når der kommer nye.`, ntfy);
  }

  const cutoff = Date.now() - FORGET_AFTER_DAYS * 864e5;
  for (const [id, s] of Object.entries(state.seen)) {
    if (Date.parse(s.last) < cutoff) delete state.seen[id];
  }
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1) + '\n');

  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
