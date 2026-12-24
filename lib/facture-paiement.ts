export interface FacturePaiementData {
  numeroFacture?: string
  reference: string
  dateEmission?: string
  produit: string
  type: 'saas' | 'licence'
  offre: string
  details?: string
  montant: number
  devise?: string
  moyenPaiement?: string
  statut: 'paye' | 'en_attente'
  clientNom: string
  clientEmail?: string | null
  clientTelephone?: string | null
}

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatMontant(montant: number, devise?: string): string {
  const n = Number.isFinite(montant) ? montant : 0
  const dev = (devise || 'FCFA').toUpperCase()
  if (dev === 'USD' || dev === '$') {
    return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' USD'
  }
  const label = dev === 'XOF' ? 'FCFA' : dev
  return Math.round(n).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ') + ' ' + label
}

function formatDateFr(iso?: string): string {
  const d = iso ? new Date(iso) : new Date()
  if (Number.isNaN(d.getTime())) return new Date().toLocaleDateString('fr-FR')
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

function formatMoyen(moyen?: string): string {
  if (!moyen) return 'Paiement en ligne'
  const m = moyen.toLowerCase()
  if (m.includes('maketou')) return 'Maketou (Mobile Money / Carte)'
  if (m.includes('chariow')) return 'Chariow (Mobile Money / Carte)'
  if (m.includes('moneroo')) return 'Moneroo (Carte / Paiement international)'
  if (m.includes('bictorys')) return 'Bictorys (Mobile Money / Carte)'
  if (m.includes('caisse') || m.includes('cash')) return 'Paiement direct Caisse'
  if (m.includes('virement') || m.includes('transfer')) return 'Virement bancaire'
  return moyen
}

export function genererNumeroFacture(produit: string, reference: string, dateEmission?: string): string {
  const prod = produit.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'DEMBA'
  const d = dateEmission ? new Date(dateEmission) : new Date()
  const ymd = Number.isNaN(d.getTime())
    ? new Date().toISOString().slice(0, 10).replace(/-/g, '')
    : d.toISOString().slice(0, 10).replace(/-/g, '')
  const refClean = (reference || '000000').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-6) || '000000'
  return 'FAC-' + prod + '-' + ymd + '-' + refClean
}

