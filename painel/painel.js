'use strict';
// Painel da equipe da Pommer Go. A segurança está no banco (m41 de supabase/schema.sql): tudo o que esta
// página esconde o banco também recusa. Aqui ficam só valores públicos, os mesmos que vão dentro dos apps.
const SUPABASE_URL = 'https://kozlovejziqvwgwhdicw.supabase.co';
const SUPABASE_KEY = 'sb_publishable_zhRP3Yl9vN01ixmVOHKhVg_2Cj6dDoj';
const POLL_MS = 10_000;

// Ninguém pode abrir o painel dentro de outra página (para enganar o clique)
if (window.top !== window.self) { document.body.replaceChildren(); throw new Error('Painel dentro de outra página'); }

// sessionStorage: fechar a aba do navegador já sai do painel
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: 'pkce', storage: window.sessionStorage, storageKey: 'pommergo-painel', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

const app = document.getElementById('app');
let timer = null;
let alive = 0; // cada tela nova invalida as respostas atrasadas da anterior

/** Cria um elemento. Texto sempre entra como texto, nunca como HTML: nomes e e-mails vêm de outras pessoas. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}

/** Como append, mas pula o que uma condição deixou de fora. */
const add = (el, ...kids) => el.append(...kids.filter((x) => x != null && x !== false));

const logo = () => h('img', { class: 'logo', src: 'logo.png', alt: 'Pommer Go' });
const note = (text, kind = '') => h('p', { class: `note ${kind}` }, text);

function show(...nodes) {
  clearInterval(timer);
  alive++;
  app.replaceChildren(...nodes);
  app.querySelector('h1')?.setAttribute('tabindex', '-1');
  app.querySelector('input, h1')?.focus();
}
const door = (...kids) => show(h('div', { class: 'door' }, h('main', { class: 'card stack' }, logo(), ...kids)));

const deviceName = () => {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const system = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone ou iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'aparelho desconhecido';
  return `${browser} no ${system}`;
};

const when = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function ago(iso) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000));
  if (s < 60) return `há ${s} s`;
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  return `há ${Math.floor(s / 3600)} h`;
}

async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) throw error;
  return data;
}

/** Roda a ação do botão uma vez por vez e mostra o erro em português simples. */
function busy(button, errorBox, fn) {
  return async (e) => {
    e?.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    errorBox.textContent = '';
    try { await fn(); } catch (err) {
      console.error(err);
      errorBox.textContent = err.friendly || (err.code === 'P0001' && err.message) || 'Não deu certo. Confira a internet e tente de novo.';
    } finally { button.disabled = false; }
  };
}
const friendly = (text) => Object.assign(new Error(text), { friendly: text });
const errorBox = () => h('p', { class: 'error', role: 'alert' });

async function leave(next = loginScreen) {
  me = null;
  // Sai só deste navegador: os apps do celular continuam conectados
  await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  sessionStorage.clear();
  next();
}

// ---------- Entrada ----------
function loginScreen(message) {
  const err = errorBox();
  if (typeof message === 'string') err.textContent = message;
  const go = h('button', { class: 'main', type: 'button' }, 'Entrar com o Google');
  go.addEventListener('click', busy(go, err, async () => {
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw error;
  }));
  door(h('h1', {}, 'Painel da equipe'), h('p', { class: 'muted center' }, 'São duas travas. Esta é a primeira.'), go, err,
    note('Ter o link e uma conta do Google não basta: só entra o e-mail que o dono liberou.'));
}

function deniedScreen(email) {
  door(h('h1', {}, 'Este e-mail não tem acesso'),
    h('p', { class: 'muted center' }, `${email || 'Esta conta'} não está na lista do dono. Nada do painel foi mostrado.`),
    h('button', { type: 'button', onclick: () => loginScreen() }, 'Entrar com outro Google'),
    note('O dono recebe um aviso desta tentativa.'));
}

function codeForm(factorId, buttonText, done) {
  const err = errorBox();
  const input = h('input', { id: 'code', class: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, required: true });
  const send = h('button', { class: 'main', type: 'submit' }, buttonText);
  const submit = busy(send, err, async () => {
    const code = input.value.replace(/\D/g, '');
    if (code.length !== 6) throw friendly('Digite os 6 números do código.');
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
    if (error) {
      input.value = '';
      input.focus();
      if (error.status === 429) throw friendly('Muitas tentativas. Espere alguns minutos.');
      if (error.status >= 400 && error.status < 500) throw friendly('Código errado ou vencido. Digite o que está no celular agora.');
      throw error;
    }
    await done();
  });
  return h('form', { class: 'stack', onsubmit: submit }, h('div', {}, h('label', { for: 'code' }, 'Código de 6 números'), input), err, send);
}

