# Security policy

## Reporting a vulnerability

Please report security issues privately to **security@oltrian.com** with a
description, reproduction steps and impact. You will get a response within a few
days. Please do not open a public issue for a vulnerability.

## Supported versions

The `main` branch is supported. There are no stable release branches yet.

## Security design notes

- The operator UI is gated server-side (Supabase auth allowlist or a local
  operator token); customer report links are opaque 256-bit tokens stored hashed,
  revocable and expirable.
- Research fetches are SSRF-protected: only public IPs, re-validated on every
  redirect and inside the rendered browser.
- Scraped content is untrusted: prompts wrap it in delimiters, models are told to
  ignore embedded instructions, and all structured output is schema-validated.
- The AI subprocess runs with a minimal environment, without operator or database
  secrets.
- The customer report payload is an explicit allowlist; internal notes, commercial
  assessments and raw answers never reach shared pages.
- SQL is parameterised throughout; Row Level Security is enabled on all tables in
  hosted Postgres.

## Dependency security

Run `npm audit` and keep dependencies current. Report dependency concerns through
the same private address.
