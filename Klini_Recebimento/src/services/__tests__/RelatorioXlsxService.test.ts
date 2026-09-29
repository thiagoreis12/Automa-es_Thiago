import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import ExcelJS from 'exceljs';
import { RelatorioXlsxService } from '../RelatorioXlsxService.js';

// ---------------------------------------------------------------------------------------------
// Fixtures: XML minimos, escritos a mao para exercitar as armadilhas reais do acervo do Klini.
// ---------------------------------------------------------------------------------------------

/** Analise COM prefixo `ans:`. A 2a guia nao tem `numeroGuiaPrestador` (existe no acervo: 6 casos). */
const ANALISE_COM_NS = `<?xml version="1.0" encoding="ISO-8859-1"?>
<ans:mensagemTISS xmlns:ans="http://www.ans.gov.br/padroes/tiss/schemas">
<ans:demonstrativoAnaliseConta>
<ans:cabecalhoDemonstrativo><ans:numeroDemonstrativo>116282</ans:numeroDemonstrativo></ans:cabecalhoDemonstrativo>
<ans:dadosConta><ans:dadosProtocolo>
<ans:numeroLotePrestador>13536</ans:numeroLotePrestador>
<ans:numeroProtocolo>210782</ans:numeroProtocolo>
<ans:dataProtocolo>2026-07-10</ans:dataProtocolo>
<ans:situacaoProtocolo>3</ans:situacaoProtocolo>
<ans:relacaoGuias>
<ans:numeroGuiaPrestador>4163383</ans:numeroGuiaPrestador>
<ans:numeroGuiaOperadora>4163383</ans:numeroGuiaOperadora>
<ans:numeroCarteira>5712000060006500</ans:numeroCarteira>
<ans:situacaoGuia>3</ans:situacaoGuia>
<ans:detalhesGuia><ans:valorInformado>10.00</ans:valorInformado></ans:detalhesGuia>
<ans:valorInformadoGuia>512.02</ans:valorInformadoGuia>
<ans:valorProcessadoGuia>512.02</ans:valorProcessadoGuia>
<ans:valorLiberadoGuia>500.00</ans:valorLiberadoGuia>
<ans:valorGlosaGuia>12.02</ans:valorGlosaGuia>
</ans:relacaoGuias>
<ans:relacaoGuias>
<ans:numeroCarteira>9999000060006500</ans:numeroCarteira>
<ans:situacaoGuia>3</ans:situacaoGuia>
<ans:valorInformadoGuia>100.01</ans:valorInformadoGuia>
<ans:valorProcessadoGuia>100.01</ans:valorProcessadoGuia>
<ans:valorLiberadoGuia>100.01</ans:valorLiberadoGuia>
<ans:valorGlosaGuia>0.00</ans:valorGlosaGuia>
</ans:relacaoGuias>
<ans:relacaoGuias>
<ans:numeroGuiaPrestador>4164107</ans:numeroGuiaPrestador>
<ans:numeroGuiaOperadora>4164107</ans:numeroGuiaOperadora>
<ans:numeroCarteira>1140500022701810</ans:numeroCarteira>
<ans:situacaoGuia>3</ans:situacaoGuia>
<ans:valorInformadoGuia>200.02</ans:valorInformadoGuia>
<ans:valorProcessadoGuia>200.02</ans:valorProcessadoGuia>
<ans:valorLiberadoGuia>200.02</ans:valorLiberadoGuia>
<ans:valorGlosaGuia>0.00</ans:valorGlosaGuia>
</ans:relacaoGuias>
<ans:valorInformadoProtocolo>812.05</ans:valorInformadoProtocolo>
</ans:dadosProtocolo></ans:dadosConta>
<ans:valorInformadoGeral>812.05</ans:valorInformadoGeral>
<ans:valorProcessadoGeral>812.05</ans:valorProcessadoGeral>
<ans:valorLiberadoGeral>800.03</ans:valorLiberadoGeral>
<ans:valorGlosaGeral>12.02</ans:valorGlosaGeral>
</ans:demonstrativoAnaliseConta>
</ans:mensagemTISS>`;

