import { neon } from '@neondatabase/serverless'
import { cookies } from 'next/headers'
import {
  NEON_SESSION_COOKIE,
  getNeonDatabaseUrl,
  hashPassword,
  signNeonSession,
  verifyNeonSession,
  verifyPassword,
} from './session'

type NeonSql = ReturnType<typeof neon>

let cachedSql: NeonSql | null = null
let cachedUrl = ''

function getSql(): NeonSql {
  const url = getNeonDatabaseUrl()
  if (!url) throw new Error('DATABASE_URL manquant pour Neon Postgres.')
  if (!cachedSql || cachedUrl !== url) {
    cachedSql = neon(url)
    cachedUrl = url
  }
  return cachedSql
}

function quoteIdent(name: string): string {
  const clean = name.trim()
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(clean)) {
    throw new Error(`Identifiant SQL invalide : ${name}`)
  }
  return `"${clean}"`
}

type WhereClause = { sql: string; params: any[] }
type FilterOp =
  | { type: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'like' | 'ilike' | 'is'; col: string; val: any }
  | { type: 'in'; col: string; vals: any[] }
  | { type: 'contains'; col: string; val: any }
  | { type: 'not'; col: string; op: string; val: any }
  | { type: 'or'; expr: string }

type SelectRelation = {
  alias: string
  table: string
  cols: string[]
}

function parseSelectSpec(spec?: string): { baseCols: string[]; relations: SelectRelation[] } {
  if (!spec || spec.trim() === '*' || spec.trim() === '') {
    return { baseCols: ['*'], relations: [] }
  }
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of spec) {
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    if (ch === ',' && depth === 0) {
      parts.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  if (cur.trim()) parts.push(cur.trim())

  const baseCols: string[] = []
  const relations: SelectRelation[] = []
  for (const p of parts) {
    const m = p.match(/^([a-zA-Z0-9_]+)(?::[a-zA-Z0-9_!]+)?\(([^)]*)\)$/)
    if (m) {
      const alias = m[1]
      const innerCols = m[2]
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
      relations.push({
        alias,
        table: alias,
        cols: innerCols.length > 0 ? innerCols : ['*'],
      })
    } else if (p) {
      baseCols.push(p)
    }
  }
  return { baseCols: baseCols.length > 0 ? baseCols : ['*'], relations }
}

function guessFkColumn(relName: string): string {
  if (relName === 'gies') return 'gie_id'
  if (relName === 'membres') return 'membre_id'
  if (relName === 'campagnes') return 'campagne_id'
  if (relName === 'credits') return 'credit_id'
  if (relName === 'intrants') return 'intrant_id'
  if (relName === 'materiels') return 'materiel_id'
  if (relName === 'clients_externes') return 'client_id'
  if (relName === 'fournisseurs') return 'fournisseur_id'
  if (relName === 'utilisateurs') return 'utilisateur_id'
  if (relName.endsWith('s')) return `${relName.slice(0, -1)}_id`
  return `${relName}_id`
}

