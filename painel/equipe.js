'use strict';
// Selo, relatos, feedbacks, fotos denunciadas, contas, nota baixa e a senha de bloqueio (m46). Usa as peças de painel.js e cadastro.js.

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const tag = (text, cls = '') => h('span', { class: `chip ${cls}` }, text);
const box = (title, ...kids) => h('section', { class: 'card stack' }, title && h('h2', {}, title), ...kids);
const quote = (who, text) => h('blockquote', {}, h('p', { class: 'muted small' }, who), h('p', {}, text));
const carText = (d) => [d.model, d.color, d.plate].filter(Boolean).join(', ') || 'Sem dados';
const openAccount = (id) => can('contas') && id && h('button', { type: 'button', onclick: () => { location.hash = `contas/${id}`; } }, 'Abrir a conta');

// ---------- Bloquear ----------
const DRIVER_BLOCK = ' Se você não concorda, conte o seu lado em Ajuda e relatos. A equipe vai ler e responder.';
const BLOCK = {
  // O app do motorista mostra a mensagem inteira
  driver: (name, car) => [
    ['Usou outro carro', `o veículo usado nas corridas não é o do cadastro${car ? ` (${car})` : ''}.`],
    ['Outra pessoa dirigiu', 'outra pessoa dirigiu usando a sua conta. Ela é só sua.'],
    ['Direção perigosa', 'a forma de dirigir em algumas corridas colocou pessoas em risco.'],
    ['Falta de respeito', 'as regras de respeito não foram seguidas em uma corrida.'],
    ['Cobrou por fora', 'foi cobrado um valor diferente do que aparece no app.'],
    ['Outro motivo', '[escreva o motivo].'],
  ].map(([a, b]) => [a, `Olá, ${firstName(name)}. Sua conta foi bloqueada porque ${b}${DRIVER_BLOCK}`]),
  // O app do passageiro põe o motivo no meio de uma frase pronta
  passenger: () => [
    ['Foto imprópria', 'uma foto enviada não segue as regras da Pommer Go'],
    ['Falta de respeito', 'as regras de respeito não foram seguidas em uma corrida'],
    ['Corridas não pagas', 'há corridas em dinheiro sem pagamento'],
    ['Dados falsos', 'os dados do cadastro não conferem'],
    ['Outro motivo', '[escreva o motivo]'],
  ],
};

/** Escolhe o motivo, confere a mensagem e digita a senha de bloqueio. */
function blockForm({ page, user, name, as, car, ref, first, cancel, done }) {
  const err = errorBox(), id = `b${++formSeq}`;
  const text = h('textarea', { id: `${id}t`, rows: as === 'driver' ? 5 : 3, maxlength: 600 });
  const preview = h('p', { class: 'muted small' });
  const draw = () => { preview.textContent = as === 'driver' ? 'Mude só o que precisar. Não conte quem reclamou.'
    : `A pessoa vai ler: Sua conta está bloqueada para pedir corridas. Motivo: ${text.value.trim().replace(/[. ]+$/, '') || '…'}. Fale com a equipe em Segurança e suporte.`; };
  text.addEventListener('input', draw); draw();
  const pass = h('input', { id: `${id}p`, type: 'password', autocomplete: 'off', maxlength: 64 });
  const go = h('button', { class: 'danger', type: 'submit' }, 'Confirmar o bloqueio');
  const all = [...(first || []), ...BLOCK[as](name, car)];
  return h('form', { class: 'stack reject', onsubmit: busy(go, err, async () => {
    const note = text.value.trim();
    if (!note) throw friendly('Escolha um motivo.');
    if (note.includes('[')) throw friendly('Troque o texto entre colchetes antes de confirmar.');
    if (!pass.value) throw friendly('Digite a senha de bloqueio.');
    const st = await rpc('panel_block', { p_page: page, p_user: user, p_as: as, p_password: pass.value, p_note: note, p_ref: ref ?? null });
    pass.value = '';
    if (st === 'none') throw friendly(me.owner ? 'Você ainda não criou a sua senha de bloqueio. Crie em "Quem tem acesso".' : 'Você ainda não tem senha de bloqueio. Peça ao dono.');
    if (st === 'wrong') throw friendly('Senha errada. Com 3 erros seguidos, os seus bloqueios param por 30 minutos.');
    if (st === 'stopped') throw friendly('Foram 3 senhas erradas. Os seus bloqueios estão parados por 30 minutos e o dono foi avisado. Nenhuma conta foi bloqueada.');
    if (st !== 'ok') throw new Error(st);
    await done();
  }) },
  h('fieldset', {}, h('legend', {}, 'Qual é o motivo?'), all.map(([label, body], i) => h('label', { class: 'check', for: `${id}${i}` },
    h('input', { type: 'radio', name: id, id: `${id}${i}`, onchange: () => { text.value = body; err.textContent = ''; draw(); } }), label))),
  h('div', {}, h('label', { for: text.id }, 'Mensagem que a pessoa vai ler no app'), text, preview),
  h('div', { class: 'narrow' }, h('label', { for: pass.id }, 'Senha de bloqueio'), pass),
  err, h('div', { class: 'row' }, go, h('button', { type: 'button', onclick: cancel }, 'Voltar')));
}
/** Botão que abre o formulário de bloqueio logo abaixo. */
function blockButton(label, slot, options) {
  return h('button', { type: 'button', class: 'danger', onclick: () => slot.replaceChildren(blockForm({ ...options, cancel: () => slot.replaceChildren() })) }, label);
}

