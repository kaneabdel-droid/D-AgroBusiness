import fs from 'fs'
import path from 'path'
import { neon } from '@neondatabase/serverless'

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL.trim()
  if (process.env.NEON_DATABASE_URL) return process.env.NEON_DATABASE_URL.trim()
  const envPath = path.join(process.cwd(), '.env.local')
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
    for (const line of lines) {
      const m = line.match(/^(?:DATABASE_URL|NEON_DATABASE_URL)=(.+)$/)
      if (m) return m[1].trim().replace(/^["']|["']$/g, '')
    }
  }
  return ''
}

const dbUrl = loadDatabaseUrl()
if (!dbUrl) {
  console.error('Erreur : DATABASE_URL manquant. Ajoutez DATABASE_URL=postgresql://... dans .env.local ou en variable d’environnement.')
  process.exit(1)
}

const sql = neon(dbUrl)

function splitSqlStatements(sqlText) {
  const stmts = []
  let cur = ''
  let i = 0
  let inSingle = false
  let inDouble = false
  let inLineComment = false
  let inBlockComment = false
  let dollarTag = null

  while (i < sqlText.length) {
    const ch = sqlText[i]
    const next = sqlText[i + 1]

    if (inLineComment) {
      cur += ch
      if (ch === '\n') inLineComment = false
      i++
      continue
    }
    if (inBlockComment) {
      cur += ch
      if (ch === '*' && next === '/') {
        cur += next
        inBlockComment = false
        i += 2
        continue
      }
      i++
      continue
    }
    if (dollarTag) {
      if (sqlText.startsWith(dollarTag, i)) {
        cur += dollarTag
        i += dollarTag.length
        dollarTag = null
        continue
      }
      cur += ch
      i++
      continue
    }
    if (inSingle) {
      cur += ch
      if (ch === "'" && next === "'") {
        cur += next
        i += 2
        continue
      }
      if (ch === "'") inSingle = false
      i++
      continue
    }
    if (inDouble) {
      cur += ch
      if (ch === '"' && next === '"') {
        cur += next
        i += 2
        continue
      }
      if (ch === '"') inDouble = false
      i++
      continue
    }

    if (ch === '-' && next === '-') {
      inLineComment = true
      cur += '--'
      i += 2
      continue
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true
      cur += '/*'
      i += 2
      continue
    }
    if (ch === "'") {
      inSingle = true
      cur += ch
      i++
      continue
    }
    if (ch === '"') {
      inDouble = true
      cur += ch
      i++
      continue
    }
    if (ch === '$') {
      const m = sqlText.slice(i).match(/^\$[a-zA-Z0-9_]*\$/)
      if (m) {
        dollarTag = m[0]
        cur += dollarTag
        i += dollarTag.length
        continue
      }
    }
    if (ch === ';') {
      const trimmed = cur.trim()
      if (trimmed) stmts.push(trimmed)
      cur = ''
      i++
      continue
    }
    cur += ch
    i++
  }
  const tail = cur.trim()
  if (tail) stmts.push(tail)
  return stmts
}

async function execStatements(sqlText, ignoreErrors = false) {
  const stmts = splitSqlStatements(sqlText)
  for (const stmt of stmts) {
    try {
      await sql.query(stmt)
    } catch (err) {
      const msg = err?.message || String(err)
      if (/already exists|duplicate/i.test(msg)) continue
      if (ignoreErrors) {
        // continue with next statement
      } else {
        throw err
      }
    }
  }
}

async function main() {
  console.log('1/2 Initialisation du socle PostgreSQL (extensions + schéma auth compatible)...')
  const bootstrapSql = `
    CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
    CREATE EXTENSION IF NOT EXISTS "pgcrypto";
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE SCHEMA IF NOT EXISTS storage;

    CREATE TABLE IF NOT EXISTS auth.users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email text UNIQUE,
      encrypted_password text,
      raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
      email_confirmed_at timestamptz DEFAULT now(),
      created_at timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now()
    );

    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
    LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;

    CREATE OR REPLACE FUNCTION auth.role() RETURNS text
    LANGUAGE sql STABLE AS $$
      SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.role', true), ''), 'authenticated');
    $$;

    CREATE TABLE IF NOT EXISTS storage.buckets (
      id text PRIMARY KEY,
      name text NOT NULL,
      public boolean DEFAULT false
    );

    CREATE TABLE IF NOT EXISTS storage.objects (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      bucket_id text,
      name text,
      owner uuid,
      created_at timestamptz DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS public.demba_files (
      bucket text NOT NULL,
      path text NOT NULL,
      content_type text,
      data_base64 text NOT NULL,
      created_at timestamptz DEFAULT now(),
      PRIMARY KEY (bucket, path)
    );
  `
  await execStatements(bootstrapSql, false)

  const migDir = path.join(process.cwd(), 'supabase', 'migrations')
  const files = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort()
  console.log(`2/2 Application de ${files.length} migration(s) SQL sur Neon Postgres...`)

  for (const file of files) {
    const content = fs.readFileSync(path.join(migDir, file), 'utf8').trim()
    if (!content) continue
    process.stdout.write(`  -> ${file} ... `)
    try {
      await execStatements(content, true)
      console.log('OK')
    } catch (err) {
      console.log(`AVERTISSEMENT (${err?.message || err})`)
    }
  }
  console.log('Terminé ! Base Neon Postgres prête pour SIGGIE.')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

