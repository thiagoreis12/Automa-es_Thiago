import 'dotenv/config';
import { chromium, Page } from 'playwright';
import { config } from '../config/index.js';
import { getCompany } from '../config/companies.js';

async function captureApiCalls(): Promise<void> {
  console.log('='.repeat(50));
  console.log('SULAMERICA - Captura de APIs');
  console.log('='.repeat(50));

  const browser = await chromium.launch({
    headless: false,
    slowMo: 100,
  });

  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });

  const page = await context.newPage();

  // Interceptar TODAS as requisições
  const apiCalls: Array<{ method: string; url: string; postData?: string }> = [];

  // Função para adicionar listeners a uma página
  function addPageListeners(
    targetPage: Page,
    pageName: string
  ) {
    targetPage.on('request', (request) => {
      const url = request.url();

      // Ignorar recursos estáticos e analytics
      if (
        url.includes('google') ||
        url.includes('analytics') ||
        url.includes('datadog') ||
        url.includes('intelie') ||
        url.includes('.png') ||
        url.includes('.jpg') ||
        url.includes('.gif') ||
        url.includes('.css') ||
        url.includes('.woff') ||
        url.includes('.ico') ||
        url.includes('.svg')
      ) {
        return;
      }

      // Capturar chamadas do SulAmérica
      if (url.includes('sulamerica') || url.includes('lumis')) {
        const method = request.method();
        const postData = request.postData();

        console.log('\n' + '='.repeat(80));
        console.log(`[${pageName}] [${method}] ${url}`);

        if (postData) {
          try {
            const parsed = JSON.parse(postData);
            console.log('PAYLOAD:', JSON.stringify(parsed, null, 2));
          } catch {
            // Se não for JSON, mostra como texto
            if (postData.length > 500) {
              console.log('PAYLOAD (truncado):', postData.substring(0, 500) + '...');
            } else {
              console.log('PAYLOAD:', postData);
            }
          }
        }

        apiCalls.push({ method, url, postData: postData || undefined });
      }
    });

    targetPage.on('response', async (response) => {
      const url = response.url();
      const contentType = response.headers()['content-type'] || '';

      if (
        (url.includes('sulamerica') || url.includes('lumis')) &&
        !url.includes('.js') &&
        !url.includes('.css') &&
        (contentType.includes('application/json') ||
          contentType.includes('text/html') ||
          contentType.includes('text/xml'))
      ) {
        try {
          const status = response.status();
          console.log(`[${pageName}] RESPONSE [${status}]: ${url.substring(0, 100)}`);

          // Se for JSON, tenta mostrar o conteúdo
          if (contentType.includes('application/json')) {
            try {
              const body = await response.json();
              console.log('RESPONSE BODY:', JSON.stringify(body, null, 2).substring(0, 500));
            } catch {
              // Ignorar erros de parse
            }
          }
        } catch {
          // Ignorar
        }
      }
    });
  }

  // Capturar novas abas/popups
  context.on('page', (newPage) => {
    console.log('\n*** NOVA ABA ABERTA ***');
    addPageListeners(newPage, 'POPUP');
  });

  // Adicionar listeners na página principal
  addPageListeners(page, 'MAIN');

  console.log('\n--- Acessando login ---');
  await page.goto(config.urls.login);
  await page.waitForLoadState('domcontentloaded');

  // Fazer login automático
  const company = getCompany('msquirino');
  if (company && company.code && company.user && company.password) {
    console.log('\n--- Fazendo login automático ---');

    await page.waitForSelector('#code', { state: 'visible' });
    await page.fill('#code', company.code);
    await page.fill('#user', company.user);
    await page.fill('#senha', company.password);
    await page.click('#entrarLogin');

    console.log('Login submetido, aguardando redirecionamento...');
    await page.waitForLoadState('domcontentloaded');

    // Aguarda um pouco para a página carregar
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // Fecha avisos/popups automaticamente
    await fecharAvisos(page);

    console.log('\n--- Login concluído! ---');
  }

  console.log('\n');
  console.log('╔════════════════════════════════════════════════════════════╗');
  console.log('║  SULAMERICA - CAPTURA DE APIs                              ║');
  console.log('║                                                            ║');
  console.log('║  O login foi feito automaticamente!                        ║');
  console.log('║                                                            ║');
  console.log('║  Agora navegue pelo portal:                                ║');
  console.log('║  - Clique nos menus                                        ║');
  console.log('║  - Faça pesquisas                                          ║');
  console.log('║  - Abra protocolos/guias                                   ║');
  console.log('║                                                            ║');
  console.log('║  As APIs serão capturadas automaticamente aqui!            ║');
  console.log('║                                                            ║');
  console.log('║  Pressione Ctrl+C para sair quando terminar                ║');
  console.log('╚════════════════════════════════════════════════════════════╝');
  console.log('\n');

  // Manter o browser aberto
  await new Promise(() => {});
}

async function fecharAvisos(page: Page): Promise<void> {
  try {
    // Fecha LGPD Banner
    const lgpdButton = await page.$('.sas-box-lgpd-info-accept-btn');
    if (lgpdButton) {
      await lgpdButton.click();
      console.log('Banner LGPD fechado');
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  } catch {
    // Ignorar
  }

  try {
    // Fecha Lightbox de manutenção
    await page.evaluate(() => {
      const lightbox = document.getElementById('lightboxManutencao');
      const banner = document.getElementById('sasBannerManutencao');
      if (lightbox) lightbox.style.display = 'none';
      if (banner) banner.style.display = 'none';

      // Tenta chamar a função hideLightbox se existir
      if (typeof (window as any).hideLightbox === 'function') {
        (window as any).hideLightbox();
      }
    });
    console.log('Lightbox de manutenção fechado');
  } catch {
    // Ignorar
  }

  try {
    // Fecha Banner de atualização cadastral
    await page.evaluate(() => {
      const lightbox = document.getElementById('lightboxAtualizacaoCadastral');
      const banner = document.getElementById('sasBannerAtualizacaoCadastral');
      if (lightbox) lightbox.style.display = 'none';
      if (banner) banner.style.display = 'none';

      // Tenta chamar a função fecharPopup se existir
      if (typeof (window as any).fecharPopup === 'function') {
        (window as any).fecharPopup();
      }
    });
    console.log('Banner de atualização cadastral fechado');
  } catch {
    // Ignorar
  }
}

captureApiCalls().catch(console.error);