// ---------- Senha de bloqueio (só o dono) ----------
function lockCard(factors) {
  const list = h('div', { class: 'list' }, h('p', { class: 'muted' }, 'Abrindo…'));
  const card = h('section', { class: 'card stack' }, h('h2', {}, 'Senha para bloquear contas'),
    h('p', { class: 'muted' }, 'Entrar no painel não basta para bloquear alguém: o bloqueio pede esta outra senha. Cada pessoa tem a sua, e ninguém consegue ver depois, nem você.'), list);
  const load = async (message) => {
    const all = await rpc('panel_lock_list');
    list.replaceChildren(...(message ? [h('p', { class: 'note ok', role: 'status' }, message)] : []), ...all.map((m) => {
      const slot = h('div'), who = m.me ? 'Você' : m.name || m.email;
      const state = m.stopped_until ? `Parada por 3 erros, até ${when(m.stopped_until)}` : m.set_at ? `Criada em ${when(m.set_at)}` : 'Sem senha, não bloqueia ninguém';
      return h('div', { class: 'stack' }, h('div', { class: 'row between' }, h('div', {}, h('strong', {}, who), h('p', { class: 'muted small' }, state)),
        h('div', { class: 'row' }, (!m.owner || m.me) && h('button', { type: 'button', onclick: () => slot.replaceChildren(form(m, slot)) }, m.set_at ? 'Trocar a senha' : 'Criar a senha'),
          m.set_at && act('Retirar', 'danger', async () => { await rpc('panel_lock_remove', { p_email: m.email }); await load(`Senha retirada. ${who} não bloqueia mais ninguém.`); }))), slot);
    }));
  };
  const form = (m, slot) => {
    const err = errorBox(), id = `k${++formSeq}`;
    const a = h('input', { id: `${id}a`, type: 'password', autocomplete: 'new-password', maxlength: 64 }), b = h('input', { id: `${id}b`, type: 'password', autocomplete: 'new-password', maxlength: 64 });
    const code = h('input', { id: `${id}c`, inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6 });
    const go = h('button', { class: 'main', type: 'submit' }, 'Salvar a senha');
    return h('form', { class: 'stack narrow', onsubmit: busy(go, err, async () => {
      if (a.value.length < 8 || !/\d/.test(a.value) || !/\p{L}/u.test(a.value)) throw friendly('A senha precisa de 8 letras e números ou mais.');
      if (a.value !== b.value) throw friendly('As duas senhas estão diferentes.');
      const six = code.value.replace(/\D/g, '');
      if (six.length !== 6) throw friendly('Digite os 6 números do código.');
      let ok = false;
      for (const f of factors) { // celular principal ou reserva
        const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: six });
        if (!error) { ok = true; break; }
        if (error.status === 429) throw friendly('Muitas tentativas. Espere alguns minutos.');
        if (!(error.status >= 400 && error.status < 500)) throw error;
      }
      if (!ok) throw friendly('Código errado ou vencido. Digite o que está no celular agora.');
      await rpc('panel_lock_save', { p_email: m.email, p_password: a.value });
      await load('Senha salva. A antiga não vale mais.');
    }) }, h('div', {}, h('label', { for: a.id }, 'Senha nova, com 8 letras e números ou mais'), a), h('div', {}, h('label', { for: b.id }, 'Repita a senha nova'), b),
    h('div', {}, h('label', { for: code.id }, 'Código de 6 números do seu celular'), code), err,
    h('div', { class: 'row' }, go, h('button', { type: 'button', onclick: () => slot.replaceChildren() }, 'Voltar')));
  };
  load().catch((e) => { console.error(e); list.replaceChildren(h('p', { class: 'error' }, 'Não abriu. Confira a internet e abra a página de novo.')); });
  return card;
}

