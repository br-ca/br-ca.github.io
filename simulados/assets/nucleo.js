// Núcleo da plataforma: correção (regras do Manual do Candidato ANPEC 2027), sorteio de
// questões sem repetição, histórico local e estimativa de posição. Sem dependências.

export const MATERIAS = {
  MICRO: 'Microeconomia',
  MACRO: 'Macroeconomia',
  MAT: 'Matemática',
  EST: 'Estatística',
  EB: 'Economia Brasileira',
};

export const CHAVES = {
  hist: 'anpec_sim_v1_hist',     // { versao, tentativas: [...] }
  atual: 'anpec_sim_v1_atual',   // simulado em andamento
  prefs: 'anpec_sim_v1_prefs',   // { cliente, contribuir, ultimaConfig, tutorialVisto }
};

// ---------------------------------------------------------------------------
// Endereços. As páginas fixas têm caminho próprio (/simulados/caderno/, com uma cópia do index.html
// na pasta); o resto continua depois do # (#/prova, #/resultado/..., #/desafio/...). Uma "rota" é o
// texto sem o #/ (ex.: 'caderno', 'busca/termo', 'resultado/abc').
// ---------------------------------------------------------------------------
/** Pasta do site: '/simulados/' no ar, '/' no servidor local. */
export const BASE = new URL('../', import.meta.url).pathname;
/** Páginas com endereço próprio e o nome delas no título da aba (scripts/gerar_paginas.mjs usa o mesmo). */
export const TITULOS = {
  caderno: 'Revisão', desempenho: 'Desempenho', busca: 'Busca no banco de questões', apoiar: 'Apoiar', dicas: 'Dicas',
  privacidade: 'Política de Privacidade', termos: 'Termos de Uso',
};
/** Páginas que levam um valor no endereço: /busca/?q=termo, /dicas/?d=destaque. */
export const PARAMS = { busca: 'q', dicas: 'd' };
export const PAGINAS = Object.keys(TITULOS);
export const TITULO_SITE = 'Simulados ANPEC | Bruno Castro Alves';

/** A rota do endereço atual: o #/ manda (links antigos); sem ele, o caminho. */
export function rotaAtual() {
  const h = location.hash;
  if (h.startsWith('#/')) return h.slice(2);
  if (/^#(error|access_token)=/.test(h)) return h.slice(1);
  const p = location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : '';
  const pag = p.split('/')[0];
  if (!PAGINAS.includes(pag)) return '';
  const v = PARAMS[pag] ? new URLSearchParams(location.search).get(PARAMS[pag]) : '';
  return v ? pag + '/' + encodeURIComponent(v) : pag;
}

/** O endereço (caminho + ?q + #) de uma rota; aceita '#/x', '/x' ou 'x'. */
export function urlDaRota(rota) {
  const r = String(rota || '').replace(/^#?\/?/, '');
  const [pag, ...resto] = r.split('/');
  if (!r) return BASE;
  if (pag === 'historico') return BASE + 'desempenho/'; // endereço antigo
  if (!PAGINAS.includes(pag)) return BASE + '#/' + r;
  const arg = PARAMS[pag] ? resto.join('/') : '';
  return BASE + pag + '/' + (arg ? '?' + PARAMS[pag] + '=' + arg : '');
}

/**
 * Vai para a rota (substituir: sem criar entrada no histórico do navegador). O endereço muda já e a
 * página troca logo depois, como fazia o location.hash = ... (quem chamou termina antes).
 */
export function ir(rota, substituir = false) {
  history[substituir ? 'replaceState' : 'pushState'](null, '', urlDaRota(rota));
  setTimeout(() => window.dispatchEvent(new PopStateEvent('popstate')), 0);
}

// ---------------------------------------------------------------------------
// localStorage
// ---------------------------------------------------------------------------
export function lerJSON(chave, padrao) {
  try {
    const v = localStorage.getItem(chave);
    return v ? JSON.parse(v) : padrao;
  } catch {
    return padrao;
  }
}

// quem sincroniza (o login com Google) é avisado quando o histórico ou a Revisão mudam
const CHAVES_SINCRONIZADAS = new Set([CHAVES.hist, 'anpec_sim_v1_caderno']);
let aoGravarDados = null;
export function aoGravar(fn) {
  aoGravarDados = fn;
}

export function gravarJSON(chave, valor) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
    if (aoGravarDados && CHAVES_SINCRONIZADAS.has(chave)) aoGravarDados(chave);
    return true;
  } catch (e) {
    console.warn('Não foi possível salvar no navegador:', e);
    return false;
  }
}

