import LicencesClient from './LicencesClient'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Licences Locales — D-AGROBUSINESS Admin',
}

export default function AdminLicencesPage() {
  const hasSigningKey = Boolean(process.env.DAGRO_LICENSE_PRIVATE_KEY_JWK?.trim())
  return <LicencesClient hasSigningKey={hasSigningKey} />
}

