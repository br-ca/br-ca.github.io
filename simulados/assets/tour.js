// Tour guiado pelo site: destaca cada parte com um balão, troca de página sozinho e, no fim, mostra a prova
// por dentro num simulado curto. Este arquivo (e o tour.css) só é baixado quando alguém pede o tour.
//
// ctx (vem do app): { N, E, C, MIN_POR_Q, N_PADRAO, resumoBanco, testar }
//   testar(materia): começa o simulado de 5 questões (devolve false se não começou)

import { rotaAtual, ir } from './nucleo.js?v=20261220f';

const VERSAO = '20261220f';
/** A página aberta, no formato dos passos ('#/', '#/prova'...). */
const aqui = () => '#/' + rotaAtual();
const MOVIMENTO = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FOLGA = 6; // espaço entre o destaque e a borda do que ele destaca
const RESPIRO = 28; // no computador: 12 px entre o balão e o alvo, 16 px até a borda da tela

let estado = null; // tour aberto: { ctx, passos, i, el..., rota, ... }

/** Começa o tour. parte: 'site' (página inicial, revisão, desempenho) ou 'prova' (a prova aberta). */
export async function iniciar(ctx, parte = 'site') {
  encerrar();
  await carregarCss();
  const passos = parte === 'prova' ? passosProva(ctx, false) : passosSite(ctx);
  estado = { ctx, parte, passos, i: -1, origem: document.activeElement };
  montar();
  irPara(0);
}

function carregarCss() {
  if (document.getElementById('tour-css')) return Promise.resolve();
  return new Promise((ok) => {
    const l = document.createElement('link');
    l.id = 'tour-css';
    l.rel = 'stylesheet';
    l.href = new URL(`./tour.css?v=${VERSAO}`, import.meta.url).href;
    l.onload = ok;
    l.onerror = ok; // sem o CSS o tour fica feio, mas não trava
    document.head.appendChild(l);
  });
}

