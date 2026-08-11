import { BrowserContext } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { apiClient } from './ApiClient.js';
import { logger } from '@utils/logger.js';
import { config } from '@config/index.js';
import { sanitizeForFilename } from '@utils/sanitize.js';

/**
 * Service para o XML do "Demonstrativo de Pagamento" (irmao do
 * DemonstrativoAnaliseContas). Endpoints capturados ao vivo no portal:
 *   POST .../TISS/DemonstrativoPagamento/Consultar    (DataInicial&DataFinal)
 *   POST .../TISS/DemonstrativoPagamento/ExportarPara (numeroProtocolo=&botaoPressionado=XML&dataPagamento)
 *
 * A lista e indexada SO pela data de pagamento (nao ha numero de protocolo);
 * o export so carrega dataPagamento -> deduplicamos por data (linhas com a
 * mesma data geram o mesmo XML).
 */

const PATHS = {
  consultar: '/Prestador/RecursoRevisaoPagamento/TISS/DemonstrativoPagamento/Consultar',
  exportar: '/Prestador/RecursoRevisaoPagamento/TISS/DemonstrativoPagamento/ExportarPara',
} as const;

/**
 * Extrai as datas de pagamento (com hora) da lista HTML, deduplicadas.
 * Exportada para teste.
 */
export function parseDatasPagamento(html: string): string[] {
  const datas = new Set<string>();
  // Forms com action ".../Exibir" contendo o input hidden dataPagamento
  const formRegex = /<form[^>]*action="[^"]*Exibir"[^>]*>[\s\S]*?<\/form>/gi;
  const forms = html.match(formRegex) || [];

  for (const form of forms) {
    const m =
      form.match(/name="dataPagamento"[^>]*value="([^"]+)"/i) ||
      form.match(/value="([^"]+)"[^>]*name="dataPagamento"/i);
    if (m) datas.add(m[1]);
  }

  return Array.from(datas);
}

export class DemonstrativoPagamentoService {
  async init(context: BrowserContext): Promise<void> {
    await apiClient.captureCookies(context);
    logger.info('DemonstrativoPagamentoService inicializado com cookies');
  }

  /**
   * Consulta as datas de pagamento do periodo (deduplicadas).
   */
  async buscarDatas(dataInicial: string, dataFinal: string): Promise<string[]> {
    logger.info(`Buscando demonstrativos de pagamento de ${dataInicial} a ${dataFinal}...`);
    const html = await apiClient.postForm(PATHS.consultar, {
      DataInicial: dataInicial,
      DataFinal: dataFinal,
    });
    const datas = parseDatasPagamento(html);
    logger.info(`Encontrados ${datas.length} demonstrativo(s) de pagamento (datas unicas)`);
    return datas;
  }

  /**
   * Baixa e salva o XML de um demonstrativo de pagamento (por data).
   */
  async baixarXml(dataPagamento: string, companyName: string): Promise<string | undefined> {
    logger.info(`Baixando XML do pagamento ${dataPagamento}...`);
    const response = await apiClient.postForm(PATHS.exportar, {
      numeroProtocolo: '',
      botaoPressionado: 'XML',
      dataPagamento,
    });

    if (response.includes('<?xml') || response.includes('<ans:') || response.includes('<mensagemTISS')) {
      const filePath = this.salvarXml(dataPagamento, response, companyName);
      logger.info(`XML salvo: ${filePath}`);
      return filePath;
    }

    logger.warn(`Resposta nao e XML valido para pagamento ${dataPagamento}`);
    return undefined;
  }

  private salvarXml(dataPagamento: string, xmlContent: string, companyName: string): string {
    // Subpasta por empresa: downloads/Pagamento/{empresa}/ — isola os XMLs de
    // cada CNPJ (nome saneado p/ nao quebrar o path). A subpasta ja carimba a
    // empresa, entao o arquivo fica pagamento_data.xml.
    const outputDir = path.join(config.paths.downloads, 'Pagamento', sanitizeForFilename(companyName));
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }
    const dataFormatada = dataPagamento.split(' ')[0].replace(/\//g, '-');
    const filename = `pagamento_${dataFormatada}.xml`;
    const filePath = path.join(outputDir, filename);
    fs.writeFileSync(filePath, xmlContent, 'utf-8');
    return filePath;
  }

  /**
   * Processa todos os demonstrativos de pagamento de um periodo.
   * Retorna a quantidade de XMLs baixados.
   */
  async processarPeriodo(dataInicial: string, dataFinal: string, companyName: string): Promise<number> {
    const datas = await this.buscarDatas(dataInicial, dataFinal);
    let baixados = 0;

    for (let i = 0; i < datas.length; i++) {
      logger.info(`Processando pagamento ${i + 1} de ${datas.length}: ${datas[i]}`);
      try {
        const salvo = await this.baixarXml(datas[i], companyName);
        if (salvo) baixados++;
      } catch (error) {
        logger.error(`Erro ao baixar pagamento ${datas[i]}: ${error}`);
      }
    }

    return baixados;
  }
}

export const demonstrativoPagamentoService = new DemonstrativoPagamentoService();