// ---------- Contas ----------
const driverState = (d) => (d.status === 'blocked' ? ['Motorista bloqueado', 'bad'] : d.hold ? ['Parado por nota', 'warn'] : d.status === 'approved' ? ['Motorista liberado', 'ok'] : ['Cadastro de motorista em análise', '']);

function accountsPage(main, mine) {
  const id = argFromUrl();
  if (/^[0-9a-f-]{36}$/.test(id)) return accountPage(main, mine, id);
  const err = errorBox(), out = h('div');
  const q = h('input', { id: 'find', type: 'search', autocomplete: 'off', maxlength: 100, placeholder: 'Ex.: Marli ou ABC1D23' });
  const go = h('button', { class: 'main', type: 'submit' }, 'Buscar');
  const run = busy(go, err, async () => {
    const list = await rpc('panel_accounts', { p_search: q.value.trim() });
    if (mine !== alive) return;
    out.replaceChildren(list.length ? table(['Pessoa', 'Situação', 'Corridas', ''], list.map((a) => [h('strong', {}, a.name || 'Sem nome'),
      h('div', { class: 'row tight' }, a.driver ? tag(...driverState(a)) : tag('Passageiro'), a.blocked && tag('Bloqueado para pedir', 'bad'), a.plate && h('span', { class: 'muted small' }, a.plate)),
      String(a.rides), h('a', { href: `#contas/${a.id}`, 'aria-label': `Abrir a conta de ${a.name || 'sem nome'}` }, 'Abrir')])) : h('p', { class: 'note' }, 'Ninguém encontrado. Confira como escreveu.'));
  });
  add(main, h('div', {}, h('h1', {}, 'Contas'), h('p', { class: 'muted' }, 'Ache qualquer passageiro ou motorista. Sem busca, aparecem as 40 contas mais novas.')),
    h('form', { class: 'row end', onsubmit: run }, h('div', { class: 'grow' }, h('label', { for: 'find' }, 'Nome, e-mail, celular ou placa'), q), go), err, out);
  run();
}

