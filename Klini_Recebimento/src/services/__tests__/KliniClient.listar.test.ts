import { describe, it, expect } from 'vitest';
import { KliniClient } from '../KliniClient.js';
import type { HttpClient, HttpResponse } from '../HttpClient.js';
import type { Acesso } from '../../config/companies.js';
import type { Competencia } from '../../config/periodos.js';

const acesso: Acesso = { id: 'pb', name: 'PB', usuario: 'U', senha: 'P' };
const comp: Competencia = { mesIni: '06/2026', mesFim: '06/2026', deData: '01/06/2026', ateData: '30/06/2026' };
const ANALISE = `<table><tr><th>Lote</th><th>Protocolo</th><th>Mes comp</th><th>Tipo de guia</th><th>Vl apresent</th><th>Vl liberado</th><th>Status do protocolo</th></tr>
<tr><td>13141</td><td>203412</td><td>06/2026</td><td>Guia de SP/SADT</td><td>500,00</td><td>0,00</td><td>Analisado</td></tr></table>`;

/** Fake HttpClient: captura os fields do postAction p/ conferir que ieStatus vazio e omitido. */
function fakeHttp(html: string): { http: HttpClient; ultimosFields: () => Record<string, string> } {
  const resp: HttpResponse = { status: 200, url: 'u', html };
  let capt: Record<string, string> = {};
  const http = {
    postAction: async (_url: string, fields: Record<string, string>) => { capt = fields; return resp; },
    setCookiesFromPairs: () => {},
  } as unknown as HttpClient;
  return { http, ultimosFields: () => capt };
}

describe('listarAnalise', () => {
  it('postAction -> parseAnalise', async () => {
    const r = await new KliniClient(acesso, fakeHttp(ANALISE).http).listarAnalise(comp);
    expect(r).toHaveLength(1);
    expect(r[0].protocolo).toBe('203412');
    expect(r[0].status).toBe('Analisado');
  });
  it('omite ieStatus quando vazio; inclui quando setado', async () => {
    const f1 = fakeHttp(ANALISE);
    await new KliniClient(acesso, f1.http).listarAnalise(comp, '');
    expect('ieStatus' in f1.ultimosFields()).toBe(false);
    const f2 = fakeHttp(ANALISE);
    await new KliniClient(acesso, f2.http).listarAnalise(comp, '5');
    expect(f2.ultimosFields().ieStatus).toBe('5');
  });
});
