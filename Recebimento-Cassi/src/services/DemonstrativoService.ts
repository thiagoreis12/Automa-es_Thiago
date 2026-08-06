import { BrowserContext } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';
import { apiClient } from './ApiClient.js';
import { logger } from '@utils/logger.js';
import { config } from '@config/index.js';
import { sanitizeForFilename } from '@utils/sanitize.js';

interface Protocolo {
  numeroProtocolo: string;
  dataPagamento: string;
  valorInformado?: string;
  valorProcessado?: string;
  valorLiberado?: string;
  valorGlosado?: string;
}

interface DemonstrativoData {
  protocolo: Protocolo;
  xmlContent?: string;
  htmlContent?: string;
  guias?: GuiaData[];
}

interface GuiaData {
  numeroGuia: string;
  dataExecucao?: string;
  beneficiario?: string;
  valorInformado?: string;
  valorProcessado?: string;
  valorGlosado?: string;
}

/**
 * Service para buscar demonstrativos via API
 */
export class DemonstrativoService {
  private readonly paths = {
    consultar: '/Prestador/RecursoRevisaoPagamento/TISS/DemonstrativoAnaliseContas/Consultar',
    exibir: '/Prestador/RecursoRevisaoPagamento/TISS/DemonstrativoAnaliseContas/Exibir',
    exportar: '/Prestador/RecursoRevisaoPagamento/TISS/DemonstrativoAnaliseContas/ExportarPara',
  };

  /**
   * Inicializa o service capturando cookies do contexto do navegador
   */
  async init(context: BrowserContext): Promise<void> {
    await apiClient.captureCookies(context);
    logger.info('DemonstrativoService inicializado com cookies');
  }

  /**
   * Busca protocolos por periodo
   */
  async buscarProtocolos(dataInicial: string, dataFinal: string): Promise<Protocolo[]> {
    logger.info(`Buscando protocolos de ${dataInicial} a ${dataFinal}...`);

    try {
      const html = await apiClient.postForm(this.paths.consultar, {
        DataInicial: dataInicial,
        DataFinal: dataFinal,
        ProtocoloPagamento: '',
      });

      const protocolos = this.parseProtocolosFromHtml(html);
      logger.info(`Encontrados ${protocolos.length} protocolos`);

      return protocolos;
    } catch (error) {
      logger.error(`Erro ao buscar protocolos: ${error}`);
      throw error;
    }
  }

  /**
   * Busca detalhes de um protocolo especifico
   */
  async buscarDemonstrativo(protocolo: Protocolo, companyName: string): Promise<DemonstrativoData> {
    logger.info(`Buscando demonstrativo ${protocolo.numeroProtocolo}...`);

    try {
      // Baixa o XML do demonstrativo e salva em disco
      const xmlContent = await this.baixarXml(protocolo, companyName);

      // Busca o HTML com detalhes (usando dataPagamento com hora)
      const dataPagamentoComHora = protocolo.dataPagamento.includes(' ')
        ? protocolo.dataPagamento
        : `${protocolo.dataPagamento} 00:00:00`;

      const htmlContent = await apiClient.postForm(this.paths.exibir, {
        numeroProtocolo: protocolo.numeroProtocolo,
        dataPagamento: dataPagamentoComHora,
      });

      const guias = this.parseGuiasFromHtml(htmlContent);

      return {
        protocolo,
        xmlContent,
        htmlContent,
        guias,
      };
    } catch (error) {
      logger.error(`Erro ao buscar demonstrativo ${protocolo.numeroProtocolo}: ${error}`);
      throw error;
    }
  }

  /**
   * Baixa o XML do demonstrativo e salva em disco
   */
  async baixarXml(protocolo: Protocolo, companyName: string): Promise<string | undefined> {
    try {
      logger.info(`Baixando XML do protocolo ${protocolo.numeroProtocolo}...`);

      const response = await apiClient.postForm(this.paths.exportar, {
        numeroProtocolo: protocolo.numeroProtocolo,
        botaoPressionado: 'XML',
        dataPagamento: protocolo.dataPagamento || '',
      });

      // Verifica se realmente retornou XML
      if (response.includes('<?xml') || response.includes('<ans:') || response.includes('<mensagemTISS')) {
        // Salva o XML em disco
        const filePath = await this.salvarXml(protocolo, response, companyName);
        logger.info(`XML salvo: ${filePath}`);
        return response;
      }

      logger.debug('Resposta nao e XML valido');
      return undefined;
    } catch (error) {
      logger.error(`Erro ao baixar XML: ${error}`);
      return undefined;
    }
  }

