import { existsSync, mkdirSync, readFileSync, readdirSync } from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { SEM_LOTE, normalizarLote } from './downloads.js';

/** Uma linha da aba "Analise de Conta": 1 GUIA (`relacaoGuias`). */
export interface LinhaAnalise {
  competencia: string; prestador: string; demonstrativo: string;
  protocolo: string; lote: string; semLote: boolean;
  dataProtocolo: string; situacaoProtocolo: string;
  guiaPrestador: string; guiaOperadora: string; carteira: string; situacaoGuia: string;
  informado: number; processado: number; liberado: number; glosa: number;
  arquivo: string;
}

/**
 * Uma linha da aba "Demonstrativo Pagamento": 1 GUIA (`guiasDoLote`).
 *
 * Tem DOIS niveis de valor de proposito — ver `lerPagamento`. Os campos `*Prot` so vem preenchidos
 * na PRIMEIRA guia de cada protocolo; nas demais ficam em branco, para que somar a coluna de uma
 * ponta a outra de o total do protocolo uma unica vez.
 */
export interface LinhaPagamento {
  competencia: string; prestador: string; demonstrativo: string; dataPagamento: string;
  protocolo: string; lote: string; dataProtocolo: string;
  guiaPrestador: string; guiaOperadora: string; tipoPagamento: string;
  informadoProt: number | null; processadoProt: number | null;
  liberadoProt: number | null; glosaProt: number | null;
  processadoGuia: number; liberadoGuia: number; glosaGuia: number;
  arquivo: string;
}

/** Totais que o PROPRIO XML declara no rodape — a referencia contra a qual o relatorio se confere. */
interface Declarado { informado: number; processado: number; liberado: number; glosa: number; }

/** Conteudo de uma celula. `null` sai como celula vazia (usado nos valores de protocolo repetidos). */
type Celula = string | number | null;

// --------------------------------------------------------------------------------------------
// Leitura do XML
// --------------------------------------------------------------------------------------------

/**
 * Conteudo de cada ocorrencia de `<tag>...</tag>`, COM ou SEM o prefixo `ans:`.
 *
 * Trabalhar por BLOCO, e nao por posicao (o que os bots do Bradesco e da Cassi fazem: ler todos os
 * `valorInformadoGuia` num vetor, todos os `numeroGuiaPrestador` noutro e casar pelo indice), e
 * obrigatorio aqui: medido nos 8 meses em disco, 6 guias de analise NAO trazem
 * `numeroGuiaPrestador`. Por posicao, essas 6 ausencias deslocariam o numero da guia de TODAS as
 * guias seguintes do arquivo — cada linha com o valor de uma guia e o numero de outra, sem erro
 * nenhum aparecendo. Por bloco, a guia sem numero sai com o numero em branco e ponto final.
 */
const blocos = (xml: string, tag: string): string[] =>
  [...xml.matchAll(new RegExp(`<(?:ans:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:ans:)?${tag}>`, 'g'))].map((m) => m[1]);

/** Texto da 1a ocorrencia da tag. `''` quando a tag nao existe. */
const txt = (xml: string, tag: string): string =>
  (xml.match(new RegExp(`<(?:ans:)?${tag}>([^<]*)</(?:ans:)?${tag}>`)) || [])[1] ?? '';