/** Analise SEM prefixo de namespace, lote 0 (guia liberada sem lote) e SEM `valorGlosaGuia`. */
const ANALISE_SEM_NS = `<?xml version="1.0" encoding="ISO-8859-1"?>
<mensagemTISS>
<demonstrativoAnaliseConta>
<cabecalhoDemonstrativo><numeroDemonstrativo>116999</numeroDemonstrativo></cabecalhoDemonstrativo>
<dadosConta><dadosProtocolo>
<numeroLotePrestador>0</numeroLotePrestador>
<numeroProtocolo>212016</numeroProtocolo>
<dataProtocolo>2026-07-20</dataProtocolo>
<situacaoProtocolo>3</situacaoProtocolo>
<relacaoGuias>
<numeroGuiaPrestador>9000001</numeroGuiaPrestador>
<numeroCarteira>1</numeroCarteira>
<situacaoGuia>3</situacaoGuia>
<valorInformadoGuia>7650.00</valorInformadoGuia>
<valorProcessadoGuia>6739.20</valorProcessadoGuia>
<valorLiberadoGuia>7600.00</valorLiberadoGuia>
</relacaoGuias>
</dadosProtocolo></dadosConta>
<valorInformadoGeral>7650.00</valorInformadoGeral>
<valorProcessadoGeral>6739.20</valorProcessadoGeral>
<valorLiberadoGeral>7600.00</valorLiberadoGeral>
<valorGlosaGeral>50.00</valorGlosaGeral>
</demonstrativoAnaliseConta>
</mensagemTISS>`;

/**
 * Pagamento com DOIS protocolos no mesmo `pagamentosPorData` (7 casos no acervo) e NENHUM
 * `valorInformadoGuia` — que e como todos os 5.740 do acervo vem.
 */
const PAGAMENTO = `<?xml version="1.0" encoding="ISO-8859-1"?>
<ans:mensagemTISS xmlns:ans="http://www.ans.gov.br/padroes/tiss/schemas">
<ans:demonstrativoPagamento>
<ans:cabecalhoDemonstrativo><ans:numeroDemonstrativo>118826</ans:numeroDemonstrativo></ans:cabecalhoDemonstrativo>
<ans:pagamentos><ans:pagamentosPorData>
<ans:dadosPagamento><ans:dataPagamento>2026-09-24</ans:dataPagamento></ans:dadosPagamento>
<ans:dadosResumo>
<ans:relacaoProtocolos>
<ans:dataProtocolo>2026-07-10</ans:dataProtocolo>
<ans:numeroProtocolo>210782</ans:numeroProtocolo>
<ans:numeroLote>13536</ans:numeroLote>
<ans:valorInformado>812.05</ans:valorInformado>
<ans:valorProcessado>900.00</ans:valorProcessado>
<ans:valorLiberado>800.03</ans:valorLiberado>
<ans:valorGlosa>12.02</ans:valorGlosa>
<ans:guiasDoLote>
<ans:numeroGuiaPrestador>4180496</ans:numeroGuiaPrestador>
<ans:numeroGuiaOperadora>4180496</ans:numeroGuiaOperadora>
<ans:tipoPagamento>1</ans:tipoPagamento>
<ans:valorProcessadoGuia>512.02</ans:valorProcessadoGuia>
<ans:valorLiberadoGuia>500.00</ans:valorLiberadoGuia>
<ans:valorGlosaGuia>12.02</ans:valorGlosaGuia>
</ans:guiasDoLote>
<ans:guiasDoLote>
<ans:numeroGuiaPrestador>4184102</ans:numeroGuiaPrestador>
<ans:numeroGuiaOperadora>4184102</ans:numeroGuiaOperadora>
<ans:tipoPagamento>1</ans:tipoPagamento>
<ans:valorProcessadoGuia>300.01</ans:valorProcessadoGuia>
<ans:valorLiberadoGuia>300.01</ans:valorLiberadoGuia>
<ans:valorGlosaGuia>0.00</ans:valorGlosaGuia>
</ans:guiasDoLote>
</ans:relacaoProtocolos>
<ans:relacaoProtocolos>
<ans:dataProtocolo>2026-07-11</ans:dataProtocolo>
<ans:numeroProtocolo>210999</ans:numeroProtocolo>
<ans:numeroLote>13600</ans:numeroLote>
<ans:valorInformado>100.01</ans:valorInformado>
<ans:valorProcessado>100.01</ans:valorProcessado>
<ans:valorLiberado>100.01</ans:valorLiberado>
<ans:valorGlosa>0.00</ans:valorGlosa>
<ans:guiasDoLote>
<ans:numeroGuiaPrestador>4190000</ans:numeroGuiaPrestador>
<ans:numeroGuiaOperadora>4190000</ans:numeroGuiaOperadora>
<ans:tipoPagamento>1</ans:tipoPagamento>
<ans:valorProcessadoGuia>100.01</ans:valorProcessadoGuia>
<ans:valorLiberadoGuia>100.01</ans:valorLiberadoGuia>
<ans:valorGlosaGuia>0.00</ans:valorGlosaGuia>
</ans:guiasDoLote>
</ans:relacaoProtocolos>
</ans:dadosResumo>
</ans:pagamentosPorData></ans:pagamentos>
<ans:totaisDemonstrativo><ans:totaisBrutosDemonstrativo>
<ans:valorInformadoBruto>912.06</ans:valorInformadoBruto>
<ans:valorProcessadoBruto>1000.01</ans:valorProcessadoBruto>
<ans:valorLiberadoBruto>900.04</ans:valorLiberadoBruto>
<ans:valorGlosaBruto>12.02</ans:valorGlosaBruto>
</ans:totaisBrutosDemonstrativo></ans:totaisDemonstrativo>
</ans:demonstrativoPagamento>
</ans:mensagemTISS>`;

