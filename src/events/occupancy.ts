import type { Db } from '../db/pool.js';

/**
 * Ponto de extensão (provido por F02, preenchido por F03): vagas ocupadas de um evento (R05).
 * Até F03 registrar o provedor real não existem ingressos, logo 0.
 */
export type OccupancyProvider = (db: Db, eventId: string) => Promise<number>;

let provider: OccupancyProvider = async () => 0;

export function registerOccupancyProvider(fn: OccupancyProvider): void {
  provider = fn;
}

export function occupiedSeats(db: Db, eventId: string): Promise<number> {
  return provider(db, eventId);
}
