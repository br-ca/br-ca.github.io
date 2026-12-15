// Busca no banco inteiro (todas as provas e anos): palavras ou expressões no enunciado e nos itens,
// com filtro de prova, tema/subtema e "só inéditas"; o resultado vira um simulado. Este arquivo só é
// baixado quando alguém abre a busca. O índice (texto sem acentos de cada questão) é montado aos
// pedaços, devolvendo a vez ao navegador a cada ~50 ms, para a página não travar.

const POR_PAGINA = 30;
// escolhas mantidas enquanto a página fica aberta
const estado = { mat: '', tema: '', ineditas: false, n: 10, crono: false };
const indice = new Map(); // id -> texto normalizado (enunciado + itens)

const ENTIDADES = { lt: '<', gt: '>', amp: '&', nbsp: ' ', ensp: ' ', emsp: ' ', quot: '"' };
const RE_TRACO = /[‐-―−\-_/]/;

/** Texto corrido de um trecho de HTML da questão (as fórmulas ficam como o código do TeX). */
function textoPlano(html) {
  return String(html || '')
    .replace(/<br\s*\/?>|<\/(p|li|td|div)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(\w+);/g, (m, e) => (e in ENTIDADES ? ENTIDADES[e] : m))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Minúsculo, sem acentos, traços e barras como espaço, espaços repetidos juntos; com o mapa da posição de
 * cada letra no texto original (para destacar o trecho encontrado).
 */
function normalizar(s, comMapa = false) {
  let out = '';
  const mapa = comMapa ? [] : null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const code = s.charCodeAt(i);
    let n;
    if (RE_TRACO.test(c) || code <= 32) n = ' ';
    else if (code < 128) n = code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : c;
    else n = c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    for (const ch of n) {
      if (ch === ' ' && (out.length === 0 || out[out.length - 1] === ' ')) continue;
      out += ch;
      if (mapa) mapa.push(i);
    }
  }
  return comMapa ? { out, mapa } : out;
}

/** Termos da busca: "expressões entre aspas" e palavras soltas; palavras com traço (IS-LM) valem como expressão. */
function termos(busca) {
  const lista = [];
  const re = /"([^"]+)"|(\S+)/g;
  let m;
  while ((m = re.exec(busca))) {
    const t = normalizar(m[1] || m[2]).trim();
    if (t) lista.push(t);
  }
  return [...new Set(lista)];
}

// devolve a vez ao navegador (scheduler.yield onde existe; setTimeout nos outros)
const ceder = () =>
  globalThis.scheduler && typeof scheduler.yield === 'function' ? scheduler.yield() : new Promise((ok) => setTimeout(ok, 0));

async function indexar(qs) {
  let limite = performance.now() + 50;
  for (const q of qs) {
    if (indice.has(q.id)) continue;
    indice.set(q.id, ' ' + normalizar(textoPlano(q.e) + ' ' + (q.i || []).map(textoPlano).join(' ')) + ' ');
    if (performance.now() > limite) {
      await ceder();
      limite = performance.now() + 50;
    }
  }
}

function contar(txt, t) {
  let n = 0;
  for (let p = txt.indexOf(t); p >= 0; p = txt.indexOf(t, p + t.length)) n++;
  return n;
}

/** Trecho em volta do primeiro termo encontrado, com os termos destacados. */
function trecho(N, q, ts) {
  const plano = textoPlano(q.e) + ' ' + (q.i || []).map((x, k) => `(${k}) ${textoPlano(x)}`).join(' ');
  const { out, mapa } = normalizar(plano, true);
  const achados = [];
  for (const t of ts) {
    for (let p = out.indexOf(t); p >= 0; p = out.indexOf(t, p + t.length)) {
      achados.push([mapa[p], mapa[p + t.length - 1] + 1]);
    }
  }
  if (!achados.length) return N.esc(plano.slice(0, 220)) + (plano.length > 220 ? '…' : '');
  achados.sort((a, b) => a[0] - b[0]);
  const ini = Math.max(0, achados[0][0] - 90);
  const fim = Math.min(plano.length, ini + 260);
  let html = ini > 0 ? '…' : '';
  let pos = ini;
  for (const [a, b] of achados) {
    if (a < pos || b > fim) continue;
    html += N.esc(plano.slice(pos, a)) + '<mark>' + N.esc(plano.slice(a, b)) + '</mark>';
    pos = b;
  }
  return html + N.esc(plano.slice(pos, fim)) + (fim < plano.length ? '…' : '');
}

