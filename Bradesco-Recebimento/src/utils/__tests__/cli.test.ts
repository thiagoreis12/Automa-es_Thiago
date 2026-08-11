import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { getCompanyArg, isInteractive } from '../cli.js';

describe('cli', () => {
  describe('getCompanyArg', () => {
    const originalArgv = process.argv;

    afterEach(() => {
      process.argv = originalArgv;
    });

    it('should return null when no --company argument is provided', () => {
      process.argv = ['node', 'script.js'];
      expect(getCompanyArg()).toBeNull();
    });

    it('should return company name when --company=name is provided', () => {
      process.argv = ['node', 'script.js', '--company=ortodoc'];
      expect(getCompanyArg()).toBe('ortodoc');
    });

    it('should convert company name to lowercase', () => {
      process.argv = ['node', 'script.js', '--company=ORTODOC'];
      expect(getCompanyArg()).toBe('ortodoc');
    });

    it('should handle --company=all', () => {
      process.argv = ['node', 'script.js', '--company=all'];
      expect(getCompanyArg()).toBe('all');
    });

    it('should return first company when multiple --company args are provided', () => {
      process.argv = ['node', 'script.js', '--company=first', '--company=second'];
      expect(getCompanyArg()).toBe('first');
    });

    it('should ignore other arguments', () => {
      process.argv = ['node', 'script.js', '--other=value', '--company=test', '--another=arg'];
      expect(getCompanyArg()).toBe('test');
    });

    it('should handle empty value after --company=', () => {
      process.argv = ['node', 'script.js', '--company='];
      expect(getCompanyArg()).toBe('');
    });
  });

  describe('isInteractive', () => {
    it('should return boolean based on process.stdin.isTTY', () => {
      const result = isInteractive();
      expect(typeof result).toBe('boolean');
    });

    it('should return false when stdin is not TTY', () => {
      const originalIsTTY = process.stdin.isTTY;
      Object.defineProperty(process.stdin, 'isTTY', { value: undefined, configurable: true });

      expect(isInteractive()).toBe(false);

      Object.defineProperty(process.stdin, 'isTTY', { value: originalIsTTY, configurable: true });
    });

    it('should return true when stdin is TTY', () => {
      const originalIsTTY = process.stdin.isTTY;
      Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });

      expect(isInteractive()).toBe(true);

      Object.defineProperty(process.stdin, 'isTTY', { value: originalIsTTY, configurable: true });
    });
  });
});