async function accountPage(main, mine, id) {
  const err = errorBox(), body = h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Abrindo a conta…'));
  add(main, h('div', { class: 'row' }, h('a', { href: '#contas' }, 'Voltar para Contas')), body);
  const load = async (message) => {
    const a = await rpc('panel_account', { p_user: id });
    if (mine !== alive) return;
    if (!a) { body.replaceChildren(h('p', { class: 'note' }, 'Esta conta não existe mais.')); return; }
    const d = a.driver;
    const side = (as, blocked, title, state, reason, hint) => {
      const slot = h('div'), who = as === 'driver' ? 'motorista' : 'passageiro';
      return box(null, h('div', { class: 'row between' }, h('h2', {}, title), tag(...state)), reason && quote('Mensagem que a pessoa lê no app', reason), hint && h('p', { class: 'muted' }, hint),
        a.me ? h('p', { class: 'muted small' }, 'Esta é a sua conta. Ela não pode ser bloqueada por aqui.')
          : blocked ? act('Liberar de novo', 'main', async () => { await rpc('panel_unblock', { p_user: id, p_as: as }); await load(`Conta de ${who} liberada. Se faltar algum documento, o app pede.`); })
            : h('div', { class: 'row' }, blockButton('Bloquear a conta', slot, { page: 'contas', user: id, name: a.name, as, car: d && [d.model, d.plate].filter(Boolean).join(', placa '), done: () => load(`Conta de ${who} bloqueada. A pessoa lê o motivo quando abre o app.`) })), slot);
    };
    body.replaceChildren(...[h('h1', {}, `Conta de ${a.name || 'pessoa sem nome'}`), message && h('p', { class: 'note ok', role: 'status' }, message),
      h('div', { class: 'cols' },
        box('Dados', h('dl', {}, line('Celular', phone(a.phone)), line('E-mail', a.email || 'Sem e-mail'), line('Cidade', a.city || 'Sem cidade'), line('Conta criada', when(a.since)), line('CPF', a.cpf ? 'Informado' : 'Não informado'),
          line('Selo Verificado', a.verified ? 'Tem' : 'Não tem'), line('Corridas como passageiro', String(a.trips)), a.unpaid > 0 && line('Corridas não pagas em aberto', String(a.unpaid)))),
        d && box('Motorista', h('dl', {}, line(d.vehicle === 'moto' ? 'Moto' : 'Carro', carText(d)), line('Corridas feitas', String(d.trips)), line('Nota', d.score?.avg != null ? `${String(d.score.avg).replace('.', ',')} em ${plural(d.score.rated, 'avaliação', 'avaliações')}` : 'Sem avaliações'),
          line('Agora', d.busy ? 'Numa corrida' : d.online ? 'Online' : 'Offline')))),
      d && side('driver', d.status === 'blocked', 'Conta de motorista', driverState(d), d.status === 'blocked' && d.note, d.status === 'blocked' ? null : 'Bloquear tira do ar na hora. Se houver uma corrida em andamento, ela continua até o fim.'),
      side('passenger', a.blocked, 'Conta de passageiro', a.blocked ? ['Bloqueado', 'bad'] : ['Liberado', 'ok'], a.blocked && a.blocked_note, a.blocked ? null : 'Bloquear impede pedidos novos.'),
      a.done.length && h('section', { class: 'card list' }, h('h2', {}, 'O que a equipe já fez nesta conta'), a.done.map((x) => h('div', {}, h('strong', {}, DONE[x.action] || x.action), x.note && h('p', {}, x.note), h('p', { class: 'muted small' }, `${when(x.at)}, por ${x.mine ? 'você' : x.by}`)))),
    ].filter(Boolean));
  };
  try { await load(); } catch (e) { console.error(e); if (mine === alive) { body.replaceChildren(err); err.textContent = 'Não deu para abrir a conta. Confira a internet e tente de novo.'; } }
}

// ---------- Nota baixa ----------
const TAGS = { direcao: 'Direção', demora: 'Demora', educacao: 'Educação', limpeza: 'Limpeza', caminho: 'Caminho' };
function lowPage(main, mine) {
  queuePage(main, mine, {
    title: 'Nota baixa', sub: 'Abaixo de 3,0, com 10 avaliações ou mais, o motorista fica fora do ar até a equipe decidir.', empty: 'Nenhum motorista parado por nota.',
    load: () => rpc('panel_low'), key: (d) => d.id,
    label: (d) => [h('strong', {}, d.name || 'Sem nome'), h('span', { class: 'muted small' }, `Nota ${String(d.avg).replace('.', ',')} em ${d.rated}`), d.at && h('span', { class: 'muted small' }, `Parado ${ago(d.at)}`)].filter(Boolean),
    draw: (d, reload) => {
      const slot = h('div'), tags = Object.entries(d.tags).sort((a, b) => b[1] - a[1]), avg = String(d.avg).replace('.', ',');
      return [box(d.name || 'Sem nome', h('dl', {}, line('Celular', phone(d.phone)), line('Veículo', carText(d)), line('Corridas feitas', String(d.trips)), line('Nota', `${avg} em ${plural(d.rated, 'avaliação', 'avaliações')}`), d.warned_at && line('Último aviso no app', when(d.warned_at)))),
        h('div', { class: 'cols' }, box('Do que reclamaram', tags.length ? h('dl', {}, tags.map(([k, n]) => line(TAGS[k] || k, plural(n, 'vez', 'vezes')))) : h('p', { class: 'muted' }, 'Ninguém marcou o motivo.')),
          box('A defesa', d.defense ? quote(d.defense_at ? when(d.defense_at) : 'No app', d.defense) : h('p', { class: 'muted' }, 'O motorista ainda não contou o seu lado.'))),
        d.comments.length && box('Comentários com 3 estrelas ou menos', d.comments.map((c) => quote(`${plural(c.stars, 'estrela', 'estrelas')}, ${when(c.at)}`, c.text))),
        box('O que a equipe decide?', h('div', { class: 'row' },
          act('Liberar para trabalhar', 'main', async () => { await rpc('panel_release_low', { p_driver: d.id }); await reload('Conta liberada. A nota só volta a ser olhada depois de mais 10 avaliações.'); }),
          blockButton('Suspender a conta', slot, { page: 'nota', user: d.id, name: d.name, as: 'driver', car: [d.model, d.plate].filter(Boolean).join(', placa '),
            first: [['Nota abaixo de 3,0', `Olá, ${firstName(d.name)}. Sua conta foi suspensa porque a nota ficou em ${avg} depois dos avisos no app.${DRIVER_BLOCK}`]],
            done: () => reload('Conta suspensa. O motorista lê o motivo no app.') }), openAccount(d.id)), slot)].filter(Boolean);
    },
  });
}

