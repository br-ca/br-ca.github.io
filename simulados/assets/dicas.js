// Dicas no formato de destaques (stories): o visualizador em tela cheia e a página Dicas.
// Só é baixado quando alguém abre um destaque ou a página. Os dados vêm de data/dicas.json
// (scripts/gerar_dicas.mjs). Cada tela tem o formato de um story (9:16) e é desenhada numa grade de
// 360 unidades de largura que acompanha o tamanho da tela: nada rola. Tocar à direita avança, à
// esquerda volta, segurar pausa, arrastar para baixo fecha; no teclado: setas, espaço (pausa) e Esc.
import { esc } from './nucleo.js?v=20261216b';

const VERSAO = '20261216b';
const CHAVE_VISTOS = 'anpec_sim_v1_dicas'; // { slug: versão vista }
const CHAVE_MOVIMENTO = 'anpec_sim_v1_movimento'; // '1' = a pessoa ligou as animações completas (página Dicas)
const APARELHO_REDUZ = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function lerMovimentoPleno() {
  try {
    return localStorage.getItem(CHAVE_MOVIMENTO) === '1';
  } catch {
    return false;
  }
}
// Movimento pleno (cubo 3D, entrada com deslocamento, raio-X e pulso em loop). Se o aparelho pede movimento
// reduzido, só vale depois que a pessoa liga as animações completas na página Dicas; senão ficam o fade de entrada
// e a contagem dos números (o visualizador ganha a classe .reduz: ver dicas.css).
let MOVIMENTO = !APARELHO_REDUZ || lerMovimentoPleno();
function definirMovimentoPleno(sim) {
  try {
    if (sim) localStorage.setItem(CHAVE_MOVIMENTO, '1');
    else localStorage.removeItem(CHAVE_MOVIMENTO);
  } catch {}
  MOVIMENTO = !APARELHO_REDUZ || sim;
}

const ICONES = {
  livro: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  alvo: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>',
  lampada: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>',
  grafico: '<path d="M5 20V13M10 20V8M15 20v-9M20 20V4"/>',
  relogio: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  raiox: '<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5"/><path d="M8.5 16v-3M12 16V8.5M15.5 16v-5"/>',
};

