// Simulados ANPEC — interface (rotas por hash, configuração, prova, correção, histórico).
import * as N from './nucleo.js?v=20261221e';
import { Nuvem } from './nuvem.js?v=20261221e';
import { gerarImagemStories, baixarBlob, compartilharBlob, imprimirComoPdf } from './exportar.js?v=20261221e';
import { brCode, qrSvg } from './pix.js?v=20261221e';
import * as C from './caderno.js?v=20261221e';

// Dentro de um <iframe> de outro site (o GitHub Pages não deixa mandar o cabeçalho frame-ancestors), o
// site não aparece: só um link para abri-lo direto, contra clique enganado por cima da página.
let emOutroSite = false;
try {
  emOutroSite = window.top !== window.self && window.top.location.origin !== location.origin;
} catch {
  emOutroSite = true;
}
if (emOutroSite) {
  document.body.replaceChildren();
  const a = document.createElement('a');
  a.href = location.href;
  a.target = '_top';
  a.rel = 'noopener';
  a.textContent = 'Abrir os Simulados ANPEC';
  document.body.append(a);
  throw new Error('Simulados ANPEC: aberto dentro de outro site');
}

const CFG = window.SIMULADOS_CONFIG || {};
// Versão do site para quem usa: cada dia com atualização ganha o número seguinte (2.3 → 2.4); o primeiro
// número só muda nos saltos grandes (3.0). Ao mudar, acrescente a entrada no alto de novidades.js.
const VERSAO_NUM = '2.4';
// a "build" é o ?v= com que este arquivo foi carregado (muda a cada publicação; serve ao cache e aos relatos de problema)
const VERSAO_SITE = new URL(import.meta.url).searchParams.get('v') || '';
const CHAVE_NOVIDADES = 'anpec_sim_v1_novidades'; // a última versão cujas novidades a pessoa viu
const REF = CFG.referencia || {};
const MIN_POR_Q = CFG.minutosPorQuestao || 9;
const N_PADRAO = CFG.questoesPadrao || 10;
const URL_APP = (CFG.appUrl || location.origin + N.BASE).replace(/^https?:\/\//, '').replace(/\/$/, '');
const app = document.getElementById('app');
// celular deitado (tela baixa): o CSS põe as abas e a barra da prova nas laterais; igual ao @media "celular deitado" do simulados.css
const PAISAGEM_BAIXA = '(orientation: landscape) and (min-width: 601px) and (max-width: 960px) and (max-height: 499px)';

const E = {
  manifest: null,
  bancos: {},
  porId: {},
  temas: {}, // materia -> {codigo: nome}
  nuvem: new Nuvem(null),
  usuario: null,
  conta: null, // quem sincroniza: ContaGoogle (drive.js) ou o próprio Supabase (login por e-mail)
  sync: null, // ok | sincronizando | clique | erro
  ultimaSync: 0,
  prefs: N.lerPrefs(),
  timer: null,
  vigia: null, // ouvinte de 'storage' da prova aberta
  teclas: null, // atalhos de teclado da prova
  saida: null, // ouvinte da página fora de vista (pausa automática)
  provaId: null, // simulado aberto na tela agora
};

const KATEX_MACROS = {
  '\\sen': '\\operatorname{sen}',
  '\\tg': '\\operatorname{tg}',
  '\\cotg': '\\operatorname{cotg}',
  '\\cossec': '\\operatorname{cossec}',
  '\\arctg': '\\operatorname{arctg}',
  '\\arcsen': '\\operatorname{arcsen}',
  '\\senh': '\\operatorname{senh}',
  // MICRO 2003 Q12: a ação "Leão" do jogo é o símbolo ♌ (o seletor U+FE0E evita que vire emoji colorido)
  '\\leo': '\\text{\u264C\uFE0E}',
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
  window.addEventListener('popstate', rotear);
  ligarLinksInternos();
  iniciarGraficos();
  montarFaixaApoio();
  rotear();
  if (googleAtivo()) iniciarContaGoogle().catch((e) => console.warn('Login com Google indisponível:', e));

  if (planilhaAtiva()) {
    reenviarPendentes();
    // com a planilha, o Supabase só serve para o login por e-mail: sem ele, nem é baixado
    if (!(CFG.supabase && CFG.supabase.login === true) || googleAtivo()) return;
  }
  E.nuvem = await Nuvem.criar(CFG.supabase);
  if (E.nuvem.ativa) {
    if (loginAtivo() && !googleAtivo()) {
      E.conta = E.nuvem;
      N.aoGravar(() => agendarSincronizacao());
      document.getElementById('btn-conta').hidden = false;
      E.nuvem.aoMudarSessao((u) => aoMudarUsuario(u));
      aoMudarUsuario(await E.nuvem.usuario());
      limparCodigoDaUrl();
    }
    reenviarPendentes();
    // a página de resultado aberta direto (recarregada) foi desenhada antes da conexão: redesenha com as médias
    if (/^resultado\//.test(N.rotaAtual())) rotear();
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

const bancosPedidos = {};
function carregarBanco(mat) {
  if (E.bancos[mat]) return Promise.resolve(E.bancos[mat]);
  // o mesmo banco pedido duas vezes (duas páginas, dois cliques) baixa uma vez só
  if (!bancosPedidos[mat]) {
    bancosPedidos[mat] = (async () => {
      const info = E.manifest.materias.find((m) => m.id === mat);
      if (!info) throw new Error('Matéria desconhecida: ' + mat);
      // uma falha de rede passageira não derruba o pedido: tenta mais uma vez antes de desistir
      const qs = await buscarJSON('data/' + info.arquivo).catch(async () => {
        await new Promise((ok) => setTimeout(ok, 800));
        return buscarJSON('data/' + info.arquivo);
      });
      E.bancos[mat] = qs;
      for (const q of qs) E.porId[q.id] = q;
      recorrigirHistorico(mat);
      return qs;
    })().finally(() => delete bancosPedidos[mat]);
  }
  return bancosPedidos[mat];
}

/** Como carregarBanco, para quem responde a um clique: se falhar, avisa e devolve null (sem erro solto). */
function bancoOuNada(mat) {
  return carregarBanco(mat).catch((e) => {
    console.warn('Não foi possível carregar as questões:', e);
    toast('Não foi possível carregar as questões. Confira a conexão e tente de novo.', 'erro');
    return null;
  });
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
    if (novo) {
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
    // guarda o tema de cada questão: o Desempenho mostra os temas sem precisar carregar o banco
    for (const d of (t.resultado && t.resultado.det) || []) {
      const q = E.porId[d.id];
      if (q && q.tc && d.tc !== q.tc) {
        d.tc = q.tc;
        alterou = true;
      }
    }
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
  document.getElementById('btn-ajuda').addEventListener('click', abrirAjuda);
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

/** decodeURIComponent que não quebra com um endereço malformado (ex.: '%' solto). */
function decodificar(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return '';
  }
}

function rotear() {
  deixarProva();
  pararTimer();
  pararVigia();
  pararTeclas();
  fecharModal();
  const h = N.rotaAtual();
  if (/^(error|access_token)=/.test(h)) {
    history.replaceState(null, '', N.BASE + location.search);
    return rotear();
  }
  // endereço canônico: #/caderno (link antigo) vira /caderno/; #/prova aberto em /caderno/ volta à pasta do site
  const canon = N.urlDaRota(h);
  const [canonCaminho, canonHash = ''] = canon.split('#');
  const busca = canonCaminho.includes('?') ? '' : location.search; // mantém ?code= do login
  const alvo = canonCaminho + busca + (canonHash ? '#' + canonHash : '');
  if (alvo !== location.pathname + location.search + location.hash) history.replaceState(null, '', alvo);
  const [rota, arg] = h.split('/');
  const nomePag = N.TITULOS[rota === 'historico' ? 'desempenho' : rota];
  document.title = nomePag ? `${nomePag} · ${N.TITULO_SITE}` : N.TITULO_SITE;
  marcarNav(['prova', 'resultado', 'levar', 'busca', 'desafio'].includes(rota) ? 'inicio' : rota === 'historico' ? 'desempenho' : rota || 'inicio');
  app.dataset.rota = rota || 'inicio';
  document.body.dataset.rota = rota || 'inicio';
  mostrarFaixaApoio(!['apoiar', 'privacidade', 'termos'].includes(rota));
  window.scrollTo(0, 0);
  animarEntrada();
  const p = montarRota(rota, arg);
  if (p && typeof p.catch === 'function') p.catch((e) => falhaDaPagina(e, rota || ''));
}

function montarRota(rota, arg) {
  switch (rota || '') {
    case '':
      return viewInicio();
    case 'prova':
      return viewProva();
    case 'resultado':
      return viewResultado(decodificar(arg || ''));
    case 'levar':
      return viewLevar(decodificar(arg || ''));
    case 'busca':
      return viewBusca(decodificar(arg || ''));
    case 'desafio':
      return viewDesafio(decodificar(arg || ''));
    case 'caderno':
      return viewCaderno();
    case 'desempenho':
    case 'historico': // endereço antigo
      return viewDesempenho();
    case 'apoiar':
      return viewApoiar();
    case 'dicas':
      return viewDicasRota(decodificar(arg || ''));
    case 'privacidade':
    case 'termos':
      return viewLegal(rota);
    default:
      N.ir('', true);
  }
}

/** Uma página que falhou ao montar não fica presa em "Carregando…": diz o que houve e oferece tentar de novo. */
function falhaDaPagina(e, rota) {
  console.error(e);
  if ((N.rotaAtual().split('/')[0] || '') !== rota) return;
  app.innerHTML = `<section class="card vazio-des">
    <h2 class="card-title">Não deu para abrir esta página</h2>
    <p class="mudo">Pode ser a conexão. Seus dados continuam guardados neste navegador.</p>
    <div class="vazio-acoes"><button type="button" class="btn" id="btn-tentar-de-novo">Tentar de novo</button>
      <a href="#/">Voltar ao início</a></div>
  </section>`;
  document.getElementById('btn-tentar-de-novo').addEventListener('click', rotear);
}

/** Espera uma promessa por até ms milissegundos; depois segue (a promessa continua e o resultado fica em cache). */
function comPrazo(promessa, ms) {
  return Promise.race([promessa, new Promise((ok) => setTimeout(() => ok('prazo'), ms))]);
}

/**
 * Links do próprio site (#/prova, caderno/...) trocam de página sem recarregar. Nas cópias em pasta
 * (/simulados/caderno/) o <base href="../"> faz um #/prova apontar para /simulados/#/prova, outro
 * documento: sem isto o navegador recarregaria o site inteiro.
 */
function ligarLinksInternos() {
  document.addEventListener('click', (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const a = ev.target.closest && ev.target.closest('a[href]');
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith(N.BASE)) return;
    const resto = url.pathname.slice(N.BASE.length);
    const pag = resto.split('/')[0];
    if (resto && !(N.PAGINAS.includes(pag) && resto === pag + '/')) return; // outro arquivo (assets, data...)
    if (url.hash && !url.hash.startsWith('#/')) return; // âncora na própria página
    ev.preventDefault();
    const rota = rotaDoUrl(url);
    if (N.urlDaRota(rota) !== N.urlDaRota(N.rotaAtual())) N.ir(rota); // a página atual: nada muda (como o # fazia)
  });
}

function rotaDoUrl(url) {
  if (url.hash.startsWith('#/')) return url.hash.slice(2);
  const pag = url.pathname.slice(N.BASE.length).split('/')[0];
  const v = N.PARAMS[pag] ? url.searchParams.get(N.PARAMS[pag]) : '';
  return v ? pag + '/' + encodeURIComponent(v) : pag;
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
  return { materia: mat, temas: [], subs: [], anoIni: anos[0], anoFim: anos[anos.length - 1], tipos: 'AB', n: N_PADRAO, cronometro: true };
}

// no edital, 3.4 é Oligopólio; a classificação guarda só o nome dos dois itens dele
const NOMES_SUB = { 'MICRO:3.4.1': 'Oligopólio: modelos clássicos', 'MICRO:3.4.2': 'Oligopólio: modelos de mark-up' };

/** Subtemas de verdade de um tema (no manifest, um tema sem divisão traz ele mesmo como único subtema). */
function subtemasDe(t) {
  return (t.subs || []).length > 1 ? t.subs : [];
}

function nomeSub(mat, s) {
  return NOMES_SUB[`${mat}:${s.c}`] || s.nome;
}

/** Um tema no passo "Quais temas?": a caixa dele e, se o edital o divide, os subtemas (recolhidos). */
function htmlTemaEscolha(cfg, t) {
  const marcado = !cfg.temas.length || cfg.temas.includes(t.c);
  const subs = subtemasDe(t);
  const caixa = `<label class="tema"><input type="checkbox" data-tema value="${N.esc(t.c)}" ${marcado ? 'checked' : ''}>
    <span class="tema-nome">${N.esc(t.nome)}</span><span class="tema-n">${t.n}</span></label>`;
  if (!subs.length) return `<div class="tema-grupo">${caixa}</div>`;
  const restritos = (cfg.subs || []).filter((c) => N.temaDoSub(c) === t.c);
  const id = `subs-${t.c}`;
  return `<div class="tema-grupo com-subs"><div class="tema-linha">${caixa}
      <button type="button" class="sub-abrir" aria-expanded="${restritos.length > 0}" aria-controls="${id}"
        title="Escolher subtemas"><span class="sr-only">Subtemas de ${N.esc(t.nome)}: </span>${subs.length} subtemas<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5"/></svg></button></div>
    <div class="subtemas" id="${id}" ${restritos.length ? '' : 'hidden'}>${subs
      .map((s) => `<label class="tema tema-sub"><input type="checkbox" data-sub value="${N.esc(s.c)}"
        ${marcado && (!restritos.length || restritos.includes(s.c)) ? 'checked' : ''}>
        <span class="tema-nome">${N.esc(nomeSub(cfg.materia, s))}</span><span class="tema-n">${s.n}</span></label>`)
      .join('')}</div></div>`;
}

/** A caixa do tema acompanha os subtemas: marcada com todos, "em parte" com alguns, vazia com nenhum. */
function sincronizarTemas(raiz) {
  for (const g of raiz.querySelectorAll('.tema-grupo.com-subs')) {
    const s = [...g.querySelectorAll('input[data-sub]')];
    const on = s.filter((i) => i.checked).length;
    const t = g.querySelector('input[data-tema]');
    t.checked = on > 0;
    t.indeterminate = on > 0 && on < s.length;
  }
}

function configInicial() {
  const u = E.prefs.ultimaConfig;
  if (u && E.manifest.materias.some((m) => m.id === u.materia)) {
    const { origem, ...base } = u; // um simulado especial (caderno, tema, prova completa) não vira o padrão
    const c = { ...configPadrao(u.materia), ...base };
    if (c.soIneditas === undefined) c.soIneditas = true; // sem escolha anterior: só inéditas (quem desmarcou fica como estava)
    return c;
  }
  return { ...configPadrao(), soIneditas: true }; // padrão: só questões inéditas para a pessoa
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

// ===========================================================================
// Dicas (destaques no formato de stories: assets/dicas.js, baixado depois da página aparecer)
// ===========================================================================
let dicasDados = null;
let modDicas = null;

function carregarDicas() {
  if (!dicasDados) {
    dicasDados = buscarJSON('data/dicas.json', true).catch((e) => {
      dicasDados = null;
      throw e;
    });
  }
  return dicasDados;
}

function carregarModDicas() {
  if (!modDicas) {
    modDicas = import('./dicas.js?v=20261221e').catch((e) => {
      modDicas = null;
      throw e;
    });
  }
  return modDicas;
}

const ctxDicas = () => ({ app, praticar: praticarDica });

/** "Treine o que mais cai": um simulado com os temas e anos do destaque. */
async function praticarDica(a) {
  const banco = await bancoOuNada(a.materia);
  if (!banco) return;
  const ult = E.prefs.ultimaConfig || {};
  const base = configPadrao(a.materia);
  const cfg = {
    ...base, temas: a.temas, anoIni: Math.max(base.anoIni, a.anoIni), anoFim: Math.min(base.anoFim, a.anoFim),
    cronometro: ult.cronometro !== false, origem: 'tema',
  };
  const pool = N.filtrarBanco(banco, cfg);
  if (!pool.length) return toast('Não há questões desses temas no banco.', 'erro');
  comecarSimulado({ ...cfg, n: Math.min(cfg.n, pool.length) }, pool);
}

const htmlDestaquesInicio = (abaixo) => `<section class="destaques${abaixo ? ' dq-abaixo' : ''}" id="destaques" aria-labelledby="dq-cab">
      <h2 class="dq-cab" id="dq-cab">Dicas <a href="dicas/">ver todas</a></h2>
      <div class="dq-vaga" id="dq-home"></div>
    </section>`;

/** Os círculos da página inicial: entram quando os dados chegam (o espaço já está reservado). */
async function mostrarDestaquesInicio() {
  const vaga = document.getElementById('dq-home');
  if (!vaga) return;
  try {
    const [dados, M] = await Promise.all([carregarDicas(), carregarModDicas()]);
    if (!vaga.isConnected) return;
    if (!dados.destaques.length) throw new Error('sem dicas');
    vaga.classList.remove('dq-vaga');
    vaga.innerHTML = M.htmlCirculos(dados.destaques);
    vaga.addEventListener('click', (ev) => {
      const b = ev.target.closest('.dq');
      if (b) M.abrir(ctxDicas(), dados.destaques, Number(b.dataset.i), b);
    });
  } catch {
    const s = document.getElementById('destaques');
    if (s && s.isConnected) s.hidden = true;
  }
}

async function viewDicasRota(slug) {
  app.innerHTML = '<p class="mudo carregando">Carregando as dicas…</p>';
  try {
    const [dados, M] = await Promise.all([carregarDicas(), carregarModDicas()]);
    if (N.rotaAtual().split('/')[0] !== 'dicas') return; // saiu durante o carregamento
    await M.viewDicas(ctxDicas(), dados, slug);
  } catch (e) {
    app.innerHTML = `<div class="aviso aviso-erro"><strong>Não foi possível carregar as dicas.</strong> <p>${N.esc(e.message)}</p></div>`;
  }
}

async function viewLegal(qual) {
  try {
    const L = await import('./legal.js?v=20261221e');
    if (N.rotaAtual().split('/')[0] !== qual) return;
    app.innerHTML = qual === 'privacidade' ? L.htmlPrivacidade(CFG) : L.htmlTermos(CFG);
  } catch (e) {
    app.innerHTML = `<div class="aviso aviso-erro"><strong>Não foi possível carregar a página.</strong> <p>${N.esc(e.message)}</p></div>`;
  }
}

function viewInicio() {
  const hist = N.lerHistorico();
  const atual = N.lerJSON(N.CHAVES.atual, null);
  const b = resumoBanco();
  const vistos = N.questoesVistas(hist);
  const cfg = configInicial();
  let passo = 0;
  // as Dicas ficam no alto (no computador, ao lado do título); no celular os círculos são menores
  const dqNoTopo = true;

  // com um simulado em andamento, continuar é o caminho principal; montar outro fica logo abaixo
  // (no celular, recolhido atrás de um botão, para a primeira tela não ficar cheia)
  app.innerHTML = `
    <div class="inicio-cab">
    <section class="inicio-topo${atual ? ' com-andamento' : ''}">
      <h1 class="page-title">${atual ? 'Simulados' : 'Novo simulado'}</h1>
      ${atual ? htmlEmAndamento(atual) : ''}
      ${htmlAlertaBackup()}
      ${hist.tentativas.length ? '' : `<ul class="atrativos">
        ${[
          `${N.fmtInt(b.total)} questões reais da ANPEC, ${b.anoMin}–${b.anoMax}`,
          'Correção pelas regras oficiais',
          googleAtivo() ? 'Gratuito e sem cadastro' : 'Gratuito e sem login',
          'Progresso salvo no seu navegador',
        ]
          .map((t) => `<li><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>${t}</li>`)
          .join('')}
      </ul>`}
    </section>
    ${dqNoTopo ? htmlDestaquesInicio(false) : ''}
    </div>
    ${atual ? `<div class="novo-cab"><h2 class="novo-tit">Novo simulado</h2>
      <button type="button" class="btn btn-sec btn-montar" id="btn-montar" aria-expanded="false" aria-controls="config">Montar novo simulado</button></div>` : ''}
    <section class="assistente${atual ? ' recolhivel' : ''}" id="config" aria-label="Montar o simulado">
      <ol class="seg passos" id="passos">
        ${PASSOS.map((p, k) => `<li><button type="button" class="passo-btn" data-ir="${k}"><span class="passo-n" aria-hidden="true">${k + 1}</span><span
          class="sr-only">Passo ${k + 1} de ${PASSOS.length}: </span><span class="passo-rot">${p.rotulo}</span></button></li>`).join('')}
      </ol>

      <div class="passo" data-passo="0">
        <div class="passo-cab"><h2 class="passo-tit" tabindex="-1">Qual prova?</h2></div>
        <div class="materias" role="radiogroup" aria-label="Prova" id="cfg-materia">
          ${E.manifest.materias.map((m) => htmlOpcaoMateria(m)).join('')}
        </div>
        <div class="oficial">
          <span class="oficial-txt"><strong>Ou a prova completa de um ano</strong>
            <span class="mudo" id="cfg-oficial-info"></span></span>
          <span class="oficial-acoes"><label class="sr-only" for="cfg-oficial-ano">Ano da prova</label><select id="cfg-oficial-ano"></select>
            <button type="button" class="btn btn-sec btn-peq" id="btn-oficial">Fazer esta prova</button>
            <button type="button" class="link-btn btn-papel-link" id="btn-papel" title="Resolveu a prova impressa? Marque só as suas respostas, numa grade, e veja a correção">Fiz no papel</button></span>
        </div>
        <form class="oficial busca-atalho" id="form-busca" role="search">
          <span class="oficial-txt"><label for="cfg-busca"><strong>Ou busque um assunto em todas as provas</strong></label>
            <span class="mudo">Ex.: Slutsky, IS-LM, verossimilhança</span></span>
          <span class="oficial-acoes"><input type="search" id="cfg-busca" name="q" placeholder="Buscar nas ${N.fmtInt(b.total)} questões" autocomplete="off" enterkeyhint="search">
            <button type="submit" class="btn btn-sec btn-peq">Buscar</button></span>
        </form>
      </div>

      <div class="passo" data-passo="1" hidden>
        <div class="passo-cab"><h2 class="passo-tit" tabindex="-1">Quais temas você quer treinar?</h2>
          <span class="mini-acoes"><button type="button" class="link-btn" data-temas="todos">marcar todos</button>
          <button type="button" class="link-btn" data-temas="nenhum">desmarcar todos</button></span></div>
        <p class="passo-dica">Para treinar um tema só, toque em <strong>desmarcar todos</strong> e marque o seu. Dentro de cada tema, dá para escolher os subtemas.</p>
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
        <h2 class="passo-tit" tabindex="-1">Que tipo de questão e quanto tempo?</h2>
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
        <div class="campo campo-ineditas">
          <label class="opcao"><input type="checkbox" id="cfg-ineditas"> Só questões inéditas para você</label>
          <p class="nota-anos">Desmarcado, o sorteio ainda começa pelas inéditas e só completa com as que você resolveu há mais tempo.</p>
        </div>
      </div>

      <div class="assist-pe">
        <div class="assist-resumo">
          <span class="assist-conf" id="cfg-conf"></span>
          <span class="resumo-pool" id="cfg-resumo" aria-live="polite">Carregando questões…</span>
        </div>
        <div class="assist-acoes">
          <button type="button" class="btn btn-sec" id="btn-voltar">Voltar</button>
          <button type="button" class="btn btn-sec" id="btn-comecar" disabled>Começar já</button>
          <button type="button" class="btn" id="btn-proximo">Próximo</button>
        </div>
      </div>
    </section>
    ${dqNoTopo ? '' : htmlDestaquesInicio(true)}
    ${contaEntrou() ? '' : `<p class="nota nota-local"><span>Seu histórico fica salvo neste navegador · <a href="#/desempenho">Exportar backup (JSON)</a>.</span>${contaDisponivel()
      ? ` <span>Quer sincronizar em outro aparelho? <button type="button" class="link-btn" data-entrar>${googleAtivo() ? 'Entrar com Google (opcional)' : 'Entrar com e-mail'}</button>.</span>`
      : ''}</p>`}
    ${!atual && !hist.tentativas.length && !guiaVisto('inicio') ? htmlGuiaInicio() : ''}
    ${htmlSobreSite()}
  `;
  ligarSobreSite();
  mostrarDestaquesInicio();
  ligarAlertaBackup();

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
  const elOfAno = document.getElementById('cfg-oficial-ano');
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
    // os passos guiam a escolha (o próximo passo fica em destaque); começar já, com o que estiver escolhido, fica ao lado
    const ultimo = passo === PASSOS.length - 1;
    bVoltar.hidden = passo === 0;
    bProx.hidden = ultimo;
    btn.textContent = ultimo ? 'Começar simulado' : 'Começar já';
    btn.classList.toggle('btn-sec', !ultimo);
    btn.title = ultimo ? '' : 'Começa agora, com o que já está escolhido';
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
    elTemas.innerHTML = info.temas.map((t) => htmlTemaEscolha(cfg, t)).join('');
    sincronizarTemas(elTemas);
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
    // prova completa: o ano mais recente já escolhido
    elOfAno.innerHTML = anos.toReversed().map((a) => `<option value="${a}">${a}</option>`).join('');
    descreverOficial();
  }

  // a prova de um ano inteiro, na ordem original, com o tempo oficial
  function descreverOficial() {
    const info = infoMat();
    const k = info.anos[elOfAno.value] || 0;
    // questões que a ANPEC anulou ficam fora do banco: diz quais, para a prova não parecer incompleta
    const an = (info.anuladas || {})[elOfAno.value] || [];
    const lista = an.length > 1 ? `${an.slice(0, -1).join(', ')} e ${an[an.length - 1]}` : String(an[0]);
    const nota = an.length ? `. A ANPEC anulou ${an.length > 1 ? 'as questões' : 'a questão'} ${lista}.` : '';
    document.getElementById('cfg-oficial-info').textContent =
      `${k} ${k === 1 ? 'questão' : 'questões'} de ${elOfAno.value}, na ordem da prova · ${N.fmtDuracao(k * MIN_POR_Q * 60)}${nota}`;
  }

  function lerTemas() {
    const caixas = [...elTemas.querySelectorAll('input[data-tema]')];
    const marcados = caixas.filter((i) => i.checked).map((i) => i.value);
    // subtemas: só os dos temas em que parte deles foi desmarcada
    const subs = [];
    for (const g of elTemas.querySelectorAll('.tema-grupo')) {
      const s = [...g.querySelectorAll('input[data-sub]')];
      const on = s.filter((i) => i.checked);
      if (on.length && on.length < s.length) subs.push(...on.map((i) => i.value));
    }
    cfg.temas = marcados.length === caixas.length ? [] : marcados;
    cfg.subs = subs;
    return marcados.length;
  }

  // o que está escolhido, nos passos e no rodapé
  // nReal: quantas questões o simulado vai ter de fato (menos que o pedido quando faltam questões)
  function atualizarEscolhas(nTemas, nReal = pool.length ? Math.min(cfg.n, pool.length) : cfg.n) {
    const info = infoMat();
    const total = info.temas.length;
    const tempo = cfg.cronometro ? N.fmtDuracao(nReal * MIN_POR_Q * 60) : 'sem limite';
    const tipos = cfg.tipos === 'A' ? 'só V/F' : cfg.tipos === 'B' ? 'só numéricas' : '';
    const elConf = document.getElementById('cfg-conf');
    // no primeiro passo, o rodapé apresenta a prova escolhida; depois, resume o simulado
    if (passo === 0) {
      elConf.innerHTML = `<strong>${N.esc(info.nome)}</strong> · ${textoMateria(info, vistos)}`;
      return;
    }
    elConf.innerHTML = [
      `<strong>${N.esc(info.nome)}</strong>`,
      `${nReal} ${nReal === 1 ? 'questão' : 'questões'}`,
      cfg.cronometro ? tempo : 'sem limite de tempo',
      nTemas === total ? 'todos os temas' : `${nTemas} tema${nTemas === 1 ? '' : 's'}`,
      // "Mercados: 1 de 6 subtemas"
      ...info.temas
        .filter((t) => (cfg.subs || []).some((c) => N.temaDoSub(c) === t.c))
        .map((t) => `${N.esc(t.nome)}: ${cfg.subs.filter((c) => N.temaDoSub(c) === t.c).length} de ${subtemasDe(t).length} subtemas`),
      cfg.anoIni === cfg.anoFim ? String(cfg.anoIni) : `${cfg.anoIni}–${cfg.anoFim}`,
      tipos,
      cfg.soIneditas ? 'só inéditas' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  async function atualizarResumo() {
    elN.value = String(cfg.n);
    document.querySelectorAll('input[name="crono"]').forEach((r) => (r.checked = r.value === (cfg.cronometro ? '1' : '0')));
    document.getElementById('cfg-tempo').textContent = `(${N.fmtDuracao(cfg.n * MIN_POR_Q * 60)} para ${cfg.n} questões)`;
    pool = []; // até as questões serem filtradas de novo, o resumo usa o número pedido
    const nTemas = lerTemas();
    atualizarEscolhas(nTemas);
    btn.disabled = true;
    if (!nTemas) {
      elResumo.innerHTML = '<span class="aviso-txt">Marque ao menos um tema.</span>';
      return;
    }
    elResumo.textContent = 'Carregando questões…';
    const mat = cfg.materia;
    let banco;
    try {
      banco = await carregarBanco(mat);
    } catch (e) {
      console.warn('Não foi possível carregar as questões:', e);
      if (mat !== cfg.materia) return;
      elResumo.innerHTML =
        '<span class="aviso-txt">Não foi possível carregar as questões. Confira a conexão.</span> <button type="button" class="link-btn" id="cfg-tentar">Tentar de novo</button>';
      elResumo.querySelector('#cfg-tentar').addEventListener('click', atualizarResumo);
      return;
    }
    if (mat !== cfg.materia) return; // trocou de matéria durante o carregamento
    const vistosAgora = N.questoesVistas(N.lerHistorico());
    pool = N.filtrarBanco(banco, cfg, vistosAgora);
    atualizarEscolhas(nTemas); // com menos questões que o pedido, o rodapé mostra o número e o tempo reais
    const ineditas = pool.filter((q) => !vistosAgora[q.id]).length;
    if (!pool.length) {
      elResumo.innerHTML = cfg.soIneditas
        ? '<span class="aviso-txt">Nenhuma questão inédita com essas escolhas. Amplie os anos ou os temas.</span> <button type="button" class="link-btn" id="cfg-incluir">Incluir as já resolvidas</button>'
        : '<span class="aviso-txt">Nenhuma questão com essas escolhas. Amplie os anos ou os temas.</span>';
      const inc = elResumo.querySelector('#cfg-incluir');
      if (inc) {
        inc.addEventListener('click', () => {
          document.getElementById('cfg-ineditas').checked = false;
          cfg.soIneditas = false;
          atualizarResumo();
        });
      }
      return;
    }
    let txt = cfg.soIneditas
      ? `<strong>${N.fmtInt(pool.length)}</strong> questões inéditas para você atendem às escolhas.`
      : `<strong>${N.fmtInt(pool.length)}</strong> questões atendem às escolhas · <strong>${N.fmtInt(ineditas)}</strong> inéditas para você.`;
    if (pool.length < cfg.n) {
      // o simulado fica menor, e o tempo também (o cronômetro conta MIN_POR_Q minutos por questão sorteada)
      txt += ` <span class="aviso-txt">O simulado terá ${pool.length} ${pool.length === 1 ? 'questão' : 'questões'}${
        cfg.cronometro ? ` (${N.fmtDuracao(pool.length * MIN_POR_Q * 60)})` : ''}.</span>`;
    } else if (ineditas < cfg.n) txt += ' Faltam inéditas: entram as que você resolveu há mais tempo.';
    elResumo.innerHTML = txt;
    btn.disabled = false;
  }

  elMat.addEventListener('click', (ev) => {
    const b = ev.target.closest('.mat-card');
    if (!b) return;
    if (b.dataset.mat !== cfg.materia) {
      const anterior = { n: cfg.n, cronometro: cfg.cronometro, tipos: cfg.tipos, soIneditas: cfg.soIneditas };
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
  elTemas.addEventListener('change', (ev) => {
    const g = ev.target.closest('.tema-grupo');
    // o tema marca ou desmarca todos os subtemas dele
    if (g && ev.target.matches('input[data-tema]')) g.querySelectorAll('input[data-sub]').forEach((i) => (i.checked = ev.target.checked));
    sincronizarTemas(elTemas);
    atualizarResumo();
  });
  elTemas.addEventListener('click', (ev) => {
    const b = ev.target.closest('.sub-abrir');
    if (!b) return;
    const lista = document.getElementById(b.getAttribute('aria-controls'));
    const abrir = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(abrir));
    lista.hidden = !abrir;
  });
  document.querySelectorAll('[data-temas]').forEach((b) =>
    b.addEventListener('click', () => {
      const marcar = b.dataset.temas === 'todos';
      elTemas.querySelectorAll('input').forEach((i) => (i.checked = marcar));
      sincronizarTemas(elTemas);
      atualizarResumo();
    })
  );
  const elIneditas = document.getElementById('cfg-ineditas');
  elIneditas.checked = !!cfg.soIneditas;
  elIneditas.addEventListener('change', () => {
    cfg.soIneditas = elIneditas.checked;
    atualizarResumo();
  });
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
  elOfAno.addEventListener('change', descreverOficial);
  document.getElementById('btn-oficial').addEventListener('click', async () => {
    const mat = cfg.materia;
    const ano = Number(elOfAno.value);
    const banco = await bancoOuNada(mat);
    if (!banco) return;
    const qs = banco.filter((q) => q.a === ano).sort((a, b) => a.n - b.n);
    comecarSimulado({ ...configPadrao(mat), anoIni: ano, anoFim: ano, n: qs.length, cronometro: true, origem: 'oficial' }, qs);
  });
  // prova resolvida no papel (impressa daqui ou o caderno da ANPEC): só o cartão-resposta, sem cronômetro
  document.getElementById('btn-papel').addEventListener('click', async () => {
    const mat = cfg.materia;
    const ano = Number(elOfAno.value);
    const banco = await bancoOuNada(mat);
    if (!banco) return;
    const qs = banco.filter((q) => q.a === ano).sort((a, b) => a.n - b.n);
    comecarSimulado({ ...configPadrao(mat), anoIni: ano, anoFim: ano, n: qs.length, cronometro: false, origem: 'oficial' }, qs, { papel: true });
  });
  document.getElementById('form-busca').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const q = document.getElementById('cfg-busca').value.trim();
    N.ir('busca' + (q ? '/' + encodeURIComponent(q) : ''));
  });
  // cartão "Como funciona" da primeira visita
  const guia = document.getElementById('guia-inicio');
  if (guia) {
    guia.querySelector('[data-guia-ok]').addEventListener('click', () => {
      marcarGuiaVisto('inicio');
      guia.remove();
    });
    guia.querySelector('[data-guia-tour]').addEventListener('click', () => {
      marcarGuiaVisto('inicio');
      guia.remove();
      iniciarTour('site');
    });
  }
  const bMontar = document.getElementById('btn-montar');
  if (bMontar) {
    bMontar.addEventListener('click', () => {
      document.getElementById('config').classList.add('aberto');
      bMontar.setAttribute('aria-expanded', 'true');
      bMontar.hidden = true;
      irPara(0);
    });
  }
  ligarEmAndamento();
  ligarBotoesEntrar();
  desenharMateria();
  irPara(0, false);
  atualizarResumo();
}

function nearest(lista, v) {
  return lista.reduce((m, x) => (Math.abs(x - v) < Math.abs(m - v) ? x : m), lista[0]);
}

function htmlEmAndamento(guardado) {
  // como fica ao voltar: muito tempo fora da prova vira pausa
  const atual = { ...guardado };
  N.registrarVolta(atual);
  const resta = N.tempoRestante(atual);
  const esgotado = resta !== null && resta <= 0;
  let quando = resta === null ? 'sem limite de tempo' : esgotado ? 'tempo esgotado' : `restam ${N.fmtDuracao(resta)}`;
  if (atual.pausadoEm) quando = (atual.levadoEm ? 'levado para outro aparelho, ' : 'pausado, ') + quando;
  if (esgotado && atual.impresso) quando += ': falta passar as respostas do papel';
  const n = atual.questoes.length;
  const feitas = atual.questoes.filter((id) => String(atual.respostas[id] || '').replace(/-/g, '')).length;
  // o anel do relógio da prova, parado no tempo que resta
  const total = atual.prazo ? Math.max(1, (atual.prazo - atual.inicio - (atual.pausaTotal || 0)) / 1000) : 0;
  const anel = atual.prazo && !esgotado ? svgAnel(resta / total) : '';
  return `<section class="andamento" aria-labelledby="andamento-tit">
    <div class="andamento-txt">
      <span class="andamento-rot">Em andamento</span>
      <h2 class="andamento-tit" id="andamento-tit">${N.esc(N.MATERIAS[atual.materia])}</h2>
      <span class="andamento-det"><span>${feitas} de ${n} ${n === 1 ? 'respondida' : 'respondidas'}</span><span
        class="andamento-tempo">${anel}${quando}</span></span>
      <span class="andamento-barra" aria-hidden="true"><i style="width: ${Math.round((feitas / Math.max(1, n)) * 100)}%"></i></span>
      ${esgotado ? '' : '<button type="button" class="link-btn andamento-levar" id="btn-levar">Continuar em outro aparelho</button>'}
    </div>
    <div class="andamento-acoes">
      <a class="btn" href="#/prova">${esgotado && !atual.impresso ? 'Ver correção' : 'Continuar'}</a>
      <button type="button" class="btn btn-sec" id="btn-descartar">Descartar</button>
    </div>
  </section>`;
}

function ligarEmAndamento() {
  const bl = document.getElementById('btn-levar');
  if (bl) {
    bl.addEventListener('click', () => {
      const a = N.lerJSON(N.CHAVES.atual, null);
      if (!a) return viewInicio();
      // o tempo fora da prova até aqui conta como sempre (muito tempo vira pausa); daqui em diante, pausado
      N.registrarVolta(a);
      N.pausar(a);
      a.levadoEm = Date.now();
      delete a.chegouEm;
      N.gravarJSON(N.CHAVES.atual, a);
      const card = document.querySelector('.andamento');
      if (card) {
        card.outerHTML = htmlEmAndamento(a);
        ligarEmAndamento();
      }
      abrirLevar(a, () => document.getElementById('btn-levar')?.focus());
    });
  }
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

// ---------------------------------------------------------------------------
// Evolução (página Desempenho): gráficos a partir dos simulados entregues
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

const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MAX_SEMANAS = 52; // o gráfico semanal mostra no máximo o último ano

/** Dia e mês curtos ("15/12"). */
function diaMes(d) {
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

/** Número que identifica um dia do calendário (serve de chave e para comparar dias). */
function codDia(d) {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

/**
 * A semana (de segunda a domingo) de um instante. Ela pertence ao mês da sua quinta-feira, e a
 * semana 1 do mês é a que tem a primeira quinta: assim cada semana tem 7 dias e cai num mês só.
 */
function semanaDe(ms) {
  const d = new Date(ms);
  const seg = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  const qui = new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() + 3);
  const primeiraQui = 1 + ((4 - new Date(qui.getFullYear(), qui.getMonth(), 1).getDay() + 7) % 7);
  return { seg, ano: qui.getFullYear(), mes: qui.getMonth(), n: (qui.getDate() - primeiraQui) / 7 + 1 };
}

/** Semanas de calendário do primeiro simulado até a semana de hoje (no máximo as últimas 52), com os totais de cada uma. */
function semanasDoHistorico(ts) {
  const porSemana = new Map();
  for (const t of ts) {
    const k = codDia(semanaDe(t.fim).seg);
    if (!porSemana.has(k)) porSemana.set(k, []);
    porSemana.get(k).push(t);
  }
  const primeira = codDia(semanaDe(Math.min(...ts.map((t) => t.fim))).seg);
  const lista = [];
  for (let seg = semanaDe(Math.max(Date.now(), ...ts.map((t) => t.fim))).seg; lista.length < MAX_SEMANAS; seg = new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() - 7)) {
    lista.unshift(seg);
    if (codDia(seg) <= primeira) break;
  }
  let antes = null;
  return lista.map((seg, i) => {
    const s = semanaDe(seg.getTime());
    const doGrupo = porSemana.get(codDia(seg)) || [];
    const ac = doGrupo.reduce((x, t) => { const a = acertosDe(t); return { c: x.c + a.c, total: x.total + a.total }; }, { c: 0, total: 0 });
    // o mês (e o ano, se mudou) aparece embaixo da primeira semana de cada mês
    const mudou = !antes || antes.mes !== s.mes || antes.ano !== s.ano;
    antes = s;
    return {
      rotulo: `sem ${s.n}`,
      rotulo2: mudou ? MESES[s.mes] + (i === 0 || s.mes === 0 ? ` ${String(s.ano).slice(2)}` : '') : '',
      nome: `Semana ${s.n} de ${MESES_LONGOS[s.mes]}`,
      periodo: `${diaMes(seg)} a ${diaMes(new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() + 6))}`,
      simulados: doGrupo.length,
      questoes: doGrupo.reduce((x, t) => x + t.resultado.n, 0),
      horas: doGrupo.reduce((x, t) => x + horasDe(t), 0),
      acerto: ac.total ? ac.c / ac.total : null,
    };
  });
}

function fmtHoras(h) {
  if (h > 0 && h * 60 < 1) return '< 1 min';
  if (h < 1) return `${Math.round(h * 60)} min`;
  return `${N.fmtNum(h, h < 10 ? 1 : 0)} h`;
}

/** Os dois rótulos (em duas linhas) de um ponto do eixo horizontal; o de baixo é opcional. */
function rotulosEixoX(x, base, rotulo, rotulo2) {
  return `<text class="evo-rot" x="${x.toFixed(1)}" y="${base + 18}" text-anchor="middle">${N.esc(rotulo)}</text>${
    rotulo2 ? `<text class="evo-rot evo-rot2" x="${x.toFixed(1)}" y="${base + 32}" text-anchor="middle">${N.esc(rotulo2)}</text>` : ''}`;
}

/**
 * Uma marca do gráfico (ponto ou barra) que se alcança por toque, clique ou teclado. `dica` são as linhas
 * do detalhe (a primeira em destaque). Só a última marca entra na ordem do Tab; as setas passeiam pelas outras.
 */
function marcaGrafico(dica, ultima, miolo) {
  const linhas = (Array.isArray(dica) ? dica : String(dica || '').split('\n')).filter(Boolean);
  return `<g class="evo-mark" role="button" tabindex="${ultima ? 0 : -1}" aria-label="${N.esc(linhas.join(', '))}" data-dica="${N.esc(linhas.join('\n'))}">${miolo}</g>`;
}

/** O gráfico dentro da caixa que rola para o lado e que guarda o detalhe (ligarGraficos cuida do toque). */
function caixaGrafico(svg, id = '') {
  return `<div class="evo-caixa"><div class="evo-rola"${id ? ` id="${id}"` : ''}>${svg}</div><div class="evo-tip" hidden aria-hidden="true"></div></div>`;
}

const fmtQuestoes = (v) => `${N.fmtInt(v)} ${v === 1 ? 'questão' : 'questões'}`;

/** Barras verticais (uma série): questões ou horas por semana. Com muitas semanas o gráfico alarga e rola. */
function svgBarras(semanas, chave, fmt, fmtDet, titulo) {
  // topo alto: sobra espaço acima da barra mais alta para o detalhe (2 linhas) abrir em cima dela
  const H = 226, topo = 78, base = 186, esq = 16, dir = 16, passoMin = 44;
  const largo = esq + dir + semanas.length * passoMin > 560;
  const W = largo ? esq + dir + semanas.length * passoMin : 560;
  const max = Math.max(...semanas.map((m) => m[chave]), 0) || 1;
  const larg = (W - esq - dir) / semanas.length;
  const grade = [0.5, 1]
    .map((f) => `<line class="evo-grade" x1="${esq}" y1="${(base - (base - topo) * f).toFixed(1)}" x2="${W - dir}" y2="${(base - (base - topo) * f).toFixed(1)}"/>`)
    .join('');
  const barras = semanas
    .map((m, i) => {
      const v = m[chave];
      const h = v > 0 ? Math.max(((base - topo) * v) / max, 3) : 0;
      const x = esq + i * larg;
      const bw = Math.min(larg * 0.6, 40);
      const bx = x + (larg - bw) / 2;
      const quando = `${m.nome} · ${m.periodo}`;
      const dica = m.simulados ? [`${fmtDet(v)} em ${m.simulados} simulado${m.simulados === 1 ? '' : 's'}`, quando] : ['Sem simulados', quando];
      return marcaGrafico(dica, i === semanas.length - 1,
        `<rect class="evo-alvo" x="${x.toFixed(1)}" y="${topo}" width="${larg.toFixed(1)}" height="${base - topo + 34}"/>
        ${h ? `<path class="evo-barra" d="M${bx.toFixed(1)},${base} v${-(Math.max(h - 3, 0)).toFixed(1)} q0,-3 3,-3 h${(bw - 6).toFixed(1)} q3,0 3,3 v${(Math.max(h - 3, 0)).toFixed(1)} z"/>` : ''}
        ${v > 0 && (v === max || i === semanas.length - 1) ? `<text class="evo-val" x="${(x + larg / 2).toFixed(1)}" y="${(base - h - 7).toFixed(1)}" text-anchor="middle">${fmt(v)}</text>` : ''}
        ${rotulosEixoX(x + larg / 2, base, m.rotulo, m.rotulo2)}`);
    })
    .join('');
  return `<svg class="evo-svg${largo ? ' evo-largo' : ''}" viewBox="0 0 ${W} ${H}"${largo ? ` style="width:${W}px;height:${H}px"` : ''} role="group" aria-label="${N.esc(titulo)}">
    <g aria-hidden="true">${grade}<line class="evo-eixo" x1="${esq}" y1="${base}" x2="${W - dir}" y2="${base}"/></g>${barras}</svg>`;
}

/**
 * Linha com pontos (uma série); valores null ficam de fora. Pontos seguidos com o mesmo `dia` ficam numa
 * faixa cinza e dividem um só rótulo no eixo (o do primeiro deles).
 */
function svgLinha(pontos, { min, max, fmtEixo, refs = [], titulo, passoMin = 0 }) {
  const H = 226, topo = 24, base = 186, esq = 44, ini = 26;
  // passoMin: com muitos pontos o gráfico não encolhe, alarga e rola (largura em px, 1:1); a escala
  // vertical fica num svg à parte, fixo à esquerda (ini = folga para o 1º ponto não ficar sob ela)
  const largo = esq + ini + 20 + (pontos.length - 1) * passoMin > 560;
  const dir = largo ? 30 : 20;
  const W = largo ? esq + ini + dir + (pontos.length - 1) * passoMin : 560;
  const py = (v) => base - ((v - min) / (max - min || 1)) * (base - topo);
  const passo = (W - esq - dir - (largo ? ini : 0)) / Math.max(pontos.length - 1, 1);
  const px = (i) => (pontos.length === 1 ? (esq + W - dir) / 2 : esq + (largo ? ini : 0) + i * passo);
  const validos = pontos.map((p, i) => ({ ...p, i })).filter((p) => p.v !== null && p.v !== undefined);
  const niveis = [min, (min + max) / 2, max];
  const eixoY = niveis
    .map((v) => `<text class="evo-rot" x="${esq - 8}" y="${(py(v) + 4).toFixed(1)}" text-anchor="end">${fmtEixo(v)}</text>`)
    .join('');
  const grade = niveis
    .map((v) => `<line class="evo-grade" x1="${esq}" y1="${py(v).toFixed(1)}" x2="${W - dir}" y2="${py(v).toFixed(1)}"/>`)
    .join('') + (largo ? '' : eixoY);
  const linhasRef = refs
    .filter((r) => r.v >= min && r.v <= max)
    .map((r) => {
      const yr = py(r.v);
      const acima = yr - topo > 18;
      return `<line class="evo-ref" x1="${esq}" y1="${yr.toFixed(1)}" x2="${W - dir}" y2="${yr.toFixed(1)}"/>
        <text class="evo-rot evo-rot-ref" x="${W - dir}" y="${(acima ? yr - 6 : yr + 14).toFixed(1)}" text-anchor="end">${N.esc(r.rotulo)}</text>`;
    })
    .join('');
  const caminho = validos.map((p, k) => `${k ? 'L' : 'M'}${px(p.i).toFixed(1)},${py(p.v).toFixed(1)}`).join(' ');
  const area = validos.length > 1
    ? `${caminho} L${px(validos[validos.length - 1].i).toFixed(1)},${base} L${px(validos[0].i).toFixed(1)},${base} Z`
    : '';
  const marcas = validos
    .map((p, k) => marcaGrafico(p.dica, k === validos.length - 1,
      `<circle class="evo-alvo" cx="${px(p.i).toFixed(1)}" cy="${py(p.v).toFixed(1)}" r="14"/>
      <circle class="evo-ponto" cx="${px(p.i).toFixed(1)}" cy="${py(p.v).toFixed(1)}" r="4.5"/>`))
    .join('');
  // pontos seguidos do mesmo dia: uma faixa cinza atrás deles e um só rótulo embaixo
  const grupos = [];
  pontos.forEach((p, i) => {
    const g = grupos[grupos.length - 1];
    if (g && p.dia !== undefined && g.dia === p.dia) g.fim = i;
    else grupos.push({ dia: p.dia, ini: i, fim: i, p });
  });
  const faixas = grupos
    .filter((g) => g.fim > g.ini)
    .map((g) => `<rect class="evo-dia" x="${(px(g.ini) - 18).toFixed(1)}" y="${topo - 10}" width="${(px(g.fim) - px(g.ini) + 36).toFixed(1)}" height="${base - topo + 20}" rx="9"/>`)
    .join('');
  let rotUltimo = '';
  if (validos.length) {
    const u = validos[validos.length - 1];
    const ux = px(u.i), uy = py(u.v);
    const valTxt = fmtEixo(u.v).includes('%') ? `${Math.round(u.v)}%` : N.fmtNum(u.v, 2);
    const dy = uy - topo < 18 ? 18 : -10;
    const anchor = validos.length === 1 ? 'middle' : ux > W - dir - 36 ? 'end' : 'middle';
    rotUltimo = `<text class="evo-val" x="${ux.toFixed(1)}" y="${(uy + dy).toFixed(1)}" text-anchor="${anchor}">${N.esc(valTxt)}</text>`;
  }
  const rotX = grupos
    .map((g, k) => {
      if (!g.p.rotulo || !(grupos.length <= 12 || largo || k === 0 || k === grupos.length - 1)) return '';
      // embaixo da data: o ano, se mudou, ou quantos simulados a faixa junta
      const l2 = g.p.rotulo2 || (g.fim > g.ini ? `${g.fim - g.ini + 1} simulados` : '');
      return rotulosEixoX((px(g.ini) + px(g.fim)) / 2, base, g.p.rotulo, l2);
    })
    .join('');
  const svg = `<svg class="evo-svg${largo ? ' evo-largo' : ''}" viewBox="0 0 ${W} ${H}"${largo ? ` style="width:${W}px;height:${H}px"` : ''} role="group" aria-label="${N.esc(titulo)}">
    <g aria-hidden="true">${faixas}${grade}${linhasRef}${area ? `<path class="evo-area" d="${area}"/>` : ''}${validos.length > 1 ? `<path class="evo-linha" d="${caminho}"/>` : ''}</g>${marcas}<g aria-hidden="true">${rotUltimo}${rotX}</g></svg>`;
  return largo
    ? `<div class="evo-trilho" style="width:${W}px"><svg class="evo-eixo-y" width="${esq}" height="${H}" viewBox="0 0 ${esq} ${H}" style="margin-bottom:-${H}px" aria-hidden="true" focusable="false">${eixoY}</svg>${svg}</div>`
    : svg;
}

function ligarBotoesEntrar() {
  document.querySelectorAll('[data-entrar]').forEach((b) => b.addEventListener('click', abrirConta));
}

async function comecarSimulado(cfg, pool, { padrao = true, papel = false, desafio = null, fixos = null } = {}) {
  const ant = N.lerJSON(N.CHAVES.atual, null);
  if (ant) {
    const ok = await confirmar({
      titulo: 'Substituir o simulado em andamento?',
      texto: 'Você tem um simulado não entregue. Se começar outro, as respostas dele serão descartadas.',
      sim: 'Começar novo',
      nao: 'Cancelar',
    });
    if (!ok) return false;
  }
  // a prova completa de um ano e o desafio vêm inteiros e na ordem dada; as outras, sorteadas
  const qs = cfg.origem === 'oficial' || cfg.origem === 'desafio' ? pool : N.sortearQuestoes(pool, cfg.n, N.questoesVistas(N.lerHistorico()));
  if (!qs.length) {
    toast('Nenhuma questão disponível com esses filtros.', 'erro');
    return false;
  }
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
    // feita no papel: abre direto no cartão-resposta
    ...(papel ? { impresso: true, papel: true, modo: 'cartao' } : {}),
    ...(desafio ? { desafio } : {}),
    // revisão só dos itens pendentes: os outros aparecem já respondidos e não contam
    ...(fixos && fixos.length ? { itensFixos: fixos.filter((s) => qs.some((q) => q.id === s.slice(0, -2))) } : {}),
  };
  N.gravarJSON(N.CHAVES.atual, atual);
  // o simulado do caderno, de um tema, da prova completa ou o de teste não vira o padrão da página inicial
  if (!cfg.origem && padrao) {
    E.prefs.ultimaConfig = { ...cfg };
    N.gravarPrefs(E.prefs);
  }
  N.ir('#/prova');
  return true;
}

/** Simulado curto de teste (5 questões, tempo oficial), da prova escolhida na página inicial; não vira o padrão. */
async function testarCincoQuestoes(mat) {
  const escolhida = document.querySelector('#cfg-materia [aria-checked="true"]');
  const m = E.manifest.materias.some((x) => x.id === mat) ? mat : escolhida ? escolhida.dataset.mat : configInicial().materia;
  const base = { ...configPadrao(m), n: 5 };
  const banco = await bancoOuNada(base.materia);
  if (!banco) return false; // o tour avisa que não deu para começar
  return comecarSimulado(base, N.filtrarBanco(banco, base), { padrao: false });
}

// o tour guiado (tour.js e tour.css) só é baixado quando alguém pede
let modTour = null;
async function iniciarTour(parte) {
  try {
    if (!modTour) {
      modTour = import('./tour.js?v=20261221e').catch((e) => {
        modTour = null;
        throw e;
      });
    }
    const ctx = { N, E, C, MIN_POR_Q, N_PADRAO, resumoBanco, testar: testarCincoQuestoes };
    await (await modTour).iniciar(ctx, parte);
  } catch {
    toast('Não foi possível abrir o tour agora. Confira a conexão e tente de novo.', 'erro');
  }
}

// ===========================================================================
// Prova
// ===========================================================================
async function viewProva() {
  const atual = N.lerJSON(N.CHAVES.atual, null);
  if (!atual) {
    N.ir('#/');
    return;
  }
  app.innerHTML = '<p class="carregando">Carregando questões…</p>';
  await carregarBanco(atual.materia);
  // voltou depois de fechar a página ou de ir a outra página do site: muito tempo fora vira pausa
  const tinhaSaida = !!atual.foraEm;
  const foraMs = N.registrarVolta(atual);
  if (tinhaSaida) N.gravarJSON(N.CHAVES.atual, atual);
  const resta0 = N.tempoRestante(atual);
  if (resta0 !== null && resta0 <= 0 && !atual.impresso) {
    return entregar(true, atual.id); // o tempo acabou com a página fechada
  }
  const qs = atual.questoes.map((id) => E.porId[id]).filter(Boolean);
  const n = qs.length;
  const nomeMat = N.MATERIAS[atual.materia];
  // uma questão por vez (padrão no celular) ou todas numa página (padrão no computador)
  let modoFoco = (E.prefs.modoProva || (window.matchMedia('(max-width: 700px)').matches ? 'foco' : 'lista')) === 'foco';
  // prova feita no papel: o cartão-resposta (só a grade de respostas, sem os enunciados)
  let modoCartao = !!atual.impresso && atual.modo === 'cartao';
  if (!Array.isArray(atual.duvidas)) atual.duvidas = [];
  if (!Array.isArray(atual.duvItens)) atual.duvItens = []; // itens V/F em dúvida ("id:item")
  fixosProva = new Set(Array.isArray(atual.itensFixos) ? atual.itensFixos : []);
  if (!atual.tempos || typeof atual.tempos !== 'object') atual.tempos = {};
  // dica de uma linha no primeiro simulado (o resto fica no "?" do alto da página)
  const dica = !E.prefs.dicaProva && !N.lerHistorico().tentativas.length
    ? `<p class="dica prova-dica nao-imprimir" id="prova-dica"><span>Clique de novo em <b>V</b> ou <b>F</b> para deixar em branco.
        Na ANPEC, 1 errada anula 1 certa.</span>
        <button type="button" class="dica-fechar" id="prova-dica-fechar" aria-label="Fechar a dica">×</button></p>`
    : '';

  app.innerHTML = `
    <div class="so-impressao cab-impressao"><strong>Simulado ANPEC — ${N.esc(nomeMat)}</strong>
      <span>${n} questões${atual.prazo ? ` · tempo: ${N.fmtDuracao(n * MIN_POR_Q * 60)}` : ''} · ${N.esc(URL_APP)}</span></div>
    <div class="prova-barra" id="barra">
      <div class="pb-painel">
        <div class="pb-linha">
          <div class="pb-info"><h1 class="pb-mat"><span class="pb-mat-longo">${N.esc(nomeMat)}</span><span class="pb-mat-curto" aria-hidden="true">${N.esc(NOME_CURTO[atual.materia] || nomeMat)}</span></h1>
            <span class="pb-sub"><span id="pb-resp">0</span>/${n}<span class="pb-resp-rot"> respondidas</span></span></div>
          <div class="pb-acoes">
            <button type="button" class="relogio" id="relogio">${atual.prazo ? svgAnel(1) : ''}<span
              id="relogio-txt">--:--</span><svg class="rel-olho" viewBox="0 0 20 20" aria-hidden="true"><path
              d="M2.5 10s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5z"/><circle cx="10" cy="10" r="2.3"/><path
              d="M3.5 16.5 16.5 3.5"/></svg><span class="sr-only rel-acao"></span></button>
            <button type="button" class="btn btn-sec btn-peq pb-pausa" id="btn-pausa" aria-pressed="false" aria-label="Pausar o simulado" title="Pausar o simulado">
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
      <p class="pausa-fora" id="pausa-fora" hidden></p>
      <p>O cronômetro está parado e as questões ficam ocultas até você continuar. Suas respostas estão salvas.</p>
      <button type="button" class="btn" id="btn-continuar">Continuar o simulado</button>
      <button type="button" class="link-btn pausa-levar nao-imprimir" data-levar>Continuar em outro aparelho</button>
    </div>
    <div class="aviso aviso-papel nao-imprimir" id="aviso-papel" hidden></div>
    <div class="prova-conteudo${modoFoco ? ' modo-foco' : ''}${modoCartao ? ' modo-cartao' : ''}" id="prova-conteudo">
      <div class="instrucoes nao-imprimir">
        <div class="instr-links">
          <button type="button" class="link-btn instr-papel" id="btn-imprimir-prova">Prefere o papel? Imprima com folha de respostas</button>
          <button type="button" class="link-btn instr-papel" data-levar>Continuar em outro aparelho</button>
        </div>
        <div class="seg seg-modo" role="group" aria-label="Como ver as questões">
          <button type="button" data-modo="foco" aria-pressed="${!modoCartao && modoFoco}">Uma por vez</button>
          <button type="button" data-modo="lista" aria-pressed="${!modoCartao && !modoFoco}">Todas</button>
          <button type="button" data-modo="cartao" aria-pressed="${modoCartao}" ${atual.impresso ? '' : 'hidden'}>Cartão-resposta</button>
        </div>
      </div>
      ${dica}
      <ol class="questoes" id="questoes">${qs.map((q, i) => htmlQuestaoProva(q, i, atual.respostas[q.id], atual.duvidas.includes(q.id), atual.duvItens)).join('')}</ol>
      <div class="foco-nav nao-imprimir" id="foco-nav">
        <button type="button" class="btn btn-sec" id="foco-ant"><span aria-hidden="true">‹</span><span class="foco-rot"> Anterior</span></button>
        <button type="button" class="foco-meio" id="foco-meio" title="Ir para a próxima questão sem resposta"></button>
        <button type="button" class="btn" id="foco-prox"></button>
      </div>
      ${htmlCartao(qs, atual)}
      ${htmlFolhaRespostas(qs)}
      <div class="prova-fim nao-imprimir"><button type="button" class="btn" id="btn-entregar2">Entregar simulado</button></div>
    </div>
  `;
  renderTex(app);
  if (!(Number(atual.focoI) > 0)) window.scrollTo({ top: 0, behavior: 'instant' });

  const lista = document.getElementById('questoes');
  const conteudo = document.getElementById('prova-conteudo');
  const lis = [...lista.children];
  let iFoco = Math.max(0, Math.min(n - 1, Number(atual.focoI) || 0));

  // ---- uma questão por vez
  // as que faltam: primeiro as sem nenhuma resposta (como conta a barra); sem essas, as respondidas em parte
  const pendentes = () => {
    const est = qs.map((q) => estadoQuestao(q, atual.respostas[q.id]));
    const com = (e) => est.map((x, k) => (x === e ? k : -1)).filter((k) => k >= 0);
    const vazias = com('vazia');
    if (vazias.length) return { lista: vazias, rot: 'sem resposta' };
    const parciais = com('parcial');
    return { lista: parciais, rot: parciais.length === 1 ? 'incompleta' : 'incompletas' };
  };
  // altura do que fica preso no alto da tela (cabeçalho e barra da prova)
  const topoFixo = () => {
    if (window.matchMedia(PAISAGEM_BAIXA).matches) return 12; // celular deitado: a barra fica numa coluna ao lado, nada preso no alto
    const barra = document.getElementById('barra');
    return (parseFloat(getComputedStyle(barra).top) || 0) + barra.offsetHeight + 8;
  };
  const rolarPara = (li, sempre = false, suave = false) => {
    const lim = topoFixo();
    const top = li.getBoundingClientRect().top;
    if (sempre || top < lim || top > window.innerHeight * 0.5) {
      const mover = suave && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: Math.max(0, top + window.scrollY - lim), behavior: mover ? 'smooth' : 'instant' });
    }
  };
  function atualizarFocoNav() {
    const { lista: pend, rot } = pendentes();
    document.getElementById('foco-ant').disabled = iFoco === 0;
    document.getElementById('foco-prox').innerHTML = iFoco === n - 1 ? 'Entregar' : 'Próxima <span aria-hidden="true">›</span>';
    const meio = document.getElementById('foco-meio');
    meio.innerHTML = `<strong>${iFoco + 1}</strong> de ${n}${pend.length ? `<span class="foco-pend"><span class="foco-sep"> · </span>${pend.length} ${rot}</span>` : ''}`;
    meio.disabled = !pend.some((k) => k !== iFoco);
  }
  function marcarAtual() {
    lis.forEach((li, k) => li.classList.toggle('atual', k === iFoco));
    document.querySelectorAll('#chips .chip').forEach((c) => {
      const on = modoFoco && Number(c.dataset.i) === iFoco;
      c.classList.toggle('atual', on);
      if (on) c.setAttribute('aria-current', 'step');
      else c.removeAttribute('aria-current');
    });
  }
  function irQuestao(k) {
    iFoco = Math.max(0, Math.min(n - 1, k));
    atual.focoI = iFoco;
    marcarAtual();
    salvar();
    rolarPara(lis[iFoco]);
  }
  // no modo "todas", a questão que está no alto da tela
  const questaoVisivel = () => {
    const lim = topoFixo();
    const k = lis.findIndex((li) => li.getBoundingClientRect().bottom > lim + 40);
    return k < 0 ? iFoco : k;
  };

  const salvar = () => {
    if (!conteudo.isConnected) return; // a prova já saiu da tela (entregue ou outra página)
    atualizarContagem(atual, qs);
    if (modoFoco) atualizarFocoNav();
    // se o simulado foi entregue ou trocado em outra aba, não sobrescreve (o vigia abaixo trata)
    const guardado = N.lerJSON(N.CHAVES.atual, null);
    if (guardado && guardado.id === atual.id) N.gravarJSON(N.CHAVES.atual, atual);
  };
  vigiarOutrasAbas(atual, qs);

  // fora da página (outra aba, outro app, tela bloqueada): saídas curtas contam no tempo; longas viram pausa
  E.provaId = atual.id;
  const elFora = document.getElementById('pausa-fora');
  const avisarFora = (ms) => {
    elFora.textContent = `Você ficou ${N.fmtDuracao(ms / 1000)} fora da prova: esse tempo não contou.`;
    elFora.hidden = false;
  };
  // pausado por causa de outro aparelho: diz de onde veio ou para onde foi
  const avisarAparelho = () => {
    if (!atual.pausadoEm) return;
    const msg = atual.levadoEm
      ? `Você levou este simulado para outro aparelho ${quandoFoi(atual.levadoEm)}. Se continuar aqui, o que marcar lá não aparece aqui.`
      : atual.chegouEm
        ? 'Simulado trazido de outro aparelho, com as respostas e o tempo que restava lá.'
        : '';
    if (!msg) return;
    elFora.textContent = msg;
    elFora.hidden = false;
  };
  if (foraMs) avisarFora(foraMs);
  else avisarAparelho();
  pararSaida();
  E.saida = (ev) => {
    if (!conteudo.isConnected) return pararSaida();
    if (ev.type === 'pagehide' || document.visibilityState === 'hidden') {
      N.registrarSaida(atual);
      salvar();
    } else if (atual.foraEm) {
      const ms = N.registrarVolta(atual);
      salvar();
      if (ms) {
        aplicarPausa(atual);
        avisarFora(ms);
      }
    }
  };
  document.addEventListener('visibilitychange', E.saida);
  window.addEventListener('pagehide', E.saida);
  // marca de presença: se o navegador fechar sem avisar (sem pagehide), a volta conta a saída a partir daqui
  E.marca = setInterval(() => {
    if (!conteudo.isConnected) return pararMarca();
    if (document.visibilityState !== 'visible' || atual.foraEm || atual.pausadoEm || atual.impresso) return;
    atual.vistoEm = Date.now();
    salvar();
  }, N.MARCA_MS);
  // tempo em cada questão, no modo "Uma por vez": só conta com a questão na tela (página à vista, sem pausa)
  let ultTick = Date.now();
  let semGravar = 0;
  E.tempoQ = setInterval(() => {
    const agora = Date.now();
    const dt = Math.min(agora - ultTick, 2000); // o computador dormiu: no máximo 2 s por volta
    ultTick = agora;
    if (!conteudo.isConnected) return pararMarca();
    if (!modoFoco || modoCartao || atual.pausadoEm || atual.foraEm || document.visibilityState !== 'visible') return;
    const id = qs[iFoco].id;
    atual.tempos[id] = Math.round(((atual.tempos[id] || 0) + dt / 1000) * 10) / 10;
    if (++semGravar >= 5) {
      semGravar = 0;
      salvar();
    }
  }, 1000);

  // relógio: um clique esconde os números (o anel fica); nos últimos 10 minutos eles voltam
  document.getElementById('relogio').addEventListener('click', () => {
    const resta = N.tempoRestante(atual);
    if (resta !== null && resta <= 600) return toast('Nos últimos 10 minutos o tempo fica à vista.');
    E.prefs.relogioOculto = !E.prefs.relogioOculto;
    N.gravarPrefs(E.prefs);
    aplicarRelogioOculto(atual);
  });
  const bDica = document.getElementById('prova-dica-fechar');
  if (bDica) {
    bDica.addEventListener('click', () => {
      E.prefs.dicaProva = true;
      N.gravarPrefs(E.prefs);
      document.getElementById('prova-dica').remove();
    });
  }

  // continuar aqui encerra a passagem de aparelho (os avisos somem)
  const retomar = () => {
    N.continuar(atual);
    delete atual.levadoEm;
    delete atual.chegouEm;
  };
  document.getElementById('btn-pausa').addEventListener('click', () => {
    if (atual.pausadoEm) retomar();
    else N.pausar(atual);
    salvar();
    aplicarPausa(atual);
  });
  document.getElementById('btn-continuar').addEventListener('click', () => {
    retomar();
    salvar();
    aplicarPausa(atual);
  });
  app.querySelectorAll('[data-levar]').forEach((b) =>
    b.addEventListener('click', () => {
      N.pausar(atual);
      atual.levadoEm = Date.now();
      delete atual.chegouEm;
      salvar();
      aplicarPausa(atual);
      avisarAparelho();
      abrirLevar(atual);
    })
  );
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
    // de volta do papel, as respostas entram pelo cartão-resposta
    app.querySelector('[data-modo="cartao"]').hidden = false;
    trocarModo('cartao');
  });

  // um item V/F "em dúvida" (a bandeira ao lado do V e do F)
  function alternarDuvItem(id, k) {
    const chave = `${id}:${k}`;
    if (fixosProva.has(chave)) return;
    const on = !atual.duvItens.includes(chave);
    atual.duvItens = on ? [...atual.duvItens, chave] : atual.duvItens.filter((x) => x !== chave);
    marcarDuvItem(lista.querySelector(`.questao[data-id="${CSS.escape(id)}"] .item[data-k="${k}"]`), on);
    salvar();
  }
  lista.addEventListener('click', (ev) => {
    const di = ev.target.closest('.vf-duv');
    if (di) {
      alternarDuvItem(di.closest('.questao').dataset.id, Number(di.closest('.item').dataset.k));
      return;
    }
    const d = ev.target.closest('.q-duvida');
    if (d) {
      const id = d.closest('.questao').dataset.id;
      const on = !atual.duvidas.includes(id);
      atual.duvidas = on ? [...atual.duvidas, id] : atual.duvidas.filter((x) => x !== id);
      marcarDuvida(d, on);
      salvar();
      return;
    }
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
    const i = Number(c.dataset.i);
    if (modoCartao) return irCartao(i, primeiroVazio(i), true);
    if (modoFoco) irQuestao(i);
    // a conta usa a altura real da barra presa no alto (no celular ela cresce com uma segunda linha de números)
    else rolarPara(lis[i], true, true);
  });
  function trocarModo(m) {
    const ehCartao = m === 'cartao';
    if (ehCartao === modoCartao && (ehCartao || (m === 'foco') === modoFoco)) return;
    if (m === 'foco' && !modoCartao) iFoco = questaoVisivel();
    modoCartao = ehCartao;
    if (ehCartao) atual.modo = 'cartao';
    else {
      delete atual.modo;
      modoFoco = m === 'foco';
      E.prefs.modoProva = m;
      N.gravarPrefs(E.prefs);
    }
    conteudo.classList.toggle('modo-foco', modoFoco);
    conteudo.classList.toggle('modo-cartao', modoCartao);
    app.querySelectorAll('[data-modo]').forEach((x) =>
      x.setAttribute('aria-pressed', String(ehCartao ? x.dataset.modo === 'cartao' : x.dataset.modo === m)));
    marcarAtual();
    salvar();
    // o cartão mostra também o que foi marcado nas questões
    if (ehCartao) aplicarRespostas(atual, qs);
    if (ehCartao) irCartao(0, primeiroVazio(0), false);
    else rolarPara(lis[iFoco], true);
  }
  app.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => trocarModo(b.dataset.modo)));

  // ---- cartão-resposta: V, F ou espaço (branco) preenchem o item marcado e passam ao seguinte;
  // nas numéricas, dois dígitos e o cartão segue para a próxima questão
  const cartao = document.getElementById('cartao');
  const linhasCartao = [...cartao.querySelectorAll('.cl')];
  let cur = { i: 0, k: 0 };
  // primeiro item sem resposta a partir da questão i (ou o item 0)
  function primeiroVazio(i) {
    const q = qs[i];
    if (q.t === 'B') return 0;
    const r = atual.respostas[q.id] || '';
    const livres = [...Array(q.g.length).keys()].filter((x) => !itemFixo(q, x));
    const k = livres.find((x) => r[x] !== 'V' && r[x] !== 'F');
    return k === undefined ? livres[0] || 0 : k;
  }
  function desenharCursorCartao() {
    cartao.querySelectorAll('.cl-item.cursor, .cl.atual').forEach((x) => x.classList.remove('cursor', 'atual'));
    const linha = linhasCartao[cur.i];
    linha.classList.add('atual');
    const it = linha.querySelector(`.cl-item[data-k="${cur.k}"]`);
    if (it) it.classList.add('cursor');
  }
  function irCartao(i, k = 0, rolar = true, passo = 1) {
    i = Math.max(0, Math.min(n - 1, i));
    const q = qs[i];
    if (q.t === 'A' && itemFixo(q, k)) {
      // item já acertado (revisão): o cursor pula para o vizinho que dá para responder
      let j = k;
      while (j >= 0 && j < q.g.length && itemFixo(q, j)) j += passo;
      if (j < 0 || j >= q.g.length) for (j = k; j >= 0 && j < q.g.length && itemFixo(q, j); j -= passo);
      if (j >= 0 && j < q.g.length) k = j;
    }
    cur = { i, k };
    desenharCursorCartao();
    const linha = linhasCartao[cur.i];
    if (rolar) rolarPara(linha, false, true);
    if (qs[cur.i].t === 'B') linha.querySelector('.cl-inp').focus({ preventScroll: true });
    else if (document.activeElement && document.activeElement.classList.contains('cl-inp')) document.activeElement.blur();
  }
  function avancarCartao() {
    const q = qs[cur.i];
    let k = cur.k + 1;
    while (q.t === 'A' && k < q.g.length && itemFixo(q, k)) k++;
    if (q.t === 'A' && k < q.g.length) irCartao(cur.i, k);
    else if (cur.i < n - 1) irCartao(cur.i + 1, 0);
    else desenharCursorCartao();
  }
  function marcarItem(i, k, v) {
    const q = qs[i];
    if (q.t === 'A' && itemFixo(q, k)) return;
    const arr = (atual.respostas[q.id] || '-'.repeat(q.g.length)).padEnd(q.g.length, '-').split('');
    arr[k] = v;
    atual.respostas[q.id] = arr.join('');
    aplicarRespostas(atual, qs);
    salvar();
  }
  cartao.addEventListener('click', (ev) => {
    const b = ev.target.closest('.cl-btn');
    const linha = ev.target.closest('.cl');
    if (!linha) return;
    const i = Number(linha.dataset.i);
    if (!b) {
      if (qs[i].t === 'B' || ev.target.closest('.cl-item')) {
        const it = ev.target.closest('.cl-item');
        irCartao(i, it ? Number(it.dataset.k) : 0, false);
      }
      return;
    }
    const k = Number(b.closest('.cl-item').dataset.k);
    const r = (atual.respostas[qs[i].id] || '')[k];
    marcarItem(i, k, r === b.dataset.v ? '-' : b.dataset.v);
    cur = { i, k };
    desenharCursorCartao();
  });
  cartao.addEventListener('input', (ev) => {
    const inp = ev.target.closest('.cl-inp');
    if (!inp) return;
    const v = inp.value.replace(/\D/g, '').slice(0, 2);
    if (inp.value !== v) inp.value = v;
    const i = Number(inp.closest('.cl').dataset.i);
    atual.respostas[qs[i].id] = v;
    aplicarRespostas(atual, qs);
    salvar();
    if (v.length === 2 && i < n - 1) irCartao(i + 1, primeiroVazio(i + 1));
  });
  cartao.addEventListener('keydown', (ev) => {
    const inp = ev.target.closest && ev.target.closest('.cl-inp');
    if (!inp) return;
    const i = Number(inp.closest('.cl').dataset.i);
    if (ev.key === 'Enter' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (inp.value.length === 1) inp.dispatchEvent(new Event('blur'));
      if (i < n - 1) irCartao(i + 1, primeiroVazio(i + 1));
    } else if (ev.key === 'ArrowUp' && i > 0) {
      ev.preventDefault();
      irCartao(i - 1, 0);
    }
  });
  cartao.addEventListener('focusin', (ev) => {
    const linha = ev.target.closest('.cl');
    if (linha && ev.target.classList.contains('cl-inp')) {
      cur = { i: Number(linha.dataset.i), k: 0 };
      desenharCursorCartao();
    }
  });
  cartao.addEventListener(
    'blur',
    (ev) => {
      const inp = ev.target.closest && ev.target.closest('.cl-inp');
      if (inp && inp.value.length === 1) {
        inp.value = inp.value.padStart(2, '0');
        atual.respostas[qs[Number(inp.closest('.cl').dataset.i)].id] = inp.value;
        aplicarRespostas(atual, qs);
        salvar();
      }
    },
    true
  );
  function teclaCartao(ev, tecla) {
    const q = qs[cur.i];
    if (tecla === 'ArrowDown' || tecla === 'ArrowUp') {
      ev.preventDefault();
      const j = cur.i + (tecla === 'ArrowDown' ? 1 : -1);
      if (j >= 0 && j < n) irCartao(j, Math.min(cur.k, qs[j].t === 'A' ? qs[j].g.length - 1 : 0));
    } else if (tecla === 'ArrowRight' || tecla === 'ArrowLeft' || tecla === 'Backspace') {
      ev.preventDefault();
      const tras = tecla !== 'ArrowRight';
      const antes = qs[cur.i].t === 'A' ? [...Array(cur.k).keys()].filter((x) => !itemFixo(qs[cur.i], x)) : [];
      if (tras && antes.length) irCartao(cur.i, antes[antes.length - 1], false);
      else if (tras && cur.i > 0) irCartao(cur.i - 1, qs[cur.i - 1].t === 'A' ? qs[cur.i - 1].g.length - 1 : 0, true, -1);
      else if (!tras) avancarCartao();
      else return;
      if (tecla === 'Backspace' && qs[cur.i].t === 'A') marcarItem(cur.i, cur.k, '-');
    } else if (q.t === 'A' && (tecla === 'V' || tecla === 'F' || tecla === ' ' || tecla === '-' || tecla === 'B')) {
      ev.preventDefault();
      marcarItem(cur.i, cur.k, tecla === 'V' || tecla === 'F' ? tecla : '-');
      avancarCartao();
    } else if (q.t === 'B' && /^[0-9]$/.test(tecla)) {
      ev.preventDefault();
      const inp = linhasCartao[cur.i].querySelector('.cl-inp');
      inp.focus();
      inp.value = tecla;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  document.getElementById('foco-ant').addEventListener('click', () => irQuestao(iFoco - 1));
  document.getElementById('foco-prox').addEventListener('click', () => (iFoco === n - 1 ? pedirEntrega() : irQuestao(iFoco + 1)));
  document.getElementById('foco-meio').addEventListener('click', () => {
    const pend = pendentes().lista.filter((k) => k !== iFoco);
    if (pend.length) irQuestao(pend.find((k) => k > iFoco) ?? pend[0]);
  });
  // teclado (fora dos campos de resposta): ← → trocam de questão; 0 a 4 escolhem o item; V e F marcam
  // o item escolhido (ou o primeiro sem resposta) e passam ao seguinte; nas numéricas, um dígito começa a resposta
  let cursor = null; // { i: questão, k: item }
  let ultimoVF = null; // item que a última tecla V ou F marcou: D logo depois põe esse item em dúvida
  const desenharCursor = () => {
    lista.querySelectorAll('.item.cursor').forEach((x) => x.classList.remove('cursor'));
    const it = cursor && lis[cursor.i].querySelector(`.item[data-k="${cursor.k}"]`);
    if (it) it.classList.add('cursor');
  };
  // um toque ou clique tira o realce do teclado
  lista.addEventListener('pointerdown', () => {
    cursor = null;
    ultimoVF = null;
    desenharCursor();
  });
  const naTela = (li) => {
    const r = li.getBoundingClientRect();
    return r.bottom > topoFixo() && r.top < window.innerHeight;
  };
  E.teclas = (ev) => {
    if (modalAtual || conteudo.hidden || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable]')) return;
    if (modoCartao) {
      // espaço num botão fora do cartão continua sendo o clique dele
      if (ev.key === ' ' && ev.target.closest && ev.target.closest('button, a') && !ev.target.closest('#cartao')) return;
      return teclaCartao(ev, ev.key.length === 1 ? ev.key.toUpperCase() : ev.key);
    }
    const i = modoFoco ? iFoco : cursor && naTela(lis[cursor.i]) ? cursor.i : questaoVisivel();
    const q = qs[i];
    const tecla = ev.key.length === 1 ? ev.key.toUpperCase() : ev.key;
    if (tecla === 'D') {
      // D: o item que acabou de ser marcado (ou o escolhido com 0 a 4) fica em dúvida; sem item, a questão inteira
      ev.preventDefault();
      const alvo = ultimoVF && ultimoVF.i === i ? ultimoVF : cursor && cursor.i === i ? cursor : null;
      if (q.t === 'A' && alvo) alternarDuvItem(q.id, alvo.k);
      else lis[i].querySelector('.q-duvida').click();
      return;
    }
    ultimoVF = null;
    if (tecla === 'ArrowRight' || tecla === 'ArrowLeft') {
      const j = i + (tecla === 'ArrowRight' ? 1 : -1);
      if (j < 0 || j >= n) return;
      ev.preventDefault();
      cursor = null;
      desenharCursor();
      if (modoFoco) irQuestao(j);
      else rolarPara(lis[j], true);
    } else if (/^[0-9]$/.test(tecla)) {
      if (q.t === 'B') {
        const inp = lis[i].querySelector('.inp-b');
        ev.preventDefault();
        inp.focus();
        inp.value = tecla;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (Number(tecla) < q.g.length && !itemFixo(q, Number(tecla))) {
        ev.preventDefault();
        cursor = { i, k: Number(tecla) };
        desenharCursor();
      }
    } else if ((tecla === 'V' || tecla === 'F') && q.t === 'A') {
      ev.preventDefault();
      const r = atual.respostas[q.id] || '';
      const livres = [...Array(q.g.length).keys()].filter((x) => !itemFixo(q, x));
      let k = cursor && cursor.i === i && livres.includes(cursor.k) ? cursor.k : -1;
      if (k < 0) {
        k = livres.find((x) => r[x] !== 'V' && r[x] !== 'F');
        if (k === undefined) k = livres[0];
      }
      if (k === undefined) return;
      lis[i].querySelector(`.item[data-k="${k}"] .vf-btn[data-v="${tecla}"]`).click();
      ultimoVF = { i, k };
      cursor = { i, k: livres.find((x) => x > k) ?? k };
      desenharCursor();
    }
  };
  document.addEventListener('keydown', E.teclas);
  const pedirEntrega = async () => {
    const brancos = contarBrancos(atual, qs);
    const partes = [];
    if (brancos.itens) partes.push(`${brancos.itens} ite${brancos.itens > 1 ? 'ns' : 'm'} V/F`);
    if (brancos.num) partes.push(`${brancos.num} ${brancos.num > 1 ? 'questões' : 'questão'} numérica${brancos.num > 1 ? 's' : ''}`);
    const dv = qs.map((q, k) => (atual.duvidas.includes(q.id) ? k + 1 : 0)).filter(Boolean);
    // itens em dúvida e em que questões estão
    const qdi = qs.map((q, k) => [k + 1, atual.duvItens.filter((s) => s.slice(0, -2) === q.id).length]).filter((x) => x[1]);
    const ndi = qdi.reduce((s, x) => s + x[1], 0);
    const texto = (dv.length ? `Marcadas como em dúvida: ${dv.length > 1 ? 'questões' : 'questão'} ${juntarE(dv)}. ` : '') +
      (ndi ? `${ndi} ite${ndi > 1 ? 'ns' : 'm'} em dúvida (${qdi.length > 1 ? 'questões' : 'questão'} ${juntarE(qdi.map((x) => x[0]))}). ` : '') +
      (partes.length
        ? `Ficaram em branco: ${partes.join(' e ')}. Em branco vale zero (não desconta). Depois de entregar não é possível alterar as respostas.`
        : 'Depois de entregar não é possível alterar as respostas.');
    const ok = await confirmar({ titulo: 'Entregar o simulado?', texto, sim: 'Entregar', nao: 'Continuar respondendo' });
    if (ok) entregar(false, atual.id);
  };
  document.getElementById('btn-entregar').addEventListener('click', pedirEntrega);
  document.getElementById('btn-entregar2').addEventListener('click', pedirEntrega);
  cartao.querySelector('[data-entregar-cartao]').addEventListener('click', pedirEntrega);

  marcarAtual();
  atualizarContagem(atual, qs);
  if (modoFoco) atualizarFocoNav();
  if (modoCartao) {
    const i0 = Math.max(0, qs.findIndex((q) => estadoQuestao(q, atual.respostas[q.id]) !== 'completa'));
    irCartao(i0, primeiroVazio(i0), false);
  }
  aplicarPausa(atual);
  iniciarTimer(atual);
}

function pararTeclas() {
  if (E.teclas) document.removeEventListener('keydown', E.teclas);
  E.teclas = null;
}

function pararMarca() {
  if (E.marca) clearInterval(E.marca);
  if (E.tempoQ) clearInterval(E.tempoQ);
  E.marca = null;
  E.tempoQ = null;
}

function pararSaida() {
  pararMarca();
  if (!E.saida) return;
  document.removeEventListener('visibilitychange', E.saida);
  window.removeEventListener('pagehide', E.saida);
  E.saida = null;
}

/** Saiu da prova para outra página do site: conta como saída (muito tempo fora vira pausa ao voltar). */
function deixarProva() {
  const id = E.provaId;
  E.provaId = null;
  pararSaida();
  if (!id) return;
  const a = N.lerJSON(N.CHAVES.atual, null);
  if (a && a.id === id) {
    N.registrarSaida(a);
    N.gravarJSON(N.CHAVES.atual, a);
  }
}

/** "3", "3 e 7", "3, 5 e 7" */
function juntarE(lista) {
  return lista.length < 2 ? lista.join('') : `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`;
}

function marcarDuvida(botao, on) {
  botao.classList.toggle('on', on);
  botao.setAttribute('aria-pressed', String(on));
}

/** Números do relógio escondidos (preferência), menos nos últimos 10 minutos. */
function aplicarRelogioOculto(atual) {
  const el = document.getElementById('relogio');
  if (!el) return;
  const resta = N.tempoRestante(atual);
  const oculto = !!E.prefs.relogioOculto && !(resta !== null && resta <= 600);
  if (el.dataset.oculto === String(oculto)) return;
  el.dataset.oculto = String(oculto);
  el.classList.toggle('oculto', oculto);
  // o leitor de tela lê o tempo e o que o botão faz
  el.querySelector('.rel-acao').textContent = oculto ? 'Tempo oculto. Mostrar o tempo' : `${atual.prazo ? ' restantes' : ' de prova'}. Ocultar o tempo`;
  el.title = oculto
    ? 'Mostrar o tempo'
    : `Ocultar o tempo${atual.prazo ? ' (volta a aparecer nos últimos 10 minutos)' : ''}`;
}

/** Mostra ou esconde as questões conforme o simulado esteja pausado. */
function aplicarPausa(atual) {
  const pausado = !!atual.pausadoEm;
  const conteudo = document.getElementById('prova-conteudo');
  if (!conteudo) return;
  conteudo.hidden = pausado;
  document.getElementById('pausa-painel').hidden = !pausado;
  if (!pausado) document.getElementById('pausa-fora').hidden = true;
  document.getElementById('chips').hidden = pausado;
  const b = document.getElementById('btn-pausa');
  b.querySelector('.pb-rot').textContent = pausado ? 'Continuar' : 'Pausar';
  // no celular o texto some e fica só o ícone: o nome do botão vem daqui
  const nome = pausado ? 'Continuar o simulado' : 'Pausar o simulado';
  b.setAttribute('aria-label', nome);
  b.title = nome;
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

const ICO_DUVIDA = `<svg class="ico-duvida" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 14.5V2.5"/><path
  class="ico-duvida-pano" d="M3.5 2.8h8.7l-2 3.2 2 3.2H3.5z"/></svg>`;

function htmlQuestaoProva(q, i, resp, duvida = false, duvItens = []) {
  const cab = `<div class="q-cab"><span class="q-num">Questão ${i + 1}</span>
    <span class="q-fonte">ANPEC ${q.a} · questão ${q.n} · ${q.t === 'A' ? 'tipo A (V/F)' : 'tipo B (numérica)'}</span>
    <button type="button" class="q-duvida nao-imprimir${duvida ? ' on' : ''}" aria-pressed="${duvida}"
      title="Marque para lembrar de voltar a ela antes de entregar">${ICO_DUVIDA}Questão em dúvida</button></div>`;
  let corpo = `<div class="q-enun">${q.e}</div>`;
  if (q.t === 'A') {
    corpo += `<ol class="itens">${q.i
      .map((it, k) => {
        if (itemFixo(q, k)) {
          // revisão só dos itens pendentes: este você já acertou e fica só como contexto
          return `<li class="item fixo" data-k="${k}">${rotuloItem(k)}<div class="item-txt">${it}</div>
            <div class="vf-fixo"><span class="vf-fixo-txt">você já acertou</span><b title="Gabarito">${q.g[k]}</b></div></li>`;
        }
        const r = resp ? resp[k] : '';
        const dk = duvItens.includes(`${q.id}:${k}`);
        return `<li class="item${dk ? ' duvida' : ''}" data-k="${k}">${rotuloItem(k)}<div class="item-txt">${it}</div>
          <div class="vf" role="group" aria-label="Item ${k}">${['V', 'F']
            .map((v) => `<button type="button" class="vf-btn${r === v ? ' on' : ''}" data-v="${v}" aria-pressed="${r === v}" title="${v === 'V' ? 'Verdadeiro' : 'Falso'} (tecla ${v})">${v}</button>`)
            .join('')}<button type="button" class="vf-duv nao-imprimir${dk ? ' on' : ''}" aria-pressed="${dk}" aria-label="Item ${k} em dúvida"
              title="Item em dúvida (tecla D logo depois do V ou F)">${ICO_DUVIDA}</button></div></li>`;
      })
      .join('')}</ol>`;
  } else {
    corpo += `<div class="resp-b"><label>Sua resposta (00 a 99)
      <input class="inp-b" type="text" inputmode="numeric" autocomplete="off" value="${N.esc(resp || '')}"
        aria-label="Resposta numérica da questão ${i + 1}" placeholder="__"></label></div>`;
  }
  return `<li class="questao" id="q-${i + 1}" data-id="${q.id}">${cab}${corpo}</li>`;
}

function marcarDuvItem(item, on) {
  const b = item && item.querySelector('.vf-duv');
  if (!b) return;
  item.classList.toggle('duvida', on);
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
}

/** Número do item dentro de um círculo, como no caderno de provas da ANPEC. */
function rotuloItem(k) {
  return `<span class="item-lbl"><span class="sr-only">Item </span>${k}</span>`;
}

// nome da prova no alto da tela no celular, onde cabem uns 85 px ao lado do relógio e do Entregar
const NOME_CURTO = { MICRO: 'Micro', MACRO: 'Macro', MAT: 'Matemática', EST: 'Estatística', EB: 'Economia Brasileira' };

// itens que a revisão mostra já respondidos ("id:item"), da prova aberta
let fixosProva = new Set();
const itemFixo = (q, k) => fixosProva.has(`${q.id}:${k}`);

function estadoQuestao(q, resp) {
  if (q.t === 'B') return resp ? 'completa' : 'vazia';
  const r = resp || '';
  let feitos = 0, abertos = 0;
  for (let k = 0; k < q.g.length; k++) {
    if (itemFixo(q, k)) continue;
    abertos++;
    if (r[k] === 'V' || r[k] === 'F') feitos++;
  }
  if (!feitos) return 'vazia';
  return feitos >= abertos ? 'completa' : 'parcial';
}

function atualizarContagem(atual, qs) {
  let resp = 0;
  const duvidas = atual.duvidas || [];
  const duvItens = atual.duvItens || [];
  qs.forEach((q, i) => {
    const st = estadoQuestao(q, atual.respostas[q.id]);
    if (st !== 'vazia') resp++;
    const chip = document.querySelector(`.chip[data-i="${i}"]`);
    if (chip) {
      // o ponto de dúvida vale para a questão inteira ou para algum item dela
      const dv = duvidas.includes(q.id) || duvItens.some((s) => s.slice(0, -2) === q.id);
      chip.classList.toggle('parcial', st === 'parcial');
      chip.classList.toggle('completa', st === 'completa');
      chip.classList.toggle('duvida', dv);
      chip.setAttribute('aria-label', `Questão ${i + 1}${dv ? ', em dúvida' : ''}`);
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
      for (let k = 0; k < q.g.length; k++) if (r[k] !== 'V' && r[k] !== 'F' && !itemFixo(q, k)) itens++;
    }
  }
  return { itens, num };
}

/** Anel do relógio: o arco que sobra é o tempo restante e some no sentido horário a partir do alto, como num timer. */
const ANEL_C = 2 * Math.PI * 8;
function atribAnel(frac) {
  const l = Math.max(0, Math.min(1, frac)) * ANEL_C;
  return { 'stroke-dasharray': `${l.toFixed(2)} ${ANEL_C.toFixed(2)}`, 'stroke-dashoffset': (l - ANEL_C).toFixed(2), opacity: l > 0.2 ? 1 : 0 };
}
function svgAnel(frac) {
  const at = Object.entries(atribAnel(frac)).map(([k, v]) => `${k}="${v}"`).join(' ');
  return `<svg class="rel-anel" viewBox="0 0 20 20" aria-hidden="true"><circle class="rel-trilho" cx="10" cy="10" r="8"/>` +
    `<circle class="rel-arco" cx="10" cy="10" r="8" transform="rotate(-90 10 10)" ${at}/></svg>`;
}

function iniciarTimer(atual) {
  const el = document.getElementById('relogio');
  const txt = document.getElementById('relogio-txt') || el;
  const arco = el.querySelector('.rel-arco');
  // tempo oficial do simulado (o prazo anda junto com as pausas, então isto não muda)
  const total = () => Math.max(1, (atual.prazo - atual.inicio - (atual.pausaTotal || 0)) / 1000);
  const tick = () => {
    aplicarRelogioOculto(atual);
    if (atual.prazo) {
      const resta = N.tempoRestante(atual);
      txt.textContent = N.fmtRelogio(Math.max(0, resta));
      if (arco) for (const [k, v] of Object.entries(atribAnel(resta / total()))) arco.setAttribute(k, v);
      el.classList.toggle('alerta', resta <= 600);
      el.classList.toggle('critico', resta <= 60);
      if (resta <= 0) {
        // com a página fora de vista, espera a volta: se ficar fora muito tempo, esse tempo vira pausa
        if (atual.foraEm) return;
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
      txt.textContent = N.fmtRelogio(N.tempoDecorrido(atual));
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
      atual.duvidas = Array.isArray(novo.duvidas) ? novo.duvidas : [];
      atual.duvItens = Array.isArray(novo.duvItens) ? novo.duvItens : [];
      // pausa, prazo e impressão feitos na outra aba
      atual.prazo = novo.prazo;
      atual.pausadoEm = novo.pausadoEm || null;
      atual.pausaTotal = novo.pausaTotal || 0;
      atual.impresso = !!novo.impresso;
      atual.levadoEm = novo.levadoEm;
      atual.chegouEm = novo.chegouEm;
      atual.vistoEm = novo.vistoEm; // a marca da aba em uso (uma marca velha daqui não pode voltar ao disco)
      atual.modo = novo.modo;
      // tempo por questão: cada aba só conta com ela à vista, então vale o maior
      const tp = novo.tempos && typeof novo.tempos === 'object' ? novo.tempos : {};
      atual.tempos = atual.tempos || {};
      for (const id of Object.keys(tp)) if (typeof tp[id] === 'number') atual.tempos[id] = Math.max(atual.tempos[id] || 0, tp[id]);
      // esta aba está fora de vista, mas a outra está em uso: o tempo fora conta a partir de agora
      if (atual.foraEm) atual.foraEm = Math.max(atual.foraEm, novo.foraEm || Date.now());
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
      N.ir('resultado/' + encodeURIComponent(atual.id));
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
        marcarDuvItem(item, (atual.duvItens || []).includes(`${q.id}:${k}`));
      });
    } else {
      const inp = li.querySelector('.inp-b');
      if (inp && document.activeElement !== inp) inp.value = r;
    }
    const d = li.querySelector('.q-duvida');
    if (d) marcarDuvida(d, (atual.duvidas || []).includes(q.id));
    // a mesma resposta no cartão-resposta
    const cl = document.querySelector(`.cl[data-id="${CSS.escape(q.id)}"]`);
    if (!cl) continue;
    if (q.t === 'A') {
      cl.querySelectorAll('.cl-item').forEach((item) => {
        const k = Number(item.dataset.k);
        item.classList.toggle('feito', r[k] === 'V' || r[k] === 'F');
        item.querySelectorAll('.cl-btn').forEach((b) => {
          const on = r[k] === b.dataset.v;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', String(on));
        });
      });
    } else {
      const inp = cl.querySelector('.cl-inp');
      if (inp && document.activeElement !== inp) inp.value = r;
    }
    cl.classList.toggle('completa', estadoQuestao(q, r) === 'completa');
  }
}

/** Cartão-resposta: a folha de respostas da prova impressa, para passar as respostas do papel. */
function htmlCartao(qs, atual) {
  const linhas = qs
    .map((q, i) => {
      const r = atual.respostas[q.id] || '';
      const campos =
        q.t === 'A'
          ? q.g
            .split('')
            .map((_, k) => itemFixo(q, k)
              ? `<div class="cl-item fixo" data-k="${k}" title="Item ${k}: você já acertou (${q.g[k]})"><span class="cl-k" aria-hidden="true">${k}</span><span class="cl-fixo">${q.g[k]}</span></div>`
              : `<div class="cl-item${r[k] === 'V' || r[k] === 'F' ? ' feito' : ''}" data-k="${k}"><span class="cl-k" aria-hidden="true">${k}</span>${['V', 'F']
              .map((v) => `<button type="button" class="cl-btn${r[k] === v ? ' on' : ''}" data-v="${v}" aria-pressed="${r[k] === v}"
                aria-label="Questão ${i + 1}, item ${k}: ${v === 'V' ? 'verdadeiro' : 'falso'}" tabindex="-1">${v}</button>`)
              .join('')}</div>`)
            .join('')
          : `<label class="cl-num"><span class="sr-only">Questão ${i + 1}, resposta numérica (00 a 99)</span><input class="cl-inp"
              type="text" inputmode="numeric" autocomplete="off" placeholder="__" value="${N.esc(r)}"></label>`;
      return `<li class="cl${estadoQuestao(q, r) === 'completa' ? ' completa' : ''}" data-i="${i}" data-id="${q.id}">
        <span class="cl-n">${i + 1}</span><span class="cl-fonte">${q.a} · Q${q.n}</span>
        <div class="cl-campos" role="group" aria-label="Questão ${i + 1}${q.t === 'B' ? ', numérica' : ''}">${campos}</div></li>`;
    })
    .join('');
  return `<section class="cartao nao-imprimir card" id="cartao" aria-labelledby="cartao-tit">
    <div class="cartao-cab"><h2 class="cartao-tit" id="cartao-tit">Cartão-resposta</h2>
      <p class="mudo">${atual.papel ? 'Passe as respostas que você marcou no papel. ' : ''}Clique em V ou F em cada item (de novo deixa em branco) e digite os dois dígitos nas numéricas.
        <span class="cartao-teclas">No teclado: <kbd>V</kbd> <kbd>F</kbd>, <kbd>espaço</kbd> para branco, <kbd>←</kbd> para voltar e <kbd>↑</kbd> <kbd>↓</kbd> entre questões.</span></p></div>
    <ol class="cartao-linhas">${linhas}</ol>
    <div class="cartao-pe"><button type="button" class="btn" data-entregar-cartao>Entregar e ver a correção</button></div>
  </section>`;
}

/** Segundos em cada questão (modo "Uma por vez"), para guardar no simulado entregue. */
function temposDaProva(atual, qs) {
  const tp = {};
  for (const q of qs) {
    const s = Math.round((atual.tempos && atual.tempos[q.id]) || 0);
    if (s > 0) tp[q.id] = s;
  }
  return Object.keys(tp).length ? { tempos: tp } : {};
}

async function entregar(porTempo, idEsperado) {
  pararTimer();
  pararVigia();
  pararSaida();
  E.provaId = null;
  const atual = N.lerJSON(N.CHAVES.atual, null);
  if (!atual || (idEsperado && atual.id !== idEsperado)) {
    // já entregue (ou trocado) em outra aba
    if (idEsperado && N.lerHistorico().tentativas.some((t) => t.id === idEsperado)) {
      N.ir('resultado/' + encodeURIComponent(idEsperado));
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
  const fixos = (atual.itensFixos || []).filter((s) => qs.some((q) => q.id === s.slice(0, -2)));
  const res = N.corrigirProva(qs, atual.respostas, fixos.length ? fixos : null);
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
    ...(atual.papel ? { papel: true } : {}),
    ...(atual.desafio ? { desafio: atual.desafio } : {}),
    ...((atual.duvidas || []).length ? { duvidas: atual.duvidas.filter((id) => qs.some((q) => q.id === id)) } : {}),
    ...((atual.duvItens || []).length ? { duvItens: atual.duvItens.filter((s) => qs.some((q) => q.id === s.slice(0, -2))) } : {}),
    ...(fixos.length ? { itensFixos: fixos } : {}),
    ...temposDaProva(atual, qs),
    resultado: {
      n: res.n,
      rp: res.rp,
      rp10: res.rp10,
      itens: res.itens,
      numericas: res.numericas,
      det: res.det.map((d) => ({ id: d.id, t: d.t, rq: d.rq, marcas: d.marcas, tc: (E.porId[d.id] || {}).tc })),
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
  N.ir('resultado/' + encodeURIComponent(t.id));
  if (porTempo) toast('Tempo esgotado — o simulado foi entregue automaticamente.');
}

// ===========================================================================
// Continuar em outro aparelho: o simulado vai inteiro num link (ver levar.js), mostrado como QR Code.
// Sem servidor: o que vai depois do "#" não sai do navegador.
// ===========================================================================
/** "às 14:32" (hoje) ou "em 07/12 às 14:32" */
function quandoFoi(ts) {
  const d = new Date(ts);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return `às ${hora}`;
  return `em ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hora}`;
}

// o código de levar o simulado (levar.js) só é baixado quando alguém usa o botão ou abre um link
let modLevar = null;
function carregarLevar() {
  if (!modLevar) {
    modLevar = import('./levar.js?v=20261221e').catch((e) => {
      modLevar = null;
      throw e;
    });
  }
  return modLevar;
}

function ctxLevar() {
  return { app, E, N, abrirModal, toast, copiarTexto, carregarBanco, rotear, qrSvg };
}

/** QR Code e link que levam o simulado em andamento (já pausado aqui) para outro aparelho. */
async function abrirLevar(atual, aoFechar) {
  try {
    (await carregarLevar()).abrirLevar(ctxLevar(), atual, aoFechar);
  } catch {
    toast('Não foi possível abrir agora. Confira a conexão e tente de novo.', 'erro');
  }
}

// a busca no banco (busca.js) só é baixada quando alguém busca
let modBusca = null;
async function viewBusca(texto) {
  app.innerHTML = '<p class="carregando">Carregando a busca…</p>';
  try {
    if (!modBusca) {
      modBusca = import('./busca.js?v=20261221e').catch((e) => {
        modBusca = null;
        throw e;
      });
    }
    const ctx = {
      app, E, N, carregarBanco, comecarSimulado, configPadrao, nomeTema, renderTex, rotuloItem,
      htmlBotaoCaderno, ligarBotoesCaderno, subtemasDe, nomeSub,
    };
    await (await modBusca).viewBusca(ctx, texto);
  } catch (e) {
    console.warn(e);
    if (document.body.dataset.rota !== 'busca') return;
    app.innerHTML = `<div class="aviso aviso-erro">Não foi possível abrir a busca. Confira a conexão e recarregue a página.</div>`;
  }
}

// Desafio entre amigos (desafio.js, baixado só quando alguém desafia, abre um desafio ou vê o placar):
// as questões, os nomes e as respostas de cada pessoa vão no link; sem servidor.
const DESAFIO_MAX_Q = 40;
let modDesafio = null;
function carregarDesafio() {
  if (!modDesafio) {
    modDesafio = import('./desafio.js?v=20261221e').catch((e) => {
      modDesafio = null;
      throw e;
    });
  }
  return modDesafio;
}

function ctxDesafio() {
  return { app, E, N, abrirModal, toast, copiarTexto, carregarBanco, comecarSimulado, rotuloItem, qrSvg, nomeTema, renderTex, MIN_POR_Q, MAX_Q: DESAFIO_MAX_Q,
    online: planilhaAtiva(), planilha };
}

async function usarDesafio(fn, ...args) {
  try {
    await (await carregarDesafio())[fn](ctxDesafio(), ...args);
  } catch (e) {
    console.warn(e);
    toast('Não foi possível abrir o desafio agora. Confira a conexão e tente de novo.', 'erro');
  }
}

async function viewDesafio(texto) {
  app.innerHTML = '<p class="carregando">Carregando o desafio…</p>';
  try {
    await (await carregarDesafio()).viewDesafio(ctxDesafio(), texto);
  } catch (e) {
    console.warn(e);
    if (document.body.dataset.rota !== 'desafio') return;
    app.innerHTML = `<section class="card levar"><h1 class="levar-tit">Não foi possível abrir o desafio</h1>
      <p>Confira a conexão e recarregue a página.</p>
      <div class="levar-acoes"><a class="btn" href="#/">Ir para os simulados</a></div></section>`;
  }
}

/** Página aberta pelo link (ou QR Code) de outro aparelho. */
async function viewLevar(texto) {
  app.innerHTML = '<p class="carregando">Carregando o simulado…</p>';
  try {
    await (await carregarLevar()).viewLevar(ctxLevar(), texto);
  } catch {
    if (document.body.dataset.rota !== 'levar') return;
    app.innerHTML = `<section class="card levar"><h1 class="levar-tit">Não foi possível abrir o simulado</h1>
      <p>Confira a conexão e recarregue a página.</p>
      <div class="levar-acoes"><a class="btn" href="#/">Ir para os simulados</a></div></section>`;
  }
}

// ===========================================================================
// Resultado
// ===========================================================================
async function viewResultado(id) {
  const t0 = N.lerHistorico().tentativas.find((x) => x.id === id);
  if (!t0) {
    app.innerHTML = `<div class="aviso">Simulado não encontrado neste navegador. <a href="#/desempenho">Ver o desempenho</a></div>`;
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
    ? 'questões da sua Revisão'
    : c.origem === 'oficial'
      ? `prova completa de ${c.anoIni}`
      : c.origem === 'desafio'
      ? 'desafio entre amigos'
      : c.origem === 'busca'
        ? `questões da busca${c.busca ? ` "${c.busca}"` : ''}`
        : [
          `${c.anoIni}–${c.anoFim}`,
          c.temas && c.temas.length ? `${c.temas.length} tema${c.temas.length > 1 ? 's' : ''}` : 'todos os temas',
          c.subs && c.subs.length ? `${c.subs.length} subtema${c.subs.length > 1 ? 's' : ''}` : null,
          c.tipos === 'A' ? 'só V/F' : c.tipos === 'B' ? 'só numéricas' : null,
          c.soIneditas ? 'só inéditas' : null,
        ]
        .filter(Boolean)
        .join(' · ');
  const erradas = r.det.filter((d) => String(d.marcas).includes('E')).map((d) => d.id);
  const limite = t.limite_s ?? (t.prazo ? (t.prazo - t.inicio) / 1000 : null);
  const tempo = t.papel
    ? 'feito no papel, respostas lançadas no cartão-resposta'
    : (limite
      ? `${N.fmtDuracao(t.duracao_s)} de ${N.fmtDuracao(limite)}${t.porTempo ? ' (tempo esgotado)' : ''}`
      : `${N.fmtDuracao(t.duracao_s)} (sem limite)`) +
      (t.pausas_s >= 60 ? ` · pausas: ${N.fmtDuracao(t.pausas_s)}` : '') +
      (t.impresso ? ' · feito no papel' : '');

  const numBranco = r.det.filter((d) => (d.t === 'B' || (!d.t && String(d.marcas || '').length === 1)) && d.marcas === 'B').length;
  const totalItens = (r.itens.ni || 0) + (r.numericas.total || 0);
  const totalBranco = (r.itens.b || 0) + numBranco;
  const ehParcial = totalItens > 0 && totalBranco / totalItens >= 0.5;
  app.innerHTML = `
    <div class="so-impressao cab-impressao"><strong>Simulado ANPEC — ${N.esc(nomeMat)}</strong>
      <span>${N.fmtData(t.fim)} · ${N.esc(URL_APP)}</span></div>
    <section class="res-topo">
      <div><div class="res-tit-linha"><h1 class="page-title">Resultado em ${N.esc(nomeMat)}</h1>${ehParcial ? `<span class="selo-parcial">Parcial · ${totalBranco} em branco</span>` : ''}</div>
        <p class="lead-sm">${N.fmtData(t.fim)} · ${r.n} ${r.n === 1 ? 'questão' : 'questões'} · ${N.esc(filtros)} · tempo: ${N.esc(tempo)}</p></div>
    </section>
    <div class="acoes-res nao-imprimir">
      ${erradas.length && !doCaderno(t) ? `<button type="button" class="btn" id="btn-erros">Refazer os erros (${erradas.length})</button>` : ''}
      <button type="button" class="btn${erradas.length && !doCaderno(t) ? ' btn-sec' : ''}" id="btn-novo">${doCaderno(t) ? 'Voltar à Revisão' : 'Novo simulado'}</button>
      ${t.desafio || r.n > DESAFIO_MAX_Q ? '' : '<button type="button" class="btn btn-sec" id="btn-desafio">Desafiar amigos</button>'}
      <button type="button" class="btn btn-sec menu-exportar-btn" id="menu-exportar-btn" popovertarget="menu-exportar-lista">Exportar e compartilhar<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg></button>
      <div class="menu-exportar-lista" id="menu-exportar-lista" popover="auto">
        <button type="button" id="btn-pdf"><strong>PDF da correção</strong><span>para imprimir ou guardar</span></button>
        <button type="button" id="btn-insta"><strong>Imagem para os Stories</strong><span>a nota num cartão 9:16</span></button>
        <button type="button" id="btn-salvar-sim"><strong>Arquivo deste simulado (.json)</strong><span>cópia para importar depois</span></button>
      </div>
    </div>
    ${htmlAvisoRecorrecao(t)}
    <section class="card res-hero">
      <div class="res-nota">
        <div class="placar"><span class="placar-num">${N.fmtNum(r.rp10)}</span><span class="placar-de">/ 10</span></div>
        <p class="placar-leg">Resultado da prova (RP, soma dos RQ)${r.n !== 10 ? ` na escala de 10 questões · soma em ${r.n} ${r.n === 1 ? 'questão' : 'questões'}: ${N.fmtNum(r.rp)}` : ''}</p>
        <ul class="metricas">
          <li class="met-ok"><strong>${r.itens.c}</strong><span>${r.itens.c === 1 ? 'item certo' : 'itens certos'}</span></li>
          <li class="met-erro"><strong>${r.itens.e}</strong><span>${r.itens.e === 1 ? 'errado' : 'errados'}</span></li>
          <li><strong>${r.itens.b}</strong><span>em branco</span></li>
          ${r.numericas.total ? `<li><strong>${r.numericas.c}/${r.numericas.total}</strong><span>numéricas${numBranco ? ` (${numBranco} em branco)` : ''}</span></li>` : ''}
        </ul>
        ${!doCaderno(t) && erradas.length ? `<p class="res-ponte-rev"><strong>${erradas.length} ${erradas.length === 1 ? 'questão entrou' : 'questões entraram'} na Revisão automática</strong> · <a href="#/caderno">Abrir Revisão →</a></p>` : ''}
      </div>
      <div class="res-est">${doCaderno(t) ? htmlRevisaoCaderno(t) : htmlEstimativa(est, r.rp10)}</div>
    </section>
    ${t.desafio ? '<section class="card desafio-card nao-imprimir" id="desafio-card" aria-labelledby="desafio-tit"><p class="carregando">Carregando o placar…</p></section>' : ''}
    ${htmlAlertaBackup()}
    <div class="res-grade">
      <section class="card"><h2 class="card-sub">Por tema</h2>${htmlTemasResultado(t)}</section>
      ${doCaderno(t) ? '' : `<section class="card"><h2 class="card-sub">Comparado com antes</h2>${htmlComparacao(t)}</section>`}
      <div class="card"><h2 class="card-sub">Resultado por questão (RQ, de −1 a +1)</h2>${svgBarrasRQ(r.det)}</div>
      ${t.tempos ? `<section class="card card-tempo"><h2 class="card-sub">Tempo × resultado por questão</h2>${htmlTempoQuestoes(t)}</section>` : ''}
      ${htmlDuvidasItens(t)}
      <section class="card comunidade" id="comunidade">${htmlComunidadeInicial()}</section>
    </div>
    <section class="academic-section secao">
      <div class="section-header-row"><h2 class="section-title">Correção</h2>
        <span class="legenda-corr"><span class="m m-C">✓</span> certo <span class="m m-E">✗</span> errado
        <span class="m m-B">–</span> em branco <span class="m m-A">A</span> anulado${(t.itensFixos || []).length ? ' <span class="m m-fixo"></span> já tinha acertado' : ''}</span></div>
      <div class="seg filtro-corr nao-imprimir" id="filtro-corr" role="group" aria-label="Quais questões mostrar">${FILTROS_CORRECAO
        .filter(([v]) => v !== 'duvida' || (t.duvidas || []).length || (t.duvItens || []).length)
        .map(([v, r]) => `<button type="button" data-filtro="${v}" aria-pressed="${v === 'todas'}">${r} <span class="filtro-n"></span></button>`)
        .join('')}</div>
      <p class="cad-vazio" id="corr-vazio" hidden>Nenhuma questão com esse filtro.</p>
      <ol class="questoes correcao" id="lista-corr">${qs.map((q, i) => htmlQuestaoCorrecao(q, i, t)).join('')}</ol>
    </section>
    ${htmlApoioCartao()}
  `;
  renderTex(app);
  ligarApoioCartao();
  ligarAlertaBackup();

  // menu Exportar e compartilhar: popover nativo (top-layer, Esc e clique fora pelo navegador)
  const menuBtn = document.getElementById('menu-exportar-btn');
  const menuLista = document.getElementById('menu-exportar-lista');
  const temPopover = Object.hasOwn(HTMLElement.prototype, 'popover');
  menuLista.addEventListener('click', (ev) => {
    if (!ev.target.closest('button')) return;
    if (temPopover) menuLista.hidePopover();
    else menuLista.classList.remove('aberto');
  });
  if (!temPopover) {
    menuLista.removeAttribute('popover');
    menuBtn.addEventListener('click', () => menuLista.classList.toggle('aberto'));
  }

  document.getElementById('btn-pdf').addEventListener('click', async () => {
    await qrApoioPronto();
    imprimirComoPdf(`simulado-anpec-${t.materia.toLowerCase()}-${dataArquivo(t.fim)}`);
  });
  document.getElementById('btn-insta').addEventListener('click', () => exportarImagem(t, est));
  document.getElementById('btn-desafio')?.addEventListener('click', () => usarDesafio('abrirDesafiar', t));
  if (t.desafio) usarDesafio('montarCard', t, document.getElementById('desafio-card'));
  document.getElementById('btn-salvar-sim').addEventListener('click', () => {
    baixarHistorico([t], `simulado-anpec-${t.materia.toLowerCase()}-${dataArquivo(t.fim)}-${horaArquivo(t.fim)}.json`);
    toast('Arquivo salvo. Para recuperar, use Desempenho → Importar arquivos.');
  });
  ligarBotoesCaderno(app); // também liga os botões "Reportar erro"
  ligarFiltroCorrecao(t);
  const bErros = document.getElementById('btn-erros');
  if (bErros) bErros.addEventListener('click', () => comecarDoCaderno(t.materia, erradas, false));
  document.getElementById('btn-novo').addEventListener('click', () => {
    if (doCaderno(t)) {
      N.ir('#/caderno');
      return;
    }
    // a prova completa de um ano não vira o padrão: volta o padrão da prova
    E.prefs.ultimaConfig = t.config && !['oficial', 'desafio'].includes(t.config.origem) ? { ...t.config } : configPadrao(t.materia);
    N.gravarPrefs(E.prefs);
    N.ir('#/');
  });
  carregarComunidade(t, qs);
}

/** Itens certos em cada tema deste simulado, do pior ao melhor; marca o tema que já tinha erro em simulados anteriores. */
function htmlTemasResultado(t) {
  // primeiro os temas com erro (do pior ao melhor), depois os sem erro
  const st = statsTemas([t]).sort((a, b) => (b.erradas > 0) - (a.erradas > 0) || a.c / a.n - b.c / b.n || b.erradas - a.erradas);
  if (!st.length) return '<p class="mudo">Sem os temas destas questões.</p>';
  const antes = new Set(
    statsTemas(N.lerHistorico().tentativas.filter((x) => x.resultado && x.id !== t.id && x.materia === t.materia && x.fim < t.fim))
      .filter((s) => s.erradas > 0)
      .map((s) => s.tc)
  );
  const vis = st.slice(0, 6);
  return `<ul class="pm temas-res">${vis
    .map((s) => {
      const pct = s.c / s.n;
      const rec = s.erradas > 0 && antes.has(s.tc);
      return `<li class="pm-linha">
        <div class="pm-nome"><strong>${N.esc(nomeTemaCod(t.materia, s.tc))}</strong>
          <span>${s.erradas ? `errou ${s.erradas} de ${s.q}` : s.c ? `${s.q} ${s.q === 1 ? 'questão' : 'questões'}, sem erro` : `${s.q} ${s.q === 1 ? 'questão' : 'questões'} em branco`}${rec ? ' · <em class="recorrente">erro recorrente</em>' : ''}</span></div>
        <div class="pm-barra" role="img" aria-label="${N.fmtPct(pct)} dos itens certos"><i style="width:${(pct * 100).toFixed(1)}%"></i></div>
        <span class="pm-pct">${N.fmtPct(pct)}</span></li>`;
    })
    .join('')}</ul>${st.length > vis.length ? `<p class="nota">E mais ${st.length - vis.length} ${st.length - vis.length === 1 ? 'tema' : 'temas'} com melhor resultado.</p>` : ''}`;
}

/** Nota deste simulado contra o anterior e contra a média dos anteriores, na mesma prova. */
function htmlComparacao(t) {
  const ts = simuladosDeProva(N.lerHistorico(), t.materia).filter((x) => x.fim <= t.fim);
  const prev = ts.filter((x) => x.id !== t.id);
  if (!prev.length) {
    return `<p class="mudo">Primeiro simulado de ${N.esc(N.MATERIAS[t.materia])} neste navegador. Os próximos serão comparados com este.</p>`;
  }
  const nota = t.resultado.rp10;
  const media = prev.reduce((s, x) => s + x.resultado.rp10, 0) / prev.length;
  const dif = (d) => `<em class="${d >= 0.005 ? 'pos' : d <= -0.005 ? 'neg' : ''}">${Math.abs(d) < 0.005 ? 'igual' : N.fmtSinal(d)}</em>`;
  const ultimos = [...prev.slice(-7), t];
  const notas = ultimos.map((x) => x.resultado.rp10);
  return `<div class="comp-kpis">
      <p><span>Contra o anterior</span>${dif(nota - prev[prev.length - 1].resultado.rp10)}<small>tinha ${N.fmtNum(prev[prev.length - 1].resultado.rp10)} em ${dataSim(prev[prev.length - 1].fim)}</small></p>
      ${prev.length > 1 ? `<p><span>Contra a sua média</span>${dif(nota - media)}<small>média de ${N.fmtNum(media)} em ${prev.length} simulados</small></p>` : ''}
    </div>
    ${ultimos.length > 1 ? caixaGrafico(svgLinha(
      ultimos.map((x) => {
        const d = new Date(x.fim);
        // o simulado aberto fica sempre num ponto só; os anteriores do mesmo dia dividem a faixa e o rótulo
        return { v: x.resultado.rp10, dia: x.id === t.id ? 'este' : codDia(d), rotulo: x.id === t.id ? 'este' : diaMes(d), dica: [`${N.MATERIAS[x.materia]} · nota ${N.fmtNum(x.resultado.rp10)}`, N.fmtData(x.fim)] };
      }),
      { min: Math.floor(Math.min(0, ...notas)), max: Math.ceil(Math.max(...notas, Math.floor(Math.min(0, ...notas)) + 2)), fmtEixo: (v) => N.fmtNum(v, 0), titulo: 'Nota dos últimos simulados desta prova' }
    )) : ''}
    <a class="link-btn" href="#/desempenho">Ver o desempenho</a>`;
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
  const r = t.resultado;
  const nIt = r.itens.c + r.itens.e + r.itens.b + r.numericas.total;
  const certos = r.itens.c + r.numericas.c;
  const so = (t.itensFixos || []).length;
  return `<h2 class="card-sub">Como foi a revisão</h2>
    <p>Você acertou <strong>${certos} de ${nIt}</strong> ${nIt === 1 ? 'item revisado' : 'itens revisados'}.</p>
    <p class="mudo">Cada item tem a própria contagem: o que você acertou volta em intervalos maiores
      (${C.INTERVALOS.join(', ')} dias); o que errou ou deixou em branco volta amanhã. A questão sai da Revisão quando
      todos os itens dela estiverem dominados.${so ? ' Os itens que você já tinha acertado apareceram só como contexto e não entram na nota.' : ''}
      Não há posição estimada aqui: as questões foram escolhidas entre as que você errou, não sorteadas como numa prova.</p>
    <a class="btn btn-sec btn-peq" href="#/caderno">Abrir a Revisão</a>`;
}

function htmlEstimativa(est, rp10) {
  if (!est) {
    return `<h2 class="card-sub">Posição estimada</h2>
      <p class="mudo">Para estimar a posição, informe a média e o desvio-padrão de cada prova da edição de referência em <code>config.js</code>.</p>`;
  }
  return `<h2 class="card-sub">Posição estimada · ANPEC ${N.esc(REF.edicao || '')}</h2>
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
  const W = 420, H = 116, base = 94, alt = 72, pad = 14;
  const a = Math.max(-10, Math.min(est.media - 3.2 * est.dp, rp10 - 0.5));
  const b = Math.min(10, Math.max(est.media + 3.2 * est.dp, rp10 + 0.5));
  const px = (v) => pad + ((v - a) / (b - a)) * (W - pad * 2);
  const py = (v) => base - Math.exp(-0.5 * ((v - est.media) / est.dp) ** 2) * alt;
  const xr = Math.max(a, Math.min(b, rp10));
  const xv = px(xr), xm = px(est.media);
  let curva = '', area = `M${px(a).toFixed(1)} ${base}`;
  for (let i = 0; i <= 120; i++) {
    const v = a + ((b - a) * i) / 120;
    curva += `${i ? 'L' : 'M'}${px(v).toFixed(1)} ${py(v).toFixed(1)}`;
  }
  for (let i = 0; i <= 120; i++) {
    const v = a + ((xr - a) * i) / 120;
    area += `L${px(v).toFixed(1)} ${py(v).toFixed(1)}`;
  }
  area += `L${xv.toFixed(1)} ${base}Z`;
  const ladoEsq = xv < xm ? true : xv > W - pad - 42;
  const txVoce = ladoEsq ? Math.max(pad, xv - 6) : Math.min(W - pad, xv + 6);
  const ancVoce = ladoEsq ? 'end' : 'start';
  return `<svg class="curva" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sua posição na distribuição estimada">
    <path d="${area}" class="curva-area"/><path d="${curva}" class="curva-linha"/>
    <line x1="${pad}" y1="${base}" x2="${W - pad}" y2="${base}" class="curva-eixo"/>
    <line x1="${xm.toFixed(1)}" y1="16" x2="${xm.toFixed(1)}" y2="${base}" class="curva-media"/>
    <line x1="${xv.toFixed(1)}" y1="6" x2="${xv.toFixed(1)}" y2="${base}" class="curva-voce"/>
    <text x="${xm.toFixed(1)}" y="${H - 4}" text-anchor="middle" class="curva-txt">média ${N.fmtNum(est.media)}</text>
    <text x="${txVoce.toFixed(1)}" y="14" text-anchor="${ancVoce}" class="curva-txt curva-txt-voce">você</text>
  </svg>`;
}

/** Mini gráfico com o RQ de cada questão (de −1 a +1). */
function svgBarrasRQ(det) {
  const W = 480, H = 150, esq = 28, dir = 10, topo = 16, base = 126;
  const meio = (topo + base) / 2;
  const esc = (base - topo) / 2;
  const larg = (W - esq - dir) / Math.max(det.length, 1);
  const grade = [
    { v: 1, rot: '+1' },
    { v: 0, rot: '0' },
    { v: -1, rot: '−1' },
  ]
    .map(({ v, rot }) => {
      const y = meio - v * esc;
      return `<line x1="${esq}" y1="${y.toFixed(1)}" x2="${W - dir}" y2="${y.toFixed(1)}" class="${v === 0 ? 'barra-eixo' : 'barra-grade'}"/>
        <text class="barra-num" x="${esq - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${rot}</text>`;
    })
    .join('');
  const barras = det
    .map((d, i) => {
      const h = Math.max(Math.abs(d.rq) * esc, 2);
      const y = d.rq >= 0 ? meio - h : meio;
      const cls = d.rq > 0.0001 ? 'pos' : d.rq < -0.0001 ? 'neg' : 'zero';
      const x = esq + i * larg;
      const bw = Math.min(larg * 0.58, 28);
      const bx = x + (larg - bw) / 2;
      return `<rect class="barra-${cls}" x="${bx.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}"
        height="${h.toFixed(1)}" rx="2"><title>Questão ${i + 1}: RQ ${N.fmtSinal(d.rq)}</title></rect>
        <text class="barra-num" x="${(x + larg / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle">${i + 1}</text>`;
    })
    .join('');
  return `<svg class="barras-rq" viewBox="0 0 ${W} ${H}" role="img" aria-label="Resultado de cada questão, de −1 a +1">
    ${grade}${barras}</svg>`;
}

/**
 * Tempo em cada questão (modo "Uma por vez") com a cor do resultado dela, e as questões-armadilha: muito tempo
 * para sair sem ponto. A linha tracejada é o tempo médio da prova por questão.
 */
/**
 * Itens marcados "em dúvida": quantos deram certo e errado, e se arriscar compensa. Pela regra da ANPEC
 * (1 errado anula 1 certo), marcar um item na dúvida só vale a pena para quem acerta mais da metade deles.
 */
function htmlDuvidasItens(t) {
  const aqui = N.placarDuvidas([t]);
  if (!aqui.n) return '';
  const todos = N.placarDuvidas(N.lerHistorico().tentativas);
  const saldo = aqui.certos - aqui.errados;
  const marcados = aqui.certos + aqui.errados;
  const pct = (x) => `${Math.round((x / aqui.n) * 100)}%`;
  const plural = (x, um, varios) => `${x} ${x === 1 ? um : varios}`;
  let resumo;
  if (!marcados) resumo = `Você deixou em branco ${aqui.n === 1 ? 'o item' : `os ${aqui.n} itens`} em dúvida: não ganhou nem perdeu pontos com ${aqui.n === 1 ? 'ele' : 'eles'}.`;
  else {
    resumo = `Saldo do palpite nos itens em dúvida: <strong class="${saldo > 0 ? 'dv-pos' : saldo < 0 ? 'dv-neg' : ''}">${saldo > 0 ? '+' : saldo < 0 ? '−' : ''}${plural(Math.abs(saldo), 'item', 'itens')}</strong>
      (cada errado anula um certo).`;
  }
  // A conclusão vem de todos os simulados (num só, são poucos itens). Arriscar rende, em média, 2p − 1 item
  // por item (1 errado anula 1 certo): só compensa se a taxa real de acerto p passa de 50%. Como a taxa
  // observada varia muito com poucos itens, só se conclui quando o intervalo de 95% fica todo de um lado de 50%.
  const resp = todos.certos + todos.errados;
  const taxa = resp ? todos.certos / resp : 0;
  const [lo, hi] = N.intervaloWilson(todos.certos, resp);
  const p100 = (x) => `${Math.round(x * 100)}%`;
  const obs = `Em todos os seus simulados, você acertou <strong>${p100(taxa)}</strong> dos itens que marcou em dúvida e respondeu (${todos.certos} de ${resp}).`;
  const conclusao = resp < 10
    ? `Ainda são poucos itens para tirar conclusões (${plural(resp, 'respondido', 'respondidos')} em dúvida no total). Continue marcando: com mais simulados, dá para ver se o seu palpite acerta mais da metade.`
    : lo > 0.5
      ? `${obs} Mesmo com a margem de erro (de ${p100(lo)} a ${p100(hi)}), fica acima da metade: até aqui, arriscar nesses itens tem rendido pontos.`
      : hi < 0.5
        ? `${obs} Mesmo com a margem de erro (de ${p100(lo)} a ${p100(hi)}), fica abaixo da metade: até aqui, o palpite tem tirado pontos. Na dúvida, deixe em branco.`
        : `${obs} Ainda não dá para dizer se o seu palpite acerta mais ou menos da metade: com ${resp} itens, a taxa real pode estar entre ${p100(lo)} e ${p100(hi)}. Continue marcando a dúvida; a conclusão aparece quando houver itens suficientes.`;
  const seg = (cls, x, rot) => (x ? `<i class="${cls}" style="width:${pct(x)}" title="${plural(x, 'item', 'itens')} ${rot}"></i>` : '');
  return `<section class="card card-duvidas"><h2 class="card-sub">Itens em dúvida</h2>
    <p class="dv-cont">${plural(aqui.n, 'item marcado', 'itens marcados')}: ${plural(aqui.certos, 'certo', 'certos')},
      ${plural(aqui.errados, 'errado', 'errados')} e ${aqui.brancos} em branco.</p>
    <div class="dv-barra" role="img" aria-label="${aqui.certos} certos, ${aqui.errados} errados, ${aqui.brancos} em branco">
      ${seg('dv-c', aqui.certos, 'certos')}${seg('dv-e', aqui.errados, 'errados')}${seg('dv-b', aqui.brancos, 'em branco')}</div>
    <p class="dv-resumo">${resumo}</p>
    <p class="tq-alerta">${conclusao}</p></section>`;
}

function htmlTempoQuestoes(t) {
  const det = t.resultado.det.map((d, i) => ({ ...d, i, s: (t.tempos && t.tempos[d.id]) || 0 }));
  const com = det.filter((d) => d.s > 0);
  if (!com.length) return '<p class="mudo">Sem tempo registrado.</p>';
  const ref = MIN_POR_Q * 60;
  const ord = com.map((d) => d.s).sort((a, b) => a - b);
  const mediana = ord[Math.floor((ord.length - 1) / 2)];
  // armadilha: passou do tempo médio da prova (e bem acima do seu ritmo) e saiu com RQ zero ou negativo
  const lim = Math.max(ref, mediana * 1.5);
  const armadilhas = com.filter((d) => d.rq <= 0.0001 && d.s >= lim).sort((a, b) => b.s - a.s);
  const W = 300, H = 132, topo = 14, base = 108;
  const max = Math.max(ref * 1.15, ...com.map((d) => d.s));
  const py = (s) => base - (s / max) * (base - topo);
  const larg = W / det.length;
  const barras = det
    .map((d) => {
      const x = d.i * larg;
      const bw = Math.min(larg * 0.6, 22);
      const bx = x + (larg - bw) / 2;
      const cls = d.rq > 0.0001 ? 'pos' : d.rq < -0.0001 ? 'neg' : 'zero';
      const dica = `Questão ${d.i + 1}: ${d.s ? N.fmtDuracao(d.s) : 'sem tempo registrado'} · RQ ${N.fmtSinal(d.rq)}`;
      const h = d.s ? Math.max(base - py(d.s), 2) : 0;
      const marca = armadilhas.includes(d);
      return `<g class="tq-mark"><rect class="evo-alvo" x="${x.toFixed(1)}" y="0" width="${larg.toFixed(1)}" height="${H}"><title>${dica}</title></rect>
        ${h ? `<rect class="barra-${cls}" x="${bx.toFixed(1)}" y="${(base - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2"/>` : ''}
        ${marca ? `<text class="tq-val" x="${(x + larg / 2).toFixed(1)}" y="${(base - h - 4).toFixed(1)}" text-anchor="middle">${N.esc(N.fmtDuracao(d.s))}</text>` : ''}
        <text class="barra-num" x="${(x + larg / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${d.i + 1}</text></g>`;
    })
    .join('');
  const yRef = py(ref).toFixed(1);
  const svg = `<svg class="barras-rq barras-tempo" viewBox="0 0 ${W} ${H}" role="img"
      aria-label="Minutos em cada questão, com a cor do resultado; a linha tracejada marca ${MIN_POR_Q} minutos">
    <line x1="0" y1="${yRef}" x2="${W}" y2="${yRef}" class="tq-ref"/>
    <text x="${W}" y="${(Number(yRef) - 4).toFixed(1)}" text-anchor="end" class="tq-ref-txt">${MIN_POR_Q} min por questão</text>
    <line x1="0" y1="${base}" x2="${W}" y2="${base}" class="barra-eixo"/>${barras}</svg>`;
  const legenda = `<p class="tq-legenda"><span><i class="tq-cor barra-pos"></i>RQ positivo</span><span><i class="tq-cor barra-zero"></i>zero</span>
    <span><i class="tq-cor barra-neg"></i>negativo</span></p>`;
  const resumo = `<p class="tq-resumo">${com.length === det.length ? 'Tempo de todas as questões' : `Tempo de ${com.length} de ${det.length} questões`}
    (contado só no modo "Uma por vez", com a questão na tela) · mediana de ${N.fmtDuracao(mediana)} por questão.</p>`;
  const lista = armadilhas.length
    ? `<p class="tq-alerta"><strong>Onde o tempo não rendeu:</strong> ${armadilhas
      .slice(0, 3)
      .map((d) => `questão ${d.i + 1} (${N.fmtDuracao(d.s)}, RQ ${N.fmtSinal(d.rq)})`)
      .join('; ')}. Na prova, vale pular e voltar depois.</p>`
    : '';
  return svg + legenda + resumo + lista;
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
  // o banco é o mesmo da entrega (ou a entrega não anotou a versão): não foi o gabarito que mudou, a nota guardada é que não batia
  if (!t.versaoBanco || t.versaoBanco === E.manifest.versao) {
    return `<div class="aviso aviso-recorrecao nao-imprimir"><strong>Nota recalculada.</strong> A nota guardada não batia com as suas respostas${quais}. Nota guardada: ${N.fmtNum(rc.rp10Original)}; recalculada: ${N.fmtNum(t.resultado.rp10)}.</div>`;
  }
  return `<div class="aviso aviso-recorrecao nao-imprimir"><strong>Nota recalculada.</strong> O gabarito de
    ${rc.questoes.length > 1 ? `${rc.questoes.length} questões` : 'uma questão'} deste simulado${quais} foi corrigido
    depois da entrega. Nota na entrega: ${N.fmtNum(rc.rp10Original)}; com o gabarito corrigido:
    ${N.fmtNum(t.resultado.rp10)}.</div>`;
}

// filtros da correção: [valor, rótulo, a questão entra?(marcas, id, simulado, questões no caderno)]
const FILTROS_CORRECAO = [
  ['todas', 'Todas', () => true],
  ['erro', 'Com erro', (m) => m.includes('E')],
  ['branco', 'Em branco', (m) => m.includes('B')],
  ['caderno', 'Na revisão', (m, id, t, cad) => cad.has(id)],
  ['duvida', 'Em dúvida', (m, id, t) => (t.duvidas || []).includes(id) || (t.duvItens || []).some((s) => s.slice(0, -2) === id)],
];

/** Liga os filtros da correção (o caderno é relido a cada clique: a pessoa pode ter guardado questões). */
function ligarFiltroCorrecao(t) {
  const barra = document.getElementById('filtro-corr');
  const lis = [...document.querySelectorAll('#lista-corr > .questao[data-id]')];
  let cad = new Set();
  const passa = (v, li) => FILTROS_CORRECAO.find((f) => f[0] === v)[2](li.dataset.marcas || '', li.dataset.id, t, cad);
  const contar = () => {
    cad = new Set(C.montarCaderno(N.lerHistorico()).filter((s) => s.estado !== 'arquivada').map((s) => s.id));
    barra.querySelectorAll('[data-filtro]').forEach((b) => {
      b.querySelector('.filtro-n').textContent = lis.filter((li) => passa(b.dataset.filtro, li)).length;
    });
  };
  contar();
  barra.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-filtro]');
    if (!b) return;
    contar();
    barra.querySelectorAll('[data-filtro]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    let vis = 0;
    for (const li of lis) {
      const ok = passa(b.dataset.filtro, li);
      li.classList.toggle('fora-filtro', !ok);
      if (ok) vis++;
    }
    document.getElementById('corr-vazio').hidden = vis > 0;
  });
}

function htmlQuestaoCorrecao(q, i, t) {
  if (!q) {
    return `<li class="questao"><p class="mudo">A questão ${N.esc(t.questoes[i])} não está mais no banco.</p></li>`;
  }
  const resp = t.respostas[q.id] || '';
  const fx = N.itensFixosDe(t.itensFixos, q.id);
  const d = N.corrigirQuestao(q, resp, fx);
  const tema = nomeTema(q);
  const duvida = (t.duvidas || []).includes(q.id);
  const seg = t.tempos && t.tempos[q.id];
  const cab = `<div class="q-cab"><span class="q-num">Questão ${i + 1}</span>
    <span class="q-fonte">ANPEC ${q.a} · questão ${q.n}${tema ? ' · ' + N.esc(tema) : ''}${seg ? ` · <span class="q-tempo">${N.fmtDuracao(seg)} nela</span>` : ''}</span>${duvida ? `<span class="tag-duvida">${ICO_DUVIDA}em dúvida</span>` : ''}${fmtRQ(d.rq)}
    <span class="q-acoes nao-imprimir">${htmlBotaoCaderno(q.id)}
    <button type="button" class="link-btn q-reportar" data-reportar="${q.id}">Reportar erro</button></span></div>`;
  let corpo = `<div class="q-enun">${q.e}</div>`;
  const rot = { V: 'V', F: 'F', A: 'anulado' };
  if (q.t === 'A') {
    corpo += `<ol class="itens itens-corr">${q.i
      .map((it, k) => {
        const g = q.g[k];
        if (fx.has(k) && g !== 'A') {
          // revisão só dos itens pendentes: este não foi perguntado
          return `<li class="item corr-fixo" data-k="${k}">${rotuloItem(k)}<div class="item-txt">${it}</div>
            <div class="corr-box"><span class="corr-txt">já tinha acertado · gabarito: <b>${g}</b></span></div></li>`;
        }
        const m = d.marcas[k];
        const sua = resp[k] === 'V' || resp[k] === 'F' ? resp[k] : '–';
        const icone = { C: '✓', E: '✗', B: '–', A: 'A' }[m];
        const dk = (t.duvItens || []).includes(`${q.id}:${k}`);
        return `<li class="item corr-${m}" data-k="${k}">${rotuloItem(k)}<div class="item-txt">${it}</div>
          <div class="corr-box">${dk ? `<span class="tag-duvida">${ICO_DUVIDA}em dúvida</span>` : ''}<span class="m m-${m}" aria-label="${{ C: 'certo', E: 'errado', B: 'em branco', A: 'anulado' }[m]}">${icone}</span>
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
  return `<li class="questao" data-id="${q.id}" data-marcas="${String(d.marcas)}">${cab}${corpo}</li>`;
}

function htmlComunidadeInicial() {
  if (!mediasAtivas()) {
    return `<h2 class="card-sub">Comparação com outros estudantes</h2>
      <p class="mudo">A comparação com a média dos estudantes aparece quando a plataforma está conectada ao banco de
      estatísticas.</p>`;
  }
  return '<h2 class="card-sub">Comparação com outros estudantes</h2><p class="mudo">Carregando médias…</p>';
}

async function carregarComunidade(t, qs) {
  const box = document.getElementById('comunidade');
  if (!box || !mediasAtivas()) return;
  try {
    const fonte = await fonteMedias();
    const [stq, stm] = await Promise.all([fonte.estatisticasQuestoes(t.questoes), fonte.estatisticasMaterias()]);
    const minhas = Object.fromEntries(t.resultado.det.map((d) => [d.id, d]));
    // o servidor só agrega simulados com ao menos metade das questões respondidas (schema.sql)
    const respondidas = t.resultado.det.filter((d) => /[CE]/.test(d.marcas)).length;
    const tirarMinha = !!t[marcaEnvio()] && respondidas * 2 >= t.resultado.det.length;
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
    let html = '<h2 class="card-sub">Comparação com outros estudantes</h2>';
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
    box.innerHTML = '<h2 class="card-sub">Comparação com outros estudantes</h2><p class="mudo">Não foi possível carregar as estatísticas agora.</p>';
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
  return CFG.appUrl || location.origin + N.BASE;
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
const estadoCaderno = { mat: '', tema: '', busca: '', est: 'ativas', simMat: '', simSel: 'revisar', simN: 10, simCrono: false };

/** Texto para busca: sem acentos, minúsculo e sem os comandos do TeX. */
function normalizarBusca(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .toLowerCase();
}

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
  if (a && !a.arquivada) return { txt: 'Na revisão ✓', no: true };
  return { txt: estaNoCaderno(id) ? 'Anotar o motivo' : 'Guardar para revisão', no: false };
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
      ? 'Esta questão já está na Revisão.'
      : noCaderno
        ? 'Como você errou, ela já entrou na Revisão sozinha. Anote o motivo para lembrar depois.'
        : 'Ela entra na Revisão e volta amanhã.';
  const acoes = [{ rotulo: 'Cancelar' }];
  if (noCaderno) {
    acoes.push({
      rotulo: 'Tirar das revisões',
      fn: () => {
        C.anotar(id, { arquivada: Date.now() });
        toast('Fora das revisões. Ela continua na lista da Revisão, no filtro "Fora das revisões".');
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
      toast('Salvo na Revisão.');
      if (aoMudar) aoMudar();
    },
  });
  m = abrirModal({
    titulo: q ? `Revisão · ANPEC ${q.a}, questão ${q.n}` : 'Revisão',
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
  if (!(await bancoOuNada(mat))) return;
  const pool = ids.map((id) => E.porId[id]).filter(Boolean);
  if (!pool.length) return toast('Nenhuma questão disponível.', 'erro');
  // padrão: só os itens pendentes; os já acertados aparecem respondidos, como contexto
  let fixos = null;
  if (E.prefs.revisarItens !== 'inteira') {
    const tents = C.tentativasPorQuestao(N.lerHistorico());
    const cad = C.lerCaderno().itens;
    fixos = pool.flatMap((q) => C.itensFixos(q, C.situacao(q.id, tents[q.id], cad[q.id])));
  }
  comecarSimulado({ ...configPadrao(mat), n: pool.length, cronometro, origem: 'caderno' }, pool, { fixos });
}

/** "itens 1 e 3 pendentes", para o cartão da questão na Revisão (só quando não são todos os itens). */
function textoPendentes(s, q) {
  if (!q || q.t !== 'A' || !s.pendentes.length || s.estado === 'dominada' || s.estado === 'arquivada') return '';
  const validos = q.g.split('').filter((g) => g !== 'A').length;
  if (s.pendentes.length >= validos) return 'todos os itens pendentes';
  const l = s.pendentes;
  return `${l.length === 1 ? 'item' : 'itens'} ${l.length === 1 ? l[0] : `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`} ${l.length === 1 ? 'pendente' : 'pendentes'}`;
}

function htmlItemCaderno(s) {
  const q = E.porId[s.id];
  const tema = q ? nomeTema(q) : '';
  const ult = s.ultima ? `última vez: ${NOME_RESULTADO[s.ultima.r]} em ${N.fmtData(s.ultima.em, false)}` : '';
  const a = s.anotacao;
  const sid = N.esc(s.id);
  const pend = textoPendentes(s, q);
  return `<li class="cad-item est-${s.estado}" data-id="${sid}">
    <div class="cad-cab"><span class="cad-tit">${q ? `ANPEC ${q.a} · questão ${q.n}` : N.esc(s.id)}</span>
      <span class="cad-estado">${textoEstado(s)}</span></div>
    <p class="cad-meta">${N.esc(N.MATERIAS[s.materia] || s.materia)}${tema ? ' · ' + N.esc(tema) : ''}${pend ? ` · <span class="cad-pend">${pend}</span>` : ''}</p>
    <p class="cad-hist">${s.tentativas} tentativa${s.tentativas === 1 ? '' : 's'} · ${s.erros} erro${s.erros === 1 ? '' : 's'}${s.emDuvida ? ` · ${s.emDuvida} ${s.emDuvida === 1 ? 'item acertado' : 'itens acertados'} em dúvida` : ''}${ult ? ' · ' + ult : ''}${s.fav ? ' · <span class="cad-fav">★ favorita</span>' : ''}</p>
    ${a && (a.motivo || a.nota) ? `<p class="cad-nota">${a.motivo ? `<strong>${N.esc(nomeMotivo(a.motivo))}.</strong> ` : ''}${N.esc(a.nota || '')}</p>` : ''}
    <div class="cad-acoes">
      ${q ? `<button type="button" class="btn btn-sec btn-peq" data-refazer="${sid}">Refazer</button>` : ''}
      ${q && s.ultima ? `<button type="button" class="link-btn" data-ver="${sid}" aria-expanded="false">Ver a última correção</button>` : ''}
      <button type="button" class="link-btn" data-anotar="${sid}">Anotar</button>
      ${s.estado === 'arquivada' ? `<button type="button" class="link-btn" data-reativar="${sid}">Voltar às revisões</button>` : ''}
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
  app.innerHTML = '<p class="carregando">Carregando a revisão…</p>';
  const mats0 = [...new Set(C.montarCaderno(N.lerHistorico()).map((s) => s.materia))].filter((m) => N.MATERIAS[m]);
  // cada banco tem 500–700 KB: numa conexão ruim, depois de 15 s a página abre com o que já chegou
  // (questões sem o banco aparecem sem o enunciado) e se redesenha quando o resto chegar
  const todos = Promise.allSettled(mats0.map(carregarBanco));
  const r = await comPrazo(todos, 15000);
  if (N.rotaAtual().split('/')[0] !== 'caderno') return; // saiu durante o carregamento
  if (r === 'prazo') {
    todos.then(() => {
      if (N.rotaAtual().split('/')[0] === 'caderno' && !document.querySelector('#app .cad-questao:not([hidden])')) viewCaderno().catch((e) => falhaDaPagina(e, 'caderno'));
    });
  } else r.filter((x) => x.status === 'rejected').forEach((x) => console.warn(x.reason));
  // calculado de novo: ao carregar um banco, um gabarito corrigido pode mudar o histórico
  const lista = C.ordenar(C.montarCaderno(N.lerHistorico()));
  const dias = `${C.INTERVALOS.slice(0, -1).join(', ')} e ${C.INTERVALOS[C.INTERVALOS.length - 1]} dias`;
  const topo = `<section class="inicio-topo">
      ${htmlTopo('Revisão', `<p class="lead-sm cad-lead">Os itens que você errou, de volta no momento certo: ${dias} depois.</p>`)}
    </section>`;
  if (!lista.length) {
    // vazio: explica como ele se enche sozinho
    const passos = [
      ['Entra sozinha', 'Errou um item num simulado, ou acertou em dúvida? A questão vem para cá, sem você fazer nada.',
        '<span class="gf-vf"><b class="erro">✗</b><em>errou → revisão</em></span>'],
      ['Volta no dia certo', `Você refaz só os itens que errou, em ${dias}: acertou, o intervalo cresce; errou, recomeça.`, FIG_GUIA.caderno],
      ['Você anota o porquê', 'Teoria, conta, desatenção… Os motivos mais comuns aparecem em Desempenho.',
        '<span class="gf-motivos"><i>Errei a conta</i><i>Teoria</i></span>'],
    ];
    app.innerHTML = `${topo}
      <section class="card vazio-des cad-vazio-card">
        <h2 class="card-title">Nada para revisar ainda</h2>
        <p class="mudo">Esta página se preenche sozinha com os seus erros:</p>
        <ul class="previas">${passos
          .map(([t, d, fig]) => `<li class="previa"><span class="previa-fig" aria-hidden="true">${fig}</span><strong>${t}</strong><span>${d}</span></li>`)
          .join('')}</ul>
        <div class="vazio-acoes"><a class="btn" href="#/">Começar um simulado</a>
          <span class="mudo">Na correção, <strong>Guardar para revisão</strong> guarda qualquer outra questão.</span></div>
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
          <div class="cad-hoje-vazio"><p class="mudo">Nenhuma revisão para hoje.${proxima ? ` A próxima: ${textoEstado(proxima).replace('Revisar ', '')}.` : ''}</p>
          ${proxima && E.porId[proxima.id] ? '<button type="button" class="btn btn-sec btn-peq" id="btn-antecipar-rev">Antecipar próximas revisões</button>' : ''}</div>`}
      <p class="cad-resumo"><strong>${ativos}</strong> ${ativos === 1 ? 'questão' : 'questões'} · <strong>${conta((s) => s.estado === 'revisar')}</strong> para revisar ·
        <strong>${conta((s) => s.erros >= 2 && s.estado !== 'arquivada')}</strong> erradas mais de uma vez ·
        <strong>${conta((s) => s.estado === 'dominada')}</strong> dominadas</p>
    </section>

    <section class="card">
      <h2 class="card-title">Simulado de revisão</h2>
      <div class="cad-form">
        <div class="campo"><label class="rotulo" for="cad-sim-mat">Prova</label>
          <select id="cad-sim-mat">${mats.map((m) => `<option value="${m}" ${m === estadoCaderno.simMat ? 'selected' : ''}>${N.esc(N.MATERIAS[m])}</option>`).join('')}</select></div>
        <div class="campo"><label class="rotulo" for="cad-sim-sel">Quais questões</label>
          <select id="cad-sim-sel">${C.SELECOES.map(([v, r]) => `<option value="${v}" ${v === estadoCaderno.simSel ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
        <div class="campo"><label class="rotulo" for="cad-sim-n">Quantas</label>
          <select id="cad-sim-n">${[5, 10, 15, 20].map((n) => `<option value="${n}" ${n === estadoCaderno.simN ? 'selected' : ''}>até ${n}</option>`).join('')}</select></div>
      </div>
      <div class="seg cad-modo" role="group" aria-label="O que responder em cada questão">${[
        ['pendentes', 'Só os itens pendentes'],
        ['inteira', 'Questão inteira'],
      ].map(([v, r]) => `<button type="button" data-revisar-itens="${v}" aria-pressed="${(E.prefs.revisarItens === 'inteira' ? 'inteira' : 'pendentes') === v}">${r}</button>`).join('')}</div>
      <p class="mudo cad-modo-txt" id="cad-modo-txt"></p>
      <label class="opcao"><input type="checkbox" id="cad-sim-crono" ${estadoCaderno.simCrono ? 'checked' : ''}> Com o tempo oficial (${MIN_POR_Q} min por questão)</label>
      <div class="cad-sim-pe">
        <span class="resumo-pool" id="cad-sim-info" aria-live="polite"></span>
        <button type="button" class="btn" id="cad-sim-comecar">Começar</button>
      </div>
    </section>

    <section class="secao cad-secao">
      <div class="section-header-row"><h2 class="section-title">Questões</h2>
        <span class="mudo" id="cad-conta" aria-live="polite"></span></div>
      <div class="cad-filtros">
        <label class="sr-only" for="cad-busca">Buscar nas questões</label>
        <input type="search" id="cad-busca" class="cad-busca" placeholder="Buscar no enunciado ou nas anotações"
          autocomplete="off" spellcheck="false" value="${N.esc(estadoCaderno.busca)}">
        <label class="sr-only" for="cad-fil-mat">Prova</label>
        <select id="cad-fil-mat"><option value="">Todas as provas</option>
          ${mats.map((m) => `<option value="${m}" ${m === estadoCaderno.mat ? 'selected' : ''}>${N.esc(N.MATERIAS[m])}</option>`).join('')}</select>
        <label class="sr-only" for="cad-fil-tema">Tema</label>
        <select id="cad-fil-tema"></select>
        <label class="sr-only" for="cad-fil-est">Situação</label>
        <select id="cad-fil-est">${FILTROS_CADERNO.map(([v, r]) => `<option value="${v}" ${v === estadoCaderno.est ? 'selected' : ''}>${r}</option>`).join('')}</select>
      </div>
      <ul class="cad-lista" id="cad-lista"></ul>
    </section>
    <p class="nota">${contaEntrou()
      ? 'A Revisão é guardada na sua conta, junto com o histórico, e aparece em qualquer aparelho em que você entrar.'
      : `A Revisão fica neste navegador, com o histórico. Para guardar uma cópia ou levar para outro aparelho, use
      <a href="#/desempenho">Desempenho</a> → Exportar tudo: o arquivo leva a Revisão junto.`}</p>`;

  const elLista = document.getElementById('cad-lista');
  const elTema = document.getElementById('cad-fil-tema');
  // temas das questões do caderno (da prova escolhida), agrupados por prova
  const desenharTemas = () => {
    const porMat = new Map();
    for (const s of lista) {
      const q = E.porId[s.id];
      if (!q || !q.tc || (estadoCaderno.mat && s.materia !== estadoCaderno.mat)) continue;
      if (!porMat.has(s.materia)) porMat.set(s.materia, new Set());
      porMat.get(s.materia).add(q.tc);
    }
    const chaves = [...porMat].flatMap(([m, tcs]) => [...tcs].map((tc) => `${m}|${tc}`));
    if (!chaves.includes(estadoCaderno.tema)) estadoCaderno.tema = '';
    const opcao = (m, tc) => `<option value="${m}|${N.esc(tc)}" ${`${m}|${tc}` === estadoCaderno.tema ? 'selected' : ''}>${N.esc(nomeTemaCod(m, tc))}</option>`;
    const ordenados = (tcs) => [...tcs].sort(N.compararCodigos);
    elTema.innerHTML = '<option value="">Todos os temas</option>' + (porMat.size === 1
      ? [...porMat].map(([m, tcs]) => ordenados(tcs).map((tc) => opcao(m, tc)).join('')).join('')
      : [...porMat].map(([m, tcs]) => `<optgroup label="${N.esc(N.MATERIAS[m])}">${ordenados(tcs).map((tc) => opcao(m, tc)).join('')}</optgroup>`).join(''));
    elTema.disabled = !chaves.length;
  };
  // texto de busca de cada questão: título, prova, tema, motivo, anotação, enunciado e itens (sem acentos nem maiúsculas)
  const indice = new Map();
  const textoBusca = (s) => {
    if (!indice.has(s.id)) {
      const q = E.porId[s.id];
      const a = s.anotacao || {};
      const partes = [N.MATERIAS[s.materia], a.motivo ? nomeMotivo(a.motivo) : '', a.nota || ''];
      if (q) partes.push(`anpec ${q.a} questao ${q.n}`, nomeTema(q), q.e, ...(q.i || []));
      indice.set(s.id, normalizarBusca(partes.join(' ').replace(/<[^>]*>/g, ' ')));
    }
    return indice.get(s.id);
  };
  const desenharLista = () => {
    const f = (FILTROS_CADERNO.find((x) => x[0] === estadoCaderno.est) || FILTROS_CADERNO[0])[2];
    const termos = normalizarBusca(estadoCaderno.busca).split(/\s+/).filter(Boolean);
    const [tMat, tTc] = estadoCaderno.tema.split('|');
    const vis = lista.filter((s) => {
      if (estadoCaderno.mat && s.materia !== estadoCaderno.mat) return false;
      if (!f(s)) return false;
      if (tTc && (s.materia !== tMat || (E.porId[s.id] || {}).tc !== tTc)) return false;
      return !termos.length || termos.every((x) => textoBusca(s).includes(x));
    });
    elLista.innerHTML = vis.length
      ? vis.map(htmlItemCaderno).join('')
      : `<li class="cad-vazio">${termos.length ? 'Nenhuma questão com essa busca.' : 'Nenhuma questão com esse filtro.'}</li>`;
    document.getElementById('cad-conta').textContent = `${vis.length} de ${lista.length}`;
  };
  desenharTemas();
  let esperaBusca = null;
  document.getElementById('cad-busca').addEventListener('input', (ev) => {
    estadoCaderno.busca = ev.target.value;
    clearTimeout(esperaBusca);
    esperaBusca = setTimeout(desenharLista, 150);
  });
  const escolhidasSimulado = () => {
    const sel = (C.SELECOES.find((x) => x[0] === estadoCaderno.simSel) || C.SELECOES[0])[2];
    return lista.filter((s) => s.materia === estadoCaderno.simMat && sel(s) && E.porId[s.id]);
  };
  const desenharSimulado = () => {
    const todas = escolhidasSimulado();
    const n = Math.min(estadoCaderno.simN, todas.length);
    const info = document.getElementById('cad-sim-info');
    // quantos itens ficam para responder nas questões que entram
    const inteira = E.prefs.revisarItens === 'inteira';
    let nIt = 0, nTot = 0;
    for (const s of todas.slice(0, n)) {
      const q = E.porId[s.id];
      const tot = q.t === 'A' ? q.g.split('').filter((g) => g !== 'A').length : 1;
      nTot += tot;
      nIt += inteira ? tot : tot - C.itensFixos(q, s).length;
    }
    document.getElementById('cad-modo-txt').textContent = inteira
      ? 'Você responde todos os itens de novo; cada item conta na revisão dele.'
      : n
        ? `Você responde ${nIt} de ${nTot} itens; os que já acertou aparecem respondidos, só para dar o contexto.`
        : 'Você refaz só os itens errados ou em dúvida; os já acertados ficam preenchidos como contexto.';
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
      if (chave === 'mat') desenharTemas();
      if (chave === 'mat' || chave === 'est' || chave === 'tema') desenharLista();
      else desenharSimulado();
    });
  aoMudar('cad-fil-mat', 'mat');
  aoMudar('cad-fil-tema', 'tema');
  aoMudar('cad-fil-est', 'est');
  aoMudar('cad-sim-mat', 'simMat');
  aoMudar('cad-sim-sel', 'simSel');
  aoMudar('cad-sim-n', 'simN', Number);
  aoMudar('cad-sim-crono', 'simCrono');
  app.querySelectorAll('[data-revisar-itens]').forEach((b) =>
    b.addEventListener('click', () => {
      E.prefs.revisarItens = b.dataset.revisarItens;
      N.gravarPrefs(E.prefs);
      app.querySelectorAll('[data-revisar-itens]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      desenharSimulado();
    })
  );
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
  const bAntecipar = document.getElementById('btn-antecipar-rev');
  if (bAntecipar && proxima) {
    bAntecipar.addEventListener('click', () => {
      const ids = lista.filter((s) => s.estado === 'aguardando' && s.materia === proxima.materia && E.porId[s.id]).slice(0, estadoCaderno.simN).map((s) => s.id);
      if (ids.length) comecarDoCaderno(proxima.materia, ids, false);
    });
  }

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
// Desempenho: evolução e histórico numa página só
// ===========================================================================
// filtro, gráfico e lista escolhidos, mantidos enquanto a página fica aberta
const estadoDesemp = { mat: '', metrica: 'nota', todos: false };

// [chave, nome da aba, legenda sob o gráfico, unidade mostrada no título do card]
const METRICAS = [
  ['nota', 'Nota', 'Nota de cada simulado, na escala de 10. A faixa cinza junta os simulados do mesmo dia.', 'por simulado'],
  ['acerto', 'Acerto', 'Porcentagem dos itens certos em cada semana (de segunda a domingo).', 'por semana'],
  ['questoes', 'Questões', 'Questões feitas em cada semana (de segunda a domingo).', 'por semana'],
  ['horas', 'Horas', `Horas com o simulado aberto em cada semana, sem as pausas (até ${MAX_HORAS_SIMULADO} h por simulado).`, 'por semana'],
];

/** Simulados de prova (sem os do caderno), do mais antigo ao mais recente. */
function simuladosDeProva(hist, materia) {
  return hist.tentativas
    .filter((t) => t.resultado && !doCaderno(t) && (!materia || t.materia === materia))
    .sort((a, b) => a.fim - b.fim);
}

function somaAcertos(ts) {
  return ts.reduce((s, t) => {
    const a = acertosDe(t);
    return { c: s.c + a.c, total: s.total + a.total };
  }, { c: 0, total: 0 });
}

function nomeTemaCod(materia, tc) {
  return (E.temas[materia] && E.temas[materia][tc]) || `Tema ${tc}`;
}

/** Acertos e questões erradas de cada tema (pelo tema guardado em cada questão do simulado). */
function statsTemas(ts) {
  const mapa = {};
  for (const t of ts) {
    for (const d of t.resultado.det) {
      const m = String(d.marcas || '').replace(/A/g, '');
      if (!d.tc || !m) continue;
      const k = `${t.materia}|${d.tc}`;
      const s = mapa[k] || (mapa[k] = { materia: t.materia, tc: d.tc, q: 0, erradas: 0, c: 0, n: 0 });
      s.q++;
      s.c += (m.match(/C/g) || []).length;
      s.n += m.length;
      if (m.includes('E')) s.erradas++;
    }
  }
  return Object.values(mapa);
}

function dataSim(ts) {
  const d = new Date(ts);
  return `${d.getDate()} ${MESES[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`;
}

function dataCurta(ts) {
  return new Date(ts).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
}

function htmlKpis(ts) {
  const horas = ts.reduce((s, t) => s + horasDe(t), 0);
  const questoes = ts.reduce((s, t) => s + t.resultado.n, 0);
  const ac = somaAcertos(ts);
  const media = (l) => l.reduce((s, t) => s + t.resultado.rp10, 0) / l.length;
  const recentes = ts.slice(-5);
  const anteriores = ts.slice(-10, -5);
  const dif = anteriores.length ? media(recentes) - media(anteriores) : null;
  return `<div class="kpis">
    <div class="kpi"><strong>${ac.total ? N.fmtPct(ac.c / ac.total) : '—'}</strong><span>dos itens certos</span></div>
    <div class="kpi"><strong>${N.fmtInt(ts.length)}</strong><span>simulado${ts.length === 1 ? '' : 's'} · ${N.fmtInt(questoes)} questões</span></div>
    <div class="kpi" title="Tempo com o simulado aberto, sem as pausas (até ${MAX_HORAS_SIMULADO} h por simulado)"><strong>${fmtHoras(horas)}</strong><span>de estudo</span></div>
    <div class="kpi"><strong>${N.fmtNum(media(recentes))}</strong><span>${recentes.length === 1 ? 'nota do último simulado' : `nota média dos últimos ${recentes.length}`}${
      dif === null ? '' : ` <em class="${dif >= 0 ? 'pos' : 'neg'}" title="em relação ${anteriores.length === 1 ? 'ao anterior' : `aos ${anteriores.length} anteriores`}">${N.fmtSinal(dif)}</em>`}</span></div>
  </div>`;
}

function svgEvolucao(ts, materia, metrica) {
  if (metrica === 'nota') {
    const ultimos = ts.slice(-120);
    const notas = ultimos.map((t) => t.resultado.rp10);
    const ref = materia && REF.provas && REF.provas[materia];
    const lo = Math.floor(Math.min(0, ...notas, ref ? ref.media : 0));
    const hi = Math.ceil(Math.max(...notas, ref ? ref.media : 0, lo + 2));
    return svgLinha(
      ultimos.map((t, i) => {
        const d = new Date(t.fim);
        const ac = acertosDe(t);
        const ano = d.getFullYear();
        const anoAntes = i ? new Date(ultimos[i - 1].fim).getFullYear() : new Date().getFullYear();
        return {
          v: t.resultado.rp10,
          dia: codDia(d),
          rotulo: diaMes(d),
          rotulo2: ano !== anoAntes ? String(ano) : '',
          dica: [
            `${N.MATERIAS[t.materia]} · nota ${N.fmtNum(t.resultado.rp10)}`,
            N.fmtData(t.fim),
            [fmtQuestoes(t.resultado.n), ac.total ? `${N.fmtPct(ac.c / ac.total)} dos itens certos` : '', t.duracao_s ? fmtHoras(horasDe(t)) : ''].filter(Boolean).join(' · '),
          ],
        };
      }),
      {
        min: lo, max: hi, fmtEixo: (v) => N.fmtNum(v, 0), titulo: 'Nota de cada simulado', passoMin: 60,
        refs: ref ? [{ v: ref.media, rotulo: `média ANPEC ${REF.edicao || ''}`.trim() }] : [],
      }
    );
  }
  const semanas = semanasDoHistorico(ts);
  const quando = (s) => `${s.nome} · ${s.periodo}`;
  if (metrica === 'acerto') {
    return svgLinha(
      semanas.map((s) => ({
        v: s.acerto === null ? null : s.acerto * 100,
        rotulo: s.rotulo,
        rotulo2: s.rotulo2,
        dica: s.acerto === null ? [] : [`${N.fmtPct(s.acerto)} dos itens certos em ${s.simulados} simulado${s.simulados === 1 ? '' : 's'}`, quando(s)],
      })),
      { min: 0, max: 100, fmtEixo: (v) => `${Math.round(v)}%`, titulo: 'Porcentagem de itens certos por semana', passoMin: 48 }
    );
  }
  if (metrica === 'questoes') return svgBarras(semanas, 'questoes', (v) => N.fmtInt(v), fmtQuestoes, 'Questões feitas por semana');
  return svgBarras(semanas, 'horas', fmtHoras, fmtHoras, 'Horas de simulado por semana');
}

/** O gráfico largo abre nos simulados mais recentes (fim); rolar para a esquerda mostra os antigos. */
function rolarGrafAoFim() {
  const g = document.getElementById('des-graf');
  if (!g) return;
  const rola = g.scrollWidth > g.clientWidth + 1;
  // a área que rola é alcançada pelo teclado através das marcas (setas); a dica sob o gráfico só aparece quando há o que rolar
  if (rola) {
    g.setAttribute('role', 'region');
    g.setAttribute('aria-label', 'Gráfico de evolução: role para o lado para ver o que veio antes');
  } else {
    g.removeAttribute('role');
    g.removeAttribute('aria-label');
  }
  const dica = document.getElementById('des-graf-dica');
  if (dica) dica.hidden = !rola;
  g.scrollLeft = g.scrollWidth;
  bordasGrafico(g);
}

/** Com o gráfico rolado, a borda esquerda esmaece (depois da escala fixa, se houver): avisa que tem mais para lá. */
function bordasGrafico(rola) {
  rola.style.setProperty('--eixo', rola.querySelector('.evo-eixo-y') ? '44px' : '0px');
  rola.classList.toggle('mais-esq', rola.scrollLeft > 4);
}

// ---------------------------------------------------------------------------
// Detalhe de um ponto ou de uma barra do gráfico: aparece ao passar o mouse, ao tocar/clicar
// (fica até tocar de novo ou fora) e ao chegar nele com o teclado (setas, Enter, Esc).
// Um só conjunto de ouvintes no #app serve para todos os gráficos de qualquer página.
// ---------------------------------------------------------------------------
const grafico = { marca: null, fixo: false };

function esconderGrafico() {
  if (grafico.marca) grafico.marca.classList.remove('sel');
  grafico.marca = null;
  grafico.fixo = false;
  document.querySelectorAll('.evo-tip:not([hidden])').forEach((t) => { t.hidden = true; });
}

/** Põe o detalhe acima da marca (abaixo, se não couber), sem passar das bordas da caixa do gráfico. */
function posicionarGrafico(marca) {
  const caixa = marca.closest('.evo-caixa');
  const tip = caixa && caixa.querySelector('.evo-tip');
  if (!tip || tip.hidden) return;
  const c = caixa.getBoundingClientRect();
  const r = (marca.querySelector('.evo-ponto, .evo-barra') || marca.querySelector('.evo-alvo')).getBoundingClientRect();
  const v = caixa.querySelector('.evo-rola').getBoundingClientRect();
  const cx = r.left + r.width / 2;
  // a marca rolou para fora da parte visível do gráfico: o detalhe some até ela voltar
  tip.style.visibility = cx < v.left || cx > v.right ? 'hidden' : '';
  const w = tip.offsetWidth, h = tip.offsetHeight;
  const x = Math.min(Math.max(cx - c.left - w / 2, 4), Math.max(c.width - w - 4, 4));
  const acima = r.top - c.top - h - 9 >= 0;
  tip.style.left = `${x.toFixed(1)}px`;
  tip.style.top = `${(acima ? r.top - c.top - h - 9 : r.bottom - c.top + 9).toFixed(1)}px`;
  tip.style.setProperty('--seta', `${Math.min(Math.max(cx - c.left - x, 14), Math.max(w - 14, 14)).toFixed(1)}px`);
  tip.classList.toggle('abaixo', !acima);
}

function mostrarGrafico(marca, fixar = false) {
  const tip = marca.closest('.evo-caixa') && marca.closest('.evo-caixa').querySelector('.evo-tip');
  if (!tip) return;
  if (grafico.marca && grafico.marca !== marca) grafico.marca.classList.remove('sel');
  grafico.marca = marca;
  if (fixar) grafico.fixo = true;
  marca.classList.add('sel');
  const [forte, ...resto] = (marca.dataset.dica || '').split('\n');
  tip.innerHTML = `<strong>${N.esc(forte)}</strong>${resto.map((l) => `<span>${N.esc(l)}</span>`).join('')}`;
  tip.hidden = false;
  posicionarGrafico(marca);
}

function iniciarGraficos() {
  const marcaDe = (el) => (el && el.closest ? el.closest('.evo-mark') : null);
  app.addEventListener('pointerover', (ev) => {
    const m = ev.pointerType === 'mouse' ? marcaDe(ev.target) : null;
    if (m && m !== grafico.marca) mostrarGrafico(m);
  });
  app.addEventListener('pointerout', (ev) => {
    // com o mouse: o detalhe acompanha a marca sob o ponteiro, a não ser que tenha sido fixado por um clique
    if (ev.pointerType === 'mouse' && grafico.marca && !grafico.fixo && !marcaDe(ev.relatedTarget)) esconderGrafico();
  });
  app.addEventListener('click', (ev) => {
    const m = marcaDe(ev.target);
    if (!m) {
      if (grafico.marca && ev.target.closest('.evo-caixa')) esconderGrafico();
      return;
    }
    if (grafico.marca === m && grafico.fixo) esconderGrafico();
    else mostrarGrafico(m, true);
  });
  app.addEventListener('focusin', (ev) => {
    const m = marcaDe(ev.target);
    if (m && m !== grafico.marca) mostrarGrafico(m);
  });
  app.addEventListener('focusout', (ev) => {
    if (marcaDe(ev.target) && !grafico.fixo && !marcaDe(ev.relatedTarget)) esconderGrafico();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && grafico.marca) esconderGrafico();
  });
  app.addEventListener('keydown', (ev) => {
    const m = marcaDe(ev.target);
    if (!m) return;
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      if (grafico.marca === m && grafico.fixo) esconderGrafico();
      else mostrarGrafico(m, true);
      return;
    }
    const lista = [...m.closest('.evo-caixa').querySelectorAll('.evo-mark')];
    const i = lista.indexOf(m);
    const alvo = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: lista.length - 1 }[ev.key];
    if (alvo === undefined) return;
    ev.preventDefault();
    const j = Math.min(Math.max(alvo, 0), lista.length - 1);
    m.tabIndex = -1;
    lista[j].tabIndex = 0;
    lista[j].focus();
  });
  // rolar o gráfico leva a marca junto; o detalhe acompanha (ou some, se a marca sair da vista)
  app.addEventListener('scroll', (ev) => {
    if (ev.target.classList && ev.target.classList.contains('evo-rola')) bordasGrafico(ev.target);
    if (grafico.marca && grafico.marca.isConnected) posicionarGrafico(grafico.marca);
  }, true);
  document.addEventListener('pointerdown', (ev) => {
    if (grafico.marca && !(ev.target.closest && ev.target.closest('.evo-caixa'))) esconderGrafico();
  });
  // girar o aparelho muda a largura e as posições: o detalhe fecha (a barra de endereço que encolhe ao rolar não conta)
  let largura = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === largura) return;
    largura = window.innerWidth;
    esconderGrafico();
  });
}

function htmlEvolucaoCard(ts, materia) {
  const met = METRICAS.find((m) => m[0] === estadoDesemp.metrica) || METRICAS[0];
  return `<section class="card des-evo">
    <div class="card-cab"><h2 class="card-title">Evolução <span class="card-tit-sub" id="des-graf-un">${met[3]}</span></h2>
      <div class="seg seg-peq" role="group" aria-label="O que mostrar no gráfico">${METRICAS.map(
        ([v, r]) => `<button type="button" data-metrica="${v}" aria-pressed="${v === met[0]}">${r}</button>`
      ).join('')}</div></div>
    ${caixaGrafico(svgEvolucao(ts, materia, met[0]), 'des-graf')}
    <p class="nota" id="des-graf-leg"><span id="des-graf-leg-t">${met[2]} Toque ou clique num ponto ou barra para ver o detalhe.</span><span id="des-graf-dica" hidden> Role para o lado para ver o que veio antes.</span></p>
  </section>`;
}

function htmlPorMateria(hist) {
  const vistos = N.questoesVistas(hist);
  const linhas = E.manifest.materias
    .map((m) => {
      const ts = simuladosDeProva(hist, m.id);
      const ac = somaAcertos(ts);
      const pct = ac.total ? ac.c / ac.total : null;
      const { feitas } = progressoDe(m, vistos);
      return `<li class="pm-linha${pct === null ? ' pm-vazia' : ''}">
        <div class="pm-nome"><strong>${N.esc(m.nome)}</strong>
          <span>${ts.length ? `${ts.length} simulado${ts.length === 1 ? '' : 's'} · ` : ''}${N.fmtInt(feitas)} de ${N.fmtInt(m.total)} questões feitas</span></div>
        <div class="pm-barra" role="img" aria-label="${pct === null ? 'sem simulados' : `${N.fmtPct(pct)} dos itens certos`}"><i style="width:${pct === null ? 0 : (pct * 100).toFixed(1)}%"></i></div>
        ${pct === null ? `<button type="button" class="link-btn pm-simular" data-simular-mat="${m.id}">Simular</button>` : `<span class="pm-pct">${N.fmtPct(pct)}</span>`}</li>`;
    })
    .join('');
  return `<section class="card"><h2 class="card-title">Por matéria <span class="card-tit-sub">itens certos</span></h2>
    <ul class="pm">${linhas}</ul></section>`;
}

function htmlTemasErros(ts) {
  const st = statsTemas(ts)
    .filter((s) => s.erradas > 0)
    .sort((a, b) => b.erradas - a.erradas || a.c / a.n - b.c / b.n)
    .slice(0, 5);
  if (!st.length) {
    const falta = ts.some((t) => t.resultado.det.some((d) => !d.tc));
    return `<p class="mudo">${falta ? 'Carregando os temas…' : 'Nenhum tema com erro até agora.'}</p>`;
  }
  return `<ul class="temas-erros">${st
    .map((s) => `<li><div class="te-txt"><strong>${N.esc(nomeTemaCod(s.materia, s.tc))}</strong>
        <span>${N.esc(N.MATERIAS[s.materia])} · errou ${s.erradas} de ${s.q} ${s.q === 1 ? 'questão' : 'questões'} · ${N.fmtPct(s.c / s.n)} dos itens certos</span></div>
      <button type="button" class="btn btn-sec btn-peq" data-praticar="${N.esc(s.materia)}|${N.esc(s.tc)}">Praticar</button></li>`)
    .join('')}</ul>`;
}

/** Motivos de erro anotados no caderno, dos mais comuns aos menos. */
function htmlMotivos(materia) {
  const cont = {};
  for (const [id, a] of Object.entries(C.lerCaderno().itens)) {
    if (!a || !a.motivo || (materia && !id.startsWith(materia + '_'))) continue;
    cont[a.motivo] = (cont[a.motivo] || 0) + 1;
  }
  const lista = Object.entries(cont).sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (!lista.length) return '<p class="nota">Anote na Revisão o motivo de cada erro para ver aqui os mais comuns.</p>';
  return `<h3 class="card-sub des-sub">Motivos que você anotou</h3>
    <p class="motivos">${lista.map(([m, n]) => `<span>${N.esc(nomeMotivo(m))} <b>${n}</b></span>`).join('')}</p>`;
}

/** A revisão do dia (caderno), em destaque no alto. */
function htmlPrioridade(lista, materia) {
  const hoje = lista.filter((s) => s.estado === 'revisar' && (!materia || s.materia === materia));
  if (!hoje.length) return '';
  const por = {};
  hoje.forEach((s) => (por[s.materia] = (por[s.materia] || 0) + 1));
  const [mat, n] = Object.entries(por).sort((a, b) => b[1] - a[1])[0];
  const resto = hoje.length - n;
  return `<section class="prioridade">
    <div class="prio-txt"><span class="prio-rot">Revisão de hoje</span>
      <strong>${n} ${n === 1 ? 'questão' : 'questões'} de ${N.esc(N.MATERIAS[mat])}</strong>
      ${resto ? `<span class="mudo">e mais ${resto} de outras provas na <a href="#/caderno">Revisão</a></span>` : ''}</div>
    <button type="button" class="btn" data-revisar-mat="${N.esc(mat)}">Começar revisão</button></section>`;
}

function htmlProximas(lista, materia) {
  const l = lista.filter((s) => s.estado === 'aguardando' && (!materia || s.materia === materia)).sort((a, b) => a.prox - b.prox);
  const dias = new Map();
  for (const s of l) {
    const d = C.diasAte(s.prox);
    if (!dias.has(d)) {
      if (dias.size >= 4) break;
      dias.set(d, { prox: s.prox, por: {} });
    }
    const x = dias.get(d);
    x.por[s.materia] = (x.por[s.materia] || 0) + 1;
  }
  if (!dias.size) {
    return `<p class="mudo">${lista.length ? 'Nenhuma revisão marcada para os próximos dias.' : 'As questões que você errar entram na Revisão e aparecem aqui.'}</p>`;
  }
  return `<ul class="proximas">${[...dias]
    .map(([d, x]) => `<li><span class="px-quando">${d === 1 ? 'Amanhã' : `Em ${d} dias`}<small>${dataCurta(x.prox)}</small></span>
      <span class="px-oque">${Object.entries(x.por).map(([m, k]) => `${N.esc(N.MATERIAS[m])} <b>${k}</b>`).join(' · ')}</span></li>`)
    .join('')}</ul>`;
}

function htmlItemSimulado(t) {
  const r = t.resultado;
  const cont = { C: 0, E: 0, B: 0 };
  for (const d of r.det) for (const ch of String(d.marcas)) if (ch in cont) cont[ch]++;
  const tot = cont.C + cont.E + cont.B || 1;
  const erradas = r.det.filter((d) => String(d.marcas).includes('E')).length;
  const est = !doCaderno(t) && N.estimarPosicao(r.rp10, REF.provas && REF.provas[t.materia], REF.candidatos);
  const rot = { C: 'Certos', E: 'Errados', B: 'Em branco' };
  return `<details class="sim">
    <summary title="${N.fmtData(t.fim)}">
      <span class="sim-data">${dataSim(t.fim)}</span>
      <span class="sim-mat"><strong>${N.esc(N.MATERIAS[t.materia] || t.materia)}</strong>${doCaderno(t) ? ' <span class="tag-caderno">revisão</span>' : ''}${
        t.config && t.config.origem === 'oficial' ? ` <span class="tag-caderno">prova de ${N.esc(String(t.config.anoIni))}</span>` : ''}${
        t.desafio ? ' <span class="tag-caderno">desafio</span>' : ''}
        <span class="sim-meta">${r.n} ${r.n === 1 ? 'questão' : 'questões'} · ${N.fmtDuracao(t.duracao_s)}</span></span>
      <span class="sim-nota">${N.fmtNum(r.rp10)}<small>/10</small></span>
    </summary>
    <div class="sim-corpo">
      <div class="dist" role="img" aria-label="${cont.C} itens certos, ${cont.E} errados, ${cont.B} em branco">${['C', 'E', 'B']
        .map((k) => (cont[k] ? `<i class="dist-${k}" style="flex:${cont[k]}"></i>` : '')).join('')}</div>
      <p class="dist-leg">${['C', 'E', 'B']
        .map((k) => `<span><i class="dist-${k}"></i>${rot[k]}: ${cont[k]} (${N.fmtPct(cont[k] / tot)})</span>`).join('')}</p>
      ${est ? `<p class="sim-pos">Resultado maior que o de <strong>${textoPercentil(est.pct)}</strong> dos candidatos (estimativa).</p>` : ''}
      ${(t.duracao_s || 0) > MAX_HORAS_SIMULADO * 3600 ? `<p class="nota">Conta ${MAX_HORAS_SIMULADO} h nas horas de estudo.</p>` : ''}
      <div class="acoes"><a class="btn btn-sec btn-peq" href="#/resultado/${encodeURIComponent(t.id)}">Ver correção</a>
        ${erradas ? `<button type="button" class="btn btn-peq" data-refazer-erros="${N.esc(t.id)}">Refazer erros (${erradas})</button>` : ''}</div>
    </div>
  </details>`;
}

function htmlListaSimulados(hist, materia) {
  const ts = hist.tentativas.filter((t) => t.resultado && (!materia || t.materia === materia)).sort((a, b) => b.fim - a.fim);
  if (!ts.length) return '';
  const vis = estadoDesemp.todos ? ts : ts.slice(0, 8);
  return `<section class="secao">
    <div class="section-header-row"><h2 class="section-title">Simulados</h2>
      <span class="mudo">${ts.length} entregue${ts.length === 1 ? '' : 's'}</span></div>
    <div class="sims">${vis.map(htmlItemSimulado).join('')}</div>
    ${ts.length > vis.length ? `<button type="button" class="link-btn sims-mais" data-todos>Mostrar todos (${ts.length})</button>` : ''}
  </section>`;
}

/** Um arquivo .json com todos os simulados e a Revisão; anota a data do backup. */
function exportarTudo() {
  const h = N.lerHistorico();
  const cad = C.lerCaderno();
  const nCad = Object.keys(cad.itens).length;
  baixarHistorico(h.tentativas, `historico-simulados-anpec-${dataArquivo(Date.now())}.json`, nCad ? cad : null);
  const p = N.lerPrefs();
  p.ultimoBackup = Date.now();
  delete p.backupAdiado;
  N.gravarPrefs(p);
  E.prefs.ultimoBackup = p.ultimoBackup;
  delete E.prefs.backupAdiado;
  toast(`${h.tentativas.length} simulado${h.tentativas.length === 1 ? '' : 's'}${nCad ? ` e ${nCad} anotaç${nCad === 1 ? 'ão' : 'ões'} do caderno` : ''} em um único arquivo.`);
}

// Sem login, tudo fica no navegador: depois de alguns simulados sem cópia, um lembrete discreto
// (na página inicial e no resultado). "Agora não" adia por uma semana; exportar zera a conta.
const BACKUP_A_CADA = 3;
/** Já entrou com a conta? Ela termina de carregar depois da página: a chave no navegador já diz que sim. */
function contaEntrou() {
  return !!(E.usuario || (googleAtivo() && localStorage.getItem(CHAVE_DRIVE)));
}
function simuladosSemBackup() {
  // conectado, os dados já têm cópia na conta
  if (contaEntrou()) return 0;
  const p = N.lerPrefs() || {};
  if (p.backupAdiado && Date.now() < p.backupAdiado) return 0;
  const desde = p.ultimoBackup || 0;
  const n = N.lerHistorico().tentativas.filter((t) => t.fim > desde).length;
  return n >= BACKUP_A_CADA ? n : 0;
}

function htmlAlertaBackup() {
  const n = simuladosSemBackup();
  if (!n) return '';
  const ult = (N.lerPrefs() || {}).ultimoBackup;
  return `<aside class="alerta-backup nao-imprimir" id="alerta-backup" aria-label="Backup do histórico">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14"/></svg>
    <p><strong>${n} simulados ${ult ? 'desde o último backup' : 'sem backup'}.</strong>
      <span class="mudo">Eles ficam só neste navegador; limpar os dados apaga tudo.</span></p>
    <span class="alerta-backup-acoes"><button type="button" class="btn btn-sec btn-peq" data-backup="exportar">Exportar tudo (.json)</button>
      <button type="button" class="link-btn" data-backup="adiar">Agora não</button></span>
  </aside>`;
}

function ligarAlertaBackup() {
  const el = document.getElementById('alerta-backup');
  if (!el) return;
  el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-backup]');
    if (!b) return;
    if (b.dataset.backup === 'exportar') exportarTudo();
    else {
      const p = N.lerPrefs();
      p.backupAdiado = Date.now() + 7 * 864e5;
      N.gravarPrefs(p);
      E.prefs.backupAdiado = p.backupAdiado;
    }
    el.remove();
  });
}

function textoBackup() {
  const ult = (N.lerPrefs() || {}).ultimoBackup;
  if (!ult) return 'Você ainda não exportou um backup';
  const d = -C.diasAte(ult);
  return `Último backup: ${d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`}`;
}

/** Desempenho antes do primeiro simulado: uma prévia discreta do que a página vai mostrar. */
function htmlDesempenhoVazio() {
  const previas = [
    ['Evolução', 'Sua nota a cada simulado, prova por prova.',
      `<svg class="previa-graf" viewBox="0 0 120 44" preserveAspectRatio="none"><path class="previa-area" d="M4 38 L24 33 L44 35 L64 24 L84 26 L104 13 L116 10 L116 44 L4 44 Z"/>
        <polyline class="previa-linha" points="4,38 24,33 44,35 64,24 84,26 104,13 116,10"/></svg>`],
    ['Pontos fracos', 'Os temas em que você mais erra, para treinar primeiro.',
      `<span class="previa-temas">${[0.82, 0.58, 0.36].map((v) => `<span><i></i><i style="--v: ${v}"></i></span>`).join('')}</span>`],
    ['Plano de revisão', 'As questões que você errou voltam no dia certo.',
      `<span class="previa-rev">${['hoje', 'amanhã', 'em 3 dias'].map((d) => `<span><i></i><b>${d}</b></span>`).join('')}</span>`],
  ];
  return `<section class="card vazio-des">
    <h2 class="card-title">Nenhum simulado ainda</h2>
    <p class="mudo">Depois do primeiro simulado entregue, esta página passa a mostrar:</p>
    <ul class="previas">${previas
      .map(([t, d, fig]) => `<li class="previa"><span class="previa-fig" aria-hidden="true">${fig}</span><strong>${t}</strong><span>${d}</span></li>`)
      .join('')}</ul>
    <div class="vazio-acoes"><a class="btn" href="#/">Começar um simulado</a>
      <span class="mudo">Tem um backup? <button type="button" class="link-btn" data-ir-dados>Importe em Seus dados</button></span></div>
  </section>`;
}

function htmlSeusDados(hist, temCaderno) {
  const tem = hist.tentativas.length || temCaderno;
  const logado = E.usuario
    ? `<p class="nota">Conectado como <strong>${N.esc(E.usuario.email || '')}</strong>: ${googleAtivo() ? 'os simulados e a Revisão são guardados no seu Google Drive e sincronizados' : 'o histórico é sincronizado'} entre seus aparelhos.</p>`
    : googleAtivo()
      ? `<p class="nota">Quer uma cópia automática e usar em outro aparelho? <button type="button" class="link-btn" data-entrar>Entre com Google</button>: os dados ficam numa pasta oculta do app no seu Drive.</p>`
      : loginAtivo()
        ? `<p class="nota">O histórico fica neste navegador. <button type="button" class="link-btn" data-entrar>Entre com seu e-mail</button> para sincronizar entre aparelhos.</p>`
        : '';
  return `<section class="secao" id="seus-dados">
    <div class="section-header-row"><h2 class="section-title">Seus dados</h2></div>
    <div class="card dados">
      <p class="dados-backup"><strong>${textoBackup()}</strong>
        <span class="mudo">${E.usuario && googleAtivo() ? 'Há uma cópia no seu Google Drive. O arquivo .json continua útil como backup extra.' : 'Seus dados ficam só neste navegador. Exporte um backup de vez em quando.'}</span></p>
      <details class="dados-mais">
        <summary>Entenda como proteger seus dados</summary>
        <ul>
          <li><strong>Por que exportar:</strong> o histórico e a Revisão ficam só neste navegador, que pode apagá-los
            (limpeza de dados, aba anônima) e não os leva para outro aparelho.</li>
          <li><strong>Exportar tudo</strong> gera um arquivo .json com os simulados e a Revisão. Guarde-o no seu Drive ou no e-mail.</li>
          <li><strong>Para recuperar</strong>, use Importar arquivos: dá para escolher vários de uma vez, e os simulados repetidos são ignorados.</li>
        </ul>
      </details>
      <div class="acoes-linha">
        <button type="button" class="btn btn-peq" id="btn-exportar" ${tem ? '' : 'disabled'}>Exportar tudo (.json)</button>
        <label class="btn btn-sec btn-peq" for="inp-importar" tabindex="0">Importar arquivos</label>
        <input type="file" id="inp-importar" accept="application/json,.json" multiple hidden>
        ${E.usuario ? '<button type="button" class="btn btn-sec btn-peq" id="btn-sync">Sincronizar agora</button>' : ''}
        <button type="button" class="btn btn-perigo btn-peq" id="btn-limpar" ${tem ? '' : 'disabled'}>Apagar histórico</button>
      </div>
      <label class="opcao dados-contribuir"><input type="checkbox" id="pref-contribuir" ${E.prefs.contribuir ? 'checked' : ''}>
        Enviar meus resultados de forma anônima para as médias da comunidade</label>
      <p class="mudo dados-codigo">Código anônimo deste navegador: <code>${N.esc(E.prefs.cliente || '')}</code>.
        Para pedir a exclusão dos resultados já enviados, informe-o pelo contato da <a href="privacidade/">Política de Privacidade</a>.</p>
    </div>
    ${logado}
  </section>`;
}

async function viewDesempenho() {
  const hist = N.lerHistorico();
  const mats = E.manifest.materias.filter((m) => hist.tentativas.some((t) => t.materia === m.id && t.resultado && !doCaderno(t)));
  if (!mats.some((m) => m.id === estadoDesemp.mat)) estadoDesemp.mat = '';
  const mat = estadoDesemp.mat;
  const ts = simuladosDeProva(hist, mat);
  const cad = C.ordenar(C.montarCaderno(hist));
  const temCaderno = Object.keys(C.lerCaderno().itens).length > 0;
  const ultimo = hist.tentativas.reduce((m, t) => Math.max(m, t.fim || 0), 0);
  const filtro = mats.length > 1
    ? `<label class="des-filtro"><span class="sr-only">Prova</span><select id="des-mat">
        <option value="">Todas as provas</option>${mats.map((m) => `<option value="${m.id}" ${m.id === mat ? 'selected' : ''}>${N.esc(m.nome)}</option>`).join('')}
      </select></label>`
    : '';

  app.innerHTML = `
    <section class="inicio-topo">
      ${htmlTopo('Desempenho', hist.tentativas.length ? `<div class="des-cab">
        <p class="lead-sm">${hist.tentativas.length} simulado${hist.tentativas.length === 1 ? '' : 's'} entregue${hist.tentativas.length === 1 ? '' : 's'} · último em ${N.fmtData(ultimo, false)}</p>${filtro}</div>` : '')}
    </section>
    ${hist.tentativas.length ? '' : htmlDesempenhoVazio()}
    ${ts.length ? `${htmlKpis(ts)}
      ${htmlPrioridade(cad, mat)}
      <div class="des-grade">
        ${htmlEvolucaoCard(ts, mat)}
        ${htmlPorMateria(hist)}
      </div>
      <div class="des-grade">
        <section class="card"><h2 class="card-title">Temas com mais erros</h2><div id="des-temas">${htmlTemasErros(ts)}</div>${htmlMotivos(mat)}</section>
        <section class="card"><div class="card-cab"><h2 class="card-title">Próximas revisões</h2><a class="link-btn" href="#/caderno">Abrir a Revisão</a></div>
          ${htmlProximas(cad, mat)}</section>
      </div>` : htmlPrioridade(cad, mat)}
    ${htmlListaSimulados(hist, mat)}
    ${htmlSeusDados(hist, temCaderno)}
  `;
  ligarBotoesEntrar();
  rolarGrafAoFim();

  const selMat = document.getElementById('des-mat');
  if (selMat) {
    selMat.addEventListener('change', () => {
      estadoDesemp.mat = selMat.value;
      viewDesempenho();
    });
  }
  app.querySelectorAll('[data-metrica]').forEach((b) =>
    b.addEventListener('click', () => {
      estadoDesemp.metrica = b.dataset.metrica;
      const met = METRICAS.find((m) => m[0] === b.dataset.metrica);
      app.querySelectorAll('[data-metrica]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      esconderGrafico();
      document.getElementById('des-graf').innerHTML = svgEvolucao(simuladosDeProva(N.lerHistorico(), mat), mat, met[0]);
      rolarGrafAoFim();
      document.getElementById('des-graf-un').textContent = met[3];
      document.getElementById('des-graf-leg-t').textContent = `${met[2]} Toque ou clique num ponto ou barra para ver o detalhe.`;
    })
  );
  // um só ouvinte para a página (redesenhar a página não acumula ouvintes)
  if (E.cliqueDesemp) app.removeEventListener('click', E.cliqueDesemp);
  E.cliqueDesemp = async (ev) => {
    if (app.dataset.rota !== 'desempenho' && app.dataset.rota !== 'historico') return;
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.praticar) {
      const [m, tc] = b.dataset.praticar.split('|');
      const banco = await bancoOuNada(m);
      if (!banco) return;
      const ult = E.prefs.ultimaConfig || {};
      const cfg = { ...configPadrao(m), temas: [tc], cronometro: ult.cronometro !== false, origem: 'tema' };
      const pool = N.filtrarBanco(banco, cfg);
      comecarSimulado({ ...cfg, n: Math.min(cfg.n, pool.length) }, pool);
    } else if (b.dataset.simularMat) {
      const m = b.dataset.simularMat;
      const banco = await bancoOuNada(m);
      if (!banco) return;
      const ult = E.prefs.ultimaConfig || {};
      const cfg = { ...configPadrao(m), cronometro: ult.cronometro !== false };
      const pool = N.filtrarBanco(banco, cfg);
      comecarSimulado({ ...cfg, n: Math.min(cfg.n, pool.length) }, pool);
    } else if (b.dataset.revisarMat) {
      const ids = cad.filter((s) => s.estado === 'revisar' && s.materia === b.dataset.revisarMat).slice(0, 20).map((s) => s.id);
      comecarDoCaderno(b.dataset.revisarMat, ids, false);
    } else if (b.dataset.refazerErros) {
      const t = N.lerHistorico().tentativas.find((x) => x.id === b.dataset.refazerErros);
      if (t) comecarDoCaderno(t.materia, t.resultado.det.filter((d) => String(d.marcas).includes('E')).map((d) => d.id), false);
    } else if (b.hasAttribute('data-ir-dados')) {
      const sec = document.getElementById('seus-dados');
      const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (sec) sec.scrollIntoView({ block: 'start', behavior: reduzir ? 'auto' : 'smooth' });
    } else if (b.hasAttribute('data-todos')) {
      estadoDesemp.todos = true;
      viewDesempenho();
    }
  };
  app.addEventListener('click', E.cliqueDesemp);

  // temas de simulados antigos (de antes de o tema ser guardado em cada questão): carrega os bancos e completa
  const semTema = [...new Set(ts.filter((t) => t.resultado.det.some((d) => !d.tc)).map((t) => t.materia))];
  if (semTema.length) {
    Promise.all(semTema.map(carregarBanco))
      .then(() => {
        const el = document.getElementById('des-temas');
        if (el && el.isConnected) el.innerHTML = htmlTemasErros(simuladosDeProva(N.lerHistorico(), mat));
      })
      .catch((e) => {
        console.warn(e);
        const el = document.getElementById('des-temas');
        if (el) el.innerHTML = '<p class="mudo">Não foi possível carregar os temas agora.</p>';
      });
  }

  ligarSeusDados();
}

function ligarSeusDados() {
  document.getElementById('pref-contribuir').addEventListener('change', (ev) => {
    E.prefs.contribuir = ev.target.checked;
    N.gravarPrefs(E.prefs);
    toast(ev.target.checked ? 'Obrigado! Seus próximos resultados entram nas médias.' : 'Seus resultados não serão mais enviados.');
  });
  document.getElementById('btn-exportar').addEventListener('click', () => {
    exportarTudo();
    const el = app.querySelector('.dados-backup strong');
    if (el) el.textContent = textoBackup();
  });
  const inpImportar = document.getElementById('inp-importar');
  inpImportar.previousElementSibling.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      inpImportar.click();
    }
  });
  inpImportar.addEventListener('change', async (ev) => {
    const arquivos = [...ev.target.files];
    ev.target.value = '';
    if (!arquivos.length) return;
    const existentes = new Map(N.lerHistorico().tentativas.map((t) => [t.id, t.atualizada || t.fim || 0]));
    const antes = new Set(existentes.keys());
    const info = {}; // info.ajustadas: simulados do arquivo cuja nota não batia com as marcas
    const lidas = [];
    const ruins = [];
    let cadNovas = 0;
    for (const f of arquivos) {
      try {
        // um backup de verdade tem bem menos (o navegador guarda uns 5 MB ao todo): maior que isso, nem lê
        if (f.size > 10 * 1024 * 1024) throw new Error('arquivo grande demais');
        const dados = JSON.parse(await f.text());
        const lista = Array.isArray(dados) ? dados : dados && Array.isArray(dados.tentativas) ? dados.tentativas : null;
        const cad = dados && !Array.isArray(dados) && dados.caderno && typeof dados.caderno.itens === 'object' ? dados.caderno : null;
        if (!lista && !cad) throw new Error('sem simulados');
        // Importar é trazer de volta de propósito: o que é anterior a um "Apagar histórico" passa a valer
        // de agora, senão a sincronização com a conta o apagaria de novo.
        const zerado = lerZerado();
        const agora = Date.now();
        if (lista) lidas.push(...N.sanearTentativas(lista, info).map((t) => ((t.atualizada || t.fim || 0) <= zerado ? { ...t, atualizada: agora } : t)));
        if (cad) {
          const limpo = C.sanearCaderno(cad);
          for (const x of Object.values(limpo.itens)) if ((x.atualizado || x.em || 0) <= zerado) x.atualizado = agora;
          const r = C.mesclarCadernos(C.lerCaderno(), limpo);
          C.gravarCaderno(r.caderno);
          cadNovas += r.novas;
        }
      } catch {
        ruins.push(f.name);
      }
    }
    const novas = new Set(lidas.map((t) => t.id).filter((id) => !antes.has(id)));
    // o mesmo simulado, mais recente no arquivo: a versão do arquivo substitui a daqui (como na mesclagem)
    const trocadas = new Set(lidas.filter((t) => antes.has(t.id) && (t.atualizada || t.fim || 0) > existentes.get(t.id)).map((t) => t.id));
    if (lidas.length) {
      N.gravarHistorico(N.mesclarHistoricos(N.lerHistorico(), { tentativas: lidas }));
      // confere o que entrou com as respostas e o gabarito (as marcas também podem ter sido mexidas no arquivo)
      const mats = new Set(lidas.filter((t) => novas.has(t.id) || trocadas.has(t.id)).map((t) => t.materia));
      await Promise.all([...mats].map((m) => carregarBanco(m).then(() => recorrigirHistorico(m)).catch(() => null)));
      sincronizar();
    }
    const arq = `${arquivos.length} arquivo${arquivos.length === 1 ? '' : 's'}`;
    let msg = novas.size
      ? `${novas.size} simulado${novas.size === 1 ? '' : 's'} novo${novas.size === 1 ? '' : 's'} de ${arq}.`
      : trocadas.size
        ? ''
        : `Nenhum simulado novo em ${arq}.`;
    if (trocadas.size) msg += ` ${trocadas.size} simulado${trocadas.size === 1 ? '' : 's'} já existente${trocadas.size === 1 ? ' foi atualizado' : 's foram atualizados'} com a versão mais recente do arquivo.`;
    // só os que entraram: os ignorados (mais antigos que os daqui) não mudam nada
    const nAjust = [...(info.ajustadas || [])].filter((id) => novas.has(id) || trocadas.has(id)).length;
    if (nAjust) msg += ` A nota de ${nAjust} simulado${nAjust === 1 ? '' : 's'} do arquivo não batia com as marcas por questão e foi recalculada.`;
    const repetidas = new Set(lidas.map((t) => t.id)).size - novas.size - trocadas.size;
    if (repetidas) msg += ` ${repetidas} já estava${repetidas === 1 ? '' : 'm'} no histórico.`;
    if (cadNovas) msg += ` ${cadNovas} anotaç${cadNovas === 1 ? 'ão nova' : 'ões novas'} na Revisão.`;
    if (ruins.length) msg += ` Não foi possível ler: ${ruins.join(', ')}.`;
    if (novas.size && arquivos.length > 1) msg += ' Exporte tudo para guardar em um único arquivo.';
    toast(msg.trim(), ruins.length && !lidas.length ? 'erro' : undefined);
    viewDesempenho();
  });
  const bs = document.getElementById('btn-sync');
  if (bs) {
    bs.addEventListener('click', () => {
      const c = E.conta;
      // Google sem acesso válido: a janela do Google precisa abrir neste clique
      const p = c && c.tipo === 'google' && !c.conectada && c.cliente ? reconectarGoogle() : sincronizar(true);
      p.then(viewDesempenho);
    });
  }
  document.getElementById('btn-limpar').addEventListener('click', async () => {
    // o simulado em andamento vai junto: "apagar o histórico" é começar do zero neste navegador
    const andamento = N.lerJSON(N.CHAVES.atual, null);
    const extra = andamento
      ? ` O simulado em andamento (${N.MATERIAS[andamento.materia] || andamento.materia}, ${andamento.questoes.length} questões) também será descartado.`
      : '';
    const ok = await confirmar({
      titulo: 'Apagar o histórico?',
      texto: (E.usuario
        ? 'Os simulados e a Revisão serão apagados deste navegador e da sua conta (e, na próxima sincronização, dos seus outros aparelhos). Não é possível desfazer: exporte antes, se quiser guardar.'
        : 'Os simulados e a Revisão serão apagados deste navegador. Não é possível desfazer (exporte antes, se quiser guardar).') + extra,
      sim: 'Apagar',
      nao: 'Cancelar',
      perigo: true,
    });
    if (!ok) return;
    // a data vai junto na sincronização: os outros aparelhos também descartam o que é anterior a ela
    localStorage.setItem(CHAVE_ZERADO, String(Date.now()));
    N.gravarHistorico({ versao: 1, tentativas: [] });
    C.gravarCaderno({ versao: 1, itens: {} });
    localStorage.removeItem(N.CHAVES.atual);
    if (E.usuario) {
      clearTimeout(timerSync);
      await sincronizar();
      if (E.sync !== 'ok') toast('Apagado neste navegador. Na conta, será apagado na próxima sincronização.', 'erro');
    }
    viewDesempenho();
  });
}

function faixaAnos(anos) {
  const a = anos.toSorted((x, y) => x - y);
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
// no computador e no tablet: o celular não lê o próprio QR Code. A altura mínima deixa de fora o celular deitado.
// (a mesma condição está no CSS, na faixa e no cartão de apoio)
const TELA_COM_QR = window.matchMedia('(min-width: 700px) and (min-height: 500px)');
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
        <span class="faixa-tela-qr nao-imprimir">Aponte a câmera do app do banco para o QR Code Pix. Você escolhe o valor.</span>
        <span class="faixa-impressao">Pix: aponte a câmera do app do banco para o QR Code ou use a chave aleatória
          <code>${N.esc(CFG.pix.chave)}</code>. Você escolhe o valor.</span>
      </div>
      <a class="faixa-link nao-imprimir" href="#/apoiar">Apoiar com Pix</a>
      <button type="button" class="faixa-recolher nao-imprimir" aria-controls="faixa-qr"><svg viewBox="0 0 16 16"
        aria-hidden="true"><path d="M4 10l4-4 4 4"/></svg></button>
    </div>`;
  const aberta = lerChave(localStorage) === 'aberta';
  recolherFaixa(!aberta);
  faixa.querySelector('.faixa-recolher').addEventListener('click', () => {
    const recolher = !faixa.classList.contains('recolhida');
    recolherFaixa(recolher);
    faixaFixa = !recolher; // aberta à mão: não se recolhe sozinha nesta visita
    gravarChave(localStorage, recolher ? 'recolhida' : 'aberta');
    gravarChave(sessionStorage, null);
    if (!recolher) qrApoioPronto();
  });
  // o QR Code da faixa aparece no computador (gerado depois que a página carrega, sem atrasar nada) e no PDF
  qrApoio = () => {
    const box = document.getElementById('faixa-qr');
    return qrSvg(codigo, 96)
      .then((svg) => { box.innerHTML = svg; })
      .catch(() => box.closest('.faixa-inner').classList.add('sem-qr'));
  };
  window.addEventListener('beforeprint', () => qrApoioPronto());
  if (document.readyState === 'complete') qrFaixaNaTela();
  else window.addEventListener('load', qrFaixaNaTela, { once: true });
  TELA_COM_QR.addEventListener('change', qrFaixaNaTela);
}

// A faixa com o QR Code aparece inteira na primeira página da visita e se recolhe (fica só a frase) ao trocar
// de página: a mudança vem junto com o conteúdo novo, sem empurrar o que se está lendo. O botão recolhe de vez.
const FAIXA_CHAVE = 'anpec_sim_v1_faixa';
let faixaPaginas = 0;
let faixaUltima = null;
let faixaFixa = false;
function lerChave(armazem) {
  try { return armazem.getItem(FAIXA_CHAVE); } catch { return null; }
}
function gravarChave(armazem, valor) {
  try {
    if (valor) armazem.setItem(FAIXA_CHAVE, valor);
    else armazem.removeItem(FAIXA_CHAVE);
  } catch { /* armazenamento indisponível: vale só nesta página */ }
}
function recolherFaixa(sim) {
  const faixa = document.getElementById('faixa-apoio');
  const botao = faixa && faixa.querySelector('.faixa-recolher');
  if (!botao) return;
  faixa.classList.toggle('recolhida', sim);
  botao.setAttribute('aria-expanded', String(!sim));
  botao.setAttribute('aria-label', sim ? 'Mostrar o QR Code Pix' : 'Recolher o QR Code Pix');
  botao.title = sim ? 'Mostrar o QR Code' : 'Recolher';
}
// o QR Code só é gerado (e a biblioteca só é baixada) com a faixa aberta numa tela de computador
function qrFaixaNaTela() {
  const faixa = document.getElementById('faixa-apoio');
  if (!TELA_COM_QR.matches || !faixa || faixa.classList.contains('recolhida')) return;
  if ('requestIdleCallback' in window) requestIdleCallback(() => qrApoioPronto(), { timeout: 2500 });
  else setTimeout(() => qrApoioPronto(), 1200);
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
  if (!faixa) return;
  faixa.hidden = !visivel || !pixConfigurado();
  const pagina = N.rotaAtual();
  if (faixa.hidden || pagina === faixaUltima) return; // a mesma página redesenhada não conta
  faixaUltima = pagina;
  faixaPaginas += 1;
  if (faixaPaginas > 1 && !faixaFixa && !faixa.classList.contains('recolhida')) {
    recolherFaixa(true);
    gravarChave(sessionStorage, 'recolhida');
  }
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
  // o código inteiro à vista (no celular ele passa de 3 linhas): o CSS ajusta a altura onde sabe; nos outros, aqui
  if (!(window.CSS && CSS.supports('field-sizing', 'content'))) {
    const ta = document.getElementById('pix-codigo');
    ta.style.height = `${ta.scrollHeight + 2}px`;
  }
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
// Conta e sincronização. Com google.clientId em config.js: login com Google, e os dados vão para a pasta
// oculta do app no Drive da própria pessoa (drive.js, baixado só por quem entra). Sem ele, e com
// supabase.login: true, o login por e-mail do Supabase. Sem nenhum dos dois, tudo fica no navegador.
// ===========================================================================
const CHAVE_DRIVE = 'anpec_sim_v1_drive'; // a mesma de drive.js: alguém já entrou com Google aqui
const CHAVE_ZERADO = 'anpec_sim_v1_zerado'; // quando o histórico foi apagado (vale para todos os aparelhos)

function googleAtivo() {
  return !!(CFG.google && typeof CFG.google.clientId === 'string' && CFG.google.clientId.trim());
}
/** Há alguma forma de entrar (Google ou e-mail)? */
function contaDisponivel() {
  return googleAtivo() || loginAtivo();
}

let modDrive = null;
async function contaGoogle() {
  if (E.conta && E.conta.tipo === 'google') return E.conta;
  if (!modDrive) modDrive = import('./drive.js?v=20261221e');
  const { ContaGoogle } = await modDrive;
  if (!E.conta) E.conta = new ContaGoogle(CFG.google.clientId.trim());
  return E.conta;
}

/** Na abertura: mostra o botão Entrar; quem já entrou neste navegador volta conectado (e sincroniza, se o acesso ainda vale). */
async function iniciarContaGoogle() {
  const b = document.getElementById('btn-conta');
  b.hidden = false;
  // o script do Google vem antes do clique: a janelinha precisa abrir no próprio clique
  const preparar = () => contaGoogle().then((c) => c.preparar()).catch(() => {});
  b.addEventListener('pointerenter', preparar, { once: true });
  b.addEventListener('focus', preparar, { once: true });
  b.addEventListener('touchstart', preparar, { once: true, passive: true });
  N.aoGravar(() => agendarSincronizacao());
  let ja = null;
  try {
    ja = JSON.parse(localStorage.getItem(CHAVE_DRIVE));
  } catch {}
  if (!ja) return;
  const c = await contaGoogle();
  aoMudarUsuario(c.usuario(), false);
  // a página já foi desenhada como "sem conta": as que falam de login se refazem
  if (/^(desempenho)?$/.test(N.rotaAtual().split('/')[0] || '')) rotear();
  c.preparar().catch(() => {});
  if (c.conectada) sincronizar();
  else marcarSync('clique');
}

function aoMudarUsuario(u, sincronizarJa = true) {
  const mudou = (u && u.id) !== (E.usuario && E.usuario.id);
  E.usuario = u;
  const b = document.getElementById('btn-conta');
  b.classList.toggle('logado', !!u);
  marcarSync(u ? E.sync || 'ok' : null);
  if (u) document.getElementById('alerta-backup')?.remove(); // com conta, o aviso de backup não vale
  if (u && mudou && sincronizarJa) sincronizar().then(redesenharSeDados);
}

function redesenharSeDados() {
  const h = N.rotaAtual();
  if (h === '' || /^(historico|desempenho|caderno)/.test(h)) rotear();
}

/**
 * O botão da conta, no alto, diz em que pé está a sincronização: Entrar · Conta · Sincronizando… ·
 * Sincronizar (o acesso de 1 hora do Google acabou e há o que enviar ou buscar: um clique resolve).
 */
function marcarSync(estado) {
  E.sync = estado;
  const b = document.getElementById('btn-conta');
  if (!b) return;
  const u = E.usuario;
  b.dataset.sync = u ? estado || 'ok' : '';
  const rotulos = { ok: 'Conta', sincronizando: 'Sincronizando…', clique: 'Sincronizar', erro: 'Conta' };
  b.textContent = u ? rotulos[estado] || 'Conta' : 'Entrar';
  b.title = !u
    ? E.conta && E.conta.tipo === 'google' || googleAtivo()
      ? 'Entrar com Google para guardar seus dados no seu Drive'
      : 'Entrar para sincronizar o histórico'
    : estado === 'clique'
      ? 'Clique para sincronizar com o Google Drive'
      : estado === 'erro'
        ? 'A última sincronização falhou'
        : `Conectado como ${u.email || ''}`;
}

let timerSync = null;
let aplicandoSync = false;
function agendarSincronizacao() {
  if (aplicandoSync || !E.usuario) return;
  clearTimeout(timerSync);
  timerSync = setTimeout(() => sincronizar(), 3000);
}

// ---- o pacote sincronizado: simulados + Revisão + quando o histórico foi apagado
function lerZerado() {
  const v = Number(localStorage.getItem(CHAVE_ZERADO));
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function pacoteLocal() {
  return { versao: 2, tentativas: N.lerHistorico().tentativas, caderno: C.lerCaderno(), zeradoEm: lerZerado() };
}

/** Junta o daqui com o da conta: cada simulado e cada anotação, a versão mais recente; o que é anterior a "apagar o histórico" sai. */
function juntarPacotes(local, remoto) {
  const r = remoto && typeof remoto === 'object' ? remoto : {};
  const zerado = Math.max(local.zeradoEm || 0, typeof r.zeradoEm === 'number' && Number.isFinite(r.zeradoEm) ? r.zeradoEm : 0);
  const hist = N.mesclarHistoricos({ tentativas: local.tentativas }, { tentativas: N.sanearTentativas(r.tentativas) });
  hist.tentativas = hist.tentativas.filter((t) => (t.atualizada || t.fim || 0) > zerado);
  const cad = r.caderno ? C.mesclarCadernos(local.caderno, C.sanearCaderno(r.caderno)).caderno : local.caderno;
  for (const [id, x] of Object.entries(cad.itens)) if ((x.atualizado || x.em || 0) <= zerado) delete cad.itens[id];
  return { versao: 2, tentativas: hist.tentativas, caderno: cad, zeradoEm: zerado };
}

let syncEmCurso = null;
let syncDeNovo = false;
async function sincronizar(avisar = false) {
  const conta = E.conta;
  if (!conta || !conta.ativa || !E.usuario) return;
  if (conta.tipo === 'google' && !conta.conectada) {
    marcarSync('clique');
    if (avisar) toast('Clique em Sincronizar, no alto, para reconectar ao Google.');
    return;
  }
  // uma de cada vez; o que mudar no meio sai na seguinte
  if (syncEmCurso) {
    syncDeNovo = true;
    return syncEmCurso;
  }
  syncEmCurso = (async () => {
    marcarSync('sincronizando');
    try {
      const remoto = await conta.baixarProgresso();
      const antes = pacoteLocal();
      const junto = juntarPacotes(antes, remoto);
      aplicandoSync = true;
      try {
        N.gravarHistorico({ versao: 1, tentativas: junto.tentativas });
        C.gravarCaderno(junto.caderno);
        if (junto.zeradoEm) localStorage.setItem(CHAVE_ZERADO, String(junto.zeradoEm));
      } finally {
        aplicandoSync = false;
      }
      await conta.enviarProgresso(junto);
      E.ultimaSync = Date.now();
      marcarSync('ok');
      if (avisar) toast('Sincronizado com a sua conta.');
      // chegou coisa de outro aparelho: a página aberta mostra
      if (junto.tentativas.length !== antes.tentativas.length || Object.keys(junto.caderno.itens).length !== Object.keys(antes.caderno.itens).length) {
        redesenharSeDados();
      }
    } catch (e) {
      console.warn(e);
      marcarSync(e.precisaClique ? 'clique' : 'erro');
      if (avisar) toast((e.precisaClique ? '' : 'Falha ao sincronizar: ') + e.message, 'erro');
    }
  })();
  try {
    await syncEmCurso;
  } finally {
    syncEmCurso = null;
    if (syncDeNovo) {
      syncDeNovo = false;
      sincronizar();
    }
  }
}

/** Reconecta ao Google (dentro do clique) e sincroniza. */
async function reconectarGoogle() {
  const c = E.conta;
  try {
    const p = c.autorizar(); // primeiro, ainda no clique
    marcarSync('sincronizando');
    await p;
    await sincronizar(true);
  } catch (e) {
    marcarSync('clique');
    toast('Google: ' + e.message, 'erro');
  }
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

/** Simulado do caderno: questões repetidas de propósito, que distorceriam as médias da comunidade. */
function doCaderno(t) {
  return !!(t && t.config && t.config.origem === 'caderno');
}

// ---- planilha do Google (config.js → planilha.url): médias da comunidade e placar dos desafios.
// Com ela configurada, as médias vêm dela; sem ela, do Supabase. planilha.js só é baixado quando precisa.
function planilhaAtiva() {
  return !!(CFG.planilha && typeof CFG.planilha.url === 'string' && /^https:\/\/script\.google\.com\//.test(CFG.planilha.url.trim()));
}
let modPlanilha = null;
function planilha() {
  if (!planilhaAtiva()) return Promise.resolve(null);
  if (!modPlanilha) {
    modPlanilha = import('./planilha.js?v=20261221e')
      .then((m) => new m.Planilha(CFG.planilha.url.trim()))
      .catch((e) => {
        modPlanilha = null;
        throw e;
      });
  }
  return modPlanilha;
}
function mediasAtivas() {
  return planilhaAtiva() || E.nuvem.ativa;
}
async function fonteMedias() {
  return planilhaAtiva() ? planilha() : E.nuvem.ativa ? E.nuvem : null;
}
// "já enviado" vale para a fonte atual: o que foi para o Supabase ainda não está na planilha
const marcaEnvio = () => (planilhaAtiva() ? 'enviadaP' : 'enviada');

async function enviarTentativa(t) {
  const marca = marcaEnvio();
  if (!mediasAtivas() || !E.prefs.contribuir || t[marca] || doCaderno(t)) return;
  try {
    await (await fonteMedias()).registrarTentativa(t, E.prefs.cliente);
    t[marca] = true;
    const h = N.lerHistorico();
    const x = h.tentativas.find((y) => y.id === t.id);
    if (x) {
      x[marca] = true;
      x.atualizada = Date.now();
      N.gravarHistorico(h);
    }
  } catch (e) {
    console.warn('Não foi possível registrar a tentativa:', e);
  }
}

function reenviarPendentes() {
  if (!E.prefs.contribuir) return;
  const marca = marcaEnvio();
  N.lerHistorico()
    .tentativas.filter((t) => !t[marca] && !doCaderno(t))
    .slice(0, 10)
    .forEach((t) => enviarTentativa(t));
}

async function abrirContaGoogle() {
  // o acesso expirou: o próprio botão reconecta (a janela do Google abre neste clique)
  if (E.usuario && E.sync === 'clique' && E.conta && E.conta.cliente) return reconectarGoogle();
  try {
    const c = await contaGoogle();
    // a janela da conta mora em drive.js: só é baixada por quem clica em Entrar
    const { janelaConta } = await modDrive;
    janelaConta(c, { E, esc: N.esc, abrirModal, confirmar, toast, aoMudarUsuario, sincronizar, reconectarGoogle, redesenharSeDados });
  } catch (e) {
    toast('Não foi possível abrir o login: ' + e.message, 'erro');
  }
}

function abrirConta() {
  if (googleAtivo()) return abrirContaGoogle();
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
// Como funciona: um cartão na primeira visita à página inicial e, a qualquer momento, o "?" do alto
// da página, que abre a mesma explicação numa folha só (com o trecho da página aberta em destaque).
// ===========================================================================
function guiaVisto(pagina) {
  const p = { ...(N.lerJSON(N.CHAVES.prefs, {}) || {}), ...E.prefs };
  // quem já tinha visto o tutorial antigo (um só, de 9 passos) já conhece a página inicial
  return !!((p.guias && p.guias[pagina]) || (pagina === 'inicio' && p.tutorialVisto));
}

function marcarGuiaVisto(pagina) {
  const p = N.lerPrefs(); // relê: outra aba pode ter mudado as preferências
  p.guias = { ...(p.guias || {}), [pagina]: true };
  E.prefs.guias = p.guias;
  N.gravarPrefs(p);
}

/** Título da página (Revisão, Desempenho) com o que vier embaixo dele. */
function htmlTopo(titulo, sub = '') {
  return `<div class="pag-topo"><h1 class="page-title">${titulo}</h1></div>${sub}`;
}

function resumoBanco() {
  const mats = E.manifest.materias;
  const anos = mats.flatMap((m) => Object.keys(m.anos).map(Number));
  return { total: mats.reduce((s, m) => s + m.total, 0), anoMin: Math.min(...anos), anoMax: Math.max(...anos) };
}

// pequenas figuras dos três pontos (estáticas: só ilustram)
const FIG_GUIA = {
  simule: `<span class="gf-passos">${[1, 2, 3, 4].map((k) => `<i class="${k === 1 ? 'on' : ''}">${k}</i>`).join('')}</span>`,
  regra: '<span class="gf-vf"><b class="on">V</b><b>F</b><em>1 errada anula 1 certa</em></span>',
  caderno: `<span class="gf-tempo">${C.INTERVALOS.map((d, k) => `<i style="--k:${k}">${d}</i>`).join('')}</span>`,
};

/** Cartão da primeira visita: três pontos, uma linha sobre os dados e dois botões. */
function htmlGuiaInicio() {
  const blocos = [
    ['simule', 'Simule do seu jeito', 'Escolha a prova, os temas que quer treinar, os anos e o tipo de questão. Com pressa? Dá para começar direto.'],
    ['regra', 'Regra da ANPEC', 'Marque V ou F em cada item; clique de novo para deixar em branco, que vale zero. Chutar tem custo.'],
    ['caderno', 'Revisão automática', `Cada questão errada volta em ${C.INTERVALOS.slice(0, -1).join(', ')} e ${C.INTERVALOS[C.INTERVALOS.length - 1]} dias.`],
  ];
  return `<section class="card guia-inicio" id="guia-inicio" aria-labelledby="guia-tit">
    <h2 class="card-title" id="guia-tit">Como funciona</h2>
    <ul class="guia-blocos">${blocos
      .map(([id, t, d]) => `<li class="guia-bloco"><span class="guia-fig" aria-hidden="true">${FIG_GUIA[id]}</span><strong>${t}</strong><span>${d}</span></li>`)
      .join('')}</ul>
    <div class="guia-pe">
      <p class="guia-rodape">${googleAtivo()
        ? 'Sem cadastro: seu histórico fica neste navegador. Para não perder e usar em outro aparelho, entre com Google (opcional).'
        : 'Sem login: seu histórico fica neste navegador. Faça um backup em Desempenho de vez em quando.'}</p>
      <div class="guia-acoes"><button type="button" class="btn btn-sec" data-guia-ok>Entendi</button>
        <button type="button" class="btn" data-guia-tour>Fazer o tour</button></div>
    </div>
  </section>`;
}

// ---------------------------------------------------------------------------
// Versão do site, novidades e sugestões (fim da página inicial e folha de ajuda)
// ---------------------------------------------------------------------------
// A janela de sugestão e a tela "O que mudou" ficam em arquivos à parte (sugestao.js, novidades.js), baixados
// só quando alguém abre uma delas.
function ctxSobre() {
  return { N, CFG, abrirModal, toast, versao: VERSAO_NUM, build: VERSAO_SITE, sugerir: abrirSugestao };
}
function dataDaVersao(v) {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(v || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** O visual das duas janelas (sobre.css), baixado junto com o arquivo de cada uma. */
function carregarCssSobre() {
  if (document.getElementById('sobre-css')) return Promise.resolve();
  return new Promise((ok) => {
    const l = document.createElement('link');
    l.id = 'sobre-css';
    l.rel = 'stylesheet';
    l.href = new URL(`./sobre.css?v=${VERSAO_SITE}`, import.meta.url).href;
    l.onload = ok;
    l.onerror = ok; // sem o CSS a janela fica simples, mas funciona
    document.head.appendChild(l);
  });
}

async function abrirNovidades() {
  try {
    localStorage.setItem(CHAVE_NOVIDADES, VERSAO_NUM);
  } catch {}
  document.querySelectorAll('[data-novidades] .selo-novo').forEach((s) => s.remove());
  try {
    const [mod] = await Promise.all([import(`./novidades.js?v=${VERSAO_SITE}`), carregarCssSobre()]);
    mod.abrir(ctxSobre());
  } catch {
    toast('Não foi possível abrir as novidades agora. Tente de novo.', 'erro');
  }
}

async function abrirSugestao() {
  try {
    const [mod] = await Promise.all([import(`./sugestao.js?v=${VERSAO_SITE}`), carregarCssSobre()]);
    mod.abrir(ctxSobre());
  } catch {
    toast('Não foi possível abrir o formulário agora. Tente de novo.', 'erro');
  }
}

function htmlSobreSite() {
  let visto = '';
  try {
    visto = localStorage.getItem(CHAVE_NOVIDADES) || '';
  } catch {}
  // "novo" só para quem já usava o site e ainda não viu as novidades desta versão
  const novo = visto !== VERSAO_NUM && N.lerHistorico().tentativas.length > 0;
  return `<section class="sobre-site nao-imprimir" id="sobre-site" aria-labelledby="sobre-tit">
      <div class="sobre-txt">
        <h2 class="sobre-tit" id="sobre-tit">Simulados ANPEC <span class="sobre-versao">versão ${VERSAO_NUM}</span></h2>
        <p class="mudo">Atualizado em ${dataDaVersao(VERSAO_SITE)}. Viu algo errado ou tem uma ideia? Conte para a gente.</p>
      </div>
      <div class="sobre-acoes">
        <button type="button" class="btn btn-sec btn-peq" data-novidades>O que mudou${novo ? ' <span class="selo-novo">novo</span>' : ''}</button>
        <button type="button" class="btn btn-sec btn-peq" data-sugestao>Sugestão ou problema</button>
      </div>
    </section>`;
}

/** Os botões "O que mudou" e "Sugestão ou problema" (no fim da página inicial e na folha de ajuda). */
function ligarSobreSite(raiz = document) {
  raiz.querySelectorAll('[data-novidades]').forEach((b) => b.addEventListener('click', abrirNovidades));
  raiz.querySelectorAll('[data-sugestao]').forEach((b) => b.addEventListener('click', abrirSugestao));
}

/** O "?" do alto da página: a folha "Como funciona" (assets/ajuda.js, baixado só quando alguém toca no "?"). */
async function abrirAjuda() {
  try {
    const mod = await import(`./ajuda.js?v=${VERSAO_SITE}`);
    mod.abrir({ N, C, N_PADRAO, MIN_POR_Q, google: googleAtivo(), versao: VERSAO_NUM, abrirModal, iniciarTour, ligarSobreSite });
  } catch {
    toast('Não foi possível abrir a ajuda agora. Tente de novo.', 'erro');
  }
}

// ===========================================================================
// Modal, confirmação e avisos
// ===========================================================================
let modalAtual = null;

function abrirModal({ titulo, corpo, acoes = [], aoFechar }) {
  fecharModal();
  const fundo = document.createElement('dialog');
  fundo.className = 'modal-fundo';
  fundo.setAttribute('closedby', 'any');
  fundo.setAttribute('aria-labelledby', 'modal-titulo');
  fundo.innerHTML = `<div class="modal">
    <div class="modal-cab"><h2 class="modal-titulo" id="modal-titulo">${N.esc(titulo)}</h2>
      <button type="button" class="modal-fechar" aria-label="Fechar">&times;</button></div>
    <div class="modal-corpo">${corpo}</div>
    ${acoes.length ? `<div class="modal-acoes">${acoes
      .map((a, i) => `<button type="button" class="btn ${a.primario ? '' : 'btn-sec'} ${a.perigo ? 'btn-perigo' : ''}" data-i="${i}">${N.esc(a.rotulo)}</button>`)
      .join('')}</div>` : ''}
  </div>`;
  document.body.appendChild(fundo);
  const limpar = () => {
    if (!fundo.isConnected) return;
    fundo.remove();
    if (aoFechar) aoFechar();
    if (modalAtual && modalAtual.fundo === fundo) modalAtual = null;
  };
  const fechar = () => {
    if (fundo.open) fundo.close();
    else limpar();
  };
  fundo.addEventListener('close', limpar);
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const fora = (ev) => {
      const r = fundo.getBoundingClientRect();
      return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    };
    let pressionouFora = false;
    fundo.addEventListener('pointerdown', (ev) => { pressionouFora = fora(ev); });
    fundo.addEventListener('pointerup', (ev) => { if (pressionouFora && fora(ev)) fechar(); });
  }
  fundo.querySelector('.modal-fechar').addEventListener('click', fechar);
  fundo.querySelectorAll('.modal-acoes .btn').forEach((b) =>
    b.addEventListener('click', async () => {
      const a = acoes[Number(b.dataset.i)];
      if (a.fechar !== false) fechar();
      if (a.fn) await a.fn();
    })
  );
  fundo.showModal();
  const foco = fundo.querySelector('input, .modal-acoes .btn, .modal-fechar');
  if (foco) foco.focus();
  modalAtual = { fundo, fechar };
  return { el: fundo, fechar };
}

function fecharModal() {
  if (modalAtual) modalAtual.fechar();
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