// ---------------------------------------------------------------------------
// Passos
// ---------------------------------------------------------------------------
function passosSite(ctx) {
  const { N, C, MIN_POR_Q, N_PADRAO } = ctx;
  const b = ctx.resumoBanco();
  const iv = C.INTERVALOS;
  const abrirMontagem = () => {
    // com um simulado em andamento, no celular, a montagem de outro fica recolhida atrás de um botão
    const bm = document.getElementById('btn-montar');
    if (bm && !bm.hidden && !document.getElementById('config').classList.contains('aberto')) bm.click();
    abrirPasso(0);
  };
  // um passo da montagem (0 prova, 1 temas, 2 anos, 3 questões), como se a pessoa tocasse nele
  const abrirPasso = (k) => {
    const bt = document.querySelector(`#passos [data-ir="${k}"]`);
    const sec = document.querySelector(`.passo[data-passo="${k}"]`);
    if (bt && sec && sec.hidden) bt.click();
  };
  const passo = (k) => () => {
    abrirMontagem();
    abrirPasso(k);
  };
  const conta = !!(ctx.E && ctx.E.usuario);
  return [
    {
      rota: '#/',
      alvo: '.destaques',
      titulo: 'Dicas',
      texto: 'O que cai em cada prova, as datas do exame e os livros do edital, em telas rápidas. O círculo ganha um aro cinza depois que você o vê.',
    },
    {
      rota: '#/',
      alvo: '#cfg-materia',
      antes: abrirMontagem,
      interativo: true,
      titulo: 'Escolha a prova',
      texto: `As cinco provas da ANPEC, com ${N.fmtInt(b.total)} questões reais de ${b.anoMin} a ${b.anoMax}. Experimente: toque em uma.`,
    },
    {
      rota: '#/',
      alvo: '.passo[data-passo="1"]',
      antes: passo(1),
      interativo: true,
      titulo: 'Escolha os temas',
      texto: 'Marque só o que você quer treinar: um tema, alguns ou todos. Cada tema tem subtemas, e o número ao lado diz quantas questões há no banco.',
    },
    {
      rota: '#/',
      alvo: '.passo[data-passo="2"]',
      antes: passo(2),
      interativo: true,
      titulo: 'De quais anos',
      texto: 'Todas as provas desde o início, desde 2010 ou só os últimos 10 anos. Ou escolha o intervalo que quiser.',
    },
    {
      rota: '#/',
      alvo: '.passo[data-passo="3"] .grade-3',
      antes: passo(3),
      interativo: true,
      titulo: 'Tipo de questão e tempo',
      texto: `V/F e numéricas, ou só um tipo; quantas questões; e o tempo oficial (${MIN_POR_Q} minutos por questão) ou sem limite, para estudar com calma.`,
    },
    {
      rota: '#/',
      alvo: '#btn-comecar',
      antes: passo(3),
      titulo: 'Comece',
      texto: `O sorteio começa pelas questões que você ainda não fez, e o andamento fica salvo. Com pressa? Em qualquer passo, Começar já usa o que estiver escolhido (de início, ${N_PADRAO} questões de todos os temas).`,
    },
    {
      rota: '#/',
      alvo: '.oficial',
      antes: abrirMontagem,
      titulo: 'Ou a prova de um ano',
      texto: 'Faça todas as questões de um ano, na ordem original e com o tempo oficial. Resolveu no papel? Lance só as respostas e veja a correção.',
    },
    {
      rota: '#/',
      alvo: '#form-busca',
      antes: abrirMontagem,
      titulo: 'Ou busque um assunto',
      texto: 'Procure um assunto em todas as provas (Slutsky, IS-LM, verossimilhança...) e monte um simulado só com essas questões.',
    },
    {
      rota: '#/caderno',
      alvo: ['.cad-vazio-card .previas', '.cad-hoje', '.page-title'],
      titulo: 'Revisão',
      texto: `Todo item que você erra entra aqui e volta ${iv.slice(0, -1).join(', ')} e ${iv[iv.length - 1]} dias depois. Você refaz só os itens que errou e pode anotar o porquê.`,
    },
    {
      rota: '#/desempenho',
      alvo: ['.kpis', '.vazio-des .previas', '.page-title'],
      titulo: 'Desempenho',
      texto: 'Sua nota a cada simulado, os temas em que você mais erra e uma posição estimada entre os candidatos da ANPEC.',
    },
    {
      alvo: ['#btn-conta', '.card.dados'],
      titulo: (el) => (el.id !== 'btn-conta' ? 'Seus dados' : conta ? 'Sua conta' : 'Entrar com Google (opcional)'),
      texto: (el) =>
        el.id !== 'btn-conta'
          ? 'Sem login, o histórico e a Revisão ficam só neste navegador. Use Exportar tudo de vez em quando para guardar uma cópia.'
          : conta
            ? 'Seu histórico e a Revisão vão para uma pasta do app no seu Drive e aparecem em qualquer aparelho. Aqui você sincroniza na hora ou sai da conta.'
            : 'Não precisa de cadastro: sem entrar, tudo fica neste navegador. Se quiser, entre com Google para guardar o histórico e a Revisão numa pasta do app no seu Drive (o site não vê seus outros arquivos) e continuar em outro aparelho.',
    },
    {
      alvo: '#btn-ajuda',
      titulo: 'Ajuda a qualquer hora',
      texto: 'O ? reúne tudo isto numa folha só, com os atalhos de teclado da prova. Dele você também refaz este tour.',
    },
    {
      rota: '#/',
      alvo: '#sobre-site',
      titulo: 'Novidades e sugestões',
      texto: 'No fim da página inicial: a versão do site, o que mudou em cada atualização e um espaço para mandar uma sugestão ou contar um problema. Deixe um e-mail, se quiser saber quando for resolvido.',
    },
    { final: true },
  ];
}

