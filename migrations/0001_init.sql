-- OLTRIAN AUDIT - initial schema
-- Namespace: public tables prefixed audit_. Portable between Supabase Postgres and PGlite.

create table if not exists audit_migrations (
  version     text primary key,
  applied_at  timestamptz not null default now()
);

-- Who may operate AUDIT (Supabase auth users). Service role bypasses RLS anyway;
-- this gates authenticated browser sessions.
create table if not exists audit_operators (
  user_id     uuid primary key,
  email       text,
  display_name text,
  created_at  timestamptz not null default now()
);

-- One row per business audited.
create table if not exists audits (
  id              uuid primary key default gen_random_uuid(),
  business_name   text not null,
  website_url     text,
  maps_url        text,
  source          text not null default 'manual',           -- manual | scout | maps | website
  scout_prospect_id uuid,
  location        text,
  country         text,
  language        text not null default 'en',
  currency        text not null default 'EUR',
  industry        text,
  business_model  text,
  status          text not null default 'draft',
  -- draft | queued | researching | awaiting_answers | analyzing | reviewing | ready | shared | failed | archived
  created_by      text not null default 'operator',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  version         integer not null default 1,
  metadata        jsonb not null default '{}'::jsonb
);

create index if not exists audits_status_idx on audits (status, updated_at desc);

-- Central business intelligence record: one current document per audit plus immutable versions.
create table if not exists audit_bi (
  audit_id    uuid primary key references audits(id) on delete cascade,
  document    jsonb not null default '{}'::jsonb,
  version     integer not null default 1,
  coverage    numeric not null default 0,
  confidence  numeric not null default 0,
  updated_at  timestamptz not null default now()
);

create table if not exists audit_bi_versions (
  id          uuid primary key default gen_random_uuid(),
  audit_id    uuid not null references audits(id) on delete cascade,
  version     integer not null,
  document    jsonb not null,
  actor       text not null,
  created_at  timestamptz not null default now(),
  unique (audit_id, version)
);

-- Evidence: every observation with provenance. content_hash dedupes identical observations.
create table if not exists audit_evidence (
  id           uuid primary key default gen_random_uuid(),
  audit_id     uuid not null references audits(id) on delete cascade,
  collector    text not null,
  kind         text not null,          -- measurement | page | fact | search | map | social | screenshot | competitor | manual
  claim        text not null,
  value        jsonb not null default '{}'::jsonb,
  source_url   text,
  confidence   text not null default 'verified',   -- verified | stated | inferred | estimate | unknown
  content_hash text not null,
  observed_at  timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  unique (audit_id, content_hash)
);

create index if not exists audit_evidence_kind_idx on audit_evidence (audit_id, kind);