// ---------- Relatos ----------
const TICKET = { cobranca: 'Cobrança', comportamento: 'Comportamento', objeto: 'Objeto esquecido', rota: 'Rota', app: 'Problema no app', outro: 'Outro assunto' };
const RIDE = { requested: ['Procurando motorista', 'warn'], accepted: ['Motorista a caminho', 'warn'], arrived: ['Motorista chegou', 'warn'], in_progress: ['Em andamento', 'warn'], completed: ['Terminada', 'ok'], cancelled: ['Cancelada', ''] };
function ticketsPage(main, mine) {
  queuePage(main, mine, {
    title: 'Relatos', sub: 'O que passageiros e motoristas escreveram em Ajuda e relatos.', empty: 'Nenhum relato para responder.',
    load: () => rpc('panel_tickets'), key: (x) => x.id,
    label: (x) => [h('strong', {}, x.name || 'Sem nome'), h('span', { class: 'muted small' }, TICKET[x.kind] || x.kind), h('span', { class: 'muted small' }, `Escreveu ${ago(x.at)}`)],
    draw: (x, reload) => {
      const err = errorBox(), r = x.ride, text = h('textarea', { id: `t${x.id}`, rows: 5, maxlength: 1000 }), go = h('button', { class: 'main', type: 'submit' }, 'Enviar resposta');
      return [box(null, h('div', { class: 'row between' }, h('h2', {}, x.name || 'Sem nome'), tag(TICKET[x.kind] || x.kind)), quote(when(x.at), x.message),
        h('dl', {}, line('Conta', x.role === 'driver' ? 'Motorista' : 'Passageiro'), line('Celular', phone(x.phone)), line('Corridas', String(x.trips)), line('Relatos antes deste', String(x.before))), openAccount(x.user) && h('div', { class: 'row' }, openAccount(x.user))),
      r && box('Corrida de que a pessoa fala', h('dl', {}, line('Número', String(r.id)), line('Quando', when(r.at)), line('Trajeto', `${r.from || 'Sem endereço'} até ${r.to || 'sem endereço'}`), line('Situação', RIDE[r.status]?.[0] || r.status), line('Valor', `${brl(r.price)}, ${r.payment === 'pix' ? 'Pix' : 'dinheiro'}`),
        x.role === 'driver' ? line('Passageiro', r.passenger || 'Conta apagada') : line('Motorista', r.driver ? `${r.driver}, ${carText(r)}` : 'Ninguém aceitou'),
        x.role === 'driver' ? line('Celular do passageiro', phone(r.passenger_phone)) : r.driver && line('Celular do motorista', phone(r.driver_phone)))),
      box(null, h('form', { class: 'stack', onsubmit: busy(go, err, async () => {
        if (text.value.trim().length < 5) throw friendly('Escreva a resposta.');
        await rpc('panel_answer', { p_id: x.id, p_answer: text.value.trim() });
        await reload('Resposta enviada. A pessoa lê no app, em Ajuda e relatos.');
      }) }, h('div', {}, h('label', { for: text.id }, 'Sua resposta'), text, h('p', { class: 'muted small' }, 'Não passe o telefone nem o endereço de outra pessoa.')), err, h('div', { class: 'row' }, go)))].filter(Boolean);
    },
  });
}

