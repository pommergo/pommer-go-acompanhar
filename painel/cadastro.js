'use strict';
// Páginas do setor Cadastro: motoristas novos e trocas (m44). Usa as peças de painel.js, que carrega depois.

const CONTEST = ' Se achar que foi engano, fale com a gente em Ajuda e relatos.';
const firstName = (name) => (name || '').trim().split(/\s+/)[0] || 'tudo bem';
const vehicleWord = (v) => (v === 'moto' ? 'da moto' : 'do carro');

// Motivos prontos: [botão, mensagem]. A pessoa pode mudar o texto antes de enviar.
const REASONS = {
  cnh: () => [
    ['Embaçada ou escura', 'A foto da CNH ficou embaçada ou escura. Tire outra num lugar claro, com o celular parado.'],
    ['Não aparece inteira', 'A CNH não aparece inteira na foto. Envie a frente e o verso, com todos os cantos aparecendo.'],
    ['CNH vencida', 'A sua CNH está vencida. Envie a foto da CNH renovada.'],
    ['Sem EAR', 'A sua CNH não mostra a observação EAR (exerce atividade remunerada). Inclua no Detran e envie a CNH nova.'],
  ],
  crlv: (v) => [
    ['Embaçado ou escuro', `O documento ${vehicleWord(v)} ficou embaçado ou escuro. Tire outra foto num lugar claro, com o celular parado.`],
    ['Documento vencido', `O documento ${vehicleWord(v)} não é do ano atual. Envie o documento em dia.`],
    ['Dados diferentes', 'A placa ou o modelo do documento são diferentes do cadastro. Confira e envie de novo.'],
  ],
  car: (v) => [
    ['Placa não aparece', `A placa não aparece na foto ${vehicleWord(v)}. Tire outra de frente, com a placa inteira.`],
    ['Embaçada ou escura', `A foto ${vehicleWord(v)} ficou embaçada ou escura. Tire outra de dia, com o celular parado.`],
    ['Veículo diferente', 'O veículo da foto é diferente do cadastro. Confira o modelo, a cor e a placa e envie de novo.'],
  ],
  vehicle: () => [
    ['Placa não aparece', 'Ainda não deu para aprovar a troca, porque a placa não aparece na foto. Tire outra de frente, com a placa inteira.'],
    ['Documento ilegível', 'Ainda não deu para aprovar a troca, porque o documento do veículo está embaçado ou escuro. Envie outra foto num lugar claro.'],
    ['Dados diferentes', 'Ainda não deu para aprovar a troca, porque o modelo ou a placa do documento é diferente do pedido. Confira e envie de novo.'],
    ['Documento vencido', 'Ainda não deu para aprovar a troca, porque o documento do veículo está vencido. Envie o documento em dia.'],
  ],
  name: () => [
    ['Diferente da CNH', 'Ainda não deu para trocar o seu nome, porque o nome pedido é diferente do que está na CNH. Escreva igual ao documento.'],
    ['CNH antiga', 'Ainda não deu para trocar o seu nome, porque a CNH que temos está com o nome antigo. Fale com a gente em Ajuda e relatos para enviar a nova.'],
  ],
  photo: () => [
    ['Rosto não aparece', 'Ainda não deu para trocar a sua foto, porque o rosto não aparece bem. Tire outra de frente, num lugar claro.'],
    ['Óculos ou boné', 'Ainda não deu para trocar a sua foto, porque óculos escuros ou boné cobrem o rosto. Tire outra sem eles.'],
    ['Não deu para confirmar', 'Ainda não deu para trocar a sua foto, porque não conseguimos confirmar que é a mesma pessoa da CNH. Tire outra de frente, sem filtro.'],
    ['Mais de uma pessoa', 'Ainda não deu para trocar a sua foto, porque aparece mais de uma pessoa. Envie uma foto só sua.'],
  ],
};