const backButton = () => h('button', { type: 'button', onclick: () => leave() }, 'Sair');

async function codeScreen() {
  const { data, error } = await sb.auth.mfa.listFactors();
  if (error) throw error;
  const ready = data.totp.filter((f) => f.status === 'verified');
  if (!ready.length) return enrollScreen({ first: true });
  let factor = ready[0];
  const draw = () => door(h('h1', {}, 'Agora o código do celular'),
    h('p', { class: 'muted center' }, 'Abra o Google Authenticator e digite o código da Pommer Go.'),
    codeForm(factor.id, 'Entrar', enter),
    ready.length > 1 && h('button', { type: 'button', onclick: () => { factor = ready[(ready.indexOf(factor) + 1) % ready.length]; draw(); } }, 'Usar o outro celular'),
    ready.length > 1 && h('p', { class: 'muted small center' }, `Celular: ${factor.friendly_name || 'sem nome'}`),
    backButton());
  draw();
}

/** Liga o código num celular. O primeiro é obrigatório; o segundo é a reserva. */
async function enrollScreen({ first }) {
  const { data: list, error: e1 } = await sb.auth.mfa.listFactors();
  if (e1) throw e1;
  // Sobra de uma tentativa que não terminou
  for (const f of list.all.filter((x) => x.factor_type === 'totp' && x.status !== 'verified')) {
    const { error } = await sb.auth.mfa.unenroll({ factorId: f.id });
    if (error) throw error;
  }
  const { data, error } = await sb.auth.mfa.enroll({
    factorType: 'totp', issuer: 'Pommer Go Painel', friendlyName: `${first ? 'Principal' : 'Reserva'} ${new Date().toISOString().slice(0, 16)}`,
  });
  if (error) throw error;
  door(h('h1', {}, first ? 'Primeira vez: ligue o código' : 'Ligar o celular de reserva'),
    h('p', { class: 'muted center' }, 'No celular, abra o Google Authenticator, toque em + e leia este quadrado.'),
    h('img', { class: 'qr', src: data.totp.qr_code, alt: 'Código QR para o Google Authenticator' }),
    h('details', {}, h('summary', {}, 'Não consigo ler o quadrado'), h('p', { class: 'small muted' }, 'Digite esta chave no aplicativo:'), h('code', { class: 'secret' }, data.totp.secret)),
    codeForm(data.id, 'Ligar o código', enter),
    first ? backButton() : h('button', { type: 'button', onclick: () => enter() }, 'Voltar'),
    note('Não mande este quadrado nem a chave para ninguém.', 'warn'));
}

/** Pergunta ao banco em que etapa a pessoa está e abre a tela certa. */
async function enter() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return loginScreen();
  const state = await rpc('panel_enter', { p_device: deviceName() }).catch((e) => {
    if (e.code === '42501') return 'denied'; // conta sem permissão nem de perguntar
    throw e;
  });
  if (state === 'ok') { me = await rpc('panel_me'); return openPanel(); }
  if (state === 'code') return codeScreen();
  if (state === 'denied') return leave(() => deniedScreen(session.user.email));
  if (state === 'expired') return leave(() => loginScreen('A sua entrada terminou. Entre de novo.'));
  return leave(() => loginScreen('Entre pelo botão do Google.'));
}