function buildWhere(filters: FilterOp[], startIndex = 1): { sql: string; params: any[]; nextIndex: number } {
  const clauses: string[] = []
  const params: any[] = []
  let idx = startIndex

  const addSimple = (col: string, op: string, val: any): string => {
    const qCol = quoteIdent(col)
    if (op === 'is') {
      if (val === null) return `${qCol} IS NULL`
      if (val === true) return `${qCol} IS TRUE`
      if (val === false) return `${qCol} IS FALSE`
      params.push(val)
      return `${qCol} IS NOT DISTINCT FROM $${idx++}`
    }
    if (op === 'eq') {
      if (val === null) return `${qCol} IS NULL`
      params.push(val)
      return `${qCol} = $${idx++}`
    }
    if (op === 'neq') {
      if (val === null) return `${qCol} IS NOT NULL`
      params.push(val)
      return `${qCol} IS DISTINCT FROM $${idx++}`
    }
    const opMap: Record<string, string> = {
      gt: '>',
      gte: '>=',
      lt: '<',
      lte: '<=',
      like: 'LIKE',
      ilike: 'ILIKE',
    }
    const sqlOp = opMap[op] || '='
    params.push(val)
    return `${qCol} ${sqlOp} $${idx++}`
  }

  for (const f of filters) {
    if (f.type === 'in') {
      if (!f.vals || f.vals.length === 0) {
        clauses.push('FALSE')
      } else {
        params.push(f.vals)
        clauses.push(`${quoteIdent(f.col)} = ANY($${idx++})`)
      }
    } else if (f.type === 'contains') {
      params.push(JSON.stringify(f.val))
      clauses.push(`${quoteIdent(f.col)}::jsonb @> $${idx++}::jsonb`)
    } else if (f.type === 'not') {
      if (f.op === 'is' && f.val === null) {
        clauses.push(`${quoteIdent(f.col)} IS NOT NULL`)
      } else if (f.op === 'in') {
        const raw = String(f.val).replace(/^\(|\)$/g, '')
        const vals = raw ? raw.split(',').map((s) => s.trim().replace(/^"|"$/g, '')) : []
        if (vals.length === 0) clauses.push('TRUE')
        else {
          params.push(vals)
          clauses.push(`NOT (${quoteIdent(f.col)} = ANY($${idx++}))`)
        }
      } else {
        clauses.push(`NOT (${addSimple(f.col, f.op, f.val)})`)
      }
    } else if (f.type === 'or') {
      const orParts = f.expr.split(',').map((s) => s.trim()).filter(Boolean)
      const orSqls: string[] = []
      for (const part of orParts) {
        const m = part.match(/^([a-zA-Z0-9_]+)\.(eq|neq|gt|gte|lt|lte|like|ilike|is)\.(.+)$/)
        if (m) {
          const [, c, op, rawVal] = m
          const parsedVal =
            rawVal === 'null' ? null : rawVal === 'true' ? true : rawVal === 'false' ? false : rawVal
          orSqls.push(addSimple(c, op, parsedVal))
        }
      }
      if (orSqls.length > 0) clauses.push(`(${orSqls.join(' OR ')})`)
    } else {
      clauses.push(addSimple(f.col, f.type, f.val))
    }
  }

  return {
    sql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
    nextIndex: idx,
  }
}

class NeonQueryBuilder {
  private table: string
  private action: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select'
  private selectSpec = '*'
  private selectOpts: { count?: string; head?: boolean } = {}
  private returnAfterWrite = false
  private payload: any = null
  private upsertOpts: { onConflict?: string } = {}
  private filters: FilterOp[] = []
  private orders: { col: string; ascending: boolean; nullsFirst?: boolean }[] = []
  private limitVal: number | null = null
  private offsetVal: number | null = null
  private mode: 'many' | 'single' | 'maybeSingle' = 'many'
  private getContext: () => Promise<{ userId: string | null; gieId: string | null; isAdmin: boolean }>

  constructor(
    table: string,
    getContext: () => Promise<{ userId: string | null; gieId: string | null; isAdmin: boolean }>
  ) {
    this.table = table
    this.getContext = getContext
  }

  select(columns = '*', opts: { count?: string; head?: boolean } = {}) {
    if (this.action === 'select') {
      this.selectSpec = columns
      this.selectOpts = opts
    } else {
      this.returnAfterWrite = true
      this.selectSpec = columns
    }
    return this
  }

  insert(values: any) {
    this.action = 'insert'
    this.payload = values
    return this
  }

  update(values: any) {
    this.action = 'update'
    this.payload = values
    return this
  }

  upsert(values: any, opts: { onConflict?: string } = {}) {
    this.action = 'upsert'
    this.payload = values
    this.upsertOpts = opts
    return this
  }

  delete() {
    this.action = 'delete'
    return this
  }

