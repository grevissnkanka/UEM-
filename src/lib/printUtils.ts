import { OFFICIAL_LOGO_PATH, UEM_IDENTITY } from '../types/uem';

/**
 * Opens a clean print-ready HTML document in a hidden iframe and triggers
 * the browser print dialog (supports Save as PDF without relying on window.open popups).
 */
export function printOfficialDocument(title: string, bodyHtml: string): void {
  const origin = window.location.origin;
  const html = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4; margin: 18mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 24px; line-height: 1.5; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #2567E8; padding-bottom: 14px; margin-bottom: 24px; }
    .logo-wrap { width: 220px; height: 82px; overflow: hidden; position: relative; }
    .logo-wrap img { position: absolute; width: 314px; height: 314px; left: -51px; top: -102px; }
    .meta { text-align: right; font-size: 11px; color: #475569; }
    h1 { font-size: 18px; color: #2567E8; margin: 0 0 6px; }
    .sub { font-size: 12px; color: #088A26; margin: 0 0 20px; font-weight: bold; }
    .grid { display: table; width: 100%; border-collapse: collapse; margin-top: 12px; }
    .row { display: table-row; }
    .cell-k { display: table-cell; width: 34%; font-size: 12px; font-weight: bold; color: #334155; padding: 8px 10px; border: 1px solid #cbd5e1; background: #f8fafc; }
    .cell-v { display: table-cell; font-size: 12px; color: #0f172a; padding: 8px 10px; border: 1px solid #cbd5e1; }
    .block { margin-top: 18px; border: 1px solid #cbd5e1; padding: 12px; }
    .block h2 { font-size: 13px; margin: 0 0 6px; color: #2567E8; }
    .block p { font-size: 12px; margin: 0; white-space: pre-wrap; }
    .footer { margin-top: 40px; padding-top: 12px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
    .sig { margin-top: 36px; display: flex; justify-content: space-between; font-size: 12px; }
    .sig div { width: 42%; border-top: 1px solid #334155; padding-top: 6px; text-align: center; }
    .cert { border: 4px double #2567E8; padding: 36px; text-align: center; }
    .cert h1 { font-size: 24px; letter-spacing: 0.5px; margin-top: 18px; }
    .cert .name { font-size: 22px; font-weight: bold; color: #088A26; margin: 18px 0; }
  </style>
</head>
<body>
  <div class="header">
    <div class="logo-wrap">
      <img src="${origin}${OFFICIAL_LOGO_PATH}" alt="U.E.M." />
    </div>
    <div class="meta">
      <div><strong>${escapeHtml(UEM_IDENTITY.fullName)}</strong></div>
      <div>${escapeHtml(UEM_IDENTITY.location)}</div>
      <div>${escapeHtml(UEM_IDENTITY.email)} · ${escapeHtml(UEM_IDENTITY.phone)}</div>
    </div>
  </div>
  ${bodyHtml}
  <div class="footer">
    <span>« ${escapeHtml(UEM_IDENTITY.slogan)} »</span>
    <span>Généré le ${new Date().toLocaleDateString('fr-FR')}</span>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 1500);
    }
  };
}

export function escapeHtml(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/html;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
