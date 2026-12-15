// Continuar o simulado em outro aparelho: tudo vai num link, depois do "#" (essa parte não é enviada ao
// servidor), e o link vira QR Code. Sem servidor e sem login. Este arquivo só é baixado quando alguém
// usa o botão "Continuar em outro aparelho" ou abre um desses links.
//
//   v=1 & m=MICRO & i=<id> & q=201003VF-FV.201007.201012 42 ... & t=<s restantes> & e=<s de prova> & d=<nºs em dúvida>
//   Cada questão: ano e número (MICRO_2010_Q03 -> 201003) seguidos da resposta (V/F/- ou os dois dígitos).

import { MATERIAS, RE_DESAFIO, idValido, tempoRestante, tempoDecorrido } from './nucleo.js?v=20261207k';

const RE_QID = /^([A-Z]+)_(\d{4})_Q(\d{2})$/;
const ORIGENS = ['caderno', 'tema', 'oficial', 'desafio'];
const RE_TEMA = /^[A-Za-z0-9]{1,12}$/;
const temChave = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);

/** O simulado em andamento como texto de link (sem o endereço do site); null se não der para levar. */
export function codificarLevar(atual, agora = Date.now()) {
  if (!atual || !temChave(MATERIAS, atual.materia) || !Array.isArray(atual.questoes) || !atual.questoes.length) return null;
  const qs = [];
  for (const id of atual.questoes) {
    const m = RE_QID.exec(id);
    if (!m || m[1] !== atual.materia) return null;
    const r = String((atual.respostas || {})[id] || '').replace(/[^VF0-9-]/g, '').replace(/-+$/, '').slice(0, 12);
    qs.push(m[2] + m[3] + r);
  }
  const p = ['v=1', 'm=' + atual.materia];
  if (idValido(atual.id)) p.push('i=' + atual.id);
  p.push('q=' + qs.join('.'));
  const resta = tempoRestante(atual, agora);
  if (resta !== null) p.push('t=' + Math.max(0, Math.floor(resta)));
  p.push('e=' + Math.floor(tempoDecorrido(atual, agora)));
  const dv = (atual.duvidas || []).map((id) => atual.questoes.indexOf(id) + 1).filter((k) => k > 0);
  if (dv.length) p.push('d=' + dv.join('.'));
  if (Number.isInteger(atual.focoI) && atual.focoI > 0) p.push('f=' + atual.focoI);
  const c = atual.config || {};
  if (ORIGENS.includes(c.origem)) p.push('o=' + c.origem);
  if (c.tipos === 'A' || c.tipos === 'B') p.push('p=' + c.tipos);
  if (Number.isInteger(c.anoIni) && Number.isInteger(c.anoFim)) p.push(`a=${c.anoIni}-${c.anoFim}`);
  const temas = Array.isArray(c.temas) ? c.temas.filter((x) => typeof x === 'string' && RE_TEMA.test(x)) : [];
  if (temas.length) p.push('x=' + temas.join('.'));
  if (atual.impresso) p.push('pp=1');
  if (typeof atual.desafio === 'string' && RE_DESAFIO.test(atual.desafio)) p.push('dz=' + atual.desafio);
  // revisão só dos itens pendentes: "questão-itens" já acertados, como 3-024 (questão 3, itens 0, 2 e 4)
  const fx = {};
  for (const s of atual.itensFixos || []) {
    const i = atual.questoes.indexOf(String(s).slice(0, -2)) + 1;
    if (i > 0 && /:[0-9]$/.test(s)) fx[i] = (fx[i] || '') + s.slice(-1);
  }
  const fxs = Object.entries(fx).map(([i, ks]) => `${i}-${ks}`);
  if (fxs.length) p.push('fx=' + fxs.join('.'));
  return p.join('&');
}

/**
 * Lê o link vindo de outro aparelho. Só passa o que tem o formato certo (o link pode ter sido alterado);
 * a página ainda confere as questões e as respostas no banco. null se não for um link de simulado.
 */