let formSeq = 0;
/** Recusar com mensagem pronta: escolhe o motivo, muda o que precisar e envia. */
function rejectForm({ name, reasons, send, cancel }) {
  const err = errorBox(), id = `r${++formSeq}`;
  const text = h('textarea', { id: `${id}t`, rows: 5, maxlength: 600 });
  const wrap = (body) => `Olá, ${firstName(name)}. ${body}${CONTEST}`;
  const all = [...reasons, ['Outro motivo', '[escreva o motivo e o que a pessoa deve fazer]']];
  const go = h('button', { class: 'danger', type: 'submit' }, 'Recusar e avisar');
  return h('form', { class: 'stack reject', onsubmit: busy(go, err, async () => {
    const note = text.value.trim();
    if (!note) throw friendly('Escolha um motivo.');
    if (note.includes('[')) throw friendly('Troque o texto entre colchetes antes de enviar.');
    await send(note);
  }) },
  h('fieldset', {}, h('legend', {}, 'Qual é o motivo?'), all.map(([label, body], i) => h('label', { class: 'check', for: `${id}${i}` },
    h('input', { type: 'radio', name: id, id: `${id}${i}`, onchange: () => { text.value = wrap(body); err.textContent = ''; } }), label))),
  h('div', {}, h('label', { for: text.id }, 'Mensagem que a pessoa vai ler no app'), text, h('p', { class: 'muted small' }, 'Mude só o que precisar.')),
  err, h('div', { class: 'row' }, go, h('button', { type: 'button', onclick: cancel }, 'Voltar')));
}

/** Foto particular: abre com um endereço que vale 5 minutos. */
function docPhoto(path, alt, bucket = 'driver-docs') {
  const box = h('div', { class: 'photo' }, h('p', { class: 'muted small' }, path ? 'Abrindo a foto…' : 'Nenhuma foto enviada'));
  if (path) {
    sb.storage.from(bucket).createSignedUrl(path, 300).then(({ data, error }) => {
      if (error) throw error;
      showPhoto(box, data.signedUrl, alt);
    }).catch((e) => { console.error(e); box.replaceChildren(h('p', { class: 'error' }, 'A foto não abriu. Toque em Atualizar.')); });
  }
  return box;
}
function showPhoto(box, src, alt) {
  const img = h('img', { src, alt, onerror: () => box.replaceChildren(h('p', { class: 'error' }, 'A foto não abriu. Toque em Atualizar.')) });
  const zoom = h('button', { type: 'button', class: 'zoom', 'aria-expanded': 'false', 'aria-label': `Ver maior: ${alt}`, onclick: () => zoom.setAttribute('aria-expanded', box.classList.toggle('big')) }, img);
  box.replaceChildren(zoom);
}
function publicPhoto(url, alt) {
  const box = h('div', { class: 'photo' }, h('p', { class: 'muted small' }, 'Sem foto'));
  if (url) showPhoto(box, url, alt);
  return box;
}

/** Lista à esquerda e o pedido escolhido à direita. draw(item, reload) monta o pedido. */
function queuePage(main, mine, { title, sub, load, key, label, draw, empty }) {
  const list = h('div', { class: 'queue' }), body = h('div', { class: 'stack' }), err = errorBox(), done = h('p', { class: 'note ok', role: 'status', hidden: true });
  const again = h('button', { type: 'button' }, 'Atualizar');
  let items = [], chosen = null;
  const pick = (id) => {
    chosen = id;
    const item = items.find((x) => key(x) === id);
    list.replaceChildren(...items.map((x) => h('button', { type: 'button', 'aria-pressed': String(key(x) === id), onclick: () => { done.hidden = true; pick(key(x)); } }, ...label(x))));
    body.replaceChildren(...(item ? draw(item, reload) : [h('p', { class: 'note' }, empty)]));
  };
  const reload = async (message) => {
    items = await load();
    if (mine !== alive) return;
    done.hidden = typeof message !== 'string';
    if (!done.hidden) done.textContent = message;
    pick(items.some((x) => key(x) === chosen) ? chosen : items.length ? key(items[0]) : null);
  };
  const refresh = busy(again, err, () => reload());
  again.addEventListener('click', refresh);
  main.append(h('div', { class: 'row between' }, h('div', {}, h('h1', {}, title), h('p', { class: 'muted' }, sub)), again), err, done, h('div', { class: 'split' }, list, body));
  refresh();
}

