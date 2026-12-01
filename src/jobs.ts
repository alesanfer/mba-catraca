/**
 * Jobs de fundo do processo (ex.: despachante do gateway simulado, em F03).
 * Retorna uma função que para todos os jobs.
 */
export function startBackgroundJobs(): () => void {
  const stops: Array<() => void> = [];
  return () => stops.forEach((stop) => stop());
}