function passosProva(ctx, doTour) {
  const { N } = ctx;
  const mexa = doTour ? ' Experimente.' : '';
  return [
    {
      rota: '#/prova',
      alvo: ['.questao .item', '.questao .resp-b'],
      interativo: doTour,
      titulo: (el) => (el.classList.contains('item') ? 'Marque V ou F' : 'Questões numéricas'),
      texto: (el) =>
        el.classList.contains('item')
          ? `Cada item é verdadeiro ou falso. Clique de novo para deixar em branco: em branco vale zero, e cada item errado anula um certo.${mexa}`
          : `Responda com dois dígitos, de 00 a 99. Certa vale a questão inteira; errada ou em branco, zero.${mexa}`,
    },
    {
      rota: '#/prova',
      alvo: '.questao .q-duvida',
      interativo: doTour,
      titulo: 'Em dúvida',
      texto: 'Marque a questão para voltar a ela antes de entregar. O número dela ganha um ponto amarelo na barra de cima.',
    },
    {
      rota: '#/prova',
      alvo: '#chips',
      titulo: 'Todas as questões',
      texto: 'Toque no número para ir até a questão. O número fica preenchido quando a questão está respondida.',
    },
    {
      rota: '#/prova',
      alvo: '#relogio',
      interativo: true,
      titulo: 'Relógio',
      texto: 'Clique para esconder os números, se o tempo te deixa ansioso. Nos últimos 10 minutos eles voltam.',
    },
    {
      rota: '#/prova',
      alvo: '#btn-pausa',
      titulo: 'Pausar',
      texto: `Pause quando precisar. Se você sair da página por mais de ${N.LIMITE_FORA_MS / 60000} minutos, o simulado pausa sozinho.`,
    },
    {
      rota: '#/prova',
      alvo: '.instr-links',
      titulo: 'Papel ou outro aparelho',
      texto: 'Imprima a prova com folha de respostas, ou leve-a para o celular com um QR Code, com as respostas e o tempo que resta.',
    },
    {
      rota: '#/prova',
      alvo: '#btn-entregar',
      titulo: 'Entregar',
      texto: 'A nota sai pelas regras da ANPEC, com a correção item a item. O que você errar vai para a Revisão. Na correção, Desafiar amigos manda as mesmas questões para quem você quiser, e o placar se atualiza sozinho.',
    },
  ];
}

// ---------------------------------------------------------------------------
// Montagem: o véu escurece a página e deixa um buraco no que está em destaque; quatro blocos invisíveis em
// volta do buraco seguram os cliques fora dele (no buraco, só nos passos em que dá para experimentar).
// ---------------------------------------------------------------------------
function montar() {
  const raiz = document.createElement('div');
  raiz.className = 'tour rolando'; // o balão só aparece quando o primeiro passo estiver no lugar
  raiz.innerHTML = `
    <div class="tour-bloco"></div><div class="tour-bloco"></div><div class="tour-bloco"></div><div class="tour-bloco"></div>
    <div class="tour-bloco tour-tampa"></div>
    <div class="tour-foco sem-alvo"></div>
    <div class="tour-balao" role="dialog" aria-modal="true" aria-labelledby="tour-tit" aria-describedby="tour-txt" tabindex="-1">
      <button type="button" class="tour-sair" aria-label="Sair do tour">&times;</button>
      <p class="tour-passo" id="tour-passo"></p>
      <h2 class="tour-tit" id="tour-tit"></h2>
      <p class="tour-txt" id="tour-txt"></p>
      <div class="tour-pe">
        <span class="tour-pontos" aria-hidden="true"></span>
        <span class="tour-botoes"></span>
      </div>
    </div>`;
  document.body.appendChild(raiz);
  estado.raiz = raiz;
  estado.blocos = [...raiz.querySelectorAll('.tour-bloco:not(.tour-tampa)')];
  estado.tampa = raiz.querySelector('.tour-tampa');
  estado.foco = raiz.querySelector('.tour-foco');
  estado.balao = raiz.querySelector('.tour-balao');
  raiz.querySelector('.tour-sair').addEventListener('click', () => encerrar());

  estado.teclas = (ev) => {
    if (!estado) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      encerrar();
    } else if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.target.closest('input, select, textarea')) {
      // as setas da prova (trocar de questão) ficam com o tour enquanto ele está aberto
      ev.preventDefault();
      ev.stopImmediatePropagation();
      const p = estado.passos[estado.i];
      if (ev.key === 'ArrowRight' && !p.final) avancar();
      else if (ev.key === 'ArrowLeft' && estado.i > 0) irPara(estado.i - 1, -1);
    } else if (ev.key === 'Tab') {
      prenderFoco(ev);
    } else if (ev.key === 'Enter' && ev.target === estado.balao) {
      ev.preventDefault();
      if (!estado.passos[estado.i].final) avancar();
    } else if (ev.key.length === 1 && !(estado.passos[estado.i] || {}).interativo) {
      // fora dos passos de experimentar, as teclas da prova (V, F, 0 a 4) não marcam nada por baixo do tour
      ev.stopImmediatePropagation();
    }
  };
  window.addEventListener('keydown', estado.teclas, true);
  // a pessoa saiu da página por conta própria (voltar do navegador, por exemplo): o tour termina
  estado.aoMudarRota = () => {
    if (estado && !estado.navegando && aqui() !== estado.rota) encerrar(false);
  };
  window.addEventListener('popstate', estado.aoMudarRota);
  // o destaque acompanha o alvo (rolagem, animações, fórmulas que terminam de desenhar); rolagem e
  // redimensionamento também avisam direto, para quando o navegador espaça os quadros (economia de bateria)
  const seguir = () => {
    if (!estado) return;
    posicionar();
    estado.quadro = requestAnimationFrame(seguir);
  };
  estado.quadro = requestAnimationFrame(seguir);
  estado.aoRolar = () => posicionar();
  for (const ev of ['scroll', 'scrollend', 'resize']) window.addEventListener(ev, estado.aoRolar, { passive: true });
}