/** Roda uma decisão e, se der erro porque algo mudou, mostra a frase do banco. */
const act = (label, cls, fn) => {
  const err = errorBox();
  const b = h('button', { type: 'button', class: cls }, label);
  b.addEventListener('click', busy(b, err, fn));
  return h('div', { class: 'act' }, b, err);
};

// ---------- Motoristas novos ----------
const STATE = { missing: ['Falta enviar', ''], sent: ['Para conferir', 'warn'], approved: ['Conferido', 'ok'], rejected: ['Recusado, esperando outro', 'bad'] };
const chip = (status) => h('span', { class: `chip ${STATE[status][1]}` }, STATE[status][0]);

function driversPage(main, mine) {
  queuePage(main, mine, {
    title: 'Motoristas novos', sub: 'Prazo prometido no app: até 2 dias úteis.',
    empty: 'Nenhum cadastro esperando.',
    load: () => rpc('panel_drivers'), key: (d) => d.id,
    label: (d) => [h('strong', {}, d.name || 'Sem nome'), h('span', { class: 'muted small' }, d.todo ? (d.ready ? 'Tudo conferido, falta liberar' : 'Para conferir') : 'Esperando o motorista'), d.sent_at && h('span', { class: 'muted small' }, `Enviado ${ago(d.sent_at)}`)].filter(Boolean),
    draw: driverDetail,
  });
}

function driverDetail(d, reload) {
  const moto = d.vehicle === 'moto';
  const item = (id, title, hint, photo) => {
    const data = d[id], slot = h('div');
    const review = (ok, note) => rpc('panel_review_doc', { p_driver: d.id, p_item: id, p_file: data.file, p_approve: ok, p_note: note ?? null });
    const no = id === 'face'
      ? act('Pedir outra foto', 'danger', async () => { await review(false); await reload('Pedido enviado. O app vai pedir outra foto do rosto.'); })
      : h('button', { type: 'button', class: 'danger', onclick: () => slot.replaceChildren(rejectForm({
        name: d.name, reasons: REASONS[id](d.vehicle), cancel: () => slot.replaceChildren(),
        send: async (note) => { await review(false, note); await reload('Recusado. O motorista recebeu o aviso e pode enviar outra foto.'); },
      })) }, 'Recusar');
    return h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, title), chip(data.status)), photo, h('p', { class: 'muted small' }, hint),
      data.note && data.status === 'rejected' && note(`Mensagem enviada: ${data.note}`, 'warn'),
      data.status === 'sent' && h('div', { class: 'row' }, act('Aprovar', 'main', async () => { await review(true); await reload(`${title}: aprovado.`); }), no), slot);
  };
  return [
    h('section', { class: 'card' }, h('h2', {}, d.name || 'Sem nome'), h('dl', {},
      line('Celular', phone(d.phone)), line('Cidade', d.city || 'Sem cidade'), line(moto ? 'Moto' : 'Carro', [d.model, d.color, d.plate].filter(Boolean).join(', ') || 'Falta preencher'))),
    h('div', { class: 'cols' },
      item('face', 'Foto do rosto', 'O rosto aparece de frente, sem óculos escuros nem boné?', publicPhoto(d.face.file, 'Foto do rosto')),
      item('cnh', 'CNH', 'É a mesma pessoa da foto do rosto? Está legível e na validade?', docPhoto(d.cnh.file, 'CNH')),
      item('crlv', moto ? 'Documento da moto' : 'Documento do carro', 'A placa e o modelo são iguais aos do cadastro?', docPhoto(d.crlv.file, 'Documento do veículo')),
      item('car', moto ? 'Foto da moto' : 'Foto do carro', 'A placa aparece e é igual à do documento?', docPhoto(d.car.file, 'Foto do veículo'))),
    idsCard(d, reload),
    h('section', { class: 'card stack' }, h('h2', {}, 'Liberar para dirigir'),
      d.ready ? h('p', { class: 'muted' }, 'Está tudo conferido. O motorista recebe o aviso e já pode ficar online.') : h('p', { class: 'muted' }, 'O botão aparece quando os cinco itens estiverem conferidos.'),
      d.ready && act('Liberar o motorista', 'main', async () => { await rpc('panel_release_driver', { p_driver: d.id }); await reload(`${firstName(d.name)} foi liberado para dirigir.`); })),
  ];
}

