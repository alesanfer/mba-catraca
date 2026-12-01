#!/usr/bin/env node
// Executa os passos 2–16 do "Fluxo do avaliador" (docs/brief.md) contra o produto rodando, com o gateway em tempo real.
// Uso: npm run up && node scripts/fluxo-avaliador.mjs   (WEB, API e KEY podem ser sobrescritos por variáveis de ambiente)
// Os passos 1 (subir), 17 (gates/down/up) e 18 (artefatos) são feitos à parte. Duração: ~2 min por causa dos cartões lentos.

const WEB = process.env.WEB ?? `http://localhost:${process.env.CATRACA_PORT ?? 3333}`;
const API = process.env.API ?? WEB;
const KEY = process.env.KEY ?? 'catraca-partner-key-2026';
const SEED = { A: 'org.a@catraca.dev', B: 'org.b@catraca.dev', P: 'participante@catraca.dev', password: 'catraca123' };

let failures = 0;
const t0 = Date.now();
const ts = () => `${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s`;
function check(label, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ts()} ${ok ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`);
}
const step = (n, title) => console.log(`\n${ts()} ── Passo ${n}: ${title}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeoutMs, stepMs = 250) {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return { ok: true, ms: Date.now() - start, value: v };
    if (Date.now() - start > timeoutMs) return { ok: false, ms: Date.now() - start };
    await sleep(stepMs);
  }
}

function localDateTime(days, hour = 21) {
  const d = new Date(Date.now() + days * 86_400_000 - 3 * 3_600_000);
  return `${d.toISOString().slice(0, 10)}T${String(hour).padStart(2, '0')}:00`;
}
const NEXT_MONTH = localDateTime(32);
const tag = Date.now().toString(36).slice(-5);

// ---- sessão HTTP com cookie ----
class Browser {
  cookie = '';
  async req(method, path, form) {
    const res = await fetch(WEB + path, {
      method,
      redirect: 'manual',
      headers: { cookie: this.cookie, ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
      body: form ? new URLSearchParams(form).toString() : undefined,
    });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) {
      const [pair] = c.split(';');
      if (pair.startsWith('sid=')) this.cookie = pair.endsWith('=') ? '' : pair;
    }
    return { status: res.status, location: res.headers.get('location'), body: await res.text() };
  }
  get(path) { return this.req('GET', path); }
  post(path, form = {}) { return this.req('POST', path, form); }
  async login(email) {
    const r = await this.post('/login', { email, password: SEED.password });
    if (r.status !== 302) throw new Error(`login falhou: ${email}`);
  }
}
const api = async (method, path, { body, key = KEY } = {}) => {
  const headers = {};
  if (key !== null) headers['x-api-key'] = key;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
};
const listing = async () => (await api('GET', '/api/partner/events')).json;
const ticket = async (id) => (await api('GET', `/api/partner/tickets/${id}`)).json;
const buyApi = (eventId, card, email = `fluxo-${tag}@example.com`) =>
  api('POST', `/api/partner/events/${eventId}/purchases`, { body: { buyerEmail: email, cardNumber: card } });
const testid = (html, id) =>
  [...html.matchAll(new RegExp(`data-testid="${id}"[^>]*>([\\s\\S]*?)</(?:td|div|span|p|strong)>`, 'g'))].map((m) =>
    m[1].replace(/<[^>]+>/g, '').trim(),
  );
const panel = async (b, id) => {
  const h = (await b.get(`/organizer/events/${id}`)).body;
  const v = (k) => testid(h, `dash-${k}`)[0];
  return { confirmados: v('confirmed'), pendentes: v('pending'), checkins: v('checkins'), vagas: v('available'), receita: v('revenue'), estornados: v('refunded') };
};
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function createEvent(b, { name, capacity, price, startsAt = NEXT_MONTH }) {
  const r = await b.post('/organizer/events', { name, venue: 'Bar do Fluxo', startsAt, capacity: String(capacity), price });
  const m = /\/organizer\/events\/([^?]+)/.exec(r.location ?? '');
  return { status: r.status, id: m?.[1], body: r.body };
}
const publish = (b, id) => b.post(`/organizer/events/${id}/publish`);
const checkin = async (b, id, code) => testid((await b.post(`/organizer/events/${id}/checkin`, { code })).body, 'checkin-result')[0];

