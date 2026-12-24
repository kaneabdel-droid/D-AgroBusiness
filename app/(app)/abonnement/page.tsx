import { createClient } from '@/utils/supabase/server'
import { getContexte } from '@/lib/session'
import { creerT } from '@/lib/i18n'
import { formatDate } from '@/lib/utils'
import { finAcces, joursRestants, abonnementActif, NIVEAUX, type Niveau } from '@/lib/abonnement'
import { moyensDisponibles } from '@/lib/payments/moyens'
import { Card, PageHeader, TableWrap, th, td } from '@/components/ui/card'
import { AbonnementForm } from '@/components/AbonnementForm'
import { FacturePaiementButton } from '@/components/FacturePaiementButton'
import { initierPaiement } from './actions'

const STATUTS: Record<string, string> = { pending: 'En attente', completed: 'Payé', failed: 'Échoué' }

export default async function AbonnementPage({ searchParams }: { searchParams: Promise<{ expire?: string; requis?: string; niveau?: string }> }) {
  const { expire, requis, niveau: niveauChoisi } = await searchParams
  const ctx = await getContexte()
  const t = creerT(ctx.lang)
  const e = ctx.abonnement
  const supabase = await createClient()
  const { data: paiements } = await supabase.from('abonnement_paiements').select('*').order('created_at', { ascending: false }).limit(20)

  const actif = abonnementActif(e)
  const paye = e.abonnementExpireLe !== null && e.abonnementExpireLe > new Date()
  const peutPayer = ['admin', 'direction'].includes(ctx.role)
  const moyens = await moyensDisponibles()
  const fcfa = (v: number) => `${v.toLocaleString('fr-FR').replace(/ | /g, ' ')} F CFA`

  return (
    <>
      <PageHeader
        titre={t('Abonnement')}
        description={t('Trois niveaux : Standard, Medium (avec l’usine) et Premium (avec l’usine et les ressources humaines). Payez plusieurs mois d’un coup et gagnez 1 % de remise par mois payé.')}
      />

      {(expire === '1' || !actif) && (
        <p role="alert" className="mb-4 rounded-lg border border-danger p-3 text-sm text-danger">
          {e.verrouille ? t('Ce compte est verrouillé. Contactez le support.') : t('Votre accès a expiré. Choisissez un abonnement pour continuer.')}
        </p>
      )}
      {requis === 'medium' && (
        <p role="alert" className="mb-4 rounded-lg border border-surface-border bg-sidebar p-3 text-sm">
          {t('L’usine de transformation est incluse à partir du niveau Medium.')}
        </p>
      )}
      {requis === 'premium' && (
        <p role="alert" className="mb-4 rounded-lg border border-surface-border bg-sidebar p-3 text-sm">
          {t('Les ressources humaines (personnel, pointage, congés, paie) sont incluses dans le niveau Premium.')}
        </p>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-foreground-muted">{t('Niveau actuel')}</p>
          <p className="mt-1 text-xl font-semibold">{t(NIVEAUX[e.niveau].nom)}</p>
        </Card>
        <Card>
          <p className="text-sm text-foreground-muted">{paye ? t('Abonnement payé jusqu’au') : t('Essai gratuit jusqu’au')}</p>
          <p className="mt-1 text-xl font-semibold">{formatDate(finAcces(e).toISOString(), ctx.lang)}</p>
        </Card>
        <Card>
          <p className="text-sm text-foreground-muted">{t('Jours restants')}</p>
          <p className={`mt-1 text-xl font-semibold tabular-nums ${joursRestants(e) <= 7 ? 'text-danger' : ''}`}>{joursRestants(e)}</p>
        </Card>
      </div>

      {peutPayer ? (
        <AbonnementForm
          niveauActuel={niveauChoisi && niveauChoisi in NIVEAUX ? (niveauChoisi as Niveau) : e.niveau}
          niveauBloque={paye ? e.niveau : null}
          moyens={[...moyens]}
          action={initierPaiement}
        />
      ) : (
        <p className="text-sm text-foreground-muted">{t('Seuls l’administrateur et la direction peuvent souscrire ou renouveler l’abonnement.')}</p>
      )}
      {paye && peutPayer && (
        <p className="mt-3 text-sm text-foreground-muted">{t('Un paiement prolonge l’abonnement à partir de son échéance. Le niveau ne peut changer qu’à l’échéance.')}</p>
      )}

      {paiements && paiements.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 font-heading text-lg font-semibold">{t('Historique des paiements')}</h2>
          <TableWrap>
            <thead>
              <tr>
                <th className={th}>{t('Date')}</th><th className={th}>{t('Niveau')}</th><th className={th}>{t('Durée')}</th>
                <th className={`${th} text-end`}>{t('Montant')}</th><th className={th}>{t('Statut')}</th><th className={th}>{t('Facture')}</th>
              </tr>
            </thead>
            <tbody>
              {paiements.map((p) => (
                <tr key={p.id}>
                  <td className={td}>{formatDate(p.created_at, ctx.lang)}</td>
                  <td className={td}>{t(NIVEAUX[p.niveau as Niveau]?.nom ?? '')}</td>
                  <td className={td}>{t('{n} mois', { n: p.mois })}</td>
                  <td className={`${td} text-end tabular-nums`}>{fcfa(Number(p.montant))}</td>
                  <td className={`${td} ${p.statut === 'completed' ? 'text-success' : p.statut === 'failed' ? 'text-danger' : ''}`}>{t(STATUTS[p.statut])}</td>
                  <td className={td}>
                    {p.statut !== 'failed' && (
                      <FacturePaiementButton
                        variant="compact"
                        label={p.statut === 'completed' ? 'Facture' : 'Proforma'}
                        data={{
                          reference: p.provider_reference || p.id,
                          dateEmission: p.created_at,
                          produit: 'D-AGROBUSINESS',
                          type: 'saas',
                          offre: `Abonnement SaaS ${NIVEAUX[p.niveau as Niveau]?.nom ?? p.niveau}`,
                          details: `Durée : ${p.mois} mois`,
                          montant: Number(p.montant || 0),
                          devise: p.devise || 'FCFA',
                          moyenPaiement: p.provider || 'maketou',
                          statut: p.statut === 'completed' ? 'paye' : 'en_attente',
                          clientNom: ctx.organisationNom || 'Client D-AGROBUSINESS',
                          clientEmail: ctx.email || null,
                        }}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </>
      )}

      {/* Version Installable : D-AGROBUSINESS Local */}
      <div className="mt-8 rounded-xl border border-surface-border bg-surface p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-primary">Option Local — Sans Internet requis · Essai 7 jours</p>
          <p className="font-heading text-base font-bold mt-1">D-AGROBUSINESS Local (Standard 250k / Medium 350k / Premium 400k F ou dès 65k F/an)</p>
          <p className="text-xs text-foreground-muted mt-0.5">Installateur automatique Windows (.exe) sans décompression — choisissez vos raccourcis Bureau, Menu Démarrer et Barre des tâches.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href="/downloads/D-AGROBUSINESS-Local-Setup.exe" download="D-AGROBUSINESS-Local-Setup.exe" className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary-hover">
            Windows (.exe)
          </a>
          <a href="/downloads/D-AGROBUSINESS-Local-Installer-Mac.command" download="D-AGROBUSINESS-Local-Installer-Mac.command" className="rounded-lg border border-primary/40 px-3.5 py-2 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground">
            macOS (1-clic)
          </a>
          <a href="/local-app/index.html" className="rounded-lg border border-surface-border px-3.5 py-2 text-xs font-semibold text-foreground hover:border-primary">
            Mobile Android / iOS
          </a>
          <a href="/checkout-local?plan=medium" className="rounded-lg border border-primary/40 px-4 py-2 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground">
            Commander une licence locale
          </a>
        </div>
      </div>
    </>
  )
}
