# TurnZero

Self-hosted availability & session planner for board game groups. Members paint their availability into an endless 30-minute calendar. A configurable group heatmap shows when the most people can play. Sessions come with game voting, notes, `.ics` export and Discord notifications.

- **Endless week/month calendar** with 30-min slots (default range 08:00–24:00, expandable to the full day), 1/3/7-day views depending on screen width
- **4 states per slot**: Available · If needed (*Wenn's sein muss*) · Unavailable · Not answered
- **Paint mode**: click & drag (mouse/pen), explicit paint mode on touch devices, keyboard shortcuts `1`–`5`, `Ctrl/Cmd+Z`, optimistic batched saving, undo
- **Recurring weekly rules** with validity range and pause; **date overrides always win** (including an explicit "not answered"), and "Default" removes an override again
- **Group heatmap** with admin-configurable thresholds (players needed, "almost everyone" tolerance), member filter, per-slot detail (popover / bottom sheet) with the contiguous block and member breakdown
- **Sessions**: proposed/confirmed/cancelled, overlays in week & month view, game suggestions with up-votes, location, snack list, Markdown notes, `.ics` download
- **Day notes**, **Discord webhooks** (embeds, per-event toggles, test button, fault-tolerant delivery)
- **First-visit walkthrough** of the calendar (driver.js), restartable via the ? button
- **German (default) & English**, light/dark mode, Discord login only

## Stack

| | |
|---|---|
| Framework | Next.js 16 (App Router, standalone output), React 19, TypeScript |
| UI | Tailwind CSS v4, shadcn/ui (Base UI), lucide icons, sonner |
| API | tRPC v11 + TanStack Query (end-to-end types, superjson) |
| Data | SQLite (libsql) + Drizzle ORM, SQL migrations in `drizzle/` |
| Auth | Better Auth with Discord OAuth2 (provider-agnostic `account` table) |
| i18n | next-intl (locale from profile → cookie → `de`) |
| Time | Temporal (`temporal-polyfill`) – all slots are UTC instants; rules are wall-clock in their own time zone |
| Tests | Vitest (pure logic) · Playwright (E2E, desktop + mobile) |

Why SQLite: a group planner has very little write traffic. A single file in a Docker volume is the simplest thing to run and back up. Drizzle keeps a move to PostgreSQL possible later.

## Local development

The repo ships a Nix flake (in `nix/`) with Node 24, pnpm, sqlite and Playwright browsers. It lives in a subdirectory because Nix cannot read SHA-256 git repos via `git+file:`:

```bash
nix develop path:./nix   # or `direnv allow` (uses .envrc)
pnpm install
cp .env.example .env.local   # fill in AUTH_SECRET (+ Discord credentials)
pnpm dev             # http://localhost:3000 – migrations run automatically on start
```

Without Nix you need Node 24 and pnpm (`corepack enable`).

For local development without Discord, set `ENABLE_TEST_AUTH=1` in `.env.local` and sign in with:

```bash
curl -c jar -X POST localhost:3000/api/test/login -H 'content-type: application/json' \
  -H 'origin: http://localhost:3000' -d '{"name":"Alice"}'
```

The test login exists **only** when `ENABLE_TEST_AUTH=1` **and** the app is not a production build. In `next build` / Docker it always returns 404.

Useful scripts:

| Script | |
|---|---|
| `pnpm typecheck` | route type generation + `tsc` |
| `pnpm lint` | ESLint |
| `pnpm test:unit` | Vitest (availability resolution incl. DST, heatmap scoring, ICS, Discord payloads/delivery, i18n key parity) |
| `pnpm test:e2e` | Playwright – starts its own dev server on port 3210 with a fresh `data/e2e.db` |
| `pnpm db:generate` | create a new migration after changing `src/server/db/schema.ts` |
| `pnpm db:studio` | Drizzle Studio |

## Discord OAuth2 setup

1. Open <https://discord.com/developers/applications> and choose **New Application**.
2. **OAuth2 → Redirects**: add `${APP_URL}/api/auth/callback/discord`
   (e.g. `http://localhost:3000/api/auth/callback/discord` and `https://games.example.com/api/auth/callback/discord`).
3. Copy **Client ID** and **Client Secret** into `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET`.

Scopes used: `identify`, `email`. Display name and avatar are re-synced on every login.

For notifications, create a webhook in the Discord channel (*Edit channel → Integrations → Webhooks*). Paste its URL in **Group settings → Discord notifications**. Only `https://discord.com/api/webhooks/…` URLs are accepted.

## Configuration

| Variable | Description |
|---|---|
| `APP_URL` | Public URL, e.g. `https://games.example.com` (OAuth callback, links, secure cookies) |
| `DATABASE_URL` | `file:` path of the SQLite DB (Docker: `file:/data/turnzero.db`) |
| `AUTH_SECRET` | Random secret, `openssl rand -base64 32` |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` | Discord OAuth2 app |
| `DEFAULT_TIMEZONE` | Default for new groups/users (`Europe/Zurich`) |
| `TRUST_PROXY` | `true` behind a reverse proxy – client IPs are then read from `X-Forwarded-For` |
| `ENABLE_TEST_AUTH` | Test only, see above |

## Deployment (Docker)

```bash
cp .env.example .env        # set APP_URL, AUTH_SECRET, Discord credentials, TRUST_PROXY=true
docker compose pull && docker compose up -d     # or `up -d --build` to build locally
```

Images are published to GHCR by GitHub Actions:

| Tag | When |
|---|---|
| `ghcr.io/davidemarcoli/turnzero:edge`, `:sha-<commit>` | every push to `main` (after CI passes) |
| `:latest`, `:<version>`, `:<major>.<minor>` | when a release is published |

Releases are managed by [release-please](https://github.com/googleapis/release-please). Conventional commits on `main` keep a release PR up to date (version bump + `CHANGELOG.md`), and merging that PR creates the GitHub release and pushes the versioned image.

- Multi-stage image (`node:24-bookworm-slim`, ~280 MB). The app runs as the non-root `turnzero` user.
- Data lives in the named volume `turnzero-data` (`/data/turnzero.db`).
- Migrations run automatically on start. There's a health endpoint at `/api/health`, and both the Dockerfile and compose file define a healthcheck.
- Backup (online, consistent):
  `docker run --rm -v <project>_turnzero-data:/data -v "$PWD":/backup alpine sh -c "apk add -q sqlite && sqlite3 /data/turnzero.db '.backup /backup/turnzero.db'"`

### Reverse proxy

Terminate HTTPS at the proxy, forward to port 3000, and set `APP_URL` to the public HTTPS URL and `TRUST_PROXY=true`.

```caddyfile
games.example.com {
  reverse_proxy turnzero:3000
}
```

```nginx
location / {
  proxy_pass http://turnzero:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

Traefik labels are included (commented out) in `docker-compose.yml`.

## How it works

**Availability resolution** (`src/lib/availability.ts`, pure): for each 30-minute UTC slot,

1. a date override (`availability_override`, one row per user & slot, including explicit `UNSET`) wins;
2. otherwise the matching active rule with the highest priority applies. A rule matches when its weekday, its `[start, end)` local minutes and its optional validity dates match, evaluated in the rule's own time zone. Later rules in the list win.
3. otherwise the slot is `UNSET`.

Rules are evaluated per instant in local time, so DST is handled automatically. Times that don't exist on spring-forward day have no slot. The repeated hour on fall-back day gets two slots, and both follow the rule.

**Heatmap** (`src/lib/heatmap.ts`, pure). `R` is the number of players needed: `minPlayers`, or all active members.

| Level | Condition |
|---|---|
| Optimal | `yes ≥ R` |
| Good | `yes + maybe ≥ R`, or at most *X* members missing ("almost everyone") |
| Uncertain | still reachable with pending (`UNSET`) answers |
| Unavailable | otherwise |

Slots where nobody has answered are left neutral. The detail view always shows icons and text labels alongside the colors.

## Project structure

```
src/
  app/                 routes (login, groups, calendar, sessions, settings, invites, API)
  components/calendar  week/month grid, paint editor, heatmap detail, rules dialog
  components/sessions  session dialog/detail, games, notes, day notes
  lib/                 pure logic: calendar, availability, heatmap, ics, discord (+ *.test.ts)
  server/              db (schema, client, migrations), auth, tRPC routers, webhooks
messages/              de.json / en.json
e2e/                   Playwright specs
drizzle/               SQL migrations
```
