import * as N from './nucleo.js?v=20261221f';
export const CHAVE = 'anpec_sim_v1_caderno'; // { versao: 1, itens: { [questaoId]: Anotacao } }
export const INTERVALOS = [1, 3, 7, 14, 30];
export const ACERTOS_PARA_DOMINAR = 3;
export const DIAS_PARA_DOMINAR = 10;
export const MOTIVOS = [
  ['teoria', 'Não sabia a teoria'],
  ['interpretacao', 'Interpretei errado'],
  ['calculo', 'Errei a conta'],
  ['procedimento', 'Errei o caminho da solução'],
  ['desatencao', 'Desatenção'],
  ['tempo', 'Faltou tempo'],
  ['chute', 'Chutei'],
  ['duvida', 'Acertei, mas fiquei em dúvida'],
  ['outro', 'Outro motivo'],
];
const DIA = 864e5;
export function lerCaderno() {
  const c = N.lerJSON(CHAVE, null);
  return c && c.itens && typeof c.itens === 'object' ? c : { versao: 1, itens: {} };
}
export function gravarCaderno(c) {
  return N.gravarJSON(CHAVE, c);
}
export function anotar(id, dados) {
  const c = lerCaderno();
  const ant = c.itens[id];
  const agora = Date.now();
  c.itens[id] = { em: agora, motivo: null, nota: '', fav: false, arquivada: null, ...ant, ...dados, atualizado: agora };
  if (ant) c.itens[id].em = ant.em;
  gravarCaderno(c);
  return c.itens[id];
}
export function sanearCaderno(cad) {
  const itens = {};
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  let n = 0;
  for (const [id, x] of Object.entries((cad && typeof cad.itens === 'object' && cad.itens) || {})) {
    if (!N.idValido(id) || !x || typeof x !== 'object') continue;
    if (++n > 5000) break;
    itens[id] = {
      em: num(x.em),
      atualizado: num(x.atualizado),
      motivo: MOTIVOS.some(([k]) => k === x.motivo) ? x.motivo : null,
      nota: typeof x.nota === 'string' ? x.nota.slice(0, 1000) : '',
      fav: !!x.fav,
      arquivada: typeof x.arquivada === 'number' && Number.isFinite(x.arquivada) ? x.arquivada : null,
    };
  }
  return { versao: 1, itens };
}
export function mesclarCadernos(a, b) {
  const itens = { ...((a && a.itens) || {}) };
  let novas = 0;
  for (const [id, x] of Object.entries((b && b.itens) || {})) {
    if (!N.idValido(id) || !x || typeof x !== 'object') continue;
    const ant = itens[id];
    if (!ant) novas++;
    if (!ant || (x.atualizado || 0) > (ant.atualizado || 0)) itens[id] = x;
  }
  return { caderno: { versao: 1, itens }, novas };
}
function resultadoDe(marcas) {
  const m = String(marcas || '').replace(/A/g, '');
  if (!m) return null; // anulada: não conta
  if (m.includes('E')) return 'E';
  return /^C+$/.test(m) ? 'C' : 'P';
}
export function tentativasPorQuestao(hist) {
  const mapa = {};
  for (const t of hist.tentativas) {
    const dv = new Set(t.duvItens || []);
    for (const d of (t.resultado && t.resultado.det) || []) {
      const r = resultadoDe(d.marcas);
      if (!r) continue;
      const m = String(d.marcas || '');
      const duv = [];
      if (dv.size) for (let k = 0; k < m.length; k++) if (dv.has(`${d.id}:${k}`)) duv.push(k);
      (mapa[d.id] || (mapa[d.id] = [])).push({ em: t.fim || 0, r, rq: d.rq, tentativa: t.id, m, duv });
    }
  }
  for (const lista of Object.values(mapa)) lista.sort((x, y) => x.em - y.em);
  return mapa;
}
export function situacaoItens(tentativas) {
  const ts = tentativas || [];
  const n = ts.reduce((mx, x) => Math.max(mx, String(x.m || '').length), 0);
  const itens = [];
  for (let k = 0; k < n; k++) {
    let falhas = 0, porDuvida = 0, ultFalha = null, acertos = 0, primeiro = null, ultima = null;
    for (const x of ts) {
      const c = String(x.m || '')[k];
      if (!c || c === 'A') continue;
      const duvida = c === 'C' && x.duv && x.duv.includes(k);
      if (c === 'E' || duvida) {
        falhas++;
        if (duvida) porDuvida++;
        ultFalha = ultima = x.em;
        acertos = 0;
        primeiro = null;
        continue;
      }
      if (ultFalha === null) continue; // antes do primeiro erro, o item não está na revisão
      if (c === 'C') {
        acertos++;
        if (acertos === 1) primeiro = x.em;
      } else {
        acertos = 0; // em branco: ainda não lembrou
        primeiro = null;
      }
      ultima = x.em;
    }
    if (!falhas) continue;
    const prox = ultima + INTERVALOS[Math.min(acertos, INTERVALOS.length - 1)] * DIA;
    const dominado = acertos >= ACERTOS_PARA_DOMINAR && ultima - primeiro >= DIAS_PARA_DOMINAR * DIA;
    itens.push({ k, falhas, porDuvida, acertos, ultima, ultFalha, prox, dominado });
  }
  return itens;
}
function inicioDoDia(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
export function diasAte(ts, agora = Date.now()) {
  return Math.round((inicioDoDia(ts) - inicioDoDia(agora)) / DIA);
}
export function situacao(id, tentativas, anotacao, agora = Date.now()) {
  const ts = tentativas || [];
  const erros = ts.filter((x) => x.r === 'E').length;
  const itens = situacaoItens(ts);
  if (!itens.length && !anotacao) return null;
  let acertos, prox, dominada, ultFalha;
  let pendentes = [];
  if (itens.length) {
    pendentes = itens.filter((x) => !x.dominado);
    const base = pendentes.length ? pendentes : itens;
    acertos = Math.min(...base.map((x) => x.acertos));
    prox = Math.min(...base.map((x) => x.prox));
    dominada = !pendentes.length;
    ultFalha = Math.max(...itens.map((x) => x.ultFalha));
  } else {
    const ref = anotacao.em || 0;
    let primeiroAcerto = null, ultima = ref;
    acertos = 0;
    for (const x of ts) {
      if (x.em <= ref) continue;
      if (x.r === 'C') {
        acertos++;
        if (acertos === 1) primeiroAcerto = x.em;
      } else {
        acertos = 0; // em branco ou em parte: ainda não lembrou
        primeiroAcerto = null;
      }
      ultima = x.em;
    }
    prox = ultima + INTERVALOS[Math.min(acertos, INTERVALOS.length - 1)] * DIA;
    dominada = acertos >= ACERTOS_PARA_DOMINAR && ultima - primeiroAcerto >= DIAS_PARA_DOMINAR * DIA;
    ultFalha = null;
  }
  const arquivada = !!(anotacao && anotacao.arquivada && (!ultFalha || ultFalha <= anotacao.arquivada));
  let estado = 'aguardando';
  if (arquivada) estado = 'arquivada';
  else if (dominada) estado = 'dominada';
  else if (diasAte(prox, agora) <= 0) estado = 'revisar';
  return {
    id,
    materia: id.split('_')[0],
    erros,
    emDuvida: itens.filter((x) => x.porDuvida).length,
    tentativas: ts.length,
    ultima: ts.length ? ts[ts.length - 1] : null,
    acertos,
    prox,
    estado,
    pendentes: pendentes.map((x) => x.k),
    itensNaRevisao: itens.map((x) => x.k),
    anotacao: anotacao || null,
    fav: !!(anotacao && anotacao.fav),
  };
}
export function itensFixos(q, s) {
  if (!q || q.t !== 'A' || !s || !s.pendentes || !s.pendentes.length) return [];
  const fixos = [];
  for (let k = 0; k < q.g.length; k++) if (q.g[k] !== 'A' && !s.pendentes.includes(k)) fixos.push(`${q.id}:${k}`);
  return fixos;
}
export function montarCaderno(hist, caderno = lerCaderno(), agora = Date.now()) {
  const tents = tentativasPorQuestao(hist);
  const ids = new Set([...Object.keys(caderno.itens), ...Object.keys(tents).filter((id) => tents[id].some((x) => x.r === 'E' || x.duv.length))]);
  const lista = [];
  for (const id of ids) {
    const s = situacao(id, tents[id], caderno.itens[id], agora);
    if (s) lista.push(s);
  }
  return lista;
}
const ORDEM_ESTADO = { revisar: 0, aguardando: 1, dominada: 2, arquivada: 3 };
export function ordenar(lista) {
  return lista.toSorted((a, b) => ORDEM_ESTADO[a.estado] - ORDEM_ESTADO[b.estado] || a.prox - b.prox || b.erros - a.erros);
}
export const SELECOES = [
  ['revisar', 'Para revisar hoje', (s) => s.estado === 'revisar'],
  ['ativas', 'Todas ainda não dominadas', (s) => s.estado === 'revisar' || s.estado === 'aguardando'],
  ['repetidos', 'Erradas mais de uma vez', (s) => s.erros >= 2 && s.estado !== 'arquivada'],
  ['favoritas', 'Favoritas', (s) => s.fav],
];