/** Termina o tour. focar: devolve o foco a quem abriu. */
export function encerrar(focar = true) {
  if (!estado) return;
  const s = estado;
  estado = null;
  cancelAnimationFrame(s.quadro);
  if (s.pararEspera) s.pararEspera();
  window.removeEventListener('keydown', s.teclas, true);
  window.removeEventListener('popstate', s.aoMudarRota);
  for (const ev of ['scroll', 'scrollend', 'resize']) window.removeEventListener(ev, s.aoRolar);
  if (s.raiz) {
    s.raiz.classList.add('saindo');
    setTimeout(() => s.raiz.remove(), MOVIMENTO ? 180 : 0);
  }
  if (!focar) return;
  // quem abriu o tour (o cartão Como funciona, a folha de ajuda) pode já ter saído da página: o foco vai para o ?
  const volta = s.origem && s.origem.isConnected && s.origem !== document.body ? s.origem : document.getElementById('btn-ajuda');
  if (volta && volta.focus) volta.focus({ preventScroll: true });
}

function avancar() {
  irPara(estado.i + 1, 1);
}

/** Vai ao passo i (pulando os que não estão na tela, no sentido dir). */
async function irPara(i, dir = 1) {
  const s = estado;
  if (!s) return;
  if (i < 0 || i >= s.passos.length) return encerrar();
  const p = s.passos[i];
  s.i = i;
  s.carregando = true;
  s.raiz.classList.add('carregando');
  if (p.rota && aqui() !== p.rota) {
    // a prova que a pessoa escolheu no primeiro passo é a do simulado de teste no fim
    const sel = document.querySelector('#cfg-materia [aria-checked="true"]');
    if (sel) s.materia = sel.dataset.mat;
    s.navegando = true;
    ir(p.rota);
    await mudouRota();
    s.navegando = false;
  }
  s.rota = aqui();
  let el = null;
  if (!p.final) {
    el = await esperarAlvo(p);
    if (estado !== s) return;
    if (!el) {
      // não está nesta tela (outra configuração, prova pausada...): pula
      const j = i + dir;
      if (j >= 0 && j < s.passos.length) return irPara(j, dir);
      return encerrar();
    }
  }
  s.el = el;
  s.yPagina = null;
  s.carregando = false;
  s.raiz.classList.remove('carregando');
  desenharBalao(p, el);
  const rolou = el ? rolarAte(el) : false;
  posicionar(true);
  if (rolou) esperarRolagem();
  else mostrarBalao();
  s.balao.focus({ preventScroll: true });
}

