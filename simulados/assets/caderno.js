// Caderno de erros: as questões que você errou (tiradas do próprio histórico) e as que guardou na
// correção, com revisão espaçada. Tudo fica neste navegador e vai junto no arquivo exportado.
//
// O histórico é a fonte das tentativas: cada simulado entregue já guarda o resultado de cada item.
// O caderno só guarda o que não dá para tirar dele: o motivo, a anotação, a favorita, quando a
// questão foi guardada à mão e se foi tirada das revisões.
import * as N from './nucleo.js?v=20261207b';

export const CHAVE = 'anpec_sim_v1_caderno'; // { versao: 1, itens: { [questaoId]: Anotacao } }
// Anotacao: { em, atualizado, motivo, nota, fav, arquivada (instante ou null) }

/** Dias até a próxima revisão depois de 0, 1, 2, 3 e 4 ou mais acertos seguidos. */
export const INTERVALOS = [1, 3, 7, 14, 30];
/** Dominada: 3 acertos seguidos, com pelo menos 10 dias entre o primeiro e o último. */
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

/** Cria ou atualiza a anotação de uma questão (nunca duplica: a chave é o id da questão). */
export function anotar(id, dados) {
  const c = lerCaderno();
  const ant = c.itens[id];
  const agora = Date.now();
  c.itens[id] = { em: agora, motivo: null, nota: '', fav: false, arquivada: null, ...ant, ...dados, atualizado: agora };
  if (ant) c.itens[id].em = ant.em;
  gravarCaderno(c);
  return c.itens[id];
}

/** Caderno vindo de fora (arquivo importado), limpo: só ids de questão válidos e os campos conhecidos. */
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

/** Junta dois cadernos (o daqui e um importado): em cada questão fica a anotação mais recente. */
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

/** Uma questão numa tentativa: 'C' (todos os itens certos), 'E' (algum errado), 'P' (em parte ou em branco). */
function resultadoDe(marcas) {
  const m = String(marcas || '').replace(/A/g, '');
  if (!m) return null; // anulada: não conta
  if (m.includes('E')) return 'E';
  return /^C+$/.test(m) ? 'C' : 'P';
}

/** Tentativas de cada questão, da mais antiga à mais recente: { id: [{ em, r, rq, tentativa }] } */
export function tentativasPorQuestao(hist) {
  const mapa = {};
  for (const t of hist.tentativas) {
    for (const d of (t.resultado && t.resultado.det) || []) {
      const r = resultadoDe(d.marcas);
      if (!r) continue;
      (mapa[d.id] || (mapa[d.id] = [])).push({ em: t.fim || 0, r, rq: d.rq, tentativa: t.id });
    }
  }
  for (const lista of Object.values(mapa)) lista.sort((x, y) => x.em - y.em);
  return mapa;
}

function inicioDoDia(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Dias inteiros de hoje até `ts` (0 = hoje, negativo = atrasada). */
export function diasAte(ts, agora = Date.now()) {
  return Math.round((inicioDoDia(ts) - inicioDoDia(agora)) / DIA);
}

/**
 * Situação de uma questão no caderno, ou null se ela não está nele (nunca errada nem guardada).
 *   estado: 'revisar' (a revisão chegou), 'aguardando', 'dominada' ou 'arquivada'
 */
export function situacao(id, tentativas, anotacao, agora = Date.now()) {
  const ts = tentativas || [];
  const erros = ts.filter((x) => x.r === 'E').length;
  if (!erros && !anotacao) return null;
  let ultErro = null;
  for (let i = ts.length - 1; i >= 0; i--) if (ts[i].r === 'E') { ultErro = ts[i]; break; }
  // a contagem recomeça no último erro; sem erro, quando a questão foi guardada
  const ref = ultErro ? ultErro.em : anotacao.em || 0;
  let acertos = 0, primeiroAcerto = null, ultima = ref;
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
  const prox = ultima + INTERVALOS[Math.min(acertos, INTERVALOS.length - 1)] * DIA;
  const dominada = acertos >= ACERTOS_PARA_DOMINAR && ultima - primeiroAcerto >= DIAS_PARA_DOMINAR * DIA;
  // tirada das revisões; um erro novo depois disso a traz de volta
  const arquivada = !!(anotacao && anotacao.arquivada && (!ultErro || ultErro.em <= anotacao.arquivada));
  let estado = 'aguardando';
  if (arquivada) estado = 'arquivada';
  else if (dominada) estado = 'dominada';
  else if (diasAte(prox, agora) <= 0) estado = 'revisar';
  return {
    id,
    materia: id.split('_')[0],
    erros,
    tentativas: ts.length,
    ultima: ts.length ? ts[ts.length - 1] : null,
    acertos,
    prox,
    estado,
    anotacao: anotacao || null,
    fav: !!(anotacao && anotacao.fav),
  };
}

/** Todas as questões do caderno, a partir do histórico e das anotações. */
export function montarCaderno(hist, caderno = lerCaderno(), agora = Date.now()) {
  const tents = tentativasPorQuestao(hist);
  const ids = new Set([...Object.keys(caderno.itens), ...Object.keys(tents).filter((id) => tents[id].some((x) => x.r === 'E'))]);
  const lista = [];
  for (const id of ids) {
    const s = situacao(id, tents[id], caderno.itens[id], agora);
    if (s) lista.push(s);
  }
  return lista;
}

const ORDEM_ESTADO = { revisar: 0, aguardando: 1, dominada: 2, arquivada: 3 };

/** Ordem de prioridade: revisões chegadas (as mais atrasadas antes), depois as próximas, erros repetidos antes. */
export function ordenar(lista) {
  return lista.slice().sort((a, b) => ORDEM_ESTADO[a.estado] - ORDEM_ESTADO[b.estado] || a.prox - b.prox || b.erros - a.erros);
}

/** Quais questões entram num simulado do caderno. */
export const SELECOES = [
  ['revisar', 'Para revisar hoje', (s) => s.estado === 'revisar'],
  ['ativas', 'Todas ainda não dominadas', (s) => s.estado === 'revisar' || s.estado === 'aguardando'],
  ['repetidos', 'Erradas mais de uma vez', (s) => s.erros >= 2 && s.estado !== 'arquivada'],
  ['favoritas', 'Favoritas', (s) => s.fav],
];
