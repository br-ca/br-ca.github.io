// Desafio entre amigos, sem servidor. O desafio vai inteiro num link, depois do "#" (parte que o navegador não
// envia a servidor nenhum): as questões, na ordem, se o tempo é oficial e o placar, com o nome e as respostas
// de cada pessoa. A nota de cada um é recalculada aqui, com o gabarito do banco. Este arquivo só é baixado
// quando alguém desafia, abre um desafio ou vê o placar.
//
//   #/desafio/v=1 & d=<código> & m=MICRO & q=201003.201007... & c=1 (tempo oficial) & p=<placar>
//   placar: base64url (UTF-8) de pessoas separadas por "~", cada uma "id|nome|segundos|resp.resp..."
//   As respostas não ficam legíveis no link, para não entregar nada a quem ainda vai fazer.

import { MATERIAS, RE_DESAFIO, BASE, ir, lerHistorico, gravarHistorico } from './nucleo.js?v=20261217j';

const CHAVE = 'anpec_sim_v1_desafios'; // { eu: { pid, nome }, lista: { <código>: desafio } }
const RE_QID = /^([A-Z]+)_(\d{4})_Q(\d{2})$/;
const RE_PID = /^[a-z0-9]{6}$/;
const MAX_PESSOAS = 12; // no link: quem criou e as 11 mais recentes
const MAX_GUARDADOS = 40;
const temChave = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);

function aleatorio(n) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return [...a].map((b) => (b % 36).toString(36)).join('');
}

