import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BasePage } from '../BasePage.js';
import { Page } from 'playwright';

// Mock do logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock do sleep
vi.mock('../../utils/retry.js', () => ({
  sleep: vi.fn().mockResolvedValue(undefined)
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
      textContent: vi.fn().mockResolvedValue('test content'),
      $: vi.fn().mockResolvedValue({
        isVisible: vi.fn().mockResolvedValue(true)
      }),
      url: vi.fn().mockReturnValue('https://test.com'),
      title: vi.fn().mockResolvedValue('Test Title'),
      evaluate: vi.fn().mockResolvedValue('result')
    } as unknown as Page;

    testPage = new TestPage(mockPage);
  });

  describe('waitAndClick', () => {
    it('should wait for selector and click', async () => {
      await testPage.waitAndClick('#button');

      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#button', { timeout: 10000 });
      expect(mockPage.click).toHaveBeenCalledWith('#button');
    });

    it('should use custom timeout', async () => {
      await testPage.waitAndClick('#button', { timeout: 5000 });

      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#button', { timeout: 5000 });
    });
  });

  describe('waitAndFill', () => {
    it('should wait, click and fill', async () => {
      await testPage.waitAndFill('#input', 'value');

      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#input', { timeout: 10000 });
      expect(mockPage.click).toHaveBeenCalledWith('#input');
      expect(mockPage.fill).toHaveBeenCalledWith('#input', 'value');
    });
  });

  describe('getText', () => {
    it('should return text content', async () => {
      const text = await testPage.getText('#element');

      expect(text).toBe('test content');
      expect(mockPage.waitForSelector).toHaveBeenCalledWith('#element', { timeout: 10000 });
    });

    it('should return empty string if no content', async () => {
      (mockPage.textContent as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const text = await testPage.getText('#element');

      expect(text).toBe('');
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

  describe('getUrl', () => {
    it('should return current URL', () => {
      const url = testPage.getUrl();

      expect(url).toBe('https://test.com');
    });
  });

  describe('getTitle', () => {
    it('should return page title', async () => {
      const title = await testPage.getTitle();

      expect(title).toBe('Test Title');
    });
  });

  describe('evaluate', () => {
    it('should execute JavaScript', async () => {
      const result = await testPage.evaluate('return 1');

      expect(result).toBe('result');
      expect(mockPage.evaluate).toHaveBeenCalledWith('return 1');
    });
  });

  describe('getPage', () => {
    it('should return the Page instance', () => {
      expect(testPage.getPage()).toBe(mockPage);
    });
  });
});
