// Login opcional com Google e sincronização pelo Google Drive da própria pessoa.
// Os dados vão para a pasta oculta do aplicativo (appDataFolder), num único arquivo, simulados_anpec.json.
// O site só enxerga essa pasta (escopo drive.appdata): nenhum outro arquivo do Drive. Não há servidor
// nosso no meio: o navegador fala direto com o Google.
//
// O acesso vem do Google Identity Services (modelo de token, sem senha nem segredo aqui) e dura cerca de
// 1 hora, sem renovação silenciosa: depois disso a sincronização espera um clique ("Sincronizar"), que
// reabre a janelinha do Google (normalmente ela se fecha sozinha, sem pedir nada).
// Só é baixado por quem entra (ou já entrou antes neste navegador).

const GIS = 'https://accounts.google.com/gsi/client';
const ESCOPO = 'https://www.googleapis.com/auth/drive.appdata';
const API = 'https://www.googleapis.com/drive/v3';
const ENVIO = 'https://www.googleapis.com/upload/drive/v3';
const ARQUIVO = 'simulados_anpec.json';
const CHAVE = 'anpec_sim_v1_drive'; // { email, nome, arquivo } — quem entrou, sem o acesso
// O acesso (token, ~1 h) fica só nesta aba (sessionStorage): some ao fechar a aba e não fica guardado no
// navegador, ao alcance de outras páginas do mesmo endereço. Recarregar a aba não pede para entrar de novo.
const CHAVE_ACESSO = 'anpec_sim_v1_drive_acesso'; // { token, validade }

const lerDe = (armazem, k) => {
  try {
    return JSON.parse(armazem.getItem(k)) || null;
  } catch {
    return null;
  }
};
const ler = () => {
  const v = lerDe(localStorage, CHAVE);
  if (!v) return null;
  if ('token' in v || 'validade' in v) gravar(v); // guardado por uma versão antiga: tira o acesso do navegador
  const a = lerDe(sessionStorage, CHAVE_ACESSO) || {};
  return { ...v, token: a.token || null, validade: a.validade || 0 };
};
function gravar(v) {
  try {
    if (v) {
      const { token, validade, ...resto } = v;
      localStorage.setItem(CHAVE, JSON.stringify(resto));
      if (token) sessionStorage.setItem(CHAVE_ACESSO, JSON.stringify({ token, validade }));
      else sessionStorage.removeItem(CHAVE_ACESSO);
    } else {
      localStorage.removeItem(CHAVE);
      sessionStorage.removeItem(CHAVE_ACESSO);
    }
  } catch {}
}

/** Alguém já entrou com Google neste navegador? (sem baixar este módulo: o app lê a mesma chave) */
export const CHAVE_DRIVE = CHAVE;

let gis = null;
function carregarGis() {
  if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
  if (!gis) {
    gis = new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = GIS;
      s.async = true;
      s.onload = () => ok();
      s.onerror = () => {
        gis = null;
        falha(new Error('não foi possível carregar o login do Google (conexão ou bloqueador de anúncios)'));
      };
      document.head.appendChild(s);
    });
  }
  return gis;
}

export class ContaGoogle {
  constructor(clientId) {
    this.clientId = clientId;
    this.tipo = 'google';
    this.estado = ler();
    this.cliente = null;
  }

  get ativa() {
    return true;
  }

  /** { email, nome } de quem entrou neste navegador, ou null. */
  usuario() {
    return this.estado ? { id: this.estado.email || 'google', email: this.estado.email || '', nome: this.estado.nome || '' } : null;
  }

  /** O acesso de 1 hora ainda vale? Sem ele, sincronizar pede um clique. */
  get conectada() {
    return !!(this.estado && this.estado.token && Date.now() < (this.estado.validade || 0) - 60e3);
  }

  /** Carrega o script do Google antes do clique, para a janelinha abrir direto no clique (sem bloqueio de pop-up). */
  preparar() {
    return carregarGis().then(() => {
      if (!this.cliente) {
        // as respostas vão para quem pediu por último (autorizar troca _ok e _erro a cada pedido)
        this.cliente = window.google.accounts.oauth2.initTokenClient({
          client_id: this.clientId,
          scope: ESCOPO,
          callback: (r) => this._ok && this._ok(r),
          error_callback: (e) => this._erro && this._erro(e),
        });
      }
    });
  }

