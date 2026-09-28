import { writeFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import type { LinhaAnalise, LinhaPagamento } from './HtmlParser.js';

export interface Falha { acesso: string; prestador: string; tipo: 'analise' | 'pagamento' | 'pdf'; motivo: string; }
const esc = (s: string) => (s ?? '').replace(/[;\r\n]+/g, ' ').trim();
function escrever(destDir: string, nome: string, header: string, linhas: string[]): string {
  if (!existsSync(destDir)) mkdirSync(destDir, { recursive: true });
  const file = path.join(destDir, nome);
  writeFileSync(file, [header, ...linhas].join('\r\n') + '\r\n', 'latin1');
  return file;
}
export function escreverCsvAnalise(linhas: LinhaAnalise[], destDir: string): string {
  return escrever(destDir, 'analise.csv', 'lote;protocolo;mesComp;tipoGuia;vlApresentado;vlLiberado;status',
    linhas.map(l => [l.lote,l.protocolo,l.mesComp,l.tipoGuia,l.vlApresentado,l.vlLiberado,l.status].map(esc).join(';')));
}
export function escreverCsvPagamento(linhas: LinhaPagamento[], destDir: string): string {
  return escrever(destDir, 'pagamento.csv', 'lote;competencia;periodo;titulo;dtVencimento;vlLiquido',
    linhas.map(l => [l.lote,l.competencia,l.periodo,l.titulo,l.dtVencimento,l.vlLiquido].map(esc).join(';')));
}
export function escreverRelatorioFalhas(falhas: Falha[], destDir: string): string {
  return escrever(destDir, 'relatorio-falhas.csv', 'acesso;prestador;tipo;motivo',
    falhas.map(f => [f.acesso,f.prestador,f.tipo,f.motivo].map(esc).join(';')));
}

export interface ResultadoXml { gravados: number; protocolos: string[]; divergentes: string[]; ignorados: string[]; }

/**
 * Extrai os XML do ZIP de "Baixar Selecionados" (um por protocolo, `demonst_analise_prot_<n>.xml`)
 * para `destDir`, renomeando com `nomeArq(protocolo)`.
 *
 * CONFERE o `<ans:numeroProtocolo>` de DENTRO do XML contra o protocolo do nome da entrada — e a
 * entrada so e gravada se bater. Essa guarda existe porque o mesmo portal ja entregou PDF de outro
 * protocolo com 200 e conteudo valido (ver baixarTelaComRetry em index.ts): nome certo e conteudo
 * trocado nao da erro em lugar nenhum, entao a unica defesa e olhar dentro do arquivo.
 */
export const SEM_LOTE = 'sem-lote';

/**
 * Normaliza o lote de uma guia. O portal representa "ainda nao amarrada a um lote" de duas formas
 * equivalentes — coluna "Lote" VAZIA na tela e `<ans:numeroLotePrestador>0</...>` no XML — e nao
 * existe lote 0 (confirmado pelo usuario, 2026-09-22). As duas viram SEM_LOTE.
 */
export function normalizarLote(v: string | undefined): string {
  const t = (v ?? '').trim();
  return t === '' || t === '0' ? SEM_LOTE : t;
}

export function extrairXmlAnalise(
  zip: Buffer, destDir: string, nomeArq: (p: string) => string, loteEsperado?: (p: string) => string
): ResultadoXml {
  const entradas = new AdmZip(zip).getEntries();
  const r: ResultadoXml = { gravados: 0, protocolos: [], divergentes: [], ignorados: [] };
  for (const e of entradas) {
    const m = e.entryName.match(/prot_(\d+)\.xml$/i);
    if (!m) { r.ignorados.push(e.entryName); continue; }
    const proto = m[1];
    const xml = e.getData().toString('latin1');
    const dentro = (xml.match(/<ans:numeroProtocolo>([^<]*)<\/ans:numeroProtocolo>/) || [])[1];
    if (dentro !== undefined && dentro.trim() !== proto) { r.divergentes.push(`${e.entryName} -> numeroProtocolo=${dentro.trim()}`); continue; }
    // o lote tambem esta no XML — no demonstrativo de ANALISE a tag e `numeroLotePrestador`
    // (no de pagamento e `numeroLote`). Confere contra a coluna "Lote" da tela, que e de onde sai
    // o nome do arquivo: se as duas fontes discordarem, o nome estaria mentindo sobre o lote.
    if (loteEsperado) {
      const noXml = normalizarLote((xml.match(/<ans:numeroLotePrestador>([^<]*)<\/ans:numeroLotePrestador>/) || [])[1]);
      const naTela = normalizarLote(loteEsperado(proto));
      if (noXml !== naTela) { r.divergentes.push(`${e.entryName} -> lote ${noXml} no XML, ${naTela} na tela`); continue; }
    }
    if (!existsSync(destDir)) mkdirSync(destDir, { recursive: true });
    writeFileSync(path.join(destDir, `${nomeArq(proto)}.xml`), xml, 'latin1');
    r.gravados++; r.protocolos.push(proto);
  }
  return r;
}

export interface ResultadoXmlPag { gravados: number; protocolos: string[]; vazios: string[]; divergentes: string[]; arquivos: string[]; colisoes: string[]; }

/**
 * Quem ja gravou cada nome nesta passada. Como o nome do XML de pagamento nao carrega mais o
 * demonstrativo, dois demonstrativos com o mesmo protocolo produziriam o mesmo arquivo; com isto a
 * segunda gravacao e RECUSADA antes do writeFileSync, em vez de apagar a primeira e so avisar.
 */
export interface DonoDoArquivo { demonstrativo: string; porArquivo: Map<string, string>; }

/**
 * Extrai o XML de PAGAMENTO de um protocolo (ZIP de 1 entrada, `demonst_pagamento_prot_<n>.xml`).
 *
 * Trata o caso do RECURSO DE GLOSA: esse lote passa pelo mesmo ieTipoDemonstrativo=7 (nao existe
 * um tipo proprio) e o servidor devolve o envelope TISS SEM NADA DENTRO — medido no lote 25723,
 * 07/2026: os 13 protocolos vieram com 2.961 bytes cada, todos identicos, valor*Bruto e
 * valorLiberadoDemonstrativo em 0.00, zero guias e SEM <ans:numeroProtocolo>, enquanto o PDF do
 * mesmo lote traz os valores protocolo a protocolo. Um XML assim nao e gravado: ele passaria por
 * arquivo valido e zeraria a conta de quem somasse.
 *
 * `<ans:numeroProtocolo>` e o corte: presente nos XML com dados, ausente nos vazios. Nao uso
 * "valores zerados" porque protocolo encerrado sem pagamento tem liberado 0,00 legitimamente.
 */
export function extrairXmlPagamento(
  zip: Buffer, destDir: string, esperado: string, dono?: DonoDoArquivo
): ResultadoXmlPag {
  const entradas = new AdmZip(zip).getEntries();
  const r: ResultadoXmlPag = { gravados: 0, protocolos: [], vazios: [], divergentes: [], arquivos: [], colisoes: [] };
  for (const e of entradas) {
    const proto = (e.entryName.match(/prot_(\d+)\.xml$/i) || [])[1] ?? esperado;
    const xml = e.getData().toString('latin1');
    const dentro = (xml.match(/<ans:numeroProtocolo>([^<]*)<\/ans:numeroProtocolo>/) || [])[1];
    if (dentro === undefined) { r.vazios.push(proto); continue; }
    if (dentro.trim() !== proto) { r.divergentes.push(`${e.entryName} -> numeroProtocolo=${dentro.trim()}`); continue; }
    // O LOTE sai do proprio XML (`numeroLote`), nunca do nrSeqLote do demonstrativo. Sao numeros
    // diferentes: 26243 e o DEMONSTRATIVO de pagamento e agrupa varias guias — nos 53 protocolos
    // dele havia 53 numeroLote distintos, e todos batiam com o lote que a analise da para o mesmo
    // protocolo. Nomear pelo 26243 chamava de "lote" o que nao era, e quebrava o par com
    // analise-xml/, onde o mesmo protocolo aparece como <lote>-<protocolo>.
    const lote = normalizarLote((xml.match(/<ans:numeroLote>([^<]*)<\/ans:numeroLote>/) || [])[1]);
    const nome = `${lote}-${proto}`;
    const anterior = dono?.porArquivo.get(nome);
    if (dono && anterior && anterior !== dono.demonstrativo) {
      // recusa ANTES de escrever: o arquivo do demonstrativo anterior fica intacto
      r.colisoes.push(`${nome}.xml ja veio do demonstrativo ${anterior}; ${dono.demonstrativo} nao gravou`);
      continue;
    }
    if (!existsSync(destDir)) mkdirSync(destDir, { recursive: true });
    writeFileSync(path.join(destDir, `${nome}.xml`), xml, 'latin1');
    dono?.porArquivo.set(nome, dono.demonstrativo);
    r.gravados++; r.protocolos.push(proto); r.arquivos.push(nome);
  }
  return r;
}

const brl = (v: number) => v.toFixed(2).replace('.', ',');
const tagXml = (x: string, t: string): string | undefined =>
  (x.match(new RegExp(`<ans:${t}>([^<]*)</ans:${t}>`)) || [])[1];
const numXml = (x: string, t: string): number => parseFloat(tagXml(x, t) ?? '0') || 0;
const listar = (d: string): string[] => (existsSync(d) ? readdirSync(d) : []);

/**
 * `resumo.csv` na pasta da clinica, com o que ela trouxe naquela competencia.
 *
 * Lido do DISCO, nao dos contadores em memoria: o resumo tem que descrever o que ficou gravado.
 * Contador de loop mente quando um arquivo e descartado por uma guarda (XML vazio, protocolo que
 * nao confere) — e foi exatamente um numero que "batia" sem o conteudo bater que escondeu os PDFs
 * trocados por um dia inteiro.
 *
 * A diferenca entre guias de analise e protocolos de pagamento e esperada: e a guia liberada SEM
 * LOTE, que nao entra em demonstrativo de pagamento nenhum. Por isso ela sai discriminada, com valor.
 */
export function escreverResumoPrestador(dir: string, competencia: string, prestador: string): string {
  const an = listar(path.join(dir, 'analise-xml')).filter((f) => f.endsWith('.xml'));
  const pg = listar(path.join(dir, 'pagamento-xml')).filter((f) => f.endsWith('.xml'));
  const pdfPag = listar(path.join(dir, 'pagamento')).filter((f) => f.endsWith('.pdf'));
  const pdfGlo = listar(path.join(dir, 'recurso-glosa')).filter((f) => f.endsWith('.pdf'));
  const pdfSo = listar(path.join(dir, 'pagamento-so-pdf')).filter((f) => f.endsWith('.pdf'));

  let aInf = 0, aLib = 0, aGlo = 0, slQtd = 0, slLib = 0;
  const slProtos: string[] = [];
  for (const f of an) {
    const x = readFileSync(path.join(dir, 'analise-xml', f), 'latin1');
    aInf += numXml(x, 'valorInformadoGeral');
    aLib += numXml(x, 'valorLiberadoGeral');
    aGlo += numXml(x, 'valorGlosaGeral');
    if (f.startsWith(`${SEM_LOTE}-`)) { slQtd++; slLib += numXml(x, 'valorLiberadoGeral'); slProtos.push(f.replace(`${SEM_LOTE}-`, '').replace('.xml', '')); }
  }
  let pInf = 0, pProc = 0, pLib = 0, pGlo = 0;
  for (const f of pg) {
    const x = readFileSync(path.join(dir, 'pagamento-xml', f), 'latin1');
    pInf += numXml(x, 'valorInformadoBruto'); pProc += numXml(x, 'valorProcessadoBruto');
    pLib += numXml(x, 'valorLiberadoBruto');  pGlo += numXml(x, 'valorGlosaBruto');
  }
  const semExt = (a: string[]) => a.map((f) => f.replace(/\.(pdf|xml)$/, '')).join(' ');
  const linhas = [
    ['competencia', competencia],
    ['prestador', prestador],
    ['', ''],
    ['guias de analise (XML)', String(an.length)],
    ['protocolos de pagamento (XML)', String(pg.length)],
    ['PDF de demonstrativo de pagamento', String(pdfPag.length)],
    ['PDF de recurso de glosa (sem XML)', String(pdfGlo.length)],
    ['PDF de lote comum sem XML', String(pdfSo.length)],
    ['', ''],
    ['ANALISE - valor informado', brl(aInf)],
    ['ANALISE - valor liberado', brl(aLib)],
    ['ANALISE - valor glosado', brl(aGlo)],
    ['', ''],
    ['PAGAMENTO - valor informado', brl(pInf)],
    ['PAGAMENTO - valor processado', brl(pProc)],
    ['PAGAMENTO - valor liberado', brl(pLib)],
    ['PAGAMENTO - valor glosado', brl(pGlo)],
    ['', ''],
    ['guias liberadas SEM LOTE (nao entram no pagamento)', String(slQtd)],
    ['valor liberado das guias sem lote', brl(slLib)],
    ['protocolos sem lote', slProtos.join(' ')],
    ['', ''],
    ['lotes de pagamento', semExt(pdfPag)],
    ['lotes de recurso de glosa', semExt(pdfGlo)],
  ];
  return escrever(dir, 'resumo.csv', 'item;valor', linhas.map(([a, b]) => `${esc(a)};${esc(b)}`));
}
