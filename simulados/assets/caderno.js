// Caderno de erros: as questões que você errou (tiradas do próprio histórico) e as que guardou na
// correção, com revisão espaçada. Tudo fica neste navegador e vai junto no arquivo exportado.
//
// O histórico é a fonte das tentativas: cada simulado entregue já guarda o resultado de cada item.
// O caderno só guarda o que não dá para tirar dele: o motivo, a anotação, a favorita, quando a
// questão foi guardada à mão e se foi tirada das revisões.
import * as N from './nucleo.js?v=20261207m';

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

/**
 * Tentativas de cada questão, da mais antiga à mais recente: { id: [{ em, r, rq, tentativa, m, duv }] }
 *   m: marcas de cada item (C/E/B/A; A também para o item que não foi perguntado na revisão)
 *   duv: itens marcados "em dúvida" nessa tentativa
 */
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

/**
 * Revisão item a item: só os itens que você já errou (ou acertou marcando "em dúvida") entram, cada um
 * com a própria contagem. Um acerto sem dúvida conta; errar, acertar em dúvida ou deixar em branco
 * recomeça a contagem. Itens anulados ou que não foram perguntados não mexem em nada.
 * @returns {{k, falhas, porDuvida, acertos, ultima, ultFalha, prox, dominado}[]}
 */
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
  const itens = situacaoItens(ts);
  if (!itens.length && !anotacao) return null;
  let acertos, prox, dominada, ultFalha;
  let pendentes = [];
  if (itens.length) {
    // a questão segue os itens: volta quando o primeiro item pendente chega a hora; sai quando todos forem dominados
    pendentes = itens.filter((x) => !x.dominado);
    const base = pendentes.length ? pendentes : itens;
    acertos = Math.min(...base.map((x) => x.acertos));
    prox = Math.min(...base.map((x) => x.prox));
    dominada = !pendentes.length;
    ultFalha = Math.max(...itens.map((x) => x.ultFalha));
  } else {
    // guardada à mão e nunca errada: a questão inteira, contada a partir de quando foi guardada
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
  // tirada das revisões; um erro novo depois disso a traz de volta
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
    // itens que ainda precisam ser respondidos (vazio: a questão inteira)
    pendentes: pendentes.map((x) => x.k),
    itensNaRevisao: itens.map((x) => x.k),
    anotacao: anotacao || null,
    fav: !!(anotacao && anotacao.fav),
  };
}

/**
 * Itens que aparecem já respondidos (só como contexto) quando a revisão é só dos itens pendentes:
 * os que não estão pendentes nem anulados. Nada fica fixo se a questão é numérica, se não há item
 * pendente (guardada à mão, ou dominada) ou se todos os itens estão pendentes.
 */
export function itensFixos(q, s) {
  if (!q || q.t !== 'A' || !s || !s.pendentes || !s.pendentes.length) return [];
  const fixos = [];
  for (let k = 0; k < q.g.length; k++) if (q.g[k] !== 'A' && !s.pendentes.includes(k)) fixos.push(`${q.id}:${k}`);
  return fixos;
}

/** Todas as questões do caderno, a partir do histórico e das anotações. */
export function montarCaderno(hist, caderno = lerCaderno(), agora = Date.now()) {
  const tents = tentativasPorQuestao(hist);
  // entram as erradas e as que tiveram item acertado "em dúvida" (situacao decide), mais as guardadas à mão
  const ids = new Set([...Object.keys(caderno.itens), ...Object.keys(tents).filter((id) => tents[id].some((x) => x.r === 'E' || x.duv.length))]);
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
