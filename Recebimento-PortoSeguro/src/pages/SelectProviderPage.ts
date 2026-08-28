import { Page } from 'playwright';
import { BasePage } from './BasePage.js';
import logger from '../utils/logger.js';
import { humanDelay } from '../utils/retry.js';

export class SelectProviderPage extends BasePage {
  private selectors = {
    providerCard: '.mui-3ah8p9',
    providerCode: '.mui-11mntpf',
    providerName: '.mui-1ifzcaa',
    enterButton: 'button.MuiButton-contained',
    searchInput: 'input[type="text"]'
  };

  constructor(page: Page) {
    super(page);
  }

  async isProviderSelectionPage(): Promise<boolean> {
    try {
      // Verifica se a URL contem "selecionar-prestador"
      const url = await this.getUrl();
      if (url.includes('selecionar-prestador')) {
        return true;
      }

      // Ou se tem os cards de prestador visiveis
      return await this.isVisible(this.selectors.providerCard, 3000);
    } catch {
      return false;
    }
  }

  async selectProviderByCode(prestadorCode: string): Promise<boolean> {
    await humanDelay(1000, 500);

    const cards = await this.page.$$(this.selectors.providerCard);

    for (const card of cards) {
      const codeElement = await card.$(this.selectors.providerCode);
      if (!codeElement) continue;

      const codeText = await codeElement.textContent();
      const codeMatch = codeText?.match(/\d+/);
      const code = codeMatch ? codeMatch[0] : '';

      if (code && code === prestadorCode) {
        const enterButton = await card.$(this.selectors.enterButton);
        if (enterButton) {
          await humanDelay(300, 200);
          await enterButton.click();
          await humanDelay(2000, 1000);
          return true;
        }
      }
    }

    logger.error(`Prestador ${prestadorCode} nao encontrado`);
    return false;
  }

  async getAvailableProviders(): Promise<Array<{ name: string; code: string }>> {
    const providers: Array<{ name: string; code: string }> = [];

    const cards = await this.page.$$(this.selectors.providerCard);

    for (const card of cards) {
      const nameElement = await card.$(this.selectors.providerName);
      const codeElement = await card.$(this.selectors.providerCode);

      const name = nameElement ? await nameElement.textContent() : '';
      const codeText = codeElement ? await codeElement.textContent() : '';

      // Extrai apenas o codigo numerico
      const codeMatch = codeText?.match(/\d+/);
      const code = codeMatch ? codeMatch[0] : '';

      if (name && code) {
        providers.push({ name: name.trim(), code });
      }
    }

    return providers;
  }
}
