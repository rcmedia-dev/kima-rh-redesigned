import { describe, expect, it } from 'vitest';
import { maskMoneyInput, parseMoney } from '../money';

describe('maskMoneyInput', () => {
  it('mete os pontos de milhar ao digitar', () => {
    expect(maskMoneyInput('150000')).toBe('150.000');
    expect(maskMoneyInput('1500')).toBe('1.500');
    expect(maskMoneyInput('12')).toBe('12');
  });

  it('tira os zeros à frente', () => {
    expect(maskMoneyInput('0150000')).toBe('150.000');
    expect(maskMoneyInput('00012')).toBe('12');
  });

  it('permite apagar o campo por completo', () => {
    expect(maskMoneyInput('')).toBe('');
    expect(maskMoneyInput('0')).toBe('');
    expect(maskMoneyInput('000')).toBe('');
  });

  it('o valor continua a ler bem com parseMoney', () => {
    expect(parseMoney(maskMoneyInput('0150000'))).toBe(150000);
    expect(parseMoney('')).toBe(0);
  });
});
