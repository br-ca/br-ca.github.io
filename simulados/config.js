// Configuração dos Simulados ANPEC. Este arquivo é público (vai para o GitHub Pages junto com o site):
// coloque aqui apenas dados que podem ser vistos por qualquer pessoa.
window.SIMULADOS_CONFIG = {
  siteUrl: 'https://br-ca.github.io/',
  // endereço exibido no PDF e na imagem para o Instagram
  appUrl: 'https://br-ca.github.io/simulados/',

  // Supabase (opcional): médias da comunidade e, com login: true, login por e-mail e sincronização do
  // histórico. Em Project Settings → API copie a "Project URL" e a chave pública (anon / publishable).
  // Nunca use a chave service_role aqui. Vazio = tudo funciona só no navegador.
  supabase: {
    // desligado: as médias e o placar vêm da planilha do Google e o login, do Google. Projeto pausado.
    url: '',
    anonKey: '',
    // login por e-mail: só ligue depois de configurar um SMTP próprio no Supabase (veja o README);
    // com o e-mail embutido, o limite é de poucos envios por hora e o código não vem no e-mail
    login: false,
  },

  // Login opcional com Google: os simulados e a Revisão vão para uma pasta oculta do app no Google Drive
  // da própria pessoa (escopo drive.appdata; o site não vê nenhum outro arquivo). Não há servidor nem segredo:
  // cole aqui o "ID do cliente" OAuth do tipo "Aplicativo da Web" (Google Cloud Console → APIs e serviços →
  // Credenciais), com origem autorizada https://br-ca.github.io. Ele é público. Vazio = sem login.
  // Com o ID preenchido, o login com Google substitui o login por e-mail do Supabase.
  google: {
    clientId: '702394859341-at97rp2d8qss774vs57i83n9n17hshrl.apps.googleusercontent.com',
  },

  // Planilha do Google (Apps Script, veja a pasta apps-script do projeto): placar online dos desafios entre
  // amigos e médias da comunidade. Cole aqui o endereço do App da Web, o que termina em /exec. Com ele, as médias
  // vêm da planilha (e não do Supabase). Vazio = desafios só pelo link e médias pelo Supabase.
  planilha: {
    url: 'https://script.google.com/macros/s/AKfycbwz8ZU_xh3l_KsjOfxpdtajdWubiUMBzEy04eSHrluyKLcperKo5Iu5BTkjFcvorhIH/exec',
  },

  // "Reportar erro": envia para um Google Form (as respostas caem numa planilha sua). Com o formulário
  // configurado ele tem prioridade; vazio, o reporte vai para a tabela reportes do Supabase.
  // url: link do formulário (o "viewform" serve); campos: o número "entry.NNN" de cada pergunta
  // (veja o README). Vazio = o reporte é copiado para a pessoa colar numa mensagem.
  reportes: {
    googleForm: 'https://docs.google.com/forms/d/e/1FAIpQLSeo2tBpzxBN56yHMPSK-Aruqf0qCl6R4TjeJQuhGNKPD3yk6A/viewform',
    campos: { questao: '199491194', tipo: '176574159', item: '1729805564', mensagem: '375711826', versao: '206768865' },
  },

  // Contato para pedidos sobre dados pessoais (LGPD) e dúvidas: o link de um formulário do Google.
  // Aparece na Política de Privacidade e nos Termos de Uso.
  // A janela "Sugestão ou problema" grava na planilha (planilha.url). Se a planilha não responder, ela oferece
  // este formulário já preenchido: formularioCompleto é o endereço longo (.../viewform) e campos são os números
  // "entry.NNN" de cada pergunta. assuntoProblema: a opção do Assunto usada para problemas.
  contato: {
    formulario: 'https://forms.gle/LbgXrqwTUuxQDtax8',
    formularioCompleto: 'https://docs.google.com/forms/d/e/1FAIpQLSdlUdFy68vOCS6FV7zXyf8t7cnsQC-iOR3dF98hAQFXYpo5Bg/viewform',
    campos: { assunto: '184656644', mensagem: '121642832', email: '1126658851' },
    assuntoProblema: 'Outro',
  },

  // Pix para contribuições voluntárias. Com a chave vazia, a faixa de apoio some das páginas e a página
  // "Apoiar" avisa que o Pix não foi configurado.
  // nome: até 25 caracteres; cidade: até 15 (sem acentos, como no cadastro da chave). Os dois são opcionais:
  // o app do banco mostra ao pagador o nome cadastrado na chave antes de confirmar.
  pix: {
    chave: 'ebdadc77-80bb-42c3-9bca-b6912e2e5e8b',
    nome: '',
    cidade: '',
    descricao: 'Simulados ANPEC',
  },

  // Tempo oficial: 1h20 de prova + 10 min para o cartão de respostas = 90 min por prova de 10 questões.
  minutosPorQuestao: 9,
  questoesPadrao: 10,

  // Edição de referência para a posição estimada: EP = (RP − média) / desvio-padrão de cada prova.
  // Escala de 10 pontos por prova (desde 2024), a mesma do resultado do simulado.
  referencia: {
    edicao: 2027,
    candidatos: null, // nº de candidatos nas provas objetivas; com um número aqui, aparece a posição (ex.: ~350ª de 2.900)
    provisorio: false, // true = parâmetros de outra edição usados no lugar dos da edição de referência
    // texto exibido junto da estimativa; troque ao atualizar os parâmetros
    fonte: 'Exame ANPEC 2027, médias e desvios-padrão divulgados pelo @anpecsimples (não oficiais).',
    provas: {
      MICRO: { media: 1.35, dp: 1.39 },
      MACRO: { media: 1.6, dp: 1.94 },
      MAT: { media: 0.47, dp: 1.33 },
      EST: { media: 0.41, dp: 1.36 },
      EB: { media: 1.34, dp: 1.51 },
    },
  },
};
