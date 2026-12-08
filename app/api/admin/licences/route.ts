import crypto from 'crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { adminConnecte } from '@/lib/admin/garde'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type LocalLicenseTier = 'standard' | 'medium' | 'premium'
type LocalPaymentStatus = 'full' | 'tranche_1' | 'suspended'

const LOCAL_TIER_PRICES: Record<LocalLicenseTier, number> = {
  standard: 250000,
  medium: 350000,
  premium: 400000,
}

let cachedPrivateKey: crypto.KeyObject | null = null
let cachedPrivateKeyRaw: string | null = null

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function getPrivateKey(): crypto.KeyObject {
  const jwkRaw = process.env.DAGRO_LICENSE_PRIVATE_KEY_JWK?.trim()
  if (!jwkRaw) {
    throw new Error(
      'Variable d’environnement DAGRO_LICENSE_PRIVATE_KEY_JWK manquante sur le serveur (ajoutez-la dans Vercel → Settings → Environment Variables puis redéployez).'
    )
  }
  if (cachedPrivateKey && cachedPrivateKeyRaw === jwkRaw) return cachedPrivateKey
  const jwk = JSON.parse(jwkRaw) as crypto.JsonWebKey
  cachedPrivateKey = crypto.createPrivateKey({ key: jwk, format: 'jwk' })
  cachedPrivateKeyRaw = jwkRaw
  return cachedPrivateKey
}

export async function POST(request: NextRequest) {
  try {
    const user = await adminConnecte()
    if (!user) {
      return NextResponse.json({ error: 'Non autorisé — veuillez vous reconnecter sur /admin/login.' }, { status: 401 })
    }

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 })
    }

    const kind = body.kind === 'update' ? 'update' : 'license'

    if (kind === 'update') {
      const version = String(body.version || '').trim()
      const notes = String(body.notes || '').trim()
      const bundleUrl = String(body.bundleUrl || '').trim() || null
      if (!version) return NextResponse.json({ error: 'Indiquez le numéro de version (ex: 1.1.0).' }, { status: 400 })

      const payload = {
        type: 'update',
        v: version,
        notes: notes || `Mise à jour D-AGROBUSINESS Local v${version}`,
        url: bundleUrl,
        iat: new Date().toISOString().slice(0, 10),
      }
      const privateKey = getPrivateKey()
      const payloadB64 = base64UrlEncode(Buffer.from(JSON.stringify(payload), 'utf8'))
      const sigBuf = crypto.sign('sha256', Buffer.from(payloadB64, 'utf8'), { key: privateKey, dsaEncoding: 'ieee-p1363' })
      return NextResponse.json({ success: true, updateCode: `DAGUPD-${payloadB64}.${base64UrlEncode(sigBuf)}`, payload })
    }

    const gieName = String(body.gieName || '').trim()
    const tier = String(body.tier || 'standard') as LocalLicenseTier
    const maxDevices = Math.max(1, Math.min(500, parseInt(String(body.maxDevices || '1'), 10) || 1))
    const paymentStatus = String(body.paymentStatus || 'full') as LocalPaymentStatus
    const tranche1Paid = Number(body.tranche1Paid || 0)
    const tranche2DueDate = String(body.tranche2DueDate || '').trim() || null
    const boundDeviceHash = String(body.boundDeviceHash || '').trim() || null
    const existingLicenseId = String(body.licenseId || '').trim()

    if (!gieName) return NextResponse.json({ error: "Le nom de l'entreprise / bénéficiaire est obligatoire." }, { status: 400 })
    if (!['standard', 'medium', 'premium'].includes(tier)) return NextResponse.json({ error: 'Palier invalide.' }, { status: 400 })
    if (paymentStatus === 'tranche_1' && !tranche2DueDate) {
      return NextResponse.json({ error: 'Veuillez préciser la date d’échéance de la 2e tranche.' }, { status: 400 })
    }

    const totalPrice = LOCAL_TIER_PRICES[tier]
    const paidAmount =
      paymentStatus === 'full'
        ? totalPrice
        : Math.min(totalPrice, Math.max(0, tranche1Paid || Math.round(totalPrice / 2)))
    const remainingAmount = Math.max(0, totalPrice - paidAmount)

    const payload = {
      v: 1,
      id: existingLicenseId || `DAG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      gie: gieName,
      tier,
      maxDevices,
      pay: paymentStatus,
      total: totalPrice,
      paid: paidAmount,
      rem: remainingAmount,
      due: paymentStatus === 'tranche_1' ? tranche2DueDate : null,
      dev: boundDeviceHash,
      iat: new Date().toISOString().slice(0, 10),
    }

    const privateKey = getPrivateKey()
    const payloadB64 = base64UrlEncode(Buffer.from(JSON.stringify(payload), 'utf8'))
    const sigBuf = crypto.sign('sha256', Buffer.from(payloadB64, 'utf8'), { key: privateKey, dsaEncoding: 'ieee-p1363' })
    const licenseKey = `DAGRO-${payloadB64}.${base64UrlEncode(sigBuf)}`

    return NextResponse.json({ success: true, licenseKey, payload })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erreur lors de la signature de la clé.' },
      { status: 500 }
    )
  }
}


export async function GET() {
  try {
    const user = await adminConnecte()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) return NextResponse.json({ subscriptions: [] })
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await admin
      .from('abonnement_paiements')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50)
    if (error) return NextResponse.json({ subscriptions: [] })
    return NextResponse.json({ subscriptions: data || [] })
  } catch {
    return NextResponse.json({ subscriptions: [] })
  }
}