  /**
   * Pede o acesso ao Google. Tem de ser chamado DENTRO do clique (a janelinha é um pop-up); por isso
   * preparar() deve ter terminado antes. Primeira vez: a pessoa escolhe a conta e autoriza.
   */
  autorizar() {
    if (!this.cliente) return Promise.reject(new Error('o login do Google ainda está carregando; tente de novo'));
    return new Promise((ok, falha) => {
      this._ok = async (r) => {
        if (!r || r.error) return falha(new Error(r && r.error === 'access_denied' ? 'acesso não autorizado' : (r && (r.error_description || r.error)) || 'login cancelado'));
        if (window.google.accounts.oauth2.hasGrantedAllScopes && !window.google.accounts.oauth2.hasGrantedAllScopes(r, ESCOPO)) {
          return falha(new Error('é preciso permitir o acesso à pasta do app no Drive'));
        }
        const novo = { ...(this.estado || {}), token: r.access_token, validade: Date.now() + Number(r.expires_in || 3600) * 1000 };
        this.estado = novo;
        try {
          if (!novo.email) {
            const sobre = await this.pedir(`${API}/about?fields=user(emailAddress,displayName)`);
            novo.email = (sobre.user && sobre.user.emailAddress) || '';
            novo.nome = (sobre.user && sobre.user.displayName) || '';
          }
          gravar(novo);
          ok(this.usuario());
        } catch (e) {
          falha(e);
        }
      };
      this._erro = (e) => falha(new Error(e && e.type === 'popup_closed' ? 'a janela do Google foi fechada' : 'o navegador bloqueou a janela do Google'));
      this.cliente.requestAccessToken({ prompt: this.estado && this.estado.email ? '' : 'consent', hint: (this.estado && this.estado.email) || undefined });
    });
  }

  async pedir(url, opcoes = {}, tipo = 'json') {
    if (!this.conectada) throw Object.assign(new Error('é preciso entrar de novo para sincronizar'), { precisaClique: true });
    const r = await fetch(url, { ...opcoes, headers: { ...(opcoes.headers || {}), Authorization: `Bearer ${this.estado.token}` } });
    if (r.status === 401) {
      this.estado = { ...this.estado, token: null, validade: 0 };
      gravar(this.estado);
      throw Object.assign(new Error('o acesso ao Google expirou'), { precisaClique: true });
    }
    if (!r.ok) {
      let msg = `erro ${r.status} no Google Drive`;
      try {
        const j = await r.json();
        if (j && j.error && j.error.message) msg = j.error.message;
      } catch {}
      throw new Error(msg);
    }
    if (tipo === 'nada' || r.status === 204) return null;
    return tipo === 'texto' ? r.text() : r.json();
  }

  async idArquivo() {
    if (this.estado.arquivo) return this.estado.arquivo;
    const q = encodeURIComponent(`name='${ARQUIVO}' and trashed=false`);
    const r = await this.pedir(`${API}/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc&pageSize=10`);
    const id = (r.files && r.files[0] && r.files[0].id) || null;
    if (id) this.lembrarArquivo(id);
    return id;
  }

  lembrarArquivo(id) {
    this.estado = { ...this.estado, arquivo: id };
    gravar(this.estado);
  }

  /** O conteúdo do arquivo no Drive (objeto), ou null se ainda não existe. */
  async baixarProgresso() {
    const id = await this.idArquivo();
    if (!id) return null;
    try {
      const texto = await this.pedir(`${API}/files/${encodeURIComponent(id)}?alt=media`, {}, 'texto');
      return texto ? JSON.parse(texto) : null;
    } catch (e) {
      if (/404|not found/i.test(e.message)) {
        this.lembrarArquivo(null); // apagado por fora: na próxima gravação, um novo
        return null;
      }
      throw e;
    }
  }

  async enviarProgresso(dados) {
    const corpo = JSON.stringify({ app: 'simulados-anpec', ...dados, gravadoEm: Date.now() });
    const id = await this.idArquivo();
    if (id) {
      try {
        await this.pedir(`${ENVIO}/files/${encodeURIComponent(id)}?uploadType=media&fields=id`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: corpo,
        });
        return;
      } catch (e) {
        if (!/404|not found/i.test(e.message)) throw e;
        this.lembrarArquivo(null);
      }
    }
    // primeira gravação: cria o arquivo na pasta oculta do app (metadados + conteúdo numa requisição só)
    const limite = 'simanpec' + Math.random().toString(36).slice(2);
    const meta = JSON.stringify({ name: ARQUIVO, parents: ['appDataFolder'], mimeType: 'application/json' });
    const multipart = `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${limite}\r\nContent-Type: application/json\r\n\r\n${corpo}\r\n--${limite}--`;
    const r = await this.pedir(`${ENVIO}/files?uploadType=multipart&fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${limite}` },
      body: multipart,
    });
    if (!r || !r.id) throw new Error('o Google Drive não confirmou a gravação');
    this.lembrarArquivo(r.id);
  }

  /** Apaga o arquivo do Drive (os dados deste navegador ficam). */
  async apagarDoDrive() {
    const id = await this.idArquivo();
    if (id) await this.pedir(`${API}/files/${encodeURIComponent(id)}`, { method: 'DELETE' }, 'nada');
    this.lembrarArquivo(null);
  }

  /** Sai: esquece a conta neste navegador e devolve o acesso ao Google. Os dados locais ficam. */
  async sair() {
    const t = this.estado && this.estado.token;
    this.estado = null;
    gravar(null);
    if (t && window.google && window.google.accounts && window.google.accounts.oauth2) {
      try {
        window.google.accounts.oauth2.revoke(t, () => {});
      } catch {}
    }
  }
}