/** O balão some enquanto a página rola até o alvo e volta já no lugar (nunca aparece por cima do destaque). */
function esperarRolagem() {
  const s = estado;
  if (s.pararEspera) s.pararEspera(); // uma rolagem nova substitui a anterior
  s.raiz.classList.add('rolando');
  const fim = () => {
    parar();
    if (estado !== s) return;
    posicionar(true);
    mostrarBalao();
  };
  const parar = () => {
    window.removeEventListener('scrollend', fim);
    clearTimeout(t);
    if (s.pararEspera === parar) s.pararEspera = null;
  };
  const t = setTimeout(fim, 900); // navegadores sem o evento scrollend
  window.addEventListener('scrollend', fim);
  s.pararEspera = parar;
}

function mostrarBalao() {
  const s = estado;
  if (!s.raiz.classList.contains('rolando')) return;
  void s.balao.offsetWidth; // o balão chega ao lugar sem deslizar; só o aparecer é animado
  s.raiz.classList.remove('rolando');
}

/** Espera o app trocar de página (o popstate dele roda antes deste). */
function mudouRota() {
  return new Promise((ok) => {
    const f = () => {
      window.removeEventListener('popstate', f);
      ok();
    };
    window.addEventListener('popstate', f);
    setTimeout(f, 400);
  });
}

/** Espera o alvo aparecer na tela (a página pode estar carregando), por até 4 s. */
function esperarAlvo(p) {
  const s = estado;
  const achar = () => {
    if (p.antes) p.antes();
    for (const sel of [].concat(p.alvo)) {
      const el = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length && !x.closest('[hidden]'));
      if (el) return el;
    }
    return null;
  };
  return new Promise((ok) => {
    const t0 = performance.now();
    const tentar = () => {
      if (estado !== s) return ok(null);
      const el = achar();
      // a página entra com uma animação curta (e abrir a montagem pode rolar a página): espera assentar antes de medir
      if (el) return setTimeout(() => esperarParada().then(() => ok(el)), 120);
      if (performance.now() - t0 > 4000) return ok(null);
      requestAnimationFrame(tentar);
    };
    tentar();
  });
}

/** Espera a página parar de rolar (a posição igual em duas leituras seguidas), por até 1 s. */
function esperarParada() {
  return new Promise((ok) => {
    const t0 = performance.now();
    let y = window.scrollY;
    const ver = () => {
      if (window.scrollY === y || performance.now() - t0 > 1000) return ok();
      y = window.scrollY;
      setTimeout(ver, 80);
    };
    setTimeout(ver, 80);
  });
}

function desenharBalao(p, el) {
  const s = estado;
  const reais = s.passos.filter((x) => !x.final);
  const k = reais.indexOf(p);
  const b = s.balao;
  b.classList.toggle('final', !!p.final);
  b.querySelector('#tour-passo').textContent = p.final ? '' : `${k + 1} de ${reais.length}`;
  const pontos = b.querySelector('.tour-pontos');
  pontos.innerHTML = p.final ? '' : reais.map((_, j) => `<i class="${j === k ? 'on' : j < k ? 'feito' : ''}"></i>`).join('');
  const botoes = b.querySelector('.tour-botoes');
  if (p.final) {
    const temAtual = !!s.ctx.N.lerJSON(s.ctx.N.CHAVES.atual, null);
    b.querySelector('#tour-tit').textContent = temAtual ? 'Veja a prova por dentro' : 'Pronto para testar?';
    b.querySelector('#tour-txt').textContent = temAtual
      ? 'Você tem um simulado em andamento. O tour mostra a prova nele, sem mexer nas suas respostas.'
      : 'Um simulado curto, de 5 questões, para ver a prova por dentro. O tour continua lá.';
    botoes.innerHTML = `<button type="button" class="btn btn-sec" data-t="fim">Agora não</button>
      <button type="button" class="btn" data-t="prova">${temAtual ? 'Ver a prova' : 'Testar com 5 questões'}</button>`;
    botoes.querySelector('[data-t="fim"]').addEventListener('click', () => encerrar());
    botoes.querySelector('[data-t="prova"]').addEventListener('click', () => irParaProva(temAtual));
  } else {
    const val = (v) => (typeof v === 'function' ? v(el) : v);
    b.querySelector('#tour-tit').textContent = val(p.titulo);
    b.querySelector('#tour-txt').textContent = val(p.texto);
    const ultimo = s.i === s.passos.length - 1;
    botoes.innerHTML = `${s.i > 0 ? '<button type="button" class="btn btn-sec" data-t="voltar">Voltar</button>' : ''}
      <button type="button" class="btn" data-t="prox">${ultimo ? 'Concluir' : 'Próximo'}</button>`;
    const v = botoes.querySelector('[data-t="voltar"]');
    if (v) v.addEventListener('click', () => irPara(s.i - 1, -1));
    botoes.querySelector('[data-t="prox"]').addEventListener('click', () => (ultimo ? encerrar() : avancar()));
  }
}

