'use client'

import { useEffect, useState } from 'react'
import { FacturePaiementButton } from '@/components/FacturePaiementButton'
import Link from 'next/link'
import { ArrowLeft, Banknote, CheckCircle2, HardDrive, Smartphone, Phone } from 'lucide-react'

type LocalPlan = 'standard' | 'medium' | 'premium'
type LocalFormule = 'unlimited_full' | 'unlimited_tranche1' | 'annual'
type LocalMethod = 'maketou' | 'caisse'

const PLANS: Record<LocalPlan, { name: string; unlimited_full: number; unlimited_tranche1: number; annual: number }> = {
  standard: { name: 'Standard Local', unlimited_full: 250000, unlimited_tranche1: 125000, annual: 65000 },
  medium: { name: 'Medium Local', unlimited_full: 350000, unlimited_tranche1: 175000, annual: 100000 },
  premium: { name: 'Premium Local', unlimited_full: 400000, unlimited_tranche1: 200000, annual: 120000 },
}

const FORMULE_LABELS: Record<LocalFormule, string> = {
  unlimited_full: 'Licence illimitée (paiement intégral)',
  unlimited_tranche1: 'Licence illimitée — 1re tranche (50 %)',
  annual: 'Abonnement annuel Local',
}

export default function LocalCheckoutClient({ initialPlan, hasMaketou }: { initialPlan: string; hasMaketou: boolean }) {
  const validPlan: LocalPlan = ['standard', 'medium', 'premium'].includes(initialPlan)
    ? (initialPlan as LocalPlan)
    : 'standard'

  const [plan, setPlan] = useState<LocalPlan>(validPlan)
  const [formule, setFormule] = useState<LocalFormule>('unlimited_full')
  const [method, setMethod] = useState<LocalMethod>(hasMaketou ? 'maketou' : 'caisse')
  const [orgName, setOrgName] = useState('')
  const [email, setEmail] = useState('')
  const [phoneLocal, setPhoneLocal] = useState('')
  const [maxDevices, setMaxDevices] = useState(1)
  const [isProcessing, setIsProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [caisseDone, setCaisseDone] = useState<{ reference: string; montant: number } | null>(null)
  const [paidDone, setPaidDone] = useState<{
    reference: string
    montant: number
    offre: string
    clientNom: string
    clientEmail: string
    clientTel: string
    postes: number
  } | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const sp = new URLSearchParams(window.location.search)
    if (sp.get('paid') === '1' && sp.get('ref')) {
      const pKey = sp.get('plan') || ''
      const fKey = sp.get('formule') || ''
      const pObj = (PLANS as Record<string, { name?: string }>)[pKey]
      const fLabel = (FORMULE_LABELS as Record<string, string>)[fKey] || fKey || 'Licence Locale'
      const offreTxt = pObj?.name ? `${pObj.name} — ${fLabel}` : fLabel
      setPaidDone({
        reference: sp.get('ref') || '',
        montant: Number(sp.get('montant') || '0') || 0,
        offre: offreTxt,
        clientNom: sp.get('client') || '',
        clientEmail: sp.get('email') || '',
        clientTel: sp.get('tel') || '',
        postes: Math.max(1, Number(sp.get('postes') || '1') || 1),
      })
    }
  }, [])

  const planData = PLANS[plan]
  const montant = planData[formule]

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setIsProcessing(true)
    try {
      const res = await fetch('/api/checkout/local', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, formule, method, orgName, email, phoneLocal, maxDevices }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) {
        setError(data?.error || `Erreur lors de l'initiation du paiement (HTTP ${res.status}).`)
        setIsProcessing(false)
        return
      }
      if (data.caisse) {
        setCaisseDone({ reference: data.reference, montant: data.montant })
        setIsProcessing(false)
        return
      }
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl
        return
      }
      setError('Réponse inattendue du prestataire de paiement.')
      setIsProcessing(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau.')
      setIsProcessing(false)
    }
  }

  if (paidDone) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="bg-surface border border-surface-border p-8 rounded-2xl max-w-lg w-full shadow-lg space-y-5">
          <CheckCircle2 className="w-14 h-14 text-success mx-auto" />
          <div className="text-center">
            <h2 className="text-2xl font-bold font-heading">Paiement de licence confirmé</h2>
            <p className="text-sm text-foreground-muted mt-1">
              Référence : <code className="font-mono font-bold text-foreground">{paidDone.reference}</code>
            </p>
          </div>
          <div className="rounded-xl border border-surface-border bg-background p-4 text-sm space-y-1.5">
            <p><strong>Offre :</strong> {paidDone.offre}</p>
            {paidDone.clientNom && <p><strong>Client :</strong> {paidDone.clientNom} ({paidDone.postes} poste{paidDone.postes > 1 ? 's' : ''})</p>}
            {paidDone.montant > 0 && (
              <p><strong>Montant payé :</strong> <span className="font-bold text-success">{paidDone.montant.toLocaleString('fr-FR')} FCFA</span></p>
            )}
          </div>
          <FacturePaiementButton
            variant="primary"
            className="w-full"
            label="Télécharger / Imprimer la facture (PDF)"
            data={{
              reference: paidDone.reference,
              produit: 'D-AGROBUSINESS Local',
              type: 'licence',
              offre: paidDone.offre,
              details: `Licence installable (${paidDone.postes} poste${paidDone.postes > 1 ? 's' : ''})`,
              montant: paidDone.montant,
              devise: 'FCFA',
              moyenPaiement: 'maketou',
              statut: 'paye',
              clientNom: paidDone.clientNom || 'Client D-AGROBUSINESS Local',
              clientEmail: paidDone.clientEmail || null,
              clientTelephone: paidDone.clientTel || null,
            }}
          />
          <div className="text-center">
            <Link href="/tarifs" className="text-sm font-semibold text-primary hover:underline">
              Retour aux tarifs
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (caisseDone) {
    const waText = encodeURIComponent(
      `Bonjour Demba Solution, je viens d'enregistrer une commande D-AGROBUSINESS Local (${planData.name} — ${FORMULE_LABELS[formule]}, ${maxDevices} poste(s)) de ${caisseDone.montant.toLocaleString('fr-FR')} FCFA pour « ${orgName} ». Référence : ${caisseDone.reference}.`
    )
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <div className="bg-surface border border-surface-border p-8 rounded-2xl max-w-lg w-full shadow-lg space-y-5">
          <CheckCircle2 className="w-14 h-14 text-success mx-auto" />
          <div className="text-center">
            <h2 className="text-2xl font-bold font-heading">Commande caisse enregistrée</h2>
            <p className="text-sm text-foreground-muted mt-1">
              Référence : <code className="font-mono font-bold text-foreground">{caisseDone.reference}</code>
            </p>
          </div>
          <div className="rounded-xl border border-surface-border bg-background p-4 text-sm space-y-2">
            <p><strong>Offre :</strong> {planData.name} — {FORMULE_LABELS[formule]}</p>
            <p><strong>Entreprise :</strong> {orgName} ({maxDevices} poste{maxDevices > 1 ? 's' : ''})</p>
            <p><strong>Montant à régler :</strong> <span className="font-bold text-primary">{caisseDone.montant.toLocaleString('fr-FR')} FCFA</span></p>
          </div>
          <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm space-y-2">
            <p className="font-semibold text-foreground">Paiement direct caisse / Virement / Wave-OM direct :</p>
            <p className="text-xs text-foreground-muted">RIB Demba Solution : <span className="font-mono font-semibold text-foreground">SN048 08002 01057183001 43</span></p>
            <p className="text-xs text-foreground-muted">Caisse / Téléphone : <span className="font-semibold text-foreground">+221 70 848 42 98</span></p>
          </div>
          <FacturePaiementButton
            variant="primary"
            className="w-full"
            label="Télécharger / Imprimer la facture proforma"
            data={{
              reference: caisseDone.reference,
              produit: 'D-AGROBUSINESS Local',
              type: 'licence',
              offre: `${planData.name} — ${FORMULE_LABELS[formule]}`,
              details: `Licence locale installable (${maxDevices} poste${maxDevices > 1 ? 's' : ''})`,
              montant: caisseDone.montant,
              devise: 'FCFA',
              moyenPaiement: 'caisse',
              statut: 'en_attente',
              clientNom: orgName,
              clientEmail: email,
              clientTelephone: phoneLocal,
            }}
          />
          <div className="flex flex-col sm:flex-row gap-3">
            <a href={`https://wa.me/221708484298?text=${waText}`} target="_blank" rel="noopener noreferrer" className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-success px-4 py-3 text-sm font-bold text-white">
              <Phone className="w-4 h-4" /> Confirmer sur WhatsApp
            </a>
            <Link href="/tarifs" className="flex-1 inline-flex items-center justify-center rounded-xl border border-surface-border bg-background px-4 py-3 text-sm font-semibold">
              Retour aux tarifs
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-surface py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-4xl mx-auto">
        <div className="mb-8">
          <Link href="/tarifs" className="text-foreground-muted hover:text-primary flex items-center gap-2 w-fit text-sm font-medium">
            <ArrowLeft className="w-4 h-4" /> Retour aux tarifs D-AGROBUSINESS
          </Link>
        </div>

        <div className="bg-background border border-surface-border rounded-2xl overflow-hidden shadow-sm flex flex-col md:flex-row">
          <div className="bg-primary/5 p-8 md:w-2/5 border-b md:border-b-0 md:border-r border-surface-border space-y-5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">
              <HardDrive className="w-3.5 h-3.5" /> Option Local (Installable)
            </span>
            <h1 className="text-2xl font-bold font-heading">{planData.name}</h1>

            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-foreground-muted mb-1">Palier</label>
                <select value={plan} onChange={(e) => setPlan(e.target.value as LocalPlan)} className="w-full rounded-lg border border-surface-border bg-background px-3 py-2 text-sm font-medium">
                  <option value="standard">Standard Local</option>
                  <option value="medium">Medium Local (+ Usine)</option>
                  <option value="premium">Premium Local (+ Usine &amp; RH/Paie)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground-muted mb-1">Formule</label>
                <div className="space-y-2">
                  {(
                    [
                      { id: 'unlimited_full', label: 'Licence illimitée (intégral)', amount: planData.unlimited_full },
                      { id: 'unlimited_tranche1', label: 'Licence illimitée — 1re tranche (50 %)', amount: planData.unlimited_tranche1 },
                      { id: 'annual', label: 'Abonnement annuel Local', amount: planData.annual },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-3 cursor-pointer text-xs ${formule === opt.id ? 'border-primary bg-primary/10 font-semibold' : 'border-surface-border bg-background'
                        }`}
                    >
                      <span className="flex items-center gap-2">
                        <input type="radio" name="formule" checked={formule === opt.id} onChange={() => setFormule(opt.id)} className="accent-[var(--primary)]" />
                        {opt.label}
                      </span>
                      <span className="font-bold whitespace-nowrap">{opt.amount.toLocaleString('fr-FR')} F</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-surface-border">
              <p className="text-xs text-foreground-muted">Total à régler</p>
              <p className="text-3xl font-extrabold text-primary">
                {montant.toLocaleString('fr-FR')} <span className="text-base font-semibold">FCFA</span>
              </p>
            </div>
          </div>

          <div className="p-8 md:w-3/5">
            <h2 className="text-xl font-bold font-heading mb-6">Finaliser la commande D-AGROBUSINESS Local</h2>
            {error && <p className="mb-6 text-sm bg-danger/10 text-danger border border-danger/20 p-3 rounded-lg">{error}</p>}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="orgName" className="block text-xs font-semibold text-foreground mb-1">Nom de l&apos;entreprise *</label>
                  <input id="orgName" type="text" required value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Ex: Riz du Delta SA" className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="maxDevices" className="block text-xs font-semibold text-foreground mb-1">Nombre de postes souhaité</label>
                  <input id="maxDevices" type="number" min={1} max={500} value={maxDevices} onChange={(e) => setMaxDevices(Math.max(1, Number(e.target.value) || 1))} className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="email" className="block text-xs font-semibold text-foreground mb-1">E-mail de réception de la clé *</label>
                  <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="contact@entreprise.sn" className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="phoneLocal" className="block text-xs font-semibold text-foreground mb-1">Téléphone (Wave / OM / Contact) *</label>
                  <input id="phoneLocal" type="tel" required value={phoneLocal} onChange={(e) => setPhoneLocal(e.target.value)} placeholder="77 123 45 67" className="w-full rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className={`flex flex-col items-center justify-center p-4 rounded-xl border-2 cursor-pointer text-center ${method === 'maketou' ? 'border-primary bg-primary/5' : 'border-surface-border bg-surface'}`}>
                  <input type="radio" name="method" value="maketou" checked={method === 'maketou'} onChange={() => setMethod('maketou')} className="sr-only" />
                  <Smartphone className={`w-7 h-7 mb-2 ${method === 'maketou' ? 'text-primary' : 'text-foreground-muted'}`} />
                  <span className="font-bold text-sm">Mobile Money (Maketou)</span>
                  <span className="text-[11px] text-foreground-muted mt-0.5">Wave, Orange Money, Carte</span>
                </label>

                <label className={`flex flex-col items-center justify-center p-4 rounded-xl border-2 cursor-pointer text-center ${method === 'caisse' ? 'border-primary bg-primary/5' : 'border-surface-border bg-surface'}`}>
                  <input type="radio" name="method" value="caisse" checked={method === 'caisse'} onChange={() => setMethod('caisse')} className="sr-only" />
                  <Banknote className={`w-7 h-7 mb-2 ${method === 'caisse' ? 'text-primary' : 'text-foreground-muted'}`} />
                  <span className="font-bold text-sm">Paiement direct caisse</span>
                  <span className="text-[11px] text-foreground-muted mt-0.5">Espèces, Virement, Caisse Demba</span>
                </label>
              </div>

              <button type="submit" disabled={isProcessing} className="w-full rounded-xl bg-primary px-6 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-primary-hover disabled:opacity-60">
                {isProcessing
                  ? 'Traitement en cours...'
                  : method === 'maketou'
                    ? `Payer ${montant.toLocaleString('fr-FR')} FCFA via Maketou`
                    : `Valider la commande caisse (${montant.toLocaleString('fr-FR')} FCFA)`}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}

