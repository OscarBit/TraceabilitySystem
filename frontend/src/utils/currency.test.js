import { describe, it, expect } from 'vitest';
import { formatCOP, formatCOPLive, parseCOPInput } from './currency';

describe('currency utilities', () => {
  describe('formatCOP', () => {
    it('returns "-" for null, undefined, empty string, or NaN', () => {
      expect(formatCOP(null)).toBe('-');
      expect(formatCOP(undefined)).toBe('-');
      expect(formatCOP('')).toBe('-');
      expect(formatCOP('abc')).toBe('-');
      expect(formatCOP(NaN)).toBe('-');
    });

    it('formats valid numbers and numeric strings as $XX,XXX.XX COP using en-US', () => {
      expect(formatCOP(60000)).toBe('$60,000.00 COP');
      expect(formatCOP('60000')).toBe('$60,000.00 COP');
      expect(formatCOP(75000.5)).toBe('$75,000.50 COP');
      expect(formatCOP(0)).toBe('$0.00 COP');
      expect(formatCOP(1234567.89)).toBe('$1,234,567.89 COP');
    });
  });

  describe('parseCOPInput', () => {
    it('cleans formatted COP strings and leaves only digits and a single decimal point', () => {
      expect(parseCOPInput('$60,000.00 COP')).toBe('60000.00');
      expect(parseCOPInput('60,000')).toBe('60000');
      expect(parseCOPInput('75000.5')).toBe('75000.5');
      expect(parseCOPInput('12.34.56')).toBe('12.3456');
      expect(parseCOPInput('abc')).toBe('');
      expect(parseCOPInput('')).toBe('');
      expect(parseCOPInput(null)).toBe('');
    });
  });

  describe('formatCOPLive', () => {
    it('formats live typing with $ and thousands separators without forcing .00 decimals', () => {
      expect(formatCOPLive('')).toBe('');
      expect(formatCOPLive(null)).toBe('');
      expect(formatCOPLive('10000')).toBe('$10,000');
      expect(formatCOPLive('1000000')).toBe('$1,000,000');
      expect(formatCOPLive('10000.')).toBe('$10,000.');
      expect(formatCOPLive('10000.5')).toBe('$10,000.5');
      expect(formatCOPLive('10000.50')).toBe('$10,000.50');
      expect(formatCOPLive('0')).toBe('$0');
      expect(formatCOPLive('.5')).toBe('$0.5');
    });
  });
});