/** Valor numerico da 1a ocorrencia da tag. Tag ausente ou nao-numerica vale 0. */
const num = (xml: string, tag: string): number => {
  const n = parseFloat(txt(xml, tag).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

/** A tag existe no bloco? (diferente de "existe e vale zero") */
const tem = (xml: string, tag: string): boolean =>
  new RegExp(`<(?:ans:)?${tag}>`).test(xml);

/**
 * Soma em CENTAVOS INTEIROS e so entao volta para reais.
 *
 * Somar 5.579 floats direto acumula residuo binario e produz 735.586,0499999999 onde o XML declara
 * 735.586,05 — o relatorio ficaria "quase" batendo, que e o pior lugar para ficar quando o criterio
 * e bater ao centavo. (O proprio Excel, somando a coluna, mostra o residuo; esta soma nao.)
 */
const somar = <T>(linhas: T[], pega: (l: T) => number | null | undefined): number =>
  linhas.reduce((acc, l) => acc + Math.round((pega(l) ?? 0) * 100), 0) / 100;

const listarXml = (d: string): string[] =>
  (existsSync(d) ? readdirSync(d) : []).filter((f) => f.toLowerCase().endsWith('.xml')).sort();

// --------------------------------------------------------------------------------------------

/**
 * Relatorio XLSX do Klini a partir dos XML ja baixados — le o DISCO, nunca o portal.
 *
 * Mesmo formato dos bots do Bradesco e da Cassi (3 abas: Analise de Conta, Demonstrativo
 * Pagamento, Resumo), sobre a estrutura daqui: `downloads/<MM-AAAA>/<Prestador>/`.
 *
 * Usa **exceljs**, a mesma lib do bot da Cassi.
 *
 * NAO substitui o `resumo.csv` por prestador (`escreverResumoPrestador`): aquele continua saindo
 * igual, este e adicional.
 */
export class RelatorioXlsxService {
  constructor(private readonly baseDownloads: string = config.paths.downloads) {}

  /**
   * Pastas de competencia em downloads/, em ordem cronologica.
   *
   * Aceita `MM-AAAA` e tambem `MM-AAAA_a_MM-AAAA`: `slugCompetencia` gera a segunda forma quando o
   * bot roda com `--de/--ate` num intervalo, e restringir o padrao a `MM-AAAA` faria o relatorio
   * sair vazio justamente nas rodadas de periodo — sem erro, so sem arquivo.
   */
  competencias(): string[] {
    if (!existsSync(this.baseDownloads)) return [];
    return readdirSync(this.baseDownloads, { withFileTypes: true })
      .filter((d) => d.isDirectory() && RelatorioXlsxService.PADRAO_COMPETENCIA.test(d.name))
      .map((d) => d.name)
      .sort((a, b) => `${a.slice(3, 7)}${a.slice(0, 2)}`.localeCompare(`${b.slice(3, 7)}${b.slice(0, 2)}`));
  }

  /** `07-2026` ou `07-2026_a_08-2026` (ver `slugCompetencia` em config/periodos). */
  static readonly PADRAO_COMPETENCIA = /^\d{2}-\d{4}(_a_\d{2}-\d{4})?$/;

  private prestadores(competencia: string): string[] {
    const d = path.join(this.baseDownloads, competencia);
    if (!existsSync(d)) return [];
    return readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name).sort();
  }

  /**
   * Analise de conta: uma linha por GUIA, com os valores do NIVEL DA GUIA.
   *
   * Medido nos 8 meses em disco (5.579 guias): a soma das guias bate EXATAMENTE com o
   * `valorInformadoGeral`/`valorProcessadoGeral`/`valorLiberadoGeral`/`valorGlosaGeral` que os
   * proprios arquivos declaram. `valorGlosaGuia` existe em todas (0 ausencias), mas o fallback
   * `informado - liberado` fica — na Cassi a tag simplesmente nao existia e a glosa saia 0,00 em
   * tudo, o que parece um dado e e a ausencia dele.
   */
  lerAnalise(competencia: string, prestador: string): { linhas: LinhaAnalise[]; declarado: Declarado; arquivos: number } {
    const dir = path.join(this.baseDownloads, competencia, prestador, 'analise-xml');
    const linhas: LinhaAnalise[] = [];
    const decl: Declarado = { informado: 0, processado: 0, liberado: 0, glosa: 0 };
    const arquivos = listarXml(dir);

    for (const f of arquivos) {
      const xml = readFileSync(path.join(dir, f), 'latin1');
      for (const dem of blocos(xml, 'demonstrativoAnaliseConta')) {
        decl.informado += Math.round(num(dem, 'valorInformadoGeral') * 100);
        decl.processado += Math.round(num(dem, 'valorProcessadoGeral') * 100);
        decl.liberado += Math.round(num(dem, 'valorLiberadoGeral') * 100);
        decl.glosa += Math.round(num(dem, 'valorGlosaGeral') * 100);
      }
      const demonstrativo = txt(xml, 'numeroDemonstrativo');
      for (const prot of blocos(xml, 'dadosProtocolo')) {
        const lote = normalizarLote(txt(prot, 'numeroLotePrestador'));
        const cab = {
          competencia, prestador, demonstrativo,
          protocolo: txt(prot, 'numeroProtocolo'),
          lote, semLote: lote === SEM_LOTE,
          dataProtocolo: txt(prot, 'dataProtocolo'),
          situacaoProtocolo: txt(prot, 'situacaoProtocolo'),
        };
        for (const g of blocos(prot, 'relacaoGuias')) {
          const informado = num(g, 'valorInformadoGuia');
          const liberado = num(g, 'valorLiberadoGuia');
          linhas.push({
            ...cab,
            guiaPrestador: txt(g, 'numeroGuiaPrestador'),
            guiaOperadora: txt(g, 'numeroGuiaOperadora'),
            carteira: txt(g, 'numeroCarteira'),
            situacaoGuia: txt(g, 'situacaoGuia'),
            informado,
            processado: num(g, 'valorProcessadoGuia'),
            liberado,
            glosa: tem(g, 'valorGlosaGuia') ? num(g, 'valorGlosaGuia') : informado - liberado,
            arquivo: f,
          });
        }
      }
    }
    for (const k of ['informado', 'processado', 'liberado', 'glosa'] as const) decl[k] /= 100;
    return { linhas, declarado: decl, arquivos: arquivos.length };
  }

  /**
   * Demonstrativo de pagamento: uma linha por GUIA (`guiasDoLote`) — MAS o dinheiro vem em dois
   * niveis, e essa nao foi uma escolha de gosto.
   *
   * O que o XML tem: `guiasDoLote` traz `valorProcessadoGuia`/`valorLiberadoGuia`/`valorGlosaGuia`
   * e NAO traz valor informado — medido: 0 ocorrencias de `valorInformadoGuia` em 5.740 guias dos
   * 8 meses. O informado so existe um nivel acima, em `relacaoProtocolos`.
   *
   * Pior: somar o nivel da guia NAO reproduz o que o demonstrativo declara em
   * `totaisBrutosDemonstrativo` (medido no acervo inteiro): processado 24.761.577,77 contra
   * 42.049.307,58 declarados; liberado 4.382.220,80 contra 4.331.396,32; glosa 1.140.098,99 contra
   * 1.137.779,34. O nivel do PROTOCOLO bate ao centavo nos quatro valores. Ou seja: a guia serve
   * para saber O QUE entrou no lote, o protocolo para saber QUANTO foi pago.
   *
   * Entao a linha e por guia, e os quatro valores do protocolo saem UMA VEZ, na primeira guia
   * daquele protocolo (`null` nas demais). Assim a coluna "Valor Informado (protocolo)" somada de
   * cima a baixo da exatamente o `valorInformadoBruto` do conjunto, sem repetir e sem ratear valor
   * nenhum por guia — rateio aqui seria numero inventado.
   */
  lerPagamento(competencia: string, prestador: string): { linhas: LinhaPagamento[]; declarado: Declarado; arquivos: number } {
    const dir = path.join(this.baseDownloads, competencia, prestador, 'pagamento-xml');
    const linhas: LinhaPagamento[] = [];
    const decl: Declarado = { informado: 0, processado: 0, liberado: 0, glosa: 0 };
    const arquivos = listarXml(dir);

    for (const f of arquivos) {
      const xml = readFileSync(path.join(dir, f), 'latin1');
      for (const tb of blocos(xml, 'totaisBrutosDemonstrativo')) {
        decl.informado += Math.round(num(tb, 'valorInformadoBruto') * 100);
        decl.processado += Math.round(num(tb, 'valorProcessadoBruto') * 100);
        decl.liberado += Math.round(num(tb, 'valorLiberadoBruto') * 100);
        decl.glosa += Math.round(num(tb, 'valorGlosaBruto') * 100);
      }
      const demonstrativo = txt(xml, 'numeroDemonstrativo');
      for (const ppd of blocos(xml, 'pagamentosPorData')) {
        const dataPagamento = txt(ppd, 'dataPagamento');
        // Um `pagamentosPorData` pode ter mais de um protocolo (7 casos nos 8 meses) — por isso
        // esta iteracao, e nao uma leitura unica por arquivo.
        for (const rp of blocos(ppd, 'relacaoProtocolos')) {
          const cab = {
            competencia, prestador, demonstrativo, dataPagamento,
            protocolo: txt(rp, 'numeroProtocolo'),
            lote: normalizarLote(txt(rp, 'numeroLote')),
            dataProtocolo: txt(rp, 'dataProtocolo'),
          };
          const guias = blocos(rp, 'guiasDoLote');
          const prot = {
            informadoProt: num(rp, 'valorInformado'),
            processadoProt: num(rp, 'valorProcessado'),
            liberadoProt: num(rp, 'valorLiberado'),
            glosaProt: num(rp, 'valorGlosa'),
          };
          if (guias.length === 0) {
            // Protocolo sem nenhuma guia detalhada: nao acontece no acervo atual (medido: 0 em
            // 474), mas se acontecer o valor do protocolo NAO pode sumir do relatorio.
            linhas.push({
              ...cab, ...prot, guiaPrestador: '', guiaOperadora: '', tipoPagamento: '',
              processadoGuia: 0, liberadoGuia: 0, glosaGuia: 0, arquivo: f,
            });
            continue;
          }
          guias.forEach((g, i) => {
            linhas.push({
              ...cab,
              guiaPrestador: txt(g, 'numeroGuiaPrestador'),
              guiaOperadora: txt(g, 'numeroGuiaOperadora'),
              tipoPagamento: txt(g, 'tipoPagamento'),
              informadoProt: i === 0 ? prot.informadoProt : null,
              processadoProt: i === 0 ? prot.processadoProt : null,
              liberadoProt: i === 0 ? prot.liberadoProt : null,
              glosaProt: i === 0 ? prot.glosaProt : null,
              processadoGuia: num(g, 'valorProcessadoGuia'),
              liberadoGuia: num(g, 'valorLiberadoGuia'),
              glosaGuia: num(g, 'valorGlosaGuia'),
              arquivo: f,
            });
          });
        }
      }
    }
    for (const k of ['informado', 'processado', 'liberado', 'glosa'] as const) decl[k] /= 100;
    return { linhas, declarado: decl, arquivos: arquivos.length };
  }

  // ------------------------------------------------------------------------------------------
  // Montagem das abas (exceljs)
  // ------------------------------------------------------------------------------------------

  /**
   * Cabecalho + dados + linha em branco + TOTAL no rodape.
   *
   * ATENCAO ao usar: a linha de TOTAL fica na MESMA coluna dos valores, entao selecionar a coluna
   * inteira no Excel soma os dados MAIS o total e mostra o dobro. E proposital (o total ao pe da
   * tabela e pratico); para conferir numero, usar a aba Resumo, que nao tem rodape.
   *
   * As larguras sao aplicadas coluna a coluna (`getColumn().width`) em vez de `ws.columns = [...]`:
   * atribuir `columns` depois de a planilha ja ter linhas mexe no cabecalho, e aqui o cabecalho e
   * uma linha de dado como outra qualquer.
   */
  private montarAba(
    ws: ExcelJS.Worksheet, cabecalho: string[], larguras: number[],
    linhas: Celula[][], colunasMoeda: number[]
  ): void {
    larguras.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    ws.addRow(cabecalho).font = { bold: true };
    for (const l of linhas) ws.addRow(l);
    ws.addRow([]);

    const total: Celula[] = cabecalho.map((_, i) =>
      colunasMoeda.includes(i)
        ? somar(linhas, (l) => (typeof l[i] === 'number' ? (l[i] as number) : 0))
        : i === 0 ? `TOTAL (${linhas.length} linha${linhas.length === 1 ? '' : 's'})` : '');
    ws.addRow(total).font = { bold: true };

    for (const i of colunasMoeda) ws.getColumn(i + 1).numFmt = '#,##0.00';
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  }

  private abaAnalise(wb: ExcelJS.Workbook, linhas: LinhaAnalise[]): void {
    this.montarAba(wb.addWorksheet('Analise de Conta'),
      ['Competência', 'Prestador', 'Nº Demonstrativo', 'Nº Protocolo', 'Nº Lote', 'Sem Lote',
        'Data Protocolo', 'Situação Protocolo', 'Guia Prestador', 'Guia Operadora', 'Carteira',
        'Situação Guia', 'Valor Informado', 'Valor Processado', 'Valor Liberado', 'Valor Glosa', 'Arquivo XML'],
      [13, 46, 18, 14, 12, 10, 15, 18, 16, 16, 20, 13, 16, 16, 16, 15, 26],
      linhas.map((l) => [l.competencia, l.prestador, l.demonstrativo, l.protocolo, l.lote,
        l.semLote ? 'SIM' : '', l.dataProtocolo, l.situacaoProtocolo, l.guiaPrestador, l.guiaOperadora,
        l.carteira, l.situacaoGuia, l.informado, l.processado, l.liberado, l.glosa, l.arquivo]),
      [12, 13, 14, 15]);
  }

  private abaPagamento(wb: ExcelJS.Workbook, linhas: LinhaPagamento[]): void {
    this.montarAba(wb.addWorksheet('Demonstrativo Pagamento'),
      ['Competência', 'Prestador', 'Nº Demonstrativo', 'Data Pagamento', 'Nº Protocolo', 'Nº Lote',
        'Data Protocolo', 'Guia Prestador', 'Guia Operadora', 'Tipo Pagamento',
        'Valor Informado (protocolo)', 'Valor Processado (protocolo)', 'Valor Liberado (protocolo)',
        'Valor Glosa (protocolo)', 'Processado Guia', 'Liberado Guia', 'Glosa Guia', 'Arquivo XML'],
      [13, 46, 18, 16, 14, 12, 15, 16, 16, 15, 27, 27, 27, 24, 17, 17, 15, 26],
      linhas.map((l) => [l.competencia, l.prestador, l.demonstrativo, l.dataPagamento, l.protocolo,
        l.lote, l.dataProtocolo, l.guiaPrestador, l.guiaOperadora, l.tipoPagamento,
        l.informadoProt, l.processadoProt, l.liberadoProt, l.glosaProt,
        l.processadoGuia, l.liberadoGuia, l.glosaGuia, l.arquivo]),
      [10, 11, 12, 13, 14, 15, 16]);
  }

  /**
   * Resumo por prestador e por tipo de documento, com a CONFERENCIA embutida: ao lado do informado
   * somado linha a linha vai o que o XML declara no rodape e a diferenca. Um relatorio que so
   * mostra o proprio numero nao tem como estar errado — e por isso nunca avisa quando esta.
   *
   * Aqui NAO ha linha de TOTAL de proposito: sem ela, somar qualquer coluna no Excel da a soma de
   * verdade (nas outras duas abas o TOTAL fica na mesma coluna dos dados e dobra a selecao).
   */
  private abaResumo(wb: ExcelJS.Workbook, dados: BlocoPrestador[]): void {
    const ws = wb.addWorksheet('Resumo');
    const larguras = [13, 46, 24, 13, 12, 10, 10, 16, 16, 16, 16, 10, 20, 12, 15, 18];
    larguras.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    ws.addRow(['Competência', 'Prestador', 'Documento', 'Arquivos XML', 'Protocolos', 'Guias', 'Linhas',
      'Informado', 'Processado', 'Liberado', 'Glosa', '% Glosa',
      'Informado Declarado', 'Diferença', 'Guias sem Lote', 'Liberado sem Lote']).font = { bold: true };

    for (const d of dados) {
      const a = d.analise;
      if (a.arquivos > 0 || a.linhas.length > 0) {
        const inf = somar(a.linhas, (l) => l.informado);
        const glo = somar(a.linhas, (l) => l.glosa);
        const semLote = a.linhas.filter((l) => l.semLote);
        ws.addRow([d.competencia, d.prestador, 'Análise de Conta', a.arquivos,
          new Set(a.linhas.map((l) => l.protocolo)).size,
          new Set(a.linhas.map((l) => `${l.protocolo}|${l.guiaPrestador}`)).size,
          a.linhas.length,
          inf, somar(a.linhas, (l) => l.processado), somar(a.linhas, (l) => l.liberado), glo,
          inf > 0 ? Math.round((glo / inf) * 10000) / 100 : 0,
          a.declarado.informado, Math.round((inf - a.declarado.informado) * 100) / 100,
          semLote.length, somar(semLote, (l) => l.liberado)]);
      }
      const p = d.pagamento;
      if (p.arquivos > 0 || p.linhas.length > 0) {
        // Nivel do PROTOCOLO — o unico que reproduz o `totaisBrutosDemonstrativo` (ver lerPagamento).
        const inf = somar(p.linhas, (l) => l.informadoProt);
        const glo = somar(p.linhas, (l) => l.glosaProt);
        ws.addRow([d.competencia, d.prestador, 'Demonstrativo Pagamento', p.arquivos,
          new Set(p.linhas.map((l) => l.protocolo)).size,
          new Set(p.linhas.map((l) => `${l.protocolo}|${l.guiaPrestador}`)).size,
          p.linhas.length,
          inf, somar(p.linhas, (l) => l.processadoProt), somar(p.linhas, (l) => l.liberadoProt), glo,
          inf > 0 ? Math.round((glo / inf) * 10000) / 100 : 0,
          p.declarado.informado, Math.round((inf - p.declarado.informado) * 100) / 100,
          null, null]);
      }
    }
    for (const c of [8, 9, 10, 11, 13, 14, 16]) ws.getColumn(c).numFmt = '#,##0.00';
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  }

  // ------------------------------------------------------------------------------------------

  /**
   * Gera um XLSX por competencia (em `downloads/<MM-AAAA>/relatorio-<MM-AAAA>.xlsx`) e, quando ha
   * mais de uma, um consolidado em `downloads/relatorio-consolidado.xlsx`.
   *
   * `apenas`: restringe as competencias (o fluxo do bot passa so a que acabou de rodar). Sem ela,
   * varre tudo que estiver no disco.
   */
  async gerar(apenas?: string[]): Promise<string[]> {
    const todas = this.competencias();
    const alvo = apenas?.length ? todas.filter((c) => apenas.includes(c)) : todas;
    if (alvo.length === 0) {
      logger.warn('Relatorio XLSX: nenhuma competencia com XML em downloads/ — nada gerado.');
      return [];
    }

    const gerados: string[] = [];
    const consolidado: BlocoPrestador[] = [];

    for (const competencia of alvo) {
      const doMes: BlocoPrestador[] = [];
      for (const prestador of this.prestadores(competencia)) {
        const bloco = {
          competencia, prestador,
          analise: this.lerAnalise(competencia, prestador),
          pagamento: this.lerPagamento(competencia, prestador),
        };
        if (bloco.analise.arquivos === 0 && bloco.pagamento.arquivos === 0) continue;
        doMes.push(bloco);
      }
      if (doMes.length === 0) {
        logger.warn(`Relatorio XLSX: ${competencia} sem XML — pulada.`);
        continue;
      }
      consolidado.push(...doMes);
      gerados.push(await this.escrever(
        path.join(this.baseDownloads, competencia, `relatorio-${competencia}.xlsx`), doMes));
    }

    if (alvo.length > 1 && consolidado.length > 0) {
      gerados.push(await this.escrever(path.join(this.baseDownloads, 'relatorio-consolidado.xlsx'), consolidado));
    }
    return gerados;
  }

  private async escrever(arquivo: string, dados: BlocoPrestador[]): Promise<string> {
    const analise = dados.flatMap((d) => d.analise.linhas);
    const pagamento = dados.flatMap((d) => d.pagamento.linhas);

    const wb = new ExcelJS.Workbook();
    this.abaAnalise(wb, analise);
    this.abaPagamento(wb, pagamento);
    this.abaResumo(wb, dados);

    const dir = path.dirname(arquivo);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    await wb.xlsx.writeFile(arquivo);

    // Conferencia obrigatoria: o somado tem que ser o declarado. Se um dia divergir, o log avisa
    // no ato em vez de deixar a planilha circular com numero errado e cara de certo.
    const dif = (somado: number, decl: number) => Math.round((somado - decl) * 100) / 100;
    const difA = dif(somar(analise, (l) => l.informado), somar(dados, (d) => d.analise.declarado.informado));
    const difP = dif(somar(pagamento, (l) => l.informadoProt), somar(dados, (d) => d.pagamento.declarado.informado));
    if (difA !== 0 || difP !== 0) {
      logger.error(`Relatorio ${path.basename(arquivo)}: INFORMADO NAO BATE com o declarado no XML ` +
        `(analise ${difA.toFixed(2)}, pagamento ${difP.toFixed(2)}) — nao use este numero.`);
    }
    logger.info(`Relatorio: ${arquivo} (${analise.length} guia(s) de analise, ${pagamento.length} de pagamento` +
      `${difA === 0 && difP === 0 ? ', informado confere com o XML' : ''})`);
    return arquivo;
  }
}

/** O que foi lido de UM prestador numa competencia — a unidade que alimenta as tres abas. */
interface BlocoPrestador {
  competencia: string;
  prestador: string;
  analise: { linhas: LinhaAnalise[]; declarado: Declarado; arquivos: number };
  pagamento: { linhas: LinhaPagamento[]; declarado: Declarado; arquivos: number };
}
