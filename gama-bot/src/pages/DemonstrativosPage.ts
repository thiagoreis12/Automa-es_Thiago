import type { Download } from 'playwright';
import { BasePage } from './BasePage.js';
import { DEMONSTRATIVOS, urls, type DemonstrativoKey } from '@config/index.js';
import type { MesAno } from '@config/dates.js';
import { logger } from '@utils/logger.js';

export class DemonstrativosPage extends BasePage {
  // Div/logo do topo que abre o menu suspenso com os tipos de demonstrativo.
  private readonly menuTrigger = '#header_logo_topdown';
  private readonly mesAnoLink = 'a.mes-ano-ref';
  private readonly gerarArquivoButton = '#gerarTxt';

  /** Abre o menu suspenso de demonstrativos (topo do portal). */
  async abrirMenu(): Promise<void> {
    await this.waitVisible(this.menuTrigger);
    await this.page.hover(this.menuTrigger);
    await this.page.click(this.menuTrigger);
  }

  /** Abre a tela do demonstrativo desejado e aguarda a lista de meses/anos. */
  async abrirDemonstrativo(tipo: DemonstrativoKey): Promise<void> {
    const config = DEMONSTRATIVOS[tipo];
    const dataHrefPath = config.dataHref.split('?')[0];

    await this.ensurePortalHome();
    await this.clicarLinkDemonstrativo(dataHrefPath, config.label);
    await this.waitVisible(this.mesAnoLink);
  }

  /** Garante que estamos na home do portal (com header/menu carregado). */
  private async ensurePortalHome(): Promise<void> {
    const header = this.page.locator(this.menuTrigger);
    if (await header.isVisible().catch(() => false)) return;

    logger.info('Voltando para a home do portal');
    await this.page.goto(urls.base, { waitUntil: 'domcontentloaded' });
    await this.waitVisible(this.menuTrigger);
  }

  /** Dispara o clique no link do menu mesmo quando ele esta oculto no dropdown. */
  private async clicarLinkDemonstrativo(dataHrefPath: string, label: string): Promise<void> {
    logger.info(`Abrindo ${label} via data-href`);

    const clicked = await this.page.evaluate((path) => {
      const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[data-href]'));
      const link = links.find((el) => el.dataset.href?.includes(path));
      if (!link) return false;
      link.click();
      return true;
    }, dataHrefPath);

    if (!clicked) {
      throw new Error(`Link do demonstrativo nao encontrado no menu: ${label}`);
    }
  }

  /** Clica no link do mes/ano informado (ex.: "01/2026"). */
  async selecionarMesAno(mesAno: MesAno): Promise<void> {
    const link = this.page.locator(this.mesAnoLink, { hasText: mesAno.label }).first();
    await link.waitFor({ state: 'visible' });
    await link.click();

    // O botao "Gerar arquivo" e reaproveitado na pagina: seu href muda via JS
    // apos selecionar o mes. Esperamos o href refletir o mes/ano escolhido
    // (padrao observado: "..._MMYYYY.txt") antes de prosseguir.
    const sufixo = `${mesAno.mes}${mesAno.ano}.txt`;
    await this.page.waitForFunction(
      ({ selector, sufixo }) => {
        const el = document.querySelector(selector) as HTMLAnchorElement | null;
        return !!el?.getAttribute('href')?.includes(sufixo);
      },
      { selector: this.gerarArquivoButton, sufixo }
    );
  }

  /** Clica em "Gerar arquivo" e retorna o download do Playwright. */
  async gerarArquivo(): Promise<Download> {
    const [download] = await Promise.all([
      this.page.waitForEvent('download'),
      this.page.click(this.gerarArquivoButton),
    ]);
    return download;
  }

  /** Fluxo completo: seleciona o mes e baixa o arquivo, retornando o Download. */
  async baixarMesAno(mesAno: MesAno): Promise<Download> {
    logger.info(`Selecionando mes/ano ${mesAno.label}`);
    await this.selecionarMesAno(mesAno);
    return this.gerarArquivo();
  }
}