export function decodificarLevar(texto) {
  const p = {};
  for (const par of String(texto || '').slice(0, 4000).split('&')) {
    const k = par.indexOf('=');
    if (k > 0) p[par.slice(0, k)] = par.slice(k + 1);
  }
  if (p.v !== '1' || !temChave(MATERIAS, p.m) || !p.q) return null;
  const questoes = [];
  const respostas = {};
  for (const parte of p.q.split('.').slice(0, 100)) {
    const m = /^(\d{4})(\d{2})([VF0-9-]{0,12})$/.exec(parte);
    if (!m) return null;
    const id = `${p.m}_${m[1]}_Q${m[2]}`;
    if (questoes.includes(id)) continue;
    questoes.push(id);
    if (m[3]) respostas[id] = m[3];
  }
  const inteiro = (v, max) => (/^\d{1,9}$/.test(v || '') ? Math.min(Number(v), max) : null);
  const resta = inteiro(p.t, 24 * 3600);
  const duvidas = String(p.d || '')
    .split('.')
    .map(Number)
    .filter((k) => Number.isInteger(k) && k >= 1 && k <= questoes.length)
    .map((k) => questoes[k - 1]);
  const config = { materia: p.m, temas: [], tipos: p.p === 'A' || p.p === 'B' ? p.p : 'AB', n: questoes.length, cronometro: resta !== null };
  const anos = /^(\d{4})-(\d{4})$/.exec(p.a || '');
  if (anos) {
    config.anoIni = Number(anos[1]);
    config.anoFim = Number(anos[2]);
  }
  if (p.x) config.temas = p.x.split('.').filter((x) => RE_TEMA.test(x)).slice(0, 80);
  if (ORIGENS.includes(p.o)) config.origem = p.o;
  const itensFixos = [];
  for (const parte of String(p.fx || '').split('.').slice(0, 100)) {
    const m = /^(\d{1,3})-([0-9]{1,10})$/.exec(parte);
    const id = m && questoes[Number(m[1]) - 1];
    if (id) for (const k of new Set(m[2])) itensFixos.push(`${id}:${k}`);
  }
  return {
    itensFixos,
    id: idValido(p.i) ? p.i : null,
    materia: p.m,
    config,
    questoes,
    respostas,
    duvidas: [...new Set(duvidas)],
    resta, // segundos que faltam; null = sem cronômetro
    decorrido: inteiro(p.e, 7 * 24 * 3600) || 0, // segundos de prova até aqui (sem as pausas)
    focoI: inteiro(p.f, questoes.length - 1) || 0,
    impresso: p.pp === '1',
    desafio: RE_DESAFIO.test(p.dz || '') ? p.dz : null,
  };
}

/** O simulado em andamento montado a partir do link: chega pausado, com o mesmo tempo que restava. */
export function atualDoLink(d, agora = Date.now()) {
  const a = {
    id: d.id || 't' + agora.toString(36) + Math.random().toString(36).slice(2, 7),
    materia: d.materia,
    config: { ...d.config, n: d.questoes.length },
    questoes: d.questoes,
    respostas: d.respostas,
    inicio: agora - d.decorrido * 1000,
    prazo: d.resta === null ? null : agora + d.resta * 1000,
    pausadoEm: agora,
    pausaTotal: 0,
    chegouEm: agora,
  };
  if (d.duvidas.length) a.duvidas = d.duvidas;
  if (d.focoI) a.focoI = Math.min(d.focoI, d.questoes.length - 1);
  if (d.impresso) a.impresso = true;
  if (d.desafio) a.desafio = d.desafio;
  if (d.itensFixos && d.itensFixos.length) a.itensFixos = d.itensFixos;
  return a;
}

// ---------------------------------------------------------------------------
// Telas. "ctx" traz o que vem do app: { app, E, N, abrirModal, toast, copiarTexto, carregarBanco, rotear, qrSvg }
// ---------------------------------------------------------------------------

/** QR Code e link que levam o simulado em andamento (já pausado aqui) para outro aparelho. */
export function abrirLevar(ctx, atual, aoFechar) {
  const { N } = ctx;
  const cod = codificarLevar(atual);
  if (!cod) return ctx.toast('Não foi possível montar o link deste simulado.', 'erro');
  const link = `${location.origin}${location.pathname}#/levar/${cod}`;
  const nome = N.MATERIAS[atual.materia];
  const acoes = [
    {
      rotulo: 'Copiar link',
      primario: !navigator.share,
      fechar: false,
      fn: async () => {
        const ok = await ctx.copiarTexto(link);
        ctx.toast(ok ? 'Link copiado. Abra no outro aparelho.' : 'Não foi possível copiar o link.', ok ? '' : 'erro');
      },
    },
  ];
  if (navigator.share) {
    acoes.push({
      rotulo: 'Enviar link',
      primario: true,
      fechar: false,
      fn: async () => {
        try {
          await navigator.share({ title: `Simulado ANPEC: ${nome}`, text: `Continuar o simulado de ${nome}`, url: link });
        } catch {
          // cancelado pela pessoa
        }
      },
    });
  }
  const m = ctx.abrirModal({
    titulo: 'Continuar em outro aparelho',
    corpo: `<div class="levar-modal">
        <div class="levar-qr" id="levar-qr"></div>
        <div class="levar-txt">
          <p>No outro aparelho, <strong>aponte a câmera para o QR Code</strong> ou abra o link.</p>
          <p class="nota">O simulado ficou pausado aqui e abre pausado lá, com as respostas e o tempo que resta.
            O link leva só este simulado, sem dados pessoais.</p>
        </div>
      </div>`,
    acoes,
    aoFechar,
  });
  m.el.querySelector('.modal').classList.add('modal-levar');
  const box = m.el.querySelector('#levar-qr');
  ctx
    .qrSvg(link, 200, { rotulo: 'QR Code com o link deste simulado', nivel: 'L' })
    .then((svg) => {
      box.innerHTML = svg;
    })
    .catch(() => box.closest('.levar-modal').classList.add('sem-qr'));
}