const PRESTADOR = 'Clinica De Teste Ltda';
let base: string;

beforeAll(() => {
  base = mkdtempSync(path.join(tmpdir(), 'klini-xlsx-'));
  const dir = path.join(base, '07-2026', PRESTADOR);
  mkdirSync(path.join(dir, 'analise-xml'), { recursive: true });
  mkdirSync(path.join(dir, 'pagamento-xml'), { recursive: true });
  // gravados em latin1, como o bot grava
  writeFileSync(path.join(dir, 'analise-xml', '13536-210782.xml'), ANALISE_COM_NS, 'latin1');
  writeFileSync(path.join(dir, 'analise-xml', 'sem-lote-212016.xml'), ANALISE_SEM_NS, 'latin1');
  writeFileSync(path.join(dir, 'pagamento-xml', '13536-210782.xml'), PAGAMENTO, 'latin1');
});

afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('RelatorioXlsxService — leitura da analise', () => {
  it('soma no nivel da guia e bate com o valorInformadoGeral declarado', () => {
    const r = new RelatorioXlsxService(base).lerAnalise('07-2026', PRESTADOR);
    const soma = (f: (l: (typeof r.linhas)[0]) => number) =>
      Math.round(r.linhas.reduce((a, l) => a + f(l) * 100, 0)) / 100;
    expect(r.arquivos).toBe(2);
    expect(r.linhas).toHaveLength(4); // 3 guias + 1 guia sem lote
    expect(soma((l) => l.informado)).toBe(r.declarado.informado);
    expect(soma((l) => l.processado)).toBe(r.declarado.processado);
    expect(soma((l) => l.liberado)).toBe(r.declarado.liberado);
    expect(soma((l) => l.glosa)).toBe(r.declarado.glosa);
    expect(r.declarado.informado).toBe(8462.05); // 812,05 + 7.650,00
  });

  it('guia SEM numeroGuiaPrestador nao desloca o numero das guias seguintes', () => {
    const { linhas } = new RelatorioXlsxService(base).lerAnalise('07-2026', PRESTADOR);
    const doLote = linhas.filter((l) => l.protocolo === '210782');
    expect(doLote.map((l) => l.guiaPrestador)).toEqual(['4163383', '', '4164107']);
    // a guia sem numero continua com o SEU proprio valor, nao com o da vizinha
    expect(doLote[1].informado).toBe(100.01);
    expect(doLote[2].informado).toBe(200.02);
  });

  it('le XML sem o prefixo ans: e marca a guia sem lote', () => {
    const { linhas } = new RelatorioXlsxService(base).lerAnalise('07-2026', PRESTADOR);
    const sl = linhas.filter((l) => l.semLote);
    expect(sl).toHaveLength(1);
    expect(sl[0].lote).toBe('sem-lote');
    expect(sl[0].protocolo).toBe('212016');
    expect(sl[0].guiaPrestador).toBe('9000001'); // veio de um XML sem namespace
  });

  it('valorGlosaGuia ausente vira informado - liberado (e nao 0,00)', () => {
    const { linhas, declarado } = new RelatorioXlsxService(base).lerAnalise('07-2026', PRESTADOR);
    const sl = linhas.find((l) => l.semLote)!;
    expect(sl.glosa).toBe(50); // 7650,00 - 7600,00
    expect(declarado.glosa).toBe(62.02); // e o total continua batendo com o declarado
  });

  it('nao usa o valorInformado de PROCEDIMENTO no lugar do da guia', () => {
    const { linhas } = new RelatorioXlsxService(base).lerAnalise('07-2026', PRESTADOR);
    // o 1o detalhesGuia declara 10.00; a guia declara 512.02
    expect(linhas[0].informado).toBe(512.02);
  });
});