export async function viewBusca(ctx, texto) {
  const { app, E, N } = ctx;
  const mats = E.manifest.materias;
  if (estado.mat && !mats.some((m) => m.id === estado.mat)) estado.mat = '';
  app.innerHTML = `
    <section class="inicio-topo">
      <h1 class="page-title">Buscar no banco</h1>
      <p class="lead-sm">Ache as questões de um assunto em todas as provas e anos e faça um simulado só com elas.</p>
    </section>
    <form class="card busca-form" id="b-form" role="search">
      <label class="rotulo" for="b-q">Palavras ou expressão</label>
      <div class="busca-linha">
        <input type="search" id="b-q" value="${N.esc(texto)}" placeholder="Ex.: Slutsky, IS-LM, verossimilhança" autocomplete="off"
          enterkeyhint="search" aria-describedby="b-dica">
        <button type="submit" class="btn">Buscar</button>
      </div>
      <p class="nota-anos" id="b-dica">Todas as palavras precisam aparecer. Use aspas para a expressão exata, como "efeito renda". Acentos e maiúsculas não importam.</p>
      <div class="busca-filtros">
        <label class="sr-only" for="b-mat">Prova</label>
        <select id="b-mat"><option value="">Todas as provas</option>${mats.map((m) => `<option value="${m.id}">${N.esc(m.nome)}</option>`).join('')}</select>
        <label class="sr-only" for="b-tema">Tema</label>
        <select id="b-tema"></select>
        <label class="opcao"><input type="checkbox" id="b-ineditas"> Só inéditas para você</label>
      </div>
    </form>
    <div class="busca-res-cab">
      <p class="busca-status" id="b-status" role="status"></p>
      <div class="busca-mats" id="b-mats"></div>
    </div>
    <div class="card busca-simular" id="b-simular" hidden></div>
    <ol class="busca-lista" id="b-lista"></ol>
    <div class="busca-mais"><button type="button" class="btn btn-sec" id="b-mais" hidden>Mostrar mais</button></div>
  `;

  const elQ = document.getElementById('b-q');
  const elMat = document.getElementById('b-mat');
  const elTema = document.getElementById('b-tema');
  const elIned = document.getElementById('b-ineditas');
  const elStatus = document.getElementById('b-status');
  const elMats = document.getElementById('b-mats');
  const elSim = document.getElementById('b-simular');
  const elLista = document.getElementById('b-lista');
  const elMais = document.getElementById('b-mais');
  elMat.value = estado.mat;
  elIned.checked = estado.ineditas;

  let achadas = [];
  let mostradas = 0;
  let vez = 0; // só a busca mais recente desenha
  const vistos = N.questoesVistas(N.lerHistorico());

  function desenharTemas() {
    const info = mats.find((m) => m.id === estado.mat);
    elTema.disabled = !info;
    if (!info) {
      elTema.innerHTML = '<option value="">Todos os temas</option>';
      estado.tema = '';
      return;
    }
    elTema.innerHTML =
      '<option value="">Todos os temas</option>' +
      info.temas
        .map((t) => {
          const subs = ctx.subtemasDe(t);
          return `<option value="t:${N.esc(t.c)}">${N.esc(t.nome)}</option>${subs
            .map((s) => `<option value="s:${N.esc(s.c)}"> ${N.esc(ctx.nomeSub(info.id, s))}</option>`)
            .join('')}`;
        })
        .join('');
    if (![...elTema.options].some((o) => o.value === estado.tema)) estado.tema = '';
    elTema.value = estado.tema;
  }

  function passaFiltros(q) {
    if (estado.mat && q.m !== estado.mat) return false;
    if (estado.tema.startsWith('t:') && q.tc !== estado.tema.slice(2)) return false;
    if (estado.tema.startsWith('s:') && q.ts !== estado.tema.slice(2)) return false;
    if (estado.ineditas && vistos[q.id]) return false;
    return true;
  }

  function htmlItem(q, ts) {
    const info = mats.find((m) => m.id === q.m);
    const tema = ctx.nomeTema(q);
    const v = vistos[q.id];
    const id = N.esc(q.id);
    return `<li class="br-item" data-id="${id}">
      <div class="br-cab"><span class="br-tit">${N.esc(info ? info.nome : q.m)} · ANPEC ${q.a} · questão ${q.n}</span>
        <span class="br-tag${v ? '' : ' br-inedita'}">${v ? `feita ${v.n}×` : 'inédita'}</span></div>
      <p class="br-meta">${tema ? N.esc(tema) + ' · ' : ''}${q.t === 'A' ? 'V/F' : 'numérica'}</p>
      <p class="br-trecho">${trecho(N, q, ts)}</p>
      <div class="br-acoes"><button type="button" class="link-btn" data-ver="${id}" aria-expanded="false">Ver a questão</button>
        ${ctx.htmlBotaoCaderno(q.id)}</div>
      <div class="br-questao" hidden></div>
    </li>`;
  }

  function mostrarMais(ts) {
    const novas = achadas.slice(mostradas, mostradas + POR_PAGINA);
    const tmp = document.createElement('template');
    tmp.innerHTML = novas.map((q) => htmlItem(q, ts)).join('');
    ctx.ligarBotoesCaderno(tmp.content);
    elLista.append(tmp.content);
    mostradas += novas.length;
    elMais.hidden = mostradas >= achadas.length;
    elMais.textContent = `Mostrar mais (${N.fmtInt(achadas.length - mostradas)} restantes)`;
  }

  function desenharSimular() {
    // o simulado é de uma prova só: com várias, a pessoa escolhe qual
    const porMat = {};
    for (const q of achadas) porMat[q.m] = (porMat[q.m] || 0) + 1;
    const lista = Object.keys(porMat);
    elMats.innerHTML =
      !estado.mat && lista.length > 1
        ? lista
          .map((m) => `<button type="button" class="chip-filtro" data-mat="${m}">${N.esc(N.MATERIAS[m])} <span class="filtro-n">${porMat[m]}</span></button>`)
          .join('')
        : '';
    if (!achadas.length || lista.length !== 1) {
      elSim.hidden = !achadas.length;
      elSim.innerHTML = achadas.length ? '<p class="mudo">Para fazer um simulado com estas questões, escolha uma prova acima.</p>' : '';
      return;
    }
    const mat = lista[0];
    const total = achadas.length;
    const opcoes = [5, 10, 15, 20].filter((x) => x < total);
    const n = Math.min(estado.n, total);
    elSim.hidden = false;
    elSim.innerHTML = `<div class="bs-txt"><strong>Simulado de ${N.esc(N.MATERIAS[mat])} com estas questões</strong>
        <span class="mudo">${total > 20 ? 'Sorteadas entre as encontradas, primeiro as inéditas.' : 'Na ordem do edital.'}</span></div>
      <div class="bs-acoes">
        <label class="sr-only" for="b-n">Quantas questões</label>
        <select id="b-n">${opcoes.map((x) => `<option value="${x}" ${x === n ? 'selected' : ''}>${x} questões</option>`).join('')}
          <option value="${Math.min(total, 40)}" ${n === total || !opcoes.includes(n) ? 'selected' : ''}>${total <= 40 ? `todas (${total})` : '40 questões'}</option></select>
        <label class="opcao"><input type="checkbox" id="b-crono" ${estado.crono ? 'checked' : ''}> Tempo oficial</label>
        <button type="button" class="btn" id="b-comecar">Começar</button>
      </div>`;
    document.getElementById('b-n').addEventListener('change', (ev) => (estado.n = Number(ev.target.value)));
    document.getElementById('b-crono').addEventListener('change', (ev) => (estado.crono = ev.target.checked));
    document.getElementById('b-comecar').addEventListener('click', () => {
      const nq = Number(document.getElementById('b-n').value);
      const busca = elQ.value.trim();
      ctx.comecarSimulado({ ...ctx.configPadrao(mat), n: nq, cronometro: estado.crono, origem: 'busca', busca }, achadas);
    });
  }

  async function buscar() {
    const minha = ++vez;
    const txt = elQ.value.trim();
    history.replaceState(null, '', '#/busca' + (txt ? '/' + encodeURIComponent(txt) : ''));
    const ts = termos(txt).filter((t) => t.length >= 2);
    elLista.innerHTML = '';
    elMais.hidden = true;
    achadas = [];
    mostradas = 0;
    if (!ts.length) {
      elStatus.textContent = txt ? 'Digite palavras com ao menos duas letras.' : '';
      elMats.innerHTML = '';
      elSim.hidden = true;
      return;
    }
    const alvo = estado.mat ? mats.filter((m) => m.id === estado.mat) : mats;
    const faltam = alvo.filter((m) => !E.bancos[m.id]);
    if (faltam.length) elStatus.textContent = `Carregando o banco de questões (${faltam.length === 1 ? 'uma prova' : `${faltam.length} provas`})…`;
    try {
      await Promise.all(alvo.map((m) => ctx.carregarBanco(m.id)));
    } catch {
      if (minha === vez) elStatus.textContent = 'Não foi possível carregar o banco. Confira a conexão e tente de novo.';
      return;
    }
    if (minha !== vez) return;
    const qs = alvo.flatMap((m) => E.bancos[m.id]);
    if (qs.some((q) => !indice.has(q.id))) {
      elStatus.textContent = 'Preparando a busca…';
      await indexar(qs);
      if (minha !== vez) return;
    }
    const pontos = new Map();
    for (const q of qs) {
      if (!passaFiltros(q)) continue;
      const t = indice.get(q.id);
      let p = 0;
      for (const termo of ts) {
        const c = contar(t, termo);
        if (!c) {
          p = 0;
          break;
        }
        p += c;
      }
      if (p) pontos.set(q, p);
    }
    achadas = [...pontos.keys()].sort((a, b) => pontos.get(b) - pontos.get(a) || b.a - a.a || a.n - b.n);
    const filtrado = estado.mat || estado.tema || estado.ineditas;
    elStatus.textContent = achadas.length
      ? `${N.fmtInt(achadas.length)} ${achadas.length === 1 ? 'questão encontrada' : 'questões encontradas'}${filtrado ? ' com esses filtros' : ''}.`
      : `Nenhuma questão encontrada${filtrado ? ' com esses filtros' : ''}. Tente outra palavra${filtrado ? ' ou tire um filtro' : ''}.`;
    desenharSimular();
    mostrarMais(ts);
  }

  let espera = null;
  const buscarLogo = () => {
    clearTimeout(espera);
    espera = setTimeout(buscar, 250);
  };
  document.getElementById('b-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    clearTimeout(espera);
    buscar();
  });
  elQ.addEventListener('input', buscarLogo);
  elMat.addEventListener('change', () => {
    estado.mat = elMat.value;
    estado.tema = '';
    desenharTemas();
    buscar();
  });
  elTema.addEventListener('change', () => {
    estado.tema = elTema.value;
    buscar();
  });
  elIned.addEventListener('change', () => {
    estado.ineditas = elIned.checked;
    buscar();
  });
  elMats.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-mat]');
    if (!b) return;
    estado.mat = elMat.value = b.dataset.mat;
    desenharTemas();
    buscar();
  });
  elMais.addEventListener('click', () => mostrarMais(termos(elQ.value.trim()).filter((t) => t.length >= 2)));
  // ver a questão inteira (com as fórmulas) e, se quiser, o gabarito
  elLista.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ver]');
    if (b) {
      const li = b.closest('.br-item');
      const box = li.querySelector('.br-questao');
      const abrir = box.hidden;
      if (abrir && !box.innerHTML) {
        const q = E.porId[b.dataset.ver];
        const gab = q.t === 'A' ? q.g.split('').map((g, k) => `${k}: ${g === 'A' ? 'anulado' : g}`).join(' · ') : q.g;
        box.innerHTML = `<div class="q-enun">${q.e}</div>${
          q.t === 'A'
            ? `<ol class="itens">${q.i.map((it, k) => `<li class="item">${ctx.rotuloItem(k)}<div class="item-txt">${it}</div></li>`).join('')}</ol>`
            : ''
        }<p class="br-gab"><button type="button" class="link-btn" data-gab aria-expanded="false">Mostrar o gabarito</button>
          <span class="br-gab-txt" hidden>Gabarito: <strong>${N.esc(gab)}</strong></span></p>`;
        ctx.renderTex(box);
      }
      box.hidden = !abrir;
      b.setAttribute('aria-expanded', String(abrir));
      b.textContent = abrir ? 'Esconder a questão' : 'Ver a questão';
      return;
    }
    const g = ev.target.closest('[data-gab]');
    if (g) {
      const txt = g.nextElementSibling;
      txt.hidden = !txt.hidden;
      g.setAttribute('aria-expanded', String(!txt.hidden));
      g.textContent = txt.hidden ? 'Mostrar o gabarito' : 'Esconder o gabarito';
    }
  });

  desenharTemas();
  if (texto) buscar();
  else elQ.focus();
}