export function construireHtmlFacture(data: FacturePaiementData): { html: string; numero: string; filename: string } {
  const numero = data.numeroFacture || genererNumeroFacture(data.produit, data.reference, data.dateEmission)
  const dateStr = formatDateFr(data.dateEmission)
  const estPayee = data.statut === 'paye'
  const titreDoc = estPayee ? 'FACTURE ACQUITTÉE' : 'FACTURE PROFORMA'
  const badgeTexte = estPayee ? 'PAYÉE' : 'EN ATTENTE DE RÈGLEMENT'
  const badgeBg = estPayee ? '#dcfce7' : '#fef3c7'
  const badgeColor = estPayee ? '#166534' : '#92400e'
  const badgeBorder = estPayee ? '#86efac' : '#fcd34d'
  const typeLabel = data.type === 'licence' ? 'Licence Locale Installable' : 'Abonnement SaaS (Cloud)'
  const montantFormate = formatMontant(data.montant, data.devise)
  const filename = numero + '.html'

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(numero)} — DembaSolution</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #f1f5f9;
      line-height: 1.5;
    }
    .toolbar {
      max-width: 820px;
      margin: 0 auto 16px auto;
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      flex-wrap: wrap;
    }
    .btn {
      appearance: none;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
      padding: 10px 16px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .btn-primary {
      background: #0f766e;
      border-color: #0f766e;
      color: #ffffff;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 36px;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      border-bottom: 2px solid #0f766e;
      padding-bottom: 20px;
      margin-bottom: 24px;
    }
    .brand { font-size: 24px; font-weight: 900; color: #0f766e; letter-spacing: -0.02em; margin: 0; }
    .brand-sub { font-size: 12px; color: #475569; margin: 4px 0 0 0; }
    .doc-meta { text-align: right; }
    .doc-title { font-size: 20px; font-weight: 800; color: #0f172a; margin: 0; }
    .doc-num { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; color: #334155; margin: 4px 0; }
    .badge {
      display: inline-block;
      margin-top: 6px;
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.06em;
      background: ${badgeBg};
      color: ${badgeColor};
      border: 1px solid ${badgeBorder};
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
      margin-bottom: 28px;
    }
    .box {
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 14px 16px;
      background: #f8fafc;
    }
    .box-title {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #64748b;
      margin: 0 0 6px 0;
    }
    .box p { margin: 2px 0; font-size: 13px; color: #1e293b; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 24px;
    }
    th {
      background: #0f172a;
      color: #ffffff;
      text-align: left;
      padding: 11px 14px;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    th.right, td.right { text-align: right; }
    td {
      padding: 14px;
      border-bottom: 1px solid #e2e8f0;
      font-size: 13px;
      vertical-align: top;
    }
    .item-title { font-weight: 700; color: #0f172a; font-size: 14px; }
    .item-sub { color: #475569; font-size: 12px; margin-top: 3px; }
    .totals {
      margin-left: auto;
      width: 320px;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      overflow: hidden;
      margin-bottom: 24px;
    }
    .totals-row {
      display: flex;
      justify-content: space-between;
      padding: 10px 14px;
      font-size: 13px;
      border-bottom: 1px solid #e2e8f0;
    }
    .totals-row.grand {
      background: #0f766e;
      color: #ffffff;
      font-weight: 800;
      font-size: 15px;
      border-bottom: none;
    }
    .payment-note {
      border: 1px solid #cbd5e1;
      border-left: 4px solid #0f766e;
      border-radius: 10px;
      padding: 14px 16px;
      background: #f8fafc;
      font-size: 12px;
      color: #334155;
      margin-bottom: 24px;
    }
    .footer {
      border-top: 1px solid #e2e8f0;
      padding-top: 14px;
      font-size: 11px;
      color: #64748b;
      text-align: center;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet { box-shadow: none; border: none; padding: 0; max-width: 100%; }
    }
    @media (max-width: 640px) {
      .header, .grid { display: block; }
      .doc-meta { text-align: left; margin-top: 14px; }
      .box { margin-bottom: 12px; }
      .totals { width: 100%; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn btn-primary" onclick="window.print()">Imprimer / Enregistrer en PDF</button>
    <button class="btn" onclick="window.close()">Fermer</button>
  </div>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="brand">DembaSolution</h1>
        <p class="brand-sub">Éditeur de logiciels professionnels · dembasolution.com</p>
        <p class="brand-sub">Tél / WhatsApp : +221 70 848 42 98 · support@dembasolution.com</p>
        <p class="brand-sub">Dakar, Sénégal</p>
      </div>
      <div class="doc-meta">
        <h2 class="doc-title">${escapeHtml(titreDoc)}</h2>
        <div class="doc-num">N° ${escapeHtml(numero)}</div>
        <div class="doc-num">Date : ${escapeHtml(dateStr)}</div>
        <span class="badge">${escapeHtml(badgeTexte)}</span>
      </div>
    </div>

    <div class="grid">
      <div class="box">
        <div class="box-title">Facturé à</div>
        <p><strong>${escapeHtml(data.clientNom || 'Client DembaSolution')}</strong></p>
        ${data.clientEmail ? '<p>Email : ' + escapeHtml(data.clientEmail) + '</p>' : ''}
        ${data.clientTelephone ? '<p>Tél : ' + escapeHtml(data.clientTelephone) + '</p>' : ''}
      </div>
      <div class="box">
        <div class="box-title">Détails du règlement</div>
        <p><strong>Mode :</strong> ${escapeHtml(formatMoyen(data.moyenPaiement))}</p>
        <p><strong>Référence :</strong> <span style="font-family:monospace">${escapeHtml(data.reference)}</span></p>
        <p><strong>Catégorie :</strong> ${escapeHtml(typeLabel)}</p>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Désignation</th>
          <th>Type</th>
          <th class="right">Qté</th>
          <th class="right">Montant</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <div class="item-title">${escapeHtml(data.produit)} — ${escapeHtml(data.offre)}</div>
            ${data.details ? '<div class="item-sub">' + escapeHtml(data.details) + '</div>' : ''}
          </td>
          <td>${escapeHtml(typeLabel)}</td>
          <td class="right">1</td>
          <td class="right"><strong>${escapeHtml(montantFormate)}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row">
        <span>Sous-total</span>
        <span>${escapeHtml(montantFormate)}</span>
      </div>
      <div class="totals-row grand">
        <span>${estPayee ? 'Total payé' : 'Net à payer'}</span>
        <span>${escapeHtml(montantFormate)}</span>
      </div>
    </div>

    <div class="payment-note">
      ${
        estPayee
          ? '<strong>Paiement confirmé.</strong> Merci pour votre confiance envers DembaSolution. Conservez cette facture comme justificatif comptable officiel.'
          : '<strong>Instructions de règlement :</strong> Virement bancaire RIB / IBAN <strong>SN048 08002 01057183001 43</strong> (DembaSolution) ou règlement direct caisse / WhatsApp au <strong>+221 70 848 42 98</strong> en indiquant la référence <strong>' + escapeHtml(data.reference) + '</strong>.'
      }
    </div>

    <div class="footer">
      DembaSolution · dembasolution.com · +221 70 848 42 98 · support@dembasolution.com<br/>
      Facture générée électroniquement — valable sans signature manuscrite.
    </div>
  </div>
</body>
</html>`

  return { html, numero, filename }
}

export function ouvrirFacturePaiement(data: FacturePaiementData): void {
  if (typeof window === 'undefined') return
  const { html, filename } = construireHtmlFacture(data)
  const popup = window.open('', '_blank', 'width=920,height=960')
  if (popup) {
    popup.document.open()
    popup.document.write(html)
    popup.document.close()
    popup.focus()
    return
  }
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
