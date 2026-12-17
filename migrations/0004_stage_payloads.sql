-- Stage payloads: intermediate structured outputs (synthesis, review, finance inputs)
-- kept per audit so later stages can resume from them.
create table if not exists audit_stage_payloads (
  audit_id   uuid not null references audits(id) on delete cascade,
  stage      text not null,
  payload    jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (audit_id, stage)
);