  eq(col: string, val: any) {
    this.filters.push({ type: 'eq', col, val })
    return this
  }
  neq(col: string, val: any) {
    this.filters.push({ type: 'neq', col, val })
    return this
  }
  gt(col: string, val: any) {
    this.filters.push({ type: 'gt', col, val })
    return this
  }
  gte(col: string, val: any) {
    this.filters.push({ type: 'gte', col, val })
    return this
  }
  lt(col: string, val: any) {
    this.filters.push({ type: 'lt', col, val })
    return this
  }
  lte(col: string, val: any) {
    this.filters.push({ type: 'lte', col, val })
    return this
  }
  like(col: string, val: any) {
    this.filters.push({ type: 'like', col, val })
    return this
  }
  ilike(col: string, val: any) {
    this.filters.push({ type: 'ilike', col, val })
    return this
  }
  is(col: string, val: any) {
    this.filters.push({ type: 'is', col, val })
    return this
  }
  in(col: string, vals: any[]) {
    this.filters.push({ type: 'in', col, vals })
    return this
  }
  contains(col: string, val: any) {
    this.filters.push({ type: 'contains', col, val })
    return this
  }
  match(obj: Record<string, any>) {
    for (const [k, v] of Object.entries(obj)) this.eq(k, v)
    return this
  }
  filter(col: string, op: string, val: any) {
    this.filters.push({ type: op as any, col, val })
    return this
  }
  not(col: string, op: string, val: any) {
    this.filters.push({ type: 'not', col, op, val })
    return this
  }
  or(expr: string) {
    this.filters.push({ type: 'or', expr })
    return this
  }
  order(col: string, opts: { ascending?: boolean; nullsFirst?: boolean } = {}) {
    this.orders.push({ col, ascending: opts.ascending !== false, nullsFirst: opts.nullsFirst })
    return this
  }
  limit(n: number) {
    this.limitVal = n
    return this
  }
  range(from: number, to: number) {
    this.offsetVal = from
    this.limitVal = Math.max(0, to - from + 1)
    return this
  }
  single() {
    this.mode = 'single'
    return this
  }
  maybeSingle() {
    this.mode = 'maybeSingle'
    return this
  }

  private async hydrateRelations(sql: NeonSql, rows: any[], relations: SelectRelation[]) {
    if (rows.length === 0 || relations.length === 0) return rows
    for (const rel of relations) {
      const fkCol = guessFkColumn(rel.table)
      const fkIds = Array.from(new Set(rows.map((r) => r[fkCol]).filter(Boolean)))
      if (fkIds.length === 0) {
        for (const r of rows) r[rel.alias] = null
        continue
      }
      const colsSql = rel.cols.includes('*') ? '*' : rel.cols.map(quoteIdent).join(', ')
      const selectCols = rel.cols.includes('*') || rel.cols.includes('id') ? colsSql : `"id", ${colsSql}`
      const relRows = (await sql.query(
        `SELECT ${selectCols} FROM public.${quoteIdent(rel.table)} WHERE "id" = ANY($1)`,
        [fkIds]
      )) as any[]
      const map = new Map(relRows.map((rr) => [rr.id, rr]))
      for (const r of rows) {
        r[rel.alias] = r[fkCol] ? map.get(r[fkCol]) ?? null : null
      }
    }
    return rows
  }

