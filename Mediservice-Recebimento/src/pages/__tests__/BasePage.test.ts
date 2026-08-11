import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BasePage } from '../BasePage.js';
import { Page } from 'playwright';

// Mock do logger
vi.mock('@utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock do config
vi.mock('@config/index', () => ({
  config: {
    browser: {
      timeout: 30000
    }
  }
}));

// Classe concreta para testes
class TestPage extends BasePage {
  constructor(page: Page) {
    super(page);
  }
}

describe('BasePage', () => {
  let mockPage: Page;
  let testPage: TestPage;

  beforeEach(() => {
    mockPage = {
      waitForSelector: vi.fn().mockResolvedValue(undefined),
      click: vi.fn().mockResolvedValue(undefined),
      fill: vi.fn().mockResolvedValue(undefined),
      innerText: vi.fn().mockResolvedValue('test content'),
      $: vi.fn().mockResolvedValue({
        isVisible: vi.fn().mockResolvedValue(true)
      }),
      url: vi.fn().mockReturnValue('https://test.com'),
      goto: vi.fn().mockResolvedValue(undefined),
      getAttribute: vi.fn().mockResolvedValue('attribute-value'),
      evaluate: vi.fn().mockResolvedValue(undefined)
    } as unknown as Page;

    testPage = new TestPage(mockPage);
  });

  describe('waitAndClick', () => {
    it('should wait for selector and click', async () => {
      await testPage.waitAndClick('#button');

      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#button', { timeout: 30000 });
      expect(mockPage.click).toHaveBeenCalledWith('#button');
    });
  });

  describe('waitAndFill', () => {
    it('should wait and fill input using evaluate', async () => {
      await testPage.waitAndFill('#input', 'value');

      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#input', { timeout: 30000 });
      expect(mockPage.evaluate).toHaveBeenCalled();
    });
  });

  describe('getText', () => {
    it('should return text content', async () => {
      const text = await testPage.getText('#element');

      expect(text).toBe('test content');
      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#element', { timeout: 30000 });
    });
  });

  describe('isVisible', () => {
    it('should return true if element is visible', async () => {
      const result = await testPage.isVisible('#element');

      expect(result).toBe(true);
    });

    it('should return false if element not found', async () => {
      (mockPage.$ as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await testPage.isVisible('#element');

      expect(result).toBe(false);
    });

    it('should return false on error', async () => {
      (mockPage.$ as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('error'));

      const result = await testPage.isVisible('#element');

      expect(result).toBe(false);
    });
  });

  describe('navigateTo', () => {
    it('should navigate to URL', async () => {
      await testPage.navigateTo('https://example.com');

      expect(mockPage.goto).toHaveBeenCalledWith('https://example.com', {
        waitUntil: 'domcontentloaded',
        timeout: 30000
      });
    });
  });

  describe('getCurrentUrl', () => {
    it('should return current URL', () => {
      const url = testPage.getCurrentUrl();

      expect(url).toBe('https://test.com');
    });
  });

  describe('getAttribute', () => {
    it('should return attribute value', async () => {
      const value = await testPage.getAttribute('#element', 'data-id');

      expect(value).toBe('attribute-value');
      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#element', { timeout: 30000 });
      expect(mockPage.getAttribute).toHaveBeenCalledWith('#element', 'data-id');
    });
  });
});