// ---------- Painel ----------
// Os setores juntam páginas para escolher rápido. A lista tem de ser a mesma de panel_members no banco.
// soon: a página ainda não foi feita; já dá para liberar, mas ela não aparece no menu.
const SECTORS = [
  ['Cadastro', [['motoristas', 'Motoristas novos', 'Vê as fotos dos documentos'], ['trocas', 'Trocas', 'Vê a CNH de quem pediu'], ['selo', 'Selo Verificado', 'Vê a selfie com o documento']]],
  ['Atendimento', [['relatos', 'Relatos', ''], ['feedbacks', 'Feedbacks', ''], ['fotos', 'Fotos denunciadas', '']]],
  ['Financeiro', [['nao_pagas', 'Corridas não pagas', ''], ['viagens', 'Viagens', 'Vê por onde as pessoas andaram'], ['pagamentos', 'Pagamentos', '']]],
  ['Segurança', [['emergencias', 'Emergências', 'Também recebe o aviso de SOS'], ['mapa', 'Mapa', 'Vê onde estão os motoristas online', 'soon'], ['contas', 'Contas', 'Bloquear também pede a senha de bloqueio'], ['nota', 'Nota baixa', '']]],
];
const PAGE_NAME = Object.fromEntries(SECTORS.flatMap(([, list]) => list.map(([id, name]) => [id, name])));
const sectorsOf = (pages) => SECTORS.map(([name, list]) => {
  const n = list.filter(([id]) => pages.includes(id)).length;
  return n === list.length ? name : n && list.filter(([id]) => pages.includes(id)).map(([, x]) => x).join(', ');
}).filter(Boolean).join(', ');

// Páginas prontas, na ordem do menu. As emergências ficam no Início.
const BUILT = [['motoristas', (main, mine) => driversPage(main, mine)], ['trocas', (main, mine) => changesPage(main, mine)], ['selo', (main, mine) => sealsPage(main, mine)],
  ['relatos', (main, mine) => ticketsPage(main, mine)], ['feedbacks', (main, mine) => feedbacksPage(main, mine)], ['fotos', (main, mine) => reportsPage(main, mine)],
  ['nota', (main, mine) => lowPage(main, mine)], ['nao_pagas', (main, mine) => claimsPage(main, mine)],
  ['viagens', (main, mine) => ridesPage(main, mine)], ['pagamentos', (main, mine) => moneyPage(main, mine)], ['contas', (main, mine) => accountsPage(main, mine)]];
const NO_QUEUE = ['viagens', 'pagamentos', 'contas']; // páginas de consulta, sem nada esperando

let me = null; // { owner, name, pages, phones, counts }
const can = (id) => me.owner || me.pages.includes(id);
// O endereço guarda a página (#acesso). Trocar o endereço na mão não abre nada a mais: o banco confere de novo.
const pageFromUrl = () => location.hash.slice(1).split('/')[0] || 'inicio';
const argFromUrl = () => location.hash.split('/')[1] || ''; // #contas/<id>, #viagens/<número>
window.addEventListener('hashchange', () => { if (me) openPanel(); });
let known = null; // emergências já vistas; null = primeira busca
let audio = null;

function beep() {
  try {
    audio ??= new AudioContext();
    for (let i = 0; i < 3; i++) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; g.gain.value = 0.25;
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + i * 0.5); o.stop(audio.currentTime + i * 0.5 + 0.3);
    }
  } catch { /* sem som: o aviso continua na tela */ }
}
// O navegador só libera o som depois de um clique
document.addEventListener('click', () => { try { audio ??= new AudioContext(); audio.resume(); } catch { /* sem som */ } }, { once: true });