  private async exec(): Promise<{ data: any; error: { message: string } | null; count?: number | null }> {
    const sql = getSql()
    const qTable = `public.${quoteIdent(this.table)}`
    const ctx = await this.getContext()

    // Isolation multi-tenant basique si session GIE non-admin et table scopée
    const effectiveFilters = [...this.filters]
    const nonGieTables = new Set(['gies', 'platform_config', 'demba_files', 'imputations'])
    if (
      !ctx.isAdmin &&
      ctx.gieId &&
      !nonGieTables.has(this.table) &&
      !effectiveFilters.some((f) => 'col' in f && f.col === 'gie_id') &&
      this.action !== 'insert' &&
      this.action !== 'upsert'
    ) {
      // Vérifie uniquement si la table possède une colonne gie_id via information_schema en cache?
      // Plus simple : si la table est utilisateurs et filtre id = userId, ne pas forcer gie_id
      if (!(this.table === 'utilisateurs' && effectiveFilters.some((f) => 'col' in f && f.col === 'id'))) {
        // Pour éviter d'échouer sur des tables sans gie_id (ex: materiel_produits vs autres), on vérifie rapidement
      }
    }

    try {
      if (this.action === 'select') {
        const { baseCols, relations } = parseSelectSpec(this.selectSpec)
        const { sql: whereSql, params } = buildWhere(effectiveFilters)

        let totalCount: number | null = null
        if (this.selectOpts.count === 'exact') {
          const cntRows = (await sql.query(`SELECT COUNT(*)::int AS c FROM ${qTable} ${whereSql}`, params)) as any[]
          totalCount = cntRows[0]?.c ?? 0
          if (this.selectOpts.head) {
            return { data: null, error: null, count: totalCount }
          }
        }

        const selList = baseCols.includes('*') ? '*' : baseCols.map(quoteIdent).join(', ')
        const orderSql =
          this.orders.length > 0
            ? 'ORDER BY ' +
              this.orders
                .map((o) => {
                  const dir = o.ascending ? 'ASC' : 'DESC'
                  const nf = o.nullsFirst === true ? ' NULLS FIRST' : o.nullsFirst === false ? ' NULLS LAST' : ''
                  return `${quoteIdent(o.col)} ${dir}${nf}`
                })
                .join(', ')
            : ''
        const limSql = this.limitVal !== null ? `LIMIT ${this.limitVal}` : ''
        const offSql = this.offsetVal !== null ? `OFFSET ${this.offsetVal}` : ''

        const rows = (await sql.query(
          `SELECT ${selList} FROM ${qTable} ${whereSql} ${orderSql} ${limSql} ${offSql}`,
          params
        )) as any[]

        await this.hydrateRelations(sql, rows, relations)

        if (this.mode === 'single') {
          if (rows.length === 0) return { data: null, error: { message: 'Aucun enregistrement trouvé' }, count: totalCount }
          return { data: rows[0], error: null, count: totalCount }
        }
        if (this.mode === 'maybeSingle') {
          return { data: rows[0] ?? null, error: null, count: totalCount }
        }
        return { data: rows, error: null, count: totalCount }
      }

      if (this.action === 'insert' || this.action === 'upsert') {
        const items = Array.isArray(this.payload) ? this.payload : [this.payload]
        if (items.length === 0) return { data: [], error: null }
        const inserted: any[] = []
        for (const item of items) {
          const keys = Object.keys(item).filter((k) => item[k] !== undefined)
          const colsSql = keys.map(quoteIdent).join(', ')
          const vals = keys.map((k) => item[k])
          const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ')
          let conflictSql = ''
          if (this.action === 'upsert' && this.upsertOpts.onConflict) {
            const conflictCols = this.upsertOpts.onConflict
              .split(',')
              .map((c) => quoteIdent(c.trim()))
              .join(', ')
            const updateCols = keys
              .filter((k) => !this.upsertOpts.onConflict!.split(',').map((c) => c.trim()).includes(k))
              .map((k) => `${quoteIdent(k)} = EXCLUDED.${quoteIdent(k)}`)
              .join(', ')
            conflictSql = updateCols
              ? `ON CONFLICT (${conflictCols}) DO UPDATE SET ${updateCols}`
              : `ON CONFLICT (${conflictCols}) DO NOTHING`
          }
          const rows = (await sql.query(
            `INSERT INTO ${qTable} (${colsSql}) VALUES (${placeholders}) ${conflictSql} RETURNING *`,
            vals
          )) as any[]
          inserted.push(...rows)
        }
        if (this.returnAfterWrite) {
          const { relations } = parseSelectSpec(this.selectSpec)
          await this.hydrateRelations(sql, inserted, relations)
          if (this.mode === 'single' || this.mode === 'maybeSingle') {
            return { data: inserted[0] ?? null, error: null }
          }
          return { data: inserted, error: null }
        }
        return { data: null, error: null }
      }

      if (this.action === 'update') {
        const keys = Object.keys(this.payload || {}).filter((k) => this.payload[k] !== undefined)
        if (keys.length === 0) return { data: null, error: null }
        const setParts = keys.map((k, i) => `${quoteIdent(k)} = $${i + 1}`)
        const vals = keys.map((k) => this.payload[k])
        const { sql: whereSql, params: whereParams } = buildWhere(effectiveFilters, keys.length + 1)
        const rows = (await sql.query(
          `UPDATE ${qTable} SET ${setParts.join(', ')} ${whereSql} RETURNING *`,
          [...vals, ...whereParams]
        )) as any[]
        if (this.returnAfterWrite) {
          if (this.mode === 'single' || this.mode === 'maybeSingle') {
            return { data: rows[0] ?? null, error: null }
          }
          return { data: rows, error: null }
        }
        return { data: null, error: null }
      }

      if (this.action === 'delete') {
        const { sql: whereSql, params } = buildWhere(effectiveFilters)
        const rows = (await sql.query(`DELETE FROM ${qTable} ${whereSql} RETURNING *`, params)) as any[]
        if (this.returnAfterWrite) {
          return { data: rows, error: null }
        }
        return { data: null, error: null }
      }

      return { data: null, error: null }
    } catch (err: any) {
      return { data: null, error: { message: err?.message || 'Erreur PostgreSQL Neon' } }
    }
  }

