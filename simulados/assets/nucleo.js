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

export function gravarJSON(chave, valor) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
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
export function corrigirQuestao(q, resp) {
  if (q.t === 'A') {
    let c = 0, e = 0, b = 0, ni = 0;
    let marcas = '';
    for (let k = 0; k < q.g.length; k++) {
      const gk = q.g[k];
      const rk = resp && (resp[k] === 'V' || resp[k] === 'F') ? resp[k] : '';
      if (gk === 'A') { marcas += 'A'; continue; }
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

export function corrigirProva(questoes, respostas) {
  const det = questoes.map((q) => ({ id: q.id, t: q.t, ...corrigirQuestao(q, respostas[q.id]) }));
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
}

export function continuar(atual, agora = Date.now()) {
  if (!atual.pausadoEm) return;
  const pausa = Math.max(0, agora - atual.pausadoEm);
  atual.pausaTotal = (atual.pausaTotal || 0) + pausa;
  if (atual.prazo) atual.prazo += pausa;
  atual.pausadoEm = null;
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
    const r = corrigirQuestao(q, t.respostas[d.id]);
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

export function filtrarBanco(banco, cfg) {
  const temas = cfg.temas && cfg.temas.length ? new Set(cfg.temas) : null;
  return banco.filter(
    (q) =>
      q.a >= cfg.anoIni &&
      q.a <= cfg.anoFim &&
      (cfg.tipos === 'AB' || cfg.tipos === q.t) &&
      (!temas || temas.has(q.tc || '0'))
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
