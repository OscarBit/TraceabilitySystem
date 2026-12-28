export function formatCarats(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '— ct';
  }
  return `${Number(value).toFixed(2).replace('.', ',')} ct`;
}

export function formatPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '— %';
  }
  return `${Number(value).toFixed(2).replace('.', ',')} %`;
}

export function resolveMediaUrl(url) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  const base = import.meta.env.VITE_API_URL || '';
  return `${base}${url}`;
}

export function buildInitialPhotos(dossier) {
  const fotos = dossier?.fotos || {};
  const seen = new Set();
  const listFor = (arr) => {
    if (!Array.isArray(arr)) return [];
    const result = [];
    for (const raw of arr) {
      if (!raw) continue;
      const resolved = resolveMediaUrl(raw);
      if (resolved && !seen.has(resolved)) {
        seen.add(resolved);
        result.push(resolved);
      }
    }
    return result;
  };

  const ingresoList = listFor(fotos.ingreso_fotos_urls);
  const desbasteList = listFor(fotos.desbaste_fotos_urls);
  const talladoList = listFor(fotos.tallado_fotos_urls);
  const tratamientoList = listFor([
    ...(dossier?.fotos_tratamiento_urls || []),
    ...(fotos.tratamiento_fotos_urls || []),
    fotos.tratamiento_foto_url,
  ]);
  const entregadoList = listFor(fotos.entregado_fotos_urls);

  const ingreso = resolveMediaUrl(fotos.ingreso_foto_url || '') || ingresoList[0] || resolveMediaUrl(fotos.lote_foto_url || '') || '';
  const recorte = resolveMediaUrl(fotos.recorte_foto_url || '');
  const desbaste = resolveMediaUrl(fotos.desbaste_foto_url || '');
  const tallado = resolveMediaUrl(fotos.tallado_foto_url || '');
  const entregado = resolveMediaUrl(fotos.entregado_foto_url || '');

  const slot = (src, fit = 'cover') => ({
    src,
    scale: 1,
    tx: 0,
    ty: 0,
    fit,
  });

  return {
    fig1_1: slot(ingreso, 'cover'),
    fig1_2: slot(ingresoList[1] || '', 'cover'),
    fig1_3: slot(ingresoList[2] || recorte || '', 'cover'),
    fig2_1: slot(desbasteList[0] || desbaste || '', 'cover'),
    fig2_2: slot(desbasteList[1] || '', 'cover'),
    fig2_3: slot(desbasteList[2] || '', 'cover'),
    fig3_1: slot(talladoList[0] || tallado || '', 'cover'),
    fig4_1: slot(tratamientoList[0] || '', 'contain'),
    fig4_2: slot(tratamientoList[1] || '', 'contain'),
    fig_entrega_1: slot(entregadoList[0] || entregado || '', 'contain'),
    fig_entrega_2: slot(entregadoList[1] || '', 'contain'),
    fig_entrega_3: slot(entregadoList[2] || '', 'contain'),
  };
}

export function buildStandaloneDossierHtml(piedraId, pagesContainerElement, companyName = 'DABOGems') {
  const pagesHtml = pagesContainerElement ? pagesContainerElement.innerHTML : '';
  const safeTitle = String(piedraId || '0001').replace(/[<>&"]/g, '');
  const safeCompany = String(companyName || 'DABOGems').replace(/[<>&"]/g, '');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeCompany} | Dossier de Trazabilidad ${safeTitle}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400&family=Montserrat:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
  <script>
    tailwind.config = {
      theme: {
        extend: {
          colors: {
            emerald: { 850: '#064e3b', 900: '#043927', 950: '#022017' },
            gold: { 300: '#e6c875', 400: '#d4af37', 500: '#b5902b', 600: '#8f6f1a' },
            alabaster: '#f9f8f6'
          },
          fontFamily: {
            serif: ['"Cormorant Garamond"', 'serif'],
            sans: ['"Montserrat"', 'sans-serif']
          }
        }
      }
    };
  </script>
  <style>
    body { background-color: #1a1d1c; font-family: 'Montserrat', sans-serif; color: #1f2937; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .a4-page { width: 210mm; height: 297mm; margin: 0 auto 2rem auto; background-color: #f9f8f6; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.6); position: relative; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box; }
    .luxury-border { position: absolute; top: 8mm; left: 8mm; right: 8mm; bottom: 8mm; border: 1px solid rgba(212,175,55,0.35); pointer-events: none; z-index: 20; }
    .luxury-border::before { content: ''; position: absolute; top: 1.5mm; left: 1.5mm; right: 1.5mm; bottom: 1.5mm; border: 0.5px solid rgba(4,57,39,0.15); pointer-events: none; }
    .photo-slot { position: relative; background: linear-gradient(135deg,#eef0ee 0%,#e2e6e4 100%); border: 1px dashed #b5902b; overflow: hidden; display: flex; align-items: center; justify-content: center; cursor: pointer; }
    .photo-slot.has-image { border-style: solid; border-color: rgba(212,175,55,0.5); background: #f4f4f2; cursor: grab; }
    .photo-slot img { position: absolute; top: 0; left: 0; width: 100%; height: 100%; transform-origin: center center; display: none; user-select: none; }
    .photo-slot.has-image img { display: block; }
    .photo-slot.has-image .upload-placeholder { display: none; }
    .photo-toolbar { display: none; position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); background: rgba(2,32,23,0.92); border: 1px solid rgba(212,175,55,0.7); border-radius: 4px; padding: 4px 6px; gap: 4px; align-items: center; z-index: 30; opacity: 0; transition: opacity 0.2s ease; white-space: nowrap; }
    .photo-slot.has-image .photo-toolbar { display: flex; }
    .photo-slot.has-image:hover .photo-toolbar { opacity: 1; }
    .toolbar-btn { color: #f9f8f6; font-size: 10px; padding: 2px 6px; border-radius: 2px; background: rgba(255,255,255,0.08); border: 1px solid rgba(212,175,55,0.3); cursor: pointer; font-weight: 600; }
    @page { size: A4 portrait; margin: 0; }
    @media print { body { background: #fff; margin: 0 !important; padding: 0 !important; } .no-print { display: none !important; } .a4-page { margin: 0 !important; box-shadow: none !important; page-break-after: always; break-after: page; width: 210mm !important; height: 296.5mm !important; } .a4-page.last-print-page { page-break-after: auto !important; break-after: auto !important; } }
  </style>
</head>
<body class="py-8 print:py-0">
  ${pagesHtml}
</body>
</html>`;
}