function idsCard(d, reload) {
  const st = d.ids.status, card = h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', {}, 'Números do CPF e da CNH'), chip(st)));
  if (st === 'missing') card.append(h('p', { class: 'muted' }, 'O motorista ainda não digitou os números no app.'));
  if (st !== 'sent') return card;
  const err = errorBox();
  const cpf = h('input', { id: 'cpf', inputmode: 'numeric', autocomplete: 'off', maxlength: 14 }), cnh = h('input', { id: 'cnhn', inputmode: 'numeric', autocomplete: 'off', maxlength: 11 });
  const go = h('button', { class: 'main', type: 'submit' }, 'Conferir');
  card.append(h('p', { class: 'muted' }, 'Digite os números que você vê na foto da CNH. O painel diz se são os mesmos que o motorista informou. Eles não ficam guardados.'),
    h('form', { class: 'stack', onsubmit: busy(go, err, async () => {
      if (cpf.value.replace(/\D/g, '').length !== 11 || cnh.value.replace(/\D/g, '').length !== 11) throw friendly('O CPF e o registro da CNH têm 11 números cada um.');
      const answer = await rpc('panel_check_ids', { p_driver: d.id, p_cpf: cpf.value.replace(/\D/g, ''), p_cnh: cnh.value.replace(/\D/g, '') });
      if (answer !== 'Confere') throw friendly(`${answer}. Confira se digitou certo.`);
      await reload('Os números conferem.');
    }) }, h('div', { class: 'cols' }, h('div', {}, h('label', { for: 'cpf' }, 'CPF'), cpf), h('div', {}, h('label', { for: 'cnhn' }, 'Registro da CNH'), cnh)), err, h('div', { class: 'row' }, go)),
    act('Pedir para digitar de novo', 'danger', async () => { await rpc('panel_reject_ids', { p_driver: d.id }); await reload('Pedido enviado. O motorista vai digitar os números de novo.'); }));
  return card;
}

// ---------- Trocas ----------
const KIND = { vehicle: 'Trocar de veículo', name: 'Trocar de nome', photo: 'Trocar de foto' };

function changesPage(main, mine) {
  queuePage(main, mine, {
    title: 'Trocas', sub: 'Pedidos de quem já tem conta. Prazo prometido no app: até 1 dia.',
    empty: 'Nenhum pedido de troca esperando.',
    load: () => rpc('panel_changes'), key: (c) => `${c.kind}${c.id}`,
    label: (c) => [h('strong', {}, c.name || 'Sem nome'), h('span', { class: 'muted small' }, KIND[c.kind]), h('span', { class: `small ${Date.now() - new Date(c.at) > 20 * 3600e3 ? 'late' : 'muted'}` }, `Pedido ${ago(c.at)}`)],
    draw: changeDetail,
  });
}

