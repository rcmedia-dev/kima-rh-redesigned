import { describe, expect, it } from 'vitest';
import { ALL_PERMISSIONS, NO_PERMISSIONS } from '../../permissions';
import { normalizeVoiceText, toSpeechText } from '../normalizer';
import { classifyByCatalog } from '../classifier';
import { transition } from '../session';
import { matchWakeWord, matchWakeWordAny } from '../wakeWord';
import { parseConfirmation, suggestClosestCommand } from '../clarify';

describe('Kima Voice — normalizador PT-AO', () => {
  it('remove a wake word e converte valores falados', () => {
    expect(normalizeVoiceText('Assistente Kima, simula a folha com cinquenta mil')).toBe(
      'simula a folha com 50000',
    );
    expect(normalizeVoiceText('assistente quima quem faltou mais de três vezes')).toBe(
      'quem faltou mais de 3 vezes',
    );
  });

  it('não altera texto bem escrito', () => {
    const text = 'Quem faltou mais de 3 vezes em Dezembro?';
    expect(normalizeVoiceText(text)).toBe(text);
  });

  it('prepara texto falável a partir do lead Markdown', () => {
    expect(toSpeechText('Há **3 pedidos** pendentes. Segunda frase. Terceira frase.')).toBe(
      'Há 3 pedidos pendentes. Segunda frase.',
    );
  });
});

describe('Kima Voice — sessão (FSM)', () => {
  it('percorre o ciclo principal e ignora eventos inválidos', () => {
    expect(transition('disabled', 'ENABLE')).toBe('standby');
    expect(transition('standby', 'WAKE')).toBe('listening');
    expect(transition('listening', 'SPEECH_FINAL')).toBe('processing');
    expect(transition('processing', 'DONE')).toBe('speaking');
    expect(transition('speaking', 'SPEAK_DONE')).toBe('standby');
    expect(transition('standby', 'SPEECH_FINAL')).toBe('standby');
    expect(transition('listening', 'DISABLE')).toBe('disabled');
  });
});

describe('Kima Voice — classificador BM25 (reserva)', () => {
  it('reconhece intenções fora das regras primárias', () => {
    expect(classifyByCatalog('Qual é o total de INSS deste mês?', ALL_PERMISSIONS)?.intent).toBe(
      'payroll.inss',
    );
    expect(classifyByCatalog('Quais são os próximos feriados?', ALL_PERMISSIONS)?.intent).toBe(
      'events.holidays',
    );
  });

  it('respeita permissões: sem payroll nunca classifica folha', () => {
    expect(classifyByCatalog('Qual é o total de INSS deste mês?', NO_PERMISSIONS)).toBeNull();
  });

  it('devolve null para texto sem relação', () => {
    expect(classifyByCatalog('xpto zzz qqq', ALL_PERMISSIONS)).toBeNull();
  });
});

describe('Kima Voice — wake word', () => {
  it('detecta "assistente kima" e variantes fonéticas do STT', () => {
    expect(matchWakeWord('Assistente Kima')).toEqual({ matched: true, command: '' });
    expect(matchWakeWord('olá assistente quima')).toEqual({ matched: true, command: '' });
    expect(matchWakeWord('então, assistente cima')).toEqual({ matched: true, command: '' });
    expect(matchWakeWord('assistente clima')).toEqual({ matched: true, command: '' });
    expect(matchWakeWord('assistente tema')).toEqual({ matched: true, command: '' });
    expect(matchWakeWord('assistente queima')).toEqual({ matched: true, command: '' });
    expect(matchWakeWord('assistência kima')).toEqual({ matched: true, command: '' });
    expect(matchWakeWord('assistente ki,ma')).toEqual({ matched: true, command: '' });
    expect(matchWakeWord('ssistente kim,a')).toEqual({ matched: true, command: '' });
  });

  it('extrai o comando dito logo após a wake word', () => {
    expect(matchWakeWord('Assistente Kima, quem faltou mais de 3 vezes?')).toEqual({
      matched: true,
      command: 'quem faltou mais de 3 vezes?',
    });
  });

  it('detecta em qualquer alternativa ou janela combinada', () => {
    expect(
      matchWakeWordAny(['texto qualquer', 'assistente quima, mostra os ativos']),
    ).toEqual({
      matched: true,
      command: 'mostra os ativos',
    });
  });

  it('ignora frases normais sem wake word', () => {
    expect(matchWakeWord('Mostra os funcionários ativos')).toEqual({
      matched: false,
      command: '',
    });
    expect(matchWakeWord('Qual é o clima hoje?')).toEqual({
      matched: false,
      command: '',
    });
    expect(matchWakeWord('assistente administrativo')).toEqual({
      matched: false,
      command: '',
    });
  });
});

describe('Kima Voice — esclarecimento e confirmação', () => {
  it('sugere a função mais próxima considerando o contexto do ecrã', () => {
    const s = suggestClosestCommand(
      'quem falto mais de tres',
      ['Quem faltou mais de 3 vezes este mês?'],
      ALL_PERMISSIONS,
    );
    expect(s?.phrase).toBe('Quem faltou mais de 3 vezes este mês?');
  });

  it('respeita permissões ao sugerir comandos do catálogo', () => {
    const s = suggestClosestCommand('simula a fola de pagamento', [], NO_PERMISSIONS);
    expect(s).toBeNull();
  });

  it('classifica respostas de confirmação sim / não / outro', () => {
    expect(parseConfirmation('Sim')).toBe('yes');
    expect(parseConfirmation('isso mesmo')).toBe('yes');
    expect(parseConfirmation('Não')).toBe('no');
    expect(parseConfirmation('nao obrigado')).toBe('no');
    expect(parseConfirmation('mostra os funcionários ativos')).toBe('other');
  });
});