/** Fim da parte do site: abre a prova (a de 5 questões ou a que já está em andamento) e mostra ela por dentro. */
async function irParaProva(temAtual) {
  const s = estado;
  s.navegando = true;
  s.raiz.classList.add('carregando');
  let ok = true;
  const trocou = mudouRota();
  if (temAtual) ir('prova');
  else ok = await s.ctx.testar(s.materia);
  if (ok) await trocou;
  if (estado !== s) return;
  s.navegando = false;
  if (!ok) return encerrar();
  s.parte = 'prova';
  s.passos = passosProva(s.ctx, !temAtual);
  irPara(0);
}

/**
 * Rola a página para o alvo e o balão ficarem inteiros à vista (no celular, o alvo acima da folha).
 * Devolve true se começou uma rolagem suave (o balão espera ela terminar para aparecer).
 */
function rolarAte(el) {
  const b = el.getBoundingClientRect();
  const topo = alturaFixaNoTopo(el);
  const H = window.innerHeight;
  const t = b.top - FOLGA; // o alvo com a folga do destaque
  const f = b.bottom + FOLGA;
  const bh = estado.balao.offsetHeight + (celular() ? 12 : RESPIRO); // o balão e o espaço em volta dele
  const aVista = celular() ? t >= topo && f <= H - bh : (t >= topo && H - f >= bh) || (t - topo >= bh && f <= H);
  if (aVista) return false;
  // centraliza o alvo com o balão embaixo; se não couber, mostra o começo do alvo
  const area = H - topo - bh;
  const y = f - t <= area ? t - topo - (area - (f - t)) / 2 : t - topo - 12;
  const destino = Math.max(0, Math.min(window.scrollY + y, document.documentElement.scrollHeight - H));
  if (Math.abs(destino - window.scrollY) < 2) return false; // a página não rola mais que isso
  window.scrollTo({ top: destino, behavior: MOVIMENTO ? 'smooth' : 'instant' });
  return MOVIMENTO; // rolagem instantânea: o posicionar logo depois já acerta
}

/** Quanto do alto da tela fica coberto por barras presas (cabeçalho, barra da prova), sem contar o próprio alvo. */
function alturaFixaNoTopo(el) {
  let h = 0;
  for (const sel of ['.site-header', '#barra']) {
    const x = document.querySelector(sel);
    if (!x || x.contains(el)) continue;
    const pos = getComputedStyle(x).position;
    if (pos === 'sticky' || pos === 'fixed') {
      const r = x.getBoundingClientRect();
      if (r.top <= 1) h = Math.max(h, r.bottom);
    }
  }
  return h;
}

function celular() {
  return window.matchMedia('(max-width: 600px)').matches;
}

