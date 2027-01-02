import { NextRequest, NextResponse } from 'next/server'
import { createNeonClient } from '@/lib/neon-engine/pg-client'
import { isNeonMode } from '@/lib/neon-engine/session'

const ALLOWED_METHODS = new Set([
  'select', 'insert', 'update', 'upsert', 'delete',
  'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike',
  'is', 'in', 'contains', 'match', 'filter', 'not', 'or',
  'order', 'limit', 'range', 'single', 'maybeSingle',
])

export async function POST(req: NextRequest) {
  if (!isNeonMode()) {
    return NextResponse.json({ data: null, error: { message: 'Mode Neon non configuré' } }, { status: 400 })
  }
  try {
    const body = await req.json()
    const client = createNeonClient()

    if (body.kind === 'auth') {
      if (body.method === 'getUser') return NextResponse.json(await client.auth.getUser())
      if (body.method === 'signOut') return NextResponse.json(await client.auth.signOut())
      return NextResponse.json({ data: null, error: { message: 'Méthode auth non supportée' } }, { status: 400 })
    }

    const { data: authData } = await client.auth.getUser()
    if (!authData?.user) {
      return NextResponse.json({ data: null, error: { message: 'Non authentifié' } }, { status: 401 })
    }

    if (body.kind === 'rpc') {
      return NextResponse.json(await client.rpc(body.fnName, body.params || {}))
    }

    if (body.kind === 'query') {
      let q: any = client.from(String(body.table || ''))
      for (const op of body.ops || []) {
        if (ALLOWED_METHODS.has(op.method) && typeof q[op.method] === 'function') {
          q = q[op.method](...(op.args || []))
        }
      }
      return NextResponse.json(await q)
    }

    return NextResponse.json({ data: null, error: { message: 'Requête invalide' } }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ data: null, error: { message: err?.message || 'Erreur serveur' } }, { status: 500 })
  }
}

