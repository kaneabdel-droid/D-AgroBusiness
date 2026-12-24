import crypto from 'crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'
import { initiateMaketouPayment } from '@/lib/payments/maketou'
import { siteUrl } from '@/lib/payments/config'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type LocalPlan = 'standard' | 'medium' | 'premium'
type LocalFormule = 'unlimited_full' | 'unlimited_tranche1' | 'annual'
type LocalMethod = 'maketou' | 'caisse'

const LOCAL_PRICES: Record<LocalPlan, Record<LocalFormule, number>> = {
  standard: { unlimited_full: 250000, unlimited_tranche1: 125000, annual: 65000 },
  medium: { unlimited_full: 350000, unlimited_tranche1: 175000, annual: 100000 },
  premium: { unlimited_full: 400000, unlimited_tranche1: 200000, annual: 120000 },
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, error: 'Requête JSON invalide.' }, { status: 400 })
    }

    const plan = String(body.plan || 'standard') as LocalPlan
    const formule = String(body.formule || 'unlimited_full') as LocalFormule
    const method = String(body.method || 'maketou') as LocalMethod
    const orgName = String(body.orgName || '').trim()
    const email = String(body.email || '').trim()
    const phoneLocal = String(body.phoneLocal || '').trim()
    const maxDevices = Math.max(1, Math.min(500, parseInt(String(body.maxDevices || '1'), 10) || 1))

    if (!['standard', 'medium', 'premium'].includes(plan)) return NextResponse.json({ ok: false, error: 'Palier invalide.' }, { status: 400 })
    if (!['unlimited_full', 'unlimited_tranche1', 'annual'].includes(formule)) return NextResponse.json({ ok: false, error: 'Formule invalide.' }, { status: 400 })
    if (!['maketou', 'caisse'].includes(method)) return NextResponse.json({ ok: false, error: 'Moyen de paiement invalide.' }, { status: 400 })
    if (!orgName) return NextResponse.json({ ok: false, error: "Veuillez indiquer le nom de votre entreprise." }, { status: 400 })
    if (!email || !email.includes('@')) return NextResponse.json({ ok: false, error: 'Adresse e-mail invalide.' }, { status: 400 })
    if (!phoneLocal) return NextResponse.json({ ok: false, error: 'Veuillez renseigner votre numéro de téléphone.' }, { status: 400 })

    const montant = LOCAL_PRICES[plan][formule]
    const reference = `DAGLOC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`

    if (method === 'caisse') {
      return NextResponse.json({ ok: true, caisse: true, reference, montant, plan, formule, orgName, maxDevices })
    }

    const admin = createAdminClient()
    let maketouProductId: string | null = null
    try {
      const { data: produit } = await admin
        .from('maketou_produits')
        .select('product_id')
        .eq('montant', montant)
        .maybeSingle()
      maketouProductId = produit?.product_id || null
    } catch {
      // Fallback env var
    }
    maketouProductId = maketouProductId || process.env.MAKETOU_PRODUCT_ID || null

    if (!maketouProductId) {
      return NextResponse.json(
        {
          ok: false,
          error: `Aucun produit Maketou n’est encore configuré pour ${montant.toLocaleString('fr-FR')} FCFA. Vous pouvez choisir Paiement direct caisse ou configurer ce montant sur Maketou.`,
        },
        { status: 400 }
      )
    }

    const returnUrl = `${siteUrl}/checkout-local?paid=1&ref=${encodeURIComponent(reference)}&plan=${encodeURIComponent(plan)}&formule=${encodeURIComponent(formule)}&montant=${montant}&client=${encodeURIComponent(orgName)}&email=${encodeURIComponent(email)}&tel=${encodeURIComponent(phoneLocal)}&postes=${maxDevices}`
    const result = await initiateMaketouPayment({
      productId: maketouProductId,
      reference,
      phoneLocal,
      countryCode: 'SN',
      customerEmail: email,
      customerName: orgName,
      returnUrl,
      montantAttendu: montant,
    })

    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 })
    }

    return NextResponse.json({ ok: true, checkoutUrl: result.checkoutUrl, reference })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erreur serveur lors du paiement local.' },
      { status: 500 }
    )
  }
}

