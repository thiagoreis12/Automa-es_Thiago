import { describe, it, expect } from 'vitest';
import {
  parseForm,
  extractAnaliseTokens,
  extractBrokerReturn,
  parseAnaliseList,
} from '../html.js';

describe('parseForm', () => {
  const html = `
    <form name="login" action="/assimcsp/tei/faturamento.csp" method="post">
      <input type="hidden" name="IUid" value="A001.M001.I001">
      <input type="hidden" name="evento" value="">
      <input type="text" name="login" value="">
      <input type="password" id="password" name="password" value="">
      <input type="checkbox" name="dental" id="checkboxG6">
      <input type="hidden" name="enviar" value="S">
      <input type="submit" name="Entrar" id="Entrar" value="Entrar">
    </form>`;

  it('extrai action e campos (name -> value), incluindo hidden', () => {
    const f = parseForm(html, 'login')!;
    expect(f).not.toBeNull();
    expect(f.action).toBe('/assimcsp/tei/faturamento.csp');
    expect(f.fields.IUid).toBe('A001.M001.I001');
    expect(f.fields.enviar).toBe('S');
    expect(f.fields.evento).toBe('');
    expect(f.fields.login).toBe('');
  });

  it('checkbox nao-marcado NAO entra nos campos', () => {
    const f = parseForm(html, 'login')!;
    expect(f.fields.dental).toBeUndefined();
  });

  it('acha form com nome contendo pontos', () => {
    const h = `<form name="atalho.A002.M001.I001" action="/x.csp" method="post">
      <input type="hidden" name="IUid" value="A002.M001.I001">
      <input type="hidden" name="evento" value="">
      <input type="hidden" name="abre" value="1">
      <input type="hidden" name="fecha" value="0"></form>`;
    const f = parseForm(h, 'atalho.A002.M001.I001')!;
    expect(f.fields.abre).toBe('1');
    expect(f.fields.fecha).toBe('0');
  });

  it('retorna null se o form nao existe', () => {
    expect(parseForm(html, 'inexistente')).toBeNull();
  });

  it('casa form com nome e atributos SEM aspas (formato real da ASSIM)', () => {
    // O portal usa: <form name=login action="faturamento.csp" method=post>
    const h = `<form name=login action="faturamento.csp" method=post>
      <input type=hidden name=IUid value="A001.M001.I001">
      <input type=hidden name=evento value="">
      <input type=hidden name=enviar value=S>
    </form>`;
    const f = parseForm(h, 'login')!;
    expect(f).not.toBeNull();
    expect(f.action).toBe('faturamento.csp');
    expect(f.fields.IUid).toBe('A001.M001.I001');
    expect(f.fields.enviar).toBe('S');
  });
});

describe('extractAnaliseTokens', () => {
  const js = `
    function retornaDemonstrativoAnaliseConta(cred,protocolo){
      if(!isNaN(protocolo)){ st=cspHttpServerMethod('TOKEN_ITEM_128',cred,protocolo); }
    }
    $(document).ready(function(){
      $('#btBscAlCt').click(function(){
        hospital=document.getElementById('selHospital').value;
        data=document.getElementById('anoMes').value;
        lista=cspHttpServerMethod('TOKEN_LIST_108',hospital,data);
      });
    });`;

  it('raspa itemToken e listToken corretos', () => {
    const { itemToken, listToken } = extractAnaliseTokens(js);
    expect(itemToken).toBe('TOKEN_ITEM_128');
    expect(listToken).toBe('TOKEN_LIST_108');
  });
});

describe('extractBrokerReturn', () => {
  it('extrai o valor apos a linha #OK (envelope real do Cache)', () => {
    // envelope real: header \r\n #R \r\n (vazia) \r\n #OK \r\n VALOR \r\n
    const dados = '000007242606#guiaResumoInternacao#JE52635#p#202606##12869#15179';
    const env = `00a002030000G0u8TOKEN\r\n#R\r\n\r\n#OK\r\n${dados}\r\n`;
    expect(extractBrokerReturn(env)).toBe(dados);
  });

  it('extrai o caminho do ZIP (status^path)', () => {
    const val = '00|Demonstrativo Disponivel.^tissdmr/analiseconta/DMR_20346_x_12869.zip';
    const env = `0080...\r\n#R\r\n\r\n#OK\r\n${val}\r\n`;
    expect(extractBrokerReturn(env)).toBe(val);
  });
});

describe('parseAnaliseList', () => {
  const raw =
    '000007242606#guiaResumoInternacao#JE52635#p#202606##12869#15179^' +
    '000007452606#guiaResumoInternacao#JE52635#p#202606##12902#15178^';

  it('parseia linhas em protocolo/lote (formato real do broker)', () => {
    const linhas = parseAnaliseList(raw);
    expect(linhas).toHaveLength(2);
    expect(linhas[0].protocolo).toBe('000007242606');
    expect(linhas[0].lote).toBe('12869');
    expect(linhas[0].anoMes).toBe('202606');
    expect(linhas[0].numeroDemonstrativo).toBe('JE52635');
    expect(linhas[1].protocolo).toBe('000007452606');
    expect(linhas[1].lote).toBe('12902');
  });

  it('mes vazio -> lista vazia', () => {
    expect(parseAnaliseList('')).toHaveLength(0);
  });
});
