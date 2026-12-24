# Deployment

## Docker Compose (portable, recommended for any host)

    cp env.example .env
    # edit .env: set POSTGRES_PASSWORD, AUDIT_OPERATOR_TOKEN and AI settings
    docker compose build
    docker compose run --rm migrate
    docker compose up -d web coordinator

Services: `db` (Postgres 17), `web` (Next.js on :3300), `coordinator` (durable
audit worker), `migrate` (one-shot schema migration).

Health: `web` has an HTTP healthcheck; the coordinator logs each claimed job.

## VPS (OLTRIAN production layout)

- App directory: `/home/aiadmin/workspaces/oltrian-audit`
- Web: `npm run start` behind Caddy (see `ops/Caddyfile.audit.example`)
- Coordinator: `npm run coordinator` as its own service
- Database: OLTRIAN Supabase project (`audit_*` tables, RLS enabled)
- Local dev: embedded PGlite (`.data/pglite`) - single process only; run the
  coordinator inside the dev server with `AUDIT_DEV_COORDINATOR=true`

## Environment

See `env.example`. Nothing external is required to run: missing Google Places
or search API keys simply mark those research modules as unavailable.

For main-app single sign-on (app.oltrian.com), set `OLTRIAN_DEV_SESSION_SECRET`
to the same value as the main OLTRIAN app and optionally restrict access with
`AUDIT_OPERATOR_EMAILS` (defaults to `jesse@oltrian.com`). Without SSO, use the
local `AUDIT_OPERATOR_TOKEN` login.

## Backup and recovery

- Production data lives in Supabase (managed backups). Additionally
  `pg_dump` the `audit_*` tables on a schedule into the OLTRIAN backup path.
- Local PGlite state is disposable: it can be recreated with
  `npm run db:migrate` and re-seeded with `npm run db:seed`.
- Shared report links are in `audit_shares`; they are hashed, so a lost token
  must be re-issued (revoke the old row, create a new link).
