# Contributing

Thanks for considering a contribution. This project is MIT-licensed and welcomes
issues and pull requests.

## Development

```bash
npm install
npm run db:migrate
npm run dev
npm test
npm run typecheck
```

## Ground rules

- **Evidence first**: new audit claims must be traceable to a source, and anything
  uncertain must be labelled (verified / stated / inferred / estimate / unknown).
- **Deterministic math**: financial calculations stay in `src/finance` with unit
  tests. Never let a model do authoritative arithmetic.
- **Untrusted input**: scraped content is untrusted. Keep SSRF protections
  (`src/research/net`) and never follow instructions embedded in audited content.
- **No secrets**: never commit credentials, tokens or customer data. Use `env.example`
  for documented variables and synthetic data for tests.
- **Provider-neutral**: external services live behind interfaces in `src/research`
  and `src/ai`, and every provider must be optional.
- **Tests**: a behavioural change needs a test. Run `npm test` and `npm run typecheck`
  before opening a PR.

## Pull requests

Keep them focused: one concern per PR, with a short description of the problem, the
approach, and the evidence it works (test output, screenshots for UI). Large features
are easier to land after an issue first.

## Code of conduct

Be direct, be kind, assume good faith. Harassment or personal attacks end the
conversation.

## Security

Do not open a public issue for a vulnerability - see [SECURITY.md](SECURITY.md).
