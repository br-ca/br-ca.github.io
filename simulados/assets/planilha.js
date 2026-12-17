// Planilha do Google (Apps Script, ver apps-script/ no projeto): placar dos desafios entre amigos e médias
// da comunidade. Mesma interface de estatísticas do Supabase (nuvem.js), para o app usar uma ou outra.
// Só é baixado quando precisa: ao entregar um simulado, na correção e no placar de um desafio.

import { respostaCompacta } from './nucleo.js?v=20261217o';

export class Planilha {
  constructor(url) {
    this.url = url;
  }

  get ativa() {
    return !!this.url;
  }

  async ler(params) {
    const r = await fetch(`${this.url}?${new URLSearchParams(params)}`);
    if (!r.ok) throw new Error(`planilha respondeu ${r.status}`);
    const j = await r.json();
    if (!j.ok) throw new Error(j.erro || 'planilha indisponível');
    return j;
  }

  // corpo em texto simples: o navegador manda sem pedido prévio de permissão (CORS), como o Apps Script aceita
  async enviar(corpo) {
    const r = await fetch(this.url, { method: 'POST', body: JSON.stringify(corpo) });
    if (!r.ok) throw new Error(`planilha respondeu ${r.status}`);
    const j = await r.json();
    if (!j.ok) throw new Error(j.erro || 'planilha indisponível');
    return j;
  }

  // ------------------------------------------------------- médias da comunidade
  async registrarTentativa(t, cliente) {
    await this.enviar({
      acao: 'tentativa',
      id: t.id,
      cliente,
      materia: t.materia,
      duracao_s: Math.round(t.duracao_s || 0),
      cronometrado: !!(t.config && t.config.cronometro),
      questoes: t.resultado.det.map((d) => ({
        id: d.id,
        rq: Number(d.rq.toFixed(4)),
        itens: d.marcas,
        resposta: respostaCompacta(t.respostas && t.respostas[d.id], d.marcas, d.t),
      })),
    });
    return true;
  }

  /** [{questao_id, n, rq_medio, pct_itens: [..]}] */
  async estatisticasQuestoes(ids) {
    if (!ids.length) return [];
    return (await this.ler({ acao: 'questoes', ids: ids.join(',') })).dados || [];
  }

  /** [{materia, n, rp10_medio, rp10_dp}] */
  async estatisticasMaterias() {
    return (await this.ler({ acao: 'materias' })).dados || [];
  }

  // ------------------------------------------------------------------ desafios
  /** Os blocos de quem já fez o desafio ("pid|nome|segundos|respostas"). */
  async placar(d) {
    return (await this.ler({ acao: 'placar', d })).pessoas || [];
  }

  async enviarPlacar(d, bloco) {
    await this.enviar({ acao: 'placar', d, b: bloco });
  }
}
