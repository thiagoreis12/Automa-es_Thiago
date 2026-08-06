import axios, { type AxiosInstance } from 'axios';
import { config } from '@config/index';
import { logger } from '@utils/logger';

/**
 * Interface para resposta do CapMonster createTask
 */
interface CreateTaskResponse {
  errorId: number;
  errorCode?: string;
  errorDescription?: string;
  taskId?: number;
}

/**
 * Interface para resposta do CapMonster getTaskResult
 */
interface GetTaskResultResponse {
  errorId: number;
  errorCode?: string;
  errorDescription?: string;
  status: 'processing' | 'ready';
  solution?: {
    text: string;
  };
}

/**
 * Solver de captcha usando Gemini (principal) + CapMonster (fallback)
 */
export class CaptchaSolver {
  private readonly capmonsterClient: AxiosInstance;
  private readonly capmonsterApiKey: string;
  private readonly geminiApiKey: string;
  private readonly maxPollingAttempts = 30;
  private readonly pollingInterval = 2000;

  constructor() {
    this.geminiApiKey = config.gemini.apiKey;
    this.capmonsterApiKey = config.capmonster.apiKey;

    this.capmonsterClient = axios.create({
      baseURL: config.capmonster.apiUrl,
      timeout: 60000,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  /**
   * Resolve captcha de imagem base64
   * Tenta Gemini primeiro, fallback para CapMonster
   */
  async solveImageCaptcha(imageBase64: string): Promise<string> {
    // Tenta Gemini primeiro
    if (this.geminiApiKey) {
      try {
        const solution = await this.solveWithGemini(imageBase64);
        if (this.isValidCaptcha(solution)) {
          logger.info(`Captcha resolvido (Gemini): ${solution}`);
          return solution;
        }
        logger.warn(`Gemini retornou captcha inválido: "${solution}"`);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        logger.warn(`Gemini falhou: ${msg}`);
      }
    }

    // Fallback: CapMonster
    if (this.capmonsterApiKey) {
      try {
        const solution = await this.solveWithCapMonster(imageBase64);
        if (this.isValidCaptcha(solution)) {
          logger.info(`Captcha resolvido (CapMonster): ${solution}`);
          return solution;
        }
        logger.warn(`CapMonster retornou captcha inválido: "${solution}"`);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        logger.warn(`CapMonster falhou: ${msg}`);
      }
    }

    throw new Error('Nenhum solver conseguiu resolver o captcha');
  }

  /**
   * Valida se a solução tem exatamente 6 caracteres alfanuméricos
   */
  private isValidCaptcha(solution: string): boolean {
    return /^[A-Za-z0-9]{6}$/.test(solution);
  }

  // ─── GEMINI ──────────────────────────────────────────────

  private async solveWithGemini(imageBase64: string): Promise<string> {
    logger.info('Enviando captcha para Gemini...');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.gemini.model}:generateContent?key=${this.geminiApiKey}`;

    const response = await axios.post(url, {
      contents: [{
        parts: [
          {
            text: 'This image shows exactly 6 red italic characters (letters and/or numbers) on a white background with horizontal lines. Read the characters carefully, paying attention to uppercase vs lowercase. Reply with ONLY the 6 characters, nothing else.'
          },
          {
            inlineData: {
              mimeType: 'image/png',
              data: imageBase64
            }
          }
        ]
      }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 1024,
      },
      safetySettings: [
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
      ]
    }, {
      timeout: 15000,
      headers: { 'Content-Type': 'application/json' }
    });

    // Log para debug
    const candidate = response.data?.candidates?.[0];
    if (candidate?.finishReason && candidate.finishReason !== 'STOP') {
      logger.warn(`Gemini finishReason: ${candidate.finishReason}`);
    }
    if (response.data?.promptFeedback?.blockReason) {
      logger.warn(`Gemini bloqueou: ${response.data.promptFeedback.blockReason}`);
    }

    const text = candidate?.content?.parts?.[0]?.text?.trim();

    if (!text) {
      throw new Error('Gemini não retornou texto');
    }

    // Limpa possíveis espaços ou caracteres extras
    return text.replace(/[^A-Za-z0-9]/g, '');
  }

  // ─── CAPMONSTER ──────────────────────────────────────────

  private async solveWithCapMonster(imageBase64: string): Promise<string> {
    logger.info('Enviando captcha para CapMonster...');

    const taskId = await this.createCapMonsterTask(imageBase64);
    return this.pollCapMonsterResult(taskId);
  }

  private async createCapMonsterTask(imageBase64: string): Promise<number> {
    const response = await this.capmonsterClient.post<CreateTaskResponse>('/createTask', {
      clientKey: this.capmonsterApiKey,
      task: {
        type: 'ImageToTextTask',
        body: imageBase64,
        CapMonsterModule: 'universal',
        Case: true,
        numeric: 0,
        recognizingThreshold: 90,
        minLength: 6,
        maxLength: 6
      }
    });

    if (response.data.errorId !== 0) {
      throw new Error(
        `CapMonster error: ${response.data.errorCode} - ${response.data.errorDescription}`
      );
    }

    if (!response.data.taskId) {
      throw new Error('CapMonster não retornou taskId');
    }

    return response.data.taskId;
  }

  private async pollCapMonsterResult(taskId: number): Promise<string> {
    for (let attempt = 1; attempt <= this.maxPollingAttempts; attempt++) {
      await this.sleep(this.pollingInterval);

      const response = await this.capmonsterClient.post<GetTaskResultResponse>('/getTaskResult', {
        clientKey: this.capmonsterApiKey,
        taskId: taskId
      });

      if (response.data.errorId !== 0) {
        throw new Error(
          `CapMonster error: ${response.data.errorCode} - ${response.data.errorDescription}`
        );
      }

      if (response.data.status === 'ready' && response.data.solution?.text) {
        return response.data.solution.text;
      }

      logger.debug(`Aguardando resolução... (tentativa ${attempt}/${this.maxPollingAttempts})`);
    }

    throw new Error('Timeout aguardando resolução do captcha');
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
