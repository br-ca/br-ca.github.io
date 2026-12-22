import { respostaCompacta } from './nucleo.js?v=20261222e';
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
  async enviar(corpo) {
    const r = await fetch(this.url, { method: 'POST', body: JSON.stringify(corpo) });
    if (!r.ok) throw new Error(`planilha respondeu ${r.status}`);
    const j = await r.json();
    if (!j.ok) throw new Error(j.erro || 'planilha indisponível');
    return j;
  }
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
  async estatisticasQuestoes(ids) {
    if (!ids.length) return [];
    return (await this.ler({ acao: 'questoes', ids: ids.join(',') })).dados || [];
  }
  async estatisticasMaterias() {
    return (await this.ler({ acao: 'materias' })).dados || [];
  }
  async placar(d) {
    return (await this.ler({ acao: 'placar', d })).pessoas || [];
  }
  async enviarPlacar(d, bloco, chave) {
    await this.enviar({ acao: 'placar', d, b: bloco, k: chave || '' });
  }
}
