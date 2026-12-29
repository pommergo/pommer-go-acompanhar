'use strict';
// Corridas não pagas, viagens e pagamentos (m46). Usa as peças de painel.js, cadastro.js e equipe.js.

const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const CLAIM = { waiting: 'O passageiro ainda não respondeu', owed: 'O passageiro disse que vai pagar', contested: 'O passageiro disse que já pagou', settled: 'Pago', dismissed: 'Encerrada pela equipe' };

/** Tabela com rolagem própria em telas pequenas. num: colunas de valor, à direita. */
function table(head, rows, { num = [], foot } = {}) {
  const cls = (i) => num.includes(i) && 'num';
  const tr = (cells) => h('tr', {}, cells.map((c, i) => (i ? h('td', { class: cls(i) }, c) : h('th', { scope: 'row' }, c))));
  return h('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': 'Tabela' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => (t ? h('th', { scope: 'col', class: cls(i) }, t) : h('td', {}))))), h('tbody', {}, rows.map(tr)), foot && h('tfoot', {}, tr(foot))));
}
/** Botões em que só um fica marcado. */
function pills(label, list, pick) {
  const all = list.map(([v, text], i) => h('button', { type: 'button', class: 'pill', 'aria-pressed': String(i === 0), onclick: (e) => { all.forEach((b) => b.setAttribute('aria-pressed', b === e.currentTarget)); pick(v); } }, text));
  return h('div', { class: 'row tight', role: 'group', 'aria-label': label }, all);
}

// ---------- Corridas não pagas ----------
function claimsPage(main, mine) {
  queuePage(main, mine, {
    title: 'Corridas em dinheiro não pagas', sub: 'Só os casos que a equipe precisa olhar: alguém pediu ajuda ou a situação se repetiu.', empty: 'Nenhum caso para decidir.',
    load: () => rpc('panel_claims'), key: (c) => c.id,
    label: (c) => [h('strong', {}, brl(c.amount)), h('span', { class: 'muted small' }, c.driver.name || 'Motorista sem conta'), h('span', { class: 'muted small' }, `Reclamou ${ago(c.at)}`)],
    draw: (c, reload) => {
      const decide = (label, cls, state, text) => act(label, cls, async () => { await rpc('panel_claim_decide', { p_id: c.id, p_state: state }); await reload(text); });
      const who = (title, p, kind) => box(title, h('dl', {}, line('Nome', p.name || 'Conta apagada'), line('Celular', phone(p.phone)), line('Corridas', String(p.trips)), line(kind, plural(p.before, 'vez', 'vezes'))));
      return [box(brl(c.amount), h('dl', {}, c.ride && line('Corrida', `${c.ride.id}, ${when(c.ride.at)}`), c.ride && line('Trajeto', `${c.ride.from || 'Sem endereço'} até ${c.ride.to || 'sem endereço'}`), line('Resposta do passageiro', CLAIM[c.state]), c.why && line('Por que veio para a equipe', c.why)),
        c.ride && can('viagens') && h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => { location.hash = `viagens/${c.ride.id}`; } }, 'Ver a viagem'))),
      h('div', { class: 'cols' }, who('Motorista, diz que não recebeu', c.driver, 'Já reclamou antes'), who('Passageiro', c.passenger, 'Já reclamaram dele')),
      box('O que a equipe decide?', h('div', { class: 'row' }, decide('Falta pagar', 'main', 'owed', 'Decidido: falta pagar. Os dois receberam o aviso.'), decide('Já foi pago', '', 'settled', 'Decidido: já foi pago. Os dois receberam o aviso.'), decide('Não procede', '', 'dismissed', 'Reclamação encerrada. Os dois receberam o aviso.')),
        !c.charging && note('A cobrança automática está desligada. “Falta pagar” avisa o passageiro, mas não impede novas corridas.'))];
    },
  });
}

