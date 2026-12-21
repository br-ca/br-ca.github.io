import { respostaCompacta, BASE } from './nucleo.js?v=20261221f';
const SUPABASE_ESM = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
export class Nuvem {
  constructor(sb) {
    this.sb = sb;
  }
  static async criar(cfg) {
    if (!cfg || !cfg.url || !cfg.anonKey) return new Nuvem(null);
    try {
      const { createClient } = await import(SUPABASE_ESM);
      const sb = createClient(cfg.url, cfg.anonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
      });
      return new Nuvem(sb);
    } catch (e) {
      console.warn('Supabase indisponível; seguindo só com o navegador.', e);
      return new Nuvem(null);
    }
  }
  get ativa() {
    return !!this.sb;
  }
  async usuario() {
    if (!this.sb) return null;
    const { data } = await this.sb.auth.getSession();
    return data?.session?.user || null;
  }
  aoMudarSessao(cb) {
    if (!this.sb) return;
    this.sb.auth.onAuthStateChange((_evento, sessao) => cb(sessao?.user || null));
  }
  async enviarLink(email) {
    const destino = location.origin + BASE;
    const { error } = await this.sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: destino, shouldCreateUser: true },
    });
    if (error) throw error;
  }
  async confirmarCodigo(email, codigo) {
    const { error } = await this.sb.auth.verifyOtp({ email, token: codigo, type: 'email' });
    if (error) throw error;
  }
  async sair() {
    if (this.sb) await this.sb.auth.signOut();
  }
  async baixarProgresso() {
    const u = await this.usuario();
    if (!u) return null;
    const { data, error } = await this.sb.from('progresso').select('dados').eq('usuario', u.id).maybeSingle();
    if (error) throw error;
    return data?.dados || null;
  }
  async enviarProgresso(dados) {
    const u = await this.usuario();
    if (!u) return;
    const { error } = await this.sb
      .from('progresso')
      .upsert({ usuario: u.id, dados, atualizado_em: new Date().toISOString() }, { onConflict: 'usuario' });
    if (error) throw error;
  }
  async registrarTentativa(t, cliente) {
    if (!this.sb) return false;
    const { error } = await this.sb.rpc('registrar_tentativa', {
      p_id: t.id,
      p_cliente: cliente,
      p_materia: t.materia,
      p_rp: Number(t.resultado.rp.toFixed(4)),
      p_duracao_s: Math.round(t.duracao_s || 0),
      p_cronometrado: !!t.config.cronometro,
      p_questoes: t.resultado.det.map((d) => ({
        id: d.id,
        rq: Number(d.rq.toFixed(4)),
        itens: d.marcas,
        resposta: respostaCompacta(t.respostas && t.respostas[d.id], d.marcas, d.t),
      })),
    });
    if (error) throw error;
    return true;
  }
  async reportarErro({ cliente, questao, item, tipo, mensagem, versao }) {
    if (!this.sb) throw new Error('Sem conexão com o banco de dados.');
    const { error } = await this.sb.rpc('reportar_erro', {
      p_cliente: cliente,
      p_questao_id: questao,
      p_tipo: tipo,
      p_mensagem: mensagem,
      p_item: item ?? null,
      p_versao: versao || null,
    });
    if (error) throw error;
  }
  async estatisticasQuestoes(ids) {
    if (!this.sb || !ids.length) return [];
    const { data, error } = await this.sb.rpc('estatisticas_questoes', { p_ids: ids });
    if (error) throw error;
    return data || [];
  }
  async estatisticasMaterias() {
    if (!this.sb) return [];
    const { data, error } = await this.sb.rpc('estatisticas_materias');
    if (error) throw error;
    return data || [];
  }
}