export function lerHistorico() {
  const h = lerJSON(CHAVES.hist, null);
  return h && Array.isArray(h.tentativas) ? h : { versao: 1, tentativas: [] };
}

export function gravarHistorico(h) {
  h.tentativas.sort((a, b) => b.fim - a.fim);
  if (h.tentativas.length > 500) h.tentativas.length = 500;
  return gravarJSON(CHAVES.hist, h);
}

export function lerPrefs() {
  const p = lerJSON(CHAVES.prefs, {}) || {};
  if (!p.cliente) {
    p.cliente = uuid();
    gravarJSON(CHAVES.prefs, p);
  }
  // enviar os resultados (anônimos) para a comparação só com o aceite da pessoa
  if (p.contribuir === undefined) p.contribuir = false;
  return p;
}

export function gravarPrefs(p) {
  // o tutorial já visto (talvez em outra aba) não volta a abrir sozinho
  const guardado = lerJSON(CHAVES.prefs, {}) || {};
  if (guardado.tutorialVisto) p.tutorialVisto = true;
  return gravarJSON(CHAVES.prefs, p);
}

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Junta dois históricos (local + nuvem) pela identificação de cada tentativa. */
export function mesclarHistoricos(a, b) {
  const mapa = new Map();
  for (const t of [...(a?.tentativas || []), ...(b?.tentativas || [])]) {
    const ant = mapa.get(t.id);
    if (!ant || (t.atualizada || t.fim) > (ant.atualizada || ant.fim)) mapa.set(t.id, t);
  }
  return { versao: 1, tentativas: [...mapa.values()].sort((x, y) => y.fim - x.fim) };
}

// ---------------------------------------------------------------------------
// Dados vindos de fora (arquivo importado, nuvem): só passam os campos conhecidos, com o tipo certo.
// Um arquivo adulterado não consegue levar HTML nem código para a página.
// ---------------------------------------------------------------------------
const RE_ID = /^[A-Za-z0-9_-]{1,64}$/; // simulado ('t' + base 36) e questão ('MICRO_1993_Q01')
const RE_COD = /^[A-Za-z0-9._-]{1,24}$/; // código de tema
export const RE_DESAFIO = /^[a-z0-9]{8}$/; // código de um desafio entre amigos
const temChave = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
const numero = (v, padrao = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : padrao);
const numeroOuNulo = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const entre = (v, min, max) => Math.min(max, Math.max(min, numero(v)));
const contagem = (v, max = 1e5) => Math.round(entre(v, 0, max));

/** Identificador seguro (de simulado ou de questão): letras, números, _ e -; nunca '__proto__' e afins. */
export function idValido(v) {
  return typeof v === 'string' && RE_ID.test(v) && !(v in Object.prototype);
}

/** Nota de uma questão a partir das marcas por item (C certo, E errado, B branco, A anulado), como na correção. */
function rqDeMarcas(tipo, marcas) {
  const conta = (x) => marcas.split(x).length - 1;
  const t = tipo === 'A' || tipo === 'B' ? tipo : marcas.length > 1 ? 'A' : 'B';
  if (t === 'B') return marcas === 'C' ? 1 : 0;
  const ni = marcas.length - conta('A');
  return ni ? (conta('C') - conta('E')) / ni : 0;
}

