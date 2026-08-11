import 'dotenv/config';
import { chromium } from 'playwright';
import { writeFileSync } from 'fs';
import { join } from 'path';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

// Content-types / disposicoes que indicam DOWNLOAD de arquivo (XML, PDF, zip, etc.)
const DOWNLOAD_CONTENT_TYPES = [
  'application/pdf',
  'application/xml',
  'text/xml',
  'application/zip',
  'application/octet-stream',
  'application/vnd.openxmlformats', // xlsx/docx
  'application/vnd.ms-excel',
];

function isDownloadResponse(contentType: string, contentDisposition: string): boolean {
  const ct = contentType.toLowerCase();
  if (contentDisposition.toLowerCase().includes('attachment')) return true;
  return DOWNLOAD_CONTENT_TYPES.some((t) => ct.includes(t));
}

interface CapturedCall {
  kind: 'request' | 'download' | 'file-response';
  method: string;
  url: string;
  postData?: string;
  contentType?: string;
  contentDisposition?: string;
  suggestedFilename?: string;
}

async function captureApiCalls(): Promise<void> {
  console.log('='.repeat(50));
  console.log('BRADESCO - Captura de APIs');
  console.log('='.repeat(50));

  const browser = await chromium.launch({
    headless: false,
    slowMo: 100,
  });

  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    acceptDownloads: true,
  });

  const page = await context.newPage();

  // Interceptar TODAS as requisições
  const apiCalls: CapturedCall[] = [];

  const outputFile = join(config.logsDir, 'api-capture.json');
  const flush = (): void => {
    try {
      writeFileSync(outputFile, JSON.stringify(apiCalls, null, 2), 'utf-8');
    } catch (e) {
      console.error('Falha ao salvar captura:', e);
    }
  };

  // Downloads reais disparados pelo navegador — o sinal mais forte de "arquivo baixavel"
  const registerDownloadListener = (targetPage: import('playwright').Page, pageName: string): void => {
    targetPage.on('download', (download) => {
      const info: CapturedCall = {
        kind: 'download',
        method: 'DOWNLOAD',
        url: download.url(),
        suggestedFilename: download.suggestedFilename(),
      };
      console.log('\n' + '#'.repeat(80));
      console.log(`*** [${pageName}] DOWNLOAD DETECTADO ***`);
      console.log(`URL: ${info.url}`);
      console.log(`Arquivo sugerido: ${info.suggestedFilename}`);
      console.log('#'.repeat(80));
      apiCalls.push(info);
      flush();
    });
  };

  // Função para adicionar listeners a uma página
  function addPageListeners(targetPage: import('playwright').Page, pageName: string) {
    targetPage.on('request', (request) => {
      const url = request.url();

      if (
        url.includes('google') ||
        url.includes('analytics') ||
        url.includes('.png') ||
        url.includes('.jpg') ||
        url.includes('.gif') ||
        url.includes('.css') ||
        url.includes('.woff') ||
        url.includes('.ico') ||
        url.includes('.js')
      ) {
        return;
      }

      if (url.includes('bradesco')) {
        const method = request.method();
        const postData = request.postData();

        console.log('\n' + '='.repeat(80));
        console.log(`[${pageName}] [${method}] ${url}`);

        if (postData) {
          try {
            const parsed = JSON.parse(postData);
            console.log('PAYLOAD:', JSON.stringify(parsed, null, 2));
          } catch {
            console.log('PAYLOAD:', postData.substring(0, 500));
          }
        }

        apiCalls.push({ kind: 'request', method, url, postData: postData || undefined });
        flush();
      }
    });

    targetPage.on('response', async (response) => {
      const url = response.url();
      const headers = response.headers();
      const contentType = headers['content-type'] || '';
      const contentDisposition = headers['content-disposition'] || '';

      if (!url.includes('bradesco') || url.includes('.js') || url.includes('.css')) {
        return;
      }

      const status = response.status();

      // Resposta que ENTREGA um arquivo (XML/PDF/zip/attachment) — o alvo da investigacao
      if (isDownloadResponse(contentType, contentDisposition)) {
        const info: CapturedCall = {
          kind: 'file-response',
          method: response.request().method(),
          url,
          postData: response.request().postData() || undefined,
          contentType,
          contentDisposition: contentDisposition || undefined,
        };
        console.log('\n' + '#'.repeat(80));
        console.log(`*** [${pageName}] ARQUIVO NA RESPOSTA [${status}] ***`);
        console.log(`URL: ${url}`);
        console.log(`Content-Type: ${contentType}`);
        if (contentDisposition) console.log(`Content-Disposition: ${contentDisposition}`);
        if (info.postData) console.log(`Payload: ${info.postData.substring(0, 500)}`);
        console.log('#'.repeat(80));
        apiCalls.push(info);
        flush();
        return;
      }

      if (contentType.includes('application/json') || contentType.includes('text/html')) {
        console.log(`[${pageName}] RESPONSE [${status}] (${contentType.split(';')[0]}): ${url.substring(0, 80)}`);
      }
    });
  }

  // Capturar novas abas/popups
  context.on('page', (newPage) => {
    console.log('\n*** NOVA ABA ABERTA ***');
    addPageListeners(newPage, 'POPUP');
    registerDownloadListener(newPage, 'POPUP');
  });

  // Adicionar listeners na página principal
  addPageListeners(page, 'MAIN');
  registerDownloadListener(page, 'MAIN');

  console.log('\n--- Acessando login ---');
  await page.goto(config.urls.login);
  await page.waitForLoadState('domcontentloaded');

  console.log('\n');
  console.log('╔════════════════════════════════════════════════════════════╗');
  console.log('║  BRADESCO - CAPTURA DE APIs (foco: DOWNLOAD de arquivos)   ║');
  console.log('║                                                            ║');
  console.log('║  1. Faça login manualmente                                 ║');
  console.log('║  2. Vá até um protocolo / demonstrativo                    ║');
  console.log('║  3. IMPORTANTE: clique em BAIXAR o XML do lote/guia        ║');
  console.log('║  4. IMPORTANTE: clique em BAIXAR/IMPRIMIR o PDF do         ║');
  console.log('║     demonstrativo e da conta médica                        ║');
  console.log('║                                                            ║');
  console.log('║  Downloads e respostas de arquivo aparecem marcados com # ║');
  console.log(`║  Tudo é salvo em: logs/api-capture.json                    ║`);
  console.log('║  Pressione Ctrl+C para sair quando terminar                ║');
  console.log('╚════════════════════════════════════════════════════════════╝');
  console.log('\n');

  // Encerramento gracioso: salvar resumo e fechar o browser
  const shutdown = async (): Promise<void> => {
    flush();
    const downloads = apiCalls.filter((c) => c.kind === 'download' || c.kind === 'file-response');
    console.log('\n' + '='.repeat(60));
    console.log(`Captura encerrada. Total de chamadas: ${apiCalls.length}`);
    console.log(`Downloads/arquivos detectados: ${downloads.length}`);
    if (downloads.length > 0) {
      console.log('\nENDPOINTS DE ARQUIVO ENCONTRADOS:');
      for (const d of downloads) {
        console.log(`  [${d.kind}] ${d.method} ${d.url}`);
      }
    }
    console.log(`\nArquivo completo: ${outputFile}`);
    console.log('='.repeat(60));
    try {
      await browser.close();
    } catch {
      // Ignorar
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Manter o browser aberto
  await new Promise(() => {});
}

captureApiCalls().catch(console.error);
