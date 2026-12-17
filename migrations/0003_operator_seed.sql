-- OLTRIAN AUDIT - seed the operator allowlist from a configured email.
-- Run after creating the Supabase auth user. Idempotent.

do $$
declare op_email text := nullif(current_setting('audit.operator_email', true), '');
        op_id    uuid;
begin
  if op_email is null then
    raise notice 'audit.operator_email not set; skipping operator seed';
    return;
  end if;
  if exists (select 1 from information_schema.tables where table_schema='auth' and table_name='users') then
    select id into op_id from auth.users where lower(email) = lower(op_email) limit 1;
    if op_id is null then
      raise notice 'no auth user for %; create it first', op_email;
      return;
    end if;
    insert into audit_operators (user_id, email, display_name)
    values (op_id, op_email, 'OLTRIAN operator')
    on conflict (user_id) do nothing;
    raise notice 'operator % registered', op_email;
  else
    raise notice 'auth schema not present; skipping operator seed';
  end if;
end $$;
