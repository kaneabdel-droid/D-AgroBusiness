import { hasMaketouKeys } from '@/lib/payments/config'
import LocalCheckoutClient from './LocalCheckoutClient'

export const metadata = {
  title: 'Commander D-AGROBUSINESS Local',
}

export default async function CheckoutLocalPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>
}) {
  const { plan } = await searchParams
  return <LocalCheckoutClient initialPlan={plan || 'standard'} hasMaketou={hasMaketouKeys} />
}

