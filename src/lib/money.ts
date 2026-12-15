/** Formata um valor monetário inteiro: 480000 → "480.000". */
export const formatMoney = (value: number) => {
  const rounded = Math.round(Math.abs(value));
  if (rounded === 0) return '0';
  return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

/** Valor monetário com a moeda: 480000 → "480.000 AOA". */
export const formatAOA = (value: number) => `${formatMoney(value)} AOA`;

/** Remove tudo o que não seja dígito. */
export const digitsOnly = (value: string) => value.replace(/\D/g, '');

/** Converte texto formatado ("480.000") num número (480000). */
export const parseMoney = (value: string) => {
  const digits = digitsOnly(value);
  return digits === '' ? 0 : Number(digits);
};

/**
 * Máscara de digitação: mantém os dígitos, tira os zeros à frente
 * e mete os pontos de milhar. Campo vazio devolvem string vazia.
 * Ex.: "0150000" → "150.000"; "" → ""; "0" → "".
 */
export const maskMoneyInput = (value: string) => {
  const digits = digitsOnly(value).replace(/^0+/, '');
  if (digits === '') return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};