/** Página aberta pelo link (ou QR Code) de outro aparelho: mostra o simulado e pergunta antes de trazê-lo. */
export async function viewLevar(ctx, texto) {
  const { app, E, N } = ctx;
  const pagina = (corpo) => {
    app.innerHTML = `<section class="card levar" aria-labelledby="levar-tit">${corpo}</section>`;
  };
  const falha = (titulo, msg) =>
    pagina(`<h1 class="levar-tit" id="levar-tit">${titulo}</h1><p>${msg}</p>
      <div class="levar-acoes"><a class="btn" href="#/">Ir para os simulados</a></div>`);
  const refazer = 'No outro aparelho, toque em <strong>Continuar em outro aparelho</strong> para gerar o QR Code e o link de novo.';
  const d = decodificarLevar(texto);
  if (!d) return falha('Link incompleto', `Este link de simulado está incompleto ou foi alterado. ${refazer}`);
  try {
    await ctx.carregarBanco(d.materia);
  } catch (e) {
    return falha('Não foi possível carregar as questões', N.esc(e.message));
  }
  if (document.body.dataset.rota !== 'levar') return; // saiu da página enquanto carregava

  // confere no banco: só entram questões que existem, com a resposta no formato de cada uma
  const questoes = d.questoes.filter((id) => E.porId[id]);
  if (!questoes.length) return falha('Link incompleto', `As questões deste link não estão no banco. ${refazer}`);
  const respostas = {};
  for (const id of questoes) {
    const q = E.porId[id];
    const r = d.respostas[id] || '';
    const limpa = q.t === 'A' ? r.replace(/[^VF-]/g, '').slice(0, q.g.length).padEnd(q.g.length, '-') : N.normalizarNumerica(r);
    if (limpa.replace(/-/g, '')) respostas[id] = limpa;
  }
  const dados = { ...d, questoes, respostas, duvidas: d.duvidas.filter((id) => questoes.includes(id)) };

  if (dados.id && N.lerHistorico().tentativas.some((t) => t.id === dados.id)) {
    return pagina(`<h1 class="levar-tit" id="levar-tit">Este simulado já foi entregue</h1>
      <p>Ele foi entregue neste aparelho e está no seu histórico.</p>
      <div class="levar-acoes"><a class="btn" href="#/resultado/${encodeURIComponent(dados.id)}">Ver o resultado</a>
        <a class="btn btn-sec" href="#/">Ir para os simulados</a></div>`);
  }

  const feitas = (a) => a.questoes.filter((id) => String((a.respostas || {})[id] || '').replace(/-/g, '')).length;
  const n = questoes.length;
  const det = [`${feitas(dados)} de ${n} ${n === 1 ? 'respondida' : 'respondidas'}`];
  det.push(dados.resta === null ? 'sem limite de tempo' : `restam ${N.fmtDuracao(dados.resta)}`);
  if (dados.duvidas.length) det.push(`${dados.duvidas.length} em dúvida`);
  const avisos = [];
  const guardado = N.lerJSON(N.CHAVES.atual, null);
  if (guardado && Array.isArray(guardado.questoes)) {
    const ng = guardado.questoes.length;
    avisos.push(guardado.id === dados.id
      ? `Este aparelho tem uma cópia deste simulado, com ${feitas(guardado)} de ${ng} respondidas. Ela será trocada pela do link.`
      : `Este aparelho tem outro simulado em andamento (${N.MATERIAS[guardado.materia] || 'outra prova'}, ${feitas(guardado)} de ${ng} respondidas). Ele será descartado.`);
  }
  const fora = d.questoes.length - n;
  if (fora) avisos.push(fora === 1 ? '1 questão do link não está mais no banco e ficou de fora.' : `${fora} questões do link não estão mais no banco e ficaram de fora.`);
  pagina(`<span class="andamento-rot">Simulado de outro aparelho</span>
    <h1 class="levar-tit" id="levar-tit">${N.esc(N.MATERIAS[dados.materia])}</h1>
    <p class="levar-det">${det.join(' · ')}</p>
    <p>O relógio está parado e só volta a correr quando você continuar.</p>
    ${avisos.map((a) => `<p class="aviso levar-aviso">${N.esc(a)}</p>`).join('')}
    <div class="levar-acoes">
      <button type="button" class="btn" id="btn-levar-ok">Continuar neste aparelho</button>
      <a class="btn btn-sec" href="#/">Agora não</a>
    </div>`);
  document.getElementById('btn-levar-ok').addEventListener('click', () => {
    N.gravarJSON(N.CHAVES.atual, { ...atualDoLink(dados), versaoBanco: E.manifest.versao });
    // o endereço deixa de carregar o simulado: voltar ou recarregar a página não o traz de novo
    history.replaceState(null, '', location.pathname + location.search + '#/prova');
    ctx.rotear();
  });
}