  /**
   * Salva o XML em disco
   */
  private async salvarXml(protocolo: Protocolo, xmlContent: string, companyName: string): Promise<string> {
    // Subpasta por empresa: downloads/Analise/{empresa}/ — isola os XMLs de
    // cada CNPJ quando varias empresas rodam no mesmo dia (nome saneado p/ nao
    // quebrar o path quando a empresa tem "/" no nome, ex.: "Bco do Brasil /
    // CASSI"). A subpasta ja carimba a empresa, entao o arquivo fica
    // protocolo_data.xml.
    const outputDir = path.join(config.paths.downloads, 'Analise', sanitizeForFilename(companyName));

    // Cria pasta se nao existir
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // Nome do arquivo: protocolo_data.xml (protocolo e unico por empresa).
    const dataFormatada = protocolo.dataPagamento.split(' ')[0].replace(/\//g, '-');
    const filename = `${protocolo.numeroProtocolo}_${dataFormatada}.xml`;
    const filePath = path.join(outputDir, filename);

    // Salva o arquivo
    fs.writeFileSync(filePath, xmlContent, 'utf-8');

    return filePath;
  }

  /**
   * Extrai lista de protocolos do HTML
   */
  private parseProtocolosFromHtml(html: string): Protocolo[] {
    const protocolos: Protocolo[] = [];

    // Regex para extrair os forms com os dados dos protocolos
    // Cada protocolo tem um form com _inputs_ hidden
    const formRegex = /<form[^>]*action="[^"]*Exibir"[^>]*>[\s\S]*?<\/form>/gi;
    const forms = html.match(formRegex) || [];

    for (const form of forms) {
      // Extrai numeroProtocolo (value pode vir antes ou depois de name)
      const numMatch = form.match(/name="numeroProtocolo"[^>]*value="([^"]+)"/i)
        || form.match(/value="(\d+)"[^>]*name="numeroProtocolo"/i);

      // Extrai dataPagamento (com hora)
      const dataMatch = form.match(/name="dataPagamento"[^>]*value="([^"]+)"/i)
        || form.match(/value="([^"]+)"[^>]*name="dataPagamento"/i);

      if (numMatch && dataMatch) {
        const protocolo: Protocolo = {
          numeroProtocolo: numMatch[1],
          dataPagamento: dataMatch[1], // ex: "02/01/2025 00:00:00"
        };

        protocolos.push(protocolo);
        logger.debug(`Protocolo encontrado: ${protocolo.numeroProtocolo} - ${protocolo.dataPagamento}`);
      }
    }

    return protocolos;
  }

  /**
   * Extrai guias do HTML do demonstrativo
   */
  private parseGuiasFromHtml(html: string): GuiaData[] {
    const guias: GuiaData[] = [];

    // Regex para extrair linhas da tabela de guias
    const tableRowRegex = /<tr[^>]*class="[^"]*guia[^"]*"[^>]*>[\s\S]*?<\/tr>/gi;
    const rows = html.match(tableRowRegex) || [];

    for (const row of rows) {
      const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
      const cells: string[] = [];
      let match;

      while ((match = cellRegex.exec(row)) !== null) {
        const text = match[1].replace(/<[^>]+>/g, '').trim();
        cells.push(text);
      }

      if (cells.length >= 2) {
        guias.push({
          numeroGuia: cells[0],
          dataExecucao: cells[1],
          beneficiario: cells[2] || undefined,
          valorInformado: cells[3] || undefined,
          valorProcessado: cells[4] || undefined,
          valorGlosado: cells[5] || undefined,
        });
      }
    }

    return guias;
  }

  /**
   * Processa todos os protocolos de um periodo
   */
  async processarPeriodo(
    dataInicial: string,
    dataFinal: string,
    companyName: string
  ): Promise<DemonstrativoData[]> {
    const protocolos = await this.buscarProtocolos(dataInicial, dataFinal);
    const demonstrativos: DemonstrativoData[] = [];

    for (let i = 0; i < protocolos.length; i++) {
      const protocolo = protocolos[i];
      logger.info(`Processando protocolo ${i + 1} de ${protocolos.length}: ${protocolo.numeroProtocolo}`);

      try {
        const demonstrativo = await this.buscarDemonstrativo(protocolo, companyName);
        demonstrativos.push(demonstrativo);
      } catch (error) {
        logger.error(`Erro ao processar protocolo ${protocolo.numeroProtocolo}: ${error}`);
      }
    }

    return demonstrativos;
  }
}

export const demonstrativoService = new DemonstrativoService();
