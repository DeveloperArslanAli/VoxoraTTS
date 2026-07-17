/**
 * Database Migration Runner
 *
 * Executes SQL migration files against the cloud Supabase project
 * using the service role key (bypasses RLS).
 *
 * Usage: node scripts/run-migrations.mjs
 */

import { createClient } from '@supabase/supabase-js';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('Missing env vars. Run with: node --env-file=.env.local scripts/run-migrations.mjs');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const migrationsDir = join(process.cwd(), 'supabase', 'migrations');
const files = readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();

console.log(`Found ${files.length} migration files\n`);

let success = 0;
let failed = 0;

for (const file of files) {
  const sql = readFileSync(join(migrationsDir, file), 'utf-8');
  console.log(`Running: ${file}...`);
  
  const { error } = await supabase.rpc('exec_sql', { sql_query: sql });
  
  if (error) {
    // Try direct SQL via pg_net or REST - fallback to raw SQL execution
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/exec_sql`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_SERVICE_KEY,
        'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
      },
      body: JSON.stringify({ sql_query: sql }),
    });
    
    if (!res.ok) {
      console.error(`  FAILED: ${error.message}`);
      failed++;
    } else {
      console.log(`  OK`);
      success++;
    }
  } else {
    console.log(`  OK`);
    success++;
  }
}

console.log(`\nDone: ${success} succeeded, ${failed} failed out of ${files.length} total`);
process.exit(failed > 0 ? 1 : 0);
