// Tela "O que mudou": as versões do site, da mais recente para a mais antiga. Só é baixado quando alguém abre a
// tela (no fim da página inicial ou na folha de ajuda).
//
// Numeração: cada atualização publicada ganha o número seguinte (2.7 → 2.8); o primeiro número só muda nos
// saltos grandes (3.0). correcao: true marca as atualizações só de correções. Ao publicar, acrescente a
// entrada no alto e troque VERSAO_NUM no app.js. Texto simples: tudo é escapado antes de aparecer.

export const NOVIDADES = [
  {
    versao: '2.7',
    data: '2026-12-17',
    titulo: 'Sugestões, novidades e um caminho mais claro',
    itens: [
      'Mande uma sugestão ou conte um problema direto pelo site. Deixe um e-mail, se quiser saber quando for resolvido.',
      'Esta tela, com o que mudou em cada versão.',
      'A montagem do simulado leva você pelos temas, anos e tipo de questão. Começar já continua ao lado, para quem tem pressa.',
      'Tour atualizado, com as Dicas, a busca, a conta Google e o desafio entre amigos.',
    ],
  },
  {
    versao: '2.6',
    data: '2026-12-17',
    correcao: true,
    titulo: 'Segurança e acessibilidade',
    itens: [
      'O acesso ao Google Drive fica só na aba aberta e some quando você a fecha.',
      'O site só carrega código dos pacotes que usa e não abre dentro de páginas de outros sites.',
      'O botão de pausar tem nome para leitores de tela, e os filtros da correção cabem na tela do celular.',
      'Arquivos grandes demais são recusados na importação, antes de travar a página.',
    ],
  },
  {
    versao: '2.5',
    data: '2026-12-17',
    correcao: true,
    titulo: 'Correções no placar e no backup',
    itens: [
      'O placar do desafio junta a mesma tentativa enviada de aparelhos diferentes: você não aparece duas vezes.',
      'Um backup importado com a conta Google ligada não é mais apagado na sincronização.',
      'A tabela "Questão a questão" do desafio volta a ter uma coluna por pessoa.',
      'O aviso de backup não aparece para quem entrou com Google.',
    ],
  },
  {
    versao: '2.4',
    data: '2026-12-17',
    titulo: 'Placar online dos desafios',
    itens: [
      'A nota de quem termina o desafio aparece sozinha no placar, sem ninguém precisar devolver o link.',
      'As médias da comunidade voltaram, agora numa planilha do Google.',
      'Formulário de contato na Política de Privacidade e nos Termos de Uso.',
    ],
  },
  {
    versao: '2.3',
    data: '2026-12-17',
    titulo: 'Entrar com Google',
    itens: ['Opcional: o histórico e a Revisão vão para uma pasta do app no seu Google Drive e aparecem em qualquer aparelho.'],
  },
  {
    versao: '2.2',
    data: '2026-12-17',
    titulo: 'Início mais enxuto',
    itens: [
      'Dicas no alto da página inicial.',
      'A Revisão não trava mais ao abrir, e a página inicial ficou mais enxuta no celular.',
      'Menu Exportar e lembrete de backup.',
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
    corpo: `<p class="nv-intro">Você está na versão <strong>${N.esc(versao)}</strong>. Cada atualização ganha o número seguinte, e o
        primeiro número muda nos saltos grandes. A mais nova fica no alto; o lançamento, a 1.0, no fim.</p>
      <ol class="nv-lista">${itens}</ol>
      <div class="nv-pe"><p>Viu algo errado ou tem uma ideia?</p>
        <button type="button" class="btn btn-sec btn-peq" data-nv-sugerir>Sugestão ou problema</button></div>`,
  });
  m.el.querySelector('.modal').classList.add('modal-novidades');
  m.el.querySelector('[data-nv-sugerir]').addEventListener('click', () => ctx.sugerir());
  m.el.querySelector('.modal-fechar').focus();
}
