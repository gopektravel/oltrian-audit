-- Re-audit lineage: a new audit can point at the earlier audit of the same
-- business so reports can be compared over time (before/after).
alter table audits add column if not exists previous_audit_id uuid references audits(id) on delete set null;
create index if not exists audits_previous_audit_idx on audits (previous_audit_id);
