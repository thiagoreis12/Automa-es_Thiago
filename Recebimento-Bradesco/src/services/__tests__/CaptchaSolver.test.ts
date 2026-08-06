import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock config
vi.mock('../../config/index.js', () => ({
  config: {
    capsolver: {
      apiKey: 'test-api-key',
      apiUrl: 'https://api.capsolver.com'
    }
  }
}));

// Mock logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock global fetch
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('CaptchaSolver', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should export captchaSolver singleton', async () => {
    const { captchaSolver } = await import('../CaptchaSolver.js');
    expect(captchaSolver).toBeDefined();
  });

  describe('solveRecaptchaV2', () => {
    it('should return null when API key is not configured', async () => {
      vi.resetModules();
      vi.mock('../../config/index.js', () => ({
        config: {
          capsolver: {
            apiKey: '',
            apiUrl: 'https://api.capsolver.com'
          }
        }
      }));

      const { captchaSolver } = await import('../CaptchaSolver.js');
      const result = await captchaSolver.solveRecaptchaV2(
        'https://example.com',
        'site-key-123'
      );

      expect(result).toBeNull();
    });

    it('should create task and wait for result', async () => {
      vi.resetModules();
      vi.mock('../../config/index.js', () => ({
        config: {
          capsolver: {
            apiKey: 'test-api-key',
            apiUrl: 'https://api.capsolver.com'
          }
        }
      }));

      // Mock createTask response
      mockFetch.mockResolvedValueOnce({
        json: vi.fn().mockResolvedValue({
          errorId: 0,
          taskId: 'task-123'
        })
      });

      // Mock getTaskResult response (ready)
      mockFetch.mockResolvedValueOnce({
        json: vi.fn().mockResolvedValue({
          errorId: 0,
          status: 'ready',
          solution: {
            gRecaptchaResponse: 'recaptcha-token-xyz'
          }
        })
      });

      const { captchaSolver } = await import('../CaptchaSolver.js');
      const result = await captchaSolver.solveRecaptchaV2(
        'https://example.com',
        'site-key-123',
        true
      );

      expect(result).toBe('recaptcha-token-xyz');
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('should return null when task creation fails', async () => {
      vi.resetModules();
      vi.mock('../../config/index.js', () => ({
        config: {
          capsolver: {
            apiKey: 'test-api-key',
            apiUrl: 'https://api.capsolver.com'
          }
        }
      }));

      mockFetch.mockResolvedValue({
        json: vi.fn().mockResolvedValue({
          errorId: 1,
          errorCode: 'ERROR_INVALID_API_KEY',
          errorDescription: 'Invalid API key'
        })
      });

      const { captchaSolver } = await import('../CaptchaSolver.js');
      const result = await captchaSolver.solveRecaptchaV2(
        'https://example.com',
        'site-key-123'
      );

      expect(result).toBeNull();
    });

    it('should return null when task fails', async () => {
      vi.resetModules();
      vi.mock('../../config/index.js', () => ({
        config: {
          capsolver: {
            apiKey: 'test-api-key',
            apiUrl: 'https://api.capsolver.com'
          }
        }
      }));

      // Mock createTask response
      mockFetch.mockResolvedValueOnce({
        json: vi.fn().mockResolvedValue({
          errorId: 0,
          taskId: 'task-123'
        })
      });

      // Mock getTaskResult response (failed)
      mockFetch.mockResolvedValueOnce({
        json: vi.fn().mockResolvedValue({
          errorId: 0,
          status: 'failed'
        })
      });

      const { captchaSolver } = await import('../CaptchaSolver.js');
      const result = await captchaSolver.solveRecaptchaV2(
        'https://example.com',
        'site-key-123'
      );

      expect(result).toBeNull();
    });

    it('should handle API errors gracefully', async () => {
      vi.resetModules();
      vi.mock('../../config/index.js', () => ({
        config: {
          capsolver: {
            apiKey: 'test-api-key',
            apiUrl: 'https://api.capsolver.com'
          }
        }
      }));

      mockFetch.mockRejectedValue(new Error('Network error'));

      const { captchaSolver } = await import('../CaptchaSolver.js');
      const result = await captchaSolver.solveRecaptchaV2(
        'https://example.com',
        'site-key-123'
      );

      expect(result).toBeNull();
    });

    it('should handle processing status and poll again', async () => {
      vi.resetModules();
      vi.mock('../../config/index.js', () => ({
        config: {
          capsolver: {
            apiKey: 'test-api-key',
            apiUrl: 'https://api.capsolver.com'
          }
        }
      }));

      // Mock createTask response
      mockFetch.mockResolvedValueOnce({
        json: vi.fn().mockResolvedValue({
          errorId: 0,
          taskId: 'task-123'
        })
      });

      // Mock getTaskResult responses (processing then ready)
      mockFetch.mockResolvedValueOnce({
        json: vi.fn().mockResolvedValue({
          errorId: 0,
          status: 'processing'
        })
      });

      mockFetch.mockResolvedValueOnce({
        json: vi.fn().mockResolvedValue({
          errorId: 0,
          status: 'ready',
          solution: {
            gRecaptchaResponse: 'token-after-processing'
          }
        })
      });

      const { captchaSolver } = await import('../CaptchaSolver.js');
      const result = await captchaSolver.solveRecaptchaV2(
        'https://example.com',
        'site-key-123'
      );

      expect(result).toBe('token-after-processing');
    });
  });
});
