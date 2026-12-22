export const NOVIDADES = [
  {
    versao: '2.5',
    data: '2026-12-22',
    titulo: 'Acessibilidade, segurança e gráficos que rolam',
    itens: [
      'Desafio: o placar mostra a hora da última busca, tem "Atualizar agora" e não mistura mais duas pessoas na mesma conta Google.',
      'Melhor com teclado e leitor de tela: questões viram títulos, as respostas são anunciadas e as 29 figuras têm descrição.',
      'Números maiores nos gráficos do celular e atalhos de teclado que dá para desligar em Ajuda.',
      'Desempenho: com muitas semanas, acerto, questões e horas rolam para o lado, como a nota, e vão até 3 anos atrás.',
      'Placar dos desafios: ninguém mais consegue mudar o resultado de outra pessoa.',
      'Fórmulas: biblioteca atualizada e limites para textos importados.',
      'Avisos com texto vindo de links não aparecem mais no site.',
    ],
  },
  {
    versao: '2.4',
    data: '2026-12-21',
    titulo: 'Gráficos por semana, celular deitado e telas mais limpas',
    itens: [
      'Desempenho: acerto, questões e horas por semana. Toque num ponto ou barra para ver o detalhe.',
      'Celular deitado: abas na lateral e telas que rolam menos.',
      'Fórmulas em LaTeX nas anotações, nos relatos de erro e nas sugestões, com prévia enquanto você digita.',
      'Tela inicial, resultado, Revisão e janelas redesenhados. Apoiar, desafio e busca mais limpos.',
      'Correções: o símbolo da questão 12 de Microeconomia (2003) e alvos de toque maiores no celular.',
    ],
  },
  {
    versao: '2.3',
    data: '2026-12-20',
    titulo: 'Página inicial mais compacta no celular',
    itens: [
      'No celular, a escolha da prova e os botões já aparecem na primeira tela.',
      'Dicas numa linha só, menu de baixo mais baixo e tour na primeira visita.',
      'O novo simulado já vem com "Só questões inéditas para você" marcado.',
      'Mais espaço para a questão no celular e textos pequenos mais fáceis de ler.',
    ],
  },
  {
    versao: '2.2',
    data: '2026-12-17',
    titulo: 'Entrar com Google, placar online e sugestões',
    itens: [
      'Entrar com Google (opcional): histórico e Revisão no seu Drive, em qualquer aparelho.',
      'A nota de quem termina o desafio aparece sozinha no placar. As médias da comunidade voltaram.',
      'Sugestão ou problema direto pelo site.',
      'A montagem do simulado vai por passos (temas, anos, tipo de questão); Começar já continua ao lado.',
      'Dicas na página inicial, tour atualizado e esta tela. Correções no placar e no backup, e mais segurança.',
    ],
  },
  {
    versao: '2.1',
    data: '2026-12-16',
    titulo: 'Dicas',
    itens: [
      'Dicas em telas rápidas: o que cai em cada prova, as datas do exame e os livros do edital.',
      'Política de Privacidade e Termos de Uso.',
      'Endereços sem "#" para Simulados, Revisão, Desempenho, Busca e Apoiar.',
      'Estatística 2006, questão 3: os itens voltaram à ordem certa.',
    ],
  },
  {
    versao: '2.0',
    data: '2026-12-15',
    titulo: 'Desafio entre amigos e classificação pelo edital',
    itens: [
      'Desafio entre amigos: as mesmas questões para todos, por link ou QR Code, com placar e o que cada um marcou.',
      'Questões classificadas pelos conteúdos do edital da ANPEC, com subtemas.',
      'Revisão item a item: você refaz só os itens que errou.',
      'Dúvida em cada item V/F e o quadro "Itens em dúvida" na correção.',
      'Cartão-resposta, tempo por questão e busca em todas as provas.',
    ],
  },
  {
    versao: '1.3',
    data: '2026-12-07',
    titulo: 'Tour guiado e outro aparelho',
    itens: [
      'Tour guiado pelo site.',
      'Continuar a prova em outro aparelho, por QR Code.',
      'A prova de um ano diz quais questões a ANPEC anulou.',
      'O Caderno de Erros passou a se chamar Revisão.',
    ],
  },
  {
    versao: '1.2',
    data: '2026-12-06',
    correcao: true,
    titulo: 'Segurança',
    itens: ['Arquivos de backup são conferidos antes de entrar no seu histórico.'],
  },
  {
    versao: '1.1',
    data: '2026-12-04',
    titulo: 'Modo foco e Desempenho',
    itens: ['Modo foco na prova, a página Desempenho e visual de app no celular.', 'O simulado em andamento fica em destaque na página inicial.'],
  },
  {
    versao: '1.0',
    data: '2026-12-03',
    titulo: 'Lançamento',
    itens: [
      '2.427 questões reais da ANPEC, com correção pelas regras oficiais.',
      'Caderno de Erros com revisão espaçada.',
      'Médias da comunidade em cada questão e aviso de erro em qualquer uma delas.',
    ],
  },
];
const fmtData = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const tipoDe = (n) => (n.versao === '1.0' ? 'lancamento' : /\.0$/.test(n.versao) ? 'grande' : n.correcao ? 'correcao' : 'novidade');
const ROTULO = { lancamento: 'Lançamento', grande: 'Grande atualização', novidade: 'Novidades', correcao: 'Correções' };
export function abrir(ctx) {
  const { N, abrirModal, versao } = ctx;
  const itens = NOVIDADES.map((n) => {
    const tipo = tipoDe(n);
    const atual = n.versao === versao;
    return `<li class="nv nv-${tipo}${atual ? ' nv-atual' : ''}">
      <span class="nv-num" aria-hidden="true">${N.esc(n.versao)}</span>
      <div class="nv-corpo">
        <p class="nv-meta"><span class="sr-only">Versão ${N.esc(n.versao)}, </span><time datetime="${N.esc(n.data)}">${N.esc(fmtData(n.data))}</time>
          <span class="nv-tipo">${atual ? 'Versão atual' : ROTULO[tipo]}</span></p>
        <h3 class="nv-tit">${N.esc(n.titulo)}</h3>
        <ul>${n.itens.map((t) => `<li>${N.esc(t)}</li>`).join('')}</ul>
      </div>
    </li>`;
  }).join('');
  const m = abrirModal({
    titulo: 'O que mudou',
    corpo: `<p class="nv-intro">Você está na versão <strong>${N.esc(versao)}</strong>. Cada dia com atualização ganha o número seguinte,
        e o primeiro número muda nos saltos grandes. A mais nova fica no alto; o lançamento, a 1.0, no fim.</p>
      <ol class="nv-lista">${itens}</ol>
      <div class="nv-pe"><p>Viu algo errado ou tem uma ideia?</p>
        <button type="button" class="btn btn-sec btn-peq" data-nv-sugerir>Sugestão ou problema</button></div>`,
  });
  m.el.querySelector('.modal').classList.add('modal-novidades');
  m.el.querySelector('[data-nv-sugerir]').addEventListener('click', () => ctx.sugerir());
  m.el.querySelector('.modal-fechar').focus();
}