/**
 * Uma tentativa vinda de fora, limpa; null se não for um simulado entregue válido.
 * A nota não é confiada ao arquivo: sai das marcas de cada questão (rq, total e itens são recalculados).
 * info (opcional): info.ajustadas (Set) recebe o id das tentativas cuja nota guardada não batia com as marcas.
 */
export function sanearTentativa(t, info = null) {
  if (!t || typeof t !== 'object' || !idValido(t.id) || typeof t.materia !== 'string' || !temChave(MATERIAS, t.materia)) return null;
  const r = t.resultado;
  if (!r || typeof r !== 'object' || !Array.isArray(r.det) || !Array.isArray(t.questoes)) return null;
  let ajustou = false;
  const det = r.det
    .filter((d) => d && typeof d === 'object' && idValido(d.id))
    .slice(0, 100)
    .map((d) => {
      const x = {
        id: d.id,
        rq: rqDeMarcas(d.t, typeof d.marcas === 'string' && /^[CEBA]{1,10}$/.test(d.marcas) ? d.marcas : 'B'),
        marcas: typeof d.marcas === 'string' && /^[CEBA]{1,10}$/.test(d.marcas) ? d.marcas : 'B',
      };
      if (Math.abs(x.rq - numero(d.rq)) > 1e-6) ajustou = true;
      if (d.t === 'A' || d.t === 'B') x.t = d.t;
      if (typeof d.tc === 'string' && RE_COD.test(d.tc)) x.tc = d.tc;
      return x;
    });
  if (!det.length) return null;
  const questoes = t.questoes.filter(idValido).slice(0, 100);
  const respostas = {};
  if (t.respostas && typeof t.respostas === 'object') {
    for (const id of questoes) {
      const v = temChave(t.respostas, id) ? t.respostas[id] : undefined;
      if (typeof v === 'string') respostas[id] = v.replace(/[^VF0-9-]/g, '').slice(0, 12);
    }
  }
  const c = t.config && typeof t.config === 'object' ? t.config : {};
  const config = { materia: t.materia, tipos: ['A', 'B', 'AB'].includes(c.tipos) ? c.tipos : 'AB', cronometro: !!c.cronometro };
  if (typeof c.n === 'number') config.n = contagem(c.n, 100);
  if (Array.isArray(c.temas)) config.temas = c.temas.filter((x) => typeof x === 'string' && RE_COD.test(x)).slice(0, 80);
  if (Array.isArray(c.subs)) config.subs = c.subs.filter((x) => typeof x === 'string' && RE_COD.test(x)).slice(0, 80);
  if (c.soIneditas === true) config.soIneditas = true;
  if (typeof c.anoIni === 'number') config.anoIni = contagem(c.anoIni, 3000);
  if (typeof c.anoFim === 'number') config.anoFim = contagem(c.anoFim, 3000);
  if (['caderno', 'tema', 'oficial', 'busca', 'desafio'].includes(c.origem)) config.origem = c.origem;
  if (typeof c.busca === 'string') config.busca = c.busca.slice(0, 80);
  const it = r.itens && typeof r.itens === 'object' ? r.itens : {};
  const nu = r.numericas && typeof r.numericas === 'object' ? r.numericas : {};
  // totais a partir das marcas (o que o arquivo diz sobre eles não vale)
  const n = det.length;
  const cm = (m, x) => m.split(x).length - 1;
  const tipoDe = (d) => d.t || (d.marcas.length > 1 ? 'A' : 'B');
  const dA = det.filter((d) => tipoDe(d) === 'A');
  const dB = det.filter((d) => tipoDe(d) === 'B');
  const rp = det.reduce((s, d) => s + d.rq, 0);
  const rp10 = (rp * 10) / n;
  const itensCalc = {
    c: dA.reduce((s, d) => s + cm(d.marcas, 'C'), 0),
    e: dA.reduce((s, d) => s + cm(d.marcas, 'E'), 0),
    b: dA.reduce((s, d) => s + cm(d.marcas, 'B'), 0),
    ni: dA.reduce((s, d) => s + d.marcas.length - cm(d.marcas, 'A'), 0),
  };
  const numCalc = { c: dB.filter((d) => d.marcas === 'C').length, total: dB.length };
  if (
    Math.abs(rp - numero(r.rp)) > 1e-6 ||
    Math.abs(rp10 - numero(r.rp10)) > 1e-6 ||
    ['c', 'e', 'b', 'ni'].some((k) => itensCalc[k] !== it[k]) ||
    numCalc.c !== nu.c ||
    numCalc.total !== nu.total
  ) {
    ajustou = true;
  }
  if (ajustou && info) {
    if (!info.ajustadas) info.ajustadas = new Set();
    info.ajustadas.add(t.id);
  }
  const limpa = {
    id: t.id,
    materia: t.materia,
    config,
    questoes,
    respostas,
    inicio: numero(t.inicio),
    fim: numero(t.fim),
    duracao_s: entre(t.duracao_s, 0, 1e7),
    pausas_s: entre(t.pausas_s, 0, 1e7),
    limite_s: numeroOuNulo(t.limite_s),
    impresso: !!t.impresso,
    prazo: numeroOuNulo(t.prazo),
    porTempo: !!t.porTempo,
    resultado: {
      n,
      rp,
      rp10,
      itens: itensCalc,
      numericas: numCalc,
      det,
    },
    enviada: !!t.enviada, // para as médias no Supabase
  };
  if (t.enviadaP) limpa.enviadaP = true; // para as médias na planilha do Google
  if (typeof t.versaoBanco === 'number' || (typeof t.versaoBanco === 'string' && /^[\w.:-]{1,40}$/.test(t.versaoBanco))) {
    limpa.versaoBanco = t.versaoBanco;
  }
  if (typeof t.atualizada === 'number' && Number.isFinite(t.atualizada)) limpa.atualizada = t.atualizada;
  // questões marcadas "em dúvida" durante a prova
  if (Array.isArray(t.duvidas)) {
    const dv = t.duvidas.filter((id) => typeof id === 'string' && questoes.includes(id));
    if (dv.length) limpa.duvidas = [...new Set(dv)];
  }
  // itens V/F marcados "em dúvida" ("id:item")
  if (Array.isArray(t.duvItens)) {
    const di = t.duvItens.filter((s) => typeof s === 'string' && /:[0-9]$/.test(s) && questoes.includes(s.slice(0, -2)));
    if (di.length) limpa.duvItens = [...new Set(di)].slice(0, 500);
  }
  // revisão só dos itens pendentes: os outros itens apareceram já respondidos e não contam
  if (Array.isArray(t.itensFixos)) {
    const fx = t.itensFixos.filter((s) => typeof s === 'string' && /:[0-9]$/.test(s) && questoes.includes(s.slice(0, -2)));
    if (fx.length) limpa.itensFixos = [...new Set(fx)].slice(0, 1000);
  }
  if (t.papel) limpa.papel = true; // resolvida no papel, respostas lançadas depois no cartão
  if (typeof t.desafio === 'string' && RE_DESAFIO.test(t.desafio)) limpa.desafio = t.desafio; // desafio entre amigos (desafio.js)
  if (limpa.desafio && typeof t.dpid === 'string' && /^[a-z0-9]{6}$/.test(t.dpid)) limpa.dpid = t.dpid; // código no placar
  if (limpa.desafio && typeof t.dnome === 'string' && t.dnome.length <= 24) limpa.dnome = t.dnome; // nome no placar
  // segundos em cada questão (modo "Uma por vez")
  if (t.tempos && typeof t.tempos === 'object') {
    const tp = {};
    for (const id of questoes) {
      if (temChave(t.tempos, id) && typeof t.tempos[id] === 'number' && t.tempos[id] > 0) tp[id] = Math.round(entre(t.tempos[id], 0, 1e5));
    }
    if (Object.keys(tp).length) limpa.tempos = tp;
  }
  const rc = t.recorrigida;
  if (rc && typeof rc === 'object') {
    limpa.recorrigida = {
      em: numero(rc.em),
      rp10Original: entre(rc.rp10Original, -10, 10),
      questoes: Array.isArray(rc.questoes) ? rc.questoes.filter(idValido).slice(0, 100) : [],
    };
  }
  return limpa;
}