function openPanel() {
  const page = pageFromUrl();
  const badge = h('span', { class: 'badge', hidden: true });
  const item = (id, label, extra) => h('button', { type: 'button', 'aria-current': page === id && 'page', onclick: () => { if (location.hash.slice(1) === id) openPanel(); else location.hash = id; } }, label, extra);
  const main = h('main');
  // No celular o menu começa fechado; ficam à vista a página aberta e o Início quando há SOS
  const menu = h('button', { type: 'button', class: 'menu', 'aria-expanded': 'false', onclick: () => menu.setAttribute('aria-expanded', menu.parentElement.classList.toggle('open')) }, 'Menu');
  const mineBuilt = BUILT.filter(([id]) => can(id));
  const counts = Object.fromEntries(mineBuilt.map(([id]) => [id, h('span', { class: 'count' })]));
  const drawCounts = () => mineBuilt.forEach(([id]) => { counts[id].textContent = me.counts?.[id] || ''; });
  drawCounts();
  show(h('div', { class: 'panel' },
    h('nav', { 'aria-label': 'Menu do painel' }, logo(), h('p', { class: 'muted' }, 'Painel da equipe'), menu,
      item('inicio', 'Início', badge), mineBuilt.map(([id]) => item(id, PAGE_NAME[id], counts[id])), me.owner && item('acesso', 'Quem tem acesso'),
      h('p', { class: 'who muted' }, me.owner ? 'Você entrou como dono' : `${me.name}: ${sectorsOf(me.pages)}`),
      h('button', { class: 'out', type: 'button', onclick: () => leave() }, 'Sair do painel')),
    main));
  const mine = alive;
  const homeView = page === 'inicio' ? home(main, mine) : null;
  if (page === 'acesso' && me.owner) access(main, mine);
  else if (counts[page]) BUILT.find(([id]) => id === page)[1](main, mine);
  else if (page !== 'inicio') {
    const mineToo = me.owner || can(page);
    add(main, h('h1', {}, mineToo ? 'Esta página ainda não existe' : 'Esta página não é do seu setor'),
      h('p', { class: 'muted' }, mineToo ? 'Quando ficar pronta, ela aparece no menu.' : 'Nada dela foi mostrado. Se precisar dela no seu trabalho, peça ao dono.'),
      h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => { location.hash = 'inicio'; } }, 'Voltar ao início')));
  }

  const tick = async () => {
    try {
      const [now, list] = await Promise.all([rpc('panel_me'), can('emergencias') ? rpc('panel_sos') : []]);
      if (mine !== alive) return;
      const changed = now.owner !== me.owner || String(now.pages) !== String(me.pages);
      me = now;
      if (changed) return openPanel(); // o dono mudou o que esta pessoa abre
      drawCounts();
      homeView?.counts();
      if (known && list.some((s) => !known.has(s.id))) beep();
      known = new Set(list.map((s) => s.id));
      badge.hidden = !list.length;
      badge.textContent = list.length;
      document.title = (list.length ? `(${list.length}) SOS · ` : '') + 'Painel da equipe · Pommer Go';
      homeView?.update(list);
    } catch (e) {
      if (mine !== alive) return;
      console.error(e);
      homeView?.offline();
      // Sessão encerrada ou vencida: volta para a entrada
      if (e.code === 'P0001' || e.code === '42501' || e.code === 'PGRST301') enter().catch(() => {});
    }
  };
  tick();
  timer = setInterval(tick, POLL_MS);
}

/** Um cartão por página pronta desta pessoa, com quantos pedidos esperam. */
function workCards() {
  const list = BUILT.filter(([id]) => can(id) && !NO_QUEUE.includes(id)).map(([id]) => {
    const text = h('p', { class: 'muted' });
    return { id, text, el: h('section', { class: 'card row between' }, h('div', {}, h('h2', {}, PAGE_NAME[id]), text), h('button', { type: 'button', 'aria-label': `Abrir ${PAGE_NAME[id]}`, onclick: () => { location.hash = id; } }, 'Abrir')) };
  });
  // Só o que tem algo esperando; as outras páginas ficam no menu
  const quiet = note('Nenhum pedido esperando a equipe.', 'ok');
  const draw = () => { quiet.hidden = !list.length || list.some(({ id }) => me.counts?.[id]); list.forEach(({ id, text, el }) => { const n = me.counts?.[id] || 0; el.hidden = !n; text.textContent = n ? (n === 1 ? '1 esperando' : `${n} esperando`) : ''; }); };
  draw();
  return { any: BUILT.some(([id]) => can(id)), el: h('div', { class: 'stack' }, quiet, list.map((x) => x.el)), draw };
}

function home(main, mine) {
  const work = workCards();
  if (!can('emergencias')) {
    add(main, h('div', {}, h('h1', {}, 'Início'), h('p', { class: 'muted' }, `Seu setor: ${sectorsOf(me.pages)}`)),
      work.el, !work.any && note('As páginas do seu setor ainda estão sendo feitas. Elas vão aparecer no menu.'));
    return { offline() {}, update() {}, counts: work.draw };
  }
  const status = h('p', { class: 'muted', role: 'status' }, 'Procurando emergências…');
  const lost = h('p', { class: 'note warn', role: 'alert', hidden: true }, 'Sem conexão. As emergências novas não estão chegando nesta tela.');
  const box = h('div', { class: 'stack' });
  const cards = new Map();
  add(main, h('div', {}, h('h1', {}, 'Início'), status), lost,
    me.phones === 0 && note('Nenhum celular seu recebe os avisos de SOS. Entre no app da Pommer Go com este mesmo e-mail e permita as notificações.', 'warn'), box, work.el, me.owner && historyCard(mine));
  return {
    counts: work.draw,
    offline() { lost.hidden = false; },
    update(list) {
      lost.hidden = true;
      status.textContent = list.length ? (list.length === 1 ? '1 emergência aberta' : `${list.length} emergências abertas`) : 'Nenhuma emergência aberta. Esta tela confere sozinha a cada 10 segundos.';
      for (const [id, c] of cards) if (!list.some((s) => s.id === id)) { c.remove(); cards.delete(id); }
      list.forEach((s, i) => {
        let c = cards.get(s.id);
        if (!c) { c = sosCard(s); cards.set(s.id, c); box.insertBefore(c.el, box.children[i] ?? null); c.start(); }
        c.update(s);
      });
    },
  };
}