-- Artifacts: screenshots, raw snapshots, exported JSON kept on disk with metadata in DB.
create table if not exists audit_artifacts (
  id         uuid primary key default gen_random_uuid(),
  audit_id   uuid not null references audits(id) on delete cascade,
  kind       text not null,
  path       text not null,
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Durable job queue.
create table if not exists audit_jobs (
  id           uuid primary key default gen_random_uuid(),
  audit_id     uuid not null references audits(id) on delete cascade,
  kind         text not null default 'full_audit',
  status       text not null default 'queued',   -- queued | running | succeeded | failed | cancelled
  attempts     integer not null default 0,
  max_attempts integer not null default 2,
  priority     integer not null default 0,
  run_after    timestamptz not null default now(),
  locked_by    text,
  locked_at    timestamptz,
  checkpoint   jsonb not null default '{}'::jsonb,
  error        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  finished_at  timestamptz
);

create index if not exists audit_jobs_claim_idx on audit_jobs (status, run_after, priority desc, created_at);
create index if not exists audit_jobs_audit_idx on audit_jobs (audit_id);

-- One row per pipeline stage execution (progress + resumability + stats).
create table if not exists audit_stage_runs (
  id          uuid primary key default gen_random_uuid(),
  audit_id    uuid not null references audits(id) on delete cascade,
  job_id      uuid references audit_jobs(id) on delete cascade,
  stage       text not null,
  status      text not null default 'pending',   -- pending | running | done | skipped | failed
  attempt     integer not null default 1,
  stats       jsonb not null default '{}'::jsonb,
  error       text,
  started_at  timestamptz,
  finished_at timestamptz,
  created_at  timestamptz not null default now(),
  unique (audit_id, stage, attempt)
);

-- Structured findings produced by collectors, specialists or the reviewer.
create table if not exists audit_findings (
  id           uuid primary key default gen_random_uuid(),
  audit_id     uuid not null references audits(id) on delete cascade,
  specialist   text not null,                 -- web | spark | scout | echo | ollie | synthesis | research
  category     text not null,
  title        text not null,
  detail       text,
  severity     text not null default 'info',  -- critical | high | medium | low | info | strength
  confidence   text not null default 'inferred',
  evidence_ids uuid[] not null default '{}',
  status       text not null default 'open',  -- open | accepted | dismissed | corrected
  data         jsonb not null default '{}'::jsonb,
  created_by   text not null default 'system',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists audit_findings_audit_idx on audit_findings (audit_id, specialist, severity);

-- Specialist assessment (one current document per specialist per audit).
create table if not exists audit_assessments (
  audit_id   uuid not null references audits(id) on delete cascade,
  specialist text not null,
  status     text not null default 'pending', -- pending | running | complete | degraded | failed
  document   jsonb not null default '{}'::jsonb,
  score      numeric,
  summary    text,
  updated_at timestamptz not null default now(),
  primary key (audit_id, specialist)
);

-- Discovery questions (personalised, generated from gaps in research).
create table if not exists audit_questions (
  id          uuid primary key default gen_random_uuid(),
  audit_id    uuid not null references audits(id) on delete cascade,
  key         text not null,
  section     text not null default 'general',
  question    text not null,
  why         text,
  input_type  text not null default 'number',   -- number | currency | text | select | multiselect | boolean
  options     jsonb not null default '[]'::jsonb,
  answer      jsonb,
  answer_state text not null default 'unanswered', -- unanswered | answered | unknown | not_applicable | skipped
  answered_by text,
  answered_at timestamptz,
  priority    integer not null default 50,
  generated_by text not null default 'system',
  created_at  timestamptz not null default now(),
  unique (audit_id, key)
);

-- Financial inputs (operator-entered / answer-derived), versioned.
create table if not exists audit_financial_inputs (
  audit_id   uuid primary key references audits(id) on delete cascade,
  inputs     jsonb not null default '{}'::jsonb,
  version    integer not null default 1,
  updated_by text,
  updated_at timestamptz not null default now()
);

-- Computed scenarios. The baseline is immutable once approved; simulations are extra rows.
create table if not exists audit_scenarios (
  id         uuid primary key default gen_random_uuid(),
  audit_id   uuid not null references audits(id) on delete cascade,
  label      text not null,
  is_baseline boolean not null default false,
  assumptions jsonb not null default '{}'::jsonb,
  results    jsonb not null default '{}'::jsonb,
  created_by text not null default 'system',
  created_at timestamptz not null default now()
);

-- Final strategy report document + approval state.
create table if not exists audit_reports (
  audit_id    uuid primary key references audits(id) on delete cascade,
  document    jsonb not null default '{}'::jsonb,
  version     integer not null default 1,
  approved_at timestamptz,
  approved_by text,
  updated_at  timestamptz not null default now()
);

-- Adversarial review rounds.
create table if not exists audit_reviews (
  id         uuid primary key default gen_random_uuid(),
  audit_id   uuid not null references audits(id) on delete cascade,
  round      integer not null,
  verdict    text not null,                  -- pass | pass_with_notes | fail
  objections jsonb not null default '[]'::jsonb,
  resolved   jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (audit_id, round)
);

-- Share links for the customer report. Only the SHA-256 of the token is stored.
create table if not exists audit_shares (
  id          uuid primary key default gen_random_uuid(),
  audit_id    uuid not null references audits(id) on delete cascade,
  token_hash  text not null unique,
  label       text,
  expires_at  timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now(),
  last_viewed_at timestamptz,
  view_count  integer not null default 0
);

-- Internal notes (never shared).
create table if not exists audit_notes (
  id         uuid primary key default gen_random_uuid(),
  audit_id   uuid not null references audits(id) on delete cascade,
  author     text not null default 'operator',
  body       text not null,
  created_at timestamptz not null default now()
);

-- Activity log / version history.
create table if not exists audit_activity (
  id         uuid primary key default gen_random_uuid(),
  audit_id   uuid not null references audits(id) on delete cascade,
  actor      text not null,
  event      text not null,
  detail     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_activity_audit_idx on audit_activity (audit_id, created_at desc);

-- AI usage and cost accounting per stage.
create table if not exists audit_usage (
  id          uuid primary key default gen_random_uuid(),
  audit_id    uuid not null references audits(id) on delete cascade,
  stage       text not null,
  provider    text not null,
  model       text not null,
  input_tokens  integer not null default 0,
  output_tokens integer not null default 0,
  cost        numeric not null default 0,
  duration_ms integer not null default 0,
  session_id  text,
  created_at  timestamptz not null default now()
);

-- Internal commercial assessment for the operator (never shared by accident).
create table if not exists audit_commercial (
  audit_id   uuid primary key references audits(id) on delete cascade,
  document   jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------- updated_at triggers ----------
create or replace function audit_touch_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end $$ language plpgsql;

do $$
declare t text;
begin
  foreach t in array array['audits','audit_jobs','audit_findings','audit_assessments','audit_financial_inputs','audit_reports','audit_commercial','audit_bi']
  loop
    execute format('drop trigger if exists %I_touch on %I', t, t);
    execute format('create trigger %I_touch before update on %I for each row execute function audit_touch_updated_at()', t, t);
  end loop;
end $$;
