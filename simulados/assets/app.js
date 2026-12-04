// Simulados ANPEC — interface (rotas por hash, configuração, prova, correção, histórico).
import * as N from './nucleo.js';
import { Nuvem } from './nuvem.js';
import { gerarImagemStories, baixarBlob, compartilharBlob, imprimirComoPdf } from './exportar.js?v=20261203e';
import { brCode, qrSvg } from './pix.js';
import * as C from './caderno.js?v=20261203e';

const CFG = window.SIMULADOS_CONFIG || {};
const REF = CFG.referencia || {};
const MIN_POR_Q = CFG.minutosPorQuestao || 9;
const N_PADRAO = CFG.questoesPadrao || 10;
const URL_APP = (CFG.appUrl || location.origin + location.pathname).replace(/^https?:\/\//, '').replace(/\/$/, '');
const app = document.getElementById('app');

const E = {
  manifest: null,
  bancos: {},
  porId: {},
  temas: {}, // materia -> {codigo: nome}
  nuvem: new Nuvem(null),
  usuario: null,
  prefs: N.lerPrefs(),
  timer: null,
  vigia: null, // ouvinte de 'storage' da prova aberta
};

const KATEX_MACROS = {
  '\\sen': '\\operatorname{sen}',
  '\\tg': '\\operatorname{tg}',
  '\\cotg': '\\operatorname{cotg}',
  '\\cossec': '\\operatorname{cossec}',
  '\\arctg': '\\operatorname{arctg}',
  '\\arcsen': '\\operatorname{arcsen}',
  '\\senh': '\\operatorname{senh}',
};

iniciar();

// ===========================================================================
// Inicialização
// ===========================================================================
async function iniciar() {
  ligarCabecalho();
  try {
    E.manifest = await buscarJSON('data/manifest.json', true);
  } catch (e) {
    app.innerHTML = `<div class="aviso aviso-erro"><strong>Não foi possível carregar o banco de questões.</strong>
      <p>${N.esc(e.message)}. Se você abriu o arquivo direto do disco, sirva a pasta com um servidor local (veja o README).</p></div>`;
    return;
  }
  for (const m of E.manifest.materias) {
    E.temas[m.id] = Object.fromEntries(m.temas.map((t) => [t.c, t.nome]));
  }
  tratarErroDeLogin();
  window.addEventListener('hashchange', rotear);
  montarFaixaApoio();
  rotear();

  E.nuvem = await Nuvem.criar(CFG.supabase);
  if (E.nuvem.ativa) {
    if (loginAtivo()) {
      document.getElementById('btn-conta').hidden = false;
      E.nuvem.aoMudarSessao((u) => aoMudarUsuario(u));
      aoMudarUsuario(await E.nuvem.usuario());
      limparCodigoDaUrl();
    }
    reenviarPendentes();
    // a página de resultado aberta direto (recarregada) foi desenhada antes da conexão: redesenha com as médias
    if (/^#\/?resultado\//.test(location.hash)) rotear();
  }
}

/** Login por e-mail ligado? Precisa do Supabase e de supabase.login = true em config.js. */
function loginAtivo() {
  return !!(E.nuvem && E.nuvem.ativa && CFG.supabase && CFG.supabase.login === true);
}

async function buscarJSON(url, revalidar = false) {
  const r = await fetch(url, revalidar ? { cache: 'no-cache' } : {});
  if (!r.ok) throw new Error(`HTTP ${r.status} ao buscar ${url}`);
  return r.json();
}

async function carregarBanco(mat) {
  if (E.bancos[mat]) return E.bancos[mat];
  const info = E.manifest.materias.find((m) => m.id === mat);
  if (!info) throw new Error('Matéria desconhecida: ' + mat);
  const qs = await buscarJSON('data/' + info.arquivo);
  E.bancos[mat] = qs;
  for (const q of qs) E.porId[q.id] = q;
  recorrigirHistorico(mat);
  return qs;
}

/**
 * Se um gabarito foi corrigido depois da entrega, recalcula a nota dos simulados desta prova
 * (as respostas marcadas ficam guardadas em cada simulado) e anota a nota antiga.
 */
function recorrigirHistorico(mat) {
  const hist = N.lerHistorico();
  let alterou = false;
  for (const t of hist.tentativas) {
    if (t.materia !== mat) continue;
    const novo = N.recorrigirTentativa(t, E.porId);
    if (!novo) continue;
    const antigas = Object.fromEntries(t.resultado.det.map((d) => [d.id, d]));
    const questoes = novo.det
      .filter((d) => antigas[d.id] && (antigas[d.id].marcas !== d.marcas || Math.abs(antigas[d.id].rq - d.rq) > 1e-9))
      .map((d) => d.id);
    t.recorrigida = {
      em: Date.now(),
      rp10Original: t.recorrigida ? t.recorrigida.rp10Original : t.resultado.rp10,
      questoes: [...new Set([...((t.recorrigida && t.recorrigida.questoes) || []), ...questoes])],
    };
    t.resultado = novo;
    t.atualizada = Date.now();
    alterou = true;
  }
  if (alterou) {
    N.gravarHistorico(hist);
    sincronizar();
  }
}

// cor da barra do navegador no celular acompanha o fundo da página
function corDaBarra(escuro) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = escuro ? '#11151d' : '#f5f7fa';
}

function ligarCabecalho() {
  const tema = document.getElementById('theme-toggle');
  tema.addEventListener('click', () => {
    // troca instantânea: sem transições, a página não passa por cores misturadas no meio da troca
    const raiz = document.documentElement;
    raiz.classList.add('sem-transicao');
    const escuro = document.body.classList.toggle('dark');
    corDaBarra(escuro);
    void raiz.offsetWidth;
    requestAnimationFrame(() => raiz.classList.remove('sem-transicao'));
    localStorage.setItem('site_theme', escuro ? 'dark' : 'light');
  });
  document.getElementById('btn-conta').addEventListener('click', abrirConta);
  // o "pular para o conteúdo" não pode mudar o hash (as rotas usam #/...)
  const pular = document.querySelector('.skip-link');
  if (pular) {
    pular.addEventListener('click', (ev) => {
      ev.preventDefault();
      app.focus();
    });
  }
}

function marcarNav(rota) {
  document.querySelectorAll('.nav-link[data-rota]').forEach((a) => {
    a.classList.toggle('active', a.dataset.rota === rota);
  });
}

// ===========================================================================
// Rotas
// ===========================================================================
/** Reinicia a animação curta de entrada do conteúdo (CSS .site-main.entra) a cada troca de página. */
function animarEntrada() {
  const app = document.getElementById('app');
  if (!app) return;
  app.classList.remove('entra');
  void app.offsetWidth;
  app.classList.add('entra');
}

function rotear() {
  pararTimer();
  pararVigia();
  fecharModal();
  const h = location.hash.replace(/^#\/?/, '');
  if (/^(error|access_token)=/.test(h)) {
    history.replaceState(null, '', location.pathname + location.search + '#/');
    return rotear();
  }
  const [rota, arg] = h.split('/');
  marcarNav(rota === 'prova' || rota === 'resultado' ? 'inicio' : rota || 'inicio');
  app.dataset.rota = rota || 'inicio';
  mostrarFaixaApoio(rota !== 'apoiar');
  window.scrollTo(0, 0);
  animarEntrada();
  switch (rota || '') {
    case '':
      return viewInicio();
    case 'prova':
      return viewProva();
    case 'resultado':
      return viewResultado(decodeURIComponent(arg || ''));
    case 'caderno':
      return viewCaderno();
    case 'historico':
      return viewHistorico();
    case 'apoiar':
      return viewApoiar();
    default:
      location.hash = '#/';
  }
}

// ===========================================================================
// KaTeX
// ===========================================================================
function renderTex(raiz) {
  if (!window.katex) {
    window.addEventListener('load', () => renderTex(raiz), { once: true });
    return;
  }
  raiz.querySelectorAll('.tex:not([data-ok])').forEach((el) => {
    const fonte = el.textContent;
    try {
      window.katex.render(fonte, el, {
        displayMode: el.classList.contains('tex-d'),
        throwOnError: false,
        strict: 'ignore',
        trust: false,
        macros: KATEX_MACROS,
      });
    } catch (e) {
      el.classList.add('tex-erro');
      el.title = e.message;
    }
    el.dataset.ok = '1';
  });
}

// ===========================================================================
// Início: configuração do simulado
// ===========================================================================
function anosDaMateria(mat) {
  const info = E.manifest.materias.find((m) => m.id === mat);
  return Object.keys(info.anos).map(Number).sort((a, b) => a - b);
}

function configPadrao(mat = 'MICRO') {
  const anos = anosDaMateria(mat);
  return { materia: mat, temas: [], anoIni: anos[0], anoFim: anos[anos.length - 1], tipos: 'AB', n: N_PADRAO, cronometro: true };
}

function configInicial() {
  const u = E.prefs.ultimaConfig;
  if (u && E.manifest.materias.some((m) => m.id === u.materia)) return { ...configPadrao(u.materia), ...u };
  return configPadrao();
}

/** Questões de uma prova que você já resolveu. */
function progressoDe(m, vistos) {
  const feitas = Object.keys(vistos).filter((id) => id.startsWith(m.id + '_')).length;
  return { feitas, pct: m.total ? Math.min(1, feitas / m.total) : 0 };
}

// cada prova é uma opção com bolinha; os números dela aparecem no rodapé quando é escolhida
function htmlOpcaoMateria(m) {
  return `<button type="button" role="radio" aria-checked="false" class="mat-card" data-mat="${m.id}">
      <span class="mat-bolha" aria-hidden="true"></span><span class="mat-nome">${N.esc(m.nome)}</span>
    </button>`;
}

/** "502 questões no banco, de 1993 a 2027 · 20 já feitas por você" */
function textoMateria(m, vistos) {
  const anos = Object.keys(m.anos).map(Number);
  const { feitas } = progressoDe(m, vistos);
  return `${N.fmtInt(m.total)} questões no banco, de ${Math.min(...anos)} a ${Math.max(...anos)}${
    feitas ? ` · ${N.fmtInt(feitas)} já feita${feitas === 1 ? '' : 's'} por você` : ''
  }`;
}

// Novo simulado em passos: um de cada vez, já com o padrão marcado (dá para começar em qualquer passo).
const PASSOS = [
  { id: 'prova', rotulo: 'Prova' },
  { id: 'temas', rotulo: 'Temas' },
  { id: 'anos', rotulo: 'Anos' },
  { id: 'questoes', rotulo: 'Questões' },
];

function viewInicio() {
  const hist = N.lerHistorico();
  const atual = N.lerJSON(N.CHAVES.atual, null);
  const b = resumoBanco();
  const vistos = N.questoesVistas(hist);
  const cfg = configInicial();
  let passo = 0;

  app.innerHTML = `
    <section class="inicio-topo">
      <h1 class="page-title">Novo simulado</h1>
      <ul class="atrativos">
        ${[
          `${N.fmtInt(b.total)} questões reais da ANPEC, ${b.anoMin}–${b.anoMax}`,
          'Correção pelas regras oficiais',
          'Gratuito e sem login',
          'Progresso salvo no seu navegador',
        ]
          .map((t) => `<li><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>${t}</li>`)
          .join('')}
      </ul>
      <button type="button" class="link-btn" data-tutorial>Primeira vez? Veja como funciona</button>
    </section>
    ${atual ? htmlEmAndamento(atual) : ''}
    <section class="assistente" id="config" aria-label="Montar o simulado">
      <ol class="passos" id="passos">
        ${PASSOS.map((p, k) => `<li><button type="button" class="passo-btn" data-ir="${k}">
            <span class="passo-n" aria-hidden="true">${k + 1}</span><span class="passo-rot">${p.rotulo}</span>
          </button></li>`).join('')}
      </ol>

      <div class="passo" data-passo="0">
        <h2 class="passo-tit" tabindex="-1">Qual prova?</h2>
        <div class="materias" role="radiogroup" aria-label="Prova" id="cfg-materia">
          ${E.manifest.materias.map((m) => htmlOpcaoMateria(m)).join('')}
        </div>
      </div>

      <div class="passo" data-passo="1" hidden>
        <div class="passo-cab"><h2 class="passo-tit" tabindex="-1">Quais temas?</h2>
          <span class="mini-acoes"><button type="button" class="link-btn" data-temas="todos">marcar todos</button>
          <button type="button" class="link-btn" data-temas="nenhum">desmarcar todos</button></span></div>
        <div class="temas" id="cfg-temas"></div>
      </div>

      <div class="passo" data-passo="2" hidden>
        <h2 class="passo-tit" tabindex="-1">De quais anos?</h2>
        <div class="anos">
          <label class="sr-only" for="cfg-ano-ini">Ano inicial</label><select id="cfg-ano-ini"></select><span>a</span>
          <label class="sr-only" for="cfg-ano-fim">Ano final</label><select id="cfg-ano-fim"></select>
        </div>
        <div class="atalhos">
          <button type="button" class="link-btn" data-anos="todos">todos os anos</button>
          <button type="button" class="link-btn" data-anos="2010">desde 2010</button>
          <button type="button" class="link-btn" data-anos="10">últimos 10 anos</button>
        </div>
        <p class="nota-anos" id="cfg-anos-nota"></p>
      </div>

      <div class="passo" data-passo="3" hidden>
        <h2 class="passo-tit" tabindex="-1">Que questões e quanto tempo?</h2>
        <div class="grade-3">
          <fieldset class="campo" id="campo-tipos">
            <legend class="rotulo">Tipos de questão</legend>
            <label class="opcao"><input type="radio" name="tipos" value="AB"> V/F e numéricas</label>
            <label class="opcao"><input type="radio" name="tipos" value="A"> Só V/F (tipo A)</label>
            <label class="opcao"><input type="radio" name="tipos" value="B"> Só numéricas (tipo B)</label>
          </fieldset>
          <div class="campo">
            <label class="rotulo" for="cfg-n">Número de questões</label>
            <select id="cfg-n">${[5, 10, 15, 20].map((n) => `<option value="${n}">${n} questões${n === 10 ? ' (como na prova)' : ''}</option>`).join('')}</select>
          </div>
          <fieldset class="campo">
            <legend class="rotulo">Cronômetro</legend>
            <label class="opcao"><input type="radio" name="crono" value="1"> Tempo oficial <span class="mudo" id="cfg-tempo"></span></label>
            <label class="opcao"><input type="radio" name="crono" value="0"> Sem limite (modo estudo)</label>
          </fieldset>
        </div>
      </div>

      <div class="assist-pe">
        <div class="assist-resumo">
          <span class="assist-conf" id="cfg-conf"></span>
          <span class="resumo-pool" id="cfg-resumo" aria-live="polite">Carregando questões…</span>
        </div>
        <div class="assist-acoes">
          <button type="button" class="btn btn-sec" id="btn-voltar">Voltar</button>
          <button type="button" class="btn" id="btn-comecar" disabled>Começar simulado</button>
          <button type="button" class="btn" id="btn-proximo">Próximo</button>
        </div>
      </div>
    </section>
    ${loginAtivo() && !E.usuario ? '<p class="nota">Quer continuar em outro aparelho? <button type="button" class="link-btn" data-entrar>Entre com seu e-mail</button> para sincronizar o histórico.</p>' : ''}
  `;

  const elMat = document.getElementById('cfg-materia');
  const elTemas = document.getElementById('cfg-temas');
  const elIni = document.getElementById('cfg-ano-ini');
  const elFim = document.getElementById('cfg-ano-fim');
  const elN = document.getElementById('cfg-n');
  const elResumo = document.getElementById('cfg-resumo');
  const elPassos = document.getElementById('passos');
  const btn = document.getElementById('btn-comecar');
  const bVoltar = document.getElementById('btn-voltar');
  const bProx = document.getElementById('btn-proximo');
  const semMovimento = window.matchMedia('(prefers-reduced-motion: reduce)');
  let pool = [];

  const infoMat = () => E.manifest.materias.find((m) => m.id === cfg.materia);

  function irPara(k, focar = true) {
    passo = Math.max(0, Math.min(PASSOS.length - 1, k));
    app.querySelectorAll('.passo').forEach((s) => (s.hidden = Number(s.dataset.passo) !== passo));
    elPassos.querySelectorAll('.passo-btn').forEach((b) => {
      const j = Number(b.dataset.ir);
      b.classList.toggle('atual', j === passo);
      b.classList.toggle('feito', j < passo);
      if (j === passo) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    const ultimo = passo === PASSOS.length - 1;
    bVoltar.hidden = passo === 0;
    bProx.hidden = ultimo;
    btn.textContent = ultimo ? 'Começar simulado' : 'Começar agora';
    btn.classList.toggle('btn-sec', !ultimo);
    atualizarEscolhas(lerTemas());
    if (!focar) return;
    const sec = document.getElementById('config');
    const alto = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 60;
    if (sec.getBoundingClientRect().top < alto) sec.scrollIntoView({ block: 'start', behavior: semMovimento.matches ? 'auto' : 'smooth' });
    const tit = app.querySelector(`.passo[data-passo="${passo}"] .passo-tit`);
    if (tit) tit.focus({ preventScroll: true });
  }

  function desenharMateria() {
    elMat.querySelectorAll('.mat-card').forEach((b) => {
      const on = b.dataset.mat === cfg.materia;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    const info = infoMat();
    elTemas.innerHTML = info.temas
      .map(
        (t) => `<label class="tema"><input type="checkbox" value="${N.esc(t.c)}" ${!cfg.temas.length || cfg.temas.includes(t.c) ? 'checked' : ''}>
          <span class="tema-nome">${N.esc(t.nome)}</span><span class="tema-n">${t.n}</span></label>`
      )
      .join('');
    const anos = anosDaMateria(cfg.materia);
    const opts = anos.map((a) => `<option value="${a}">${a}</option>`).join('');
    elIni.innerHTML = opts;
    elFim.innerHTML = opts;
    cfg.anoIni = Math.max(anos[0], Math.min(cfg.anoIni, anos[anos.length - 1]));
    cfg.anoFim = Math.min(anos[anos.length - 1], Math.max(cfg.anoFim, anos[0]));
    if (cfg.anoIni > cfg.anoFim) [cfg.anoIni, cfg.anoFim] = [anos[0], anos[anos.length - 1]];
    elIni.value = String(nearest(anos, cfg.anoIni));
    elFim.value = String(nearest(anos, cfg.anoFim));
    const notaAnos = motivoInicio(info);
    const elNota = document.getElementById('cfg-anos-nota');
    elNota.textContent = notaAnos;
    elNota.hidden = !notaAnos;
    const soA = info.tipoB === 0;
    document.getElementById('campo-tipos').hidden = soA;
    if (soA) cfg.tipos = 'AB';
    document.querySelectorAll('input[name="tipos"]').forEach((r) => (r.checked = r.value === cfg.tipos));
  }

  function lerTemas() {
    const marcados = [...elTemas.querySelectorAll('input:checked')].map((i) => i.value);
    const todos = elTemas.querySelectorAll('input').length;
    cfg.temas = marcados.length === todos ? [] : marcados;
    return marcados.length;
  }

  // o que está escolhido, nos passos e no rodapé
  function atualizarEscolhas(nTemas) {
    const info = infoMat();
    const total = info.temas.length;
    const tempo = cfg.cronometro ? N.fmtDuracao(cfg.n * MIN_POR_Q * 60) : 'sem limite';
    const tipos = cfg.tipos === 'A' ? 'só V/F' : cfg.tipos === 'B' ? 'só numéricas' : '';
    const elConf = document.getElementById('cfg-conf');
    // no primeiro passo, o rodapé apresenta a prova escolhida; depois, resume o simulado
    if (passo === 0) {
      elConf.innerHTML = `<strong>${N.esc(info.nome)}</strong> · ${textoMateria(info, vistos)}`;
      return;
    }
    elConf.innerHTML = [
      `<strong>${N.esc(info.nome)}</strong>`,
      `${cfg.n} questões`,
      cfg.cronometro ? tempo : 'sem limite de tempo',
      nTemas === total ? 'todos os temas' : `${nTemas} tema${nTemas === 1 ? '' : 's'}`,
      cfg.anoIni === cfg.anoFim ? String(cfg.anoIni) : `${cfg.anoIni}–${cfg.anoFim}`,
      tipos,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  async function atualizarResumo() {
    elN.value = String(cfg.n);
    document.querySelectorAll('input[name="crono"]').forEach((r) => (r.checked = r.value === (cfg.cronometro ? '1' : '0')));
    document.getElementById('cfg-tempo').textContent = `(${N.fmtDuracao(cfg.n * MIN_POR_Q * 60)} para ${cfg.n} questões)`;
    const nTemas = lerTemas();
    atualizarEscolhas(nTemas);
    btn.disabled = true;
    if (!nTemas) {
      elResumo.innerHTML = '<span class="aviso-txt">Marque ao menos um tema.</span>';
      return;
    }
    elResumo.textContent = 'Carregando questões…';
    const mat = cfg.materia;
    const banco = await carregarBanco(mat);
    if (mat !== cfg.materia) return; // trocou de matéria durante o carregamento
    pool = N.filtrarBanco(banco, cfg);
    const vistosAgora = N.questoesVistas(N.lerHistorico());
    const ineditas = pool.filter((q) => !vistosAgora[q.id]).length;
    if (!pool.length) {
      elResumo.innerHTML = '<span class="aviso-txt">Nenhuma questão com essas escolhas. Amplie os anos ou os temas.</span>';
      return;
    }
    let txt = `<strong>${N.fmtInt(pool.length)}</strong> questões atendem às escolhas · <strong>${N.fmtInt(ineditas)}</strong> inéditas para você.`;
    if (pool.length < cfg.n) txt += ` <span class="aviso-txt">O simulado terá ${pool.length} questões.</span>`;
    else if (ineditas < cfg.n) txt += ' Faltam inéditas: entram as que você resolveu há mais tempo.';
    elResumo.innerHTML = txt;
    btn.disabled = false;
  }

  elMat.addEventListener('click', (ev) => {
    const b = ev.target.closest('.mat-card');
    if (!b) return;
    if (b.dataset.mat !== cfg.materia) {
      const anterior = { n: cfg.n, cronometro: cfg.cronometro, tipos: cfg.tipos };
      Object.assign(cfg, configPadrao(b.dataset.mat), anterior);
      desenharMateria();
      atualizarResumo();
    }
  });
  elPassos.addEventListener('click', (ev) => {
    const b = ev.target.closest('.passo-btn');
    if (b) irPara(Number(b.dataset.ir));
  });
  bVoltar.addEventListener('click', () => irPara(passo - 1));
  bProx.addEventListener('click', () => irPara(passo + 1));
  elTemas.addEventListener('change', atualizarResumo);
  document.querySelectorAll('[data-temas]').forEach((b) =>
    b.addEventListener('click', () => {
      const marcar = b.dataset.temas === 'todos';
      elTemas.querySelectorAll('input').forEach((i) => (i.checked = marcar));
      atualizarResumo();
    })
  );
  elIni.addEventListener('change', () => {
    cfg.anoIni = Number(elIni.value);
    if (cfg.anoIni > cfg.anoFim) elFim.value = String((cfg.anoFim = cfg.anoIni));
    atualizarResumo();
  });
  elFim.addEventListener('change', () => {
    cfg.anoFim = Number(elFim.value);
    if (cfg.anoFim < cfg.anoIni) elIni.value = String((cfg.anoIni = cfg.anoFim));
    atualizarResumo();
  });
  document.querySelectorAll('[data-anos]').forEach((b) =>
    b.addEventListener('click', () => {
      const anos = anosDaMateria(cfg.materia);
      const ult = anos[anos.length - 1];
      const v = b.dataset.anos;
      cfg.anoFim = ult;
      cfg.anoIni = v === 'todos' ? anos[0] : v === '2010' ? 2010 : ult - 9;
      elIni.value = String(nearest(anos, cfg.anoIni));
      elFim.value = String(ult);
      cfg.anoIni = Number(elIni.value);
      atualizarResumo();
    })
  );
  elN.addEventListener('change', () => {
    cfg.n = Number(elN.value);
    atualizarResumo();
  });
  document.querySelectorAll('input[name="tipos"]').forEach((r) =>
    r.addEventListener('change', () => {
      cfg.tipos = r.value;
      atualizarResumo();
    })
  );
  document.querySelectorAll('input[name="crono"]').forEach((r) =>
    r.addEventListener('change', () => {
      cfg.cronometro = r.value === '1';
      atualizarResumo();
    })
  );
  btn.addEventListener('click', () => comecarSimulado(cfg, pool));
  ligarEmAndamento();
  ligarBotoesEntrar();
  ligarBotoesTutorial();
  desenharMateria();
  irPara(0, false);
  atualizarResumo();
  talvezAbrirTutorial();
}

function nearest(lista, v) {
  return lista.reduce((m, x) => (Math.abs(x - v) < Math.abs(m - v) ? x : m), lista[0]);
}

function htmlEmAndamento(atual) {
  const resta = N.tempoRestante(atual);
  const esgotado = resta !== null && resta <= 0;
  let quando = resta === null ? 'sem limite de tempo' : esgotado ? 'tempo esgotado' : `restam ${N.fmtDuracao(resta)}`;
  if (atual.pausadoEm) quando = 'pausado, ' + quando;
  if (esgotado && atual.impresso) quando += ': falta passar as respostas do papel';
  const feitas = atual.questoes.filter((id) => String(atual.respostas[id] || '').replace(/-/g, '')).length;
  return `<div class="andamento">
    <div class="andamento-txt"><span class="andamento-tit">Simulado em andamento: ${N.esc(N.MATERIAS[atual.materia])}</span>
      <span class="andamento-det">${feitas} de ${atual.questoes.length} questões respondidas · ${quando}</span></div>
    <div class="aviso-acoes"><a class="btn" href="#/prova">${esgotado && !atual.impresso ? 'Ver correção' : 'Continuar'}</a>
    <button type="button" class="btn btn-sec" id="btn-descartar">Descartar</button></div></div>`;
}

function ligarEmAndamento() {
  const b = document.getElementById('btn-descartar');
  if (!b) return;
  b.addEventListener('click', async () => {
    const ok = await confirmar({
      titulo: 'Descartar simulado?',
      texto: 'As respostas do simulado em andamento serão apagadas e ele não entrará no seu histórico.',
      sim: 'Descartar',
      nao: 'Voltar',
    });
    if (!ok) return;
    localStorage.removeItem(N.CHAVES.atual);
    viewInicio();
  });
}

function htmlProgresso(hist) {
  const vistos = N.questoesVistas(hist);
  const linhas = E.manifest.materias
    .map((m) => {
      const p = progressoDe(m, vistos);
      return `<div class="prog-linha">
        <div class="prog-nome">${N.esc(m.nome)}</div>
        <div class="prog-barra" role="img" aria-label="${p.feitas} de ${m.total} questões resolvidas"><span style="width:${(p.pct * 100).toFixed(1)}%"></span></div>
        <div class="prog-num">${N.fmtInt(p.feitas)} de ${N.fmtInt(m.total)}</div>
      </div>`;
    })
    .join('');
  return `<div class="progresso">${linhas}</div>`;
}

// ---------------------------------------------------------------------------
// Evolução (página Histórico): indicadores e gráficos a partir dos simulados entregues
// ---------------------------------------------------------------------------
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MAX_HORAS_SIMULADO = 4; // um simulado esquecido aberto não infla as horas de estudo

function horasDe(t) {
  return Math.min(Math.max(t.duracao_s || 0, 0), MAX_HORAS_SIMULADO * 3600) / 3600;
}

function acertosDe(t) {
  const r = t.resultado;
  return { c: (r.itens.c || 0) + (r.numericas.c || 0), total: (r.itens.ni || 0) + (r.numericas.total || 0) };
}

/** Meses de calendário do primeiro simulado até hoje (no máximo os últimos 12). */
function mesesDoHistorico(ts) {
  const primeiro = new Date(Math.min(...ts.map((t) => t.fim)));
  const hoje = new Date();
  const lista = [];
  for (let d = new Date(hoje.getFullYear(), hoje.getMonth(), 1); lista.length < 12; d.setMonth(d.getMonth() - 1)) {
    lista.unshift({ ano: d.getFullYear(), mes: d.getMonth() });
    if (d.getFullYear() === primeiro.getFullYear() && d.getMonth() === primeiro.getMonth()) break;
  }
  return lista.map((m) => {
    const doMes = ts.filter((t) => {
      const d = new Date(t.fim);
      return d.getFullYear() === m.ano && d.getMonth() === m.mes;
    });
    const ac = doMes.reduce((s, t) => { const a = acertosDe(t); return { c: s.c + a.c, total: s.total + a.total }; }, { c: 0, total: 0 });
    return {
      rotulo: MESES[m.mes] + (m.mes === 0 || lista.length <= 1 ? ` ${String(m.ano).slice(2)}` : ''),
      nome: `${MESES[m.mes]}/${m.ano}`,
      simulados: doMes.length,
      questoes: doMes.reduce((s, t) => s + t.resultado.n, 0),
      horas: doMes.reduce((s, t) => s + horasDe(t), 0),
      acerto: ac.total ? ac.c / ac.total : null,
    };
  });
}

function fmtHoras(h) {
  if (h < 1) return `${Math.round(h * 60)} min`;
  return `${N.fmtNum(h, h < 10 ? 1 : 0)} h`;
}

/** Barras verticais simples (uma série): questões ou horas por mês. */
function svgBarrasMes(meses, chave, fmt, titulo) {
  const W = 320, H = 150, topo = 16, base = 124, esq = 4;
  const max = Math.max(...meses.map((m) => m[chave]), 0) || 1;
  const larg = (W - esq) / meses.length;
  const barras = meses
    .map((m, i) => {
      const v = m[chave];
      const h = v > 0 ? Math.max(((base - topo) * v) / max, 2) : 0;
      const x = esq + i * larg;
      const bw = Math.min(larg * 0.62, 28);
      const bx = x + (larg - bw) / 2;
      const dica = `${m.nome}: ${fmt(v)}${chave !== 'simulados' ? ` em ${m.simulados} simulado${m.simulados === 1 ? '' : 's'}` : ''}`;
      return `<g class="evo-mark"><rect class="evo-alvo" x="${x.toFixed(1)}" y="${topo}" width="${larg.toFixed(1)}" height="${base - topo + 22}"><title>${dica}</title></rect>
        ${h ? `<path class="evo-barra" d="M${bx.toFixed(1)},${base} v${-(h - 2).toFixed(1)} q0,-2 2,-2 h${(bw - 4).toFixed(1)} q2,0 2,2 v${(h - 2).toFixed(1)} z"/>` : ''}
        ${v > 0 && (v === max || i === meses.length - 1) ? `<text class="evo-val" x="${(x + larg / 2).toFixed(1)}" y="${(base - h - 5).toFixed(1)}" text-anchor="middle">${fmt(v)}</text>` : ''}
        <text class="evo-rot" x="${(x + larg / 2).toFixed(1)}" y="${base + 15}" text-anchor="middle">${m.rotulo}</text></g>`;
    })
    .join('');
  return `<svg class="evo-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${N.esc(titulo)}">
    <line class="evo-eixo" x1="${esq}" y1="${base}" x2="${W}" y2="${base}"/>${barras}</svg>`;
}

/** Linha com pontos (uma série); valores null ficam de fora. */
function svgLinha(pontos, { min, max, fmtEixo, refs = [], titulo }) {
  const W = 320, H = 150, topo = 12, base = 124, esq = 30, dir = 8;
  const py = (v) => base - ((v - min) / (max - min || 1)) * (base - topo);
  const passo = (W - esq - dir) / Math.max(pontos.length - 1, 1);
  const px = (i) => (pontos.length === 1 ? (esq + W - dir) / 2 : esq + i * passo);
  const validos = pontos.map((p, i) => ({ ...p, i })).filter((p) => p.v !== null && p.v !== undefined);
  const grade = [min, (min + max) / 2, max]
    .map((v) => `<line class="evo-grade" x1="${esq}" y1="${py(v).toFixed(1)}" x2="${W - dir}" y2="${py(v).toFixed(1)}"/>
      <text class="evo-rot" x="${esq - 5}" y="${(py(v) + 3).toFixed(1)}" text-anchor="end">${fmtEixo(v)}</text>`)
    .join('');
  const linhasRef = refs
    .filter((r) => r.v >= min && r.v <= max)
    .map((r) => `<line class="evo-ref" x1="${esq}" y1="${py(r.v).toFixed(1)}" x2="${W - dir}" y2="${py(r.v).toFixed(1)}"/>
      <text class="evo-rot evo-rot-ref" x="${W - dir}" y="${(py(r.v) - 4).toFixed(1)}" text-anchor="end">${N.esc(r.rotulo)}</text>`)
    .join('');
  const caminho = validos.map((p, k) => `${k ? 'L' : 'M'}${px(p.i).toFixed(1)},${py(p.v).toFixed(1)}`).join(' ');
  const marcas = validos
    .map((p) => `<g class="evo-mark"><circle class="evo-alvo" cx="${px(p.i).toFixed(1)}" cy="${py(p.v).toFixed(1)}" r="11"><title>${N.esc(p.dica)}</title></circle>
      <circle class="evo-ponto" cx="${px(p.i).toFixed(1)}" cy="${py(p.v).toFixed(1)}" r="4"/></g>`)
    .join('');
  const rotX = pontos
    .map((p, i) => (p.rotulo && (pontos.length <= 12 || i === 0 || i === pontos.length - 1)
      ? `<text class="evo-rot" x="${px(i).toFixed(1)}" y="${base + 15}" text-anchor="middle">${N.esc(p.rotulo)}</text>` : ''))
    .join('');
  return `<svg class="evo-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${N.esc(titulo)}">
    ${grade}${linhasRef}${validos.length > 1 ? `<path class="evo-linha" d="${caminho}"/>` : ''}${marcas}${rotX}</svg>`;
}

function htmlEvolucao(hist, materia) {
  // os simulados do caderno (só questões erradas antes) ficam fora da evolução
  const ts = hist.tentativas
    .filter((t) => t.resultado && !doCaderno(t) && (!materia || t.materia === materia))
    .sort((a, b) => a.fim - b.fim);
  if (!ts.length) return '<p class="mudo">Nenhum simulado desta prova ainda.</p>';
  const meses = mesesDoHistorico(ts);
  const horas = ts.reduce((s, t) => s + horasDe(t), 0);
  const questoes = ts.reduce((s, t) => s + t.resultado.n, 0);
  const ac = ts.reduce((s, t) => { const a = acertosDe(t); return { c: s.c + a.c, total: s.total + a.total }; }, { c: 0, total: 0 });
  const media = (lista) => lista.reduce((s, t) => s + t.resultado.rp10, 0) / lista.length;
  const recentes = ts.slice(-5);
  const anteriores = ts.slice(-10, -5);
  const dif = anteriores.length ? media(recentes) - media(anteriores) : null;

  // nota de cada simulado (últimos 20) + média ANPEC da prova, quando há uma prova só
  const ultimos = ts.slice(-20);
  const notas = ultimos.map((t) => t.resultado.rp10);
  const ref = materia && REF.provas && REF.provas[materia];
  const lo = Math.floor(Math.min(0, ...notas, ref ? ref.media : 0));
  const hi = Math.ceil(Math.max(...notas, ref ? ref.media : 0, lo + 2));
  const pontosNotas = ultimos.map((t) => ({
    v: t.resultado.rp10,
    rotulo: new Date(t.fim).getDate() + '/' + (new Date(t.fim).getMonth() + 1),
    dica: `${N.fmtData(t.fim, false)} · ${N.MATERIAS[t.materia]}: ${N.fmtNum(t.resultado.rp10)}`,
  }));
  const pontosAcerto = meses.map((m) => ({
    v: m.acerto === null ? null : m.acerto * 100,
    rotulo: m.rotulo,
    dica: m.acerto === null ? '' : `${m.nome}: ${N.fmtPct(m.acerto)} dos itens certos`,
  }));

  return `
    <div class="evo-kpis">
      <div class="evo-kpi"><strong>${N.fmtInt(ts.length)}</strong><span>simulado${ts.length > 1 ? 's' : ''}</span></div>
      <div class="evo-kpi"><strong>${N.fmtInt(questoes)}</strong><span>questões feitas</span></div>
      <div class="evo-kpi"><strong>${fmtHoras(horas)}</strong><span>de estudo (até ${MAX_HORAS_SIMULADO} h por simulado)</span></div>
      <div class="evo-kpi"><strong>${ac.total ? N.fmtPct(ac.c / ac.total) : '—'}</strong><span>dos itens certos</span></div>
      <div class="evo-kpi"><strong>${N.fmtNum(media(recentes))}</strong><span>nota média dos últimos ${recentes.length}${
        dif === null ? '' : ` <em class="${dif >= 0 ? 'pos' : 'neg'}">${N.fmtSinal(dif)} sobre os ${anteriores.length} anteriores</em>`}</span></div>
    </div>
    <div class="evo-grade-graf">
      <figure class="evo-fig"><figcaption>Nota por simulado <span>(escala de 10${ts.length > 20 ? '; últimos 20' : ''})</span></figcaption>
        ${svgLinha(pontosNotas, {
          min: lo, max: hi, fmtEixo: (v) => N.fmtNum(v, 0), titulo: 'Nota de cada simulado',
          refs: ref ? [{ v: ref.media, rotulo: `média ANPEC ${REF.edicao || ''}`.trim() }] : [],
        })}</figure>
      <figure class="evo-fig"><figcaption>Acerto dos itens por mês <span>(% dos itens válidos)</span></figcaption>
        ${svgLinha(pontosAcerto, { min: 0, max: 100, fmtEixo: (v) => `${Math.round(v)}%`, titulo: 'Porcentagem de itens certos por mês' })}</figure>
      <figure class="evo-fig"><figcaption>Questões feitas por mês</figcaption>
        ${svgBarrasMes(meses, 'questoes', (v) => N.fmtInt(v), 'Questões feitas por mês')}</figure>
      <figure class="evo-fig"><figcaption>Horas dedicadas por mês</figcaption>
        ${svgBarrasMes(meses, 'horas', fmtHoras, 'Horas de simulado por mês')}</figure>
    </div>
    <p class="nota">Horas = tempo com o simulado aberto, sem as pausas (até ${MAX_HORAS_SIMULADO} h por simulado). Passe o mouse
    ou toque nos pontos e barras para ver os valores; a tabela “Simulados” abaixo traz cada resultado.</p>`;
}

function ligarBotoesEntrar() {
  document.querySelectorAll('[data-entrar]').forEach((b) => b.addEventListener('click', abrirConta));
}

async function comecarSimulado(cfg, pool) {
  const ant = N.lerJSON(N.CHAVES.atual, null);
  if (ant) {
    const ok = await confirmar({
      titulo: 'Substituir o simulado em andamento?',
      texto: 'Você tem um simulado não entregue. Se começar outro, as respostas dele serão descartadas.',
      sim: 'Começar novo',
      nao: 'Cancelar',
    });
    if (!ok) return;
  }
  const vistos = N.questoesVistas(N.lerHistorico());
  const qs = N.sortearQuestoes(pool, cfg.n, vistos);
  if (!qs.length) return toast('Nenhuma questão disponível com esses filtros.', 'erro');
  const agora = Date.now();
  const atual = {
    id: 't' + agora.toString(36) + Math.random().toString(36).slice(2, 7),
    materia: cfg.materia,
    config: { ...cfg },
    questoes: qs.map((q) => q.id),
    respostas: {},
    inicio: agora,
    prazo: cfg.cronometro ? agora + qs.length * MIN_POR_Q * 60000 : null,
    versaoBanco: E.manifest.versao,
  };
  N.gravarJSON(N.CHAVES.atual, atual);
  // o simulado do caderno não vira o padrão da página inicial
  if (cfg.origem !== 'caderno') {
    E.prefs.ultimaConfig = { ...cfg };
    N.gravarPrefs(E.prefs);
  }
  location.hash = '#/prova';
}

// ===========================================================================
// Prova
// ===========================================================================
async function viewProva() {
  const atual = N.lerJSON(N.CHAVES.atual, null);
  if (!atual) {
    location.hash = '#/';
    return;
  }
  app.innerHTML = '<p class="carregando">Carregando questões…</p>';
  await carregarBanco(atual.materia);
  const resta0 = N.tempoRestante(atual);
  if (resta0 !== null && resta0 <= 0 && !atual.impresso) {
    return entregar(true, atual.id); // o tempo acabou com a página fechada
  }
  const qs = atual.questoes.map((id) => E.porId[id]).filter(Boolean);
  const n = qs.length;
  const nomeMat = N.MATERIAS[atual.materia];

  app.innerHTML = `
    <div class="so-impressao cab-impressao"><strong>Simulado ANPEC — ${N.esc(nomeMat)}</strong>
      <span>${n} questões${atual.prazo ? ` · tempo: ${N.fmtDuracao(n * MIN_POR_Q * 60)}` : ''} · ${N.esc(URL_APP)}</span></div>
    <div class="prova-barra" id="barra">
      <div class="pb-painel">
        <div class="pb-linha">
          <div class="pb-info"><strong class="pb-mat">${N.esc(nomeMat)}</strong>
            <span class="pb-sub"><span id="pb-resp">0</span>/${n}<span class="pb-resp-rot"> respondidas</span></span></div>
          <div class="pb-acoes">
            <span class="relogio" id="relogio" title="${atual.prazo ? 'Tempo restante' : 'Tempo decorrido'}">--:--</span>
            <button type="button" class="btn btn-sec btn-peq pb-pausa" id="btn-pausa" aria-pressed="false">
              <svg class="ico-pausa" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="3.5" y="2.5" width="3" height="11" rx="1"/><rect x="9.5" y="2.5" width="3" height="11" rx="1"/></svg>
              <svg class="ico-play" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4.5 2.8v10.4a.8.8 0 0 0 1.2.7l8.3-5.2a.8.8 0 0 0 0-1.4L5.7 2.1a.8.8 0 0 0-1.2.7z"/></svg>
              <span class="pb-rot">Pausar</span></button>
            <button type="button" class="btn btn-peq" id="btn-entregar">Entregar</button>
          </div>
        </div>
        <nav class="chips" id="chips" aria-label="Ir para a questão">
          ${qs.map((q, i) => `<button type="button" class="chip" data-i="${i}" aria-label="Questão ${i + 1}">${i + 1}</button>`).join('')}
        </nav>
        <span class="pb-prog" aria-hidden="true"><i id="pb-prog"></i></span>
      </div>
    </div>
    <div class="pausa-painel" id="pausa-painel" hidden>
      <p class="pausa-tit">Simulado pausado</p>
      <p>O cronômetro está parado e as questões ficam ocultas até você continuar. Suas respostas estão salvas.</p>
      <button type="button" class="btn" id="btn-continuar">Continuar o simulado</button>
    </div>
    <div class="aviso aviso-papel nao-imprimir" id="aviso-papel" hidden></div>
    <div class="prova-conteudo" id="prova-conteudo">
      <div class="instrucoes nao-imprimir">
        <details${N.lerHistorico().tentativas.length ? '' : ' open'}><summary>Como responder</summary>
          <p>Marque <b>V</b> ou <b>F</b> em cada item (clique de novo para deixar em branco); nas numéricas, responda com um
          inteiro de 00 a 99. Cada item errado anula um certo; em branco vale zero.
          ${atual.prazo ? `Tempo oficial: ${N.fmtDuracao(n * MIN_POR_Q * 60)}.` : 'Sem limite de tempo.'}
          O gabarito só aparece depois da entrega, e suas respostas ficam salvas neste navegador.</p></details>
        <button type="button" class="link-btn" id="btn-imprimir-prova">Prefere o papel? Imprima com folha de respostas</button>
      </div>
      <ol class="questoes" id="questoes">${qs.map((q, i) => htmlQuestaoProva(q, i, atual.respostas[q.id])).join('')}</ol>
      ${htmlFolhaRespostas(qs)}
      <div class="prova-fim nao-imprimir"><button type="button" class="btn" id="btn-entregar2">Entregar simulado</button></div>
    </div>
  `;
  renderTex(app);

  const lista = document.getElementById('questoes');
  const salvar = () => {
    atualizarContagem(atual, qs);
    // se o simulado foi entregue ou trocado em outra aba, não sobrescreve (o vigia abaixo trata)
    const guardado = N.lerJSON(N.CHAVES.atual, null);
    if (guardado && guardado.id === atual.id) N.gravarJSON(N.CHAVES.atual, atual);
  };
  vigiarOutrasAbas(atual, qs);

  document.getElementById('btn-pausa').addEventListener('click', () => {
    if (atual.pausadoEm) N.continuar(atual);
    else N.pausar(atual);
    salvar();
    aplicarPausa(atual);
  });
  document.getElementById('btn-continuar').addEventListener('click', () => {
    N.continuar(atual);
    salvar();
    aplicarPausa(atual);
  });
  document.getElementById('btn-imprimir-prova').addEventListener('click', async () => {
    const ok = await confirmar({
      titulo: 'Imprimir a prova',
      texto:
        'A prova sai com uma folha de respostas no fim. Resolva no papel e depois volte a esta página para marcar as respostas e entregar. ' +
        (atual.prazo
          ? 'O cronômetro continua correndo (você pode pausar). Quando o tempo acabar, o simulado não será entregue sozinho: você terá tempo para passar as respostas.'
          : 'Este simulado não tem limite de tempo.'),
      sim: 'Imprimir',
      nao: 'Cancelar',
    });
    if (!ok) return;
    atual.impresso = true;
    salvar();
    await qrApoioPronto();
    imprimirComoPdf(`simulado-anpec-${atual.materia.toLowerCase()}-${dataArquivo(atual.inicio)}`);
  });

  lista.addEventListener('click', (ev) => {
    const b = ev.target.closest('.vf-btn');
    if (!b) return;
    const li = b.closest('.questao');
    const item = b.closest('.item');
    const q = E.porId[li.dataset.id];
    const k = Number(item.dataset.k);
    const arr = (atual.respostas[q.id] || '-'.repeat(q.g.length)).padEnd(q.g.length, '-').split('');
    arr[k] = arr[k] === b.dataset.v ? '-' : b.dataset.v;
    atual.respostas[q.id] = arr.join('');
    item.querySelectorAll('.vf-btn').forEach((x) => {
      const on = x.dataset.v === arr[k];
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', String(on));
    });
    salvar();
  });
  lista.addEventListener('input', (ev) => {
    const inp = ev.target.closest('.inp-b');
    if (!inp) return;
    const v = inp.value.replace(/\D/g, '').slice(0, 2);
    if (inp.value !== v) inp.value = v;
    atual.respostas[inp.closest('.questao').dataset.id] = v;
    salvar();
  });
  lista.addEventListener(
    'blur',
    (ev) => {
      const inp = ev.target.closest && ev.target.closest('.inp-b');
      if (inp && inp.value.length === 1) {
        inp.value = inp.value.padStart(2, '0');
        atual.respostas[inp.closest('.questao').dataset.id] = inp.value;
        salvar();
      }
    },
    true
  );
  document.getElementById('chips').addEventListener('click', (ev) => {
    const c = ev.target.closest('.chip');
    if (!c) return;
    document.getElementById('q-' + (Number(c.dataset.i) + 1)).scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  const pedirEntrega = async () => {
    const brancos = contarBrancos(atual, qs);
    const partes = [];
    if (brancos.itens) partes.push(`${brancos.itens} ite${brancos.itens > 1 ? 'ns' : 'm'} V/F`);
    if (brancos.num) partes.push(`${brancos.num} questã${brancos.num > 1 ? 'ões' : 'o'} numérica${brancos.num > 1 ? 's' : ''}`);
    const texto = partes.length
      ? `Ficaram em branco: ${partes.join(' e ')}. Em branco vale zero (não desconta). Depois de entregar não é possível alterar as respostas.`
      : 'Depois de entregar não é possível alterar as respostas.';
    const ok = await confirmar({ titulo: 'Entregar o simulado?', texto, sim: 'Entregar', nao: 'Continuar respondendo' });
    if (ok) entregar(false, atual.id);
  };
  document.getElementById('btn-entregar').addEventListener('click', pedirEntrega);
  document.getElementById('btn-entregar2').addEventListener('click', pedirEntrega);

  atualizarContagem(atual, qs);
  aplicarPausa(atual);
  iniciarTimer(atual);
}

/** Mostra ou esconde as questões conforme o simulado esteja pausado. */
function aplicarPausa(atual) {
  const pausado = !!atual.pausadoEm;
  const conteudo = document.getElementById('prova-conteudo');
  if (!conteudo) return;
  conteudo.hidden = pausado;
  document.getElementById('pausa-painel').hidden = !pausado;
  document.getElementById('chips').hidden = pausado;
  const b = document.getElementById('btn-pausa');
  b.querySelector('.pb-rot').textContent = pausado ? 'Continuar' : 'Pausar';
  b.setAttribute('aria-pressed', String(pausado));
  document.getElementById('relogio').classList.toggle('pausado', pausado);
  if (pausado) document.getElementById('btn-continuar').focus();
}

/** Folha de respostas para quem imprime a prova (só aparece no papel). */
function htmlFolhaRespostas(qs) {
  const maxItens = Math.max(1, ...qs.filter((q) => q.t === 'A').map((q) => q.g.length));
  const linhas = qs
    .map((q, i) => {
      const cols = q.t === 'A'
        ? Array.from({ length: maxItens }, (_, k) => `<td>${k < q.g.length ? '<span class="fr-caixa">V</span><span class="fr-caixa">F</span>' : ''}</td>`).join('')
        : `<td colspan="${maxItens}" class="fr-num">resposta: <span class="fr-caixa"></span><span class="fr-caixa"></span></td>`;
      return `<tr><th>${i + 1}</th>${cols}</tr>`;
    })
    .join('');
  return `<section class="so-impressao folha-resp">
    <h2>Folha de respostas</h2>
    <p>Marque V ou F em cada item e escreva os dois dígitos nas numéricas. Depois, passe as respostas para o site e entregue.</p>
    <table><thead><tr><th>Questão</th>${Array.from({ length: maxItens }, (_, k) => `<th>Item ${k}</th>`).join('')}</tr></thead>
    <tbody>${linhas}</tbody></table></section>`;
}

function htmlQuestaoProva(q, i, resp) {
  const cab = `<header class="q-cab"><span class="q-num">Questão ${i + 1}</span>
    <span class="q-fonte">ANPEC ${q.a} · questão ${q.n} · ${q.t === 'A' ? 'tipo A (V/F)' : 'tipo B (numérica)'}</span></header>`;
  let corpo = `<div class="q-enun">${q.e}</div>`;
  if (q.t === 'A') {
    corpo += `<ol class="itens">${q.i
      .map((it, k) => {
        const r = resp ? resp[k] : '';
        return `<li class="item" data-k="${k}">${rotuloItem(k)}<div class="item-txt">${it}</div>
          <div class="vf" role="group" aria-label="Item ${k}">${['V', 'F']
            .map((v) => `<button type="button" class="vf-btn${r === v ? ' on' : ''}" data-v="${v}" aria-pressed="${r === v}" title="${v === 'V' ? 'Verdadeiro' : 'Falso'}">${v}</button>`)
            .join('')}</div></li>`;
      })
      .join('')}</ol>`;
  } else {
    corpo += `<div class="resp-b"><label>Sua resposta (00 a 99)
      <input class="inp-b" type="text" inputmode="numeric" autocomplete="off" maxlength="2" value="${N.esc(resp || '')}"
        aria-label="Resposta numérica da questão ${i + 1}" placeholder="__"></label></div>`;
  }
  return `<li class="questao" id="q-${i + 1}" data-id="${q.id}">${cab}${corpo}</li>`;
}

/** Número do item dentro de um círculo, como no caderno de provas da ANPEC. */
function rotuloItem(k) {
  return `<span class="item-lbl"><span class="sr-only">Item </span>${k}</span>`;
}

function estadoQuestao(q, resp) {
  if (q.t === 'B') return resp ? 'completa' : 'vazia';
  const r = (resp || '').replace(/[^VF]/g, '');
  if (!r) return 'vazia';
  return r.length >= q.g.length ? 'completa' : 'parcial';
}

function atualizarContagem(atual, qs) {
  let resp = 0;
  qs.forEach((q, i) => {
    const st = estadoQuestao(q, atual.respostas[q.id]);
    if (st !== 'vazia') resp++;
    const chip = document.querySelector(`.chip[data-i="${i}"]`);
    if (chip) {
      chip.classList.toggle('parcial', st === 'parcial');
      chip.classList.toggle('completa', st === 'completa');
    }
  });
  const el = document.getElementById('pb-resp');
  if (el) el.textContent = resp;
  const linha = document.getElementById('pb-prog');
  if (linha) linha.style.width = `${qs.length ? (resp / qs.length) * 100 : 0}%`;
}

function contarBrancos(atual, qs) {
  let itens = 0, num = 0;
  for (const q of qs) {
    const r = atual.respostas[q.id] || '';
    if (q.t === 'B') {
      if (!r) num++;
    } else {
      for (let k = 0; k < q.g.length; k++) if (r[k] !== 'V' && r[k] !== 'F') itens++;
    }
  }
  return { itens, num };
}

function iniciarTimer(atual) {
  const el = document.getElementById('relogio');
  const tick = () => {
    if (atual.prazo) {
      const resta = N.tempoRestante(atual);
      el.textContent = N.fmtRelogio(Math.max(0, resta));
      el.classList.toggle('alerta', resta <= 600);
      el.classList.toggle('critico', resta <= 60);
      if (resta <= 0) {
        pararTimer();
        if (atual.impresso) {
          // prova feita no papel: dá tempo de passar as respostas antes de entregar
          const av = document.getElementById('aviso-papel');
          av.innerHTML = '<strong>Tempo esgotado.</strong> Pare de responder no papel, marque aqui as respostas da sua folha e entregue.';
          av.hidden = false;
          document.getElementById('btn-pausa').hidden = true;
        } else {
          entregar(true, atual.id);
        }
      }
    } else {
      el.textContent = N.fmtRelogio(N.tempoDecorrido(atual));
    }
  };
  tick();
  E.timer = setInterval(tick, 1000);
}

function pararTimer() {
  if (E.timer) clearInterval(E.timer);
  E.timer = null;
}

/** Mesma prova aberta em várias abas: sincroniza respostas e reage a entrega/troca em outra aba. */
function vigiarOutrasAbas(atual, qs) {
  pararVigia();
  E.vigia = (ev) => {
    if (ev.key !== N.CHAVES.atual && ev.key !== null) return;
    let novo = null;
    try {
      novo = ev.newValue ? JSON.parse(ev.newValue) : null;
    } catch {
      novo = null;
    }
    if (novo && novo.id === atual.id) {
      atual.respostas = novo.respostas || {};
      // pausa, prazo e impressão feitos na outra aba
      atual.prazo = novo.prazo;
      atual.pausadoEm = novo.pausadoEm || null;
      atual.pausaTotal = novo.pausaTotal || 0;
      atual.impresso = !!novo.impresso;
      aplicarRespostas(atual, qs);
      atualizarContagem(atual, qs);
      aplicarPausa(atual);
      return;
    }
    pararTimer();
    pararVigia();
    fecharModal();
    if (!novo && N.lerHistorico().tentativas.some((t) => t.id === atual.id)) {
      toast('Este simulado foi entregue em outra aba.');
      location.hash = '#/resultado/' + encodeURIComponent(atual.id);
      return;
    }
    toast(novo ? 'Outro simulado foi iniciado em outra aba.' : 'Este simulado foi descartado em outra aba.');
    rotear();
  };
  window.addEventListener('storage', E.vigia);
}

function pararVigia() {
  if (E.vigia) window.removeEventListener('storage', E.vigia);
  E.vigia = null;
}

/** Atualiza os botões V/F e os campos numéricos a partir de atual.respostas. */
function aplicarRespostas(atual, qs) {
  for (const q of qs) {
    const li = document.querySelector(`.questao[data-id="${CSS.escape(q.id)}"]`);
    if (!li) continue;
    const r = atual.respostas[q.id] || '';
    if (q.t === 'A') {
      li.querySelectorAll('.item').forEach((item) => {
        const k = Number(item.dataset.k);
        item.querySelectorAll('.vf-btn').forEach((b) => {
          const on = r[k] === b.dataset.v;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        });
      });
    } else {
      const inp = li.querySelector('.inp-b');
      if (inp && document.activeElement !== inp) inp.value = r;
    }
  }
}

async function entregar(porTempo, idEsperado) {
  pararTimer();
  pararVigia();
  const atual = N.lerJSON(N.CHAVES.atual, null);
  if (!atual || (idEsperado && atual.id !== idEsperado)) {
    // já entregue (ou trocado) em outra aba
    if (idEsperado && N.lerHistorico().tentativas.some((t) => t.id === idEsperado)) {
      location.hash = '#/resultado/' + encodeURIComponent(idEsperado);
    } else {
      toast('Este simulado não está mais em andamento neste navegador.', 'erro');
      rotear();
    }
    return;
  }
  fecharModal();
  app.innerHTML = '<p class="carregando">Corrigindo…</p>';
  await carregarBanco(atual.materia);
  const qs = atual.questoes.map((id) => E.porId[id]).filter(Boolean);
  const res = N.corrigirProva(qs, atual.respostas);
  const fim = porTempo && atual.prazo && !atual.pausadoEm ? Math.min(Date.now(), atual.prazo) : Date.now();
  const pausas = (atual.pausaTotal || 0) + (atual.pausadoEm ? Math.max(0, fim - atual.pausadoEm) : 0);
  const t = {
    id: atual.id,
    materia: atual.materia,
    config: atual.config,
    questoes: qs.map((q) => q.id),
    respostas: atual.respostas,
    inicio: atual.inicio,
    fim,
    duracao_s: N.tempoDecorrido(atual, fim), // sem as pausas
    pausas_s: pausas / 1000,
    limite_s: atual.prazo ? (atual.prazo - atual.inicio - (atual.pausaTotal || 0)) / 1000 : null,
    impresso: !!atual.impresso,
    prazo: atual.prazo,
    porTempo: !!porTempo,
    versaoBanco: atual.versaoBanco,
    resultado: {
      n: res.n,
      rp: res.rp,
      rp10: res.rp10,
      itens: res.itens,
      numericas: res.numericas,
      det: res.det.map((d) => ({ id: d.id, t: d.t, rq: d.rq, marcas: d.marcas })),
    },
    enviada: false,
  };
  const hist = N.lerHistorico();
  hist.tentativas = [t, ...hist.tentativas.filter((x) => x.id !== t.id)];
  N.gravarHistorico(hist);
  localStorage.removeItem(N.CHAVES.atual);
  // registra nas estatísticas antes de exibir a comparação (no máximo 4 s de espera)
  await Promise.race([enviarTentativa(t), new Promise((ok) => setTimeout(ok, 4000))]);
  sincronizar();
  location.hash = '#/resultado/' + encodeURIComponent(t.id);
  if (porTempo) toast('Tempo esgotado — o simulado foi entregue automaticamente.');
}

// ===========================================================================
// Resultado
// ===========================================================================
async function viewResultado(id) {
  const t0 = N.lerHistorico().tentativas.find((x) => x.id === id);
  if (!t0) {
    app.innerHTML = `<div class="aviso">Simulado não encontrado neste navegador. <a href="#/historico">Ver histórico</a></div>`;
    return;
  }
  app.innerHTML = '<p class="carregando">Carregando correção…</p>';
  await carregarBanco(t0.materia);
  // lido de novo: ao carregar o banco, a nota pode ter sido recalculada (gabarito corrigido)
  const t = N.lerHistorico().tentativas.find((x) => x.id === id) || t0;
  const qs = t.questoes.map((qid) => E.porId[qid]);
  const r = t.resultado;
  const est = N.estimarPosicao(r.rp10, REF.provas && REF.provas[t.materia], REF.candidatos);
  const nomeMat = N.MATERIAS[t.materia];
  const c = t.config || {};
  const filtros = doCaderno(t)
    ? 'questões do seu caderno'
    : [
        `${c.anoIni}–${c.anoFim}`,
        c.temas && c.temas.length ? `${c.temas.length} tema${c.temas.length > 1 ? 's' : ''}` : 'todos os temas',
        c.tipos === 'A' ? 'só V/F' : c.tipos === 'B' ? 'só numéricas' : null,
      ]
        .filter(Boolean)
        .join(' · ');
  const limite = t.limite_s ?? (t.prazo ? (t.prazo - t.inicio) / 1000 : null);
  const tempo =
    (limite
      ? `${N.fmtDuracao(t.duracao_s)} de ${N.fmtDuracao(limite)}${t.porTempo ? ' (tempo esgotado)' : ''}`
      : `${N.fmtDuracao(t.duracao_s)} (sem limite)`) +
    (t.pausas_s >= 60 ? ` · pausas: ${N.fmtDuracao(t.pausas_s)}` : '') +
    (t.impresso ? ' · feito no papel' : '');

  app.innerHTML = `
    <div class="so-impressao cab-impressao"><strong>Simulado ANPEC — ${N.esc(nomeMat)}</strong>
      <span>${N.fmtData(t.fim)} · ${N.esc(URL_APP)}</span></div>
    <section class="res-topo">
      <div><h1 class="page-title">Resultado em ${N.esc(nomeMat)}</h1>
        <p class="lead-sm">${N.fmtData(t.fim)} · ${r.n} ${r.n === 1 ? 'questão' : 'questões'} · ${N.esc(filtros)} · tempo: ${N.esc(tempo)}</p></div>
    </section>
    ${htmlAvisoRecorrecao(t)}
    <section class="card res-hero">
      <div class="res-nota">
        <div class="placar"><span class="placar-num">${N.fmtNum(r.rp10)}</span><span class="placar-de">/ 10</span></div>
        <p class="placar-leg">Resultado da prova (RP, soma dos RQ)${r.n !== 10 ? ` na escala de 10 questões · soma em ${r.n} ${r.n === 1 ? 'questão' : 'questões'}: ${N.fmtNum(r.rp)}` : ''}</p>
        <ul class="metricas">
          <li class="met-ok"><strong>${r.itens.c}</strong><span>itens certos</span></li>
          <li class="met-erro"><strong>${r.itens.e}</strong><span>errados</span></li>
          <li><strong>${r.itens.b}</strong><span>em branco</span></li>
          ${r.numericas.total ? `<li><strong>${r.numericas.c}/${r.numericas.total}</strong><span>numéricas</span></li>` : ''}
        </ul>
      </div>
      <div class="res-est">${doCaderno(t) ? htmlRevisaoCaderno(t) : htmlEstimativa(est, r.rp10)}</div>
    </section>
    <div class="res-grade">
      <div class="card"><h3 class="card-sub">Resultado por questão (RQ, de −1 a +1)</h3>${svgBarrasRQ(r.det)}</div>
      <section class="card comunidade" id="comunidade">${htmlComunidadeInicial()}</section>
    </div>
    <div class="acoes-res nao-imprimir">
      <button type="button" class="btn" id="btn-novo">${doCaderno(t) ? 'Voltar ao caderno' : 'Novo simulado'}</button>
      <button type="button" class="btn btn-sec" id="btn-pdf">Baixar PDF da correção</button>
      <button type="button" class="btn btn-sec" id="btn-insta">Imagem para os Stories</button>
      <button type="button" class="btn btn-sec" id="btn-salvar-sim">Salvar este simulado (.json)</button>
    </div>
    ${E.usuario ? '' : `<p class="nota nao-imprimir aviso-backup">O histórico fica só neste navegador, que pode apagá-lo (limpeza de dados,
      aba anônima, outro aparelho). Guarde o arquivo deste simulado: depois, em <a href="#/historico">Histórico</a>,
      você importa vários arquivos de uma vez.</p>`}
    <section class="academic-section secao">
      <div class="section-header-row"><h2 class="section-title">Correção</h2>
        <span class="legenda-corr"><span class="m m-C">✓</span> certo <span class="m m-E">✗</span> errado
        <span class="m m-B">–</span> em branco <span class="m m-A">A</span> anulado</span></div>
      <ol class="questoes correcao">${qs.map((q, i) => htmlQuestaoCorrecao(q, i, t)).join('')}</ol>
    </section>
    ${htmlApoioCartao()}
  `;
  renderTex(app);
  ligarApoioCartao();

  document.getElementById('btn-pdf').addEventListener('click', async () => {
    await qrApoioPronto();
    imprimirComoPdf(`simulado-anpec-${t.materia.toLowerCase()}-${dataArquivo(t.fim)}`);
  });
  document.getElementById('btn-insta').addEventListener('click', () => exportarImagem(t, est));
  document.getElementById('btn-salvar-sim').addEventListener('click', () => {
    baixarHistorico([t], `simulado-anpec-${t.materia.toLowerCase()}-${dataArquivo(t.fim)}-${horaArquivo(t.fim)}.json`);
    toast('Arquivo salvo. Para recuperar, use Histórico → Importar arquivos.');
  });
  ligarBotoesCaderno(app); // também liga os botões "Reportar erro"
  document.getElementById('btn-novo').addEventListener('click', () => {
    if (doCaderno(t)) {
      location.hash = '#/caderno';
      return;
    }
    E.prefs.ultimaConfig = { ...(t.config || configPadrao(t.materia)) };
    N.gravarPrefs(E.prefs);
    location.hash = '#/';
  });
  carregarComunidade(t, qs);
}

function dataArquivo(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function horaArquivo(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
}

// Arquivo de histórico (o mesmo formato serve para um simulado ou para tudo; a importação junta e ignora repetidos).
function baixarHistorico(tentativas, nome, caderno = null) {
  const dados = { versao: 1, app: 'simulados-anpec', exportado_em: new Date().toISOString(), tentativas };
  if (caderno) dados.caderno = caderno;
  baixarBlob(new Blob([JSON.stringify(dados)], { type: 'application/json' }), nome);
}

function textoPercentil(pct) {
  if (pct >= 0.995) return 'mais de 99%';
  if (pct < 0.01) return 'menos de 1%';
  return '~' + N.fmtPct(pct);
}

// rp10 comparado com a média da edição de referência (diferença menor que 0,005 conta como "na média").
function relacaoMedia(est, rp10) {
  const d = rp10 - est.media;
  if (Math.abs(d) < 0.005) return 'Na média';
  return `${N.fmtNum(Math.abs(d))} ponto${Math.abs(d) >= 1.995 ? 's' : ''} ${d > 0 ? 'acima' : 'abaixo'} da média`;
}

// Simulado do caderno: no lugar da posição estimada (as questões não foram sorteadas), o que muda nas revisões.
function htmlRevisaoCaderno(t) {
  const det = t.resultado.det.filter((d) => /[CEB]/.test(d.marcas));
  const certas = det.filter((d) => /^[CA]+$/.test(d.marcas)).length;
  return `<h3 class="card-sub">Revisão do caderno</h3>
    <p>Você acertou <strong>${certas} de ${det.length}</strong> ${det.length === 1 ? 'questão' : 'questões'} por inteiro.</p>
    <p class="mudo">As que acertou voltam para revisão em intervalos maiores (${C.INTERVALOS.join(', ')} dias); as que
      errou ou acertou em parte voltam amanhã. Não há posição estimada aqui: as questões foram escolhidas entre as
      que você errou, não sorteadas como numa prova.</p>
    <a class="btn btn-sec btn-peq" href="#/caderno">Ver o caderno</a>`;
}

function htmlEstimativa(est, rp10) {
  if (!est) {
    return `<h3 class="card-sub">Posição estimada</h3>
      <p class="mudo">Para estimar a posição, informe a média e o desvio-padrão de cada prova da edição de referência em <code>config.js</code>.</p>`;
  }
  return `<h3 class="card-sub">Posição estimada · ANPEC ${N.esc(REF.edicao || '')}</h3>
    ${svgCurva(est, rp10)}
    <p class="est-pct">Resultado maior que o de <strong>${textoPercentil(est.pct)}</strong> dos candidatos</p>
    <p class="est-det"><strong>${relacaoMedia(est, rp10)}</strong> dos candidatos (${N.fmtNum(est.media)}) · EP&nbsp;=&nbsp;${N.fmtSinal(est.ep)}${
      est.pos ? ` · posição estimada ~${N.fmtInt(est.pos)}ª de ${N.fmtInt(est.candidatos)}` : ''
    }</p>
    <p class="nota">EP = (RP − μ)/σ, como no Manual da ANPEC, com μ = ${N.fmtNum(est.media)} e σ = ${N.fmtNum(est.dp)}${
      REF.provisorio ? ' <strong>(parâmetros provisórios)</strong>' : ''
    }; o percentil supõe distribuição normal. Estimativa indicativa e não oficial.
    ${REF.fonte ? `<br>Fonte: ${N.esc(REF.fonte)}` : ''}</p>`;
}

function svgCurva(est, rp10) {
  const W = 320, H = 92, base = 76, alt = 62;
  const a = Math.max(-10, Math.min(est.media - 3.2 * est.dp, rp10 - 0.5));
  const b = Math.min(10, Math.max(est.media + 3.2 * est.dp, rp10 + 0.5));
  const px = (v) => 8 + ((v - a) / (b - a)) * (W - 16);
  const py = (v) => base - Math.exp(-0.5 * ((v - est.media) / est.dp) ** 2) * alt;
  const xr = Math.max(a, Math.min(b, rp10));
  let curva = '', area = `M${px(a).toFixed(1)} ${base}`;
  for (let i = 0; i <= 120; i++) {
    const v = a + ((b - a) * i) / 120;
    curva += `${i ? 'L' : 'M'}${px(v).toFixed(1)} ${py(v).toFixed(1)}`;
  }
  for (let i = 0; i <= 120; i++) {
    const v = a + ((xr - a) * i) / 120;
    area += `L${px(v).toFixed(1)} ${py(v).toFixed(1)}`;
  }
  area += `L${px(xr).toFixed(1)} ${base}Z`;
  return `<svg class="curva" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sua posição na distribuição estimada">
    <path d="${area}" class="curva-area"/><path d="${curva}" class="curva-linha"/>
    <line x1="8" y1="${base}" x2="${W - 8}" y2="${base}" class="curva-eixo"/>
    <line x1="${px(est.media).toFixed(1)}" y1="12" x2="${px(est.media).toFixed(1)}" y2="${base}" class="curva-media"/>
    <line x1="${px(xr).toFixed(1)}" y1="3" x2="${px(xr).toFixed(1)}" y2="${base}" class="curva-voce"/>
    <text x="${px(est.media).toFixed(1)}" y="${H - 2}" text-anchor="middle" class="curva-txt">média ${N.fmtNum(est.media, 1)}</text>
    <text x="${(px(xr) + (px(xr) > W / 2 ? -5 : 5)).toFixed(1)}" y="10" text-anchor="${px(xr) > W / 2 ? 'end' : 'start'}"
      class="curva-txt curva-txt-voce">você</text>
  </svg>`;
}

/** Mini gráfico com o RQ de cada questão (de −1 a +1). */
function svgBarrasRQ(det) {
  const W = 300, H = 100, meio = 44, esc = 36;
  const larg = W / Math.max(det.length, 1);
  const barras = det
    .map((d, i) => {
      const h = Math.max(Math.abs(d.rq) * esc, 1.5);
      const y = d.rq >= 0 ? meio - h : meio;
      const cls = d.rq > 0.0001 ? 'pos' : d.rq < -0.0001 ? 'neg' : 'zero';
      return `<rect class="barra-${cls}" x="${(i * larg + larg * 0.2).toFixed(1)}" y="${y.toFixed(1)}" width="${(larg * 0.6).toFixed(1)}"
        height="${h.toFixed(1)}" rx="1.5"><title>Questão ${i + 1}: RQ ${N.fmtSinal(d.rq)}</title></rect>
        <text class="barra-num" x="${(i * larg + larg / 2).toFixed(1)}" y="${H - 2}" text-anchor="middle">${i + 1}</text>`;
    })
    .join('');
  return `<svg class="barras-rq" viewBox="0 0 ${W} ${H}" role="img" aria-label="Resultado de cada questão, de −1 a +1">
    <line x1="0" y1="${meio}" x2="${W}" y2="${meio}" class="barra-eixo"/>${barras}</svg>`;
}

function nomeTema(q) {
  return (E.temas[q.m] && E.temas[q.m][q.tc]) || '';
}

function fmtRQ(rq) {
  const cls = rq > 0.0001 ? 'pos' : rq < -0.0001 ? 'neg' : 'zero';
  return `<span class="rq rq-${cls}" title="Resultado da questão">RQ ${N.fmtSinal(rq)}</span>`;
}

const TIPOS_REPORTE = [
  ['enunciado', 'Texto do enunciado ou de um item (transcrição)'],
  ['gabarito', 'Gabarito'],
  ['figura', 'Figura, tabela ou fórmula'],
  ['tema', 'Tema do edital'],
  ['outro', 'Outro'],
];

// Google Form configurado em config.js (reportes.googleForm + o entry de cada campo)?
function formReporte() {
  const r = CFG.reportes || {};
  const c = r.campos || {};
  const url = String(r.googleForm || '').trim();
  if (!/^https:\/\/docs\.google\.com\/forms\/.+/.test(url) || !c.questao || !c.mensagem) return null;
  return { url: url.replace(/\/(viewform|edit)(\?.*)?$/, '/formResponse'), campos: c };
}

const CHAVE_REPORTES = 'anpec_sim_v1_reportes';

// Envia ao Google Form. A resposta do Google não é legível de outro site (no-cors): só falha de rede vira erro.
async function enviarReporteForm(f, dados) {
  const agora = Date.now();
  const recentes = (N.lerJSON(CHAVE_REPORTES, []) || []).filter((t) => agora - t < 3600e3);
  if (recentes.length >= 10) throw new Error('muitos reportes na última hora; tente mais tarde.');
  const corpo = new URLSearchParams();
  for (const [campo, valor] of Object.entries(dados)) {
    const entry = String(f.campos[campo] || '').trim();
    if (entry && valor !== null && valor !== '') corpo.append(entry.startsWith('entry.') ? entry : `entry.${entry}`, String(valor));
  }
  await fetch(f.url, { method: 'POST', mode: 'no-cors', body: corpo });
  N.gravarJSON(CHAVE_REPORTES, [...recentes, agora]);
}

/** Janela para avisar de um erro numa questão (Google Form, senão Supabase; sem nenhum dos dois, cópia do texto). */
function abrirReporte(q, botao) {
  if (!q) return;
  const form = formReporte();
  const online = E.nuvem.ativa || !!form;
  const corpo = `
    <p class="mudo">${N.esc(N.MATERIAS[q.m])} · ANPEC ${q.a} · questão ${q.n} <code>${q.id}</code></p>
    <fieldset class="campo"><legend class="rotulo">O que está errado?</legend>
      ${TIPOS_REPORTE.map(([v, r]) => `<label class="opcao"><input type="radio" name="rep-tipo" value="${v}"> ${r}</label>`).join('')}
    </fieldset>
    ${q.t === 'A' ? `<div class="campo"><label class="rotulo" for="rep-item">Onde</label>
      <select id="rep-item"><option value="">A questão toda / o enunciado</option>
        ${q.i.map((_, k) => `<option value="${k}">Item ${k}</option>`).join('')}</select></div>` : ''}
    <div class="campo"><label class="rotulo" for="rep-msg">Descreva o erro</label>
      <textarea id="rep-msg" rows="4" maxlength="2000" placeholder="Ex.: no item 2, a prova original diz “custo marginal”, não “custo médio”."></textarea></div>
    <p class="nota">${online
      ? 'Vão só o relato, a questão e a versão do banco, nada que identifique você.'
      : `Esta instalação não está ligada ao banco de dados: o relato será copiado para você colar numa mensagem pelo <a href="${N.esc(CFG.siteUrl || '#')}" target="_blank" rel="noopener">site do autor</a>.`}</p>
    <p class="rep-erro" role="alert" hidden></p>`;
  const m = abrirModal({
    titulo: 'Reportar erro na questão',
    corpo,
    acoes: [
      { rotulo: 'Cancelar' },
      {
        rotulo: online ? 'Enviar' : 'Copiar relato',
        primario: true,
        fechar: false,
        fn: async () => {
          const el = m.el;
          const msg = el.querySelector('#rep-msg').value.trim();
          const erro = el.querySelector('.rep-erro');
          const marcado = el.querySelector('input[name="rep-tipo"]:checked');
          if (!marcado) {
            erro.textContent = 'Escolha o que está errado.';
            erro.hidden = false;
            el.querySelector('input[name="rep-tipo"]').focus();
            return;
          }
          if (msg.length < 3) {
            erro.textContent = 'Descreva o erro em poucas palavras.';
            erro.hidden = false;
            el.querySelector('#rep-msg').focus();
            return;
          }
          const tipo = marcado.value;
          const selItem = el.querySelector('#rep-item');
          const item = selItem && selItem.value !== '' ? Number(selItem.value) : null;
          if (!online) {
            const rotTipo = TIPOS_REPORTE.find((x) => x[0] === tipo)[1];
            const texto = `Erro na questão ${q.id} (${N.MATERIAS[q.m]}, ANPEC ${q.a}, questão ${q.n}${item !== null ? `, item ${item}` : ''})\nTipo: ${rotTipo}\n${msg}`;
            const ok = await copiarTexto(texto);
            if (ok) {
              m.fechar();
              toast('Relato copiado. Cole numa mensagem pelo site do autor.');
            } else {
              // sem acesso à área de transferência: mostra o texto para copiar à mão
              const ta = el.querySelector('#rep-msg');
              ta.value = texto;
              ta.readOnly = true;
              ta.select();
              erro.textContent = 'Não foi possível copiar sozinho: selecione o texto acima e copie (Ctrl+C).';
              erro.hidden = false;
            }
            return;
          }
          const btn = el.querySelector('.modal-acoes .btn[data-i="1"]');
          btn.disabled = true;
          try {
            if (form) {
              const rotTipo = TIPOS_REPORTE.find((x) => x[0] === tipo)[1];
              await enviarReporteForm(form, {
                questao: `${q.id} (${N.MATERIAS[q.m]}, ANPEC ${q.a}, questão ${q.n})`,
                tipo: rotTipo,
                item: item !== null ? `Item ${item}` : 'Questão toda',
                mensagem: msg,
                versao: E.manifest.versao,
              });
            } else {
              await E.nuvem.reportarErro({ cliente: E.prefs.cliente, questao: q.id, item, tipo, mensagem: msg, versao: E.manifest.versao });
            }
            m.fechar();
            toast('Obrigado! O erro foi registrado e será conferido.');
            if (botao) {
              botao.textContent = 'Erro reportado ✓';
              botao.disabled = true;
            }
          } catch (e) {
            erro.textContent = 'Não foi possível enviar: ' + (e.message || e);
            erro.hidden = false;
            btn.disabled = false;
          }
        },
      },
    ],
  });
}

function htmlAvisoRecorrecao(t) {
  const rc = t.recorrigida;
  if (!rc || !rc.questoes || !rc.questoes.length) return '';
  const nums = rc.questoes
    .map((qid) => t.questoes.indexOf(qid) + 1)
    .filter((n) => n > 0)
    .sort((a, b) => a - b);
  const quais = nums.length ? ` (${nums.length > 1 ? 'questões' : 'questão'} ${nums.join(', ')})` : '';
  return `<div class="aviso aviso-recorrecao nao-imprimir"><strong>Nota recalculada.</strong> O gabarito de
    ${rc.questoes.length > 1 ? `${rc.questoes.length} questões` : 'uma questão'} deste simulado${quais} foi corrigido
    depois da entrega. Nota na entrega: ${N.fmtNum(rc.rp10Original)}; com o gabarito corrigido:
    ${N.fmtNum(t.resultado.rp10)}.</div>`;
}

function htmlQuestaoCorrecao(q, i, t) {
  if (!q) {
    return `<li class="questao"><p class="mudo">A questão ${N.esc(t.questoes[i])} não está mais no banco.</p></li>`;
  }
  const resp = t.respostas[q.id] || '';
  const d = N.corrigirQuestao(q, resp);
  const tema = nomeTema(q);
  const cab = `<header class="q-cab"><span class="q-num">Questão ${i + 1}</span>
    <span class="q-fonte">ANPEC ${q.a} · questão ${q.n}${tema ? ' · ' + N.esc(tema) : ''}</span>${fmtRQ(d.rq)}
    <span class="q-acoes nao-imprimir">${htmlBotaoCaderno(q.id)}
    <button type="button" class="link-btn q-reportar" data-reportar="${q.id}">Reportar erro</button></span></header>`;
  let corpo = `<div class="q-enun">${q.e}</div>`;
  const rot = { V: 'V', F: 'F', A: 'anulado' };
  if (q.t === 'A') {
    corpo += `<ol class="itens itens-corr">${q.i
      .map((it, k) => {
        const m = d.marcas[k];
        const sua = resp[k] === 'V' || resp[k] === 'F' ? resp[k] : '–';
        const g = q.g[k];
        const icone = { C: '✓', E: '✗', B: '–', A: 'A' }[m];
        return `<li class="item corr-${m}" data-k="${k}">${rotuloItem(k)}<div class="item-txt">${it}</div>
          <div class="corr-box"><span class="m m-${m}" aria-label="${{ C: 'certo', E: 'errado', B: 'em branco', A: 'anulado' }[m]}">${icone}</span>
          <span class="corr-txt">você: <b>${sua}</b> · gabarito: <b>${rot[g]}</b></span>
          <span class="corr-pct" data-q="${q.id}" data-k="${k}"></span></div></li>`;
      })
      .join('')}</ol>`;
  } else {
    const m = d.marcas;
    const sua = N.normalizarNumerica(resp) || '–';
    corpo += `<div class="corr-b corr-${m}"><span class="m m-${m}">${{ C: '✓', E: '✗', B: '–' }[m]}</span>
      <span>Sua resposta: <b>${sua}</b> · gabarito: <b>${q.g}</b></span>
      <span class="corr-pct" data-q="${q.id}" data-k="0"></span></div>`;
  }
  return `<li class="questao" data-id="${q.id}">${cab}${corpo}</li>`;
}

function htmlComunidadeInicial() {
  if (!E.nuvem.ativa) {
    return `<h3 class="card-sub">Comparação com outros estudantes</h3>
      <p class="mudo">A comparação com a média dos estudantes aparece quando a plataforma está conectada ao banco de
      estatísticas (Supabase).</p>`;
  }
  return '<h3 class="card-sub">Comparação com outros estudantes</h3><p class="mudo">Carregando médias…</p>';
}

async function carregarComunidade(t, qs) {
  const box = document.getElementById('comunidade');
  if (!box || !E.nuvem.ativa) return;
  try {
    const [stq, stm] = await Promise.all([E.nuvem.estatisticasQuestoes(t.questoes), E.nuvem.estatisticasMaterias()]);
    const minhas = Object.fromEntries(t.resultado.det.map((d) => [d.id, d]));
    // o servidor só agrega simulados com ao menos metade das questões respondidas (schema.sql)
    const respondidas = t.resultado.det.filter((d) => /[CE]/.test(d.marcas)).length;
    const tirarMinha = !!t.enviada && respondidas * 2 >= t.resultado.det.length;
    let somaMedia = 0, cobertas = 0, nTotal = 0;
    for (const s of stq) {
      const mine = minhas[s.questao_id];
      let n = Number(s.n);
      let media = Number(s.rq_medio);
      if (tirarMinha && mine && n > 0) {
        media = n > 1 ? (media * n - mine.rq) / (n - 1) : null;
        n -= 1;
      }
      if (n >= 1 && media !== null) {
        somaMedia += media;
        cobertas++;
        nTotal += n;
      }
      // percentuais por item
      if (n >= 3 && Array.isArray(s.pct_itens)) {
        s.pct_itens.forEach((p, k) => {
          if (p === null || p === undefined) return;
          let pct = Number(p);
          if (tirarMinha && mine) {
            const certo = mine.marcas[k] === 'C' ? 1 : 0;
            pct = ((pct / 100) * (n + 1) - certo) / n * 100;
          }
          const el = document.querySelector(`.corr-pct[data-q="${CSS.escape(s.questao_id)}"][data-k="${k}"]`);
          if (el) el.textContent = `${Math.round(Math.max(0, Math.min(100, pct)))}% acertaram`;
        });
      }
    }
    const mat = stm.find((x) => x.materia === t.materia);
    const r = t.resultado;
    let html = '<h3 class="card-sub">Comparação com outros estudantes</h3>';
    if (!cobertas && !(mat && Number(mat.n) > 1)) {
      html += '<p class="mudo">Ainda não há respostas suficientes de outros estudantes para estas questões. Volte mais tarde!</p>';
    } else {
      html += '<div class="comp-grade">';
      if (cobertas) {
        const esperado = (somaMedia / cobertas) * 10; // média por questão na escala de 10
        const dif = r.rp10 - esperado;
        html += `<div class="comp"><span class="comp-num">${N.fmtNum(esperado)}</span>
          <span class="comp-leg">média dos estudantes nestas mesmas questões (escala de 10; ${cobertas} de ${r.n} questões com dados, ${N.fmtInt(Math.round(nTotal / cobertas))} respostas por questão em média)</span>
          <span class="comp-dif ${dif >= 0 ? 'pos' : 'neg'}">você: ${N.fmtSinal(dif)}</span></div>`;
      }
      if (mat && Number(mat.n) > 1) {
        html += `<div class="comp"><span class="comp-num">${N.fmtNum(Number(mat.rp10_medio))}</span>
          <span class="comp-leg">média geral dos simulados de ${N.esc(N.MATERIAS[t.materia])} na plataforma (${N.fmtInt(mat.n)} simulados)</span></div>`;
      }
      html += '</div>';
    }
    // o envio para as médias começa desligado: o convite fica aqui, onde a comparação aparece
    if (!E.prefs.contribuir && !doCaderno(t)) {
      html += `<label class="opcao comp-convite"><input type="checkbox" id="comp-contribuir">
        Enviar meus resultados de forma anônima para estas médias</label>`;
    }
    box.innerHTML = html;
    const conv = document.getElementById('comp-contribuir');
    if (conv) {
      conv.addEventListener('change', () => {
        E.prefs.contribuir = conv.checked;
        N.gravarPrefs(E.prefs);
        if (conv.checked) enviarTentativa(t);
        toast(conv.checked ? 'Obrigado! Este e os próximos resultados entram nas médias.' : 'Seus resultados não serão enviados.');
      });
    }
  } catch (e) {
    console.warn(e);
    box.innerHTML = '<h3 class="card-sub">Comparação com outros estudantes</h3><p class="mudo">Não foi possível carregar as estatísticas agora.</p>';
  }
}

async function exportarImagem(t, est) {
  const r = t.resultado;
  const partes = [`${r.itens.c} itens certos`, `${r.itens.e} errados`, `${r.itens.b} em branco`];
  const extra = [];
  if (r.numericas.total) extra.push(`Numéricas: ${r.numericas.c} de ${r.numericas.total}`);
  extra.push(`Tempo: ${N.fmtDuracao(t.duracao_s)}`);
  const dados = {
    materia: N.MATERIAS[t.materia],
    data: N.fmtData(t.fim, false),
    n: r.n,
    rp10: r.rp10,
    rpTexto: N.fmtNum(r.rp10),
    est,
    pctTexto: !est ? '' : est.pct < 0.01 ? 'Abaixo de 99% dos candidatos' : `Acima de ${textoPercentil(est.pct)} dos candidatos`,
    posTexto: est
      ? est.pos
        ? `Posição estimada ~${N.fmtInt(est.pos)}ª de ${N.fmtInt(est.candidatos)} · EP ${N.fmtSinal(est.ep)}`
        : `${relacaoMedia(est, r.rp10)} (${N.fmtNum(est.media)}) · EP ${N.fmtSinal(est.ep)}`
      : '',
    itensTexto: partes.join(' · '),
    extraTexto: extra.join(' · '),
    url: URL_APP,
    provisorio: !!REF.provisorio,
    edicao: REF.edicao ? `ANPEC ${REF.edicao}` : '',
    chamadaTitulo: 'Simulados ANPEC gratuitos',
    chamadaTexto: (() => {
      const b = resumoBanco();
      return `${N.fmtInt(b.total)} questões reais de ${b.anoMin} a ${b.anoMax} · correção oficial`;
    })(),
  };
  let blob;
  try {
    blob = await gerarImagemStories(dados);
  } catch (e) {
    return toast('Não foi possível gerar a imagem: ' + e.message, 'erro');
  }
  const url = URL.createObjectURL(blob);
  const nome = `simulado-anpec-${t.materia.toLowerCase()}-${dataArquivo(t.fim)}.png`;
  const podeCompartilhar = !!(navigator.canShare && navigator.canShare({ files: [new File([blob], nome, { type: 'image/png' })] }));
  const link = linkPlataforma();
  abrirModal({
    titulo: 'Imagem para os Stories',
    corpo: `<img class="preview-img preview-story" src="${url}" width="1080" height="1920"
        alt="Prévia da imagem com o resultado do simulado e o endereço da plataforma">
      <p class="nota">Formato 1080 × 1920, para os Stories do Instagram. Para quem vir o story chegar direto aos
      simulados, adicione o adesivo <strong>Link</strong> com o endereço <strong>${N.esc(link.replace(/^https?:\/\//, ''))}</strong>.</p>`,
    acoes: [
      { rotulo: 'Copiar link', fechar: false, fn: async () => toast((await copiarTexto(link)) ? 'Link copiado.' : 'Não foi possível copiar o link.', '') },
      ...(podeCompartilhar
        ? [{ rotulo: 'Compartilhar', primario: true, fechar: false, fn: () => compartilharBlob(blob, nome, 'Meu simulado ANPEC').catch(() => {}) }]
        : []),
      { rotulo: 'Baixar imagem', primario: !podeCompartilhar, fechar: false, fn: () => baixarBlob(blob, nome) },
    ],
    aoFechar: () => URL.revokeObjectURL(url),
  });
}

function linkPlataforma() {
  return CFG.appUrl || location.origin + location.pathname;
}

async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

// ===========================================================================
// Caderno de erros (dados e revisão espaçada em caderno.js)
// ===========================================================================
const NOME_RESULTADO = { C: 'acertou', E: 'errou', P: 'acertou em parte' };
// filtros e escolhas da página, mantidos enquanto a página fica aberta
const estadoCaderno = { mat: '', est: 'ativas', simMat: '', simSel: 'revisar', simN: 10, simCrono: false };

function nomeMotivo(m) {
  const x = C.MOTIVOS.find((y) => y[0] === m);
  return x ? x[1] : '';
}

/** "Revisar hoje", "Atrasada há 2 dias", "Revisar em 5 dias"… */
function textoEstado(s) {
  if (s.estado === 'dominada') return 'Dominada';
  if (s.estado === 'arquivada') return 'Fora das revisões';
  const d = C.diasAte(s.prox);
  if (d < -30) return 'Atrasada há mais de um mês';
  if (d < 0) return `Atrasada há ${-d} dia${d === -1 ? '' : 's'}`;
  if (d === 0) return 'Revisar hoje';
  if (d === 1) return 'Revisar amanhã';
  return `Revisar em ${d} dias`;
}

/** A questão está no caderno: errada alguma vez (e não tirada das revisões depois) ou guardada à mão. */
function estaNoCaderno(id) {
  const a = C.lerCaderno().itens[id];
  const s = C.situacao(id, C.tentativasPorQuestao(N.lerHistorico())[id], a);
  return !!s && s.estado !== 'arquivada';
}

function rotuloBotaoCaderno(id) {
  const a = C.lerCaderno().itens[id];
  if (a && !a.arquivada) return { txt: 'No caderno ✓', no: true };
  return { txt: estaNoCaderno(id) ? 'Anotar no caderno' : 'Guardar no caderno', no: false };
}

function htmlBotaoCaderno(id) {
  const r = rotuloBotaoCaderno(id);
  return `<button type="button" class="link-btn q-caderno${r.no ? ' no-caderno' : ''}" data-caderno="${id}">${r.txt}</button>`;
}

function ligarBotoesCaderno(raiz) {
  raiz.querySelectorAll('[data-caderno]').forEach((b) =>
    b.addEventListener('click', () =>
      abrirAnotacao(b.dataset.caderno, () => {
        const r = rotuloBotaoCaderno(b.dataset.caderno);
        b.textContent = r.txt;
        b.classList.toggle('no-caderno', r.no);
      })
    )
  );
  raiz.querySelectorAll('[data-reportar]').forEach((b) => {
    if (b.dataset.ligado) return;
    b.dataset.ligado = '1';
    b.addEventListener('click', () => abrirReporte(E.porId[b.dataset.reportar], b));
  });
}

/** Janela para guardar a questão no caderno, anotar o motivo e marcar como favorita. */
function abrirAnotacao(id, aoMudar) {
  const q = E.porId[id];
  const a = C.lerCaderno().itens[id] || null;
  const noCaderno = estaNoCaderno(id);
  const tema = q ? nomeTema(q) : '';
  const explica = a && a.arquivada
    ? 'Esta questão está fora das revisões. Ao salvar, ela volta.'
    : a
      ? 'Esta questão já está no seu caderno.'
      : noCaderno
        ? 'Como você errou, ela já entrou no caderno sozinha. Anote o motivo para lembrar depois.'
        : 'Ela entra no caderno e volta para revisão amanhã.';
  const acoes = [{ rotulo: 'Cancelar' }];
  if (noCaderno) {
    acoes.push({
      rotulo: 'Tirar das revisões',
      fn: () => {
        C.anotar(id, { arquivada: Date.now() });
        toast('Fora das revisões. Ela continua no caderno, no filtro "Fora das revisões".');
        if (aoMudar) aoMudar();
      },
    });
  }
  let m = null;
  acoes.push({
    rotulo: 'Salvar',
    primario: true,
    fn: () => {
      const el = m.el;
      C.anotar(id, {
        motivo: el.querySelector('#cad-motivo').value || null,
        nota: el.querySelector('#cad-nota').value.trim(),
        fav: el.querySelector('#cad-fav').checked,
        arquivada: null,
      });
      toast('Salvo no caderno.');
      if (aoMudar) aoMudar();
    },
  });
  m = abrirModal({
    titulo: q ? `Caderno · ANPEC ${q.a}, questão ${q.n}` : 'Caderno',
    corpo: `<p class="mudo">${N.esc(N.MATERIAS[id.split('_')[0]] || '')}${tema ? ' · ' + N.esc(tema) : ''}</p>
      <p>${explica}</p>
      <div class="campo"><label class="rotulo" for="cad-motivo">Por que errou ou quer revisar? <span class="mudo">(opcional)</span></label>
        <select id="cad-motivo"><option value="">Escolha um motivo</option>
          ${C.MOTIVOS.map(([v, r]) => `<option value="${v}" ${a && a.motivo === v ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
      <div class="campo"><label class="rotulo" for="cad-nota">Anotação <span class="mudo">(opcional)</span></label>
        <textarea id="cad-nota" rows="3" maxlength="1000" placeholder="Ex.: revisar a diferença entre os índices de Laspeyres e Paasche.">${N.esc(a ? a.nota : '')}</textarea></div>
      <label class="opcao"><input type="checkbox" id="cad-fav" ${a && a.fav ? 'checked' : ''}> Favorita, para consultar depois</label>`,
    acoes,
  });
}

/** Começa um simulado só com estas questões do caderno (mesma prova, correção e histórico). */
async function comecarDoCaderno(mat, ids, cronometro = false) {
  await carregarBanco(mat);
  const pool = ids.map((id) => E.porId[id]).filter(Boolean);
  if (!pool.length) return toast('Nenhuma questão disponível.', 'erro');
  comecarSimulado({ ...configPadrao(mat), n: pool.length, cronometro, origem: 'caderno' }, pool);
}

function htmlItemCaderno(s) {
  const q = E.porId[s.id];
  const tema = q ? nomeTema(q) : '';
  const ult = s.ultima ? `última vez: ${NOME_RESULTADO[s.ultima.r]} em ${N.fmtData(s.ultima.em, false)}` : '';
  const a = s.anotacao;
  return `<li class="cad-item est-${s.estado}" data-id="${s.id}">
    <div class="cad-cab"><span class="cad-tit">${q ? `ANPEC ${q.a} · questão ${q.n}` : N.esc(s.id)}</span>
      <span class="cad-estado">${textoEstado(s)}</span></div>
    <p class="cad-meta">${N.esc(N.MATERIAS[s.materia] || s.materia)}${tema ? ' · ' + N.esc(tema) : ''}</p>
    <p class="cad-hist">${s.tentativas} tentativa${s.tentativas === 1 ? '' : 's'} · ${s.erros} erro${s.erros === 1 ? '' : 's'}${ult ? ' · ' + ult : ''}${s.fav ? ' · <span class="cad-fav">★ favorita</span>' : ''}</p>
    ${a && (a.motivo || a.nota) ? `<p class="cad-nota">${a.motivo ? `<strong>${N.esc(nomeMotivo(a.motivo))}.</strong> ` : ''}${N.esc(a.nota || '')}</p>` : ''}
    <div class="cad-acoes">
      ${q ? `<button type="button" class="btn btn-sec btn-peq" data-refazer="${s.id}">Refazer</button>` : ''}
      ${q && s.ultima ? `<button type="button" class="link-btn" data-ver="${s.id}" aria-expanded="false">Ver a última correção</button>` : ''}
      <button type="button" class="link-btn" data-anotar="${s.id}">Anotar</button>
      ${s.estado === 'arquivada' ? `<button type="button" class="link-btn" data-reativar="${s.id}">Voltar às revisões</button>` : ''}
    </div>
    <div class="cad-questao" hidden></div>
  </li>`;
}

const FILTROS_CADERNO = [
  ['ativas', 'Para revisar e em revisão', (s) => s.estado === 'revisar' || s.estado === 'aguardando'],
  ['revisar', 'Para revisar hoje', (s) => s.estado === 'revisar'],
  ['repetidos', 'Erradas mais de uma vez', (s) => s.erros >= 2 && s.estado !== 'arquivada'],
  ['dominada', 'Dominadas', (s) => s.estado === 'dominada'],
  ['favoritas', 'Favoritas', (s) => s.fav],
  ['arquivada', 'Fora das revisões', (s) => s.estado === 'arquivada'],
  ['todas', 'Todas', () => true],
];

async function viewCaderno() {
  app.innerHTML = '<p class="carregando">Carregando o caderno…</p>';
  const mats0 = [...new Set(C.montarCaderno(N.lerHistorico()).map((s) => s.materia))].filter((m) => N.MATERIAS[m]);
  try {
    await Promise.all(mats0.map(carregarBanco));
  } catch (e) {
    console.warn(e);
  }
  if (location.hash.replace(/^#\/?/, '').split('/')[0] !== 'caderno') return; // saiu durante o carregamento
  // calculado de novo: ao carregar um banco, um gabarito corrigido pode mudar o histórico
  const lista = C.ordenar(C.montarCaderno(N.lerHistorico()));
  const topo = `<section class="inicio-topo">
      <h1 class="page-title">Caderno</h1>
      <p class="lead-sm cad-lead">As questões que você erra entram aqui sozinhas; outras, você guarda na correção. Cada uma
        volta para revisão ${C.INTERVALOS.slice(0, -1).join(', ')} e ${C.INTERVALOS[C.INTERVALOS.length - 1]} dias depois, e fica
        dominada com ${C.ACERTOS_PARA_DOMINAR} acertos seguidos em pelo menos ${C.DIAS_PARA_DOMINAR} dias.</p>
    </section>`;
  if (!lista.length) {
    app.innerHTML = `${topo}
      <section class="card cad-vazio-card">
        <h2 class="card-title">Seu caderno está vazio</h2>
        <p class="mudo">Quando você errar uma questão num simulado, ela aparece aqui. Na correção, o botão
          <strong>Guardar no caderno</strong> guarda qualquer outra.</p>
        <a class="btn" href="#/">Começar um simulado</a>
      </section>`;
    return;
  }

  const mats = [...new Set(lista.map((s) => s.materia))].filter((m) => N.MATERIAS[m]);
  const hoje = lista.filter((s) => s.estado === 'revisar' && E.porId[s.id]);
  const porMat = mats.map((m) => [m, hoje.filter((s) => s.materia === m)]).filter(([, l]) => l.length);
  const proxima = lista.filter((s) => s.estado === 'aguardando').sort((a, b) => a.prox - b.prox)[0];
  const ativos = lista.filter((s) => s.estado !== 'arquivada').length;
  const conta = (f) => lista.filter(f).length;
  if (!mats.includes(estadoCaderno.simMat)) estadoCaderno.simMat = (porMat[0] && porMat[0][0]) || mats[0];

  app.innerHTML = `${topo}
    <section class="card cad-hoje">
      ${hoje.length
        ? `<h2 class="card-title">${hoje.length} ${hoje.length === 1 ? 'questão' : 'questões'} para revisar hoje</h2>
          <ul class="cad-hoje-lista">${porMat
            .map(([m, l]) => `<li><span class="cad-hoje-mat">${N.esc(N.MATERIAS[m])}</span>
              <span class="mudo">${l.length} ${l.length === 1 ? 'questão' : 'questões'}</span>
              <button type="button" class="btn btn-peq" data-revisar="${m}">Revisar</button></li>`)
            .join('')}</ul>`
        : `<h2 class="card-title">Tudo em dia</h2>
          <p class="mudo">Nenhuma revisão para hoje.${proxima ? ` A próxima: ${textoEstado(proxima).replace('Revisar ', '')}.` : ''}</p>`}
      <p class="cad-resumo"><strong>${ativos}</strong> no caderno · <strong>${conta((s) => s.estado === 'revisar')}</strong> para revisar ·
        <strong>${conta((s) => s.erros >= 2 && s.estado !== 'arquivada')}</strong> erradas mais de uma vez ·
        <strong>${conta((s) => s.estado === 'dominada')}</strong> dominadas</p>
    </section>

    <section class="card">
      <h2 class="card-title">Simulado com o caderno</h2>
      <div class="cad-form">
        <div class="campo"><label class="rotulo" for="cad-sim-mat">Prova</label>
          <select id="cad-sim-mat">${mats.map((m) => `<option value="${m}" ${m === estadoCaderno.simMat ? 'selected' : ''}>${N.esc(N.MATERIAS[m])}</option>`).join('')}</select></div>
        <div class="campo"><label class="rotulo" for="cad-sim-sel">Quais questões</label>
          <select id="cad-sim-sel">${C.SELECOES.map(([v, r]) => `<option value="${v}" ${v === estadoCaderno.simSel ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
        <div class="campo"><label class="rotulo" for="cad-sim-n">Quantas</label>
          <select id="cad-sim-n">${[5, 10, 15, 20].map((n) => `<option value="${n}" ${n === estadoCaderno.simN ? 'selected' : ''}>até ${n}</option>`).join('')}</select></div>
      </div>
      <label class="opcao"><input type="checkbox" id="cad-sim-crono" ${estadoCaderno.simCrono ? 'checked' : ''}> Com o tempo oficial (${MIN_POR_Q} min por questão)</label>
      <div class="cad-sim-pe">
        <span class="resumo-pool" id="cad-sim-info" aria-live="polite"></span>
        <button type="button" class="btn" id="cad-sim-comecar">Começar</button>
      </div>
    </section>

    <section class="secao cad-secao">
      <div class="section-header-row"><h2 class="section-title">Questões</h2>
        <div class="cad-filtros">
          <label class="sr-only" for="cad-fil-mat">Prova</label>
          <select id="cad-fil-mat"><option value="">Todas as provas</option>
            ${mats.map((m) => `<option value="${m}" ${m === estadoCaderno.mat ? 'selected' : ''}>${N.esc(N.MATERIAS[m])}</option>`).join('')}</select>
          <label class="sr-only" for="cad-fil-est">Situação</label>
          <select id="cad-fil-est">${FILTROS_CADERNO.map(([v, r]) => `<option value="${v}" ${v === estadoCaderno.est ? 'selected' : ''}>${r}</option>`).join('')}</select>
        </div></div>
      <ul class="cad-lista" id="cad-lista"></ul>
    </section>
    <p class="nota">O caderno fica neste navegador, com o histórico. Para guardar uma cópia ou levar para outro aparelho, use
      <a href="#/historico">Histórico</a> → Exportar tudo: o arquivo leva o caderno junto.</p>`;

  const elLista = document.getElementById('cad-lista');
  const desenharLista = () => {
    const f = (FILTROS_CADERNO.find((x) => x[0] === estadoCaderno.est) || FILTROS_CADERNO[0])[2];
    const vis = lista.filter((s) => (!estadoCaderno.mat || s.materia === estadoCaderno.mat) && f(s));
    elLista.innerHTML = vis.length ? vis.map(htmlItemCaderno).join('') : '<li class="cad-vazio">Nenhuma questão com esse filtro.</li>';
  };
  const escolhidasSimulado = () => {
    const sel = (C.SELECOES.find((x) => x[0] === estadoCaderno.simSel) || C.SELECOES[0])[2];
    return lista.filter((s) => s.materia === estadoCaderno.simMat && sel(s) && E.porId[s.id]);
  };
  const desenharSimulado = () => {
    const todas = escolhidasSimulado();
    const n = Math.min(estadoCaderno.simN, todas.length);
    const info = document.getElementById('cad-sim-info');
    document.getElementById('cad-sim-comecar').disabled = !n;
    info.innerHTML = !todas.length
      ? '<span class="aviso-txt">Nenhuma questão com essas escolhas.</span>'
      : todas.length <= estadoCaderno.simN
        ? `Há <strong>${todas.length}</strong> ${todas.length === 1 ? 'questão' : 'questões'} com essas escolhas: o simulado terá ${todas.length}.`
        : `<strong>${todas.length}</strong> questões com essas escolhas; entram as ${n} mais urgentes.`;
  };
  desenharLista();
  desenharSimulado();

  const aoMudar = (id, chave, conv = (v) => v) =>
    document.getElementById(id).addEventListener('change', (ev) => {
      estadoCaderno[chave] = conv(ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value);
      if (chave === 'mat' || chave === 'est') desenharLista();
      else desenharSimulado();
    });
  aoMudar('cad-fil-mat', 'mat');
  aoMudar('cad-fil-est', 'est');
  aoMudar('cad-sim-mat', 'simMat');
  aoMudar('cad-sim-sel', 'simSel');
  aoMudar('cad-sim-n', 'simN', Number);
  aoMudar('cad-sim-crono', 'simCrono');
  document.getElementById('cad-sim-comecar').addEventListener('click', () => {
    const ids = escolhidasSimulado().slice(0, estadoCaderno.simN).map((s) => s.id);
    comecarDoCaderno(estadoCaderno.simMat, ids, estadoCaderno.simCrono);
  });
  app.querySelectorAll('[data-revisar]').forEach((b) =>
    b.addEventListener('click', () => {
      const ids = hoje.filter((s) => s.materia === b.dataset.revisar).slice(0, 20).map((s) => s.id);
      comecarDoCaderno(b.dataset.revisar, ids, false);
    })
  );

  elLista.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b || !elLista.contains(b)) return;
    if (b.dataset.refazer) {
      comecarDoCaderno(b.dataset.refazer.split('_')[0], [b.dataset.refazer], false);
    } else if (b.dataset.anotar) {
      abrirAnotacao(b.dataset.anotar, viewCaderno);
    } else if (b.dataset.reativar) {
      C.anotar(b.dataset.reativar, { arquivada: null });
      toast('De volta às revisões.');
      viewCaderno();
    } else if (b.dataset.ver) {
      const caixa = b.closest('.cad-item').querySelector('.cad-questao');
      const abrir = caixa.hidden;
      caixa.hidden = !abrir;
      b.setAttribute('aria-expanded', String(abrir));
      b.textContent = abrir ? 'Esconder a correção' : 'Ver a última correção';
      if (abrir && !caixa.childElementCount) {
        const s = lista.find((x) => x.id === b.dataset.ver);
        const t = N.lerHistorico().tentativas.find((x) => x.id === s.ultima.tentativa);
        const q = E.porId[s.id];
        if (!t || !q) {
          caixa.innerHTML = '<p class="mudo">Esse simulado não está mais no histórico deste navegador.</p>';
          return;
        }
        caixa.innerHTML = `<ol class="questoes correcao">${htmlQuestaoCorrecao(q, t.questoes.indexOf(q.id), t)}</ol>`;
        renderTex(caixa);
        ligarBotoesCaderno(caixa);
      }
    }
  });
}

// ===========================================================================
// Histórico
// ===========================================================================
function viewHistorico() {
  const hist = N.lerHistorico();
  const temCaderno = Object.keys(C.lerCaderno().itens).length > 0;
  const linhas = hist.tentativas
    .map((t) => {
      const r = t.resultado;
      const est = N.estimarPosicao(r.rp10, REF.provas && REF.provas[t.materia], REF.candidatos);
      return `<tr>
        <td data-th="Data">${N.fmtData(t.fim)}</td>
        <td data-th="Prova"><span class="tab-prova">${N.esc(N.MATERIAS[t.materia] || t.materia)}</span>${
          doCaderno(t) ? ' <span class="tag-caderno">caderno</span>' : ''}</td>
        <td data-th="Questões" class="num">${r.n}</td>
        <td data-th="Resultado" class="num"><strong>${N.fmtNum(r.rp10)}</strong></td>
        <td data-th="Percentil" class="num">${est ? textoPercentil(est.pct) : '—'}</td>
        <td data-th="Tempo" class="num">${N.fmtDuracao(t.duracao_s)}${
          (t.duracao_s || 0) > MAX_HORAS_SIMULADO * 3600
            ? `<span class="tempo-limite">conta ${MAX_HORAS_SIMULADO} h nas horas</span>`
            : ''
        }</td>
        <td><a href="#/resultado/${encodeURIComponent(t.id)}">ver correção</a></td>
      </tr>`;
    })
    .join('');
  const logado = E.usuario
    ? `<p class="nota">Conectado como <strong>${N.esc(E.usuario.email || '')}</strong> — o histórico é sincronizado entre seus aparelhos.</p>`
    : loginAtivo()
      ? `<p class="nota">O histórico fica neste navegador. <button type="button" class="link-btn" data-entrar>Entre com seu e-mail</button> para sincronizar entre aparelhos.</p>`
      : '<p class="nota">O histórico fica salvo apenas neste navegador. Exporte de vez em quando para guardar uma cópia.</p>';

  app.innerHTML = `
    <section class="hero hero-sm">
      <h1 class="page-title">Histórico</h1>
      <p class="lead">${hist.tentativas.length ? `${hist.tentativas.length} simulado${hist.tentativas.length > 1 ? 's' : ''} entregue${hist.tentativas.length > 1 ? 's' : ''}.` : 'Você ainda não entregou nenhum simulado.'}</p>
      ${logado}
    </section>
    ${hist.tentativas.length ? `<section class="academic-section secao">
      <div class="section-header-row"><h2 class="section-title">Sua evolução</h2>
        <label class="evo-filtro"><span class="sr-only">Prova</span><select id="evo-materia">
          <option value="">Todas as provas</option>
          ${E.manifest.materias.filter((m) => hist.tentativas.some((t) => t.materia === m.id))
            .map((m) => `<option value="${m.id}">${N.esc(m.nome)}</option>`).join('')}
        </select></label></div>
      <div id="evo-corpo">${htmlEvolucao(hist, '')}</div>
    </section>` : ''}
    <section class="academic-section secao">
      <div class="section-header-row"><h2 class="section-title">Questões resolvidas</h2></div>
      ${htmlProgresso(hist)}
    </section>
    ${hist.tentativas.length ? `<section class="academic-section secao">
      <div class="section-header-row"><h2 class="section-title">Simulados</h2></div>
      <div class="tabela-wrap tabela-hist-wrap"><table class="tabela tabela-hist">
        <thead><tr><th>Data</th><th>Prova</th><th class="num">Questões</th><th class="num">Resultado (/10)</th><th class="num">Percentil</th><th class="num">Tempo</th><th></th></tr></thead>
        <tbody>${linhas}</tbody></table></div>
    </section>` : ''}
    <section class="academic-section secao">
      <div class="section-header-row"><h2 class="section-title">Seus dados</h2></div>
      <label class="opcao"><input type="checkbox" id="pref-contribuir" ${E.prefs.contribuir ? 'checked' : ''}>
        Enviar meus resultados de forma anônima para as médias da comunidade</label>
      <p class="nota guarda-dados">O navegador pode apagar o histórico e o caderno (limpeza de dados, aba anônima, outro
        aparelho). Para não perder nada: <strong>exporte tudo</strong> aqui de vez em quando; o arquivo leva os
        simulados e as anotações do caderno. Para recuperar, <strong>importe os arquivos</strong>: dá para escolher
        vários de uma vez, simulados repetidos são ignorados e, depois, exportar tudo junta o histórico em um único
        arquivo para a próxima vez.</p>
      <div class="acoes-linha">
        <button type="button" class="btn btn-sec btn-peq" id="btn-exportar" ${hist.tentativas.length || temCaderno ? '' : 'disabled'}>Exportar tudo em um arquivo (.json)</button>
        <label class="btn btn-sec btn-peq" for="inp-importar" tabindex="0">Importar arquivos (.json)</label>
        <input type="file" id="inp-importar" accept="application/json,.json" multiple hidden>
        ${E.usuario ? '<button type="button" class="btn btn-sec btn-peq" id="btn-sync">Sincronizar agora</button>' : ''}
        <button type="button" class="btn btn-perigo btn-peq" id="btn-limpar" ${hist.tentativas.length || temCaderno ? '' : 'disabled'}>Apagar histórico</button>
      </div>
    </section>
  `;
  ligarBotoesEntrar();
  const selEvo = document.getElementById('evo-materia');
  if (selEvo) {
    selEvo.addEventListener('change', () => {
      document.getElementById('evo-corpo').innerHTML = htmlEvolucao(N.lerHistorico(), selEvo.value);
    });
  }
  document.getElementById('pref-contribuir').addEventListener('change', (ev) => {
    E.prefs.contribuir = ev.target.checked;
    N.gravarPrefs(E.prefs);
    toast(ev.target.checked ? 'Obrigado! Seus próximos resultados entram nas médias.' : 'Seus resultados não serão mais enviados.');
  });
  document.getElementById('btn-exportar').addEventListener('click', () => {
    const h = N.lerHistorico();
    const cad = C.lerCaderno();
    const nCad = Object.keys(cad.itens).length;
    baixarHistorico(h.tentativas, `historico-simulados-anpec-${dataArquivo(Date.now())}.json`, nCad ? cad : null);
    toast(`${h.tentativas.length} simulado${h.tentativas.length === 1 ? '' : 's'}${nCad ? ` e ${nCad} anotaç${nCad === 1 ? 'ão' : 'ões'} do caderno` : ''} em um único arquivo.`);
  });
  const inpImportar = document.getElementById('inp-importar');
  inpImportar.previousElementSibling.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); inpImportar.click(); }
  });
  inpImportar.addEventListener('change', async (ev) => {
    const arquivos = [...ev.target.files];
    ev.target.value = '';
    if (!arquivos.length) return;
    const antes = new Set(N.lerHistorico().tentativas.map((t) => t.id));
    const lidas = [];
    const ruins = [];
    let cadNovas = 0;
    for (const f of arquivos) {
      try {
        const dados = JSON.parse(await f.text());
        const lista = Array.isArray(dados) ? dados : dados && Array.isArray(dados.tentativas) ? dados.tentativas : null;
        const cad = dados && !Array.isArray(dados) && dados.caderno && typeof dados.caderno.itens === 'object' ? dados.caderno : null;
        if (!lista && !cad) throw new Error('sem simulados');
        if (lista) lidas.push(...lista.filter((t) => t && t.id && t.materia && Array.isArray(t.questoes) && t.resultado));
        if (cad) {
          const r = C.mesclarCadernos(C.lerCaderno(), cad);
          C.gravarCaderno(r.caderno);
          cadNovas += r.novas;
        }
      } catch {
        ruins.push(f.name);
      }
    }
    const novas = new Set(lidas.map((t) => t.id).filter((id) => !antes.has(id)));
    if (lidas.length) {
      N.gravarHistorico(N.mesclarHistoricos(N.lerHistorico(), { tentativas: lidas }));
      sincronizar();
    }
    const arq = `${arquivos.length} arquivo${arquivos.length === 1 ? '' : 's'}`;
    let msg = novas.size
      ? `${novas.size} simulado${novas.size === 1 ? '' : 's'} novo${novas.size === 1 ? '' : 's'} de ${arq}.`
      : `Nenhum simulado novo em ${arq}.`;
    const repetidas = new Set(lidas.map((t) => t.id)).size - novas.size;
    if (repetidas) msg += ` ${repetidas} já estava${repetidas === 1 ? '' : 'm'} no histórico.`;
    if (cadNovas) msg += ` ${cadNovas} anotaç${cadNovas === 1 ? 'ão nova' : 'ões novas'} no caderno.`;
    if (ruins.length) msg += ` Não foi possível ler: ${ruins.join(', ')}.`;
    if (novas.size && arquivos.length > 1) msg += ' Exporte tudo para guardar em um único arquivo.';
    toast(msg, ruins.length && !lidas.length ? 'erro' : undefined);
    viewHistorico();
  });
  const bs = document.getElementById('btn-sync');
  if (bs) bs.addEventListener('click', () => sincronizar(false).then(viewHistorico));
  document.getElementById('btn-limpar').addEventListener('click', async () => {
    const ok = await confirmar({
      titulo: 'Apagar o histórico?',
      texto: E.usuario
        ? 'Os simulados serão apagados deste navegador e da sua conta, e o caderno, deste navegador. Não é possível desfazer.'
        : 'Os simulados e o caderno serão apagados deste navegador. Não é possível desfazer (exporte antes, se quiser guardar).',
      sim: 'Apagar',
      nao: 'Cancelar',
      perigo: true,
    });
    if (!ok) return;
    N.gravarHistorico({ versao: 1, tentativas: [] });
    C.gravarCaderno({ versao: 1, itens: {} });
    if (E.usuario) {
      try {
        await E.nuvem.enviarProgresso({ versao: 1, tentativas: [] });
      } catch (e) {
        toast('Apagado aqui, mas não na conta: ' + e.message, 'erro');
      }
    }
    viewHistorico();
  });
}


function faixaAnos(anos) {
  const a = [...anos].sort((x, y) => x - y);
  const seguidos = a.every((v, i) => i === 0 || v === a[i - 1] + 1);
  if (a.length === 2) return `${a[0]} e ${a[1]}`;
  return a.length > 2 && seguidos ? `${a[0]} a ${a[a.length - 1]}` : a.join(', ');
}

// Por que a prova começa no ano em que começa (anos transcritos que ficaram de fora do banco).
function motivoInicio(info) {
  const fora = info.fora || {};
  const inicio = Math.min(...Object.keys(info.anos).map(Number));
  const antes = (lista) => (lista || []).filter((a) => a < inicio);
  const disc = antes(fora.discursivas);
  const semGab = antes(fora.semGabarito);
  const todos = [...disc, ...semGab];
  if (!todos.length) return '';
  const desde = Math.min(...todos);
  const partes = [];
  if (disc.length) partes.push(`de ${faixaAnos(disc).replace(' a ', ' até ')} a prova era discursiva (sem itens V/F)`);
  if (semGab.length) partes.push(`das provas de ${faixaAnos(semGab)} não há gabarito oficial`);
  return `A prova de ${info.nome} existe desde ${desde}, mas aqui as questões começam em ${inicio}: ${partes.join('; ')}.`;
}

// ===========================================================================
// Apoio (Pix)
// ===========================================================================
function pixConfigurado() {
  return !!(CFG.pix && String(CFG.pix.chave || '').trim());
}

// Faixa discreta de apoio no topo de todas as páginas (menos a própria página "Apoiar") e, com QR Code e
// chave, no alto do PDF impresso. O QR Code na tela fica nos cartões de apoio (início e fim do resultado),
// só no computador: o celular não lê o próprio QR Code.
const TELA_COM_QR = window.matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)');
let qrApoio = null;

function montarFaixaApoio() {
  const faixa = document.getElementById('faixa-apoio');
  if (!faixa || !pixConfigurado()) return;
  const codigo = brCode(CFG.pix);
  faixa.innerHTML = `<div class="faixa-inner">
      <div class="faixa-qr" id="faixa-qr"></div>
      <div class="faixa-txt">
        <strong><span class="faixa-longo">Os simulados são gratuitos. Apoie com qualquer valor e ajude a manter a plataforma no ar.</span><span
          class="faixa-curto nao-imprimir">Gratuito e mantido por quem apoia.</span></strong>
        <span class="faixa-impressao">Pix: aponte a câmera do app do banco para o QR Code ou use a chave aleatória
          <code>${N.esc(CFG.pix.chave)}</code>. Você escolhe o valor.</span>
      </div>
      <a class="faixa-link nao-imprimir" href="#/apoiar">Apoiar com Pix</a>
    </div>`;
  // o QR Code da faixa só vai para o PDF: é gerado na hora de imprimir
  qrApoio = () => {
    const box = document.getElementById('faixa-qr');
    return qrSvg(codigo, 96)
      .then((svg) => { box.innerHTML = svg; })
      .catch(() => box.closest('.faixa-inner').classList.add('sem-qr'));
  };
  window.addEventListener('beforeprint', () => qrApoioPronto());
}

/** Cartão de apoio com o QR Code Pix (no computador) e o botão de copiar o código. */
function htmlApoioCartao() {
  if (!pixConfigurado()) return '';
  return `<section class="apoio-cartao nao-imprimir" aria-labelledby="apoio-tit">
    <div class="apoio-qr" data-pix-qr></div>
    <div class="apoio-txt">
      <h2 id="apoio-tit">Apoie o projeto</h2>
      <p>Os simulados são gratuitos. Qualquer valor ajuda a manter o site no ar e as questões
        revisadas.<span class="so-qr"> Use o QR Code ou copie o código Pix.</span></p>
      <div class="apoio-acoes">
        <button type="button" class="btn" data-copiar-pix>Copiar código Pix</button>
        <a class="btn btn-sec" href="#/apoiar">Ver a chave Pix</a>
      </div>
    </div>
  </section>`;
}

function ligarApoioCartao() {
  const cartao = app.querySelector('.apoio-cartao');
  if (!cartao) return;
  const codigo = brCode(CFG.pix);
  cartao.querySelector('[data-copiar-pix]').addEventListener('click', async () => {
    toast((await copiarTexto(codigo)) ? 'Código Pix copiado.' : 'Não foi possível copiar o código.');
  });
  if (!TELA_COM_QR.matches) return;
  qrSvg(codigo, 116)
    .then((svg) => { cartao.querySelector('[data-pix-qr]').innerHTML = svg; })
    .catch(() => cartao.classList.add('sem-qr'));
}
// Garante o QR Code da faixa (para o PDF); espera no máximo 3 s pela biblioteca.
let qrApoioPromessa = null;
function qrApoioPronto() {
  if (!qrApoio) return Promise.resolve();
  if (!qrApoioPromessa) qrApoioPromessa = qrApoio();
  return Promise.race([qrApoioPromessa, new Promise((r) => setTimeout(r, 3000))]);
}

function mostrarFaixaApoio(visivel) {
  const faixa = document.getElementById('faixa-apoio');
  if (faixa) faixa.hidden = !visivel || !pixConfigurado();
}

async function viewApoiar() {
  if (!pixConfigurado()) {
    app.innerHTML = `<section class="hero hero-sm"><h1 class="page-title">Apoiar</h1>
      <p class="lead">As doações via Pix ainda não foram configuradas nesta instalação.</p></section>`;
    return;
  }
  const codigo = brCode(CFG.pix);
  app.innerHTML = `
    <section class="hero hero-sm">
      <h1 class="page-title">Apoie os Simulados ANPEC</h1>
      <p class="lead">O acesso é e continuará gratuito. Apoie com qualquer valor simbólico e mantenha a plataforma
      funcionando: as contribuições cobrem hospedagem, banco de dados e o tempo de revisão das questões. Obrigado!</p>
    </section>
    <section class="card pix">
      <div class="pix-qr" id="pix-qr" aria-busy="true"><span class="mudo">Gerando QR Code…</span></div>
      <div class="pix-info">
        <h2 class="card-title">Pix</h2>
        <p>Aponte a câmera do app do seu banco para o QR Code ou use o código “copia e cola”. Você escolhe o valor.</p>
        <dl class="pix-dados">${CFG.pix.nome ? `<dt>Recebedor</dt><dd>${N.esc(CFG.pix.nome)}</dd>` : ''}<dt>Chave aleatória</dt><dd><code>${N.esc(CFG.pix.chave)}</code></dd></dl>
        <label class="rotulo" for="pix-codigo">Pix copia e cola</label>
        <textarea id="pix-codigo" class="pix-codigo" rows="3" readonly>${N.esc(codigo)}</textarea>
        <button type="button" class="btn" id="btn-copiar-pix">Copiar código</button>
      </div>
    </section>
  `;
  document.getElementById('btn-copiar-pix').addEventListener('click', async () => {
    toast((await copiarTexto(codigo)) ? 'Código Pix copiado.' : 'Não foi possível copiar: selecione o código e copie.');
  });
  try {
    const box = document.getElementById('pix-qr');
    box.innerHTML = await qrSvg(codigo, 232);
    box.removeAttribute('aria-busy');
  } catch (e) {
    document.getElementById('pix-qr').innerHTML = `<span class="mudo">QR Code indisponível (${N.esc(e.message)}). Use o código abaixo.</span>`;
  }
}

// ===========================================================================
// Conta (Supabase) e sincronização
// ===========================================================================
function aoMudarUsuario(u) {
  const mudou = (u && u.id) !== (E.usuario && E.usuario.id);
  E.usuario = u;
  const b = document.getElementById('btn-conta');
  b.textContent = u ? 'Conta' : 'Entrar';
  b.title = u ? `Conectado como ${u.email || ''}` : 'Entrar para sincronizar o histórico';
  b.classList.toggle('logado', !!u);
  if (u && mudou) sincronizar().then(() => {
    const h = location.hash.replace(/^#\/?/, '');
    if (h === '' || h.startsWith('historico')) rotear();
  });
}

function limparCodigoDaUrl() {
  const url = new URL(location.href);
  if (url.searchParams.has('code')) {
    url.searchParams.delete('code');
    history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
  }
}

function tratarErroDeLogin() {
  const h = location.hash.replace(/^#/, '');
  const q = new URLSearchParams(h.includes('error=') ? h : location.search);
  if (q.get('error')) {
    const desc = q.get('error_description') || q.get('error');
    setTimeout(() => toast('Login: ' + desc.replace(/\+/g, ' '), 'erro'), 300);
  }
}

async function sincronizar(avisar = false) {
  if (!E.nuvem.ativa || !E.usuario) return;
  try {
    const remoto = await E.nuvem.baixarProgresso();
    const junto = N.mesclarHistoricos(N.lerHistorico(), remoto);
    N.gravarHistorico(junto);
    await E.nuvem.enviarProgresso(junto);
    if (avisar) toast('Histórico sincronizado.');
  } catch (e) {
    console.warn(e);
    if (avisar) toast('Falha ao sincronizar: ' + e.message, 'erro');
  }
}

/** Simulado do caderno: questões repetidas de propósito, que distorceriam as médias da comunidade. */
function doCaderno(t) {
  return !!(t && t.config && t.config.origem === 'caderno');
}

async function enviarTentativa(t) {
  if (!E.nuvem.ativa || !E.prefs.contribuir || t.enviada || doCaderno(t)) return;
  try {
    await E.nuvem.registrarTentativa(t, E.prefs.cliente);
    t.enviada = true;
    const h = N.lerHistorico();
    const x = h.tentativas.find((y) => y.id === t.id);
    if (x) {
      x.enviada = true;
      x.atualizada = Date.now();
      N.gravarHistorico(h);
    }
  } catch (e) {
    console.warn('Não foi possível registrar a tentativa:', e);
  }
}

function reenviarPendentes() {
  if (!E.prefs.contribuir) return;
  N.lerHistorico()
    .tentativas.filter((t) => !t.enviada && !doCaderno(t))
    .slice(0, 10)
    .forEach((t) => enviarTentativa(t));
}

function abrirConta() {
  if (!E.nuvem.ativa) return;
  if (E.usuario) {
    abrirModal({
      titulo: 'Sua conta',
      corpo: `<p>Conectado como <strong>${N.esc(E.usuario.email || '')}</strong>.</p>
        <p class="nota">Seu histórico de simulados é sincronizado entre os aparelhos em que você entrar.</p>`,
      acoes: [
        { rotulo: 'Sincronizar agora', fn: () => sincronizar(true), fechar: false },
        {
          rotulo: 'Sair',
          primario: true,
          fn: async () => {
            await E.nuvem.sair();
            toast('Você saiu. O histórico continua salvo neste navegador.');
          },
        },
      ],
    });
    return;
  }
  const m = abrirModal({
    titulo: 'Entrar com e-mail',
    corpo: `<p>Entre para sincronizar seu histórico e não repetir questões em outros aparelhos. Sem senha: enviamos um link
      (e um código) para o seu e-mail.</p>
      <form id="form-login" class="form-login">
        <label class="rotulo" for="login-email">E-mail</label>
        <input type="email" id="login-email" required autocomplete="email" placeholder="voce@exemplo.com">
        <button type="submit" class="btn">Enviar link de acesso</button>
      </form>
      <form id="form-codigo" class="form-login" hidden>
        <p class="nota">Abra o link no <strong>mesmo navegador</strong> ou digite aqui o código de 6 dígitos do e-mail.</p>
        <label class="rotulo" for="login-codigo">Código</label>
        <input type="text" id="login-codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="123456">
        <button type="submit" class="btn">Confirmar código</button>
      </form>`,
    acoes: [],
  });
  const fEmail = m.el.querySelector('#form-login');
  const fCod = m.el.querySelector('#form-codigo');
  let email = '';
  fEmail.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    email = m.el.querySelector('#login-email').value.trim();
    const b = fEmail.querySelector('button');
    b.disabled = true;
    try {
      await E.nuvem.enviarLink(email);
      fEmail.hidden = true;
      fCod.hidden = false;
      toast('Enviamos o acesso para ' + email + '.');
    } catch (e) {
      toast('Não foi possível enviar: ' + e.message, 'erro');
    } finally {
      b.disabled = false;
    }
  });
  fCod.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const codigo = m.el.querySelector('#login-codigo').value.replace(/\D/g, '');
    try {
      await E.nuvem.confirmarCodigo(email, codigo);
      m.fechar();
      toast('Pronto! Você entrou.');
    } catch (e) {
      toast('Código inválido ou expirado: ' + e.message, 'erro');
    }
  });
}

// ===========================================================================
// Tutorial: abre sozinho na primeira visita ao início e pode ser revisto pelo
// link no topo da página inicial
// ===========================================================================
function tutorialVisto() {
  return !!(E.prefs.tutorialVisto || (N.lerJSON(N.CHAVES.prefs, {}) || {}).tutorialVisto);
}

function marcarTutorialVisto() {
  E.prefs.tutorialVisto = true;
  const p = N.lerPrefs(); // relê: outra aba pode ter mudado as preferências
  p.tutorialVisto = true;
  N.gravarPrefs(p);
}

function ligarBotoesTutorial() {
  document.querySelectorAll('[data-tutorial]').forEach((b) => b.addEventListener('click', () => abrirTutorial()));
}

function talvezAbrirTutorial() {
  if (tutorialVisto()) return;
  setTimeout(() => {
    const noInicio = location.hash.replace(/^#\/?/, '') === '';
    if (noInicio && !modalAtual && !tutorialVisto()) abrirTutorial();
  }, 450);
}

function resumoBanco() {
  const mats = E.manifest.materias;
  const anos = mats.flatMap((m) => Object.keys(m.anos).map(Number));
  return { total: mats.reduce((s, m) => s + m.total, 0), anoMin: Math.min(...anos), anoMax: Math.max(...anos) };
}

/** Curva normal ilustrativa com a área até "você" destacada. */
function svgMiniCurva() {
  const x = (z) => 8 + (z + 3) * 34;
  const y = (z) => 64 - 48 * Math.exp(-0.5 * z * z);
  const zs = Array.from({ length: 61 }, (_, i) => -3 + i / 10);
  const voce = 0.9;
  const ponto = (z) => `${x(z).toFixed(1)} ${y(z).toFixed(1)}`;
  const linha = zs.map((z, i) => `${i ? 'L' : 'M'}${ponto(z)}`).join(' ');
  const area = `M${x(-3)} 64 ${zs.filter((z) => z <= voce + 1e-9).map((z) => `L${ponto(z)}`).join(' ')} L${x(voce).toFixed(1)} 64 Z`;
  return `<svg class="tut-curva" viewBox="0 0 220 72" aria-hidden="true">
    <path class="tut-curva-area" d="${area}"/><path class="tut-curva-linha" d="${linha}"/>
    <line class="tut-curva-voce" x1="${x(voce)}" y1="14" x2="${x(voce)}" y2="64"/>
    <circle class="tut-curva-ponto" cx="${x(voce)}" cy="14" r="3.5"/>
    <text class="tut-curva-txt" x="${x(voce) + 7}" y="13">você</text></svg>`;
}

function passosTutorial() {
  const mats = E.manifest.materias;
  const b = resumoBanco();
  const tempo10 = N.fmtDuracao(10 * MIN_POR_Q * 60);
  // "tut-alvo" marca onde o cursor animado clica; "tut-depois" aparece logo depois do clique
  const item = (k, larguras, marca, alvo) => `<div class="tut-item">${rotuloItem(k)}
    <span class="tut-linhas">${larguras.map((w) => `<i style="width:${w}%"></i>`).join('')}</span>
    <span class="tut-vf"><b class="${marca === 'V' ? 'on' : ''}${alvo === 'V' ? ' tut-alvo tut-liga' : ''}">V</b><b class="${marca === 'F' ? 'on' : ''}${alvo === 'F' ? ' tut-alvo tut-liga' : ''}">F</b></span></div>`;
  const barras = [3, 5, 4, 7, 6, 9];
  return [
    {
      titulo: 'Monte o seu simulado',
      ilustracao: `<div class="tut-seg">${mats.map((m, i) => `<span class="${i === 0 ? 'on' : ''}">${N.esc(m.nome)}</span>`).join('')}</div>
        <p class="tut-resumo">Prova → Temas → Anos → Questões · <strong>10</strong> questões · <strong>${tempo10}</strong></p>
        <span class="tut-btn tut-alvo tut-aperta">Começar agora</span>`,
      texto: `<p>Na página inicial, monte o simulado em passos: a <strong>prova</strong>, os <strong>temas do edital</strong>,
        os <strong>anos</strong> e o <strong>tipo de questão</strong>. Cada passo já vem com o padrão marcado: dá para
        avançar com <strong>Próximo</strong> ou clicar em <strong>Começar agora</strong> a qualquer momento.
        São ${N.fmtInt(b.total)} questões reais do Exame ANPEC (${b.anoMin} a ${b.anoMax}).</p>
        <p>O padrão é um bloco de 10 questões, como em cada prova. O sorteio começa pelas questões que você ainda não fez.</p>`,
    },
    {
      titulo: 'Responda como na prova',
      ilustracao: `${item(0, [100, 72], 'V')}${item(1, [100, 46], 'F')}${item(2, [86], '', 'V')}
        <div class="tut-rodape"><span>Tipo B: <span class="tut-b">07</span></span><span class="relogio">1:29:41</span></div>`,
      texto: `<p>Clique em <strong>V</strong> ou <strong>F</strong> em cada item; clicar de novo deixa em branco. Nas questões
        numéricas (tipo B), digite um número de 00 a 99.</p>
        <p>O cronômetro usa o tempo oficial (${tempo10} para 10 questões). Se fechar a página, as respostas continuam salvas.</p>`,
    },
    {
      titulo: 'Precisa parar? Pause',
      ilustracao: `<div class="tut-barra"><strong>Microeconomia</strong><span class="relogio">1:12:05</span>
          <span class="tut-btn tut-btn-sec tut-alvo tut-aperta">Pausar</span><span class="tut-btn">Entregar</span></div>
        <div class="tut-depois tut-pausa"><strong>Simulado pausado</strong><span>O relógio para e as questões ficam ocultas.</span></div>`,
      texto: `<p>No topo da prova, o botão <strong>Pausar</strong> para o cronômetro e esconde as questões até você clicar em
        <strong>Continuar</strong>.</p>
        <p>O tempo pausado não conta no prazo nem nas suas horas de estudo.</p>`,
    },
    {
      titulo: 'Prefere o papel? Imprima',
      ilustracao: `<p class="tut-link"><span class="tut-alvo tut-aperta tut-link-a">Prefere o papel? Imprima com folha de respostas</span></p>
        <div class="tut-depois tut-folha"><span class="tut-folha-tit">Folha de respostas</span>
          ${[1, 2, 3].map((q) => `<span class="tut-folha-lin"><b>${q}</b>${[0, 1, 2, 3, 4].map(() => '<i>V F</i>').join('')}</span>`).join('')}</div>`,
      texto: `<p>No alto da prova, <strong>Imprima com folha de respostas</strong> gera as questões com uma <strong>folha de
        respostas</strong>. Resolva no papel e depois marque no site o que respondeu e entregue.</p>
        <p>Nesse modo, quando o tempo acaba o simulado espera você passar as respostas.</p>`,
    },
    {
      titulo: 'Correção oficial',
      ilustracao: `<div class="tut-conta"><span class="tut-marcas"><span class="m m-C">C</span><span class="m m-C">C</span>
        <span class="m m-C">C</span><span class="m m-E">E</span><span class="m m-B">–</span></span>
        <span class="tut-formula">RQ = (3 − 1) / 5 = <strong>0,4</strong></span></div>`,
      texto: `<p>Nas questões do tipo A, cada item certo soma e cada item errado desconta: <strong>RQ = (C − E) / NI</strong>,
        em que NI é o número de itens. Item em branco vale zero.</p>
        <p>Nas do tipo B, o acerto vale 1. A nota da prova (RP) é a soma dos RQ.</p>`,
    },
    {
      titulo: 'Veja onde você estaria',
      ilustracao: `<div class="tut-placar"><span class="tut-num">3,00</span><span class="tut-de">/ 10</span>${svgMiniCurva()}</div>`,
      texto: `<p>Na entrega aparecem a correção item por item, a nota e uma <strong>posição estimada</strong> entre os
        candidatos ${REF.edicao ? `da ANPEC ${N.esc(String(REF.edicao))}` : 'do exame'}, com quantos pontos você ficou acima ou
        abaixo da média.</p>
        <p>Dá para baixar a correção em PDF e gerar uma imagem para os Stories.</p>`,
    },
    {
      titulo: 'Achou um erro? Avise',
      ilustracao: `<div class="tut-qcab"><strong>Questão 3</strong><span>ANPEC 2019 · questão 7</span>
          <span class="rq rq-pos">RQ +0,60</span><span class="tut-alvo tut-aperta tut-link-a tut-rep">Reportar erro</span></div>
        <div class="tut-depois tut-form"><span>O que está errado?</span><i></i><i class="curta"></i></div>`,
      texto: `<p>Na correção, cada questão tem o botão <strong>Reportar erro</strong>: conte o que está errado (texto, gabarito,
        figura ou tema) e a questão é conferida.</p>
        <p>Se um gabarito for corrigido, a nota dos seus simulados é recalculada sozinha, com um aviso.</p>`,
    },
    {
      titulo: 'Acompanhe sua evolução',
      ilustracao: `<div class="tut-nav"><span>Simulados</span><span class="tut-alvo tut-aperta">Histórico</span><span>Apoiar</span></div>
        <div class="tut-depois tut-evo">${barras.map((v, k) => `<i style="height:${v * 10}%;animation-delay:${1.2 + k * 0.08}s"></i>`).join('')}</div>`,
      texto: `<p>Em <strong>Histórico</strong> você vê quantas questões já fez, as horas dedicadas por mês e a evolução dos
        acertos e das notas, com filtro por prova.</p>
        <p>Os gráficos usam os simulados salvos neste navegador${
          loginAtivo() ? ' (ou na sua conta, com o login opcional por e-mail)' : ''
        }.</p>`,
    },
    {
      titulo: 'Guarde seu histórico',
      ilustracao: `<div class="tut-arqs">${['micro', 'mat', 'est']
        .map((m, k) => `<span class="tut-arq" style="--k:${k}">simulado-anpec-${m}.json</span>`).join('')}</div>
        <div class="tut-barra"><span class="tut-btn tut-btn-sec tut-alvo tut-aperta">Importar arquivos</span>
          <span class="tut-btn tut-btn-sec">Exportar tudo em um arquivo</span></div>
        <div class="tut-depois tut-arq tut-arq-unico">historico-simulados-anpec.json · 3 simulados</div>`,
      texto: `<p>Sem cadastro, o histórico fica só neste navegador, que pode apagá-lo (limpeza de dados, aba anônima,
        outro aparelho). Por isso, ao terminar cada simulado, clique em <strong>Salvar este simulado</strong>.</p>
        <p>Para recuperar, vá em <strong>Histórico → Importar arquivos</strong> e escolha <strong>vários arquivos de uma
        vez</strong> (repetidos são ignorados). Depois, <strong>Exportar tudo</strong> junta o histórico em um único
        arquivo, que é o que você importa da próxima vez.</p>`,
    },
  ];
}

// Cursor que "clica" no alvo de cada passo do tutorial (posição calculada; animação em CSS).
const CURSOR_TUT = `<span class="tut-cursor"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2.5 19 12l-6.6 1.4L16 20.6l-2.6 1.3-3.6-7.2L4 19.5z"
  fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg><i class="tut-clique"></i></span>`;

function posicionarCursor(sec) {
  if (!sec) return;
  const ilustra = sec.querySelector('.tut-ilustra');
  const cursor = sec.querySelector('.tut-cursor');
  const alvo = sec.querySelector('.tut-alvo');
  if (!ilustra || !cursor) return;
  cursor.hidden = !alvo;
  if (!alvo) return;
  const ri = ilustra.getBoundingClientRect();
  const ra = alvo.getBoundingClientRect();
  // ponta do cursor no centro do alvo; começa embaixo, à direita
  cursor.style.setProperty('--cx', `${(ra.left - ri.left + ra.width / 2).toFixed(0)}px`);
  cursor.style.setProperty('--cy', `${(ra.top - ri.top + ra.height / 2).toFixed(0)}px`);
  cursor.style.setProperty('--sx', `${(ri.width - 30).toFixed(0)}px`);
  cursor.style.setProperty('--sy', `${(ri.height - 10).toFixed(0)}px`);
  // reinicia as animações do passo
  sec.querySelectorAll('.tut-cursor, .tut-clique, .tut-alvo, .tut-depois, .tut-depois i, .tut-arq').forEach((el) => {
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  });
}

function abrirTutorial() {
  const passos = passosTutorial();
  const ultimo = passos.length - 1;
  let i = 0;
  const m = abrirModal({
    titulo: passos[0].titulo,
    corpo: `<div class="tut">
      <div class="tut-passos">${passos
        .map(
          (p, k) => `<section class="tut-sec" data-k="${k}">
            <p class="tut-passo">Passo ${k + 1} de ${passos.length}</p>
            <div class="tut-ilustra" aria-hidden="true">${p.ilustracao}${CURSOR_TUT}</div>${p.texto}</section>`
        )
        .join('')}</div>
      <p class="sr-only" aria-live="polite" id="tut-status"></p></div>`,
    aoFechar: marcarTutorialVisto,
  });
  const caixa = m.el.querySelector('.modal');
  caixa.classList.add('modal-tut');
  const titulo = caixa.querySelector('#modal-titulo');
  const status = caixa.querySelector('#tut-status');
  const pe = document.createElement('div');
  pe.className = 'modal-acoes tut-pe';
  pe.innerHTML = `<span class="tut-pontos" aria-hidden="true">${passos.map(() => '<i></i>').join('')}</span>
    <button type="button" class="btn btn-sec" data-tut="voltar"></button>
    <button type="button" class="btn" data-tut="avancar"></button>`;
  caixa.appendChild(pe);
  const bVoltar = pe.querySelector('[data-tut="voltar"]');
  const bAvancar = pe.querySelector('[data-tut="avancar"]');

  const mostrar = (k) => {
    i = Math.max(0, Math.min(ultimo, k));
    caixa.querySelectorAll('.tut-sec').forEach((s) => s.classList.toggle('on', Number(s.dataset.k) === i));
    posicionarCursor(caixa.querySelector(`.tut-sec[data-k="${i}"]`));
    pe.querySelectorAll('.tut-pontos i').forEach((p, j) => p.classList.toggle('on', j === i));
    titulo.textContent = passos[i].titulo;
    status.textContent = `Passo ${i + 1} de ${passos.length}: ${passos[i].titulo}`;
    bVoltar.textContent = i === 0 ? 'Pular' : 'Voltar';
    bAvancar.textContent = i === ultimo ? 'Começar' : 'Próximo';
  };
  const concluir = () => {
    m.fechar();
    if (location.hash.replace(/^#\/?/, '') !== '') {
      location.hash = '#/';
      return;
    }
    const config = document.getElementById('config');
    if (!config) return;
    const passo1 = config.querySelector('.passo-btn[data-ir="0"]');
    if (passo1) passo1.click(); // volta ao primeiro passo (escolha da prova)
    config.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const alvo = config.querySelector('.mat-card.on') || config.querySelector('.mat-card');
    if (alvo) alvo.focus({ preventScroll: true });
    // mostra na página de verdade onde escolher a prova e onde começar
    [config.querySelector('#cfg-materia'), document.getElementById('btn-comecar')].forEach((el) => {
      if (!el) return;
      el.classList.remove('destaque-pulso');
      void el.offsetWidth;
      el.classList.add('destaque-pulso');
      setTimeout(() => el.classList.remove('destaque-pulso'), 4200);
    });
  };
  bVoltar.addEventListener('click', () => (i === 0 ? m.fechar() : mostrar(i - 1)));
  bAvancar.addEventListener('click', () => (i === ultimo ? concluir() : mostrar(i + 1)));
  m.el.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowRight' && i < ultimo) {
      ev.preventDefault();
      mostrar(i + 1);
    } else if (ev.key === 'ArrowLeft' && i > 0) {
      ev.preventDefault();
      mostrar(i - 1);
    }
  });
  mostrar(0);
  bAvancar.focus();
}

// ===========================================================================
// Modal, confirmação e avisos
// ===========================================================================
let modalAtual = null;

function abrirModal({ titulo, corpo, acoes = [], aoFechar }) {
  fecharModal();
  const fundo = document.createElement('div');
  fundo.className = 'modal-fundo';
  fundo.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-titulo">
    <div class="modal-cab"><h2 class="modal-titulo" id="modal-titulo">${N.esc(titulo)}</h2>
      <button type="button" class="modal-fechar" aria-label="Fechar">&times;</button></div>
    <div class="modal-corpo">${corpo}</div>
    ${acoes.length ? `<div class="modal-acoes">${acoes
      .map((a, i) => `<button type="button" class="btn ${a.primario ? '' : 'btn-sec'} ${a.perigo ? 'btn-perigo' : ''}" data-i="${i}">${N.esc(a.rotulo)}</button>`)
      .join('')}</div>` : ''}
  </div>`;
  document.body.appendChild(fundo);
  const anterior = document.activeElement;
  const fechar = () => {
    if (!fundo.isConnected) return;
    fundo.remove();
    document.removeEventListener('keydown', esc);
    if (aoFechar) aoFechar();
    if (modalAtual && modalAtual.fundo === fundo) modalAtual = null;
    if (anterior && anterior.focus) anterior.focus();
  };
  const esc = (ev) => {
    if (ev.key === 'Escape') fechar();
    else if (ev.key === 'Tab') prenderFoco(ev, fundo);
  };
  document.addEventListener('keydown', esc);
  fundo.addEventListener('click', (ev) => {
    if (ev.target === fundo) fechar();
  });
  fundo.querySelector('.modal-fechar').addEventListener('click', fechar);
  fundo.querySelectorAll('.modal-acoes .btn').forEach((b) =>
    b.addEventListener('click', async () => {
      const a = acoes[Number(b.dataset.i)];
      if (a.fechar !== false) fechar();
      if (a.fn) await a.fn();
    })
  );
  const foco = fundo.querySelector('input, .modal-acoes .btn, .modal-fechar');
  if (foco) foco.focus();
  modalAtual = { fundo, fechar };
  return { el: fundo, fechar };
}

function fecharModal() {
  if (modalAtual) modalAtual.fechar();
}

/** Mantém o foco do teclado (Tab / Shift+Tab) dentro da janela aberta. */
function prenderFoco(ev, raiz) {
  const focaveis = [...raiz.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
    (x) => !x.disabled && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden'
  );
  if (!focaveis.length) return;
  const i = focaveis.indexOf(document.activeElement);
  if (i === -1 || (ev.shiftKey && i === 0) || (!ev.shiftKey && i === focaveis.length - 1)) {
    ev.preventDefault();
    focaveis[ev.shiftKey ? focaveis.length - 1 : 0].focus();
  }
}

function confirmar({ titulo, texto, sim = 'Confirmar', nao = 'Cancelar', perigo = false }) {
  return new Promise((ok) => {
    let respondeu = false;
    abrirModal({
      titulo,
      corpo: `<p>${N.esc(texto)}</p>`,
      acoes: [
        { rotulo: nao, fn: () => { respondeu = true; ok(false); } },
        { rotulo: sim, primario: true, perigo, fn: () => { respondeu = true; ok(true); } },
      ],
      aoFechar: () => setTimeout(() => { if (!respondeu) ok(false); }),
    });
  });
}

function toast(msg, tipo = '') {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.className = 'toasts';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const t = document.createElement('div');
  t.className = 'toast ' + (tipo === 'erro' ? 'toast-erro' : '');
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => t.classList.add('sai'), 4200);
  setTimeout(() => t.remove(), 4400);
}
