import { NEON_SESSION_COOKIE, isNeonMode, verifyNeonSession } from '@/lib/neon-engine/session'
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isAdminEmail } from '@/lib/admin/auth'
import { ADMIN_SESSION_COOKIE_NAME, verifyAdminSessionToken } from '@/lib/admin/session'
import { withRetry } from '@/utils/supabase/retry'
import { fetchAvecDelai } from '@/utils/supabase/fetch'
import { pageSuivante, suitePaiement } from '@/lib/suite'

// Pages publiques (vitrine, tarifs, démonstration, connexion) et routes serveur-à-serveur (webhooks, cron), authentifiées par leur secret.
const PUBLIC_PREFIXES = [
  '/login', '/signup', '/forgot-password', '/update-password', '/auth',
  '/bienvenue', '/tarifs', '/decouvrir-dagrobusiness', '/guide',
  '/checkout-local', '/downloads', '/local-app',
  '/api/webhooks', '/api/cron', '/api/admin', '/api/checkout/local',
  // Fichiers PWA (installabilité) : le matcher de proxy.ts n'exclut que les
  // extensions d'image, pas .json/.js/.html — sans ça, le navigateur reçoit
  // une redirection vers /login à la place du manifeste/service worker, ce
  // qui casse l'enregistrement (un service worker ne peut pas être servi par
  // une réponse redirigée) et la mise en cache de la page hors-ligne.
  '/manifest.json', '/sw.js', '/offline.html',
]


const ADMIN_COOKIE_OPTIONS = {
  name: 'sb-demba-admin',
  domain: '.dembasolution.com',
  sameSite: 'lax' as const,
  secure: true,
}

function createAdminIdentityMiddlewareClient(
  request: NextRequest,
  response: NextResponse
) {
  const signedToken = request.cookies.get(ADMIN_SESSION_COOKIE_NAME)?.value
  return {
    auth: {
      async getUser() {
        const verified = await verifyAdminSessionToken(signedToken)
        if (verified) {
          return { data: { user: { id: `superadmin:${verified.email}`, email: verified.email } }, error: null }
        }
        if (!process.env.ADMIN_IDENTITY_SUPABASE_URL || !process.env.ADMIN_IDENTITY_SUPABASE_ANON_KEY) {
          return { data: { user: null }, error: null }
        }
        return createServerClient(
          process.env.ADMIN_IDENTITY_SUPABASE_URL!,
          process.env.ADMIN_IDENTITY_SUPABASE_ANON_KEY!,
          {
            cookieOptions: ADMIN_COOKIE_OPTIONS,
            cookies: {
              getAll() {
                return request.cookies.getAll()
              },
              setAll(cookiesToSet) {
                cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
                cookiesToSet.forEach(({ name, value, options }) =>
                  response.cookies.set(name, value, options)
                )
              },
            },
          }
        ).auth.getUser()
      },
    },
  } as any
}

export async function updateSession(request: NextRequest) {
  if (isNeonMode()) {
    const { pathname } = request.nextUrl
    if (pathname.startsWith('/api/pg-db') || pathname.startsWith('/api/pg-files')) {
      return NextResponse.next({ request })
    }
    const neonToken = request.cookies.get(NEON_SESSION_COOKIE)?.value
    const neonSession = await verifyNeonSession(neonToken)
    const isPublic =
      typeof PUBLIC_PREFIXES !== 'undefined' &&
      Array.isArray(PUBLIC_PREFIXES) &&
      PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))
    if (!neonSession && !isPublic) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.search = ''
      return NextResponse.redirect(url)
    }
    if (neonSession && pathname === '/login') {
      const url = request.nextUrl.clone()
      url.pathname = '/'
      url.search = ''
      return NextResponse.redirect(url)
    }
    return NextResponse.next({ request })
  }
  if (process.env.DEMBA_LOCAL_MODE === '1') {
    if (request.nextUrl.pathname === '/login' || request.nextUrl.pathname === '/connexion') { const url = request.nextUrl.clone(); url.pathname = '/'; return NextResponse.redirect(url) }
    return NextResponse.next({ request })
  }
  // Chemin demandé, lu par le layout (contrôle d'expiration de l'abonnement) sans requête supplémentaire à la base
  request.headers.set('x-pathname', request.nextUrl.pathname)
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchAvecDelai },
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { pathname } = request.nextUrl

  // /admin/login est le point d'entrée dédié de l'espace admin : jamais soumis aux redirections ci-dessous.
  if (pathname === '/admin/login') return supabaseResponse

  // Aucune logique entre createServerClient et getClaims() (rafraîchissement de session). Le jeton est vérifié localement (signature),
  // sans aller-retour réseau : l'appartenance à l'entreprise et son activité sont contrôlées en base par current_org_id().
  const { data: jeton } = await supabase.auth.getClaims()
  const user = jeton?.claims?.sub ? { id: jeton.claims.sub, email: jeton.claims.email as string | undefined } : null

  // Espace super-admin : réservé aux emails de ADMIN_EMAILS. Identité admin partagée entre les produits DembaSolution
  // (cookie à domaine .dembasolution.com) d'abord, session locale en secours, sinon connexion centralisée.
  // (« /admin » exactement ou « /admin/… » : /administration/… est l'équipe de l'entreprise, pas la super-administration)
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const sharedAdminUser: any = await withRetry(() =>
      createAdminIdentityMiddlewareClient(request, supabaseResponse).auth.getUser().then(({ data }: any) => data.user)
    ).catch(() => null)

    if (isAdminEmail(sharedAdminUser?.email) || isAdminEmail(user?.email)) return supabaseResponse

    // Pas de détour par l'accueil quand une session client existe : le même email peut
    // avoir un compte client (éventuellement verrouillé) et doit pouvoir atteindre la
    // connexion admin.
    const url = request.nextUrl.clone()
    url.pathname = '/admin/login'
    url.search = ''
    return NextResponse.redirect(url)
  }

  const isPublic = PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))

  // Visiteur non connecté sur la racine : page de présentation ; ailleurs : connexion.
  if (!user && pathname === '/') {
    const url = request.nextUrl.clone()
    url.pathname = '/bienvenue'
    return NextResponse.redirect(url)
  }
  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  // Déjà connecté : on va directement à la suite prévue (paiement du niveau choisi sur les tarifs), sinon à l'accueil.
  if (user && (pathname === '/login' || pathname === '/signup')) {
    const suite =
      pageSuivante(request.nextUrl.searchParams.get('suite')) ?? suitePaiement(request.nextUrl.searchParams.get('niveau') ?? undefined) ?? '/'
    return NextResponse.redirect(new URL(suite, request.url))
  }

  return supabaseResponse
}
