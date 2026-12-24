# OLTRIAN AUDIT

Internal business-audit application for OLTRIAN. It researches a business's public footprint (website, local presence, competitors), runs five specialist AI assessments, computes a deterministic financial case and renders an interactive strategy report for the operator.

Next.js 16 · React 19 · TypeScript · Tailwind 4 · Postgres (Supabase or embedded PGlite) · Playwright · Lighthouse.

## Development

Requires Node.js 22+, Postgres or the embedded PGlite database, and an AI backend (OpenCode CLI or any OpenAI-compatible endpoint).

```bash
npm install
cp env.example .env.local   # set DATABASE_URL, AUDIT_OPERATOR_TOKEN or main-app SSO, AI provider
npm run dev                # http://localhost:3300
npm test                   # vitest
bash scripts/ci.sh         # typecheck, tests, schema check, build
```

Schema migrations live in `migrations/` and are applied by `scripts/migrate.ts`. Architecture notes, decisions and integration status are in `docs/`.

## Licence

MIT - see `LICENSE`.