function changeDetail(c, reload) {
  const slot = h('div');
  const review = (ok, note) => rpc('panel_review_change', { p_kind: c.kind, p_user: c.id, p_ref: c.ref, p_approve: ok, p_note: note ?? null });
  const side = (title, ...kids) => h('section', { class: 'card stack' }, h('h2', {}, title), ...kids);
  const car = (v) => h('dl', {}, line('Tipo', v.vehicle === 'moto' ? 'Moto' : 'Carro'), line('Modelo', v.model || 'Sem dado'), line('Cor', v.color || 'Sem dado'), line('Placa', v.plate || 'Sem dado'));
  const parts = [];
  if (c.kind === 'vehicle') {
    const now = side('Veículo de hoje', h('p', { class: 'muted small' }, 'Abrindo…'));
    rpc('panel_current_car', { p_driver: c.id }).then((v) => now.replaceChildren(h('h2', {}, 'Veículo de hoje'), ...(v ? [docPhoto(v.car, 'Veículo de hoje'), car(v)] : [h('p', { class: 'muted' }, 'Este pedido já foi decidido. Toque em Atualizar.')])))
      .catch((e) => { console.error(e); now.replaceChildren(h('h2', {}, 'Veículo de hoje'), h('p', { class: 'error' }, 'Não abriu. Toque em Atualizar.')); });
    parts.push(h('div', { class: 'cols' }, now, side('Veículo novo', docPhoto(c.new.car, 'Veículo novo'), car(c.new)), side('Documento do veículo novo', docPhoto(c.new.crlv, 'Documento do veículo novo'), h('p', { class: 'muted small' }, 'A placa e o modelo são os mesmos do pedido e da foto?'))));
    if (c.busy) parts.push(note('O motorista está numa corrida agora. Aprove quando ela terminar.', 'warn'));
  } else if (c.kind === 'name') {
    parts.push(h('div', { class: 'cols' }, side('Nome de hoje', h('p', { class: 'big-text' }, c.name || 'Sem nome')), side('Nome novo', h('p', { class: 'big-text' }, c.new)), side('CNH', docPhoto(c.cnh, 'CNH'), h('p', { class: 'muted small' }, 'Só aprove se o nome novo for igual ao do documento.'))));
  } else {
    parts.push(h('div', { class: 'cols' }, side('Foto de hoje', publicPhoto(c.avatar, 'Foto de hoje')), side('Foto nova', publicPhoto(c.new, 'Foto nova')), c.driver && side('CNH', docPhoto(c.cnh, 'CNH'), h('p', { class: 'muted small' }, 'É a mesma pessoa?'))));
  }
  return [h('section', { class: 'card' }, h('h2', {}, c.name || 'Sem nome'), h('dl', {}, line('Celular', phone(c.phone)), line('Conta', c.driver ? 'Motorista' : 'Passageiro'), c.reason && line('Motivo que escreveu', c.reason))), ...parts,
    h('section', { class: 'card stack' }, h('div', { class: 'row' },
      act('Aprovar a troca', 'main', async () => { await review(true); await reload('Troca aprovada. A pessoa recebeu o aviso.'); }),
      h('button', { type: 'button', class: 'danger', onclick: () => slot.replaceChildren(rejectForm({ name: c.name, reasons: REASONS[c.kind](), cancel: () => slot.replaceChildren(),
        send: async (note) => { await review(false, note); await reload('Recusado. A pessoa recebeu a mensagem.'); } })) }, 'Recusar')), slot)];
}

// ---------- Últimas decisões (só o dono) ----------
const DONE = { approve_face: 'Foto do rosto aprovada', reject_face: 'Foto do rosto recusada', approve_cnh: 'CNH aprovada', reject_cnh: 'CNH recusada', approve_crlv: 'Documento do veículo aprovado', reject_crlv: 'Documento do veículo recusado',
  approve_car: 'Foto do veículo aprovada', reject_car: 'Foto do veículo recusada', approve_ids: 'CPF e CNH conferidos', reject_ids: 'CPF e CNH pedidos de novo', release: 'Motorista liberado',
  approve_vehicle: 'Troca de veículo aprovada', reject_vehicle: 'Troca de veículo recusada', approve_name: 'Troca de nome aprovada', reject_name: 'Troca de nome recusada', approve_photo: 'Troca de foto aprovada', reject_photo: 'Troca de foto recusada' };

function historyCard(mine) {
  const box = h('section', { class: 'card list', hidden: true });
  rpc('panel_history').then((list) => {
    if (mine !== alive || !list.length) return;
    box.append(h('h2', {}, 'Últimas decisões'), ...list.map((x) => h('div', {}, h('strong', {}, `${DONE[x.action] || x.action}: ${x.name || 'conta apagada'}`), h('p', { class: 'muted small' }, `${when(x.at)}, por ${x.mine ? 'você' : x.by}`))));
    box.hidden = false;
  }).catch((e) => console.error(e));
  return box;
}
