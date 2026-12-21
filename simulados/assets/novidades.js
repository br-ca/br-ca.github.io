// Tela "O que mudou": as versões do site, da mais recente para a mais antiga. Só é baixado quando alguém abre a
// tela (no fim da página inicial ou na folha de ajuda).
//
// Numeração: um número por dia com atualização publicada (2.2 → 2.3); tudo o que sai no mesmo dia entra na
// mesma versão. O primeiro número só muda nos saltos grandes (3.0). correcao: true marca as versões só de
// correções. Num dia novo, acrescente a entrada no alto e troque VERSAO_NUM no app.js; no mesmo dia, só
// acrescente itens à entrada do alto. Texto simples: tudo é escapado antes de aparecer.

export const NOVIDADES = [
  {
    versao: '2.4',
    data: '2026-12-21',
    titulo: 'Redesenho da tela inicial, gráficos, revisão e modais',
    itens: [
      'A tela inicial deixa todo o montador de simulado acima da dobra: faixa de apoio recolhida por padrão, tour sob demanda, padrão ANPEC (10 questões · 1h30) visível, "Fiz no papel" como link discreto e aviso de backup local.',
      'Na tela de resultado, as ações principais ficam logo acima do placar, com ponte direta para a Revisão automática, selo "Parcial" quando há muitos itens em branco e detalhe das numéricas em branco.',
      'Gráficos mais legíveis: Evolução com datas diferenciadas no mesmo dia e rótulo direto no último ponto, RQ com eixo Y (+1, 0, −1) e curva normal sem sobreposição.',
      'Na Revisão, botão "Antecipar próximas revisões" quando tudo está em dia e explicação sempre visível do modo selecionado. Em Desempenho, tempos curtos aparecem como "< 1 min" e matérias sem histórico têm atalho "Simular".',
      'Na prova, o cabeçalho diferencia "Questão em dúvida" e a bandeira por item ganhou mais contraste e área de toque. Na Ajuda, os atalhos de teclado estão em grade visual.',
      'Modais migrados para <dialog> nativo, menu de exportação em popover ancorado, abertura da prova garantida no topo, barra inferior mobile com 48 px e botão Próximo do tour corrigido.',
      'Ajustes: o gráfico de nota mostra todos os simulados e rola para ver os antigos, sem encolher. O texto "Padrão ANPEC" saiu da escolha da prova. Quem está com a conta Google não vê mais o aviso de backup na página inicial.',
      'Revisão geral: a questão 12 de Microeconomia (2003) mostra o símbolo do jogo no lugar de um código em vermelho, e no celular o logo, o rodapé e as abas do gráfico ficaram mais fáceis de tocar. O menu de exportar ganhou foco visível no teclado.',
      'Em Desempenho, os gráficos de acerto, questões e horas agora são por semana (de segunda a domingo): "sem 1", "sem 2"… com o mês marcado onde ele começa. A nota continua por simulado.',
      'Toque (ou passe o mouse) num ponto ou numa barra do gráfico para ver o detalhe: a prova, a nota, as questões e as horas. No eixo, cada dia aparece uma vez só, e uma faixa cinza junta os simulados do mesmo dia.',
      'Celular deitado: as abas passam para a lateral direita, ao alcance do polegar. A tela inicial ganha um painel com o Começar já ao lado, e na prova o relógio, o Entregar e as questões ficam numa coluna ao lado do texto, sem tomar a altura da tela.',
    ],
  },
  {
    versao: '2.3',
    data: '2026-12-20',
    titulo: 'Página inicial mais compacta no celular',
    itens: [
      'No celular, a escolha da prova e os botões Começar já e Próximo aparecem logo na primeira tela, sem rolar.',
      'As Dicas ficam numa linha só, e as provas em duas colunas.',
      'O menu de baixo ficou mais baixo, e sobra mais tela para o conteúdo.',
      'Na primeira visita, o tour abre sozinho. O nome do site no alto ficou menor e cabe inteiro em celulares estreitos.',
      'No celular, o cabeçalho, o menu de baixo e a escolha da prova ficaram mais baixos.',
      'O novo simulado já vem com "Só questões inéditas para você" marcado. Quem desmarcar continua com a sua escolha.',
      'Acabamento: mais espaço para a questão no celular, em pé e deitado. A Revisão mostra o nome da prova inteiro, e alguns textos pequenos ficaram mais fáceis de ler.',
    ],
  },
  {
    versao: '2.2',
    data: '2026-12-17',
    titulo: 'Entrar com Google, placar online e sugestões',
    itens: [
      'Entrar com Google (opcional): o histórico e a Revisão vão para uma pasta do app no seu Google Drive e aparecem em qualquer aparelho.',
      'A nota de quem termina o desafio aparece sozinha no placar, sem ninguém precisar devolver o link.',
      'As médias da comunidade voltaram, agora numa planilha do Google.',
      'Mande uma sugestão ou conte um problema direto pelo site. Deixe um e-mail, se quiser saber quando for resolvido.',
      'A montagem do simulado leva você pelos temas, anos e tipo de questão. Começar já continua ao lado, para quem tem pressa.',
      'Dicas no alto da página inicial, tour atualizado e esta tela, com o que mudou em cada versão.',
      'Correções: o placar não mostra mais a mesma pessoa duas vezes, e um backup importado com a conta Google ligada não é mais apagado.',
      'Mais segurança e acessibilidade, e Termos de Uso e Política de Privacidade atualizados.',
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

/** Abre a tela. ctx (vem do app): { N, abrirModal, versao, sugerir } */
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
