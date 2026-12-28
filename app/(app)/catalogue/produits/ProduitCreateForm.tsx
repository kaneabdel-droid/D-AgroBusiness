'use client'

import { useRef, useState, useTransition } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card } from '@/components/ui/card'
import { useT } from '@/components/I18nProvider'
import { CATEGORIES } from '@/lib/catalogue'

type MagasinOpt = { id: string; code: string; nom: string }
type Resultat = { success?: boolean; error?: string } | void

export function ProduitCreateForm({
  action,
  magasins,
  disabled,
}: {
  action: (formData: FormData) => Promise<Resultat>
  magasins: MagasinOpt[]
  disabled?: boolean
}) {
  const { t } = useT()
  const [ouvert, setOuvert] = useState(false)
  const [stockInitial, setStockInitial] = useState('0')
  const [erreur, setErreur] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)

  if (disabled) return null

  const aStockInitial = Number(stockInitial) > 0

  function onSubmit(formData: FormData) {
    setErreur(null)
    startTransition(async () => {
      const res = await action(formData)
      if (res && res.error) {
        setErreur(res.error)
        return
      }
      formRef.current?.reset()
      setStockInitial('0')
      setOuvert(false)
    })
  }

  if (!ouvert) {
    return (
      <Button onClick={() => setOuvert(true)}>
        <Plus className="h-4 w-4" aria-hidden /> {t('Nouveau produit')}
      </Button>
    )
  }

  return (
    <Card className="w-full basis-full">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-heading text-lg font-semibold">{t('Nouveau produit')}</h2>
        <button type="button" onClick={() => setOuvert(false)} aria-label={t('Fermer')} className="rounded-lg p-2 hover:bg-sidebar">
          <X className="h-4 w-4" />
        </button>
      </div>
      <form ref={formRef} action={onSubmit} className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="code">{t('Code')}</Label>
          <Input id="code" name="code" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="nom">{t('Désignation')}</Label>
          <Input id="nom" name="nom" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="categorie">{t('Catégorie')}</Label>
          <Select id="categorie" name="categorie" required defaultValue="">
            <option value="" disabled>{t('Choisir…')}</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{t(c.label)}</option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="unite">{t('Unité')}</Label>
          <Input id="unite" name="unite" defaultValue="kg" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="taux_tva">{t('TVA %')}</Label>
          <Input id="taux_tva" name="taux_tva" type="number" step="0.01" defaultValue="0" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prix_reference">{t('Prix de référence')}</Label>
          <Input id="prix_reference" name="prix_reference" type="number" step="0.01" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="variete_obligatoire">{t('Variété obligatoire au pointage')}</Label>
          <Select id="variete_obligatoire" name="variete_obligatoire" required defaultValue="non">
            <option value="non">{t('Non')}</option>
            <option value="oui">{t('Oui')}</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="stock_initial">{t('Stock initial')}</Label>
          <Input
            id="stock_initial"
            name="stock_initial"
            type="number"
            min="0"
            step="0.001"
            value={stockInitial}
            onChange={(e) => setStockInitial(e.target.value)}
          />
        </div>
        {aStockInitial && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="magasin_id">{t('Magasin qui abrite ce stock initial')} *</Label>
            <Select id="magasin_id" name="magasin_id" required defaultValue="">
              <option value="" disabled>{t('Choisir le magasin…')}</option>
              {magasins.map((m) => (
                <option key={m.id} value={m.id}>{m.code} — {m.nom}</option>
              ))}
            </Select>
          </div>
        )}
        {erreur && (
          <p role="alert" className="text-sm text-danger sm:col-span-2">
            {t(erreur)}
          </p>
        )}
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" disabled={pending}>
            {pending ? t('Enregistrement…') : t('Enregistrer')}
          </Button>
          <Button type="button" variant="outline" onClick={() => setOuvert(false)}>
            {t('Annuler')}
          </Button>
        </div>
      </form>
    </Card>
  )
}

