import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock axios instance
const mockPost = vi.fn();
const mockAxiosCreate = vi.fn().mockReturnValue({
  post: mockPost
});

// Mock axios
vi.mock('axios', () => ({
  default: {
    create: () => mockAxiosCreate()
  }
}));

// Mock logger
vi.mock('../../utils/logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock config
// gemini fica com apiKey vazia para forcar o caminho do CapMonster nos testes
vi.mock('../../config/index.js', () => ({
  config: {
    gemini: {
      apiKey: '',
      model: 'gemini-2.0-flash'
    },
    capmonster: {
      apiKey: 'test-api-key',
      apiUrl: 'https://api.capmonster.cloud'
    }
  }
}));

describe('CaptchaSolver', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // mockReset limpa a fila de mockResolvedValueOnce (clearAllMocks nao limpa),
    // evitando vazamento de respostas enfileiradas entre testes.
    mockPost.mockReset();
    mockAxiosCreate.mockReturnValue({
      post: mockPost
    });
  });

  describe('solveImageCaptcha', () => {
    it('should create task and poll for result', async () => {
      // First call: createTask returns taskId
      mockPost.mockResolvedValueOnce({
        data: {
          errorId: 0,
          taskId: 12345
        }
      });

      // Second call: getTaskResult returns ready with solution
      mockPost.mockResolvedValueOnce({
        data: {
          errorId: 0,
          status: 'ready',
          solution: { text: 'ABC123' }
        }
      });

      const { CaptchaSolver } = await import('../CaptchaSolver.js');
      const solver = new CaptchaSolver();

      const result = await solver.solveImageCaptcha('base64image');

      expect(result).toBe('ABC123');
      expect(mockPost).toHaveBeenCalledTimes(2);
    });

    it('should throw error if createTask returns error', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          errorId: 1,
          errorCode: 'ERROR_KEY_INVALID',
          errorDescription: 'Invalid API key'
        }
      });

      const { CaptchaSolver } = await import('../CaptchaSolver.js');
      const solver = new CaptchaSolver();

      // O solver engole o erro do CapMonster e, sem outro solver disponivel,
      // lanca o erro generico final.
      await expect(solver.solveImageCaptcha('base64')).rejects.toThrow(
        /Nenhum solver/
      );
    });

    it('should throw error if no taskId returned', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          errorId: 0
          // No taskId
        }
      });

      const { CaptchaSolver } = await import('../CaptchaSolver.js');
      const solver = new CaptchaSolver();

      await expect(solver.solveImageCaptcha('base64')).rejects.toThrow(
        /Nenhum solver/
      );
    });

    it('should throw error if getTaskResult returns error', async () => {
      // First call: createTask returns taskId
      mockPost.mockResolvedValueOnce({
        data: {
          errorId: 0,
          taskId: 12345
        }
      });

      // Second call: getTaskResult returns error
      mockPost.mockResolvedValueOnce({
        data: {
          errorId: 1,
          errorCode: 'ERROR_CAPTCHA_UNSOLVABLE',
          errorDescription: 'Could not solve captcha'
        }
      });

      const { CaptchaSolver } = await import('../CaptchaSolver.js');
      const solver = new CaptchaSolver();

      await expect(solver.solveImageCaptcha('base64')).rejects.toThrow(
        /Nenhum solver/
      );
    });
  });

  describe('validation', () => {
    it('should instantiate reading keys from config', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          errorId: 0,
          taskId: 12345
        }
      });

      mockPost.mockResolvedValueOnce({
        data: {
          errorId: 0,
          status: 'ready',
          solution: { text: 'TEST' }
        }
      });

      const { CaptchaSolver } = await import('../CaptchaSolver.js');
      const solver = new CaptchaSolver();

      expect(solver).toBeDefined();
    });

    it('should use CapMonster key from config', async () => {
      mockPost.mockResolvedValueOnce({
        data: {
          errorId: 0,
          taskId: 12345
        }
      });

      mockPost.mockResolvedValueOnce({
        data: {
          errorId: 0,
          status: 'ready',
          solution: { text: 'TEST12' }
        }
      });

      const { CaptchaSolver } = await import('../CaptchaSolver.js');
      const solver = new CaptchaSolver();
      const result = await solver.solveImageCaptcha('base64');

      expect(result).toBe('TEST12');
      expect(mockPost).toHaveBeenCalledWith('/createTask', expect.objectContaining({
        clientKey: 'test-api-key'
      }));
    });
  });
});
