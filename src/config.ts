export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://catraca:catraca@localhost:5432/catraca',
  gatewayMode: process.env.GATEWAY_MODE ?? 'simulated',
  /** Multiplica os atrasos do gateway simulado. 1 = tabela do brief (modo do avaliador). */
  gatewayDelayScale: Number(process.env.GATEWAY_DELAY_SCALE ?? 1),
  gatewayPollMs: Number(process.env.GATEWAY_POLL_MS ?? 200),
  partnerApiKey: process.env.PARTNER_API_KEY ?? 'catraca-partner-key-2026',
};
