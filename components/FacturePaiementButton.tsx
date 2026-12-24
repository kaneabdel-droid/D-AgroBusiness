'use client'

import { FileText } from 'lucide-react'
import { ouvrirFacturePaiement, type FacturePaiementData } from '@/lib/facture-paiement'

export function FacturePaiementButton({
  data,
  label,
  variant = 'outline',
  className = '',
}: {
  data: FacturePaiementData
  label?: string
  variant?: 'primary' | 'outline' | 'compact'
  className?: string
}) {
  const defaultLabel = data.statut === 'paye' ? 'Télécharger la facture' : 'Facture proforma'
  const text = label || defaultLabel

  const base =
    variant === 'primary'
      ? 'inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-90 transition-opacity cursor-pointer'
      : variant === 'compact'
        ? 'inline-flex items-center gap-1.5 rounded-lg border border-current/25 px-2.5 py-1 text-xs font-semibold hover:bg-primary/10 transition-colors cursor-pointer'
        : 'inline-flex items-center justify-center gap-2 rounded-xl border border-primary/40 bg-primary/5 px-4 py-2.5 text-sm font-bold text-primary hover:bg-primary hover:text-white transition-colors cursor-pointer'

  return (
    <button
      type="button"
      onClick={() => ouvrirFacturePaiement(data)}
      className={`${base} ${className}`.trim()}
    >
      <FileText className={variant === 'compact' ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
      <span>{text}</span>
    </button>
  )
}