export function limparNome(s) {
  return String(s ?? '')
    .replace(/[\u0000-\u001f\u007f|~<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

function paraB64(texto) {
  let bin = '';
  for (const b of new TextEncoder().encode(texto)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function deB64(s) {
  const bin = atob(String(s).replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Resposta como texto de link: só V, F, "-" e dígitos, sem os "-" do fim. */
const respTexto = (r) => String(r ?? '').replace(/[^VF0-9-]/g, '').replace(/-+$/, '').slice(0, 12);

/** Quem vai no link: quem criou o desafio e as pessoas mais recentes. */
function pessoasDoLink(pessoas) {
  if (pessoas.length <= MAX_PESSOAS) return pessoas;
  return [pessoas[0], ...pessoas.slice(-(MAX_PESSOAS - 1))];
}

/** O desafio como texto de link (sem o endereço do site); null se não der. */
export function codificarDesafio(d) {
  if (!d || !RE_DESAFIO.test(d.id) || !temChave(MATERIAS, d.materia) || !d.questoes.length) return null;
  const cod = [];
  for (const id of d.questoes) {
    const m = RE_QID.exec(id);
    if (!m || m[1] !== d.materia) return null;
    cod.push(m[2] + m[3]);
  }
  const partes = ['v=1', 'd=' + d.id, 'm=' + d.materia, 'q=' + cod.join('.'), 'c=' + (d.cronometro ? 1 : 0)];
  const pessoas = pessoasDoLink(d.pessoas || []).map((p) => blocoDe(d, p));
  if (pessoas.length) partes.push('p=' + paraB64(pessoas.join('~')));
  return partes.join('&');
}

/** Lê um link de desafio. Só passa o que tem o formato certo (o link pode ter sido alterado); null se não servir. */
export function decodificarDesafio(texto) {
  const p = {};
  for (const par of String(texto || '').slice(0, 8000).split('&')) {
    const k = par.indexOf('=');
    if (k > 0) p[par.slice(0, k)] = par.slice(k + 1);
  }
  if (p.v !== '1' || !RE_DESAFIO.test(p.d || '') || !temChave(MATERIAS, p.m) || !p.q) return null;
  const questoes = [];
  for (const parte of p.q.split('.').slice(0, 100)) {
    const m = /^(\d{4})(\d{2})$/.exec(parte);
    if (!m) return null;
    const id = `${p.m}_${m[1]}_Q${m[2]}`;
    if (!questoes.includes(id)) questoes.push(id);
  }
  const pessoas = [];
  if (p.p) {
    let txt;
    try {
      txt = deB64(p.p);
    } catch {
      return null;
    }
    for (const bloco of txt.split('~').slice(0, MAX_PESSOAS)) {
      const pessoa = lerBloco(bloco, questoes);
      if (pessoa && !pessoas.some((x) => x.pid === pessoa.pid)) pessoas.push(pessoa);
    }
  }
  return { id: p.d, materia: p.m, questoes, cronometro: p.c === '1', pessoas };
}

/** Uma pessoa do placar como texto: "pid|nome|segundos|resp.resp...", igual no link e no placar online. */
function blocoDe(d, p) {
  return [p.pid, limparNome(p.nome) || 'Sem nome', Math.max(0, Math.round(p.dur || 0)), d.questoes.map((id) => respTexto((p.resp || {})[id])).join('.')].join('|');
}

/**
 * A mesma tentativa entrou no placar mais de uma vez quando a pessoa abriu o resultado em outro aparelho
 * (antes de o código no placar ir junto pela conta). Mesmas respostas em todas as questões e mesmo tempo,
 * ao segundo, é a mesma pessoa: fica uma entrada só, de preferência a deste aparelho. Devolve se tirou alguma.
 */
const assinatura = (d, p) => blocoDe(d, p).split('|').slice(2).join('|'); // tempo e respostas, sem quem
const repetida = (d, p) => /[VF0-9]/.test(assinatura(d, p).split('|')[1] || '') && d.pessoas.some((x) => x.pid !== p.pid && assinatura(d, x) === assinatura(d, p));
function juntarRepetidas(d, euPid) {
  const sem = (p) => assinatura(d, p);
  const ordem = [...d.pessoas].sort((a, b) => (b.pid === euPid) - (a.pid === euPid));
  const vistas = new Set();
  const ficam = new Set();
  for (const p of ordem) {
    const k = sem(p);
    if (vistas.has(k) && /[VF0-9]/.test(k.split('|')[1] || '')) continue; // em branco não junta
    vistas.add(k);
    ficam.add(p);
  }
  if (ficam.size === d.pessoas.length) return false;
  d.pessoas = d.pessoas.filter((p) => ficam.has(p));
  return true;
}

function lerBloco(bloco, questoes) {
  const [pid, nome, dur, rs] = String(bloco || '').split('|');
  if (!RE_PID.test(pid || '')) return null;
  const lista = String(rs || '').split('.');
  const resp = {};
  questoes.forEach((id, i) => {
    if (/^[VF0-9-]{1,12}$/.test(lista[i] || '')) resp[id] = lista[i];
  });
  return { pid, nome: limparNome(nome) || 'Sem nome', dur: /^\d{1,7}$/.test(dur || '') ? Number(dur) : 0, resp };
}

// ---------------------------------------------------------------------------
// Placar online (planilha do Google, config.js → planilha.url): quem termina manda o próprio resultado, e o
// placar aberto busca o dos outros a cada 30 s. Sem a planilha, tudo continua só pelo link.
// ---------------------------------------------------------------------------
const A_CADA = 30000;
const RODAPE_ONLINE = 'O placar se atualiza sozinho: a nota de quem terminar o desafio aparece aqui em até meio minuto.';

async function enviarOnline(ctx, id, pid) {
  if (!ctx.online) return;
  const s = lerDesafios();
  const rec = s.lista[id];
  const p = rec && rec.pessoas.find((x) => x.pid === pid);
  // sem nome é a cópia de outro aparelho que ainda não recebeu o nome pela conta: não vai ao placar
  if (!p || p.nome === 'Sem nome') return;
  const bloco = blocoDe(rec, p);
  if (rec.online === bloco) return; // já está lá assim
  try {
    await (await ctx.planilha()).enviarPlacar(id, bloco);
    const s2 = lerDesafios();
    if (s2.lista[id]) {
      s2.lista[id].online = bloco;
      gravarDesafios(s2);
    }
  } catch (e) {
    console.warn('Placar online: não foi possível enviar o resultado.', e);
  }
}

/** Traz do placar online quem fez o desafio. Devolve { novos: [nomes] } se algo mudou; null se nada mudou. */
async function buscarOnline(ctx, id, euPid) {
  const blocos = await (await ctx.planilha()).placar(id);
  const s = lerDesafios();
  const rec = s.lista[id];
  if (!rec) return null;
  const novos = [];
  let mudou = false;
  for (const b of blocos.slice(0, 60)) {
    const p = lerBloco(b, rec.questoes);
    // "Sem nome" só existiu como cópia duplicada de quem entrou pela conta em outro aparelho
    if (!p || p.pid === euPid || p.nome === 'Sem nome') continue;
    const i = rec.pessoas.findIndex((x) => x.pid === p.pid);
    if (i < 0) {
      if (repetida(rec, p)) continue; // a mesma tentativa, mandada de outro aparelho da mesma pessoa
      rec.pessoas.push(p);
      novos.push(p.nome);
      mudou = true;
    } else if (blocoDe(rec, rec.pessoas[i]) !== blocoDe(rec, p)) {
      rec.pessoas[i] = { ...rec.pessoas[i], ...p };
      mudou = true;
    }
  }
  if (mudou) gravarDesafios(s);
  return mudou ? { novos } : null;
}

/** Enquanto `box` estiver na página: busca agora e a cada 30 s (com a aba à vista); `aoMudar` redesenha. */
function vigiarOnline(ctx, box, id, euPid, aoMudar) {
  if (!ctx.online || !box || box.dataset.vigia) return;
  box.dataset.vigia = '1';
  let ocupado = false;
  const parar = () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', aoVoltar);
  };
  const rodar = async () => {
    if (!box.isConnected) return parar();
    if (document.hidden || ocupado) return;
    ocupado = true;
    try {
      const r = await buscarOnline(ctx, id, euPid);
      if (r && box.isConnected) aoMudar(r);
    } catch (e) {
      console.warn('Placar online indisponível agora.', e);
    } finally {
      ocupado = false;
    }
  };
  const aoVoltar = () => {
    if (!document.hidden) rodar();
  };
  const timer = setInterval(rodar, A_CADA);
  document.addEventListener('visibilitychange', aoVoltar);
  rodar();
}

// ---------------------------------------------------------------------------
// Os desafios guardados neste navegador
// ---------------------------------------------------------------------------
export function lerDesafios() {
  let s = null;
  try {
    s = JSON.parse(localStorage.getItem(CHAVE));
  } catch {
    s = null;
  }
  if (!s || typeof s !== 'object') s = {};
  if (!s.lista || typeof s.lista !== 'object') s.lista = {};
  if (!s.eu || typeof s.eu !== 'object' || !RE_PID.test(s.eu.pid)) {
    s.eu = { pid: aleatorio(6), nome: limparNome(s.eu && s.eu.nome) };
    gravarDesafios(s);
  }
  s.eu.nome = limparNome(s.eu.nome);
  let juntou = false;
  for (const d of Object.values(s.lista)) if (d && Array.isArray(d.pessoas) && Array.isArray(d.questoes) && juntarRepetidas(d, s.eu.pid)) juntou = true;
  if (juntou) gravarDesafios(s);
  return s;
}

function gravarDesafios(s) {
  const ids = Object.keys(s.lista).filter((k) => RE_DESAFIO.test(k));
  if (ids.length > MAX_GUARDADOS) {
    ids.sort((a, b) => (s.lista[b].visto || 0) - (s.lista[a].visto || 0));
    for (const k of ids.slice(MAX_GUARDADOS)) delete s.lista[k];
  }
  try {
    localStorage.setItem(CHAVE, JSON.stringify(s));
  } catch {
    // armazenamento cheio ou bloqueado: o placar só não fica guardado
  }
}

/** Junta ao desafio as pessoas que vieram no link; devolve os nomes de quem entrou agora (fora você). */
export function mesclar(rec, pessoas, euPid) {
  const novos = [];
  for (const p of pessoas) {
    if (rec.pessoas.some((x) => x.pid === p.pid) || repetida(rec, p)) continue;
    rec.pessoas.push(p);
    if (p.pid !== euPid) novos.push(p.nome);
  }
  return novos;
}

/** Põe (ou atualiza) no placar o resultado desta tentativa, feita neste aparelho. */
function registrarTentativa(s, t) {
  // A tentativa guarda com que código de pessoa e nome entrou no placar. Ela vai junto para outro aparelho
  // (conta Google); lá, este navegador adota esse código, em vez de aparecer de novo como outra pessoa.
  if (RE_PID.test(t.dpid || '') && t.dpid !== s.eu.pid) {
    // (a cópia que este aparelho já tinha posto no placar para esta mesma tentativa não conta: é a duplicada)
    const jaParticipo = Object.values(s.lista).some((r) => (r.pessoas || []).some((p) => p.pid === s.eu.pid && p.tid !== t.id));
    if (!jaParticipo) {
      const r = s.lista[t.desafio];
      if (r) r.pessoas = r.pessoas.filter((p) => !(p.pid === s.eu.pid && p.tid === t.id));
      s.eu.pid = t.dpid;
      if (!s.eu.nome && t.dnome) s.eu.nome = limparNome(t.dnome);
    }
  }
  const nomeAntes = s.lista[t.desafio] && (s.lista[t.desafio].pessoas.find((p) => p.pid === s.eu.pid) || {}).nome;
  const rec = s.lista[t.desafio] || {
    id: t.desafio,
    materia: t.materia,
    questoes: [...t.questoes],
    cronometro: !!(t.config && t.config.cronometro),
    pessoas: [],
  };
  const nome = s.eu.nome || (nomeAntes !== 'Sem nome' && nomeAntes) || limparNome(t.dnome) || 'Sem nome';
  const eu = { pid: s.eu.pid, nome, dur: Math.round(t.duracao_s || 0), resp: { ...(t.respostas || {}) }, tid: t.id };
  const i = rec.pessoas.findIndex((p) => p.pid === s.eu.pid);
  if (i >= 0) rec.pessoas[i] = eu;
  else rec.pessoas.push(eu);
  rec.visto = Date.now();
  s.lista[rec.id] = rec;
  gravarDesafios(s);
  marcarTentativa(t.id, s.eu.pid, nome);
  return rec;
}

/** Anota na tentativa (no histórico, que a conta Google sincroniza) o código e o nome no placar. */
function marcarTentativa(tid, pid, nome) {
  const hist = lerHistorico();
  const x = hist.tentativas.find((y) => y.id === tid);
  const semNome = !nome || nome === 'Sem nome';
  if (!x || (x.dpid && x.dpid !== pid) || (!x.dpid && semNome) || (x.dpid === pid && (x.dnome === nome || semNome))) return;
  x.dpid = pid;
  if (nome && nome !== 'Sem nome') x.dnome = nome;
  x.atualizada = Date.now(); // para esta versão prevalecer ao juntar com a cópia da conta
  gravarHistorico(hist);
}

// ---------------------------------------------------------------------------
// Placar
// ---------------------------------------------------------------------------
const lista = (nomes) => (nomes.length < 2 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`);
const fmtRQ = (x) => (x > 0.0001 ? '+' : x < -0.0001 ? '−' : '') + Math.abs(x).toLocaleString('pt-BR', { maximumFractionDigits: 2 });

function tempoDoDesafio(ctx, rec, n) {
  return rec.cronometro ? `tempo oficial (${ctx.N.fmtDuracao(n * ctx.MIN_POR_Q * 60)})` : 'sem limite de tempo';
}

/** Nota de cada pessoa, recalculada com o gabarito atual, em ordem de classificação. */
function classificar(ctx, rec) {
  const { E, N } = ctx;
  const qs = rec.questoes.map((id) => E.porId[id]).filter(Boolean);
  const pessoas = rec.pessoas.map((p) => ({ ...p, r: N.corrigirProva(qs, p.resp || {}) }));
  pessoas.sort((a, b) => b.r.rp10 - a.r.rp10 || (a.dur || 1e9) - (b.dur || 1e9));
  let pos = 0;
  let anterior = null;
  pessoas.forEach((p, i) => {
    const nota = Math.round(p.r.rp10 * 100);
    if (nota !== anterior) pos = i + 1;
    anterior = nota;
    p.pos = pos;
  });
  return { qs, pessoas };
}

function htmlPlacar(ctx, rec, euPid) {
  const { N } = ctx;
  const { qs, pessoas } = classificar(ctx, rec);
  const empate = (p) => pessoas.filter((x) => x.pos === p.pos).length > 1;
  const linhas = pessoas
    .map((p) => {
      const r = p.r;
      const det = [`${r.itens.c} ${r.itens.c === 1 ? 'item certo' : 'itens certos'}`, `${r.itens.e} ${r.itens.e === 1 ? 'errado' : 'errados'}`];
      if (r.numericas.total) det.push(`${r.numericas.c} de ${r.numericas.total} ${r.numericas.total === 1 ? 'numérica' : 'numéricas'}`);
      if (p.dur) det.push(N.fmtDuracao(p.dur));
      const eu = p.pid === euPid;
      return `<li class="dp-p${eu ? ' dp-eu' : ''}${p.pos === 1 && pessoas.length > 1 ? ' dp-lider' : ''}">
        <span class="dp-pos">${p.pos}º${empate(p) ? '<small>empate</small>' : ''}</span>
        <span class="dp-quem"><span class="dp-nome">${N.esc(p.nome)}${eu ? ' <small>(você)</small>' : ''}</span>
          <span class="dp-det">${det.join(' · ')}</span></span>
        <span class="dp-nota">${N.fmtNum(r.rp10)}<small>/10</small></span>
      </li>`;
    })
    .join('');
  let tabela = '';
  if (pessoas.length > 1) {
    const cab = pessoas.map((p) => `<th scope="col">${N.esc(p.nome.split(' ')[0])}${p.pid === euPid ? '<small>você</small>' : ''}</th>`).join('');
    let discutir = 0;
    const corpo = qs
      .map((q, i) => {
        const rqs = pessoas.map((p) => p.r.det[i].rq);
        const max = Math.max(...rqs);
        const cel = rqs
          .map((rq) => {
            const cls = rq > 0.0001 ? 'pos' : rq < -0.0001 ? 'neg' : 'zero';
            return `<td class="dq-c dq-${cls}${rq === max && rqs.some((x) => x !== max) ? ' dq-top' : ''}">${fmtRQ(rq)}</td>`;
          })
          .join('');
        const itens = linhasDeItens(ctx, q, pessoas);
        discutir += itens.discutir;
        const rotulo = `${q.a} · ${N.esc(ctx.nomeTema(q) || (q.t === 'B' ? 'numérica' : ''))}`;
        return `<tbody class="dq-q${itens.discutir ? ' tem-dis' : ''}">
          <tr class="dq-linha"><th scope="row"><button type="button" class="dq-abrir" aria-expanded="false"
            title="Ver o que cada pessoa marcou"><span class="dq-seta" aria-hidden="true"></span><span class="dq-n">${i + 1}</span> ${rotulo}</button></th>${cel}</tr>
          ${itens.html}
          <tr class="dq-it dq-ver-linha"><td colspan="${pessoas.length + 1}">
            <button type="button" class="link-btn" data-ver-q="${q.id}" aria-expanded="false">Ver o enunciado</button>
            <div class="dq-enun" hidden></div></td></tr>
        </tbody>`;
      })
      .join('');
    tabela = `<details class="dp-qq">
        <summary>Questão a questão</summary>
        <p class="nota">Resultado de cada pessoa em cada questão (RQ, de −1 a +1); em destaque, quem foi melhor.
          Toque numa questão para ver o que cada um marcou em cada item.</p>
        <div class="seg dq-filtro" role="group" aria-label="Quais itens mostrar">
          <button type="button" data-dq-filtro="todas" aria-pressed="true">Todas as questões</button>
          <button type="button" data-dq-filtro="dis" aria-pressed="false"${discutir ? '' : ' disabled'}>Itens para discutir <span class="filtro-n">${discutir}</span></button>
        </div>
        <p class="nota dq-filtro-nota" hidden>Itens em que quem respondeu marcou diferente, ou em que todo mundo errou. Deixar em branco não conta como discordar.</p>
        <div class="dp-qq-rolo"><table class="dp-qq-tab"><thead><tr><th scope="col">Questão</th>${cab}</tr></thead>${corpo}</table></div>
      </details>`;
  }
  return `<ol class="dp-lista">${linhas}</ol>${tabela}`;
}

/** A marcação de cada pessoa em cada item da questão (ou a resposta numérica), certa ou errada. */
function linhasDeItens(ctx, q, pessoas) {
  const { N } = ctx;
  const SR = { pos: 'certo', neg: 'errado', zero: 'em branco', anul: 'anulado' };
  const celula = (txt, cls) => `<td class="dq-c dq-m dq-${cls}" title="${SR[cls]}">${txt}<span class="sr-only"> (${SR[cls]})</span></td>`;
  let discutir = 0;
  let html = '';
  if (q.t === 'A') {
    for (let k = 0; k < q.g.length; k++) {
      const g = q.g[k];
      const marcas = pessoas.map((p) => {
        const r = String((p.resp || {})[q.id] || '')[k];
        return r === 'V' || r === 'F' ? r : '';
      });
      const anulado = g === 'A';
      const todosErraram = !anulado && marcas.every((m) => m && m !== g);
      // discordância entre quem respondeu (deixar em branco não conta)
      const dis = !anulado && (new Set(marcas.filter(Boolean)).size > 1 || todosErraram);
      if (dis) discutir++;
      const cel = marcas.map((m) => celula(m || '–', anulado ? 'anul' : !m ? 'zero' : m === g ? 'pos' : 'neg')).join('');
      html += `<tr class="dq-it" data-dis="${dis ? 1 : 0}"><th scope="row"><span class="dq-item">item ${k}</span>
        <span class="dq-gab">${anulado ? 'anulado' : `gabarito ${g}`}</span>${todosErraram ? ' <span class="dq-tag">todos erraram</span>' : ''}</th>${cel}</tr>`;
    }
  } else {
    const resps = pessoas.map((p) => N.normalizarNumerica((p.resp || {})[q.id]));
    const todosErraram = resps.every((r) => r && r !== q.g);
    const dis = new Set(resps.filter(Boolean)).size > 1 || todosErraram;
    if (dis) discutir++;
    const cel = resps.map((r) => celula(r || '–', !r ? 'zero' : r === q.g ? 'pos' : 'neg')).join('');
    html = `<tr class="dq-it" data-dis="${dis ? 1 : 0}"><th scope="row"><span class="dq-item">resposta</span>
      <span class="dq-gab">gabarito ${N.esc(q.g)}</span>${todosErraram ? ' <span class="dq-tag">todos erraram</span>' : ''}</th>${cel}</tr>`;
  }
  return { html, discutir };
}

/** Liga a tabela "Questão a questão": abrir cada questão, o filtro e o enunciado. */
function ligarPlacar(ctx, raiz) {
  const box = raiz && raiz.querySelector('.dp-qq');
  if (!box) return;
  const tab = box.querySelector('.dp-qq-tab');
  box.addEventListener('click', (ev) => {
    const abrir = ev.target.closest('.dq-abrir');
    if (abrir) {
      const tb = abrir.closest('.dq-q');
      const aberta = tb.classList.toggle('aberta');
      abrir.setAttribute('aria-expanded', String(aberta));
      return;
    }
    const f = ev.target.closest('[data-dq-filtro]');
    if (f && !f.disabled) {
      const dis = f.dataset.dqFiltro === 'dis';
      tab.classList.toggle('so-dis', dis);
      box.querySelectorAll('[data-dq-filtro]').forEach((b) => b.setAttribute('aria-pressed', String(b === f)));
      box.querySelector('.dq-filtro-nota').hidden = !dis;
      return;
    }
    const ver = ev.target.closest('[data-ver-q]');
    if (ver) {
      const enun = ver.nextElementSibling;
      const mostrar = enun.hidden;
      if (mostrar && !enun.innerHTML) {
        const q = ctx.E.porId[ver.dataset.verQ];
        enun.innerHTML = `<div class="q-enun">${q.e}</div>${
          q.t === 'A' ? `<ol class="itens">${q.i.map((it, k) => `<li class="item">${ctx.rotuloItem(k)}<div class="item-txt">${it}</div></li>`).join('')}</ol>` : ''
        }`;
        ctx.renderTex(enun);
      }
      enun.hidden = !mostrar;
      ver.setAttribute('aria-expanded', String(mostrar));
      ver.textContent = mostrar ? 'Esconder o enunciado' : 'Ver o enunciado';
    }
  });
}

// ---------------------------------------------------------------------------
// Compartilhar: link, QR Code e o menu de compartilhamento do celular
// ---------------------------------------------------------------------------
function abrirCompartilhar(ctx, rec, { novo, aoConfirmar, aoEnviar }) {
  // anota quando o placar saiu daqui (link copiado ou enviado), para a correção parar de pedir
  const enviou = () => {
    const s2 = lerDesafios();
    const r = s2.lista[rec.id];
    if (r) {
      r.enviadoEm = Date.now();
      gravarDesafios(s2);
    }
    if (aoEnviar) aoEnviar();
  };
  const { N } = ctx;
  const nomeMat = N.MATERIAS[rec.materia];
  const n = rec.questoes.length;
  let link = '';
  let envioNome = 0;
  const montar = () => {
    const s = lerDesafios();
    const nome = limparNome(m.el.querySelector('#dp-nome-m').value);
    if (!nome) return null;
    if (nome !== s.eu.nome) {
      s.eu.nome = nome;
      gravarDesafios(s);
    }
    const r = aoConfirmar ? aoConfirmar() : s.lista[rec.id] || rec;
    const meu = r.pessoas.find((p) => p.pid === s.eu.pid);
    if (meu && meu.nome !== nome) {
      meu.nome = nome;
      if (meu.tid) marcarTentativa(meu.tid, meu.pid, nome);
      const s2 = lerDesafios();
      s2.lista[r.id] = r;
      gravarDesafios(s2);
      clearTimeout(envioNome);
      envioNome = setTimeout(() => enviarOnline(ctx, r.id, s.eu.pid), 1500);
    }
    const cod = codificarDesafio(r);
    link = cod ? `${location.origin}${BASE}#/desafio/${cod}` : '';
    return link || null;
  };
  const exigirNome = () => {
    const campo = m.el.querySelector('#dp-nome-m');
    campo.focus();
    ctx.toast('Escreva seu nome ou apelido: é ele que aparece no placar.', 'erro');
  };
  const texto = () =>
    novo
      ? `${limparNome(m.el.querySelector('#dp-nome-m').value)} te desafiou no Simulados ANPEC: ${n} ${n === 1 ? 'questão' : 'questões'} de ${nomeMat}. Topa?`
      : `Placar do desafio de ${nomeMat} no Simulados ANPEC. Veja quem está ganhando ou faça também:`;
  const acoes = [
    {
      rotulo: 'Copiar link',
      primario: !navigator.share,
      fechar: false,
      fn: async () => {
        if (!montar()) return exigirNome();
        const ok = await ctx.copiarTexto(link);
        ctx.toast(
          ok ? (novo ? 'Link copiado. Cole na conversa com quem você quer desafiar.' : 'Link copiado. Cole na conversa ou no grupo do desafio.') : 'Não foi possível copiar o link.',
          ok ? '' : 'erro'
        );
        if (ok) enviou();
      },
    },
  ];
  if (navigator.share) {
    acoes.push({
      rotulo: 'Enviar link',
      primario: true,
      fechar: false,
      fn: async () => {
        if (!montar()) return exigirNome();
        try {
          await navigator.share({ title: `Desafio ANPEC: ${nomeMat}`, text: texto(), url: link });
          enviou();
        } catch {
          // cancelado pela pessoa
        }
      },
    });
  }
  const s = lerDesafios();
  const m = ctx.abrirModal({
    titulo: novo ? 'Desafiar amigos' : 'Compartilhar o placar',
    corpo: `<div class="levar-modal dp-modal">
        <div class="levar-qr" id="dp-qr"></div>
        <div class="levar-txt">
          <label class="dp-campo"><span>Seu nome no placar</span>
            <input type="text" id="dp-nome-m" maxlength="24" autocomplete="nickname" spellcheck="false" value="${N.esc(s.eu.nome)}" placeholder="Nome ou apelido"></label>
          <p>${novo
            ? `Quem abrir o link faz as mesmas ${n} ${n === 1 ? 'questão' : 'questões'}, na mesma ordem e com o mesmo tempo. A sua nota fica escondida até a pessoa terminar.`
            : 'Mande para quem te desafiou ou no grupo onde o desafio começou: quem já fez e abrir o link vê a sua nota no placar. Quem ainda não fez recebe o desafio, com as notas escondidas até terminar.'}</p>
          <p class="nota">${ctx.online
            ? `${novo ? 'Quando alguém terminar, a nota aparece sozinha no seu placar.' : 'Quem já fez vê as notas novas sozinho, no placar online.'}
            O placar online (uma planilha do Google do responsável pelo site) guarda o nome no placar, o tempo e o que cada um marcou,
            e só mostra o desafio para quem tem o link.`
            : `${novo
              ? 'As notas dos seus amigos não chegam sozinhas: quando alguém terminar, peça para a pessoa te mandar o placar (botão Compartilhar o placar) e abra o link.'
              : 'O placar não se atualiza sozinho: cada pessoa só vê a sua nota depois de abrir este link no aparelho dela.'}
            O link leva as questões, os nomes e as respostas de quem já fez, sem passar por servidor nenhum.`}
            O placar mostra o que cada um marcou, mas só para quem já terminou o desafio.</p>
        </div>
      </div>`,
    acoes,
  });
  m.el.querySelector('.modal').classList.add('modal-levar');
  const box = m.el.querySelector('#dp-qr');
  let vez = 0;
  const desenharQR = () => {
    const minha = ++vez;
    if (!montar()) {
      box.innerHTML = '<p class="dp-qr-vazio">Escreva seu nome para gerar o QR Code.</p>';
      return;
    }
    ctx
      .qrSvg(link, 200, { rotulo: 'QR Code com o link do desafio', nivel: 'L' })
      .then((svg) => {
        if (minha === vez) box.innerHTML = svg;
      })
      .catch(() => {
        if (minha === vez) box.innerHTML = '<p class="dp-qr-vazio">O placar ficou grande demais para um QR Code. Use o link.</p>';
      });
  };
  let espera = 0;
  m.el.querySelector('#dp-nome-m').addEventListener('input', () => {
    clearTimeout(espera);
    espera = setTimeout(desenharQR, 350);
  });
  desenharQR();
}

/** "Desafiar amigos", na correção de um simulado que ainda não é desafio. */
export function abrirDesafiar(ctx, t) {
  const { N } = ctx;
  if (t.questoes.length > ctx.MAX_Q) return ctx.toast(`O desafio vai até ${ctx.MAX_Q} questões.`, 'erro');
  const id = t.desafio || aleatorio(8);
  const prov = { id, materia: t.materia, questoes: [...t.questoes], cronometro: !!(t.config && t.config.cronometro), pessoas: [] };
  // o desafio só passa a existir quando há um nome (e, com ele, um link ou um QR Code)
  const aoConfirmar = () => {
    if (!t.desafio) {
      t.desafio = id;
      const hist = N.lerHistorico();
      const x = hist.tentativas.find((y) => y.id === t.id);
      if (x) {
        x.desafio = id;
        N.gravarHistorico(hist);
      }
      mostrarCardNaCorrecao(ctx, t);
    }
    const s = lerDesafios();
    return s.lista[id] && s.lista[id].pessoas.some((p) => p.pid === s.eu.pid) ? s.lista[id] : registrarTentativa(s, t);
  };
  abrirCompartilhar(ctx, prov, { novo: true, aoConfirmar });
}

function mostrarCardNaCorrecao(ctx, t) {
  document.getElementById('btn-desafio')?.remove();
  if (document.getElementById('desafio-card')) return;
  const hero = document.querySelector('.res-hero');
  if (!hero) return;
  hero.insertAdjacentHTML('afterend', '<section class="card desafio-card nao-imprimir" id="desafio-card" aria-labelledby="desafio-tit"></section>');
  montarCard(ctx, t, document.getElementById('desafio-card'));
}

/** Placar do desafio na correção de um simulado que faz parte de um. */
export function montarCard(ctx, t, box) {
  if (!box || !t.desafio) return;
  const s = lerDesafios();
  const rec = registrarTentativa(s, t);
  const { N } = ctx;
  const outros = rec.pessoas.filter((p) => p.pid !== s.eu.pid);
  const criei = rec.pessoas[0] && rec.pessoas[0].pid === s.eu.pid;
  const novo = criei && !outros.length;
  // sem placar online, quem foi desafiado precisa devolver o placar, senão a nota não chega a ninguém
  const devolver = !ctx.online && !criei && outros.length && !rec.enviadoEm;
  enviarOnline(ctx, rec.id, s.eu.pid);
  vigiarOnline(ctx, box, rec.id, s.eu.pid, () => montarCard(ctx, t, box));
  const nomes = outros.map((p) => p.nome);
  let aviso = '';
  if (devolver) {
    const quem = nomes.length === 1 ? `${N.esc(nomes[0])} ver` : `${N.esc(lista(nomes))} verem`;
    aviso = `<div class="dp-devolver">
        <p><strong>Para ${quem} a sua nota, mande o placar.</strong> Ela não chega sozinha: só aparece para quem abrir o link.
          Se o desafio veio por um grupo, mande no grupo.</p>
        <button type="button" class="btn" data-dp-enviar>Enviar o placar</button>
      </div>`;
  } else if (novo) {
    aviso = ctx.online
      ? `<p class="dp-so">Por enquanto, só você. Mande o desafio: as notas de quem aceitar aparecem aqui sozinhas, assim que a pessoa terminar.</p>`
      : `<p class="dp-so">Por enquanto, só você. As notas dos seus amigos não chegam sozinhas: aparecem aqui quando alguém
      que fez o desafio te manda o placar e você abre o link. Atualizar a página não traz resultados novos.</p>`;
  }
  const rodape = ctx.online
    ? outros.length ? `<p class="nota dp-rodape">${RODAPE_ONLINE}</p>` : ''
    : outros.length
      ? `<p class="nota dp-rodape">${rec.enviadoEm && !criei ? `Você mandou o placar ${quando(rec.enviadoEm)}; se mais alguém fizer o desafio depois, mande de novo. ` : ''}O placar
        não se atualiza sozinho: notas novas só chegam quando alguém te manda o link do placar.</p>`
      : '';
  box.innerHTML = `<div class="dp-cab"><div><h2 class="card-sub" id="desafio-tit">Desafio entre amigos</h2>
      <p class="nota">${outros.length ? `Você e ${outros.length === 1 ? 'mais 1 pessoa' : `mais ${outros.length} pessoas`} · ${N_q(rec)}` : N_q(rec)}</p></div>
      ${devolver ? '' : `<button type="button" class="btn btn-sec btn-peq" data-dp-enviar>${novo ? 'Desafiar mais amigos' : 'Compartilhar o placar'}</button>`}</div>
    ${aviso}
    ${htmlPlacar(ctx, rec, s.eu.pid)}
    ${rodape}`;
  ligarPlacar(ctx, box);
  box.querySelectorAll('[data-dp-enviar]').forEach((b) =>
    b.addEventListener('click', () =>
      abrirCompartilhar(ctx, lerDesafios().lista[rec.id] || rec, { novo, aoEnviar: () => montarCard(ctx, t, box) })
    )
  );
}

/** "hoje às 14:32" ou "em 07/12 às 14:32" */
function quando(ts) {
  const d = new Date(ts);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return `hoje às ${hora}`;
  return `em ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hora}`;
}

const N_q = (rec) => `${rec.questoes.length} ${rec.questoes.length === 1 ? 'questão' : 'questões'}`;

// ---------------------------------------------------------------------------
// Página aberta pelo link (ou QR Code) do desafio
// ---------------------------------------------------------------------------
export async function viewDesafio(ctx, texto, chegaram = []) {
  const { app, E, N } = ctx;
  const pagina = (corpo) => {
    app.innerHTML = `<section class="card levar desafio" aria-labelledby="desafio-tit">${corpo}</section>`;
  };
  const falha = (titulo, msg) =>
    pagina(`<h1 class="levar-tit" id="desafio-tit">${titulo}</h1><p>${msg}</p>
      <div class="levar-acoes"><a class="btn" href="#/">Ir para os simulados</a></div>`);
  const s = lerDesafios();
  let rec;
  let novos = [...chegaram];
  if (RE_DESAFIO.test(texto)) {
    rec = s.lista[texto];
    if (!rec) return falha('Desafio não encontrado', 'Este desafio não está guardado neste navegador. Abra de novo o link que você recebeu.');
  } else {
    const d = decodificarDesafio(texto);
    if (!d || !d.questoes.length) {
      return falha('Link incompleto', 'Este link de desafio está incompleto ou foi alterado. Peça para a pessoa mandar de novo.');
    }
    rec = s.lista[d.id] || { id: d.id, materia: d.materia, questoes: d.questoes, cronometro: d.cronometro, pessoas: [] };
    novos = mesclar(rec, d.pessoas, s.eu.pid);
    rec.visto = Date.now();
    s.lista[rec.id] = rec;
    gravarDesafios(s);
    // o endereço passa a ser só o código: recarregar a página não lê o link de novo
    history.replaceState(null, '', `${BASE}${location.search}#/desafio/${rec.id}`);
  }
  try {
    await ctx.carregarBanco(rec.materia);
  } catch (e) {
    return falha('Não foi possível carregar as questões', N.esc(e.message));
  }
  if (document.body.dataset.rota !== 'desafio') return; // saiu da página enquanto carregava
  const qs = rec.questoes.filter((id) => E.porId[id]);
  if (!qs.length) return falha('Link incompleto', 'As questões deste desafio não estão no banco.');

  const nomeMat = N.MATERIAS[rec.materia];
  const n = qs.length;
  const minha = N.lerHistorico().tentativas.find((t) => t.desafio === rec.id);
  if (minha) registrarTentativa(s, minha);
  const fiz = !!minha || rec.pessoas.some((p) => p.pid === s.eu.pid);
  // placar online: traz já quem fez (no convite, os nomes; as notas seguem escondidas até terminar)
  if (ctx.online) {
    try {
      const r = await Promise.race([buscarOnline(ctx, rec.id, s.eu.pid), new Promise((ok) => setTimeout(() => ok(null), 4000))]);
      if (r) {
        rec = lerDesafios().lista[rec.id] || rec;
        novos = [...novos, ...r.novos.filter((x) => !novos.includes(x))];
      }
    } catch (e) {
      console.warn('Placar online indisponível agora.', e);
    }
    if (document.body.dataset.rota !== 'desafio') return;
    if (minha) enviarOnline(ctx, rec.id, s.eu.pid);
  }

  if (fiz) {
    const k = rec.pessoas.length;
    pagina(`<span class="andamento-rot">Desafio entre amigos</span>
      <h1 class="levar-tit" id="desafio-tit">Placar: ${N.esc(nomeMat)}</h1>
      <p class="levar-det">${n} ${n === 1 ? 'questão' : 'questões'} · ${tempoDoDesafio(ctx, rec, n)} · ${k} ${k === 1 ? 'pessoa' : 'pessoas'}</p>
      ${novos.length ? `<p class="aviso dp-novos">${novos.length === 1 ? 'Entrou no placar' : 'Entraram no placar'}: ${N.esc(lista(novos))}.</p>` : ''}
      ${htmlPlacar(ctx, rec, s.eu.pid)}
      ${ctx.online
        ? `<p class="nota dp-rodape">${RODAPE_ONLINE}</p>`
        : k > 1 ? '<p class="nota dp-rodape">O placar não se atualiza sozinho: notas novas só chegam quando alguém te manda o link do placar.</p>' : ''}
      <div class="levar-acoes">
        <button type="button" class="btn" id="dp-enviar">${ctx.online ? 'Chamar mais gente' : 'Compartilhar o placar'}</button>
        ${minha ? `<a class="btn btn-sec" href="#/resultado/${encodeURIComponent(minha.id)}">Ver a minha correção</a>` : ''}
      </div>`);
    ligarPlacar(ctx, app);
    // a página inteira se refaz quando chega alguém novo (a seção antiga sai, e a vigia dela para)
    vigiarOnline(ctx, app.querySelector('.desafio'), rec.id, s.eu.pid, (r) => viewDesafio(ctx, rec.id, r.novos));
    document.getElementById('dp-enviar').addEventListener('click', () => abrirCompartilhar(ctx, lerDesafios().lista[rec.id] || rec, { novo: false }));
    return;
  }

  // convite: as notas de quem já fez ficam escondidas até terminar
  const fizeram = rec.pessoas.map((p) => p.nome);
  const quem =
    fizeram.length === 0
      ? ''
      : fizeram.length === 1
        ? `${N.esc(fizeram[0])} te desafiou`
        : fizeram.length === 2
          ? `${N.esc(lista(fizeram))} te desafiaram`
          : `${N.esc(fizeram[0])} e mais ${fizeram.length - 1} pessoas te desafiaram`;
  const guardado = N.lerJSON(N.CHAVES.atual, null);
  const emAndamento = guardado && guardado.desafio === rec.id;
  pagina(`<span class="andamento-rot">Desafio entre amigos</span>
    <h1 class="levar-tit" id="desafio-tit">${quem || `Desafio de ${N.esc(nomeMat)}`}</h1>
    <p class="levar-det">${n} ${n === 1 ? 'questão' : 'questões'} de ${N.esc(nomeMat)} · ${tempoDoDesafio(ctx, rec, n)}</p>
    <p>As questões são reais da ANPEC e iguais para todo mundo, na mesma ordem e com o mesmo tempo.
      ${fizeram.length ? `Já ${fizeram.length === 1 ? 'fez' : 'fizeram'}: ${N.esc(lista(fizeram))}. As notas aparecem quando você terminar.` : ''}</p>
    ${emAndamento
      ? '<p class="aviso levar-aviso">Você já começou este desafio neste navegador.</p>'
      : `<label class="dp-campo"><span>Seu nome no placar</span>
          <input type="text" id="dp-nome" maxlength="24" autocomplete="nickname" spellcheck="false" value="${N.esc(s.eu.nome)}" placeholder="Nome ou apelido"></label>
        ${ctx.online ? '<p class="nota">Ao terminar, seu nome no placar, seu tempo e o que você marcou vão para o placar online deste desafio, que só quem tem o link vê.</p>' : ''}`}
    <div class="levar-acoes">
      <button type="button" class="btn" id="dp-aceitar">${emAndamento ? 'Continuar o desafio' : 'Aceitar o desafio'}</button>
      <a class="btn btn-sec" href="#/">Agora não</a>
    </div>`);
  document.getElementById('dp-aceitar').addEventListener('click', () => {
    if (emAndamento) {
      ir('prova');
      return;
    }
    const campo = document.getElementById('dp-nome');
    const nome = limparNome(campo.value);
    if (!nome) {
      campo.focus();
      ctx.toast('Escreva seu nome ou apelido: é ele que aparece no placar.', 'erro');
      return;
    }
    const s2 = lerDesafios();
    s2.eu.nome = nome;
    gravarDesafios(s2);
    const cfg = { materia: rec.materia, origem: 'desafio', temas: [], tipos: 'AB', n, cronometro: !!rec.cronometro };
    ctx.comecarSimulado(cfg, qs.map((id) => E.porId[id]), { padrao: false, desafio: rec.id });
  });
}