/** Põe o destaque, os blocos e o balão no lugar (chamado a cada quadro enquanto o tour está aberto). */
function posicionar(forcar = false) {
  const s = estado;
  if (!s || !s.balao) return;
  const p = s.passos[s.i];
  const W = window.innerWidth;
  const H = window.innerHeight;
  let r = null;
  if (s.el && !s.carregando) {
    if (!s.el.isConnected) {
      // a página redesenhou o alvo (outra aba, troca de modo...): procura de novo
      s.el = null;
      irPara(s.i, 1);
      return;
    }
    const b = s.el.getBoundingClientRect();
    r = { x: b.left - FOLGA, y: b.top - FOLGA, w: b.width + FOLGA * 2, h: b.height + FOLGA * 2 };
    // o alvo mudou de lugar na página (uma figura acabou de carregar acima dele): rola de novo, se saiu da vista.
    // Rolar a página não muda esta posição, então quem rolou por conta própria não é puxado de volta.
    const yPagina = b.top + window.scrollY;
    if (s.yPagina != null && Math.abs(yPagina - s.yPagina) > 4 && rolarAte(s.el)) esperarRolagem();
    s.yPagina = yPagina;
  }
  const chave = r ? `${r.x.toFixed(1)},${r.y.toFixed(1)},${r.w.toFixed(1)},${r.h.toFixed(1)},${W},${H}` : `-,${W},${H},${s.i}`;
  if (!forcar && chave === s.ultimaChave) return;
  s.ultimaChave = chave;

  const f = s.foco;
  f.classList.toggle('sem-alvo', !r);
  if (r) {
    f.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
    const [cima, baixo, esq, dir] = s.blocos;
    cima.style.cssText = `left:0;top:0;width:${W}px;height:${Math.max(0, r.y)}px`;
    baixo.style.cssText = `left:0;top:${r.y + r.h}px;width:${W}px;height:${Math.max(0, H - r.y - r.h)}px`;
    esq.style.cssText = `left:0;top:${r.y}px;width:${Math.max(0, r.x)}px;height:${r.h}px`;
    dir.style.cssText = `left:${r.x + r.w}px;top:${r.y}px;width:${Math.max(0, W - r.x - r.w)}px;height:${r.h}px`;
    s.tampa.style.cssText = p && p.interativo ? 'display:none' : `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
  } else {
    f.style.cssText = '';
    s.blocos.forEach((x, k) => (x.style.cssText = k === 0 ? `left:0;top:0;width:${W}px;height:${H}px` : 'display:none'));
    s.tampa.style.cssText = 'display:none';
  }

  // balão: no celular, preso embaixo (o CSS cuida); no computador, abaixo ou acima do alvo
  const b = s.balao;
  if (celular()) {
    b.style.left = '';
    b.style.top = '';
    return;
  }
  const bw = b.offsetWidth;
  const bh = b.offsetHeight;
  let x, y;
  if (!r) {
    x = (W - bw) / 2;
    y = (H - bh) / 2;
  } else {
    // acima do alvo, o balão não cobre o cabeçalho preso no alto
    if (H - (r.y + r.h) >= bh + RESPIRO) y = r.y + r.h + 12;
    else if (r.y - alturaFixaNoTopo(s.el) >= bh + RESPIRO) y = r.y - bh - 12;
    else y = H - bh - 16; // alvo grande: o balão fica no canto de baixo, por cima
    x = r.x + r.w / 2 - bw / 2;
  }
  x = Math.min(Math.max(16, x), W - bw - 16);
  y = Math.min(Math.max(16, y), H - bh - 16);
  b.style.left = `${Math.round(x)}px`;
  b.style.top = `${Math.round(y)}px`;
}

/** Tab e Shift+Tab ficam entre o balão e o que está em destaque (nos passos em que dá para mexer). */
function prenderFoco(ev) {
  const s = estado;
  const p = s.passos[s.i];
  const dentro = [...s.balao.querySelectorAll('button')];
  if (p && p.interativo && s.el) dentro.unshift(...s.el.querySelectorAll('button, input, select, [tabindex="0"]'));
  const focaveis = dentro.filter((x) => !x.disabled && x.getClientRects().length);
  if (!focaveis.length) return;
  const k = focaveis.indexOf(document.activeElement);
  if (k === -1 || (ev.shiftKey && k === 0) || (!ev.shiftKey && k === focaveis.length - 1)) {
    ev.preventDefault();
    focaveis[ev.shiftKey ? focaveis.length - 1 : 0].focus();
  }
}
