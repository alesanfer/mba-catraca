import { pool } from '../db/pool.js';
import { registerManagementSection } from '../events/management.js';
import { formatBRL } from '../events/format.js';
import { html } from '../web/html.js';
import { getDashboard } from './service.js';

// F07: painel do evento na página de gestão (R12). Só existe dentro de /organizer/events/:id,
// que já aplica requireOrganizer + posse (R13).
registerManagementSection({
  id: 'dashboard',
  order: 20,
  render: async ({ event }) => {
    const d = await getDashboard(pool, event);
    return html`<section data-testid="dashboard">
<h2>Painel</h2>
<table>
  <tr><th>Confirmados</th><td data-testid="dash-confirmed">${d.confirmed}</td></tr>
  <tr><th>Pendentes</th><td data-testid="dash-pending">${d.pending}</td></tr>
  <tr><th>Check-ins</th><td data-testid="dash-checkins">${d.checkins}</td></tr>
  <tr><th>Vagas disponíveis</th><td data-testid="dash-available">${d.available}</td></tr>
  <tr><th>Receita</th><td data-testid="dash-revenue">${formatBRL(d.revenueCents)}</td></tr>
  <tr><th>Estornados</th><td data-testid="dash-refunded">${d.refunded}</td></tr>
</table>
</section>`;
  },
});
