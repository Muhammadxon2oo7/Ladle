const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
export const number = (value: number) => whole.format(value);
/** A number with its noun: 1 kitchen, 88 kitchens. */
export const count = (value: number, one: string, many = `${one}s`) => `${number(value)} ${value === 1 ? one : many}`;
export const percent = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`;
/** A change with a real minus sign: −24%, +3%, 0%. */
export const change = (value: number) => {
  const rounded = Math.round(value * 100);
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${Math.abs(rounded)}%`;
};
export const yearLabel = (year: number) => `${year}–${String(year + 1).slice(2)}`;
