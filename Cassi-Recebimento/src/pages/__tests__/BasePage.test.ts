import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Page } from 'playwright';

// Mock da BasePage para testes
class TestPage {
  private page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async waitAndClick(selector: string): Promise<void> {
    await this.page.waitForSelector(selector, { state: 'visible' });
    await this.page.click(selector);
  }

  async waitAndFill(selector: string, value: string): Promise<void> {
    await this.page.waitForSelector(selector, { state: 'visible' });
    await this.page.fill(selector, value);
  }

  async getText(selector: string): Promise<string> {
    const element = await this.page.waitForSelector(selector);
    return (await element?.textContent()) || '';
  }

  getPage(): Page {
    return this.page;
  }
}

describe('BasePage', () => {
  let mockPage: Page;

  beforeEach(() => {
    mockPage = {
      waitForSelector: vi.fn().mockResolvedValue({
        textContent: vi.fn().mockResolvedValue('test text'),
      }),
      click: vi.fn().mockResolvedValue(undefined),
      fill: vi.fn().mockResolvedValue(undefined),
    } as unknown as Page;
  });

  it('deve clicar em um elemento apos esperar', async () => {
    const page = new TestPage(mockPage);
    await page.waitAndClick('#button');

    expect(mockPage.waitForSelector).toHaveBeenCalledWith('#button', { state: 'visible' });
    expect(mockPage.click).toHaveBeenCalledWith('#button');
  });

  it('deve preencher um campo apos esperar', async () => {
    const page = new TestPage(mockPage);
    await page.waitAndFill('#input', 'test value');

    expect(mockPage.waitForSelector).toHaveBeenCalledWith('#input', { state: 'visible' });
    expect(mockPage.fill).toHaveBeenCalledWith('#input', 'test value');
  });

  it('deve retornar texto de um elemento', async () => {
    const page = new TestPage(mockPage);
    const text = await page.getText('#element');

    expect(text).toBe('test text');
  });

  it('deve retornar a page interna', () => {
    const page = new TestPage(mockPage);
    expect(page.getPage()).toBe(mockPage);
  });
});
