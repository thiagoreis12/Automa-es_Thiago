import { describe, it, expect } from 'vitest';
import { parseForm, parseAnalise, parsePagamento, parsePrestadores, parseSelecaoPrestadores, parsePdfAnalise } from '../HtmlParser.js';

const ANALISE = `<table>
<tr><th>Todos</th><th>Lote</th><th>Protocolo</th><th>Origem</th><th>M&ecirc;s comp</th><th>Prestador</th><th>Tipo de guia</th><th>Vl apresent</th><th>Vl liberado</th><th>Status do protocolo</th></tr>
<tr><td><input type=checkbox></td><td>13141</td><td>203412</td><td>XML</td><td>06/2026</td><td>PRONTOBABY</td><td>Guia de resumo de Interna&ccedil;&atilde;o</td><td>1.234,56</td><td>1.200,00</td><td>Analisado</td></tr>
<tr><td><input type=checkbox></td><td>13103</td><td>203906</td><td>XML</td><td>06/2026</td><td>PRONTOBABY</td><td>Guia de SP/SADT</td><td>500,00</td><td>0,00</td><td>Liberado para pagamento</td></tr>
</table>`;
const PAGAMENTO = `<table>
<tr><td></td><td>Lote</td><td>Compet&ecirc;ncia</td><td>Per&iacute;odo</td><td>T&iacute;tulo</td><td>Dt vencimento</td><td>Vl l&iacute;quido</td></tr>
<tr><td><img></td><td>24211</td><td>01/06/2026</td><td>Recurso de Glosas</td><td></td><td>14/07/2026</td><td>0,00</td></tr>
</table>`;
const LOGIN = `<form name="Login"><select name="prestador">
<option value="">Selecione</option><option value="5">33472200000104 - PRONTOBABY HOSPITAL</option><option value="8">30297899000117 - IEP INSTITUTO</option>
</select></form>`;

describe('parseForm', () => {
  it('action + inputs', () => {
    const f = parseForm(`<form name="f1" action="x.action"><input type="hidden" name="a" value="1"><input name="b" value="2"></form>`, 'f1');
    expect(f?.action).toBe('x.action'); expect(f?.fields).toEqual({ a:'1', b:'2' });
  });
});
describe('parseAnalise', () => {
  it('mapeia colunas pelo cabecalho', () => {
    const r = parseAnalise(ANALISE);
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ lote:'13141', protocolo:'203412', mesComp:'06/2026', tipoGuia:'Guia de resumo de Internacao', vlApresentado:'1.234,56', vlLiberado:'1.200,00', status:'Analisado' });
    expect(r[1].tipoGuia).toBe('Guia de SP/SADT'); expect(r[1].status).toBe('Liberado para pagamento');
  });
  it('dedupe por protocolo', () => expect(parseAnalise(ANALISE + ANALISE)).toHaveLength(2));
  it('ignora chrome/rodape fora da tabela de dados (pagina ruidosa)', () => {
    const NOISY = `
    <table><tr><td>Filtros</td><td>M&ecirc;s comp</td><td>Status</td></tr><tr><td>x</td><td>y</td><td>z</td></tr></table>
    <table>
    <tr><th>Todos</th><th>Lote</th><th>Protocolo</th><th>Origem</th><th>M&ecirc;s comp</th><th>Prestador</th><th>Tipo de guia</th><th>Vl apresent</th><th>Vl liberado</th><th>Status do protocolo</th></tr>
    <tr><td><input type=checkbox></td><td>13141</td><td>203412</td><td>XML</td><td>06/2026</td><td>PB</td><td>Guia de SP/SADT</td><td>500,00</td><td>0,00</td><td>Analisado</td></tr>
    <tr><td colspan=3>Total: 999999</td></tr>
    </table>`;
    const r = parseAnalise(NOISY);
    expect(r).toHaveLength(1);
    expect(r[0].protocolo).toBe('203412');
    expect(r[0].status).toBe('Analisado');
  });
});
describe('parsePagamento', () => {
  it('mapeia colunas', () => {
    const r = parsePagamento(PAGAMENTO);
    expect(r).toHaveLength(1);
    expect(r[0]).toEqual({ lote:'24211', competencia:'01/06/2026', periodo:'Recurso de Glosas', titulo:'', dtVencimento:'14/07/2026', vlLiquido:'0,00' });
  });
});
describe('parsePdfAnalise', () => {
  it('extrai protocolo (1o arg) de cada montarRelatorioAnaliseConta, ignora template', () => {
    const H = `
    <tr onclick="montarRelatorioAnaliseConta(nrSeqProtocolo, nrSeqPrestador, ieItensManuais)">template</tr>
    <tr><td onclick="montarRelatorioAnaliseConta(207239, 89, document.getElementById('IE_ITENS_MANUAIS').value)">pdf</td></tr>
    <tr><td onclick="montarRelatorioAnaliseConta(207240, 89, document.getElementById('IE_ITENS_MANUAIS').value)">pdf</td></tr>`;
    const r = parsePdfAnalise(H);
    expect(r.map((x) => x.protocolo)).toEqual(['207239', '207240']);
  });
  it('dedupe por protocolo', () => {
    expect(parsePdfAnalise('montarRelatorioAnaliseConta(5,1,x) montarRelatorioAnaliseConta(5,1,x)')).toHaveLength(1);
  });
});

describe('parseSelecaoPrestadores', () => {
  it('extrai id + nome (razao social) de cada atualizaPrestador da tela pos-login', () => {
    const SEL = `<table>
    <tr><td>30297899000117 - Iep Instituto De Especialidades Pediatricas Ltda</td><td><a onclick="atualizaPrestador(89)">sel</a></td></tr>
    <tr><td>33472200000104 - Prontobaby Hospital Da Crianca Ltda</td><td><a onclick="atualizaPrestador(61)">sel</a></td></tr>
    </table>`;
    const r = parseSelecaoPrestadores(SEL);
    expect(r).toHaveLength(2);
    expect(r[0].id).toBe('89');
    expect(r[0].nome).toMatch(/Iep Instituto De Especialidades Pediatricas Ltda/i);
    expect(r[1].id).toBe('61');
    expect(r[1].nome).toMatch(/Prontobaby Hospital Da Crianca Ltda/i);
  });
  it('dedupe por id', () => {
    expect(parseSelecaoPrestadores('x atualizaPrestador(5) y atualizaPrestador(5)')).toHaveLength(1);
  });
});

describe('parsePrestadores', () => {
  it('le options do select prestador (ignora vazio)', () => {
    const r = parsePrestadores(LOGIN);
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ value:'5', nome:'33472200000104 - PRONTOBABY HOSPITAL' });
    expect(r[1].value).toBe('8');
    expect(r[1].nome).toContain('IEP');
  });
});
