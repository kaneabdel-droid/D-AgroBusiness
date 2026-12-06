import Link from 'next/link'
import { ArrowLeft, ArrowRight, Check, X, Cloud, HardDrive, Download, WifiOff, ShieldCheck } from 'lucide-react'
import { creerT, estRtl, type Lang } from '@/lib/i18n'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import OfflineLandingBanner from '@/components/offline/OfflineLandingBanner'
import { DUREES, NIVEAUX, montantAbonnement, remisePourcent, type Niveau } from '@/lib/abonnement'

export const carteSurvol = 'transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md'

export const fcfa = (v: number) => `${v.toLocaleString('fr-FR').replace(/[  ]/g, ' ')} F CFA`

/** Contenu des offres, partagé par la page d'accueil et la page des tarifs (les textes passent par t()). */
export const OFFRES: Record<Niveau, { inclus: string[]; exclus: string[] }> = {
  standard: {
    inclus: ['Comptabilité analytique, achats, ventes et stocks', 'Trésorerie, rapprochement bancaire et prévisions', 'Production agricole, traçabilité et qualité', 'Financements, subventions et parc matériel', 'Budgets, états financiers et TVA'],
    exclus: ['Usine de transformation', 'Ressources humaines et paie'],
  },
  medium: {
    inclus: ['Tout le niveau Standard', 'Usine de transformation (nomenclatures, ordres de fabrication)'],
    exclus: ['Ressources humaines et paie'],
  },
  premium: {
    inclus: ['Tout le niveau Medium', 'Personnel, contrats, pointage et congés', 'Paie et bulletins de salaire (13 pays)'],
    exclus: [],
  },
}

export function EnTete({ lang, actif }: { lang: Lang; actif?: 'tarifs' | 'decouvrir' | 'guide' }) {
  const t = creerT(lang)
  return (
    <header className="sticky top-0 z-20 border-b border-surface-border bg-surface/95 backdrop-blur">
      <OfflineLandingBanner appName="D-AGROBUSINESS" dashboardUrl="/" loginUrl="/login" />
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-4 sm:gap-6">
          <Link href="/bienvenue" className="font-heading text-xl font-bold text-primary">D-AGRO<span className="text-vert">BUSINESS</span></Link>
          <a href="https://www.dembasolution.com" className="hidden items-center gap-1.5 text-sm text-foreground-muted hover:text-primary md:flex">
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden /> {t('Retour à DembaSolution')}
          </a>
        </div>
        <nav className="flex flex-wrap items-center gap-2 sm:gap-4" aria-label={t('Navigation principale')}>
          <Link href="/decouvrir-dagrobusiness" aria-current={actif === 'decouvrir' ? 'page' : undefined} className="hidden text-sm font-medium text-foreground-muted hover:text-primary sm:inline">{t('Découvrir')}</Link>
          <Link href="/tarifs" aria-current={actif === 'tarifs' ? 'page' : undefined} className="hidden text-sm font-medium text-foreground-muted hover:text-primary sm:inline">{t('Tarifs')}</Link>
          <Link href="/guide" aria-current={actif === 'guide' ? 'page' : undefined} className="hidden text-sm font-medium text-foreground-muted hover:text-primary sm:inline">{t('Guide')}</Link>
          <Link href="/login" className="rounded-md border border-primary/40 px-4 py-2 text-sm font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground">{t('Se connecter')}</Link>
          <LanguageSwitcher lang={lang} />
          <Link href="/signup" className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:bg-primary-hover">{t('Créer une organisation')}</Link>
        </nav>
      </div>
    </header>
  )
}

export function Pied({ lang }: { lang: Lang }) {
  const t = creerT(lang)
  return (
    <footer className="border-t border-surface-border bg-sidebar py-8 text-sm text-foreground-muted">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6">
        <p>© {new Date().getFullYear()} D-AGROBUSINESS · DembaSolution</p>
        <p className="flex gap-4">
          <Link href="/decouvrir-dagrobusiness" className="hover:text-primary">{t('Découvrir')}</Link>
          <Link href="/tarifs" className="hover:text-primary">{t('Tarifs')}</Link>
          <Link href="/guide" className="hover:text-primary">{t('Guide')}</Link>
          <Link href="/login" className="hover:text-primary">{t('Se connecter')}</Link>
        </p>
      </div>
    </footer>
  )
}