/** Lista de tentativas vinda de fora, limpa (as inválidas ficam de fora). */
export function sanearTentativas(lista, info = null) {
  return Array.isArray(lista) ? lista.map((t) => sanearTentativa(t, info)).filter(Boolean) : [];
}

// ---------------------------------------------------------------------------
// Correção — Manual do Candidato ANPEC 2027, seção "Sobre a correção das provas"
//   Tipo A: RQ = (C − E) / NI, NI = nº de itens válidos (anulados ficam fora); branco = 0.
//   Tipo B: RQ = 1 se correta; 0 se errada ou em branco.
//   RP = soma dos RQ (questões anuladas não entram — aqui elas nem são sorteadas).
// ---------------------------------------------------------------------------

/**
 * @param q    questão do banco ({t: 'A'|'B', g: 'VFVFA' | '07'})
 * @param resp tipo A: string com 'V' | 'F' | '-' por item; tipo B: '' ou '00'..'99'
 * @returns {rq, c, e, b, ni, marcas} — marcas: por item C (certo), E (errado), B (branco), A (anulado)
 */
/**
 * Itens de uma questão que não foram perguntados (na revisão, os que você já tinha acertado aparecem
 * só como contexto). Vêm como "id:item", igual a duvItens. Devolve um Set com os números dos itens.
 */