const phone = (p) => (p ? h('a', { href: `tel:${p.replace(/[^\d+]/g, '')}` }, p) : 'Sem telefone');
const line = (k, v) => h('div', {}, h('dt', {}, k), h('dd', {}, v));

function sosCard(first) {
  const who = { driver: 'Motorista pediu ajuda', passenger: 'Passageiro pediu ajuda' }[first.by] || 'Pedido de ajuda';
  const title = h('h2', {}), info = h('dl'), mapBox = h('div', { class: 'map' });
  const noMap = h('p', { class: 'note warn', hidden: true }, 'O celular não mandou o local do pedido.');
  const el = h('section', { class: 'card stack alarm' }, title,
    h('p', { class: 'muted small' }, 'O botão do app abre a ligação para o 190.'),
    h('div', { class: 'cols' }, h('div', { class: 'stack' }, mapBox, noMap), info),
    first.driver && first.by !== 'driver' && note('O motorista não foi avisado do SOS. Se ligar, não conte.', 'warn'),
    first.can_close && closeForm(first.id));
  let map = null, car = null, fitted = false;
  const icon = (cls) => L.divIcon({ className: '', html: `<div class="pin ${cls}"></div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
  return {
    el,
    remove() { map?.remove(); el.remove(); },
    start() {
      if (!window.L) return;
      map = L.map(mapBox).setView([-20.03, -40.74], 13);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      if (first.lat != null) L.marker([first.lat, first.lng], { icon: icon('sos'), title: 'Local do aviso' }).addTo(map);
    },
    update(s) {
      const d = s.driver, seen = d?.lat != null;
      title.textContent = `${who} ${ago(s.at)}`;
      noMap.hidden = s.lat != null;
      mapBox.hidden = s.lat == null && !seen;
      info.replaceChildren(...[
        line('Quando', when(s.at)),
        s.person && line('Pessoa', s.person.name || 'Sem nome'), s.person && line('Celular', phone(s.person.phone)),
        s.passenger && line('Passageiro', s.passenger.name || 'Sem nome'), s.passenger && line('Celular do passageiro', phone(s.passenger.phone)),
        s.passenger?.guest && line('Quem viaja', s.passenger.guest),
        d && line('Motorista', d.name || 'Sem nome'), d && line('Celular do motorista', phone(d.phone)),
        d && line('Carro', [d.model, d.color, d.plate].filter(Boolean).join(', ') || 'Sem dados'),
        d && line('Posição do motorista', seen && d.seen ? ago(d.seen) : 'Offline, sem posição'),
        s.ride && line('Corrida', `${s.ride}`), s.from && line('Saída', s.from), s.to && line('Destino', s.to),
      ].filter(Boolean));
      if (!map) return;
      if (seen) {
        car = car ? car.setLatLng([d.lat, d.lng]) : L.marker([d.lat, d.lng], { icon: icon(''), title: 'Motorista agora' }).addTo(map);
      } else if (car) { car.remove(); car = null; }
      if (!fitted) {
        const pts = [s.lat != null && [s.lat, s.lng], seen && [d.lat, d.lng]].filter(Boolean);
        if (pts.length) { map.invalidateSize(); map.fitBounds(pts, { padding: [50, 50], maxZoom: 16 }); fitted = true; }
      }
    },
  };
}

function closeForm(id) {
  const err = errorBox();
  const reason = h('input', { id: `why${id}`, maxlength: 500, autocomplete: 'off' });
  const end = h('button', { class: 'danger', type: 'submit' }, 'Encerrar a emergência');
  return h('form', { class: 'stack', onsubmit: busy(end, err, async () => {
    if (!reason.value.trim()) throw friendly('Escreva o que aconteceu e o que foi feito.');
    const others = await rpc('close_sos', { p_id: id, p_reason: reason.value.trim() });
    end.closest('form').replaceChildren(note(others > 0 ? 'Encerrada. Outro SOS desta corrida continua aberto e mantém a localização do motorista.' : 'Emergência encerrada.', others > 0 ? 'warn' : 'ok'));
  }) }, h('div', {}, h('label', { for: `why${id}` }, 'O que aconteceu e o que foi feito'), reason), err, h('div', { class: 'row' }, end));
}

const LOG = { in: 'entrou', denied: 'tentou entrar e foi barrado', out_all: 'tirou todos do painel', grant: 'foi liberado', change: 'teve as páginas mudadas', revoke: 'perdeu o acesso' };

/** Formulário de liberar (sem m) ou de mudar uma pessoa. */
function memberForm(m, done) {
  const err = errorBox(), key = m ? 'm' : 'n';
  const on = new Set(m?.pages);
  const mail = h('input', { id: `${key}mail`, type: 'email', autocomplete: 'off', maxlength: 200, placeholder: 'nome@gmail.com' });
  const name = h('input', { id: `${key}name`, autocomplete: 'off', maxlength: 60 });
  if (m) name.value = m.name || '';
  const boxes = {}, tiles = [];
  const draw = () => {
    for (const [id, b] of Object.entries(boxes)) b.checked = on.has(id);
    for (const { el, tag, list } of tiles) {
      const n = list.filter(([id]) => on.has(id)).length;
      el.setAttribute('aria-pressed', n > 0);
      tag.textContent = n === list.length ? 'Tudo' : n ? 'Uma parte' : '';
    }
  };
  const tile = ([title, list]) => {
    const tag = h('span', { class: 'tag' });
    const el = h('button', { type: 'button', class: 'tile', onclick: () => {
      const all = list.every(([id]) => on.has(id));
      list.forEach(([id]) => (all ? on.delete(id) : on.add(id)));
      draw();
    } }, h('span', { class: 'tile-top' }, title, tag), h('span', { class: 'muted small' }, list.map(([, x]) => x).join(', ')));
    tiles.push({ el, tag, list });
    return el;
  };
  const check = ([id, title, hint, soon]) => {
    boxes[id] = h('input', { type: 'checkbox', id: `${key}${id}`, onchange: () => { if (boxes[id].checked) on.add(id); else on.delete(id); draw(); } });
    return h('label', { class: 'check', for: `${key}${id}` }, boxes[id], h('span', {}, title, h('span', { class: 'muted small' }, [hint, soon && 'Em breve'].filter(Boolean).join('. '))));
  };
  const send = h('button', { class: 'main', type: 'submit' }, m ? 'Salvar' : 'Liberar acesso');
  const form = h('form', { class: 'stack', onsubmit: busy(send, err, async () => {
    const email = m ? m.email : mail.value.trim();
    if (!m && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw friendly('Confira o e-mail.');
    if (!name.value.trim()) throw friendly('Escreva o nome da pessoa.');
    if (!on.size) throw friendly('Escolha pelo menos um setor ou uma página.');
    await rpc('panel_member_save', { p_email: email, p_name: name.value.trim(), p_pages: [...on] });
    done();
  }) },
  !m && h('div', {}, h('label', { for: mail.id }, 'E-mail do Google da pessoa'), mail),
  h('div', {}, h('label', { for: name.id }, 'Nome'), name),
  h('div', {}, h('p', { class: 'label' }, 'Setor da pessoa. Pode ser mais de um.'), h('div', { class: 'tiles' }, SECTORS.map(tile))),
  h('details', { open: !!m }, h('summary', {}, 'Escolher página por página'),
    h('div', { class: 'pages' }, SECTORS.map(([title, list]) => h('div', {}, h('p', { class: 'muted small label' }, title), list.map(check))))),
  err, h('div', { class: 'row' }, send));
  draw();
  return form;
}

function memberRow(m, redo) {
  const err = errorBox();
  const info = [m.owner ? 'Dono, abre tudo' : sectorsOf(m.pages), m.code ? 'código ligado' : 'sem código', m.last ? `última entrada ${when(m.last)}` : 'nunca entrou'].join(' · ');
  const row = h('div', { class: 'stack' }, h('div', {}, h('strong', {}, m.owner ? m.email + (m.me ? ' (você)' : '') : `${m.name}, ${m.email}`), h('p', { class: 'muted small' }, info)));
  if (m.owner) return row;
  const slot = h('div');
  const edit = h('button', { type: 'button', 'aria-expanded': 'false', onclick: () => {
    const open = !slot.firstChild;
    edit.setAttribute('aria-expanded', open);
    slot.replaceChildren(...(open ? [memberForm(m, redo)] : []));
  } }, 'Mudar o que abre');
  const cut = h('button', { type: 'button', class: 'danger' }, 'Tirar o acesso');
  cut.addEventListener('click', busy(cut, err, async () => {
    if (cut.dataset.sure !== '1') { cut.dataset.sure = '1'; cut.textContent = 'Toque de novo para tirar'; return; }
    await rpc('panel_member_remove', { p_email: m.email });
    redo();
  }));
  row.append(h('div', { class: 'row' }, edit, cut), err, slot);
  return row;
}

async function access(main, mine) {
  add(main, h('div', {}, h('h1', {}, 'Quem tem acesso'), h('p', { class: 'muted' }, 'Qualquer outro e-mail é barrado na entrada.')));
  const err = errorBox();
  try {
    const a = await rpc('panel_access');
    const { data: f, error } = await sb.auth.mfa.listFactors();
    if (error) throw error;
    if (mine !== alive) return;
    const phones = f.totp.filter((x) => x.status === 'verified').length;
    const spare = h('button', { type: 'button' }, 'Ligar um celular de reserva');
    spare.addEventListener('click', busy(spare, err, () => enrollScreen({ first: false })));
    const out = h('button', { class: 'danger', type: 'button' }, 'Tirar todos do painel agora');
    out.addEventListener('click', busy(out, err, async () => {
      if (out.dataset.sure !== '1') { out.dataset.sure = '1'; out.textContent = 'Toque de novo para confirmar'; return; }
      await rpc('panel_out_all');
      await leave(() => loginScreen('Todos saíram do painel. Entre de novo.'));
    }));
    add(main, 
      h('section', { class: 'card list' }, h('h2', {}, 'Pessoas liberadas'), a.members.map((m) => memberRow(m, openPanel))),
      h('section', { class: 'card stack' }, h('h2', {}, 'Liberar uma pessoa'),
        h('p', { class: 'muted' }, 'Ela só vê o que você marcar. O resto não aparece para ela e não abre nem pelo link.'), memberForm(null, openPanel)),
      h('section', { class: 'card stack' }, h('h2', {}, 'Código do celular'),
        h('p', { class: 'muted' }, phones > 1 ? 'Você tem um celular de reserva. Se perder um, entre com o outro.' : 'Só um celular tem o seu código. Se perder esse celular, você fica sem entrar no painel.'),
        phones < 2 && h('div', { class: 'row' }, spare)),
      lockCard(f.totp.filter((x) => x.status === 'verified')),
      h('section', { class: 'card list' }, h('h2', {}, 'Entradas no painel'), a.log.length ? a.log.map((l) => h('div', {},
        h('strong', { class: l.kind === 'denied' && 'error' }, `${l.email || 'Conta apagada'} ${LOG[l.kind]}`),
        h('p', { class: 'muted small' }, [when(l.at), l.device, l.detail?.split(', ').map((x) => PAGE_NAME[x] || x).join(', ')].filter(Boolean).join(' · ')))) : h('p', { class: 'muted' }, 'Nenhuma ainda.')),
      h('div', { class: 'row' }, out), err);
  } catch (e) {
    if (mine !== alive) return;
    console.error(e);
    add(main, err);
    err.textContent = 'Não deu para abrir a lista. Confira a internet e tente de novo.';
  }
}

// ---------- Começo ----------
(async () => {
  const q = new URLSearchParams(location.search);
  const failed = q.get('error_description') || q.get('error');
  try {
    if (failed) { history.replaceState(null, '', location.pathname + location.hash); return loginScreen('O Google não confirmou a entrada. Tente de novo.'); }
    await enter();
    if (q.has('code')) history.replaceState(null, '', location.pathname + location.hash);
  } catch (e) {
    console.error(e);
    door(h('h1', {}, 'O painel não abriu'), h('p', { class: 'muted center' }, 'Confira a internet e tente de novo.'), h('button', { class: 'main', type: 'button', onclick: () => location.reload() }, 'Tentar de novo'));
  }
})();
