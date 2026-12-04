// Exportações: imagem para os Stories do Instagram (canvas 1080×1920, formato 9:16), com o
// resultado e uma chamada para a plataforma, e PDF (impressão do relatório: "Salvar como PDF").

const W = 1080;
const H = 1920;
const M = 90;
// Nos Stories o Instagram cobre o topo (perfil, barra de progresso) e a base (campo de
// resposta): textos importantes ficam entre estas duas linhas.
const TOPO_SEGURO = 240;
const BASE_SEGURA = H - 200;
const COR = {
  fundo: '#ffffff',
  fundoCab: '#eef2fc',
  tinta: '#172033',
  tinta2: '#3d4a60',
  mudo: '#5d697e',
  linha: '#dbe1ea',
  destaque: '#2448c8',
  destaqueSuave: 'rgba(36, 72, 200, 0.16)',
  branco: '#ffffff',
};
// a mesma fonte do site; títulos e a nota no peso mais forte
const SANS = '"IBM Plex Sans", "Segoe UI", Roboto, Arial, sans-serif';
const SERIF = SANS;

async function carregarFontes() {
  if (!document.fonts || !document.fonts.load) return;
  try {
    await Promise.all([
      document.fonts.load(`700 200px ${SANS}`),
      document.fonts.load(`700 30px ${SANS}`),
      document.fonts.load(`600 30px ${SANS}`),
      document.fonts.load(`500 30px ${SANS}`),
      document.fonts.load(`400 30px ${SANS}`),
    ]);
  } catch {
    /* segue com as fontes de reserva */
  }
}

function tamanhoDa(fonte) {
  return Number((fonte.match(/(\d+)px/) || [0, 0])[1]);
}

