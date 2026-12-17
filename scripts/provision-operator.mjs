#!/usr/bin/env node
/**
 * Creates the operator auth user in Supabase and registers it in audit_operators,
 * then prints nothing secret. Idempotent.
 *
 * Usage: DATABASE_URL=... SUPABASE_URL=... SERVICE_ROLE_KEY=... node scripts/provision-operator.mjs <email> <password>
 */
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const [email, password] = process.argv.slice(2);
if (!email || !password) {
  console.error("usage: provision-operator.mjs <email> <password>");
  process.exit(1);
}
const { DATABASE_URL, SUPABASE_URL, SERVICE_ROLE_KEY } = process.env;
if (!DATABASE_URL || !SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("missing DATABASE_URL / SUPABASE_URL / SERVICE_ROLE_KEY");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const created = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
let userId = created.data?.user?.id;
if (created.error) {
  if (!/already/i.test(created.error.message)) {
    console.error("createUser failed:", created.error.message);
    process.exit(1);
  }
  const list = await supabase.auth.admin.listUsers();
  userId = list.data?.users?.find((u) => u.email === email)?.id;
  if (!userId) {
    console.error("user exists but id not found");
    process.exit(1);
  }
}

const sql = postgres(DATABASE_URL, { prepare: false, max: 1 });
try {
  await sql`insert into audit_operators (user_id, email, display_name)
            values (${userId}, ${email}, 'OLTRIAN operator')
            on conflict (user_id) do nothing`;
  console.log(`operator ready: ${email} (${userId})`);
} finally {
  await sql.end({ timeout: 5 });
}
