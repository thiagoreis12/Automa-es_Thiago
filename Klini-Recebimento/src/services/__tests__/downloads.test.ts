import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, rmSync, readFileSync } from 'fs';
import path from 'path';
import { escreverCsvAnalise, escreverCsvPagamento, escreverRelatorioFalhas, type Falha } from '../downloads.js';

const TMP = path.join(process.cwd(), '.tmp-dl-klini');
beforeEach(() => { if (existsSync(TMP)) rmSync(TMP, { recursive:true, force:true }); });
afterEach(() => { if (existsSync(TMP)) rmSync(TMP, { recursive:true, force:true }); });

describe('escreverCsvAnalise', () => {
  it('cabecalho + linhas, escapando ;', () => {
    const f = escreverCsvAnalise([{ lote:'1', protocolo:'2', mesComp:'06/2026', tipoGuia:'A;B', vlApresentado:'10,00', vlLiberado:'9,00', status:'Analisado' }], TMP);
    const t = readFileSync(f, 'latin1');
    expect(t.split('\r\n')[0]).toBe('lote;protocolo;mesComp;tipoGuia;vlApresentado;vlLiberado;status');
    expect(t).toContain('1;2;06/2026;A B;10,00;9,00;Analisado');
  });
});
describe('escreverCsvPagamento', () => {
  it('cabecalho + linhas', () => {
    const f = escreverCsvPagamento([{ lote:'24211', competencia:'01/06/2026', periodo:'Glosas', titulo:'', dtVencimento:'14/07/2026', vlLiquido:'0,00' }], TMP);
    expect(readFileSync(f,'latin1').split('\r\n')[0]).toBe('lote;competencia;periodo;titulo;dtVencimento;vlLiquido');
  });
});
describe('escreverRelatorioFalhas', () => {
  it('cabecalho acesso;prestador;tipo;motivo', () => {
    const f = escreverRelatorioFalhas([{ acesso:'PB', prestador:'IEP', tipo:'analise', motivo:'HTTP 500' }] as Falha[], TMP);
    expect(readFileSync(f,'latin1').split('\r\n')[0]).toBe('acesso;prestador;tipo;motivo');
  });
});
