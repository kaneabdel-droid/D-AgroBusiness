'use client'

import { useState, useEffect } from 'react'
import { KeyRound, Copy, Check, ShieldAlert, ShieldCheck, RefreshCw, Laptop, AlertTriangle } from 'lucide-react'

type LocalLicenseTier = 'standard' | 'medium' | 'premium'
type LocalPaymentStatus = 'full' | 'tranche_1' | 'suspended'

const LOCAL_TIER_PRICES: Record<LocalLicenseTier, number> = {
  standard: 250000,
  medium: 350000,
  premium: 400000,
}

export default function LicencesClient({ hasSigningKey = true }: { hasSigningKey?: boolean }) {
  const [tier, setTier] = useState<LocalLicenseTier>('medium')
  const [paymentStatus, setPaymentStatus] = useState<LocalPaymentStatus>('full')
  const [maxDevices, setMaxDevices] = useState<number>(3)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ licenseKey: string; payload: any } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [saasSubscriptions, setSaasSubscriptions] = useState<any[]>([])
  const [history, setHistory] = useState<{ id: string; org: string; tier: string; pay: string; maxDevices: number; due: string | null; key: string; at: string }[]>([])

  useEffect(() => {
    fetch('/api/admin/licences', { credentials: 'same-origin' }).then((r) => r.json()).then((d) => { if (Array.isArray(d?.subscriptions)) setSaasSubscriptions(d.subscriptions) }).catch(() => {})
    try {
      const raw = window.localStorage.getItem('demba_lic_history_d-agrobusiness')
      if (raw) setHistory(JSON.parse(raw))
    } catch {}
  }, [])

  const [updLoading, setUpdLoading] = useState(false)
  const [updCode, setUpdCode] = useState<string | null>(null)
  const [updError, setUpdError] = useState<string | null>(null)
  const [updCopied, setUpdCopied] = useState(false)

  const totalPrice = LOCAL_TIER_PRICES[tier]
  const defaultTranche = Math.round(totalPrice / 2)
  const defaultDueDate = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  async function postApi(payload: Record<string, unknown>) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
      const res = await fetch('/api/admin/licences', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) return { error: data?.error || `Erreur serveur (${res.status}).` }
      return data
    } catch (err: any) {
      if (err?.name === 'AbortError') return { error: 'Délai dépassé (15s).' }
      return { error: err?.message || 'Erreur réseau.' }
    } finally {
      clearTimeout(timer)
    }
  }

  async function handleGenerate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const fd = new FormData(e.currentTarget)
      const res = await postApi({
        kind: 'license',
        gieName: fd.get('gieName'),
        tier: fd.get('tier'),
        maxDevices: fd.get('maxDevices'),
        paymentStatus: fd.get('paymentStatus'),
        tranche1Paid: fd.get('tranche1Paid'),
        tranche2DueDate: fd.get('tranche2DueDate'),
        boundDeviceHash: fd.get('boundDeviceHash'),
        licenseId: fd.get('licenseId'),
      })
      if (res?.error) setError(res.error)
      else if (res?.licenseKey) {
        setResult({ licenseKey: res.licenseKey, payload: res.payload })
        const entry = { id: res.payload.id, org: res.payload.gie, tier: res.payload.tier, pay: res.payload.pay, maxDevices: res.payload.maxDevices, due: res.payload.due, key: res.licenseKey, at: new Date().toISOString().slice(0, 10) }
        setHistory((prev) => {
          const next = [entry, ...prev].slice(0, 50)
          try { window.localStorage.setItem('demba_lic_history_d-agrobusiness', JSON.stringify(next)) } catch {}
          return next
        })
      }
    } finally {
      setLoading(false)
    }
  }

  async function handleGenerateUpdate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setUpdLoading(true)
    setUpdError(null)
    setUpdCode(null)
    try {
      const fd = new FormData(e.currentTarget)
      const res = await postApi({
        kind: 'update',
        version: fd.get('version'),
        notes: fd.get('notes'),
      })
      if (res?.error) setUpdError(res.error)
      else if (res?.updateCode) setUpdCode(res.updateCode)
    } finally {
      setUpdLoading(false)
    }
  }

  async function copyText(text: string, isUpdate = false) {
    await navigator.clipboard.writeText(text)
    if (isUpdate) {
      setUpdCopied(true)
      setTimeout(() => setUpdCopied(false), 2000)
    } else {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const inputClass =
    'mt-1 block w-full rounded-lg border border-surface-border bg-background px-3 py-2 text-sm text-foreground shadow-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary'

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold font-heading text-foreground flex items-center gap-2">
          <KeyRound className="h-6 w-6 text-primary" />
          Licences Locales D-AGROBUSINESS (Installable sans Internet)
        </h1>
        <p className="mt-1 text-sm text-foreground-muted">
          Émettez des clés cryptographiques ECDSA P-256 (`DAGRO-...`). Nombre de postes librement défini à l&apos;émission.
        </p>
      </div>

      {!hasSigningKey && (
        <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 flex items-start gap-3 text-sm text-foreground">
          <AlertTriangle className="h-5 w-5 text-warning shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Clé privée non configurée sur cet environnement</p>
            <p className="text-xs text-foreground-muted mt-1">
              Ajoutez <code className="font-mono text-foreground">DAGRO_LICENSE_PRIVATE_KEY_JWK</code> dans Vercel → Settings → Environment Variables puis redéployez.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <form onSubmit={handleGenerate} className="lg:col-span-3 rounded-xl border border-surface-border bg-background p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-foreground">Émettre ou mettre à jour une clé de licence</h2>

          <div>
            <label htmlFor="gieName" className="block text-sm font-medium text-foreground">Nom de l&apos;entreprise / bénéficiaire *</label>
            <input id="gieName" name="gieName" type="text" required placeholder="Ex: Agro-Industrie Riz du Delta" className={inputClass} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tier" className="block text-sm font-medium text-foreground">Palier de licence</label>
              <select id="tier" name="tier" value={tier} onChange={(e) => setTier(e.target.value as LocalLicenseTier)} className={inputClass}>
                <option value="standard">Standard — 250 000 FCFA</option>
                <option value="medium">Medium (+ Usine) — 350 000 FCFA</option>
                <option value="premium">Premium (+ Usine &amp; RH/Paie) — 400 000 FCFA</option>
              </select>
            </div>
            <div>
              <label htmlFor="maxDevices" className="block text-sm font-medium text-foreground flex items-center gap-1.5">
                <Laptop className="h-4 w-4 text-primary" />
                Nombre de postes autorisés *
              </label>
              <input
                id="maxDevices"
                name="maxDevices"
                type="number"
                min={1}
                max={500}
                required
                value={maxDevices}
                onChange={(e) => setMaxDevices(Math.max(1, Number(e.target.value) || 1))}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="paymentStatus" className="block text-sm font-medium text-foreground">Mode / Statut de paiement</label>
              <select id="paymentStatus" name="paymentStatus" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as LocalPaymentStatus)} className={inputClass}>
                <option value="full">Paiement intégral (Licence illimitée définitive)</option>
                <option value="tranche_1">1re tranche réglée (Suspendue si 2e tranche impayée)</option>
                <option value="suspended">Code de suspension immédiate</option>
              </select>
            </div>
            <div>
              <label htmlFor="licenseId" className="block text-sm font-medium text-foreground">ID Licence existant (optionnel)</label>
              <input id="licenseId" name="licenseId" type="text" placeholder="Ex: DAG-A1B2C3D4" className={inputClass} />
            </div>
          </div>

          {paymentStatus === 'tranche_1' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border border-warning/40 bg-warning/10 p-4">
              <div>
                <label htmlFor="tranche1Paid" className="block text-xs font-semibold text-foreground">Montant 1re tranche reçue (FCFA)</label>
                <input id="tranche1Paid" name="tranche1Paid" type="number" min={0} max={totalPrice} defaultValue={defaultTranche} className={inputClass} />
              </div>
              <div>
                <label htmlFor="tranche2DueDate" className="block text-xs font-semibold text-foreground">Échéance 2e tranche</label>
                <input id="tranche2DueDate" name="tranche2DueDate" type="date" required defaultValue={defaultDueDate} className={inputClass} />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="boundDeviceHash" className="block text-sm font-medium text-foreground">Empreinte appareil principal (optionnel)</label>
            <input id="boundDeviceHash" name="boundDeviceHash" type="text" placeholder="Laissez vide pour lier automatiquement au 1er appareil activé" className={inputClass} />
          </div>

          {error && <p className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger">{error}</p>}

          <button type="submit" disabled={loading} className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-primary-hover disabled:opacity-50">
            {loading ? 'Signature cryptographique...' : 'Générer la clé de licence signée'}
          </button>
        </form>

        <div className="lg:col-span-2 rounded-xl border border-surface-border bg-background p-6 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground mb-3">Clé générée</h2>
            {result ? (
              <div className="space-y-4">
                <div className={`rounded-lg p-3 text-xs font-medium flex items-center gap-2 ${
                  result.payload.pay === 'full' ? 'bg-success/10 text-success border border-success/30' : 'bg-warning/10 text-warning border border-warning/30'
                }`}>
                  {result.payload.pay === 'full' ? <ShieldCheck className="h-4 w-4 shrink-0" /> : <ShieldAlert className="h-4 w-4 shrink-0" />}
                  <span>
                    {result.payload.pay === 'full'
                      ? `Licence ILLIMITÉE (${result.payload.tier.toUpperCase()} — ${result.payload.maxDevices} poste(s))`
                      : result.payload.pay === 'tranche_1'
                        ? `Tranche 1 (${result.payload.paid.toLocaleString('fr-FR')} F reçus — Solde ${result.payload.rem.toLocaleString('fr-FR')} F)`
                        : `Code de SUSPENSION (${result.payload.id})`}
                  </span>
                </div>
                <textarea readOnly rows={5} value={result.licenseKey} className="w-full rounded-lg border border-surface-border bg-surface p-3 font-mono text-xs text-foreground break-all" />
                <button type="button" onClick={() => copyText(result.licenseKey)} className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-foreground text-background px-4 py-2 text-sm font-semibold">
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Clé copiée !' : 'Copier la clé de licence'}
                </button>
              </div>
            ) : (
              <p className="text-sm text-foreground-muted italic">Remplissez le formulaire à gauche pour générer une clé D-AGROBUSINESS Local signée ECDSA P-256.</p>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-surface-border bg-background p-6 shadow-sm">
        <h2 className="text-base font-semibold text-foreground flex items-center gap-2 mb-1">
          <RefreshCw className="h-5 w-5 text-primary" />
          Générateur de Code de Mise à Jour (D-AGROBUSINESS Local)
        </h2>
        <form onSubmit={handleGenerateUpdate} className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label htmlFor="version" className="block text-xs font-medium text-foreground">Version cible *</label>
            <input id="version" name="version" type="text" required placeholder="Ex: 1.2.0" className={inputClass} />
          </div>
          <div>
            <label htmlFor="notes" className="block text-xs font-medium text-foreground">Notes de version</label>
            <input id="notes" name="notes" type="text" placeholder="Améliorations usine & paie..." className={inputClass} />
          </div>
          <button type="submit" disabled={updLoading} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50">
            {updLoading ? 'Génération...' : 'Générer le code MAJ'}
          </button>
        </form>
        {updError && <p className="mt-3 text-sm text-danger">{updError}</p>}
        {updCode && (
          <div className="mt-4 flex flex-col sm:flex-row gap-2">
            <input readOnly value={updCode} className="flex-1 rounded-lg border border-surface-border bg-surface px-3 py-2 font-mono text-xs text-foreground" />
            <button type="button" onClick={() => copyText(updCode, true)} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-surface-border bg-surface px-3 py-2 text-xs font-semibold">
              {updCopied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
              {updCopied ? 'Copié' : 'Copier'}
            </button>
          </div>
        )}
      </div>

      {history.length > 0 && (
        <div className="rounded-xl border border-surface-border bg-surface p-6 space-y-3">
          <h2 className="font-semibold text-base">Historique des licences émises ({history.length})</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-foreground-muted border-b border-surface-border">
                <tr>
                  <th className="text-left py-2">ID</th>
                  <th className="text-left py-2">Organisation</th>
                  <th className="text-left py-2">Palier</th>
                  <th className="text-left py-2">Type</th>
                  <th className="text-left py-2">Postes</th>
                  <th className="text-left py-2">Échéance</th>
                  <th className="text-right py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id + h.at} className="border-b border-surface-border/50">
                    <td className="py-2 font-mono font-semibold">{h.id}</td>
                    <td className="py-2">{h.org}</td>
                    <td className="py-2 uppercase">{h.tier}</td>
                    <td className="py-2">{h.pay}</td>
                    <td className="py-2">{h.maxDevices}</td>
                    <td className="py-2">{h.due || 'Illimité'}</td>
                    <td className="py-2 text-right">
                      <button type="button" onClick={() => copyText(h.key)} className="text-primary font-semibold hover:underline">Copier clé</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-surface-border bg-surface p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-base">Abonnements SaaS &amp; Paiements enregistrés ({saasSubscriptions.length})</h2>
          <span className="text-xs text-foreground-muted">Synchronisé avec Supabase</span>
        </div>
        {saasSubscriptions.length === 0 ? (
          <p className="text-xs text-foreground-muted">Aucun abonnement enregistré pour le moment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-foreground-muted border-b border-surface-border">
                <tr>
                  <th className="text-left py-2">Date</th>
                  <th className="text-left py-2">Palier / Plan</th>
                  <th className="text-left py-2">Montant</th>
                  <th className="text-left py-2">Statut</th>
                  <th className="text-left py-2">Moyen / Provider</th>
                </tr>
              </thead>
              <tbody>
                {saasSubscriptions.slice(0, 20).map((s: any, idx: number) => (
                  <tr key={String(s.id || idx)} className="border-b border-surface-border/50">
                    <td className="py-2 text-foreground-muted">{String(s.created_at || '').slice(0, 10) || '—'}</td>
                    <td className="py-2 font-semibold uppercase">{String(s.palier || s.plan || s.tier || '—')}</td>
                    <td className="py-2 font-bold">{Number(s.montant_fcfa || s.montant || s.amount || 0).toLocaleString('fr-FR')} F</td>
                    <td className="py-2">{String(s.statut || s.status || '—')}</td>
                    <td className="py-2 text-foreground-muted">{String(s.provider || s.moyen_paiement || '—')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

