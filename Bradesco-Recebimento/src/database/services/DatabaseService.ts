import type { GuiaData } from '../../types';
import { AppDataSource } from '../config';
import { BradescoRepository } from '../repositories';
import { logger } from '@utils/logger.js';

/**
 * Resultado do processamento
 */
export interface ResultadoProcessamento {
  insercao: {
    total: number;
    inseridos: number;
    erros: number;
  };
}

/**
 * Service que orquestra a insercao no banco
 */
export class DatabaseService {
  private bradescoRepo: BradescoRepository;
  private initialized = false;

  constructor() {
    this.bradescoRepo = new BradescoRepository();
  }

  /**
   * Inicializa conexao com o banco
   */
  async init(): Promise<void> {
    if (this.initialized) return;

    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
      logger.info('Banco de dados conectado com sucesso');
    }
    this.initialized = true;
  }

  /**
   * Encerra conexao com o banco
   */
  async close(): Promise<void> {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
      logger.info('Conexao com banco de dados encerrada');
    }
    this.initialized = false;
  }

  /**
   * Insere guias no banco
   */
  async processarEInserir(guias: GuiaData[]): Promise<ResultadoProcessamento> {
    await this.init();

    logger.info(`Inserindo ${guias.length} registros na tabela bradesco...`);
    const insercao = await this.bradescoRepo.inserirEmLote(guias);

    logger.info(`Concluido: ${insercao.inseridos} inseridos, ${insercao.erros} erros`);

    await this.close();

    return { insercao };
  }
}

// Singleton para uso no bot
export const databaseService = new DatabaseService();
