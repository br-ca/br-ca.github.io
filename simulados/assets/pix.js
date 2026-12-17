// Pix "copia e cola" (BR Code estático, padrão EMV-QRCPS do Banco Central) e QR Code.
// O QR é desenhado com a biblioteca qrcode-generator (carregada sob demanda via CDN).

// versão fixa e conferida pelo hash (SRI): se o arquivo da CDN mudar, o navegador não o executa
const QR_LIB = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
const QR_LIB_SRI = 'sha256-GK45n4EYK8nekW6cd7GV3yDMWNby1VpisIWimfG/F4A=';

function semAcento(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7E]/g, '');
}

function campo(id, valor) {
  const v = String(valor);
  return id + String(v.length).padStart(2, '0') + v;
}

/** CRC16/CCITT-FALSE (polinômio 0x1021, valor inicial 0xFFFF), como exige o BR Code. */
export function crc16(texto) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(texto)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * @param {{chave: string, nome: string, cidade: string, descricao?: string, valor?: number, txid?: string}} p
 * @returns {string} código "copia e cola"
 */
export function brCode({ chave, nome, cidade, descricao = '', valor = null, txid = '***' }) {
  const k = String(chave || '').trim();
  if (!k) return '';
  let gui = campo('00', 'br.gov.bcb.pix') + campo('01', k);
  const espaco = 99 - gui.length - 4; // o campo 26 tem no máximo 99 caracteres
  const desc = semAcento(descricao).slice(0, Math.max(0, espaco));
  if (desc) gui += campo('02', desc);
  let payload =
    campo('00', '01') +
    campo('26', gui) +
    campo('52', '0000') +
    campo('53', '986') +
    (valor ? campo('54', Number(valor).toFixed(2)) : '') +
    campo('58', 'BR') +
    campo('59', semAcento(nome).slice(0, 25) || 'N') +
    campo('60', semAcento(cidade).slice(0, 15) || 'BRASIL') +
    campo('62', campo('05', semAcento(txid).slice(0, 25) || '***')) +
    '6304';
  return payload + crc16(payload);
}

let libPromessa = null;
function carregarLib() {
  if (window.qrcode) return Promise.resolve(window.qrcode);
  if (!libPromessa) {
    libPromessa = new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = QR_LIB;
      s.integrity = QR_LIB_SRI;
      s.crossOrigin = 'anonymous';
      s.async = true;
      s.onload = () => (window.qrcode ? ok(window.qrcode) : falha(new Error('qrcode indisponível')));
      s.onerror = () => falha(new Error('Falha ao carregar a biblioteca de QR Code'));
      document.head.appendChild(s);
    });
  }
  return libPromessa;
}

/** SVG do QR Code (módulos pretos sobre branco). nivel: correção de erros (L, M, Q, H). */
export async function qrSvg(texto, tamanho = 220, { rotulo = 'QR Code Pix', nivel = 'M' } = {}) {
  const qrcode = await carregarLib();
  const qr = qrcode(0, nivel);
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  const margem = 2;
  const total = n + margem * 2;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) d += `M${c + margem} ${r + margem}h1v1h-1z`;
    }
  }
  return (
    `<svg class="qr" viewBox="0 0 ${total} ${total}" width="${tamanho}" height="${tamanho}" ` +
    `role="img" aria-label="${String(rotulo).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}" shape-rendering="crispEdges">` +
    `<rect width="${total}" height="${total}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`
  );
}