const icone = (nome, cls = 'dq-ico') =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONES[nome] || ICONES.lampada}</svg>`;

/** O que vai dentro do círculo: um ícone (ou a sigla, nos destaques antigos). */
export function htmlCapa(d) {
  if (d.sigla) return `<span class="dq-sigla">${esc(d.sigla)}</span>`;
  return icone(d.icone);
}

export function lerVistos() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_VISTOS)) || {};
  } catch {
    return {};
  }
}

function marcarVisto(d) {
  const v = lerVistos();
  if (v[d.slug] === d.versao) return;
  v[d.slug] = d.versao;
  try {
    localStorage.setItem(CHAVE_VISTOS, JSON.stringify(v));
  } catch {}
  document.querySelectorAll(`.dq[data-dica="${d.slug}"]`).forEach((b) => b.classList.add('visto'));
}

function carregarCss() {
  if (document.getElementById('dicas-css')) return Promise.resolve();
  return new Promise((ok) => {
    const l = document.createElement('link');
    l.id = 'dicas-css';
    l.rel = 'stylesheet';
    l.href = new URL(`./dicas.css?v=${VERSAO}`, import.meta.url).href;
    l.onload = ok;
    l.onerror = ok;
    document.head.appendChild(l);
  });
}

// ---------------------------------------------------------------------------
// Telas do story
// ---------------------------------------------------------------------------
const fmt1 = (x) => Number(x).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtInt = (x) => Number(x).toLocaleString('pt-BR');
/** Número que conta do zero até o valor quando a tela aparece. */
const conta = (v, dec, atraso) =>
  `<b class="conta" data-v="${v}" data-dec="${dec}" data-atraso="${atraso}">${dec ? fmt1(v) : fmtInt(v)}</b>`;
const an = (i) => `an" style="--i:${i}`; // class="... an" com o atraso da entrada em sequência

const chip = (s) =>
  `<span class="rx-chip ${an(0)}"><span class="rx-chip-sig">${esc(s.sigla)}</span>${esc(s.nome)}</span>`;

const dicaToque = (i) =>
  `<p class="st-toque ${an(i)}"><span class="st-pulso" aria-hidden="true"></span>Toque à direita para avançar · segure para pausar</p>`;

function telaCapa(d, s) {
  return `<div class="st-c rx-capa">
    <span class="st-selo ${an(0)}">${icone(d.icone, 'st-selo-ico')}</span>
    <h2 class="${an(1)}">${esc(d.titulo)}</h2>
    <p class="st-sub ${an(2)}">Quanto cada tema vale nas provas de ${s.ini} a ${s.fim}, prova por prova</p>
    <div class="rx-stats ${an(3)}">
      <span>${conta(s.fim - s.ini + 1, 0, 250)}<small>anos</small></span>
      <span>${conta(s.provas, 0, 330)}<small>provas</small></span>
      <span>${conta(s.questoes, 0, 410)}<small>questões</small></span>
    </div>
    <div class="rx-como ${an(4)}">
      <strong>Como ler</strong>
      <p>Os números são a <b>média de questões por prova</b>, no formato atual de 10 questões. Exemplo:
      ${esc(s.exemplo.tema)}, de ${esc(s.exemplo.prova)}, cai em média <b>${fmt1(s.exemplo.media)}</b> por prova.</p>
      <p class="rx-como-nota">Até 2023 a prova tinha 15 questões: em cada ano, contamos a parte de cada tema numa prova
      de 10 e tiramos a média dos ${s.fim - s.ini + 1} anos.</p>
    </div>
    ${dicaToque(5)}
  </div>`;
}

/** Um tema na lista: posição, nome, média por prova, barra e em quantas provas caiu. */
function htmlTemas(s, ent0, atraso0) {
  const max = Math.max(s.max || 0, ...s.itens.map((i) => i.media), 0.1);
  return `<ol class="rx-lista">${s.itens
    .map(
      (t, j) => `<li class="rx-item${t.forte ? ' forte' : ''}${t.provas < 6 ? ' raro' : ''} ${an(ent0 + j)}">
        <span class="rx-rank">${t.pos}</span>
        <span class="rx-nome"><span class="rx-nome-t">${esc(t.nome)}</span></span>
        <span class="rx-media">${conta(t.media, 1, atraso0 + j * 90)}<small>por prova</small></span>
        <span class="rx-linha"><span class="rx-barra"><i style="--w:${((100 * t.media) / max).toFixed(1)}%"></i></span>
          <small>caiu em ${t.provas} de 10 provas</small></span>
      </li>`
    )
    .join('')}</ol>`;
}

function telaProva(s) {
  const soma = s.segs.reduce((x, g) => x + g.media, 0) || 1;
  const wForte = s.segs.filter((g) => g.forte).reduce((x, g) => x + g.media, 0);
  const segs = s.segs
    .map((g, j) => `<span class="rx-seg${g.forte ? ' forte' : ''}" style="--w:${((100 * g.media) / soma).toFixed(2)}%;--j:${j}">${g.forte ? j + 1 : ''}</span>`)
    .join('');
  return `<div class="st-c rx-prova">
    ${chip(s)}
    <h2 class="${an(1)}">Como se divide a prova</h2>
    <p class="st-sub ${an(1)}">Média de ${s.ini} a ${s.fim}, numa prova de 10 questões</p>
    <div class="rx-tipica ${an(2)}">
      <div class="rx-escala" aria-hidden="true"><span>0</span><span>5</span><span>10 questões</span></div>
      <div class="rx-10" role="img" aria-label="Os ${s.k} temas do topo somam ${fmt1(s.somaK)} das 10 questões">
        ${segs}<span class="rx-grade" aria-hidden="true">${'<i></i>'.repeat(10)}</span>
      </div>
      <div class="rx-chave" style="--w:${((100 * wForte) / soma).toFixed(2)}%"><span>${s.k} temas = <b>${fmt1(s.somaK)}</b> das 10 questões</span></div>
    </div>
    <p class="rx-leg ${an(3)}">Os temas que mais caem</p>
    ${htmlTemas(s, 4, 650)}
    <button type="button" class="btn st-acao-btn ${an(4 + s.itens.length)}" data-acao="">${esc(s.rotulo)}</button>
  </div>`;
}

function telaResto(s) {
  return `<div class="st-c rx-resto">
    ${chip(s)}
    <h2 class="${an(1)}">Os outros temas</h2>
    <p class="st-sub ${an(1)}">Somados, valem em média <b>${fmt1(s.soma)}</b> das 10 questões</p>
    ${htmlTemas(s, 2, 350)}
    <p class="rx-dica ${an(2 + s.itens.length)}"><b>Pouco tempo?</b> Temas que caem em poucas provas são candidatos a ficar
      em branco: em branco vale zero, e um item V ou F errado anula um certo.</p>
  </div>`;
}

function telaFim(d, s) {
  const passos = [
    'Comece pelos temas em <b>azul forte</b>: somados, passam de metade da prova.',
    'Escolha o que dominar. Melhor saber muito bem alguns temas do que pouco de todos.',
    'Treine só o que escolheu: os botões abaixo montam o simulado. Os erros voltam na <b>Revisão</b>.',
  ];
  return `<div class="st-c rx-fim">
    <span class="st-selo ${an(0)}">${icone('alvo', 'st-selo-ico')}</span>
    <h2 class="${an(1)}">Como usar</h2>
    <ol class="rx-passos">${passos.map((p, i) => `<li class="${an(2 + i)}"><span>${i + 1}</span><p>${p}</p></li>`).join('')}</ol>
    <p class="rx-leg ${an(5)}">Treinar os temas do topo em</p>
    <div class="rx-botoes ${an(6)}">${s.provas
      .map((p, i) => `<button type="button" class="btn btn-sec" data-acao="${i}">${esc(p.nome)}</button>`)
      .join('')}</div>
  </div>`;
}

function telaAbertura(d, s) {
  return `<div class="st-c st-abertura">
    <span class="st-selo ${an(0)}">${icone(d.icone, 'st-selo-ico')}</span>
    <h2 class="${an(1)}">${esc(s.titulo)}</h2>
    <div class="st-corpo ${an(2)}">${s.html}</div>
    ${dicaToque(3)}
  </div>`;
}

function iniciais(autor) {
  const p = autor.split(/[\s,]+/).filter((x) => x && !/^(e|de|da|do|dos|das|org\.?|\(org\.\))$/i.test(x));
  return (p[0] || '?').slice(0, 2);
}

function telaLivros(d, s) {
  const livros = s.livros
    .map(
      (l, j) => `<li class="lv${l.base ? ' base' : ''} ${an(2 + j)}">
        <span class="lv-capa" aria-hidden="true"><span>${esc(iniciais(l.autor))}</span></span>
        <span class="lv-txt"><b>${esc(l.titulo)}</b><span class="lv-autor">${esc(l.autor)}</span>
          ${l.base ? '<span class="lv-base">Livro-base: comece por ele</span>' : l.nota ? `<small>${esc(l.nota)}</small>` : ''}</span>
      </li>`
    )
    .join('');
  return `<div class="st-c st-livros">
    <span class="rx-chip ${an(0)}"><span class="rx-chip-sig">${icone('livro', 'rx-chip-ico')}</span>${esc(d.rotulo)}</span>
    <h2 class="${an(1)}">${esc(s.titulo)}</h2>
    <ul class="lv-lista">${livros}</ul>
  </div>`;
}

// Livros do edital: a capa (ou uma capa desenhada com as iniciais) e a referência completa
const urlCapa = (arq) => new URL(`./capas/${arq}`, import.meta.url).href;
const htmlCapaLivro = (l) =>
  l.capa
    ? `<img class="lr-img" src="${esc(urlCapa(l.capa.arq))}" width="${l.capa.w}" height="${l.capa.h}" alt="" decoding="async">`
    : `<span class="lv-capa"><span>${esc(l.sig)}</span></span>`;

const chipProva = (s, i = 0) => `<span class="rx-chip ${an(i)}"><span class="rx-chip-sig">${esc(s.sigla)}</span>${esc(s.nome)}</span>`;

function telaLvLista(s) {
  return `<div class="st-c lr-c">
    ${chipProva(s)}
    <h2 class="${an(1)}">Livros do edital</h2>
    <p class="st-sub ${an(1)}">Bibliografia sugerida pela ANPEC${s.parte ? ` · parte ${esc(s.parte)}` : ''}</p>
    <ul class="lr-lista">${s.livros
      .map(
        (l, j) => `<li class="lr${l.base ? ' base' : ''} ${an(2 + j)}">
          <span class="lr-capa" aria-hidden="true">${htmlCapaLivro(l)}</span>
          <span class="lr-txt">${l.base ? '<span class="lv-base">Comece por este</span>' : ''}<span class="lr-ref">${l.ref}</span></span>
        </li>`
      )
      .join('')}</ul>
  </div>`;
}

function telaLvTemas(s) {
  return `<div class="st-c lt-c">
    ${chipProva(s)}
    <h2 class="${an(1)}">${esc(s.titulo)}</h2>
    <p class="st-sub ${an(1)}">Do tema que mais cai ao que menos cai, com a média por prova (${s.ini} a ${s.fim})</p>
    <ol class="lt-lista">${s.itens
      .map(
        (t, j) => `<li class="lt${t.forte ? ' forte' : ''} ${an(2 + j)}">
          <span class="rx-rank">${t.pos}</span>
          <span class="lt-nome">${esc(t.nome)}</span>
          <span class="lt-media">${t.media ? `<b>${fmt1(t.media)}</b>` : '<b>–</b>'}</span>
          <span class="lt-caps">${t.grupos
            .map((g) => (g.livro ? `<span class="lt-g"><b>${esc(g.livro)}</b> ${esc(g.caps)}</span>` : `<span class="lt-g nota">${esc(g.nota)}</span>`))
            .join('')}</span>
        </li>`
      )
      .join('')}</ol>
    ${s.nota ? `<p class="lt-nota ${an(2 + s.itens.length)}">${s.nota}</p>` : ''}
  </div>`;
}

// Datas do edital: uma linha do tempo; o "calendário" se repete só quando o dia muda
function telaDatas(s) {
  let antes = '';
  return `<div class="st-c dt-c">
    <h2 class="${an(0)}">${esc(s.titulo)}</h2>
    ${s.sub || s.parte ? `<p class="st-sub ${an(0)}">${s.sub || ''}${s.parte ? `${s.sub ? ' · ' : ''}parte ${esc(s.parte)}` : ''}</p>` : ''}
    <ol class="dt-lista">${s.itens
      .map((t, j) => {
        const chave = `${t.topo}${t.dia}${t.mes}`;
        const novo = chave !== antes;
        antes = chave;
        const extra = [t.faixa, t.hora].filter(Boolean).map(esc).join(' · ');
        return `<li class="dt${novo ? '' : ' mesmo'} ${an(1 + j)}">
          <span class="dt-cal" aria-hidden="true">${novo ? `<small>${esc(t.topo)}</small><b>${esc(t.dia)}</b><small>${esc(t.mes)}</small>` : ''}</span>
          <span class="dt-txt">${extra ? `<span class="dt-quando">${extra}</span>` : ''}<span>${t.texto}</span></span>
        </li>`;
      })
      .join('')}</ol>
  </div>`;
}

function htmlTela(d, s) {
  if (s.tipo === 'dt-lista') return telaDatas(s);
  if (s.tipo === 'rx-capa') return telaCapa(d, s);
  if (s.tipo === 'rx-prova') return telaProva(s);
  if (s.tipo === 'rx-resto') return telaResto(s);
  if (s.tipo === 'rx-fim') return telaFim(d, s);
  if (s.tipo === 'abertura') return telaAbertura(d, s);
  if (s.tipo === 'livros') return telaLivros(d, s);
  if (s.tipo === 'lv-lista') return telaLvLista(s);
  if (s.tipo === 'lv-temas') return telaLvTemas(s);
  return `<div class="st-c st-texto ${an(0)}">${s.html || ''}</div>`; // gerado pelo script, já escapado
}

/** Tempo de cada tela (ms): o bastante para ler. A tela final (botões) espera a pessoa. */
function duracao(s) {
  if (s.tipo === 'rx-fim') return 0;
  if (s.tipo === 'rx-capa') return 11000;
  if (s.tipo === 'rx-prova') return 13000;
  if (s.tipo === 'rx-resto') return 6000 + s.itens.length * 1100;
  if (s.tipo === 'livros') return 4000 + s.livros.length * 1600;
  if (s.tipo === 'lv-lista') return Math.min(20000, 5000 + s.livros.length * 1500);
  if (s.tipo === 'dt-lista') return Math.min(20000, 4500 + s.itens.length * 1700);
  if (s.tipo === 'lv-temas') return Math.min(20000, 6000 + s.itens.length * 1300);
  const palavras = (s.html || '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.min(16000, Math.max(6000, 3000 + palavras * 260));
}

/** Os números contam do zero (contar não desloca nada na tela: vale também com movimento reduzido). Pausar não os
 *  prende no meio: a contagem segue até o valor, e um relógio de reserva escreve o valor final mesmo se a aba
 *  parar de desenhar (aba em segundo plano). */
function animarNumeros(raiz) {
  const sai = (t) => 1 - Math.pow(1 - t, 3);
  raiz.querySelectorAll('.conta').forEach((el) => {
    const v = Number(el.dataset.v);
    const dec = Number(el.dataset.dec);
    const atraso = Number(el.dataset.atraso) || 0;
    const dur = 900;
    const fmt = (x) => (dec ? fmt1(x) : fmtInt(Math.round(x)));
    const final = fmt(v);
    el.textContent = fmt(0);
    const t0 = performance.now() + atraso;
    setTimeout(() => {
      if (el.isConnected) el.textContent = final;
    }, atraso + dur + 150);
    const passo = (agora) => {
      if (!el.isConnected) return;
      const t = Math.min(1, Math.max(0, (agora - t0) / dur));
      el.textContent = t >= 1 ? final : fmt(dec ? Math.round(sai(t) * v * 10) / 10 : sai(t) * v);
      if (t < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  });
}

/** Se a tela não couber (texto grande demais, tela muito baixa), tudo encolhe um pouco: nunca rola. */
function caber(a) {
  const c = a.tela.firstElementChild;
  if (!c) return;
  c.style.removeProperty('--k');
  const cs = getComputedStyle(a.tela);
  const disp = a.tela.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  let k = 1;
  while (c.offsetHeight > disp + 1 && k > 0.66) {
    k = Math.round((k - 0.04) * 100) / 100;
    c.style.setProperty('--k', String(k));
  }
}

// ---------------------------------------------------------------------------
// Visualizador
// ---------------------------------------------------------------------------
let aberto = null;
let pedidos = 0;

/** Abre o destaque i da lista (e segue para os próximos ao terminar, como nos stories). */
export async function abrir(ctx, destaques, i, origem = document.activeElement) {
  const pedido = ++pedidos;
  fechar(false);
  await carregarCss();
  if (pedido !== pedidos) return; // dois toques seguidos: só o último abre (senão sobrava um visualizador preso)
  const raiz = document.createElement('div');
  raiz.className = MOVIMENTO ? 'st-raiz' : 'st-raiz reduz';
  raiz.innerHTML = `
    <div class="st-fundo"></div>
    <button type="button" class="st-lado st-lado-ant" aria-label="Tela anterior"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6 8.5 12l6 6"/></svg></button>
    <section class="st-palco" role="dialog" aria-modal="true" tabindex="-1">
      <div class="st-barras" aria-hidden="true"></div>
      <header class="st-cab">
        <span class="st-av" aria-hidden="true"></span>
        <h2 class="st-tit"></h2>
        <button type="button" class="st-btn st-pausa" aria-label="Pausar"></button>
        <button type="button" class="st-btn st-fechar" aria-label="Fechar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </header>
      <div class="st-tela"></div>
      <p class="st-pos sr-only" aria-live="polite"></p>
    </section>
    <button type="button" class="st-lado st-lado-prox" aria-label="Próxima tela"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg></button>`;
  document.body.appendChild(raiz);
  document.body.classList.add('st-aberto');
  const a = (aberto = {
    ctx, destaques, i, j: 0, raiz, origem, pausado: false, oculto: false,
    palco: raiz.querySelector('.st-palco'),
    tela: raiz.querySelector('.st-tela'),
    barras: raiz.querySelector('.st-barras'),
  });
  ligar(a);
  raiz.classList.add('entrando'); // com movimento reduzido o CSS deixa só o fade
  requestAnimationFrame(() => requestAnimationFrame(() => raiz.classList.remove('entrando')));
  mostrarDestaque(a, i, 0);
  a.palco.focus({ preventScroll: true });
}

export function fechar(focar = true) {
  const a = aberto;
  if (!a) return;
  aberto = null;
  document.removeEventListener('keydown', a.teclas, true);
  document.removeEventListener('visibilitychange', a.visib);
  window.removeEventListener('resize', a.redimensionar);
  document.body.classList.remove('st-aberto');
  const sai = () => a.raiz.remove();
  a.raiz.classList.add('saindo');
  setTimeout(sai, 220);
  if (focar && a.origem && a.origem.isConnected) a.origem.focus({ preventScroll: true });
}

function mostrarDestaque(a, i, j, visto = true, estatico = false) {
  const d = a.destaques[i];
  a.i = i;
  a.raiz.querySelector('.st-av').innerHTML = htmlCapa(d);
  a.raiz.querySelector('.st-tit').textContent = d.titulo;
  a.palco.setAttribute('aria-label', `Dica: ${d.titulo}`);
  a.barras.innerHTML = d.slides.map(() => '<span><i></i></span>').join('');
  if (visto) marcarVisto(d);
  mostrarTela(a, j, estatico);
}

// ---------------------------------------------------------------------------
// Cubo: de um destaque para outro, a tela gira como a face de um cubo (como nos stories). A tela que sai é uma
// cópia parada; a que entra é o palco de verdade, já com o novo destaque. Só transform e opacidade.
// ---------------------------------------------------------------------------
const GIRO_MS = 460;
const GIRO_CURVA = 'cubic-bezier(0.22, 0.75, 0.25, 1)';
const SOMBRA = 0.45;
const face3d = (W, ang) => `translateZ(${-W / 2}px) rotateY(${ang}deg) translateZ(${W / 2}px)`;
const sombraDe = (el) =>
  el.querySelector(':scope > .st-sombra') || el.appendChild(Object.assign(document.createElement('i'), { className: 'st-sombra' }));

/** Cópia parada da tela atual, no mesmo lugar, para sair girando. */
function fotografar(a) {
  const r = a.palco.getBoundingClientRect();
  const f = a.palco.cloneNode(true);
  f.classList.add('st-face');
  for (const at of ['role', 'aria-modal', 'aria-label', 'tabindex']) f.removeAttribute(at);
  f.setAttribute('aria-hidden', 'true');
  f.inert = true;
  Object.assign(f.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, transform: '' });
  f.querySelector('.st-tela').classList.remove('vivo'); // na cópia, nada entra de novo
  const barra = a.barras.querySelector('.atual i');
  const copia = f.querySelector('.st-barras .atual i');
  if (barra && copia) {
    copia.style.animation = 'none';
    copia.style.transform = getComputedStyle(barra).transform;
  }
  a.raiz.appendChild(f);
  return f;
}

/** Gira de g.p até p1 (0 = volta ao destaque de antes; 1 = fica no novo) e chama fim. */
function girar(a, g, p1, ms, fim) {
  const W = a.palco.offsetWidth;
  const pos = (p) => ({ fora: face3d(W, -90 * p * g.dir), dentro: face3d(W, 90 * (1 - p) * g.dir) });
  const [x0, x1] = [pos(g.p), pos(p1)];
  const sf = sombraDe(g.face);
  const sp = sombraDe(a.palco);
  const op = { duration: ms, easing: GIRO_CURVA, fill: 'forwards' };
  a.raiz.classList.add('girando');
  const anims = [
    g.face.animate([{ transform: x0.fora }, { transform: x1.fora }], op),
    a.palco.animate([{ transform: x0.dentro }, { transform: x1.dentro }], op),
    sf.animate([{ opacity: SOMBRA * g.p }, { opacity: SOMBRA * p1 }], op),
    sp.animate([{ opacity: SOMBRA * (1 - g.p) }, { opacity: SOMBRA * (1 - p1) }], op),
  ];
  const cubo = {
    limpar() {
      if (a.cubo !== cubo) return;
      a.cubo = null;
      anims.forEach((x) => x.cancel());
      g.face.remove();
      sp.remove();
      a.palco.style.transform = '';
      if (fim) fim();
      void getComputedStyle(a.palco).transform; // aplica sem transição antes de devolver as transições
      a.raiz.classList.remove('girando');
    },
  };
  a.cubo = cubo;
  anims[1].onfinish = () => cubo.limpar();
}

const acabarCubo = (a) => a.cubo && a.cubo.limpar();

/** Troca de destaque: com o cubo se houver movimento; senão, direto. */
function irDestaque(a, i, j) {
  acabarCubo(a);
  if (!MOVIMENTO || i === a.i) return mostrarDestaque(a, i, j);
  const g = { dir: i > a.i ? 1 : -1, p: 0, face: fotografar(a) };
  mostrarDestaque(a, i, j);
  girar(a, g, 1, GIRO_MS);
}

/** Quanto da barra da tela atual já andou (para voltar ao mesmo ponto se o giro for desfeito). */
function tempoBarra(a) {
  const f = a.barras.querySelector('.atual i');
  const x = f && f.getAnimations ? f.getAnimations()[0] : null;
  return x ? x.currentTime : null;
}

function mostrarTela(a, j, estatico = false) {
  const d = a.destaques[a.i];
  const s = d.slides[j];
  a.j = j;
  a.tela.classList.remove('vivo');
  a.tela.innerHTML = htmlTela(d, s);
  caber(a);
  if (!estatico) {
    void a.tela.offsetWidth;
    a.tela.classList.add('vivo');
    animarNumeros(a.tela);
  }
  const tit = a.tela.querySelector('h2');
  a.raiz.querySelector('.st-pos').textContent = `Tela ${j + 1} de ${d.slides.length}${tit ? ': ' + tit.textContent : ''}`;
  a.raiz.querySelector('.st-lado-ant').disabled = a.i === 0 && j === 0;
  a.tela.querySelectorAll('[data-acao]').forEach((b) =>
    b.addEventListener('click', () => agir(a, b.dataset.acao === '' ? s.acao : s.provas[Number(b.dataset.acao)].acao))
  );
  // barras: as anteriores cheias, a atual anima pelo tempo da tela (o fim da animação avança)
  [...a.barras.children].forEach((b, k) => {
    b.className = k < j ? 'cheia' : k === j ? 'atual' : '';
    const fill = b.firstChild;
    fill.style.animationDuration = '';
    fill.onanimationend = null;
  });
  const atual = a.barras.children[j].firstChild;
  const ms = duracao(s);
  if (ms) {
    atual.style.animationDuration = `${ms}ms`;
    atual.onanimationend = () => avancar(a);
  } else a.barras.children[j].className = 'cheia';
  pausar(a, a.pausado);
}

function avancar(a) {
  if (aberto !== a) return;
  const d = a.destaques[a.i];
  if (a.j < d.slides.length - 1) mostrarTela(a, a.j + 1);
  else if (a.i < a.destaques.length - 1) irDestaque(a, a.i + 1, 0);
  else fechar();
}

function voltar(a) {
  if (a.j > 0) mostrarTela(a, a.j - 1);
  else if (a.i > 0) irDestaque(a, a.i - 1, a.destaques[a.i - 1].slides.length - 1);
  else mostrarTela(a, 0); // primeira tela: recomeça
}

// Arrastar para o lado: o cubo segue o dedo e, ao soltar, termina o giro (ou volta) a partir de onde parou.
function comecarGiro(a, t, dx) {
  const dir = dx < 0 ? 1 : -1; // para a esquerda: próximo destaque
  const alvo = a.i + dir;
  a.raiz.classList.add('girando');
  if (alvo < 0 || alvo >= a.destaques.length) return { dir, vazio: true };
  if (!MOVIMENTO) return { dir, alvo, simples: true };
  acabarCubo(a);
  const g = { dir, alvo, i0: a.i, j0: a.j, barra: tempoBarra(a), p: 0, face: fotografar(a) };
  mostrarDestaque(a, alvo, 0, false);
  return g;
}

function moverGiro(a, g, dx) {
  const W = a.palco.offsetWidth;
  const s = (-dx * g.dir) / W;
  g.s = s;
  if (g.simples) return;
  if (g.vazio) {
    // não há destaque desse lado: o cubo resiste e volta
    const r = Math.max(0, s);
    if (MOVIMENTO) a.palco.style.transform = face3d(W, -g.dir * 14 * (r / (r + 0.35)));
    return;
  }
  g.p = Math.min(1, Math.max(0, s));
  g.face.style.transform = face3d(W, -90 * g.p * g.dir);
  a.palco.style.transform = face3d(W, 90 * (1 - g.p) * g.dir);
  sombraDe(g.face).style.opacity = String(SOMBRA * g.p);
  sombraDe(a.palco).style.opacity = String(SOMBRA * (1 - g.p));
}

function soltarGiro(a, g, vel, cancelado) {
  if (g.vazio || g.simples) {
    if (g.simples && !cancelado && g.s * a.palco.offsetWidth > 60) mostrarDestaque(a, g.alvo, 0);
    if (g.vazio && MOVIMENTO && a.palco.style.transform) {
      const de = a.palco.style.transform;
      a.palco.style.transform = '';
      a.palco.animate([{ transform: de }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(0.3, 1.4, 0.5, 1)' }).onfinish = () =>
        a.raiz.classList.remove('girando');
    } else a.raiz.classList.remove('girando');
    return;
  }
  const vs = -vel * g.dir; // px/ms no sentido do giro
  const fica = !cancelado && (g.p > 0.35 || (vs > 0.4 && g.p > 0.04));
  const falta = fica ? 1 - g.p : g.p;
  const ms = Math.max(140, Math.min(GIRO_MS, falta * GIRO_MS * 1.1));
  girar(a, g, fica ? 1 : 0, ms, () => {
    if (fica) return marcarVisto(a.destaques[a.i]);
    // desfeito: o destaque de antes volta, na mesma tela e com a barra onde estava
    mostrarDestaque(a, g.i0, g.j0, false, true);
    const f = a.barras.children[g.j0] && a.barras.children[g.j0].firstChild;
    const x = f && f.getAnimations ? f.getAnimations()[0] : null;
    if (x && g.barra != null) x.currentTime = g.barra;
  });
}

function pausar(a, sim) {
  a.pausado = sim;
  a.raiz.classList.toggle('pausado', sim || a.oculto);
  const b = a.raiz.querySelector('.st-pausa');
  b.setAttribute('aria-label', sim ? 'Continuar' : 'Pausar');
  b.innerHTML = sim
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="cheio" d="M8 5.5v13l10.5-6.5z"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>';
}

async function agir(a, acao) {
  if (!acao) return;
  fechar(false);
  if (acao.tipo === 'praticar') await a.ctx.praticar(acao);
}

function ligar(a) {
  a.raiz.querySelector('.st-fechar').addEventListener('click', () => fechar());
  a.raiz.querySelector('.st-fundo').addEventListener('click', () => fechar());
  a.raiz.querySelector('.st-pausa').addEventListener('click', () => pausar(a, !a.pausado));
  a.raiz.querySelector('.st-lado-ant').addEventListener('click', () => voltar(a));
  a.raiz.querySelector('.st-lado-prox').addEventListener('click', () => avancar(a));
  a.redimensionar = () => caber(a);
  window.addEventListener('resize', a.redimensionar);

  // toque: curto avança/volta pelo lado; segurar pausa; arrastar para baixo fecha; para o lado troca de destaque
  let toque = null;
  a.palco.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || ev.target.closest('button, a')) return;
    toque = { x: ev.clientX, y: ev.clientY, t: performance.now(), id: ev.pointerId, dy: 0, segurou: false, rastro: [] };
    toque.timer = setTimeout(() => {
      if (!toque) return;
      toque.segurou = true;
      a.raiz.classList.add('segurando');
    }, 220);
  });
  a.palco.addEventListener('pointermove', (ev) => {
    if (!toque || ev.pointerId !== toque.id) return;
    const dx = ev.clientX - toque.x;
    const dy = ev.clientY - toque.y;
    if (!toque.arrastando && !toque.giro && Math.max(Math.abs(dx), dy) > 10) {
      clearTimeout(toque.timer);
      a.palco.setPointerCapture(ev.pointerId);
      a.raiz.classList.add('arrastando', 'segurando');
      if (dy > Math.abs(dx)) toque.arrastando = true;
      else toque.giro = comecarGiro(a, toque, dx);
    }
    if (toque.giro) {
      toque.rastro.push({ x: ev.clientX, t: performance.now() });
      if (toque.rastro.length > 6) toque.rastro.shift();
      moverGiro(a, toque.giro, dx);
      return;
    }
    if (toque.arrastando) {
      toque.dy = Math.max(0, dy);
      a.palco.style.transform = `translateY(${toque.dy}px) scale(${1 - Math.min(toque.dy, 300) / 3000})`;
      a.raiz.style.setProperty('--st-fundo', String(1 - Math.min(toque.dy, 300) / 400));
    }
  });
  const soltar = (ev) => {
    if (!toque || ev.pointerId !== toque.id) return;
    const t = toque;
    toque = null;
    clearTimeout(t.timer);
    a.raiz.classList.remove('segurando', 'arrastando');
    if (t.giro) {
      // velocidade dos últimos ~100 ms (px/ms)
      const r = t.rastro.filter((p) => performance.now() - p.t < 100);
      const vel = r.length > 1 ? (r[r.length - 1].x - r[0].x) / Math.max(1, r[r.length - 1].t - r[0].t) : 0;
      return soltarGiro(a, t.giro, vel, ev.type === 'pointercancel');
    }
    if (t.arrastando) {
      const vel = t.dy / Math.max(1, performance.now() - t.t);
      if (t.dy > 110 || vel > 0.6) return fechar();
      a.palco.style.transform = '';
      a.raiz.style.removeProperty('--st-fundo');
      return;
    }
    if (t.segurou || ev.type === 'pointercancel') return;
    const r = a.palco.getBoundingClientRect();
    if (ev.clientX - r.left < r.width * 0.3) voltar(a);
    else avancar(a);
  };
  a.palco.addEventListener('pointerup', soltar);
  a.palco.addEventListener('pointercancel', soltar);

  a.teclas = (ev) => {
    if (aberto !== a) return;
    const emBotao = !!(ev.target.closest && ev.target.closest('button'));
    if (ev.key === 'Escape') {
      ev.preventDefault();
      fechar();
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      avancar(a);
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      voltar(a);
    } else if (ev.key === ' ' && !emBotao) {
      ev.preventDefault();
      pausar(a, !a.pausado);
    } else if (ev.key === 'Tab') {
      const foco = [...a.raiz.querySelectorAll('button:not([disabled]), a[href]')].filter((x) => x.offsetParent);
      if (!foco.length) return;
      const [pri, ult] = [foco[0], foco[foco.length - 1]];
      if (ev.shiftKey && (document.activeElement === pri || document.activeElement === a.palco)) {
        ev.preventDefault();
        ult.focus();
      } else if (!ev.shiftKey && document.activeElement === ult) {
        ev.preventDefault();
        pri.focus();
      }
    }
  };
  document.addEventListener('keydown', a.teclas, true);
  a.visib = () => {
    a.oculto = document.hidden;
    a.raiz.classList.toggle('pausado', a.pausado || a.oculto);
  };
  document.addEventListener('visibilitychange', a.visib);
}

// ---------------------------------------------------------------------------
// Página Dicas: os círculos e as mesmas dicas em texto corrido
// ---------------------------------------------------------------------------
const htmlCirculo = (d, i, vistos) =>
  `<button type="button" class="dq${vistos[d.slug] === d.versao ? ' visto' : ''}" data-dica="${esc(d.slug)}" data-i="${i}"
    aria-label="${esc(d.titulo)}"><span class="dq-aro">${htmlCapa(d)}</span><span class="dq-rot">${esc(d.rotulo)}</span></button>`;

export function htmlCirculos(destaques) {
  const vistos = lerVistos();
  return `<ul class="dq-lista">${destaques.map((d, i) => `<li>${htmlCirculo(d, i, vistos)}</li>`).join('')}</ul>`;
}

function htmlTexto(d, s) {
  const lista = (itens) =>
    `<ol start="${itens[0].pos}">${itens.map((t) => `<li>${esc(t.nome)}: ${fmt1(t.media)} por prova (caiu em ${t.provas} de 10 provas)</li>`).join('')}</ol>`;
  if (s.tipo === 'rx-capa') {
    return `<p>Média de questões por prova, no formato atual de 10 questões, nas provas de ${s.ini} a ${s.fim}. Até 2023 a
      prova tinha 15 questões: em cada ano, contamos a parte de cada tema numa prova de 10 e tiramos a média dos anos.</p>`;
  }
  if (s.tipo === 'rx-prova') {
    return `<h3>${esc(s.nome)}</h3><p>Os ${s.k} primeiros temas somam, em média, ${fmt1(s.somaK)} das 10 questões.</p>${lista(s.itens)}`;
  }
  if (s.tipo === 'rx-resto') return `<p>Os outros temas somam ${fmt1(s.soma)} das 10 questões:</p>${lista(s.itens)}`;
  if (s.tipo === 'livros') {
    return `<h3>${esc(s.titulo)}</h3><ul>${s.livros
      .map((l) => `<li><strong>${esc(l.autor)}</strong>, <em>${esc(l.titulo)}</em>${l.base ? ': livro-base' : l.nota ? `: ${esc(l.nota)}` : ''}</li>`)
      .join('')}</ul>`;
  }
  if (s.tipo === 'dt-lista') {
    // a data escrita por extenso no começo de cada linha; o texto já vem escapado do gerador
    const quando = (t) => {
      const d = t.faixa || (t.topo === 'até' ? `até ${t.dia} ${t.mes}` : `${t.dia} ${t.mes}`);
      return [d, t.hora].filter(Boolean).map(esc).join(', ');
    };
    return `<h3>${esc(s.titulo)}</h3>${s.sub ? `<p>${s.sub}</p>` : ''}<ul>${s.itens
      .map((t) => `<li><b>${quando(t)}</b>: ${t.texto}</li>`)
      .join('')}</ul>`;
  }
  if (s.tipo === 'lv-lista') {
    // referência já escapada pelo gerador (negrito no título)
    return `<h3>${esc(s.nome)}: livros do edital${s.parte ? ` (parte ${esc(s.parte)})` : ''}</h3><ul>${s.livros
      .map((l) => `<li>${l.base ? '<b>Comece por este:</b> ' : ''}${l.ref}</li>`)
      .join('')}</ul>`;
  }
  if (s.tipo === 'lv-temas') {
    return `<h3>${esc(s.nome)}: ${esc(s.titulo.toLowerCase())}</h3><ol>${s.itens
      .map(
        (t) => `<li><b>${esc(t.nome)}</b> (${t.media ? `${fmt1(t.media)} por prova` : 'não caiu'}): ${
          t.grupos.map((g) => (g.livro ? `${esc(g.livro)}, ${esc(g.caps)}` : esc(g.nota))).join('; ') || '—'
        }</li>`
      )
      .join('')}</ol>${s.nota ? `<p>${s.nota}</p>` : ''}`;
  }
  if (s.tipo === 'abertura') return s.html;
  if (s.tipo === 'texto') return s.html;
  return '';
}

export async function viewDicas(ctx, dados, abrirSlug) {
  const { app } = ctx;
  await carregarCss();
  const ds = dados.destaques;
  const vistos = lerVistos();
  // só aparece quando o aparelho pede movimento reduzido: é o único caso em que há algo a ligar
  const aviso = APARELHO_REDUZ
    ? `<aside class="card dq-mov" aria-label="Animações">
        <p>Seu aparelho pede menos movimento, então o giro entre destaques e o raio-X ficam desligados.</p>
        <label class="dq-mov-chave"><input type="checkbox" id="dq-mov"${lerMovimentoPleno() ? ' checked' : ''}> Ativar as animações completas</label>
      </aside>`
    : '';
  // um cartão por destaque: o círculo abre as telas; "Ler em texto" mostra o mesmo conteúdo sem tempo correndo
  app.innerHTML = `
    <section class="hero hero-sm">
      <h1 class="page-title">Dicas</h1>
      <p class="lead">Toque num círculo para ver as telas, ou leia tudo em texto.</p>
    </section>
    ${aviso}
    <div class="dq-cartoes">${ds
      .map(
        (d, i) => `<article class="card dq-item" id="dica-${esc(d.slug)}" aria-labelledby="dq-t-${i}">
        <div class="dq-item-cab">${htmlCirculo(d, i, vistos)}
          <div class="dq-item-txt"><h2 id="dq-t-${i}">${esc(d.titulo)}</h2>${d.descricao ? `<p>${esc(d.descricao)}</p>` : ''}</div>
        </div>
        <details class="dq-texto"><summary>Ler em texto</summary>
          ${d.slides.map((s) => htmlTexto(d, s)).filter(Boolean).map((h) => `<div class="dq-tela">${h}</div>`).join('')}</details>
      </article>`
      )
      .join('')}</div>`;
  const chave = app.querySelector('#dq-mov');
  if (chave) chave.addEventListener('change', () => definirMovimentoPleno(chave.checked));
  app.querySelector('.dq-cartoes').addEventListener('click', (ev) => {
    const b = ev.target.closest('.dq');
    if (b) abrir(ctx, ds, Number(b.dataset.i), b);
  });
  if (abrirSlug) {
    const i = ds.findIndex((d) => d.slug === abrirSlug);
    if (i >= 0) abrir(ctx, ds, i, app.querySelector(`.dq[data-i="${i}"]`));
  }
}