function haQuanto(ms) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'agora há pouco';
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  return `às ${new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

/**
 * A janela da conta: "Entrar com Google" (explica o que acontece e abre o Google no clique) ou, já conectado,
 * Sincronizar agora · Sair · Apagar do Drive e sair. As peças da interface vêm do app em `ui`.
 */
export async function janelaConta(c, ui) {
  const { E, esc, abrirModal, confirmar, toast, aoMudarUsuario, sincronizar, reconectarGoogle, redesenharSeDados } = ui;
  if (E.usuario) {
    const sit = c.conectada
      ? E.ultimaSync ? `Última sincronização ${haQuanto(E.ultimaSync)}.` : 'Conectado.'
      : 'O acesso ao Google dura cerca de 1 hora; para sincronizar de novo, é só clicar em Sincronizar.';
    abrirModal({
      titulo: 'Sua conta',
      corpo: `<p>Conectado como <strong>${esc(E.usuario.email || '')}</strong>.</p>
        <p class="nota">Seus simulados e a Revisão ficam numa pasta oculta do app no seu Google Drive e são sincronizados
          entre os aparelhos em que você entrar. O site não acessa nenhum outro arquivo do seu Drive. ${esc(sit)}</p>`,
      acoes: [
        {
          rotulo: 'Apagar do Drive e sair',
          perigo: true,
          fn: async () => {
            const ok = await confirmar({
              titulo: 'Apagar a cópia do Drive?',
              texto: 'O arquivo do app sai do seu Google Drive e você sai da conta neste navegador. Seus simulados continuam neste navegador.',
              sim: 'Apagar do Drive',
              perigo: true,
            });
            if (!ok) return;
            try {
              if (!c.conectada) await c.autorizar();
              await c.apagarDoDrive();
              await c.sair();
              aoMudarUsuario(null);
              toast('Cópia do Drive apagada. Você saiu da conta.');
            } catch (e) {
              toast('Não foi possível apagar: ' + e.message, 'erro');
            }
          },
        },
        {
          rotulo: 'Sair',
          fn: async () => {
            await c.sair();
            aoMudarUsuario(null);
            toast('Você saiu. Os dados continuam neste navegador e no seu Drive.');
          },
        },
        { rotulo: 'Sincronizar agora', primario: true, fn: () => (c.conectada ? sincronizar(true) : reconectarGoogle()) },
      ],
    });
    return;
  }
  const m = abrirModal({
    titulo: 'Entrar com Google',
    corpo: `<p>Guarde seus simulados e a Revisão no <strong>seu próprio Google Drive</strong> e continue em outro aparelho.</p>
      <ul class="lista-conta">
        <li>Os dados vão para uma <strong>pasta oculta do app</strong> no seu Drive. O site não vê nenhum outro arquivo seu.</li>
        <li>Não temos servidor nem cópia dos seus dados: tudo fica na sua conta Google.</li>
        <li>Opcional: sem entrar, tudo continua funcionando neste navegador.</li>
      </ul>
      <p class="nota">O Google vai pedir permissão para o app "ver, criar e apagar os próprios dados de configuração no seu Google Drive".
        Veja a <a href="privacidade/">Política de Privacidade</a>.</p>`,
    acoes: [{ rotulo: 'Continuar com Google', primario: true, fechar: false }],
  });
  const bEntrar = m.el.querySelector('.modal-acoes .btn');
  bEntrar.disabled = true;
  bEntrar.textContent = 'Carregando…';
  try {
    await c.preparar();
  } catch (e) {
    bEntrar.textContent = 'Indisponível';
    return toast('Não foi possível carregar o login do Google: ' + e.message, 'erro');
  }
  bEntrar.disabled = false;
  bEntrar.textContent = 'Continuar com Google';
  bEntrar.focus();
  bEntrar.addEventListener('click', async () => {
    const p = c.autorizar(); // no próprio clique: a janela do Google não é bloqueada
    bEntrar.disabled = true;
    try {
      const u = await p;
      m.fechar();
      aoMudarUsuario(u, false);
      await sincronizar();
      redesenharSeDados();
      toast(`Pronto! Conectado como ${u.email || 'sua conta Google'}.`);
    } catch (e) {
      bEntrar.disabled = false;
      toast('Google: ' + e.message, 'erro');
    }
  });
}
