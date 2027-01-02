import { createNeonClient } from '@/lib/neon-engine/pg-client'
import { isNeonMode } from '@/lib/neon-engine/session'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createLocalSupabaseServerClient } from '@/lib/local-engine/query-engine'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { fetchAvecDelai } from '@/utils/supabase/fetch'

export async function createClient(): Promise<SupabaseClient<any, 'public', any>> {
  if (process.env.DEMBA_LOCAL_MODE !== '1' && isNeonMode()) {
    return createNeonClient() as any
  }
  if (process.env.DEMBA_LOCAL_MODE === '1') {
    return createLocalSupabaseServerClient() as unknown as SupabaseClient<any, 'public', any>
  }
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchAvecDelai },
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Appelé depuis un Server Component : ignoré, le middleware rafraîchit la session.
          }
        },
      },
    }
  )
}
