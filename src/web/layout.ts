import type { FastifyReply, FastifyRequest } from 'fastify';
import { html, raw, type Raw } from './html.js';

const css = `
body{font-family:system-ui,sans-serif;max-width:880px;margin:0 auto;padding:0 16px 48px;color:#1d1d1f}
header{display:flex;gap:16px;align-items:center;border-bottom:1px solid #ddd;padding:12px 0;margin-bottom:24px;flex-wrap:wrap}
header .brand{font-weight:700;font-size:1.2rem;margin-right:auto;text-decoration:none;color:inherit}
header form{display:inline;margin:0}
a{color:#0b57d0}
table{border-collapse:collapse;width:100%;margin:8px 0 16px}
th,td{border:1px solid #ddd;padding:6px 8px;text-align:left}
label{display:block;margin:8px 0}
input,select{padding:6px;font-size:1rem}
button{padding:6px 14px;font-size:1rem;cursor:pointer}
.msg{padding:10px 12px;border-radius:6px;margin:12px 0;font-weight:600}
.msg.ok{background:#e6f4ea;color:#137333}
.msg.err{background:#fce8e6;color:#a50e0e}
.msg.info{background:#e8f0fe;color:#174ea6}
.card{border:1px solid #ddd;border-radius:8px;padding:12px 16px;margin:12px 0}
.muted{color:#666}
section{margin:24px 0}
`;

function nav(req: FastifyRequest): Raw {
  const u = req.user;
  if (!u) {
    return html`<a href="/">Vitrine</a> <a href="/login">Entrar</a> <a href="/signup">Criar conta</a>`;
  }
  const logout = html`<form method="post" action="/logout"><button type="submit">Sair</button></form>`;
  if (u.role === 'organizer') {
    return html`<a href="/">Vitrine</a> <a href="/organizer">Meus eventos</a> <span class="muted">${u.name}</span> ${logout}`;
  }
  return html`<a href="/">Vitrine</a> <a href="/my-tickets">Meus ingressos</a> <span class="muted">${u.name}</span> ${logout}`;
}

export function page(req: FastifyRequest, title: string, body: Raw): string {
  return html`<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Catraca</title><style>${raw(css)}</style></head>
<body><header><a class="brand" href="/">🎟️ Catraca</a>${nav(req)}</header>
<main>${body}</main></body></html>`.value;
}

export function sendPage(reply: FastifyReply, req: FastifyRequest, title: string, body: Raw, status = 200): FastifyReply {
  return reply.code(status).type('text/html; charset=utf-8').send(page(req, title, body));
}

export function message(kind: 'ok' | 'err' | 'info', text: string): Raw {
  return html`<div class="msg ${kind}" role="status">${text}</div>`;
}