/** Escreve uma linha e reduz a fonte até caber em `max` (0 = sem limite). Devolve a largura. */
function texto(ctx, t, x, y, { fonte, cor = COR.tinta, alinhar = 'left', espacamento = 0, max = W - 2 * M } = {}) {
  let tam = tamanhoDa(fonte);
  const aplicar = () => {
    ctx.font = fonte;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${espacamento}px`;
  };
  aplicar();
  while (max && tam > 14 && ctx.measureText(t).width > max) {
    tam -= 1;
    fonte = fonte.replace(/\d+px/, `${tam}px`);
    aplicar();
  }
  ctx.fillStyle = cor;
  ctx.textAlign = alinhar;
  ctx.fillText(t, x, y);
  const largura = ctx.measureText(t).width;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  return largura;
}

/** Medidas reais do desenho do texto (para encaixar a nota grande sem sobrepor nada). */
function medir(ctx, t, fonte) {
  ctx.font = fonte;
  const m = ctx.measureText(t);
  const tam = tamanhoDa(fonte);
  return {
    largura: m.width,
    esq: m.actualBoundingBoxLeft || 0,
    dir: m.actualBoundingBoxRight || m.width,
    sobe: m.actualBoundingBoxAscent || tam * 0.75,
    desce: m.actualBoundingBoxDescent || tam * 0.2,
  };
}

function retanguloArredondado(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function densidade(x, m, s) {
  return Math.exp(-0.5 * ((x - m) / s) ** 2);
}

/** Curva normal da edição de referência com a área à esquerda do resultado destacada. */
function desenharCurva(ctx, est, rp10, y0, altura) {
  const x0 = M;
  const largura = W - 2 * M;
  const a = Math.max(-10, Math.min(est.media - 3.2 * est.dp, rp10 - 0.5));
  const b = Math.min(10, Math.max(est.media + 3.2 * est.dp, rp10 + 0.5));
  const px = (v) => x0 + ((v - a) / (b - a)) * largura;
  const py = (v) => y0 + altura - densidade(v, est.media, est.dp) * altura;
  const passos = 240;
  const xr = Math.max(a, Math.min(b, rp10));

  // área à esquerda do resultado
  ctx.beginPath();
  ctx.moveTo(px(a), y0 + altura);
  for (let i = 0; i <= passos; i++) {
    const v = a + ((xr - a) * i) / passos;
    ctx.lineTo(px(v), py(v));
  }
  ctx.lineTo(px(xr), y0 + altura);
  ctx.closePath();
  ctx.fillStyle = COR.destaqueSuave;
  ctx.fill();

  // curva
  ctx.beginPath();
  for (let i = 0; i <= passos; i++) {
    const v = a + ((b - a) * i) / passos;
    if (i === 0) ctx.moveTo(px(v), py(v));
    else ctx.lineTo(px(v), py(v));
  }
  ctx.strokeStyle = COR.tinta2;
  ctx.lineWidth = 3;
  ctx.stroke();

  // eixo
  ctx.beginPath();
  ctx.moveTo(x0, y0 + altura);
  ctx.lineTo(x0 + largura, y0 + altura);
  ctx.strokeStyle = COR.linha;
  ctx.lineWidth = 2;
  ctx.stroke();

  // média (rótulo embaixo do eixo)
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(px(est.media), y0 + 10);
  ctx.lineTo(px(est.media), y0 + altura);
  ctx.strokeStyle = COR.mudo;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);
  texto(ctx, 'média', px(est.media), y0 + altura + 40, { fonte: `400 28px ${SANS}`, cor: COR.mudo, alinhar: 'center', max: 0 });

  // marcador do candidato (rótulo em cima)
  ctx.beginPath();
  ctx.moveTo(px(xr), y0 - 6);
  ctx.lineTo(px(xr), y0 + altura);
  ctx.strokeStyle = COR.destaque;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px(xr), y0 - 6, 10, 0, Math.PI * 2);
  ctx.fillStyle = COR.destaque;
  ctx.fill();
  const alinhar = px(xr) > W - M - 80 ? 'right' : px(xr) < M + 80 ? 'left' : 'center';
  texto(ctx, 'você', px(xr), y0 - 32, { fonte: `600 30px ${SANS}`, cor: COR.destaque, alinhar, max: 0 });
}

/**
 * Imagem 1080×1920 para os Stories: resultado do simulado e, embaixo, a chamada para a plataforma.
 * @param {object} d {materia, data, n, rp10, rpTexto, est, pctTexto, posTexto, itensTexto, extraTexto,
 *                    url, provisorio, edicao, chamadaTitulo, chamadaTexto}
 * @returns {Promise<Blob>}
 */
export async function gerarImagemStories(d) {
  await carregarFontes();
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.textBaseline = 'alphabetic';
  const util = W - 2 * M;

  // fundo e cabeçalho (o topo fica livre para o perfil, que o Instagram sobrepõe)
  const yCab = 452;
  ctx.fillStyle = COR.fundo;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = COR.fundoCab;
  ctx.fillRect(0, 0, W, yCab);
  ctx.fillStyle = COR.destaque;
  ctx.fillRect(0, 0, W, 14);
  texto(ctx, 'SIMULADO ANPEC', M, TOPO_SEGURO + 26, { fonte: `700 32px ${SANS}`, cor: COR.destaque, espacamento: 5, max: util - 320 });
  texto(ctx, d.data, W - M, TOPO_SEGURO + 26, { fonte: `500 32px ${SANS}`, cor: COR.mudo, alinhar: 'right', max: 280 });
  texto(ctx, d.materia, M, 364, { fonte: `700 86px ${SERIF}` });
  texto(ctx, `${d.n} questões · correção pelas regras oficiais da ANPEC`, M, 418, { fonte: `400 31px ${SANS}`, cor: COR.mudo });

  // nota: o tamanho se ajusta para a nota e o "/ 10" caberem na largura
  const fDe = `600 70px ${SANS}`;
  const de = medir(ctx, '/ 10', fDe);
  let tam = 210;
  let fNum = `700 ${tam}px ${SERIF}`;
  let num = medir(ctx, d.rpTexto, fNum);
  while (tam > 110 && num.esq + num.dir + 26 + de.largura > util) {
    tam -= 6;
    fNum = `700 ${tam}px ${SERIF}`;
    num = medir(ctx, d.rpTexto, fNum);
  }
  const yNum = yCab + 44 + num.sobe;
  ctx.font = fNum;
  ctx.fillStyle = COR.tinta;
  ctx.textAlign = 'left';
  ctx.fillText(d.rpTexto, M + num.esq, yNum);
  texto(ctx, '/ 10', M + num.esq + num.dir + 26, yNum, { fonte: fDe, cor: COR.mudo, max: 0 });
  // a legenda começa abaixo da parte mais baixa da nota (a vírgula desce da linha de base)
  let y = yNum + Math.max(num.desce, 8) + 46;
  texto(ctx, 'Resultado da prova (soma dos RQ, na escala de 10 questões)', M, y, { fonte: `400 29px ${SANS}`, cor: COR.mudo });

  if (d.est) {
    const topo = y + 92; // espaço para o rótulo "você"
    const alt = 176;
    desenharCurva(ctx, d.est, d.rp10, topo, alt);
    y = topo + alt + 40 + 86; // rótulo "média" + respiro
    texto(ctx, d.pctTexto, M, y, { fonte: `700 58px ${SERIF}` });
    y += 54;
    texto(ctx, d.posTexto, M, y, { fonte: `400 33px ${SANS}`, cor: COR.tinta2 });
    y += 70;
  } else {
    y += 96;
  }
  texto(ctx, d.itensTexto, M, y, { fonte: `500 33px ${SANS}` });
  if (d.extraTexto) {
    y += 46;
    texto(ctx, d.extraTexto, M, y, { fonte: `400 29px ${SANS}`, cor: COR.mudo });
  }
  if (d.est) {
    y += 44;
    const nota = `Estimativa não oficial${d.provisorio ? ' (parâmetros provisórios)' : ''} · referência: ${d.edicao}`;
    texto(ctx, nota, M, y, { fonte: `400 25px ${SANS}`, cor: COR.mudo });
  }

  // chamada para a plataforma, numa faixa azul até o fim da imagem; o "botão" com o
  // endereço termina na linha segura da base
  const altChamada = 84 + 72 + 54 + 40 + 86;
  const yB = Math.max(BASE_SEGURA - altChamada, y + 44);
  ctx.fillStyle = COR.destaque;
  ctx.fillRect(0, yB, W, H - yB);
  let yc = yB + 84;
  texto(ctx, 'FAÇA VOCÊ TAMBÉM', M, yc, { fonte: `700 28px ${SANS}`, cor: 'rgba(255, 255, 255, 0.8)', espacamento: 5 });
  yc += 72;
  texto(ctx, d.chamadaTitulo || 'Simulados ANPEC gratuitos', M, yc, { fonte: `700 58px ${SERIF}`, cor: COR.branco });
  yc += 54;
  if (d.chamadaTexto) texto(ctx, d.chamadaTexto, M, yc, { fonte: `400 31px ${SANS}`, cor: 'rgba(255, 255, 255, 0.92)' });
  yc += 40;
  const rotulo = `${d.url}  →`;
  const folga = 44;
  let tamUrl = 38;
  let fUrl = `700 ${tamUrl}px ${SANS}`;
  ctx.font = fUrl;
  while (tamUrl > 22 && ctx.measureText(rotulo).width + 2 * folga > util) {
    tamUrl -= 1;
    fUrl = `700 ${tamUrl}px ${SANS}`;
    ctx.font = fUrl;
  }
  const wBotao = Math.min(util, ctx.measureText(rotulo).width + 2 * folga);
  const hBotao = 86;
  ctx.fillStyle = COR.branco;
  retanguloArredondado(ctx, M, yc, wBotao, hBotao, hBotao / 2);
  ctx.fill();
  texto(ctx, rotulo, M + wBotao / 2, yc + hBotao / 2 + tamUrl * 0.36, { fonte: fUrl, cor: COR.destaque, alinhar: 'center', max: 0 });

  return new Promise((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('Falha ao gerar a imagem'))), 'image/png'));
}

export function baixarBlob(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function compartilharBlob(blob, nome, titulo) {
  const arquivo = new File([blob], nome, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
    await navigator.share({ files: [arquivo], title: titulo });
    return true;
  }
  return false;
}

/** Abre o diálogo de impressão; o nome sugerido para o PDF vem do título do documento. */
export function imprimirComoPdf(nomeArquivo) {
  const tituloAnterior = document.title;
  document.title = nomeArquivo;
  const restaurar = () => {
    document.title = tituloAnterior;
    window.removeEventListener('afterprint', restaurar);
  };
  window.addEventListener('afterprint', restaurar);
  window.print();
  setTimeout(restaurar, 1500);
}