export function itensFixosDe(fixos, id) {
  const s = new Set();
  if (!fixos) return s;
  for (const x of fixos) if (typeof x === 'string' && x.length === id.length + 2 && x.startsWith(id + ':')) s.add(Number(x.slice(-1)));
  return s;
}

/** fixos: Set com os itens que não contam (tratados como anulados: nem somam nem descontam). */
export function corrigirQuestao(q, resp, fixos = null) {
  if (q.t === 'A') {
    let c = 0, e = 0, b = 0, ni = 0;
    let marcas = '';
    for (let k = 0; k < q.g.length; k++) {
      const gk = q.g[k];
      const rk = resp && (resp[k] === 'V' || resp[k] === 'F') ? resp[k] : '';
      if (gk === 'A' || (fixos && fixos.has(k))) { marcas += 'A'; continue; }
      ni++;
      if (!rk) { b++; marcas += 'B'; }
      else if (rk === gk) { c++; marcas += 'C'; }
      else { e++; marcas += 'E'; }
    }
    return { rq: ni ? (c - e) / ni : 0, c, e, b, ni, marcas };
  }
  const r = normalizarNumerica(resp);
  if (r === '') return { rq: 0, c: 0, e: 0, b: 1, ni: 1, marcas: 'B' };
  const ok = r === q.g;
  return { rq: ok ? 1 : 0, c: ok ? 1 : 0, e: ok ? 0 : 1, b: 0, ni: 1, marcas: ok ? 'C' : 'E' };
}

export function normalizarNumerica(v) {
  const s = String(v ?? '').replace(/\D/g, '');
  if (!s) return '';
  return s.slice(-2).padStart(2, '0');
}

export function corrigirProva(questoes, respostas, fixos = null) {
  const det = questoes.map((q) => ({ id: q.id, t: q.t, ...corrigirQuestao(q, respostas[q.id], fixos && itensFixosDe(fixos, q.id)) }));
  const soma = (k) => det.reduce((s, d) => s + d[k], 0);
  const n = questoes.length;
  const rp = soma('rq');
  const A = det.filter((d) => d.t === 'A');
  const B = det.filter((d) => d.t === 'B');
  return {
    n,
    rp,
    rp10: n ? (rp * 10) / n : 0, // escala de uma prova ANPEC (10 questões)
    itens: { c: sum(A, 'c'), e: sum(A, 'e'), b: sum(A, 'b'), ni: sum(A, 'ni') },
    numericas: { c: sum(B, 'c'), total: B.length },
    det,
  };
}

