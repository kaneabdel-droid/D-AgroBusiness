import { NextResponse } from 'next/server'
import { type NextRequest } from 'next/server'
import { updateSession } from '@/utils/supabase/middleware'

export async function proxy(request: NextRequest) {
  if (process.env.DEMBA_LOCAL_MODE === '1') {
    if (
      (request.nextUrl.pathname === '/login' || request.nextUrl.pathname === '/connexion') &&
      !request.nextUrl.searchParams.has('erreur')
    ) {
      const url = request.nextUrl.clone()
      url.pathname = '/'
      url.search = ''
      return NextResponse.redirect(url)
    }
    const reqHeaders = new Headers(request.headers)
    reqHeaders.set('x-pathname', request.nextUrl.pathname)
    return NextResponse.next({ request: { headers: reqHeaders } })
  }
  return await updateSession(request)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|downloads/|local-app/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|exe|zip|command|sh)$).*)',
  ],
}

