export interface PrintDocumentOptions {
  title?: string;
  landscape?: boolean;
  extraStyles?: string;
}

const PRINT_IFRAME_ID = 'mt-grms-print-frame';

/**
 * Builds the standalone print stylesheet for A4 documents without SPA modal clipping.
 */
function buildPrintStyles(options?: PrintDocumentOptions): string {
  const orientation = options?.landscape ? 'A4 landscape' : 'A4 portrait';
  return `
    @page { size: ${orientation}; margin: 12mm 14mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: auto !important;
      overflow: visible !important;
      background: #ffffff !important;
      color: #0f172a !important;
      font-family: 'Times New Roman', 'Be Vietnam Pro', Arial, serif;
      font-size: 10.5pt;
      line-height: 1.45;
    }
    .no-print { display: none !important; }
    table { width: 100%; border-collapse: collapse; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th, td { border: 1px solid #334155; padding: 5px 8px; vertical-align: middle; }
    th { background: #f8fafc; font-weight: 700; }
    .tax-form-sheet, .a4-print-sheet, .printable-a4-sheet, .pnl-print-sheet {
      box-shadow: none !important;
      border: none !important;
      max-width: 100% !important;
      width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
    }
    .tax-form-code { position: static !important; text-align: right; margin-bottom: 8px; font-size: 9.5pt; }
    .tax-form-national-title { text-align: center; font-weight: 700; margin-bottom: 14px; }
    .tax-form-sheet h2 { text-align: center; font-size: 13pt; margin: 0 0 6px; }
    .tax-form-period { text-align: center; font-size: 10pt; margin-bottom: 12px; }
    .tax-form-checks { display: grid; gap: 4px; margin: 10px 0; font-size: 10pt; }
    .tax-form-taxpayer { display: grid; gap: 5px; font-size: 10pt; margin-bottom: 12px; }
    .tax-form-taxpayer > div { display: grid; grid-template-columns: 190px 1fr; border-bottom: 1px dotted #94a3b8; padding-bottom: 2px; }
    .tax-form-taxpayer dt { font-weight: 700; }
    .tax-form-taxpayer dd { margin: 0; }
    .tax-form-table { font-size: 9pt; min-width: 0 !important; }
    .tax-table-wrapper { overflow: visible !important; }
    ${options?.extraStyles || ''}
  `;
}

/**
 * Escapes unsafe HTML characters for dynamic text interpolated into standalone print templates.
 */
export function escapePrintHtml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Waits for images and layout paint inside the print iframe before invoking print().
 */
async function waitForPrintDocumentReady(doc: Document, win: Window): Promise<void> {
  const stylesheets = Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'));
  if (stylesheets.length > 0) {
    await Promise.race([
      Promise.all(
        stylesheets.map((link) =>
          link.sheet
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                link.addEventListener('load', () => resolve(), { once: true });
                link.addEventListener('error', () => resolve(), { once: true });
              })
        )
      ),
      new Promise<void>((resolve) => setTimeout(resolve, 2000)),
    ]);
  }

  const images = Array.from(doc.images || []);
  if (images.length > 0) {
    await Promise.race([
      Promise.all(
        images.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
              })
        )
      ),
      new Promise<void>((resolve) => setTimeout(resolve, 2000)),
    ]);
  }

  if (doc.fonts && typeof doc.fonts.ready?.then === 'function') {
    await Promise.race([
      doc.fonts.ready.catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 800)),
    ]);
  }

  await new Promise<void>((resolve) => {
    win.requestAnimationFrame(() => {
      win.requestAnimationFrame(() => resolve());
    });
  });
}

/**
 * Prints a DOM element cleanly inside an isolated off-screen A4 iframe so SPA styles or modal scrollbars never clip pages.
 */
export function printElementById(elementId: string, options?: PrintDocumentOptions): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  const source = document.getElementById(elementId);
  if (!source || /jsdom/i.test(window.navigator?.userAgent || '')) {
    window.print();
    return;
  }

  const clone = source.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.no-print').forEach((node) => node.remove());
  printHtmlMarkup(clone.outerHTML, options);
}

/**
 * Renders standalone HTML inside an off-screen A4 iframe and triggers native print / Save as PDF.
 * Keeps the iframe alive until onafterprint (or the next print call) so Chromium Print Preview never blanks out.
 */