function sum(arr, k) {
  return arr.reduce((s, d) => s + d[k], 0);
}

// ---------------------------------------------------------------------------
// Tempo do simulado em andamento, com pausa.
//   atual.prazo       fim do tempo (ms); ao continuar depois de uma pausa, avança o tempo da pausa
//   atual.pausadoEm   instante em que foi pausado (ms) ou null
//   atual.pausaTotal  soma das pausas já encerradas (ms)
// ---------------------------------------------------------------------------
export function tempoRestante(atual, agora = Date.now()) {
  if (!atual.prazo) return null;
  return (atual.prazo - (atual.pausadoEm || agora)) / 1000;
}

export function tempoDecorrido(atual, agora = Date.now()) {
  return Math.max(0, ((atual.pausadoEm || agora) - atual.inicio - (atual.pausaTotal || 0)) / 1000);
}

export function pausar(atual, agora = Date.now()) {
  if (!atual.pausadoEm) atual.pausadoEm = agora;
  delete atual.vistoEm; // a marca de antes da pausa não pode virar saída depois dela
}

export function continuar(atual, agora = Date.now()) {
  if (!atual.pausadoEm) return;
  const pausa = Math.max(0, agora - atual.pausadoEm);
  atual.pausaTotal = (atual.pausaTotal || 0) + pausa;
  if (atual.prazo) atual.prazo += pausa;
  atual.pausadoEm = null;
  delete atual.vistoEm;
}

// Fora da prova (aba escondida, página fechada ou outra página do site): saídas curtas contam no
// tempo, como na prova de verdade; a partir de LIMITE_FORA_MS, o tempo fora vira pausa.
// Não vale para a prova impressa: aí a pessoa resolve no papel, longe da tela.
//   atual.foraEm   instante em que a pessoa saiu da prova (ms) ou ausente
//   atual.vistoEm  última marca de "prova à vista" (gravada a cada MARCA_MS): vale como saída quando o
//                  navegador fecha sem avisar (travou, bateria acabou) e foraEm não chegou a ser gravado
export const LIMITE_FORA_MS = 2 * 60000;
export const MARCA_MS = 30000;

export function registrarSaida(atual, agora = Date.now()) {
  if (!atual.pausadoEm && !atual.impresso && !atual.foraEm) atual.foraEm = agora;
}

/** Volta à prova. Se ficou fora tempo demais, pausa desde a saída; devolve quanto tempo ficou fora (ms) nesse caso, senão 0. */
export function registrarVolta(atual, agora = Date.now()) {
  const fora = atual.foraEm || atual.vistoEm;
  delete atual.foraEm;
  delete atual.vistoEm;
  if (!fora || atual.pausadoEm || atual.impresso || agora - fora < LIMITE_FORA_MS) return 0;
  // o que já tinha acabado antes da saída não volta
  if (atual.prazo && atual.prazo <= fora) return 0;
  atual.pausadoEm = fora;
  return agora - fora;
}

/**
 * Corrige de novo um simulado entregue com o gabarito atual do banco (quando um gabarito é corrigido
 * depois da publicação). Questões que saíram do banco mantêm o resultado guardado.
 * @returns {object|null} o novo `resultado`, ou null se nada mudou
 */
