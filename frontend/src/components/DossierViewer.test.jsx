import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DossierViewer from './DossierViewer';
import StoneViewer from './StoneViewer';
import { buildInitialPhotos } from '../utils/dossierTemplate';
import * as api from '../utils/api';
import { useAuthStore } from '../store/useAuthStore';
import { useStoneStore } from '../store/useStoneStore';

vi.mock('./DynamicActorSelect', () => ({
  default: ({ label }) => <div>{label}</div>,
}));

const MOCK_DOSSIER = {
  piedra_id: 'TRZ-2026-902-001R1',
  lote_id: 'TRZ-2026-902',
  orden_trabajo_id: 'OT-2026-010',
  tipo_piedra: 'Esmeralda',
  calidad: 'Fina',
  estado_actual: 'Tallado',
  es_recorte: true,
  piedra_padre_id: 'TRZ-2026-902-001',
  cliente_nombre: 'Cliente Dossier',
  tallador_nombre: 'Maestro Tallador',
  plan_corte: 'Talla Esmeralda',
  cristal_original_ct: 32.0,
  peso_ingreso_ct: 7.7,
  peso_desbaste_ct: 7.7,
  peso_tallado_ct: 5.7,
  peso_entregado_ct: null,
  rendimiento_talla_pct: 74.03,
  perdida_talla_pct: 25.97,
  participacion_cristal_pct: 17.81,
  perdida_total_pct: 82.19,
  dimensiones: { longitud_mm: 11.2, ancho_mm: 9.4, profundo_mm: 6.1 },
  notas: { Ingreso: 'Bruto', Desbaste: 'Preforma', Tallado: 'Facetado', Entregado: null },
  fechas: {},
  fotos: {
    lote_foto_url: '/uploads/lote.webp',
    ingreso_foto_url: '/uploads/ing.webp',
    desbaste_foto_url: '/uploads/desb.webp',
    tallado_foto_url: '/uploads/tall.webp',
    entregado_foto_url: null,
    recorte_foto_url: '/uploads/rec.webp',
  },
  requiere_tratamiento: false,
  tipos_tratamiento: [],
  peso_post_tratamiento_ct: null,
  notas_tratamiento: null,
  fotos_tratamiento_urls: [],
};

describe('buildInitialPhotos (strict stage isolation)', () => {
  it('assigns photos strictly by stage without cross-stage fallbacks and leaves missing slots empty', () => {
    const photos = buildInitialPhotos({
      fotos: {
        ingreso_fotos_urls: ['/uploads/ing1.webp'],
        desbaste_fotos_urls: ['/uploads/desb1.webp'],
        tallado_fotos_urls: ['/uploads/tall1.webp'],
        recorte_foto_url: null,
        entregado_fotos_urls: [],
      },
      fotos_tratamiento_urls: [],
    });

    expect(photos.fig1_1.src).toBe('/uploads/ing1.webp');
    expect(photos.fig1_2.src).toBe('');
    expect(photos.fig1_3.src).toBe('');
    expect(photos.fig2_1.src).toBe('/uploads/desb1.webp');
    expect(photos.fig2_2.src).toBe('');
    expect(photos.fig2_3.src).toBe('');
    expect(photos.fig3_1.src).toBe('/uploads/tall1.webp');
    expect(photos.fig4_1.src).toBe('');
    expect(photos.fig4_2.src).toBe('');
    expect(photos.fig_entrega_1.src).toBe('');
    expect(photos.fig_entrega_2.src).toBe('');
    expect(photos.fig_entrega_3.src).toBe('');
  });

  it('populates treatment slots from fotos_tratamiento_urls and delivery slots from entregado_fotos_urls', () => {
    const photos = buildInitialPhotos({
      fotos: {
        tallado_fotos_urls: ['/uploads/tall1.webp', '/uploads/tall2.webp'],
        entregado_fotos_urls: ['/uploads/ent1.webp', '/uploads/ent2.webp', '/uploads/ent3.webp'],
      },
      fotos_tratamiento_urls: ['/uploads/trat1.webp'],
    });

    expect(photos.fig4_1.src).toBe('/uploads/trat1.webp');
    expect(photos.fig4_2.src).toBe('');
    expect(photos.fig_entrega_1.src).toBe('/uploads/ent1.webp');
    expect(photos.fig_entrega_2.src).toBe('/uploads/ent2.webp');
    expect(photos.fig_entrega_3.src).toBe('/uploads/ent3.webp');
  });
});

