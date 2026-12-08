export function normalizeName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}
export function municipalToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
/** Data local de um instante ISO, no fuso do município, como AAAA-MM-DD. */
export function municipalDate(value: string) {
  return municipalToday(new Date(value));
}
/** Dias corridos entre o instante e agora; negativo quando está no futuro. */
export function daysSince(value: string, now: Date) {
  return (now.getTime() - Date.parse(value)) / 86400000;
}
export function documentDigits(value: string | null | undefined) {
  const digits = value?.replace(/\D/g, "") ?? "";
  return digits.length === 14 ? digits : null;
}
