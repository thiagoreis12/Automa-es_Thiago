/**
 * Download dos demonstrativos pelas chamadas internas do portal Fácil Informática
 * (WebPlan / GuiasTISS) — mesmo formato da Real Grandeza, Assefaz e Unafisco:
 * só XML, Demonstrativo de Pagamento + Demonstrativo de Análise de Conta.
 *
 * Usa a sessão já logada da página (fetch dentro do navegador). SOMENTE LEITURA:
 * só rotas de consulta/download, nunca envio ou exclusão.
 */
import type { Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import type { Competencia } from '@config/dates.js';
import { logger } from '@utils/logger.js';
import { sleep } from '@utils/retry.js';

const require = createRequire(import.meta.url);
const AdmZip = require('adm-zip');
const { isForceRedownload } = require(path.join(process.cwd(), '..', 'lib', 'forceRedownload.js'));

interface Fatura {
  Chave: number;
  DataCompetencia?: string;
  CodigoEntidade?: string;
  TipoEntidade?: number | string;
}

export interface ResultadoApi {
  pagamentos: number;
  analises: number;
  falhas: string[];
}

function fmt(c: { mes: number; ano: number }): string {
  return `${String(c.mes).padStart(2, '0')}/${c.ano}`;
}

export class FacilApiService {
  private readonly base: string;
  readonly falhas: string[] = [];

  constructor(private readonly page: Page, urlPortal: string) {
    // As rotas internas ficam em "<origem>/GuiasTISS/" — aceita ".../GuiasTISS/Logon" ou a raiz.
    const u = new URL(urlPortal);
    const m = /^(.*?\/GuiasTISS)(\/|$)/i.exec(u.pathname);
    this.base = `${u.origin}${m ? m[1] : '/GuiasTISS'}/`;
  }

  private url(relativo: string): string {
    return new URL(relativo, this.base).toString();
  }

  private async post<T = any>(relativo: string, dados: Record<string, unknown>, comoJson = false): Promise<T> {
    const resp = await this.page.evaluate(
      async ({ url, dados, comoJson }) => {
        const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
        let body: string;
        if (comoJson) {
          headers['Content-Type'] = 'application/json';
          body = JSON.stringify(dados);
        } else {
          const p = new URLSearchParams();
          Object.entries(dados).forEach(([k, v]) => v !== null && v !== undefined && p.append(k, String(v)));
          headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
          body = p.toString();
        }
        const r = await fetch(url, { method: 'POST', credentials: 'include', headers, body });
        return { status: r.status, texto: await r.text() };
      },
      { url: this.url(relativo), dados, comoJson }
    );
    let json: unknown;
    try {
      json = JSON.parse(resp.texto);
    } catch {
      throw new Error(`${relativo} respondeu status ${resp.status} (não-JSON)`);
    }
    if (resp.status !== 200) throw new Error(`${relativo} respondeu status ${resp.status}`);
    return json as T;
  }

  private async getTexto(relativo: string): Promise<{ status: number; texto: string }> {
    return this.page.evaluate(async (url) => {
      const r = await fetch(url, { credentials: 'include' });
      return { status: r.status, texto: await r.text() };
    }, this.url(relativo));
  }

  /** Um XML por competência: MM-AAAA_demonstrativo_pagamento.xml */
  async baixarPagamentos(competencias: Competencia[], pasta: string): Promise<number> {
    fs.mkdirSync(pasta, { recursive: true });
    await this.page.goto(this.url('DemonstrativoPagamento'), { waitUntil: 'domcontentloaded', timeout: 90000 });
    const vm = await this.page
      .locator('#viewModelJSON')
      .first() // a tela da Vivest tem dois #viewModelJSON iguais
      .inputValue({ timeout: 30000 })
      .then((v) => JSON.parse(v))
      .catch(() => null);
    if (!vm?.CodigoPrestador) throw new Error('Código do prestador não encontrado na tela do Demonstrativo de Pagamento');

    let baixados = 0;
    for (const comp of competencias) {
      const rotulo = comp.label.replace('/', '-');
      const nome = `${rotulo}_demonstrativo_pagamento.xml`;
      const destino = path.join(pasta, nome);
      if (!isForceRedownload() && fs.existsSync(destino)) {
        logger.info(`Pagamento ${comp.label}: já baixado`);
        continue;
      }
      try {
        const pesquisar = () =>
          this.post<any>('DemonstrativoPagamento/Pesquisar', {
            codigoPrestador: vm.CodigoPrestador,
            dataPagamento: comp.data, // 01/MM/AAAA
            competencia: true, // texto aqui faz o portal responder 500
            moeda: 'BRL',
          });
        let r = await pesquisar();
        // Limite do portal: "Há várias solicitações em andamento... Aguarde '1' minuto(s)".
        for (let t = 1; t <= 3 && r.HasError && /aguarde/i.test(r.Message || ''); t++) {
          const minutos = Number((/(\d+)'?\s*minuto/i.exec(r.Message) || [])[1] || 1);
          logger.info(`Pagamento ${comp.label}: portal pediu para aguardar ${minutos} min (tentativa ${t}/3)...`);
          await sleep(minutos * 60_000 + 5_000);
          r = await pesquisar();
        }

        const qtd = r?.Demonstrativos?.pagamentos?.length || 0;
        if (r.HasError || !qtd || !r.Guid) {
          if (/n[aã]o existem pagamentos/i.test(r.Message || '') || (!r.HasError && !qtd)) {
            logger.info(`Pagamento ${comp.label}: sem pagamentos no período`);
          } else {
            logger.warn(`Pagamento ${comp.label}: portal retornou erro: ${r.Message}`);
            this.falhas.push(`Pagamento ${comp.label} (${r.Message})`);
          }
          continue;
        }

        const x = await this.getTexto(`DemonstrativoPagamento/DownloadXmlPagamento?id=${encodeURIComponent(r.Guid)}`);
        let xml: string | null = x.status === 200 && /mensagemTISS/i.test(x.texto.slice(0, 1000)) ? x.texto : null;
        if (!xml) {
          const alt = await this.post<any>('DemonstrativoPagamento/XmlPagamento', { id: r.Guid });
          xml = alt?.xml && /mensagemTISS/i.test(alt.xml) ? alt.xml : null;
        }
        if (!xml) {
          logger.warn(`Pagamento ${comp.label}: o portal não devolveu o XML`);
          this.falhas.push(`Pagamento ${comp.label} (XML vazio)`);
          continue;
        }
        fs.writeFileSync(destino, xml, 'utf-8');
        baixados++;
        logger.info(`Pagamento ${comp.label} (${qtd} pagamento(s)): ${destino}`);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        logger.error(`Pagamento ${comp.label}: ${msg}`);
        this.falhas.push(`Pagamento ${comp.label} (${msg})`);
      }
    }
    return baixados;
  }

  /** Um XML por fatura/protocolo: MM-AAAA_fatura<cod>_protocolo<prot>_analise_conta.xml */
  async baixarAnalisesConta(competencias: Competencia[], pasta: string): Promise<number> {
    fs.mkdirSync(pasta, { recursive: true });
    await this.page.goto(this.url('Relatorios/ViewRelatorioServicos'), { waitUntil: 'domcontentloaded', timeout: 90000 });
    await this.page
      .waitForFunction(() => (window as any).viewModel?.filtro, undefined, { timeout: 30000 })
      .catch(() => {});
    const filtro = await this.page.evaluate(() => (window as any).viewModel?.filtro?.getModel() ?? null);
    if (!filtro) throw new Error('Tela do Relatório de Faturas não carregou o filtro');

    let ini = { mes: competencias[0].mes, ano: competencias[0].ano };
    const ultima = competencias[competencias.length - 1];
    const fim = { mes: ultima.mes, ano: ultima.ano };
    const buscar = (de: { mes: number; ano: number }) =>
      this.post<any>('Relatorios/GetFaturasServicosByEntidade', { ...filtro, competenciaIni: fmt(de), competenciaFim: fmt(fim) });

    let r = await buscar(ini);
    // Alguns portais limitam o início: "Somente é permitada a pesquisa ... a partir de 11/2025."
    if (typeof r === 'string') {
      const minimo = /a partir de (\d{2})\/(\d{4})/i.exec(r);
      if (!minimo) throw new Error(`Relatório de Faturas: ${r}`);
      ini = { mes: Number(minimo[1]), ano: Number(minimo[2]) };
      if (ini.ano * 12 + ini.mes > fim.ano * 12 + fim.mes) {
        logger.info(`O portal só permite pesquisar faturas a partir de ${fmt(ini)} — nada no período configurado`);
        return 0;
      }
      logger.info(`O portal só permite pesquisar faturas a partir de ${fmt(ini)} — ajustando o início`);
      r = await buscar(ini);
    }

    const faturas: Fatura[] = r?.Faturas || [];
    logger.info(`${faturas.length} fatura(s) entre ${fmt(ini)} e ${fmt(fim)}`);

    let baixados = 0;
    for (const fatura of faturas) {
      const cod = fatura.Chave;
      const comp = String(fatura.DataCompetencia || 'sem-competencia').replace('/', '-');
      if (!isForceRedownload() && fs.readdirSync(pasta).some((f) => f.includes(`fatura${cod}_`))) {
        logger.info(`Fatura ${cod}: já baixada`);
        continue;
      }
      try {
        const rp = await this.post<any>('Relatorios/GetProcolosFatura', { codigoFatura: cod });
        const protocolos: string[] = rp?.protocolos || [];
        if (protocolos.length === 0) {
          logger.info(`Fatura ${cod} (${fatura.DataCompetencia}): sem protocolo — nada a baixar`);
          continue;
        }
        for (const prot of protocolos) {
          if (String(prot).trim() === '0') {
            logger.info(`Fatura ${cod} (${fatura.DataCompetencia}): protocolo 0 (sem protocolo TISS) — o portal não gera XML com guias, pulando`);
            continue;
          }
          const arq = await this.post<any>(
            'Relatorios/DownloadXmlServico',
            { CodigoFatura: cod, CodigoPrestador: fatura.CodigoEntidade, TipoPrestador: fatura.TipoEntidade, Protocolo: prot },
            true
          );
          if (!arq?.file) throw new Error(`protocolo ${prot}: resposta sem arquivo`);
          const xmls = new AdmZip(Buffer.from(arq.file, 'base64'))
            .getEntries()
            .filter((e: any) => !e.isDirectory && /\.xml$/i.test(e.entryName));
          if (xmls.length === 0) throw new Error(`protocolo ${prot}: zip sem XML`);
          xmls.forEach((e: any, i: number) => {
            const conteudo: string = e.getData().toString('utf8');
            if (!/<ans:relacaoGuias>/i.test(conteudo)) {
              // XML só com mensagem de erro do portal (ex.: glosa 1412) — não serve para a plataforma.
              const motivo = (/<ans:descricaoGlosa>([^<]*)/i.exec(conteudo) || [])[1] || 'sem guias';
              logger.warn(`Fatura ${cod} protocolo ${prot}: XML sem guias, não salvo (${motivo.trim()})`);
              return;
            }
            const sufixo = xmls.length > 1 ? `_${i + 1}` : '';
            const destino = path.join(pasta, `${comp}_fatura${cod}_protocolo${prot}_analise_conta${sufixo}.xml`);
            fs.writeFileSync(destino, e.getData());
            baixados++;
            logger.info(`Fatura ${cod} (${fatura.DataCompetencia}) protocolo ${prot}: ${destino}`);
          });
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        logger.error(`Fatura ${cod}: ${msg}`);
        this.falhas.push(`Análise de Conta fatura ${cod} (${msg})`);
      }
    }
    return baixados;
  }
}