const TARIFS_LOCAUX: Record<Niveau, { illimite: number; tranche: number; annuel: number }> = {
  standard: { illimite: 250000, tranche: 125000, annuel: 65000 },
  medium: { illimite: 350000, tranche: 175000, annuel: 100000 },
  premium: { illimite: 400000, tranche: 200000, annuel: 120000 },
}

/** Trois cartes de tarifs divisées en Option SaaS + Option Local (licence illimitée + abonnement annuel). */
export function CartesTarifs({ lang }: { lang: Lang }) {
  const t = creerT(lang)
  return (
    <div className="space-y-8">
      <div className="grid gap-5 md:grid-cols-3">
        {(Object.keys(NIVEAUX) as Niveau[]).map((n) => {
          const vedette = n === 'medium'
          const loc = TARIFS_LOCAUX[n]
          return (
            <div key={n} className={`flex flex-col rounded-xl border bg-surface p-6 ${vedette ? 'border-primary ring-2 ring-primary' : 'border-surface-border'} ${carteSurvol}`}>
              {vedette && <p className="mb-2 inline-block self-start rounded-full bg-vert px-3 py-0.5 text-xs font-semibold text-white">{t('Le plus choisi')}</p>}
              <h3 className="font-heading text-xl font-semibold">{t(NIVEAUX[n].nom)}</h3>

              <ul className="mt-4 mb-5 flex-1 space-y-2 text-sm">
                {OFFRES[n].inclus.map((x) => (
                  <li key={x} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-vert" aria-hidden />{t(x)}</li>
                ))}
                {OFFRES[n].exclus.map((x) => (
                  <li key={x} className="flex gap-2 text-foreground-muted"><X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span>{t('Sans')} : {t(x)}</span></li>
                ))}
              </ul>

              {/* Partie 1 : Option SaaS */}
              <div className="rounded-xl border border-surface-border bg-background p-4 mb-3">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary mb-1">
                  <Cloud className="h-3.5 w-3.5" aria-hidden /> Option SaaS (Cloud)
                </p>
                <p className="text-2xl font-bold tabular-nums">{fcfa(NIVEAUX[n].prixMensuel)} <span className="text-xs font-normal text-foreground-muted">/ {t('mois')}</span></p>
                <Link href={`/signup?niveau=${n}`} className={`mt-3 w-full inline-flex items-center justify-center gap-1 rounded-md px-4 py-2 text-xs font-semibold transition ${vedette ? 'bg-primary text-primary-foreground hover:bg-primary-hover' : 'border border-primary/40 text-primary hover:bg-primary hover:text-primary-foreground'}`}>
                  {t('S’abonner')} (SaaS) <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
                </Link>
              </div>

              {/* Partie 2 : Option Local */}
              <div className="rounded-xl border border-primary/25 bg-background/80 p-4">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-foreground mb-2">
                  <HardDrive className="h-3.5 w-3.5 text-primary" aria-hidden /> Option Local (Installable)
                </p>
                <div className="space-y-1.5 text-xs mb-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-foreground-muted font-medium">Licence illimitée</span>
                    <span className="text-sm font-extrabold tabular-nums">{fcfa(loc.illimite)}</span>
                  </div>
                  <p className="text-[11px] text-foreground-muted">
                    ou 2 tranches de <strong>{fcfa(loc.tranche)}</strong> (suspension si impayé)
                  </p>
                  <div className="flex items-baseline justify-between gap-2 pt-1.5 border-t border-surface-border">
                    <span className="text-foreground-muted font-medium">Abonnement annuel</span>
                    <span className="text-sm font-extrabold text-primary tabular-nums">{fcfa(loc.annuel)} / an</span>
                  </div>
                </div>
                <Link href={`/checkout-local?plan=${n}`} className="w-full inline-flex items-center justify-center gap-1 rounded-md border border-primary text-primary bg-surface px-4 py-2 text-xs font-semibold transition hover:bg-primary hover:text-primary-foreground">
                  Commander {t(NIVEAUX[n].nom)} Local <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
                </Link>
              </div>
            </div>
          )
        })}
      </div>

      {/* Bandeau téléchargement 1-clic D-AGROBUSINESS Local */}
      <div className="rounded-2xl border border-surface-border bg-surface p-6 flex flex-col md:flex-row items-center justify-between gap-5">
        <div className="space-y-1.5 text-center md:text-start">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-primary">
            <WifiOff className="h-3.5 w-3.5" aria-hidden /> D-AGROBUSINESS Local — Essai gratuit 7 jours inclus
          </span>
          <h3 className="font-heading text-lg font-bold">Installation automatique en 1 clic (sans décompression)</h3>
          <p className="text-xs text-foreground-muted flex flex-wrap items-center justify-center md:justify-start gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-vert" aria-hidden /> Hors-ligne, LAN, Bluetooth &amp; Cloud chiffré</span>
            <span>• Double-cliquez sur le Setup, choisissez vos raccourcis (Bureau, Menu Démarrer, Barre des tâches) et démarrez.</span>
          </p>
        </div>
        <div className="flex flex-col items-center gap-2 shrink-0">
          <a
            href="/downloads/D-AGROBUSINESS-Local-Setup.exe"
            download="D-AGROBUSINESS-Local-Setup.exe"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground shadow-sm hover:bg-primary-hover transition"
          >
            <Download className="h-4 w-4" aria-hidden />
            Installer sur Windows (.exe)
          </a>
          <div className="flex flex-wrap items-center justify-center gap-2.5 text-xs font-semibold">
            <a
              href="/downloads/D-AGROBUSINESS-Local-Installer-Mac.command"
              download="D-AGROBUSINESS-Local-Installer-Mac.command"
              className="text-primary hover:underline"
            >
              macOS (1-clic)
            </a>
            <span className="text-foreground-muted">·</span>
            <a
              href="/local-app/index.html"
              className="text-primary hover:underline"
            >
              Mobile Android / iOS (Installer)
            </a>
            <span className="text-foreground-muted">·</span>
            <a
              href="/downloads/d-agrobusiness-local-v1.0.0.zip"
              download="d-agrobusiness-local-v1.0.0.zip"
              className="text-foreground-muted hover:text-primary"
            >
              Linux (.zip)
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Prix selon la durée : 1 mois au prix plein, puis 1 % de remise par mois payé d'un coup. */
export function TableauDurees({ lang }: { lang: Lang }) {
  const t = creerT(lang)
  return (
    <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="bg-sidebar text-foreground-muted">
            <th className="px-4 py-3 text-start font-medium">{t('Durée')}</th>
            {(Object.keys(NIVEAUX) as Niveau[]).map((n) => <th key={n} className="px-4 py-3 text-end font-medium">{t(NIVEAUX[n].nom)}</th>)}
          </tr>
        </thead>
        <tbody>
          {DUREES.map((d) => (
            <tr key={d} className="border-t border-surface-border">
              <td className="px-4 py-3">{t('{n} mois', { n: d })}{remisePourcent(d) > 0 && <span className="ms-2 rounded bg-vert/15 px-1.5 py-0.5 text-xs font-semibold text-vert-fonce">−{remisePourcent(d)} %</span>}</td>
              {(Object.keys(NIVEAUX) as Niveau[]).map((n) => <td key={n} className="px-4 py-3 text-end tabular-nums">{fcfa(montantAbonnement(n, d))}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Conteneur de page publique : direction d'écriture selon la langue. */
export function PagePublique({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <div dir={estRtl(lang) ? 'rtl' : 'ltr'} className="min-h-screen bg-background text-foreground">{children}</div>
}
