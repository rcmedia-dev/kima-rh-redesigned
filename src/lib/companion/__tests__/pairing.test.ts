import { describe, expect, it } from 'vitest';
import {
  COMPANION_CHANNEL_PREFIX,
  PAIRING_TTL_SECONDS,
  buildCompanionUrl,
  randomToken,
  sha256Hex,
} from '../pairing';

describe('Companheiro Kima — pareamento', () => {
  it('gera tokens URL-safe, únicos e com entropia suficiente', () => {
    const a = randomToken(24);
    const b = randomToken(24);
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(a.length).toBeGreaterThanOrEqual(32);
  });

  it('calcula SHA-256 em hexadecimal', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(await sha256Hex('abc')).toBe(await sha256Hex('abc'));
    expect(await sha256Hex('abd')).not.toBe(await sha256Hex('abc'));
  });

  it('constrói o URL do QR na rota do companheiro', () => {
    expect(buildCompanionUrl('a b', 'https://app.exemplo.pt')).toBe(
      'https://app.exemplo.pt/#/companion?pair=a%20b',
    );
    expect(buildCompanionUrl('tok_1', 'https://app.exemplo.pt/')).toBe(
      'https://app.exemplo.pt/#/companion?pair=tok_1',
    );
  });

  it('usa prazos e prefixo de canal estáveis', () => {
    expect(PAIRING_TTL_SECONDS).toBe(300);
    expect(COMPANION_CHANNEL_PREFIX).toBe('companion:');
  });
});
