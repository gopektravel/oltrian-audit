-- OLTRIAN AUDIT - row level security (Supabase / hosted Postgres only).
-- Operators (authenticated users listed in audit_operators) may read/write internal data.
-- The shared customer report is served by the server using the service role after
-- validating a share token; anonymous clients get no direct table access.
-- PGlite local mode does not run this migration (no auth roles).

do $rls$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    raise notice 'skipping RLS migration: auth roles not present';
    return;
  end if;

  execute 'alter table audit_operators            enable row level security';
  execute 'alter table audits                     enable row level security';
  execute 'alter table audit_bi                   enable row level security';
  execute 'alter table audit_bi_versions          enable row level security';
  execute 'alter table audit_evidence            enable row level security';
  execute 'alter table audit_artifacts            enable row level security';
  execute 'alter table audit_jobs                enable row level security';
  execute 'alter table audit_stage_runs          enable row level security';
  execute 'alter table audit_findings            enable row level security';
  execute 'alter table audit_assessments         enable row level security';
  execute 'alter table audit_questions           enable row level security';
  execute 'alter table audit_financial_inputs    enable row level security';
  execute 'alter table audit_scenarios           enable row level security';
  execute 'alter table audit_reports             enable row level security';
  execute 'alter table audit_reviews             enable row level security';
  execute 'alter table audit_shares              enable row level security';
  execute 'alter table audit_notes               enable row level security';
  execute 'alter table audit_activity            enable row level security';
  execute 'alter table audit_usage               enable row level security';
  execute 'alter table audit_commercial          enable row level security';

  -- helper: is the caller a registered operator?
  execute $fn$
    create or replace function audit_is_operator() returns boolean
    language sql stable security definer set search_path = public as
    $body$ select exists (select 1 from audit_operators o where o.user_id = auth.uid()) $body$
  $fn$;

  execute 'drop policy if exists audit_operators_read on audit_operators';
  execute 'create policy audit_operators_read on audit_operators for select to authenticated using (audit_is_operator())';

  -- full operator access to every audit table; no anon access
  declare t text;
  begin
    foreach t in array array['audits','audit_bi','audit_bi_versions','audit_evidence','audit_artifacts','audit_jobs','audit_stage_runs','audit_findings','audit_assessments','audit_questions','audit_financial_inputs','audit_scenarios','audit_reports','audit_reviews','audit_shares','audit_notes','audit_activity','audit_usage','audit_commercial']
    loop
      execute format('drop policy if exists %I_operator_all on %I', t, t);
      execute format('create policy %I_operator_all on %I for all to authenticated using (audit_is_operator()) with check (audit_is_operator())', t, t);
    end loop;
  end;

  -- revoke anonymous access explicitly (defence in depth even without policies)
  declare t text;
  begin
    foreach t in array array['audits','audit_bi','audit_bi_versions','audit_evidence','audit_artifacts','audit_jobs','audit_stage_runs','audit_findings','audit_assessments','audit_questions','audit_financial_inputs','audit_scenarios','audit_reports','audit_reviews','audit_shares','audit_notes','audit_activity','audit_usage','audit_commercial','audit_operators']
    loop
      execute format('revoke all on %I from anon', t);
    end loop;
  end;
end $rls$;
