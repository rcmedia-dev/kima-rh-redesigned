/** Formata um valor monetário inteiro: 480000 → "480.000". */
export const formatMoney = (value: number) => {
  const rounded = Math.round(Math.abs(value));
  if (rounded === 0) return '0';
  return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};