// ---------- Viagens ----------
function ridesPage(main, mine) {
  const id = argFromUrl();
  if (/^\d{1,15}$/.test(id)) return ridePage(main, mine, id);
  const err = errorBox(), out = h('div'), body = [];
  const q = h('input', { id: 'rq', type: 'search', autocomplete: 'off', maxlength: 100, placeholder: 'Ex.: Marli ou 1284' }), day = h('input', { id: 'rd', type: 'date' });
  const go = h('button', { class: 'main', type: 'submit' }, 'Buscar'), more = h('button', { type: 'button' }, 'Mostrar mais');
  let filter = 'all', last = null, turn = 0;
  const load = async (next) => {
    const t = ++turn;
    const list = await rpc('panel_rides', { p_search: q.value.trim(), p_day: day.value || null, p_filter: filter, p_before: next ? last : null });
    if (mine !== alive || t !== turn) return; // trocou o filtro no meio
    if (!next) body.length = 0;
    body.push(...list);
    last = body.at(-1)?.id ?? null;
    more.hidden = list.length < 50;
    out.replaceChildren(body.length ? table(['Quando', 'Passageiro', 'Motorista', 'Trajeto', 'Pagamento', 'Valor', 'Situação', ''], body.map((r) => [when(r.at), r.passenger || 'Conta apagada', r.driver || 'Ninguém', `${r.from || 'Sem endereço'} até ${r.to || 'sem endereço'}`, r.payment === 'pix' ? 'Pix' : 'Dinheiro', brl(r.price),
      r.unpaid ? tag('Não paga', 'bad') : tag(...(RIDE[r.status] || [r.status])), h('a', { href: `#viagens/${r.id}`, 'aria-label': `Abrir a viagem ${r.id}` }, 'Abrir')]), { num: [5] }) : h('p', { class: 'note' }, 'Nenhuma viagem encontrada.'));
  };
  const run = busy(go, err, () => load(false));
  more.addEventListener('click', busy(more, err, () => load(true)));
  add(main, h('div', {}, h('h1', {}, 'Viagens'), h('p', { class: 'muted' }, 'Todas as viagens pedidas, da mais nova para a mais antiga. Abra só o que o trabalho pedir.')),
    h('form', { class: 'row end', onsubmit: run }, h('div', { class: 'grow' }, h('label', { for: 'rq' }, 'Passageiro, motorista ou número'), q), h('div', {}, h('label', { for: 'rd' }, 'Dia'), day), go),
    pills('Quais viagens', [['all', 'Todas'], ['done', 'Terminadas'], ['cancelled', 'Canceladas'], ['unpaid', 'Não pagas'], ['pix', 'Só Pix'], ['cash', 'Só dinheiro']], (v) => { filter = v; load(false).catch((e) => { console.error(e); err.textContent = 'Não deu para abrir. Confira a internet.'; }); }), err, out, h('div', { class: 'row' }, more));
  more.hidden = true;
  run();
}