export function printHtmlMarkup(html: string, options?: PrintDocumentOptions): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  if (/jsdom/i.test(window.navigator?.userAgent || '')) {
    window.print();
    return;
  }

  const existing = document.getElementById(PRINT_IFRAME_ID);
  if (existing && existing.parentNode) {
    existing.parentNode.removeChild(existing);
  }

  const iframe = document.createElement('iframe');
  iframe.id = PRINT_IFRAME_ID;
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = options?.landscape ? '1123px' : '794px';
  iframe.style.height = options?.landscape ? '794px' : '1123px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    window.print();
    return;
  }

  const safeTitle = escapePrintHtml(options?.title || document.title || 'Chứng từ in');
  doc.open();
  doc.write(
    `<!doctype html><html lang="vi"><head><meta charset="utf-8"/><title>${safeTitle}</title><style>${buildPrintStyles(options)}</style></head><body>${html}</body></html>`
  );
  doc.close();

  win.onafterprint = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  void waitForPrintDocumentReady(doc, win).then(() => {
    if (!iframe.isConnected) return;
    win.focus();
    win.print();
  });
}

/**
 * In khổ giấy nhiệt 58mm (POS-58) qua trình duyệt, giữ nguyên 100% mẫu form đang hiển thị trên modal
 * bằng cách sao chép stylesheet hiện tại của ứng dụng vào iframe in riêng biệt.
 */
export function printThermalElementById(elementId: string, title = 'Hóa đơn bán lẻ'): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  const source = document.getElementById(elementId);
  if (!source || /jsdom/i.test(window.navigator?.userAgent || '')) {
    window.print();
    return;
  }

  const existing = document.getElementById(PRINT_IFRAME_ID);
  if (existing && existing.parentNode) {
    existing.parentNode.removeChild(existing);
  }

  const iframe = document.createElement('iframe');
  iframe.id = PRINT_IFRAME_ID;
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-10000px';
  iframe.style.top = '0';
  iframe.style.width = '320px';
  iframe.style.height = '800px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    window.print();
    return;
  }

  const headStyles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .map((node) => node.outerHTML)
    .join('\n');

  const clone = source.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.no-print').forEach((node) => node.remove());

  const baseHref = escapePrintHtml(`${window.location.origin}/`);
  const thermalCss = `
    @page { size: 80mm auto; margin: 3mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #0f172a !important;
      width: 100% !important;
      height: auto !important;
      overflow: visible !important;
    }
    #${elementId}, .printable-receipt {
      display: block !important;
      position: static !important;
      left: auto !important;
      top: auto !important;
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 auto !important;
      padding: 4px !important;
      box-shadow: none !important;
      border: none !important;
    }
    .pos-58-voucher-paper {
      position: relative !important;
      left: auto !important;
      top: auto !important;
      width: 100% !important;
      max-width: 100% !important;
      break-inside: avoid;
      page-break-inside: avoid;
      margin: 0 auto 8px !important;
      box-shadow: none !important;
    }
    @media print {
      @page {
        size: 80mm auto;
        margin: 3mm;
      }
      html,
      html body,
      html body *,
      #${elementId},
      #${elementId} *,
      .printable-receipt,
      .printable-receipt *,
      .pos-58-voucher-paper,
      .pos-58-voucher-paper * {
        visibility: visible !important;
      }
      .no-print {
        display: none !important;
      }
      #${elementId}, .printable-receipt {
        display: block !important;
        position: static !important;
        left: auto !important;
        top: auto !important;
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 auto !important;
        padding: 2mm !important;
        border: none !important;
        box-shadow: none !important;
        font-size: 9pt !important;
        line-height: 1.3 !important;
      }
      .pos-58-voucher-paper {
        position: relative !important;
        left: auto !important;
        top: auto !important;
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 auto 5mm auto !important;
        padding: 2mm 1mm !important;
        border: none !important;
        box-shadow: none !important;
      }
    }
  `;

  const safeTitle = escapePrintHtml(title);
  doc.open();
  doc.write(
    `<!doctype html><html lang="vi"><head><meta charset="utf-8"/><base href="${baseHref}"/><title>${safeTitle}</title>${headStyles}<style>${thermalCss}</style></head><body>${clone.outerHTML}</body></html>`
  );
  doc.close();

  win.onafterprint = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 1000);
  };

  void waitForPrintDocumentReady(doc, win).then(() => {
    if (!iframe.isConnected) return;
    win.focus();
    win.print();
  });
}