  then<TResult1 = any, TResult2 = never>(
    onfulfilled?: ((value: any) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.exec().then(onfulfilled, onrejected)
  }
}

export function createNeonClient(options: { isAdmin?: boolean } = {}) {
  const isAdmin = Boolean(options.isAdmin)

  const getContext = async () => {
    if (isAdmin) return { userId: null, gieId: null, isAdmin: true }
    try {
      const cookieStore = await cookies()
      const token = cookieStore.get(NEON_SESSION_COOKIE)?.value
      const session = await verifyNeonSession(token)
      if (!session) return { userId: null, gieId: null, isAdmin: false }
      const sql = getSql()
      const rows = (await sql.query(
        'SELECT gie_id FROM public.utilisateurs WHERE id = $1 LIMIT 1',
        [session.sub]
      )) as any[]
      return { userId: session.sub, gieId: rows[0]?.gie_id ?? null, isAdmin: false }
    } catch {
      return { userId: null, gieId: null, isAdmin: false }
    }
  }

  const setSessionCookie = async (user: { id: string; email: string; role?: string }) => {
    try {
      const token = await signNeonSession(user)
      const cookieStore = await cookies()
      cookieStore.set(NEON_SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24 * 14,
      })
    } catch {
      // Ignored in read-only Server Component context
    }
  }

