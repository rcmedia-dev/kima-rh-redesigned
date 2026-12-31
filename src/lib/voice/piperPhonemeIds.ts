/**
 * Extrai os IDs de fonemas da saída do piper-phonemize (WASM).
 *
 * A build JS do fonetizador (@diffusionstudio/piper-wasm) devolve uma linha
 * JSON por invocação, com `phoneme_ids` já mapeados; outras builds devolvem
 * `phonemes` (strings) — nesse caso mapeamos com o `phoneme_id_map` da voz.
 * Puro e testável (o worker só faz a plumbing).
 */

export interface PhonemizeOutput {
  phoneme_ids?: unknown;
  phonemes?: unknown;
}

export type PhonemeIdMap = Record<string, number[]>;

export function extractPhonemeIds(
  output: PhonemizeOutput,
  phonemeIdMap: PhonemeIdMap,
): number[] {
  if (Array.isArray(output.phoneme_ids)) {
    return output.phoneme_ids.filter((id): id is number => typeof id === 'number');
  }
  if (Array.isArray(output.phonemes)) {
    const chunks: unknown[] = Array.isArray(output.phonemes[0])
      ? (output.phonemes as unknown[]).flat()
      : output.phonemes;
    const ids: number[] = [];
    for (const phoneme of chunks) {
      if (typeof phoneme !== 'string') continue;
      const mapped = phonemeIdMap[phoneme];
      if (mapped) ids.push(...mapped);
    }
    return ids;
  }
  return [];
}
