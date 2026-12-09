import Decimal from 'decimal.js';
import type { RoundingRule } from './types';

/**
 * Aritmética decimal para o motor salarial.
 *
 * O Kima RH nunca usa `Math.round` nas etapas monetárias: os valores são
 * mantidos em `Decimal` e só são arredondados na saída, segundo a política
 * configurada. Isto evita diferenças acumuladas de cêntimos.
 */
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

const ROUNDING_MODES = {
  halfUp: Decimal.ROUND_HALF_UP,
  halfEven: Decimal.ROUND_HALF_EVEN,
  down: Decimal.ROUND_DOWN,
  up: Decimal.ROUND_UP,
} as const;

export const D = (value: Decimal.Value): Decimal => new Decimal(value);

export const ZERO = D(0);

export const roundDecimal = (value: Decimal, rounding: RoundingRule): Decimal =>
  value.toDecimalPlaces(rounding.decimalPlaces, ROUNDING_MODES[rounding.mode]);

export const roundMoney = (value: Decimal, rounding: RoundingRule): number =>
  roundDecimal(value, rounding).toNumber();

/** Converte uma percentagem (ex.: 16) em fracção decimal (ex.: 0.16). */
export const percent = (value: number): Decimal => D(value).div(100);

export const sumDecimals = (values: Decimal[]): Decimal =>
  values.reduce((total, value) => total.plus(value), ZERO);

export const maxZero = (value: Decimal): Decimal => (value.isNegative() ? ZERO : value);

export { Decimal };