export function recorrigirTentativa(t, porId) {
  if (!t || !t.resultado || !Array.isArray(t.resultado.det) || !t.respostas) return null;
  let mudou = false;
  const det = t.resultado.det.map((d) => {
    const q = porId[d.id];
    if (!q) return d;
    const r = corrigirQuestao(q, t.respostas[d.id], t.itensFixos && itensFixosDe(t.itensFixos, d.id));
    if (r.marcas !== d.marcas || Math.abs(r.rq - d.rq) > 1e-9) mudou = true;
    return { id: d.id, t: q.t, rq: r.rq, marcas: r.marcas, tc: q.tc };
  });
  if (!mudou) return null;
  // totais a partir das marcas (C/E/B/A), que existem também para as questões fora do banco
  const conta = (m, x) => m.split(x).length - 1;
  const tipo = (d) => d.t || (porId[d.id] && porId[d.id].t) || (d.marcas.length > 1 ? 'A' : 'B');
  const A = det.filter((d) => tipo(d) === 'A');
  const B = det.filter((d) => tipo(d) === 'B');
  const n = det.length;
  const rp = det.reduce((s, d) => s + d.rq, 0);
  return {
    n,
    rp,
    rp10: n ? (rp * 10) / n : 0,
    itens: {
      c: A.reduce((s, d) => s + conta(d.marcas, 'C'), 0),
      e: A.reduce((s, d) => s + conta(d.marcas, 'E'), 0),
      b: A.reduce((s, d) => s + conta(d.marcas, 'B'), 0),
      ni: A.reduce((s, d) => s + d.marcas.length - conta(d.marcas, 'A'), 0),
    },
    numericas: { c: B.filter((d) => d.marcas === 'C').length, total: B.length },
    det,
  };
}

/**
 * Resposta marcada numa questão, no formato guardado no Supabase: tipo A, uma letra por item
 * (V, F ou - em branco); tipo B, dois dígitos ou '' em branco.
 */
export function respostaCompacta(resp, marcas, tipo) {
  const r = String(resp ?? '');
  const t = tipo || (/\d/.test(r) || (marcas.length === 1 && !/[VF]/.test(r)) ? 'B' : 'A');
  if (t === 'B') return normalizarNumerica(r);
  let s = '';
  for (let k = 0; k < marcas.length; k++) s += r[k] === 'V' || r[k] === 'F' ? r[k] : '-';
  return s;
}

