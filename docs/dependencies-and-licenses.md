# Dependencies and licenses (MIT-compatible check)

Application license: MIT (OLTRIAN AUDIT generic core). All runtime dependencies below are
permissive; no GPL/AGPL code is linked into the application.

| Package | Version | License | Purpose |
|---|---|---|---|
| next | 16.5.3 | MIT | web framework |
| react / react-dom | 19.2.0 | MIT | UI |
| @supabase/supabase-js | ^2.120.1 | MIT | Supabase client |
| @supabase/ssr | ^0.12.7 | MIT | Supabase auth cookies for Next |
| zod | ^4.6.7 | MIT | schema validation |
| @electric-sql/pglite | latest | Apache-2.0 | embedded Postgres for local dev/tests |
| postgres | latest | Unlicense | Postgres driver for Supabase |
| cheerio | 1.2.0 | MIT | HTML extraction |
| playwright | 1.65.1 | Apache-2.0 | rendered crawling + screenshots (browsers are downloaded, not vendored) |
| echarts | 6.x | Apache-2.0 | charts |
| motion | 15.x | MIT | UI motion |
| ipaddr.js | 2.x | MIT | SSRF IP classification |
| @axe-core/playwright + axe-core | 4.14.1 | MPL-2.0 (file-level copyleft; used unmodified as a dependency, not forked) | accessibility rule findings |
| robots-parser | 3.x | MPL-2.0 (file-level copyleft; used unmodified as a dependency, not forked) | robots.txt evaluation |
| tailwindcss | ^4.3.5 | MIT | styling |
| typescript | ^5.7 | Apache-2.0 | build tooling |
| vitest | ^5.1.2 | MIT | tests |
| tsx | ^4.19 | MIT | TS script runner |

Notes:
- MPL-2.0 (robots-parser, axe-core) is file-level copyleft: it requires publication of modifications to
  its own files only, which we do not make. It is compatible with MIT distribution.
- Research data from third parties (e.g. webappanalyzer technology fingerprints) must be
  checked before redistribution; we currently use our own detection heuristics only.
- Re-run `npm ls` and this table before any public release.
