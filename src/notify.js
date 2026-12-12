const kr = (n) => (n == null ? null : `${n.toLocaleString('da-DK')} kr.`);

export function formatListing(l) {
  const facts = [
    kr(l.price),
    l.area && `${l.area} m²`,
    l.rooms && `${l.rooms} vær.`,
    l.monthly && `${kr(l.monthly)}/md`,
  ].filter(Boolean).join(' · ');
  const lines = [facts, l.title && l.title !== l.address ? l.title : null, `${l.source}${l.realtor ? ' – ' + l.realtor : ''}`];
  return {
    title: `Ny andel: ${l.address}`,
    message: lines.filter(Boolean).join('\n'),
  };
}

/** Publish via ntfy's JSON API so æ/ø/å in titles survive. */
export async function sendNtfy(listing, { server, topic, dryRun }) {
  const { title, message } = formatListing(listing);
  const body = {
    topic,
    title,
    message,
    click: listing.url,
    tags: ['house'],
    priority: 4,
    actions: [{ action: 'view', label: 'Åbn annonce', url: listing.url }],
  };
  if (listing.image) body.attach = listing.image;

  if (dryRun) {
    console.log(`[dry-run] ${title}\n          ${message.replace(/\n/g, '\n          ')}\n          ${listing.url}`);
    return;
  }
  const res = await fetch(server, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`ntfy HTTP ${res.status}: ${await res.text()}`);
}

export async function sendText(title, message, opts) {
  if (opts.dryRun) return console.log(`[dry-run] ${title}: ${message}`);
  const res = await fetch(opts.server, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: opts.topic, title, message, tags: ['house'] }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`ntfy HTTP ${res.status}: ${await res.text()}`);
}