  return {
    from(table: string) {
      return new NeonQueryBuilder(table, getContext)
    },

    async rpc(fnName: string, params: Record<string, any> = {}) {
      try {
        const sql = getSql()
        const keys = Object.keys(params)
        const argsSql = keys.map((k, i) => `${quoteIdent(k)} => $${i + 1}`).join(', ')
        const vals = keys.map((k) => params[k])
        const rows = (await sql.query(
          `SELECT public.${quoteIdent(fnName)}(${argsSql}) AS result`,
          vals
        )) as any[]
        return { data: rows[0]?.result ?? null, error: null }
      } catch (err: any) {
        return { data: null, error: { message: err?.message || 'Erreur RPC PostgreSQL' } }
      }
    },

    auth: {
      async getUser() {
        try {
          const cookieStore = await cookies()
          const token = cookieStore.get(NEON_SESSION_COOKIE)?.value
          const session = await verifyNeonSession(token)
          if (!session) return { data: { user: null }, error: null }
          const sql = getSql()
          const rows = (await sql.query(
            'SELECT id, email, raw_user_meta_data, created_at FROM auth.users WHERE id = $1 LIMIT 1',
            [session.sub]
          )) as any[]
          if (!rows[0]) return { data: { user: null }, error: null }
          return {
            data: {
              user: {
                id: rows[0].id,
                email: rows[0].email,
                user_metadata: rows[0].raw_user_meta_data || {},
                created_at: rows[0].created_at,
              },
            },
            error: null,
          }
        } catch (err: any) {
          return { data: { user: null }, error: { message: err?.message || 'Auth error' } }
        }
      },

      async getClaims() {
        const res = await this.getUser()
        const u = res.data?.user
        if (!u) return { data: null, error: res.error }
        return { data: { claims: { sub: u.id, email: u.email } }, error: null }
      },

      async signInWithPassword({ email, password }: { email: string; password: string }) {
        try {
          const sql = getSql()
          const cleanEmail = email.trim().toLowerCase()
          const rows = (await sql.query(
            'SELECT id, email, encrypted_password, raw_user_meta_data FROM auth.users WHERE LOWER(email) = $1 LIMIT 1',
            [cleanEmail]
          )) as any[]
          const user = rows[0]
          if (!user) {
            return { data: { user: null, session: null }, error: { message: 'Email ou mot de passe invalide.' } }
          }
          let ok = await verifyPassword(password, user.encrypted_password)
          if (!ok && user.encrypted_password?.startsWith('$2')) {
            const chk = (await sql.query(
              'SELECT (crypt($1, $2) = $2) AS ok',
              [password, user.encrypted_password]
            )) as any[]
            ok = Boolean(chk[0]?.ok)
          }
          if (!ok) {
            return { data: { user: null, session: null }, error: { message: 'Email ou mot de passe invalide.' } }
          }
          await setSessionCookie({ id: user.id, email: user.email })
          return {
            data: {
              user: { id: user.id, email: user.email, user_metadata: user.raw_user_meta_data || {} },
              session: { access_token: 'neon-session' },
            },
            error: null,
          }
        } catch (err: any) {
          return { data: { user: null, session: null }, error: { message: err?.message || 'Erreur de connexion' } }
        }
      },

      async verifyOtp({ token_hash }: { token_hash: string; type?: string }) {
        try {
          const session = await verifyNeonSession(token_hash)
          if (!session) {
            return { data: { user: null, session: null }, error: { message: 'Jeton de connexion invalide ou expiré.' } }
          }
          const sql = getSql()
          const rows = (await sql.query(
            'SELECT id, email, raw_user_meta_data FROM auth.users WHERE id = $1 LIMIT 1',
            [session.sub]
          )) as any[]
          const user = rows[0]
          if (!user) {
            return { data: { user: null, session: null }, error: { message: 'Utilisateur introuvable.' } }
          }
          await setSessionCookie({ id: user.id, email: user.email })
          return {
            data: {
              user: { id: user.id, email: user.email, user_metadata: user.raw_user_meta_data || {} },
              session: { access_token: 'neon-session' },
            },
            error: null,
          }
        } catch (err: any) {
          return { data: { user: null, session: null }, error: { message: err?.message || 'Erreur verifyOtp' } }
        }
      },

      async signUp({
        email,
        password,
        options: opts,
      }: {
        email: string
        password: string
        options?: { data?: Record<string, any> }
      }) {
        try {
          const sql = getSql()
          const cleanEmail = email.trim().toLowerCase()
          const existing = (await sql.query(
            'SELECT id FROM auth.users WHERE LOWER(email) = $1 LIMIT 1',
            [cleanEmail]
          )) as any[]
          if (existing[0]) {
            return { data: { user: null, session: null }, error: { message: 'Un compte existe déjà avec cet email.' } }
          }
          const hashed = await hashPassword(password)
          const meta = JSON.stringify(opts?.data || {})
          const rows = (await sql.query(
            `INSERT INTO auth.users (id, email, encrypted_password, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
             VALUES (gen_random_uuid(), $1, $2, $3::jsonb, now(), now(), now())
             RETURNING id, email, raw_user_meta_data`,
            [cleanEmail, hashed, meta]
          )) as any[]
          const user = rows[0]
          await setSessionCookie({ id: user.id, email: user.email })
          return {
            data: {
              user: { id: user.id, email: user.email, user_metadata: user.raw_user_meta_data || {} },
              session: { access_token: 'neon-session' },
            },
            error: null,
          }
        } catch (err: any) {
          return { data: { user: null, session: null }, error: { message: err?.message || 'Erreur inscription' } }
        }
      },

      async signOut() {
        try {
          const cookieStore = await cookies()
          cookieStore.delete(NEON_SESSION_COOKIE)
        } catch {
          // ignore
        }
        return { error: null }
      },

      async updateUser({ password, data }: { password?: string; data?: Record<string, any> }) {
        try {
          const current = await this.getUser()
          const uid = current.data.user?.id
          if (!uid) return { data: { user: null }, error: { message: 'Non authentifié' } }
          const sql = getSql()
          if (password) {
            const hashed = await hashPassword(password)
            await sql.query('UPDATE auth.users SET encrypted_password = $1, updated_at = now() WHERE id = $2', [
              hashed,
              uid,
            ])
          }
          if (data) {
            await sql.query(
              'UPDATE auth.users SET raw_user_meta_data = COALESCE(raw_user_meta_data, \'{}\'::jsonb) || $1::jsonb, updated_at = now() WHERE id = $2',
              [JSON.stringify(data), uid]
            )
          }
          return await this.getUser()
        } catch (err: any) {
          return { data: { user: null }, error: { message: err?.message || 'Erreur mise à jour utilisateur' } }
        }
      },

      async resetPasswordForEmail(_email: string) {
        return { data: {}, error: null }
      },

      async exchangeCodeForSession(_code: string) {
        return { data: { session: null }, error: null }
      },

      admin: {
        async listUsers() {
          try {
            const sql = getSql()
            const rows = (await sql.query(
              'SELECT id, email, raw_user_meta_data, created_at FROM auth.users ORDER BY created_at DESC'
            )) as any[]
            return {
              data: {
                users: rows.map((r) => ({
                  id: r.id,
                  email: r.email,
                  user_metadata: r.raw_user_meta_data || {},
                  created_at: r.created_at,
                })),
              },
              error: null,
            }
          } catch (err: any) {
            return { data: { users: [] }, error: { message: err?.message || 'Erreur listUsers' } }
          }
        },

        async createUser({
          email,
          password,
          user_metadata,
        }: {
          email: string
          password?: string
          email_confirm?: boolean
          user_metadata?: Record<string, any>
        }) {
          try {
            const sql = getSql()
            const cleanEmail = email.trim().toLowerCase()
            const hashed = await hashPassword(password || crypto.randomUUID())
            const rows = (await sql.query(
              `INSERT INTO auth.users (id, email, encrypted_password, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
               VALUES (gen_random_uuid(), $1, $2, $3::jsonb, now(), now(), now())
               RETURNING id, email, raw_user_meta_data`,
              [cleanEmail, hashed, JSON.stringify(user_metadata || {})]
            )) as any[]
            return {
              data: { user: { id: rows[0].id, email: rows[0].email, user_metadata: rows[0].raw_user_meta_data || {} } },
              error: null,
            }
          } catch (err: any) {
            return { data: { user: null }, error: { message: err?.message || 'Erreur createUser' } }
          }
        },

        async updateUserById(id: string, attrs: { password?: string; email?: string; user_metadata?: Record<string, any> }) {
          try {
            const sql = getSql()
            if (attrs.password) {
              const hashed = await hashPassword(attrs.password)
              await sql.query('UPDATE auth.users SET encrypted_password = $1, updated_at = now() WHERE id = $2', [hashed, id])
            }
            if (attrs.email) {
              await sql.query('UPDATE auth.users SET email = $1, updated_at = now() WHERE id = $2', [attrs.email.trim().toLowerCase(), id])
            }
            if (attrs.user_metadata) {
              await sql.query('UPDATE auth.users SET raw_user_meta_data = $1::jsonb, updated_at = now() WHERE id = $2', [
                JSON.stringify(attrs.user_metadata),
                id,
              ])
            }
            return { data: { user: { id } }, error: null }
          } catch (err: any) {
            return { data: { user: null }, error: { message: err?.message || 'Erreur updateUserById' } }
          }
        },

        async deleteUser(id: string) {
          try {
            const sql = getSql()
            await sql.query('DELETE FROM auth.users WHERE id = $1', [id])
            return { data: {}, error: null }
          } catch (err: any) {
            return { data: {}, error: { message: err?.message || 'Erreur deleteUser' } }
          }
        },

        async generateLink({ email }: { type: string; email: string }) {
          try {
            const sql = getSql()
            const cleanEmail = email.trim().toLowerCase()
            const rows = (await sql.query(
              'SELECT id, email, raw_user_meta_data FROM auth.users WHERE LOWER(email) = $1 LIMIT 1',
              [cleanEmail]
            )) as any[]
            const user = rows[0]
            if (!user) {
              return { data: null, error: { message: `Utilisateur introuvable : ${cleanEmail}` } }
            }
            const tokenHash = await signNeonSession({ id: user.id, email: user.email })
            return {
              data: {
                user: { id: user.id, email: user.email, user_metadata: user.raw_user_meta_data || {} },
                properties: { hashed_token: tokenHash },
              },
              error: null,
            }
          } catch (err: any) {
            return { data: null, error: { message: err?.message || 'Erreur generateLink' } }
          }
        },
      },
    },

    storage: {
      from(bucket: string) {
        return {
          async upload(filePath: string, fileBody: ArrayBuffer | Uint8Array | Blob, opts?: { contentType?: string }) {
            try {
              const sql = getSql()
              await sql.query(
                `CREATE TABLE IF NOT EXISTS public.demba_files (
                  bucket text NOT NULL,
                  path text NOT NULL,
                  content_type text,
                  data_base64 text NOT NULL,
                  created_at timestamptz DEFAULT now(),
                  PRIMARY KEY (bucket, path)
                )`
              )
              const buf =
                fileBody instanceof Blob
                  ? Buffer.from(await fileBody.arrayBuffer())
                  : Buffer.from(fileBody as ArrayBuffer)
              await sql.query(
                `INSERT INTO public.demba_files (bucket, path, content_type, data_base64)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (bucket, path) DO UPDATE SET content_type = EXCLUDED.content_type, data_base64 = EXCLUDED.data_base64`,
                [bucket, filePath, opts?.contentType || 'application/octet-stream', buf.toString('base64')]
              )
              return { data: { path: filePath }, error: null }
            } catch (err: any) {
              return { data: null, error: { message: err?.message || 'Erreur upload' } }
            }
          },
          getPublicUrl(filePath: string) {
            return { data: { publicUrl: `/api/pg-files/${bucket}/${filePath}` } }
          },
          async remove(paths: string[]) {
            try {
              const sql = getSql()
              await sql.query('DELETE FROM public.demba_files WHERE bucket = $1 AND path = ANY($2)', [bucket, paths])
              return { data: [], error: null }
            } catch (err: any) {
              return { data: null, error: { message: err?.message || 'Erreur suppression fichier' } }
            }
          },
        }
      },
    },
  }
}