describe('RelatorioXlsxService — leitura do pagamento', () => {
  it('uma linha por guia, com o informado do protocolo uma unica vez', () => {
    const { linhas } = new RelatorioXlsxService(base).lerPagamento('07-2026', PRESTADOR);
    expect(linhas).toHaveLength(3); // 2 guias do 1o protocolo + 1 do 2o
    expect(linhas.map((l) => l.informadoProt)).toEqual([812.05, null, 100.01]);
    expect(linhas.map((l) => l.protocolo)).toEqual(['210782', '210782', '210999']);
    expect(linhas.every((l) => l.dataPagamento === '2026-09-24')).toBe(true);
  });

  it('a soma do informado do protocolo bate com o valorInformadoBruto declarado', () => {
    const { linhas, declarado } = new RelatorioXlsxService(base).lerPagamento('07-2026', PRESTADOR);
    const soma = (f: (l: (typeof linhas)[0]) => number | null) =>
      Math.round(linhas.reduce((a, l) => a + (f(l) ?? 0) * 100, 0)) / 100;
    expect(soma((l) => l.informadoProt)).toBe(declarado.informado);
    expect(soma((l) => l.processadoProt)).toBe(declarado.processado);
    expect(soma((l) => l.liberadoProt)).toBe(declarado.liberado);
    expect(soma((l) => l.glosaProt)).toBe(declarado.glosa);
    expect(declarado.informado).toBe(912.06);
  });

  it('o nivel da GUIA continua disponivel e e diferente do nivel do protocolo', () => {
    const { linhas, declarado } = new RelatorioXlsxService(base).lerPagamento('07-2026', PRESTADOR);
    const somaGuia = Math.round(linhas.reduce((a, l) => a + l.processadoGuia * 100, 0)) / 100;
    expect(somaGuia).toBe(912.04);
    expect(somaGuia).not.toBe(declarado.processado); // e por isso que o total usa o protocolo
  });
});

describe('RelatorioXlsxService — geracao do arquivo', () => {
  it('gera um xlsx por competencia, com as 3 abas e o TOTAL batendo com o declarado', async () => {
    const svc = new RelatorioXlsxService(base);
    expect(svc.competencias()).toEqual(['07-2026']);
    const gerados = await svc.gerar();
    expect(gerados).toHaveLength(1); // 1 competencia: sem consolidado
    expect(existsSync(gerados[0])).toBe(true);

    // Rele o arquivo GRAVADO, nao a estrutura em memoria: o que importa e o que chega no Excel.
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(gerados[0]);
    expect(wb.worksheets.map((w) => w.name))
      .toEqual(['Analise de Conta', 'Demonstrativo Pagamento', 'Resumo']);

    // Analise: 1 cabecalho + 4 guias + 1 linha em branco + TOTAL = 7 linhas.
    const an = wb.getWorksheet('Analise de Conta')!;
    expect(an.getCell('A1').value).toBe('Competência');
    expect(an.getCell('A1').font?.bold).toBe(true);
    expect(an.getCell('A7').value).toBe('TOTAL (4 linhas)');
    expect(an.getCell('M7').value).toBe(8462.05); // = valorInformadoGeral somado
    expect(an.getColumn(13).numFmt).toBe('#,##0.00');

    // Pagamento: 1 cabecalho + 3 guias + branco + TOTAL = 6 linhas; K = informado do protocolo.
    const pg = wb.getWorksheet('Demonstrativo Pagamento')!;
    expect(pg.getCell('K1').value).toBe('Valor Informado (protocolo)');
    expect(pg.getCell('K6').value).toBe(912.06); // = valorInformadoBruto
    // o informado do protocolo aparece UMA vez por protocolo, nao repetido por guia
    expect(pg.getCell('K3').value).toBeNull();

    const re = wb.getWorksheet('Resumo')!;
    expect(re.getCell('C2').value).toBe('Análise de Conta');
    expect(re.getCell('N2').value).toBe(0); // coluna "Diferença": somado - declarado
    expect(re.getCell('N3').value).toBe(0);
  });

  it('competencia inexistente nao gera arquivo nenhum', async () => {
    expect(await new RelatorioXlsxService(base).gerar(['01-1999'])).toEqual([]);
  });
});
