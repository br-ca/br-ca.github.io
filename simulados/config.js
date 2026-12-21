window.SIMULADOS_CONFIG = {
  siteUrl: 'https://br-ca.github.io/',
  appUrl: 'https://br-ca.github.io/simulados/',
  supabase: {
    url: '',
    anonKey: '',
    login: false,
  },
  google: {
    clientId: '702394859341-at97rp2d8qss774vs57i83n9n17hshrl.apps.googleusercontent.com',
  },
  planilha: {
    url: 'https://script.google.com/macros/s/AKfycbwz8ZU_xh3l_KsjOfxpdtajdWubiUMBzEy04eSHrluyKLcperKo5Iu5BTkjFcvorhIH/exec',
  },
  reportes: {
    googleForm: 'https://docs.google.com/forms/d/e/1FAIpQLSeo2tBpzxBN56yHMPSK-Aruqf0qCl6R4TjeJQuhGNKPD3yk6A/viewform',
    campos: { questao: '199491194', tipo: '176574159', item: '1729805564', mensagem: '375711826', versao: '206768865' },
  },
  contato: {
    formulario: 'https://forms.gle/LbgXrqwTUuxQDtax8',
    formularioCompleto: 'https://docs.google.com/forms/d/e/1FAIpQLSdlUdFy68vOCS6FV7zXyf8t7cnsQC-iOR3dF98hAQFXYpo5Bg/viewform',
    campos: { assunto: '184656644', mensagem: '121642832', email: '1126658851' },
    assuntoProblema: 'Outro',
  },
  pix: {
    chave: 'ebdadc77-80bb-42c3-9bca-b6912e2e5e8b',
    nome: '',
    cidade: '',
    descricao: 'Simulados ANPEC',
  },
  minutosPorQuestao: 9,
  questoesPadrao: 10,
  referencia: {
    edicao: 2027,
    candidatos: null, // nº de candidatos nas provas objetivas; com um número aqui, aparece a posição (ex.: ~350ª de 2.900)
    provisorio: false, // true = parâmetros de outra edição usados no lugar dos da edição de referência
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