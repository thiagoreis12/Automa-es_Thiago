import { describe, it, expect } from 'vitest';
import { OrizonApi, type OrizonHttp } from '../OrizonApi.js';

/** OrizonHttp falso: devolve paginas pre-definidas por URL. */
function fakeHttp(paginas: Record<string, unknown[]>): OrizonHttp {
  return {
    async getJson(url: string) {
      // casa por StartRow/nr_startrows para simular paginacao
      const m = url.match(/(?:StartRow|nr_startrows)=(\d+)/i);
      const start = m ? m[1] : '0';
      return paginas[start] ?? [];
    },
    async getBuffer() {
      return null;
    },
  };
}

describe('OrizonApi.listarLotesExportados', () => {
  it('pagina ate a pagina vir incompleta', async () => {
    // pageSize 2: pagina 0 cheia (2), pagina 2 incompleta (1) => para
    const http = fakeHttp({
      '0': [{ Lote_Id: 1 }, { Lote_Id: 2 }],
      '2': [{ Lote_Id: 3 }],
    });
    const api = new OrizonApi(http, { prestadorId: 224965, pageSize: 2 });
    const lotes = await api.listarLotesExportados('2026-06-01', '2026-06-30');
    expect(lotes.map((l) => l.Lote_Id)).toEqual([1, 2, 3]);
  });

  it('usa Status_Lote_Id=5 e o prestador na URL', async () => {
    let urlVista = '';
    const http: OrizonHttp = { async getJson(u) { urlVista = u; return []; }, async getBuffer() { return null; } };
    const api = new OrizonApi(http, { prestadorId: 999, pageSize: 50 });
    await api.listarLotesExportados('2026-06-01', '2026-06-30');
    expect(urlVista).toContain('Status_Lote_Id=5');
    expect(urlVista).toContain('Prestador_Id=999');
    expect(urlVista).toContain('dt_Inicial=2026-06-01');
    expect(urlVista).toContain('dt_Final=2026-06-30');
  });
});

describe('OrizonApi.listarGuias', () => {
  it('usa Status_Guia_Id=5, Lote_Id e paginacao nr_startrows/nr_pagessize', async () => {
    let urlVista = '';
    const http: OrizonHttp = { async getJson(u) { urlVista = u; return []; }, async getBuffer() { return null; } };
    const api = new OrizonApi(http, { prestadorId: 1, pageSize: 10 });
    await api.listarGuias(64356241);
    expect(urlVista).toContain('Status_Guia_Id=5');
    expect(urlVista).toContain('Lote_Id=64356241');
    expect(urlVista).toContain('nr_startrows=0');
    expect(urlVista).toContain('nr_pagessize=10');
  });
});
