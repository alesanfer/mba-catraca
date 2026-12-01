import { startGatewayDispatcher } from './tickets/gateway.js';

/**
 * Jobs de fundo do processo. Retorna uma função que para todos.
 * - F03: despachante das respostas do gateway simulado.
 */
export function startBackgroundJobs(): () => void {
  const stops: Array<() => void> = [startGatewayDispatcher()];
  return () => stops.forEach((stop) => stop());
}
