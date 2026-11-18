import Link from 'next/link'
import { AuthForm } from '@/components/AuthForm'
import { Card } from '@/components/ui/card'
import { creerT, estRtl } from '@/lib/i18n'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { langueNavigateur } from '@/lib/i18n-server'
import { pageSuivante } from '@/lib/suite'
import { Sparkles, ArrowRight } from 'lucide-react'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; suite?: string }>
}) {
  const { erreur, suite: suiteBrute } = await searchParams
  const suite = pageSuivante(suiteBrute)
  const lang = await langueNavigateur()
  const t = creerT(lang)
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10" dir={estRtl(lang) ? 'rtl' : 'ltr'}>
      <Card className="w-full max-w-md">
        <LanguageSwitcher lang={lang} className="mb-4 flex-wrap" />
        <h1 className="font-heading text-2xl font-semibold">D-AGROBUSINESS</h1>
        <p className="mb-6 mt-1 text-sm text-foreground-muted">{t('Connexion à votre espace')}</p>
        {erreur === 'lien' && (
          <p className="mb-4 rounded-lg bg-warning/10 p-3 text-sm">
            {t('Adresse email confirmée. Connectez-vous pour continuer.')}
          </p>
        )}
        {erreur === 'organisation' && (
          <p className="mb-4 rounded-lg bg-warning/10 p-3 text-sm">
            {t('Ce compte n’est rattaché à aucune organisation active. Contactez votre administrateur.')}
          </p>
        )}
        <AuthForm mode="login" lang={lang} suite={suite} />

        <div className="mt-8 rounded-2xl border-2 border-dashed border-primary/30 bg-primary/5 p-5 text-center transition-all hover:border-primary/50 hover:bg-primary/[0.08]">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold uppercase tracking-wider mb-2">
            <Sparkles className="w-3.5 h-3.5" /> {t('Nouvelle structure agro ?')}
          </div>
          <h3 className="font-heading font-bold text-foreground text-base">
            {t('Créez votre organisation en 2 minutes')}
          </h3>
          <p className="text-xs text-foreground-muted mt-1">
            {t('Production, transformation & SYSCOHADA • Essai 7 jours gratuit')}
          </p>
          <Link
            href="/signup"
            className="mt-3.5 inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-primary text-white text-sm font-bold shadow-sm hover:bg-primary-hover hover:shadow transition-all group"
          >
            <span>{t('Créer une organisation')}</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </Card>
    </main>
  )
}