async function main() {
  console.log(`Fluxo do avaliador contra WEB=${WEB} API=${API}`);
  const A = new Browser(); await A.login(SEED.A);
  const B = new Browser(); await B.login(SEED.B);
  const anon = new Browser();

  step(2, 'E1 em rascunho fora da vitrine e da API');
  const e1Name = `Jazz no Porão ${tag}`;
  const e1 = await createEvent(A, { name: e1Name, capacity: 2, price: '100,00' });
  const E1 = e1.id;
  check('E1 criado como rascunho', e1.status === 302 && !!E1, E1);
  check('vitrine (deslogado) não mostra E1', !(await anon.get('/')).body.includes(e1Name));
  check('listagem da API não mostra E1', !(await listing()).some((e) => e.id === E1));

  step(3, 'data de ontem é rejeitada');
  const past = await createEvent(A, { name: `Ontem ${tag}`, capacity: 2, price: '10,00', startsAt: localDateTime(-1) });
  check('criação com data de ontem rejeitada', past.status === 422 && past.body.includes('A data de início precisa estar no futuro.'), `HTTP ${past.status}`);

  step(4, 'publicar E1');
  await publish(A, E1);
  check('vitrine mostra E1', (await anon.get('/')).body.includes(e1Name));
  const l4 = (await listing()).find((e) => e.id === E1);
  check('API: availableSeats 2 e priceCents 10000', l4?.availableSeats === 2 && l4?.priceCents === 10000, JSON.stringify(l4));

  step(5, 'participante novo compra E1 na vitrine com 4000000000000001');
  const N = new Browser();
  const email = `novo-${tag}@example.com`;
  const su = await N.post('/signup', { name: `Novo ${tag}`, email, password: 'senha123' });
  check('conta criada pela interface', su.status === 302);
  const buyStart = Date.now();
  const p5 = await N.post(`/events/${E1}/purchase`, { cardNumber: '4000000000000001' });
  check('compra respondida sem esperar o gateway', p5.status === 302, `${Date.now() - buyStart} ms`);
  const mt = (await N.get('/my-tickets')).body;
  const C1 = testid(mt, 'ticket-code')[0];
  check('Meus ingressos: evento, pendente e código', mt.includes(e1Name) && testid(mt, 'ticket-status')[0] === 'pendente' && /^[A-Z0-9]{8}$/.test(C1 ?? ''), `C1=${C1}`);
  const conf5 = await until(async () => testid((await N.get('/my-tickets')).body, 'ticket-status')[0] === 'confirmado', 5000 - (Date.now() - buyStart));
  check('confirmado em até 5 s (recarregando)', conf5.ok, `${Date.now() - buyStart} ms`);

  step(6, 'compra pela API com 4000000000000004');
  const r6 = await buyApi(E1, '4000000000000004', 't2@example.com');
  const t6 = Date.now();
  const T2 = r6.json.ticketId, C2 = r6.json.code;
  check('202 pending', r6.status === 202 && r6.json.status === 'pending', JSON.stringify(r6.json));
  check('listagem: availableSeats 0', (await listing()).find((e) => e.id === E1)?.availableSeats === 0);

  step(7, 'esgotado antes de 30 s');
  const r7 = await buyApi(E1, '4000000000000001');
  check('API 409 sold_out', r7.status === 409 && sameJson(r7.json, { error: 'sold_out' }), JSON.stringify(r7.json));
  check('vitrine exibe "Ingressos esgotados" para o participante', (await N.get(`/events/${E1}`)).body.includes('Ingressos esgotados'));
  check('ainda dentro de 30 s do passo 6', Date.now() - t6 < 30000, `${Date.now() - t6} ms`);

  step(8, 'após 45 s, T2 declined e vaga liberada');
  await sleep(Math.max(0, 45000 - (Date.now() - t6)));
  const t2 = await ticket(T2);
  check('T2 declined', t2.status === 'declined', JSON.stringify(t2));
  check('availableSeats 1', (await listing()).find((e) => e.id === E1)?.availableSeats === 1);
  const r8 = await buyApi(E1, '4000000000000001');
  const t8 = Date.now();
  const c8 = await until(async () => (await ticket(r8.json.ticketId)).status === 'confirmed', 5000);
  check('T3 confirmed em até 5 s', r8.status === 202 && c8.ok, `${Date.now() - t8} ms`);

  step(9, 'lotação, preço e painel');
  const form = (capacity, price) => ({ name: e1Name, venue: 'Bar do Fluxo', startsAt: NEXT_MONTH, capacity: String(capacity), price });
  const ed1 = await A.post(`/organizer/events/${E1}/edit`, form(1, '100,00'));
  check('reduzir lotação para 1 rejeitado', ed1.status === 422, `HTTP ${ed1.status}`);
  const ed2 = await A.post(`/organizer/events/${E1}/edit`, form(3, '150,00'));
  check('preço R$ 150,00 e lotação 3 aceitos', ed2.status === 302, `HTTP ${ed2.status}`);
  const r9 = await buyApi(E1, '4000000000000001');
  check('T4 confirmado', r9.status === 202 && (await until(async () => (await ticket(r9.json.ticketId)).status === 'confirmed', 6000)).ok);
  const p9 = await panel(A, E1);
  check('painel E1: 3/0/0/0/R$ 350,00/0', sameJson(p9, { confirmados: '3', pendentes: '0', checkins: '0', vagas: '0', receita: 'R$ 350,00', estornados: '0' }), JSON.stringify(p9));

  step(10, 'check-in');
  check('C1 → Entrada liberada', (await checkin(A, E1, C1)) === 'Entrada liberada');
  check('C1 de novo → Ingresso já utilizado', (await checkin(A, E1, C1)) === 'Ingresso já utilizado');
  check('C2 → Ingresso não confirmado', (await checkin(A, E1, C2)) === 'Ingresso não confirmado');
  check('ZZZZZZZZ → Ingresso inválido para este evento', (await checkin(A, E1, 'ZZZZZZZZ')) === 'Ingresso inválido para este evento');
  check('painel: Check-ins 1', (await panel(A, E1)).checkins === '1');
  const mgmtUrl = `/organizer/events/${E1}`;

  step(11, 'isolamento entre organizadores e papéis');
  check('B: lista não mostra E1', !(await B.get('/organizer')).body.includes(e1Name));
  const b11 = await B.get(mgmtUrl);
  check('B: endereço de E1 sem dados de E1', !!C1 && !b11.body.includes(e1Name) && !b11.body.includes('dash-') && !b11.body.includes(C1), `HTTP ${b11.status}`);
  const e2Name = `E2 do B ${tag}`;
  const e2 = await createEvent(B, { name: e2Name, capacity: 1, price: '20,00' });
  await publish(B, e2.id);
  const E2 = (await listing()).find((e) => e.name === e2Name)?.id;
  const r11 = await buyApi(E2, '4000000000000001');
  const C3 = r11.json.code;
  check('E2 publicado e comprado pela API', !!E2 && r11.status === 202, `C3=${C3}`);
  const P = new Browser(); await P.login(SEED.P);
  const p11 = await P.get(mgmtUrl);
  check('participante da seed: sem dados de E1', !p11.body.includes(e1Name), `HTTP ${p11.status}`);
  const a11 = await anon.get(mgmtUrl);
  check('deslogado: sem dados de E1', !a11.body.includes(e1Name), `HTTP ${a11.status}`);
  check('C3 no check-in de E1 → Ingresso inválido para este evento', (await checkin(A, E1, C3)) === 'Ingresso inválido para este evento');

  step(12, 'E3: T5 lento e T6 confirmado, cancelar antes de 30 s');
  const e3Name = `E3 ${tag}`;
  const e3 = await createEvent(A, { name: e3Name, capacity: 5, price: '50,00' });
  const E3 = e3.id;
  await publish(A, E3);
  const r5 = await buyApi(E3, '4000000000000003');
  const t5 = Date.now();
  const r6b = await buyApi(E3, '4000000000000001');
  const T5 = r5.json.ticketId, T6 = r6b.json.ticketId, C6 = r6b.json.code;
  check('T6 confirmed', (await until(async () => (await ticket(T6)).status === 'confirmed', 6000)).ok);
  const cx = await A.post(`/organizer/events/${E3}/cancel`);
  const tc = Date.now();
  check('E3 cancelado antes de 30 s da compra de T5', cx.status === 302 && tc - t5 < 30000, `${tc - t5} ms`);

  step(13, 'efeitos do cancelamento');
  check('E3 fora da vitrine', !(await anon.get('/')).body.includes(e3Name));
  check('E3 fora da listagem da API', !(await listing()).some((e) => e.id === E3));
  const r13 = await buyApi(E3, '4000000000000001');
  check('compra de E3 pela API → 404 event_not_available', r13.status === 404 && sameJson(r13.json, { error: 'event_not_available' }), JSON.stringify(r13.json));
  const s13 = await until(async () => (await ticket(T6)).status === 'refunded' && (await ticket(T5)).status === 'cancelled', 10000);
  check('em até 10 s: T6 refunded e T5 cancelled', s13.ok, `${Date.now() - tc} ms após cancelar`);
  const g13 = (await A.get(`/organizer/events/${E3}`)).body;
  check('página de gestão de E3 não permite editar', !g13.includes(`/organizer/events/${E3}/edit`));

  step(14, 'após 45 s da compra de T5');
  await sleep(Math.max(0, 45000 - (Date.now() - t5)));
  check('T5 continua cancelled', (await ticket(T5)).status === 'cancelled');
  check('C6 no check-in de E3 → Evento cancelado', (await checkin(A, E3, C6)) === 'Evento cancelado');
  const p14 = await panel(A, E3);
  check('painel E3: 0/0/0/0/R$ 0,00/1', sameJson(p14, { confirmados: '0', pendentes: '0', checkins: '0', vagas: '0', receita: 'R$ 0,00', estornados: '1' }), JSON.stringify(p14));

  step(15, '30 compras simultâneas em E4 e E5 (lotação 5)');
  for (const label of ['E4', 'E5']) {
    const ev = await createEvent(A, { name: `${label} ${tag}`, capacity: 5, price: '10,00' });
    await publish(A, ev.id);
    const codes = await Promise.all(
      Array.from({ length: 30 }, (_, i) => buyApi(ev.id, '4000000000000001', `carga${i}@example.com`).then((r) => r.status)),
    );
    const n202 = codes.filter((c) => c === 202).length, n409 = codes.filter((c) => c === 409).length;
    check(`${label}: 5×202 e 25×409`, n202 === 5 && n409 === 25, `${n202}×202, ${n409}×409`);
    const ok = await until(async () => { const p = await panel(A, ev.id); return p.confirmados === '5' && p.vagas === '0'; }, 10000);
    check(`${label}: painel Confirmados 5 e Vagas 0 em até 10 s`, ok.ok);
  }

  step(16, 'erros da API');
  const routes = [['GET', '/api/partner/events'], ['POST', `/api/partner/events/${E1}/purchases`], ['GET', `/api/partner/tickets/${T2}`]];
  for (const [m, p] of routes) {
    for (const key of [null, 'chave-errada']) {
      const r = await api(m, p, { key, body: m === 'POST' ? { buyerEmail: 'x@example.com', cardNumber: '4000000000000001' } : undefined });
      check(`${m} ${p.replace(/[a-z]+_[a-z0-9]+/g, ':id')} ${key ? 'chave errada' : 'sem chave'} → 401`, r.status === 401 && sameJson(r.json, { error: 'unauthorized' }));
    }
  }
  const r16 = await api('POST', `/api/partner/events/${E1}/purchases`, { body: { buyerEmail: 'x@example.com', cardNumber: '123' } });
  check('cardNumber "123" → 422 invalid_request', r16.status === 422 && sameJson(r16.json, { error: 'invalid_request' }));
  const r16b = await api('GET', '/api/partner/tickets/tkt_naoexiste');
  check('ticket inexistente → 404 ticket_not_found', r16b.status === 404 && sameJson(r16b.json, { error: 'ticket_not_found' }));

  console.log(`\n${failures === 0 ? 'FLUXO OK' : `FLUXO COM ${failures} FALHA(S)`} em ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  console.log('Passo 17 (gates, down, up) e 18 (artefatos) são verificados à parte.');
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
