import { describe, expect, it } from 'vitest';
import { normalizeTextForSpeech, numberToPortugueseWords } from '../speechText';

describe('Kima Voice — normalizeTextForSpeech (TTS PT-AO)', () => {
  it('resolve letras opcionais entre parênteses sem ler parênteses', () => {
    expect(
      normalizeTextForSpeech('O Cornélio Teixeira tem duas casas e os donos podem ser mau(s).'),
    ).toBe('O Cornélio Teixeira tem duas casas e os donos podem ser maus.');
    expect(normalizeTextForSpeech('aluno(a)')).toBe('aluna');
    expect(normalizeTextForSpeech('senhor(a)')).toBe('senhora');
    expect(normalizeTextForSpeech('amigo(a)')).toBe('amiga');
    expect(normalizeTextForSpeech('utilizador(es)')).toBe('utilizadores');
    expect(normalizeTextForSpeech('casa(s)')).toBe('casas');
  });

  it('respeita singular e plural quando há número imediatamente antes', () => {
    expect(normalizeTextForSpeech('Há **1 pedido(s)** pendente(s).')).toBe('Há um pedido pendente.');
    expect(normalizeTextForSpeech('Há **3 pedido(s)** pendentes.')).toBe('Há três pedidos pendentes.');
    expect(normalizeTextForSpeech('1 colaborador(es) e 2 colaborador(es)')).toBe(
      'um colaborador e dois colaboradores',
    );
    expect(normalizeTextForSpeech('1 exceção(ões) e 3 exceção(ões)')).toBe(
      'um exceção e três exceções',
    );
  });

  it('expande abreviaturas, moeda angolana, siglas e símbolos', () => {
    expect(normalizeTextForSpeech('Folha: 1.250.000 AOA (+12,5%)')).toBe(
      'Folha: um milhão duzentos e cinquenta mil kwanzas, mais doze vírgula cinco por cento',
    );
    expect(normalizeTextForSpeech('Taxa: +5 p.p. vs mês anterior')).toBe(
      'Taxa: mais cinco pontos percentuais versus mês anterior',
    );
    expect(normalizeTextForSpeech('Total de INSS e IRT s/ IBAN')).toBe(
      'Total de I N S S e I R T sem IBAN',
    );
    expect(normalizeTextForSpeech('Começam em ≤ 7d e 3/10 concluídos')).toBe(
      'Começam em menor ou igual a sete dias e três de dez concluídos',
    );
  });

  it('converte inteiros em palavras de Português de Angola', () => {
    expect(numberToPortugueseWords(0)).toBe('zero');
    expect(numberToPortugueseWords(16)).toBe('dezasseis');
    expect(numberToPortugueseWords(100)).toBe('cem');
    expect(numberToPortugueseWords(1000)).toBe('mil');
    expect(numberToPortugueseWords(1250000)).toBe('um milhão duzentos e cinquenta mil');
  });
});