// ---------- Feedbacks ----------
const OPINION = { ideia: ['Ideia', ''], elogio: ['Elogio', 'ok'], nao_gostei: ['Não gostei', 'warn'] };
function feedbacksPage(main, mine) {
  const err = errorBox(), out = h('div', { class: 'stack' }), done = h('p', { class: 'note ok', role: 'status', hidden: true });
  let items = [], app = '', kind = '', read = false;
  const draw = () => {
    const list = items.filter((x) => (!app || x.app === app) && (!kind || x.kind === kind));
    out.replaceChildren(...(list.length ? list.map((x) => box(null, h('div', { class: 'row between' }, h('div', {}, h('h2', {}, x.name || 'Sem nome'),
      h('p', { class: 'muted small' }, [x.app === 'driver' ? 'App do motorista' : 'App do passageiro', x.version && `versão ${x.version}`, when(x.at)].filter(Boolean).join(', '))), tag(...(OPINION[x.kind] || [x.kind]))), h('p', { class: 'said' }, x.message),
      !read && h('div', { class: 'row' }, act('Marcar como lido', '', () => finish(x, false, 'Marcado como lido.')), act('Passar para Relatos', '', () => finish(x, true, 'Passou para Relatos. A pessoa vê a resposta em Ajuda e relatos.')))))
      : [h('p', { class: 'note' }, read ? 'Nenhum feedback lido aqui.' : 'Nenhum feedback novo aqui.')]));
  };
  const finish = async (x, ticket, text) => { await rpc('panel_feedback_done', { p_id: x.id, p_ticket: ticket }); items = items.filter((y) => y !== x); done.textContent = text; done.hidden = false; draw(); };
  const load = async () => { items = await rpc('panel_feedbacks', { p_read: read }); if (mine === alive) draw(); };
  add(main, h('div', {}, h('h1', {}, 'Feedbacks'), h('p', { class: 'muted' }, 'Enviados pela tela “Sua opinião” dos apps. Só para ler: a pessoa não espera resposta.')),
    h('div', { class: 'row wide' }, pills('Quais', [['', 'Novos'], ['1', 'Lidos']], (v) => { read = !!v; done.hidden = true; load().catch((e) => { console.error(e); err.textContent = 'Não deu para abrir. Confira a internet.'; }); }),
      pills('App', [['', 'Todos'], ['passenger', 'Passageiros'], ['driver', 'Motoristas']], (v) => { app = v; draw(); }), pills('Tipo', [['', 'Todos os tipos'], ['ideia', 'Ideia'], ['elogio', 'Elogio'], ['nao_gostei', 'Não gostei']], (v) => { kind = v; draw(); })), done, err, out);
  load().catch((e) => { console.error(e); err.textContent = 'Não deu para abrir. Confira a internet e tente de novo.'; });
}

// ---------- Fotos denunciadas ----------
function reportsPage(main, mine) {
  queuePage(main, mine, {
    title: 'Fotos denunciadas', sub: 'A foto some para todos os motoristas na hora da denúncia.', empty: 'Nenhuma foto denunciada.',
    load: () => rpc('panel_reports'), key: (x) => x.id,
    label: (x) => [h('strong', {}, x.name || 'Conta apagada'), h('span', { class: 'muted small' }, 'Foto do ponto de referência'), h('span', { class: 'muted small' }, `Denunciada ${ago(x.at)}`)],
    draw: (x, reload) => {
      const slot = h('div'), cover = h('div', { class: 'photo' });
      cover.append(h('button', { type: 'button', onclick: () => cover.replaceWith(docPhoto(x.path, 'Foto denunciada', 'place-photos')) }, 'Mostrar a foto'));
      return [h('div', { class: 'cols' }, box('Foto', cover, h('p', { class: 'muted small' }, 'Ela pode ser forte. Por isso começa coberta.')),
        box('Quem enviou', h('dl', {}, line('Passageiro', x.name || 'Conta apagada'), line('Celular', phone(x.phone)), line('Corridas', String(x.trips)), line('Denúncias antes desta', String(x.before)), line('Quem denunciou', x.by || 'Conta apagada'), x.ride && line('Corrida', String(x.ride))), openAccount(x.user))),
      box('O que a equipe decide?', h('div', { class: 'row' }, x.user && !x.blocked && blockButton('Bloquear o passageiro', slot, { page: 'fotos', user: x.user, name: x.name, as: 'passenger', ref: x.id, done: () => reload('Conta bloqueada. A pessoa não consegue mais pedir corridas.') }),
        act('Encerrar sem bloquear', '', async () => { await rpc('panel_report_close', { p_id: x.id }); await reload('Denúncia encerrada. A foto continua fora do app.'); })), slot)];
    },
  });
}