// ---------------------------------------------------------------------------
// Posição estimada: EP = (RP − μ)/σ (como no Manual) e percentil pela normal.
// ---------------------------------------------------------------------------
export function phi(z) {
  // Distribuição normal padrão acumulada (Abramowitz & Stegun 7.1.26; erro < 1,5e-7)
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poli = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  const erf = 1 - poli * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/**
 * @param rp10 resultado na escala de 10 questões
 * @param ref  {media, dp} da prova na edição de referência
 * @param candidatos nº de candidatos (opcional)
 */
export function estimarPosicao(rp10, ref, candidatos) {
  if (!ref || typeof ref.media !== 'number' || !(ref.dp > 0)) return null;
  const ep = (rp10 - ref.media) / ref.dp;
  const pct = phi(ep); // fração estimada de candidatos com resultado menor
  const pos = candidatos > 0 ? Math.min(candidatos, Math.max(1, Math.round((1 - pct) * candidatos) + 1)) : null;
  return { ep, pct, pos, candidatos: candidatos || null, media: ref.media, dp: ref.dp };
}

// ---------------------------------------------------------------------------
// Sorteio sem repetição
// ---------------------------------------------------------------------------

/** Questões já resolvidas: {id: {n, ult}} a partir do histórico. */
export function questoesVistas(hist) {
  const vistos = {};
  for (const t of hist.tentativas) {
    for (const id of t.questoes || []) {
      const v = vistos[id] || (vistos[id] = { n: 0, ult: 0 });
      v.n++;
      v.ult = Math.max(v.ult, t.fim || 0);
    }
  }
  return vistos;
}

/**
 * Como foram os itens marcados "em dúvida" nos simulados dados: { n, certos, errados, brancos } (anulados ficam de fora).
 * Pela regra da ANPEC (1 errado anula 1 certo), arriscar nesses itens compensa quando certos > errados.
 */
export function placarDuvidas(tentativas) {
  const r = { n: 0, certos: 0, errados: 0, brancos: 0 };
  for (const t of tentativas || []) {
    if (!Array.isArray(t.duvItens) || !t.resultado || !Array.isArray(t.resultado.det)) continue;
    const marcas = {};
    for (const d of t.resultado.det) marcas[d.id] = d.marcas;
    for (const s of t.duvItens) {
      const ms = marcas[s.slice(0, -2)];
      const m = Array.isArray(ms) ? ms[Number(s.slice(-1))] : String(ms || '')[Number(s.slice(-1))];
      if (m === 'C') r.certos++;
      else if (m === 'E') r.errados++;
      else if (m === 'B') r.brancos++;
      else continue;
      r.n++;
    }
  }
  return r;
}

/**
 * Intervalo de confiança de Wilson (95%) para uma proporção: k acertos em n. Funciona bem com amostras
 * pequenas e proporções perto de 0 ou 1 (melhor que o intervalo normal simples).
 */
export function intervaloWilson(k, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = k / n;
  const z2 = z * z;
  const den = 1 + z2 / n;
  const centro = (p + z2 / (2 * n)) / den;
  const meia = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / den;
  return [Math.max(0, centro - meia), Math.min(1, centro + meia)];
}

/** Tema de um subtema do edital: '3.4.1' -> '3'. */
export function temaDoSub(ts) {
  return String(ts || '').split('.')[0];
}

/**
 * Questões que atendem às escolhas. cfg.subs lista os subtemas marcados só dos temas em que parte deles foi
 * desmarcada (vazio = todos os subtemas dos temas escolhidos); cfg.soIneditas deixa de fora as já resolvidas.
 */
export function filtrarBanco(banco, cfg, vistos = null) {
  const temas = cfg.temas && cfg.temas.length ? new Set(cfg.temas) : null;
  const subs = cfg.subs && cfg.subs.length ? new Set(cfg.subs) : null;
  const restritos = subs ? new Set([...subs].map(temaDoSub)) : null;
  const semVistas = cfg.soIneditas && vistos;
  return banco.filter(
    (q) =>
      q.a >= cfg.anoIni &&
      q.a <= cfg.anoFim &&
      (cfg.tipos === 'AB' || cfg.tipos === q.t) &&
      (!temas || temas.has(q.tc || '0')) &&
      (!restritos || !restritos.has(q.tc || '0') || subs.has(q.ts)) &&
      (!semVistas || !vistos[q.id])
  );
}

export function embaralhar(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Sorteia n questões priorizando as inéditas; completa com as resolvidas há mais tempo. */
export function sortearQuestoes(pool, n, vistos) {
  const ineditas = embaralhar(pool.filter((q) => !vistos[q.id]));
  let escolha = ineditas.slice(0, n);
  if (escolha.length < n) {
    const repetidas = embaralhar(pool.filter((q) => vistos[q.id])).sort((a, b) => vistos[a.id].ult - vistos[b.id].ult);
    escolha = escolha.concat(repetidas.slice(0, n - escolha.length));
  }
  // ordem de prova: pelo tema do edital, como nos cadernos da ANPEC
  return escolha.sort((a, b) => compararCodigos(a.tc, b.tc) || compararCodigos(a.ts, b.ts) || a.a - b.a || a.n - b.n);
}

export function compararCodigos(x, y) {
  const a = String(x || '99').split('.').map(Number);
  const b = String(y || '99').split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Formatação (pt-BR)
// ---------------------------------------------------------------------------
export function fmtNum(x, casas = 2) {
  return Number(x).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

export function fmtSinal(x, casas = 2) {
  return (x > 0 ? '+' : x < 0 ? '−' : '') + fmtNum(Math.abs(x), casas);
}

export function fmtPct(f, casas = 0) {
  return (f * 100).toLocaleString('pt-BR', { maximumFractionDigits: casas }) + '%';
}

export function fmtInt(x) {
  return Number(x).toLocaleString('pt-BR');
}

export function fmtDuracao(seg) {
  seg = Math.max(0, Math.round(seg));
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  if (h) return `${h}h${String(m).padStart(2, '0')}`;
  if (m) return `${m} min`;
  return `${seg} s`;
}

export function fmtRelogio(seg) {
  seg = Math.max(0, Math.floor(seg));
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function fmtData(ts, comHora = true) {
  const d = new Date(ts);
  const data = d.toLocaleDateString('pt-BR');
  return comHora ? `${data} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : data;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
