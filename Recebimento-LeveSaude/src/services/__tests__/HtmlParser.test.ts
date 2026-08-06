import { describe, it, expect } from 'vitest';
import { parseForm, parseCsrfToken, parseCongeneres, parsePagamentos } from '../HtmlParser.js';

const HTML = `
<form id="form1" name="form1" method="post" action="demonstrativos.php">
  <input type="hidden" name="csrf_token" value="abcdef0123456789abcdef0123456789">
  <input type="hidden" name="SubForm" value="1">
  <select name="congenere">
    <option value="">Todas as congêneres</option>
    <option value="50242644">CLIN - SIND DOS TRABALHADORES</option>
    <option value="1">LEVE SAUDE OPERADORA</option>
  </select>
</form>
<table>
  <tr>
    <td><input type="checkbox"></td>
    <td>22/06/2026</td><td>11701</td><td>PRONTOBABY</td>
    <td>1.271.036,77</td><td>0,00</td><td>320.861,63</td><td>750.175,14</td>
    <td>19/06/2026</td>
    <td><a href="#" onclick="demonstrativoPgtoXML('383521165');" title="Demonstrativo de pagamento XML"></a>
        <a href="#" onclick="demonstrativoXML('383521165');" title="Demonstrativo Analise de Contas XML"></a></td>
  </tr>
  <tr>
    <td><input type="checkbox"></td>
    <td>15/06/2026</td><td>183263</td><td>PRONTOBABY</td>
    <td>97.654,81</td><td>0,00</td><td>0,00</td><td>97.654,81</td>
    <td>11/06/2026</td>
    <td><a href="#" onclick="demonstrativoPgtoXML('383520999');" title="Demonstrativo de pagamento XML"></a></td>
  </tr>
</table>`;

describe('parseCsrfToken', () => {
  it('lê o csrf_token', () => {
    expect(parseCsrfToken(HTML)).toBe('abcdef0123456789abcdef0123456789');
  });
});

describe('parseCongeneres', () => {
  it('lê as options com value (ignora "Todas")', () => {
    const c = parseCongeneres(HTML);
    expect(c).toEqual([
      { value: '50242644', nome: 'CLIN - SIND DOS TRABALHADORES' },
      { value: '1', nome: 'LEVE SAUDE OPERADORA' },
    ]);
  });
});

describe('parsePagamentos', () => {
  it('extrai um Pagamento por idPagamento (dedup por linha)', () => {
    const p = parsePagamentos(HTML);
    expect(p.map((x) => x.idPagamento)).toEqual(['383521165', '383520999']);
    expect(p[0].vencimento).toBe('22/06/2026');
    expect(p[0].lote).toBe('11701');
    expect(p[0].credito).toBe('1.271.036,77');
    expect(p[0].debito).toBe('0,00');
    expect(p[0].glosas).toBe('320.861,63');
    expect(p[0].liquido).toBe('750.175,14');
    expect(p[0].dataPagamento).toBe('19/06/2026');
  });

  it('dedup: mantém apenas a primeira ocorrência quando duas linhas repetem o mesmo idPagamento', () => {
    const DUP_HTML = `
<table>
  <tr>
    <td><input type="checkbox"></td>
    <td>01/01/2026</td><td>11111</td><td>PRONTOBABY</td>
    <td>1.000,00</td><td>0,00</td><td>0,00</td><td>1.000,00</td>
    <td>02/01/2026</td>
    <td><a href="#" onclick="demonstrativoPgtoXML('999999');" title="Demonstrativo de pagamento XML"></a></td>
  </tr>
  <tr>
    <td><input type="checkbox"></td>
    <td>15/01/2026</td><td>22222</td><td>PRONTOBABY</td>
    <td>2.000,00</td><td>0,00</td><td>0,00</td><td>2.000,00</td>
    <td>16/01/2026</td>
    <td><a href="#" onclick="demonstrativoPgtoXML('999999');" title="Demonstrativo de pagamento XML"></a></td>
  </tr>
</table>`;
    const p = parsePagamentos(DUP_HTML);
    expect(p).toHaveLength(1);
    expect(p[0].vencimento).toBe('01/01/2026');
  });
});

describe('parseForm', () => {
  it('extrai action e campos hidden', () => {
    const f = parseForm(HTML, 'form1');
    expect(f?.action).toBe('demonstrativos.php');
    expect(f?.fields.csrf_token).toBe('abcdef0123456789abcdef0123456789');
    expect(f?.fields.SubForm).toBe('1');
  });
});