// ---------- Selo Verificado ----------
REASONS.seal = () => [
  ['Selfie escura', 'Ainda não deu para aprovar o seu selo, porque a selfie ficou escura ou embaçada. Tire outra num lugar claro.'],
  ['Documento não aparece', 'Ainda não deu para aprovar o seu selo, porque o documento não aparece bem na selfie. Tire outra segurando o documento de frente.'],
  ['Fotos diferentes', 'Ainda não deu para aprovar o seu selo, porque não conseguimos confirmar que a selfie e a foto do perfil são da mesma pessoa. Troque a foto do perfil e tente de novo.'],
];
function sealsPage(main, mine) {
  queuePage(main, mine, {
    title: 'Selo Verificado', sub: 'O selo dá R$ 5 na próxima corrida e prioridade no pedido.', empty: 'Nenhum pedido de selo esperando.',
    load: () => rpc('panel_seals'), key: (x) => x.id,
    label: (x) => [h('strong', {}, x.name || 'Sem nome'), h('span', { class: 'muted small' }, plural(x.trips, 'corrida', 'corridas')), h('span', { class: 'muted small' }, `Pediu ${ago(x.at)}`)],
    draw: (x, reload) => {
      const slot = h('div'), ready = x.avatar_ok && x.avatar && !x.blocked;
      const review = (ok, note) => rpc('panel_review_seal', { p_user: x.id, p_at: x.at, p_approve: ok, p_note: note ?? null });
      return [box(x.name || 'Sem nome', h('dl', {}, line('Celular', phone(x.phone)), line('CPF', x.cpf ? 'Informado' : 'Não informado'), line('Corridas', String(x.trips)), line('Reclamações de falta de pagamento', String(x.claims)), line('Conta criada', when(x.since)))),
        h('div', { class: 'cols' }, box('Selfie com o documento', docPhoto(x.selfie, 'Selfie com o documento', 'verifications')), box('Foto do perfil', publicPhoto(x.avatar, 'Foto do perfil'))),
        box('É a mesma pessoa nas duas fotos?', !ready && note(x.blocked ? 'A conta está bloqueada. Não dá para dar o selo.' : 'A foto do perfil ainda não foi aprovada. Só dá para dar o selo depois disso.', 'warn'),
          h('div', { class: 'row' }, ready && act('Dar o selo', 'main', async () => { await review(true); await reload('Selo dado. A pessoa recebeu o aviso.'); }),
            h('button', { type: 'button', class: 'danger', onclick: () => slot.replaceChildren(rejectForm({ name: x.name, reasons: REASONS.seal(), cancel: () => slot.replaceChildren(),
              send: async (n) => { await review(false, n); await reload('Recusado. A pessoa lê o motivo no app.'); } })) }, 'Recusar')), slot)];
    },
  });
}

Object.assign(DONE, { block_driver: 'Motorista bloqueado', block_passenger: 'Passageiro bloqueado', unblock_driver: 'Motorista liberado de novo', unblock_passenger: 'Passageiro liberado de novo', lock_stopped: '3 senhas de bloqueio erradas',
  release_low: 'Liberado depois da nota baixa', answer: 'Relato respondido', to_ticket: 'Feedback passou para Relatos', report_closed: 'Denúncia de foto encerrada', approve_seal: 'Selo aprovado', reject_seal: 'Selo recusado',
  claim_owed: 'Decidido que falta pagar', claim_settled: 'Decidido que já foi pago', claim_dismissed: 'Reclamação encerrada' });