const PIX = { waiting: 'esperando o Pix', paid: 'Pix do app', expired: 'Pix vencido', refunded: 'Pix devolvido' };
async function ridePage(main, mine, id) {
  add(main, h('div', { class: 'row' }, h('a', { href: '#viagens' }, 'Voltar para Viagens')));
  try {
    const r = await rpc('panel_ride', { p_id: Number(id) });
    if (mine !== alive) return;
    if (!r) return add(main, h('p', { class: 'note' }, 'Esta viagem não existe.'));
    const done = r.status === 'completed', stars = (n) => (n ? `deu ${plural(n, 'estrela', 'estrelas')}` : 'não avaliou');
    const step = (at, title, text) => at && h('div', {}, h('strong', {}, `${when(at)}: ${title}`), text && h('p', { class: 'muted small' }, text));
    const mapBox = h('div', { class: 'map' });
    const person = (title, p, extra) => p && h('div', {}, h('strong', {}, p.name || 'Sem nome'), h('p', { class: 'muted small' }, `${title}, ${extra}`), p.comment && h('p', {}, `“${p.comment}”`), openAccount(p.id));
    add(main, h('div', { class: 'row between' }, h('h1', {}, `Viagem ${r.id}`), r.claim && ['waiting', 'owed', 'contested'].includes(r.claim) ? tag('Não paga', 'bad') : tag(...(RIDE[r.status] || [r.status]))),
      h('div', { class: 'cols' }, h('div', { class: 'stack' }, h('div', {}, mapBox, h('p', { class: 'muted small' }, 'Laranja é a partida e escuro é o destino. O caminho que o carro fez não fica guardado.')),
        h('section', { class: 'card list' }, h('h2', {}, 'Como foi'), step(r.at, `${firstName(r.passenger?.name) === 'tudo bem' ? 'Passageiro' : firstName(r.passenger?.name)} pediu`, `${r.from || 'Sem endereço'} até ${r.to || 'sem endereço'}`), step(r.accepted_at, `${r.driver ? firstName(r.driver.name) : 'Motorista'} aceitou`), step(r.arrived_at, 'chegou na partida', r.driver && carText(r.driver)),
          step(r.completed_at, 'viagem terminada', `${String(r.km).replace('.', ',')} km, previsão de ${Math.round(r.min)} minutos`), r.status === 'cancelled' && h('div', {}, h('strong', {}, { passenger: 'Cancelada pelo passageiro', driver: 'Cancelada pelo motorista', system: 'Cancelada pelo sistema' }[r.cancelled_by] || 'Cancelada')))),
      h('div', { class: 'stack' }, box(done ? 'O dinheiro desta viagem' : 'Valores previstos', h('dl', {}, line('Pagamento', r.payment === 'cash' ? 'Dinheiro' : PIX[r.pix] || 'Pix direto ao motorista'), line('Preço da viagem', brl(r.price)), r.discount > 0 && line('Desconto do selo, já no preço', brl(r.discount)), r.tip && line('Gorjeta', brl(r.tip)),
        done && line('Total do passageiro', brl(Number(r.price) + Number(r.tip || 0))), line('Taxa da Pommer Go', r.waived ? 'Sem taxa, prêmio de indicação' : brl(r.commission) + (r.fee_pct ? `, faixa de ${String(r.fee_pct).replace('.', ',')}%` : '')), line('Do motorista, com a gorjeta', brl(r.price - r.commission + Number(r.tip || 0))), r.claim && line('Reclamação de pagamento', CLAIM[r.claim]))),
      h('section', { class: 'card list' }, h('h2', {}, 'Quem viajou'), person('Passageiro', r.passenger, stars(r.passenger?.stars)), r.guest && h('div', {}, h('strong', {}, r.guest), h('p', { class: 'muted small' }, 'Foi no lugar de quem pediu')), person('Motorista', r.driver, stars(r.driver?.stars)), !r.driver && h('div', {}, 'Ninguém aceitou.')))));
    if (!window.L) return;
    const pin = (cls) => L.divIcon({ className: '', html: `<div class="pin ${cls}"></div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
    const map = L.map(mapBox).fitBounds([r.origin, r.dest], { padding: [50, 50], maxZoom: 16 });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    L.marker(r.origin, { icon: pin('from'), title: 'Partida', alt: 'Partida' }).addTo(map);
    L.marker(r.dest, { icon: pin('to'), title: 'Destino', alt: 'Destino' }).addTo(map);
  } catch (e) { console.error(e); if (mine === alive) add(main, h('p', { class: 'error', role: 'alert' }, 'Não deu para abrir a viagem. Confira a internet e tente de novo.')); }
}

// ---------- Pagamentos ----------
const DAY = 864e5;
const today = () => new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })); // o dia de hoje em Brasília, à meia-noite UTC
const iso = (d) => d.toISOString().slice(0, 10);
const dayName = (s, o = { weekday: 'long', day: '2-digit', month: '2-digit' }) => new Date(s).toLocaleDateString('pt-BR', { ...o, timeZone: 'UTC' });

function moneyPage(main, mine) {
  const err = errorBox(), out = h('div', { class: 'stack' }), sub = h('p', { class: 'muted', role: 'status' });
  const a = h('input', { id: 'ma', type: 'date' }), b = h('input', { id: 'mb', type: 'date' }), go = h('button', { class: 'main', type: 'submit' }, 'Ver');
  let turn = 0;
  const load = async (from, to) => {
    const t = ++turn;
    err.textContent = '';
    const m = await rpc('panel_money', { p_from: from, p_to: to });
    if (mine !== alive || t !== turn) return;
    sub.textContent = from === to ? dayName(from) : `De ${dayName(from, { day: '2-digit', month: '2-digit', year: 'numeric' })} a ${dayName(to, { day: '2-digit', month: '2-digit', year: 'numeric' })}`;
    draw(m);
  };
  const safe = (from, to) => load(from, to).catch((e) => { console.error(e); err.textContent = (e.code === 'P0001' && e.message) || 'Não deu para abrir. Confira a internet e tente de novo.'; });
  const draw = (m) => {
    const t = m.total;
    if (!t.n) return out.replaceChildren(h('p', { class: 'note' }, 'Nenhuma viagem terminada neste período.'));
    const N = (k) => Number(t[k]), owed = N('direct_fee') + N('cash_fee'), part = N('app') - N('app_fee') + N('app_tip');
    const big = (label, v, hint, cls) => h('div', {}, h('p', { class: 'muted small' }, cls && h('span', { class: `dot ${cls}` }), label), h('p', { class: 'number' }, brl(v)), h('p', { class: 'muted small' }, hint));
    const share = N('price') > 0 && N('fee') > 0 ? N('fee') / N('price') : 0;
    const bar = share > 0 && h('div', { class: 'share', role: 'img', 'aria-label': `De cada R$ 100, ${brl(share * 100)} é da Pommer Go` }, h('span', { class: 'drv' }), h('span', { class: 'pom' }));
    if (bar) { bar.firstChild.style.flexGrow = 1 - share; bar.lastChild.style.flexGrow = share; }
    out.replaceChildren(...[
      m.pix_test && t.app > 0 && note('O Pix do app ainda é de teste. Os valores de “Pix pelo app” são simulados e não entraram em conta nenhuma.', 'warn'),
      box(null, h('div', { class: 'cols trio' }, big('Preço das viagens', t.price, plural(t.n, 'viagem terminada', 'viagens terminadas')), big('Dos motoristas', N('price') - N('fee'), 'Sem contar as gorjetas', 'drv'), big('Da Pommer Go', t.fee, 'Taxas, já sem os descontos do selo', 'pom')), bar, t.tip > 0 && h('p', { class: 'muted' }, `Gorjetas, todas dos motoristas: ${brl(t.tip)}`)),
      h('div', { class: 'cols' }, box('Pix pelo app', h('dl', {}, line('Passa pela Pommer Go', brl(N('app') + N('app_tip'))), line('Taxa que já fica', brl(t.app_fee)), line('Parte dos motoristas', brl(part)))),
        box('Dinheiro e Pix direto', h('dl', {}, line('Em dinheiro, com os motoristas', brl(t.cash)), line('Pix direto aos motoristas', brl(t.direct)), line('Taxa que eles devem', brl(owed))))),
      box('Acerto com cada motorista', h('p', { class: 'muted' }, 'A parte dele no Pix do app, menos a taxa das viagens em dinheiro e Pix direto. O painel ainda não guarda o que já foi pago.'),
        table(['Motorista', 'Viagens', 'Parte dele no Pix do app', 'Taxa que ele deve', 'Acerto'], m.drivers.map((d) => {
          const p = d.app - d.app_fee + Number(d.app_tip), w = Number(d.direct_fee) + Number(d.cash_fee), s = p - w;
          return [d.name || 'Sem nome', String(d.n), brl(p), brl(w), `${Math.abs(s) < 0.005 ? 'Nada' : s > 0 ? 'Pagar' : 'Receber'} ${Math.abs(s) < 0.005 ? '' : brl(Math.abs(s))}`.trim()];
        }), { num: [1, 2, 3, 4] })),
      m.days.length > 1 && box('Dia a dia', table(['Dia', 'Viagens', 'Pix do app', 'Pix direto', 'Dinheiro', 'Total', 'Da Pommer Go'], m.days.map((d) => [dayName(d.day), String(d.n), brl(d.app), brl(d.direct), brl(d.cash), brl(d.price), brl(d.fee)]), { num: [1, 2, 3, 4, 5, 6], foot: ['Total', String(t.n), brl(t.app), brl(t.direct), brl(t.cash), brl(t.price), brl(t.fee)] })),
    ].filter(Boolean));
  };
  const range = { week: () => { const d = today(); return [iso(new Date(d - ((d.getUTCDay() + 6) % 7) * DAY)), iso(d)]; }, day: () => [iso(today()), iso(today())], month: () => [`${iso(today()).slice(0, 7)}-01`, iso(today())] };
  const dates = h('form', { class: 'row end', hidden: true, onsubmit: busy(go, err, async () => { if (!a.value || !b.value) throw friendly('Escolha as duas datas.'); await load(a.value, b.value); }) },
    h('div', {}, h('label', { for: 'ma' }, 'Do dia'), a), h('div', {}, h('label', { for: 'mb' }, 'Até o dia'), b), go);
  add(main, h('div', {}, h('h1', {}, 'Pagamentos'), sub),
    pills('Período', [['week', 'Semana'], ['day', 'Hoje'], ['month', 'Mês'], ['pick', 'Escolher datas']], (v) => { dates.hidden = v !== 'pick'; if (v !== 'pick') safe(...range[v]()); }), dates, err, out);
  safe(...range.week());
}
