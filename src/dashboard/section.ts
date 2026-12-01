import { registerManagementSection } from '../events/management.js';
import { html } from '../web/html.js';

// F07: painel do evento na página de gestão (R12). Só existe dentro de /organizer/events/:id,
// que já aplica requireOrganizer + posse (R13).
registerManagementSection({
  id: 'dashboard',
  order: 20,
  render: () => html`<section data-testid="dashboard"><h2>Painel</h2></section>`,
});
