import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { langDe, type Lang } from '@/lib/i18n'
import { langueChoisie } from '@/lib/i18n-server'
import { accesRh, accesUsine, estNiveau, type EtatAbonnement } from '@/lib/abonnement'
import type { Matrice } from '@/lib/permissions'

export type Contexte = {
  userId: string
  email: string | undefined
  nomComplet: string | null
  role: string
  organisationId: string
  organisationNom: string
  devise: string
  referentiel: string
  pays: string
  lang: Lang
  abonnement: EtatAbonnement
  accesRh: boolean
  accesUsine: boolean
  permissions: Matrice
}

/** Contexte de l'utilisateur connecté (une requête par rendu grâce à cache). */
export const getContexte = cache(async (): Promise<Contexte> => {
  const supabase = await createClient()
  const isLocal = process.env.DEMBA_LOCAL_MODE === '1'

  // En mode local standalone, ne jamais rediriger vers /login (ce qui bouclerait avec proxy.ts)
  if (isLocal) {
    const [{ data: users }, { data: orgs }, { data: permData }] = await Promise.all([
      supabase.from('utilisateurs').select('id, nom_complet, role, actif, organisation_id, email').limit(5),
      supabase.from('organisations').select('id, nom, devise, referentiel, pays, niveau').limit(5),
      supabase.from('parametres_permissions').select('matrice').maybeSingle(),
    ])
    const u = (users ?? []).find((x: any) => x.actif !== false) ?? (users ?? [])[0]
    const org = (orgs ?? []).find((o: any) => o.id === u?.organisation_id) ?? (orgs ?? [])[0]
    const abonnement: EtatAbonnement = {
      niveau: 'premium',
      essaiExpireLe: new Date('2099-12-31T23:59:59.000Z'),
      abonnementExpireLe: new Date('2099-12-31T23:59:59.000Z'),
      verrouille: false,
    }
    return {
      userId: u?.id ?? '00000000-0000-0000-0000-000000000001',
      email: u?.email ?? 'local@d-agrobusiness.app',
      nomComplet: u?.nom_complet ?? 'Administrateur Local',
      role: u?.role ?? 'admin',
      organisationId: u?.organisation_id ?? org?.id ?? '00000000-0000-0000-0000-000000000001',
      organisationNom: org?.nom ?? 'D-AGROBUSINESS (Mode Local)',
      devise: org?.devise ?? 'XOF',
      referentiel: org?.referentiel ?? 'SYSCOHADA',
      pays: org?.pays ?? 'SN',
      lang: (await langueChoisie()) ?? langDe(org?.pays),
      abonnement,
      accesRh: true,
      accesUsine: true,
      permissions: (permData?.matrice as Matrice | undefined) ?? {},
    }
  }

  // getClaims vérifie la signature du jeton localement (le proxy a déjà validé la session auprès du serveur d'authentification
  // à cette requête) : pas d'aller-retour réseau supplémentaire par page.
  const { data: jeton } = await supabase.auth.getClaims()
  const user = jeton?.claims?.sub ? { id: jeton.claims.sub, email: jeton.claims.email as string | undefined } : null
  if (!user) redirect('/login')

  const [{ data }, { data: permData }] = await Promise.all([
    supabase
      .from('utilisateurs')
      .select('nom_complet, role, actif, organisation_id, organisations(nom, devise, referentiel, pays, niveau, essai_expire_le, abonnement_expire_le, compte_verrouille)')
      .eq('id', user.id)
      .maybeSingle(),
    // current_org_id() résout l'organisation côté serveur depuis auth.uid() : peut être lancée en parallèle.
    supabase.from('parametres_permissions').select('matrice').maybeSingle(),
  ])

  if (!data || !data.actif) redirect('/login?erreur=organisation')

  const org = Array.isArray(data.organisations) ? data.organisations[0] : data.organisations
  const abonnement: EtatAbonnement = {
    niveau: estNiveau(org?.niveau) ? org.niveau : 'standard',
    essaiExpireLe: new Date(org?.essai_expire_le ?? 0),
    abonnementExpireLe: org?.abonnement_expire_le ? new Date(org.abonnement_expire_le) : null,
    verrouille: Boolean(org?.compte_verrouille),
  }
  return {
    userId: user.id,
    email: user.email,
    nomComplet: data.nom_complet,
    role: data.role,
    organisationId: data.organisation_id,
    organisationNom: org?.nom ?? '',
    devise: org?.devise ?? 'XOF',
    referentiel: org?.referentiel ?? 'SYSCOHADA',
    pays: org?.pays ?? 'SN',
    lang: (await langueChoisie()) ?? langDe(org?.pays),
    abonnement,
    accesRh: accesRh(abonnement),
    accesUsine: accesUsine(abonnement),
    permissions: (permData?.matrice as Matrice | undefined) ?? {},
  }
})

export const ROLES_ECRITURE_COMPTA = ['admin', 'comptable']
