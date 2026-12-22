export function abrir(ctx) {
  const { N, C, N_PADRAO, MIN_POR_Q, abrirModal } = ctx;
  const rota = document.body.dataset.rota || 'inicio';
  const aqui = { inicio: 'simule', prova: 'prova', resultado: 'prova', caderno: 'caderno', desempenho: 'desempenho', historico: 'desempenho' }[rota];
  const fim = C.INTERVALOS[C.INTERVALOS.length - 1];
  const blocos = [
    ['simule', 'Simule do seu jeito', `<p>Escolha a prova e siga os passos: os <strong>temas</strong> (e subtemas) que você
      quer treinar, de quais <strong>anos</strong>, o <strong>tipo de questão</strong> e o tempo. Com pressa?
      <strong>Começar já</strong> usa o que estiver escolhido (de início, o padrão da ANPEC: ${N_PADRAO} questões,
      ${MIN_POR_Q} min cada). Ou faça a <strong>prova completa</strong> de um ano, na ordem original, ou
      <strong>busque um assunto</strong> em todas as provas. O sorteio começa pelas questões que você ainda não fez.</p>`],
    ['prova', 'Na prova', `<p>Marque <strong>V</strong> ou <strong>F</strong> em cada item; clique de novo para deixar em branco.
      Nas numéricas, responda de 00 a 99. Na ANPEC, cada item errado anula um certo, e em branco vale zero.</p>
      <p>Pause quando quiser; se você sair da página por mais de ${N.LIMITE_FORA_MS / 60000} minutos, o simulado pausa sozinho.
      Clique no relógio para esconder os números. <strong>Em dúvida</strong> marca uma questão para você voltar a ela antes de
      entregar; a bandeira ao lado do V e do F marca só um item, e a correção mostra se o seu palpite nesses itens compensou. Prefere o papel? Imprima a prova com folha de respostas. Para trocar de aparelho no meio da prova, use
      <strong>Continuar em outro aparelho</strong>: um QR Code leva as respostas e o tempo que resta.</p>
      <div class="ajuda-teclas">
        <p class="ajuda-teclas-tit">Atalhos no teclado</p>
        <dl class="ajuda-atalhos">
          <div><dt><kbd>V</kbd> <kbd>F</kbd></dt><dd>marcam o item</dd></div>
          <div><dt><kbd>D</kbd></dt><dd>item em dúvida</dd></div>
          <div><dt><kbd>0</kbd>–<kbd>4</kbd></dt><dd>escolhem o item</dd></div>
          <div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>trocam de questão</dd></div>
        </dl>
        <label class="opcao"><input type="checkbox" id="ajuda-usar-atalhos" ${ctx.atalhos.ligados ? 'checked' : ''}> Usar estes atalhos</label>
        <p class="nota">Desligue se eles atrapalharem o seu comando de voz ou leitor de tela.</p>
      </div>`],
    ['caderno', 'Revisão automática', `<p>Todo item que você erra (ou acerta em dúvida) entra na <strong>Revisão</strong> e volta
      ${C.INTERVALOS.slice(0, -1).join(', ')} e ${fim} dias depois. Você refaz só esses itens; os outros aparecem já respondidos.
      Acertou, o intervalo cresce; errou, o item volta no dia seguinte.
      Na correção, <strong>Guardar para revisão</strong> guarda qualquer outra, com o motivo e uma anotação.</p>`],
    ['desempenho', 'Desempenho e backup', `<p>Sua nota a cada simulado, os temas com mais erros e uma posição estimada entre os
      candidatos. ${ctx.google
        ? 'Sem entrar, o histórico e a Revisão ficam só neste navegador. Com a <strong>conta Google</strong> (opcional), eles vão para uma pasta do app no seu Drive e aparecem em outro aparelho.'
        : 'Sem login, o histórico e a Revisão ficam só neste navegador.'}
      Use <strong>Exportar tudo</strong> de vez em quando e <strong>Importar arquivos</strong> para recuperar.</p>`],
    ['desafio', 'Desafio entre amigos', `<p>Na correção, <strong>Desafiar amigos</strong> manda as mesmas questões, na mesma ordem e
      com o mesmo tempo, por link ou QR Code. As notas aparecem no placar sozinhas, assim que cada pessoa termina, com o que
      cada um marcou em cada item.</p>`],
    ['acessibilidade', 'Acessibilidade', `<p>O site foi feito para funcionar com <strong>teclado</strong> e <strong>leitor de tela</strong>: cada
      questão é um título, as fórmulas são lidas como matemática e as figuras têm descrição. O texto cresce com o zoom do
      navegador, e o tema escuro fica no alto da página.</p>
      <p>Precisa de mais tempo? Ao montar, escolha <strong>Sem limite (modo estudo)</strong>, ou pause quando quiser.
      Se algo dificultar o seu uso, conte para a gente logo abaixo.</p>`],
  ];
  const m = abrirModal({
    titulo: 'Como funciona',
    corpo: `<div class="ajuda">${blocos
      .map(([id, t, txt]) => `<section class="ajuda-bloco ajuda-${id}${id === aqui ? ' aqui' : ''}"><h3>${t}${id === aqui ? ' <span class="ajuda-aqui">nesta página</span>' : ''}</h3>${txt}</section>`)
      .join('')}<section class="ajuda-bloco"><h3>Sugestões e problemas</h3><p>Viu algo errado ou tem uma ideia? Escreva para a gente,
        e deixe um e-mail se quiser saber quando for resolvido. Você está na versão ${N.esc(ctx.versao)}.</p>
        <div class="sobre-acoes ajuda-contato"><button type="button" class="btn btn-sec btn-peq" data-sugestao>Sugestão ou problema</button>
        <button type="button" class="btn btn-sec btn-peq" data-novidades>O que mudou</button></div></section></div>`,
    acoes: [
      { rotulo: 'Fazer o tour', fn: () => ctx.iniciarTour(rota === 'prova' ? 'prova' : 'site') },
      { rotulo: 'Entendi', primario: true },
    ],
  });
  m.el.querySelector('.modal').classList.add('modal-ajuda');
  ctx.ligarSobreSite(m.el);
  m.el.querySelector('#ajuda-usar-atalhos').addEventListener('change', (ev) => ctx.atalhos.mudar(ev.target.checked));
  const alvo = m.el.querySelector('.ajuda-bloco.aqui');
  if (alvo && alvo.previousElementSibling) alvo.scrollIntoView({ block: 'nearest' });
}