describe('DossierViewer & StoneViewer Dossier entry (CR Dossier Fina)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ token: 'tok', user: { username: 'admin', rol: 'Administrador' }, isAdmin: true });
    useStoneStore.setState({ estadosHistorial: [] });
  });

  it('renders 4 A4 pages when requiere_tratamiento is false, with Entrega y Cierre (3 photos) on page 4', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => MOCK_DOSSIER,
    });
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-902-001R1/dossier']}>
        <Routes>
          <Route path="/trazabilidad/:id/dossier" element={<DossierViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/ETAPA 01 \| ESTADO NATURAL/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/ETAPA 02 \| RECORTE Y DESBASTE/i)).toBeInTheDocument();
    expect(screen.getByText(/EVOLUCIÓN DE PESOS/i)).toBeInTheDocument();
    expect(screen.queryByText(/ETAPA 04 \| TALLA CON TRATAMIENTO/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /ENTREGA Y CIERRE/i })).toBeInTheDocument();

    const pages = document.querySelectorAll('.a4-page');
    expect(pages).toHaveLength(4);
    expect(pages[2]).not.toHaveClass('last-print-page');
    expect(pages[3]).toHaveClass('last-print-page');
    expect(pages[2].textContent).not.toMatch(/Especificaciones de Cierre/i);
    expect(pages[3].textContent).toMatch(/Especificaciones de Cierre/i);
    expect(screen.getByText('Página 1 de 4')).toBeInTheDocument();
    expect(screen.getByText('Página 2 de 4')).toBeInTheDocument();
    expect(screen.getByText('Página 3 de 4')).toBeInTheDocument();
    expect(screen.getByText('Página 4 de 4')).toBeInTheDocument();
    expect(screen.getAllByText(/Vista Frontal \(Principal\)/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Vista Lateral \(Cono\)/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Vista Posterior \(Desde atrás\)/i).length).toBeGreaterThan(0);

    expect(screen.getAllByText(/32,00 ct/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/7,70 ct/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/5,70 ct/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/74,03 %/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/25,97 %/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/17,81 %/i).length).toBeGreaterThan(0);

    // Verify editable text elements exist
    const editableElements = document.querySelectorAll('[contenteditable="true"]');
    expect(editableElements.length).toBeGreaterThan(10);

    // Verify Print button triggers window.print
    fireEvent.click(screen.getByRole('button', { name: /Imprimir \/ Guardar PDF/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Descargar \.htm/i })).toBeInTheDocument();
  });

  it('renders 5 A4 pages with treatment on page 4 and Entrega y Cierre on page 5 when requiere_tratamiento is true', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => ({
        ...MOCK_DOSSIER,
        requiere_tratamiento: true,
        tipos_tratamiento: ['Aceite/Resina no endurecida', 'Resina endurecida'],
        peso_post_tratamiento_ct: 5.85,
        notas_tratamiento: 'Tratamiento en cámara de vacío',
        fotos_tratamiento_urls: ['/uploads/trat1.webp'],
      }),
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-902-001R1/dossier']}>
        <Routes>
          <Route path="/trazabilidad/:id/dossier" element={<DossierViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/ETAPA 04 \| TALLA CON TRATAMIENTO/i)).toBeInTheDocument();
    });

    const pages = document.querySelectorAll('.a4-page');
    expect(pages).toHaveLength(5);
    expect(pages[3]).not.toHaveClass('last-print-page');
    expect(pages[4]).toHaveClass('last-print-page');
    expect(pages[3].textContent).not.toMatch(/Especificaciones de Cierre/i);
    expect(pages[4].textContent).toMatch(/Especificaciones de Cierre/i);
    expect(screen.getByText('Página 1 de 5')).toBeInTheDocument();
    expect(screen.getByText('Página 4 de 5')).toBeInTheDocument();
    expect(screen.getByText('Página 5 de 5')).toBeInTheDocument();
    expect(screen.getAllByText(/Aceite\/Resina no endurecida, Resina endurecida/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/5,85 ct/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Tratamiento en cámara de vacío/i).length).toBeGreaterThan(0);
  });

  it('allows picking a photo from the stone grouped by stage via Elegir de la piedra', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => ({
        ...MOCK_DOSSIER,
        fotos: {
          ...MOCK_DOSSIER.fotos,
          ingreso_fotos_urls: ['/uploads/ing1.webp'],
          desbaste_fotos_urls: ['/uploads/desb1.webp'],
          tallado_fotos_urls: ['/uploads/tall1.webp'],
        },
      }),
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-902-001R1/dossier']}>
        <Routes>
          <Route path="/trazabilidad/:id/dossier" element={<DossierViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/ETAPA 01 \| ESTADO NATURAL/i)).toBeInTheDocument();
    });

    const pickerButtons = screen.getAllByRole('button', { name: /Elegir de la piedra/i });
    expect(pickerButtons.length).toBeGreaterThan(0);
    // Click the picker button on fig1_2 (second slot, empty by default)
    fireEvent.click(pickerButtons[1]);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Desbaste')).toBeInTheDocument();
    const desbasteOption = screen.getByRole('button', { name: /Desbaste 1/i });
    fireEvent.click(desbasteOption);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByAltText('Inspección y Ejes de Corte')).toHaveAttribute('src', '/uploads/desb1.webp');
  });

  it('denies access to non-Administrador users without calling dossier endpoint', async () => {
    useAuthStore.setState({ token: 'tok', user: { username: 'op', rol: 'Operador' }, isAdmin: false });
    const fetchSpy = vi.spyOn(api, 'fetchAuth');

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-902-001R1/dossier']}>
        <Routes>
          <Route path="/trazabilidad/:id/dossier" element={<DossierViewer />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText(/Acceso restringido a Administradores/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows Generar Dossier button in StoneViewer only for Admin when stone is Tallado or Entregado', async () => {
    vi.spyOn(api, 'fetchAuth').mockImplementation(async (url) => {
      if (url.includes('/detalle')) {
        return {
          ok: true,
          json: async () => ({
            id: 'TRZ-2026-902-001R1',
            lote_id: 'TRZ-2026-902',
            estado_actual: 'Tallado',
            peso_ct: 5.7,
            recortes: [],
          }),
        };
      }
      if (url.includes('/historial')) {
        return {
          ok: true,
          json: async () => [
            { id: 1, estado_registrado: 'Ingreso', peso_ct: 7.7, fecha_actualizacion: '2026-11-27T10:00:00Z' },
            { id: 2, estado_registrado: 'Desbaste', peso_ct: 7.7, fecha_actualizacion: '2026-11-27T11:00:00Z' },
            { id: 3, estado_registrado: 'Tallado', peso_ct: 5.7, fecha_actualizacion: '2026-11-27T12:00:00Z' },
          ],
        };
      }
      return { ok: true, json: async () => [] };
    });

    const { rerender } = render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-902-001R1']}>
        <Routes>
          <Route path="/trazabilidad/:id" element={<StoneViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Generar Dossier de Trazabilidad/i })).toBeInTheDocument();
    });

    // Operador should NOT see the button
    useAuthStore.setState({ token: 'tok', user: { username: 'op', rol: 'Operador' }, isAdmin: false });
    rerender(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-902-001R1']}>
        <Routes>
          <Route path="/trazabilidad/:id" element={<StoneViewer />} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.queryByRole('button', { name: /Generar Dossier de Trazabilidad/i })).not.toBeInTheDocument();
  });

  it('populates secondary dossier photo slots from *_fotos_urls arrays when available', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => ({
        ...MOCK_DOSSIER,
        requiere_tratamiento: true,
        fotos: {
          ...MOCK_DOSSIER.fotos,
          recorte_foto_url: null,
          ingreso_fotos_urls: ['/uploads/ing1.webp', '/uploads/ing2.webp', '/uploads/ing3.webp'],
          desbaste_fotos_urls: ['/uploads/desb1.webp', '/uploads/desb2.webp', '/uploads/desb3.webp'],
          tallado_fotos_urls: ['/uploads/tall1.webp', '/uploads/tall2.webp'],
          entregado_fotos_urls: ['/uploads/ent1.webp', '/uploads/ent2.webp'],
        },
      }),
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-902-001R1/dossier']}>
        <Routes>
          <Route path="/trazabilidad/:id/dossier" element={<DossierViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByAltText('Vista Lateral (Cono)')).toHaveAttribute('src', '/uploads/ent2.webp');
    });
    expect(screen.getByAltText('Vista Frontal (Principal)')).toHaveAttribute('src', '/uploads/ent1.webp');
    expect(screen.getByAltText('Inspección y Ejes de Corte')).toHaveAttribute('src', '/uploads/ing2.webp');
    expect(screen.getByAltText('Ejecución del Recorte en Disco')).toHaveAttribute('src', '/uploads/desb1.webp');
    expect(screen.getByAltText('Resultado Desbastado')).toHaveAttribute('src', '/uploads/desb2.webp');
    expect(screen.getByAltText('Detalle de Desbaste')).toHaveAttribute('src', '/uploads/desb3.webp');
  });

  it('deduplicates inherited stage photos in Elegir de la piedra modal across Ingreso, Desbaste and Tallado', async () => {
    vi.spyOn(api, 'fetchAuth').mockResolvedValue({
      ok: true,
      json: async () => ({
        ...MOCK_DOSSIER,
        fotos: {
          ingreso_fotos_urls: ['/uploads/ing1.webp'],
          desbaste_fotos_urls: ['/uploads/ing1.webp', '/uploads/desb1.webp'],
          tallado_fotos_urls: ['/uploads/ing1.webp', '/uploads/desb1.webp', '/uploads/tall1.webp'],
          entregado_fotos_urls: [],
          lote_foto_url: '/uploads/ing1.webp',
          recorte_foto_url: null,
        },
      }),
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-902-001R1/dossier']}>
        <Routes>
          <Route path="/trazabilidad/:id/dossier" element={<DossierViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/ETAPA 01 \| ESTADO NATURAL/i)).toBeInTheDocument();
    });

    const pickerButtons = screen.getAllByRole('button', { name: /Elegir de la piedra/i });
    fireEvent.click(pickerButtons[1]);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ingreso 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desbaste 1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Desbaste 2' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tallado 1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tallado 2' })).not.toBeInTheDocument();
  });

  it('converts manual .HEIC photo uploads in Dossier PhotoSlot via /upload/image to WebP', async () => {
    const fetchSpy = vi.spyOn(api, 'fetchAuth').mockImplementation(async (url, opts) => {
      if (url === '/upload/image' && opts?.method === 'POST') {
        return { ok: true, json: async () => ({ url: '/uploads/dossier_heic_converted.webp' }) };
      }
      return {
        ok: true,
        json: async () => ({
          ...MOCK_DOSSIER,
          fotos: {
            ingreso_fotos_urls: ['/uploads/ing1.webp'],
            desbaste_fotos_urls: [],
            tallado_fotos_urls: [],
            entregado_fotos_urls: [],
          },
        }),
      };
    });

    render(
      <MemoryRouter initialEntries={['/trazabilidad/TRZ-2026-902-001R1/dossier']}>
        <Routes>
          <Route path="/trazabilidad/:id/dossier" element={<DossierViewer />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Inspección y Ejes de Corte/i)).toBeInTheDocument();
    });

    const slotInputs = Array.from(document.querySelectorAll('.photo-slot input[type="file"]'));
    expect(slotInputs.length).toBeGreaterThan(1);
    expect(slotInputs[1].getAttribute('accept')).toBe('image/*,.heic,.heif');

    const heicFile = new File(['heic-bytes'], 'cristal_iphone.HEIC', { type: 'application/octet-stream' });
    fireEvent.change(slotInputs[1], { target: { files: [heicFile] } });

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/upload/image',
        expect.objectContaining({ method: 'POST', body: expect.any(FormData) })
      );
      expect(screen.getByAltText('Inspección y Ejes de Corte')).toHaveAttribute(
        'src',
        '/uploads/dossier_heic_converted.webp'
      );
    });
  });
});
