# andel-watcher

Sends a push notification to your phone when a new andelsbolig in København or
Frederiksberg comes up for sale. It runs on GitHub Actions every 10 minutes, so
it keeps working while your computer is off.

## What it watches

| Source | What's there | How |
|---|---|---|
| [Boligsiden](https://www.boligsiden.dk) | Every andel sold through a realtor (home, EDC, Nybolig, danbolig, …) | Public search API |
| [andelsboliger.dk](https://www.andelsboliger.dk) | Andels sold privately, without a realtor | Reads the listing pages (first 5 pages each run, every page once a day) |

Not covered: Boliga (blocks automated access) and andels sold through a
forening's own venteliste, which never get listed publicly.

## Setup (about 5 minutes)

1. **Phone:** install the **ntfy** app (iOS/Android) → **+** → subscribe to your
   topic. The topic name works like a password: anyone who knows it can read
   your alerts, so keep it random and don't commit it.
2. **GitHub:** create a new empty repository (public is best: see *Cost* below)
   and push this folder to it:
   ```
   git remote add origin https://github.com/<you>/andel-watcher.git
   git push -u origin main
   ```
3. **Secret:** in the repo, go to **Settings → Secrets and variables → Actions →
   New repository secret**. Name it `NTFY_TOPIC` and set the value to your topic.
4. **Test it:** go to **Actions → Watch for new andelsboliger → Run workflow**.
   The run should go green within a minute. After that it runs on its own.

## Tuning what you get

Edit `config.json` (on github.com, or locally and push). `null` means "no limit".

```jsonc
{
  "municipalities": ["København", "Frederiksberg"], // Boligsiden search area
  "zipRanges": [[1000, 2500], [2700, 2700], [2720, 2720]], // Kbh + Frb postcodes
  "minPrice": null,   // kr., e.g. 1000000
  "maxPrice": null,   // kr., e.g. 3000000
  "minArea": null,    // m²
  "maxArea": null,
  "minRooms": null,   // andelsboliger.dk doesn't show rooms, so those listings always pass
  "andelsboliger": { "areaPath": "/andel/koebenhavn", "pagesPerRun": 5 }
}
```

To narrow to neighbourhoods, shrink `zipRanges`, e.g. Nørrebro + Østerbro only:
`[[2100, 2100], [2200, 2200]]`.

Listings that fail the filter are still remembered, so loosening the filter later
won't flood you with old listings. It only affects new ones.

## Running it locally

Node 20 or newer, no dependencies:

```
DRY_RUN=1 node src/index.js        # print what would be sent
NTFY_TOPIC=your-topic node src/index.js
DEEP=1 DRY_RUN=1 node src/index.js # read every page
```

`data/seen.json` holds every listing already seen. The workflow commits it back
after each run. Delete it to start over: the next run records everything that's
already for sale without notifying you, then sends a single "Andel-watcher kører ✅".

## Cost and limits

- **Public repo:** GitHub Actions is free, with no limit.
- **Private repo:** 2,000 free minutes a month, and every-10-minutes uses about
  4,300. Change the cron in `.github/workflows/watch.yml` to `*/30 * * * *`.
- GitHub often starts scheduled runs 5–15 minutes late when it's busy.
- GitHub pauses schedules in repos with no commits for 60 days. The bot's
  commits to `seen.json` normally keep it active. If it ever stops, re-enable
  it under Actions.
- If a site changes its layout, that run fails and GitHub emails you.
