// Janela "Sugestão ou problema": a mensagem vai para a planilha do Google do responsável (aba "sugestoes", ver
// apps-script/Codigo.gs). O e-mail é opcional e serve só para responder; depois da resposta, ele é apagado da
// planilha. Se a planilha não responder, a janela oferece o formulário do Google, com o texto já preenchido.
// Só é baixado quando alguém abre a janela.

import { Planilha } from './planilha.js?v=20261221c';

const MAX = 2000;
const RE_EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,100}\.[a-z]{2,}$/i;
const DICA = {
  sugestao: 'O que poderia ser melhor, ou o que você gostaria de ver no site?',
  problema: 'O que aconteceu, em que parte do site, e o que você esperava que acontecesse?',
};
// o texto fica guardado enquanto a página estiver aberta: fechar a janela sem querer não perde nada
let rascunho = { tipo: 'sugestao', mensagem: '', email: '' };

/** ctx (vem do app): { N, CFG, abrirModal, versao, build } */
export function abrir(ctx) {
  const { N, abrirModal } = ctx;
  const m = abrirModal({
    titulo: 'Sugestão ou problema',
    corpo: `<form class="sug" novalidate>
        <div class="sug-tipos" role="radiogroup" aria-label="O que você quer mandar">
          ${[['sugestao', 'Sugestão'], ['problema', 'Problema no site']]
            .map(([v, t]) => `<label class="sug-tipo"><input type="radio" name="tipo" value="${v}" ${rascunho.tipo === v ? 'checked' : ''}><span>${t}</span></label>`)
            .join('')}
        </div>
        <label class="rotulo" for="sug-msg">Sua mensagem</label>
        <textarea id="sug-msg" name="mensagem" rows="5" maxlength="${MAX}" placeholder="${DICA[rascunho.tipo]}"></textarea>
        <label class="rotulo" for="sug-email">E-mail para receber a resposta <span class="mudo">(opcional)</span></label>
        <input type="email" id="sug-email" name="email" maxlength="120" autocomplete="email" inputmode="email" spellcheck="false" placeholder="voce@exemplo.com">
        <p class="sug-nota">Só para avisar você quando houver resposta, se foi resolvido ou não. Depois da resposta, ele é apagado.
          Junto com a mensagem vão a versão do site (${N.esc(ctx.versao)}), a página aberta e se é celular ou computador.
          <a href="privacidade/" target="_blank" rel="noopener">Privacidade</a></p>
        <div class="sug-erro" role="alert" hidden></div>
        <div class="sug-acoes"><button type="button" class="btn btn-sec" data-cancelar>Cancelar</button>
          <button type="submit" class="btn" data-enviar>Enviar</button></div>
      </form>`,
  });
  m.el.querySelector('.modal').classList.add('modal-sug');
  const form = m.el.querySelector('form');
  const msg = form.querySelector('#sug-msg');
  const em = form.querySelector('#sug-email');
  const elErro = form.querySelector('.sug-erro');
  const bEnviar = form.querySelector('[data-enviar]');
  msg.value = rascunho.mensagem;
  em.value = rascunho.email;
  msg.focus();

  const tipoAtual = () => form.querySelector('input[name="tipo"]:checked').value;
  form.addEventListener('input', () => {
    rascunho = { tipo: tipoAtual(), mensagem: msg.value, email: em.value };
    elErro.hidden = true;
  });
  form.addEventListener('change', (ev) => {
    if (ev.target.name === 'tipo') msg.placeholder = DICA[tipoAtual()];
  });
  form.querySelector('[data-cancelar]').addEventListener('click', () => m.fechar());

  const erro = (html, campo) => {
    elErro.innerHTML = html;
    elErro.hidden = false;
    if (campo) campo.focus();
  };

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const tipo = tipoAtual();
    const mensagem = msg.value.trim();
    const email = em.value.trim();
    if (mensagem.length < 5) return erro('Escreva a sua mensagem.', msg);
    if (email && !RE_EMAIL.test(email)) return erro('Confira o e-mail, ou deixe o campo em branco.', em);
    const dados = {
      acao: 'sugestao',
      tipo,
      mensagem,
      email,
      versao: ctx.versao,
      build: ctx.build,
      pagina: document.body.dataset.rota || 'inicio',
      aparelho: window.matchMedia('(max-width: 600px)').matches ? 'celular' : 'computador',
    };
    bEnviar.disabled = true;
    bEnviar.textContent = 'Enviando…';
    try {
      const url = ctx.CFG.planilha && typeof ctx.CFG.planilha.url === 'string' ? ctx.CFG.planilha.url.trim() : '';
      if (!url) throw new Error('');
      const r = await new Planilha(url).enviar(dados);
      rascunho = { tipo: 'sugestao', mensagem: '', email: '' };
      sucesso(m, ctx, r.protocolo, email);
    } catch (e) {
      bEnviar.disabled = false;
      bEnviar.textContent = 'Enviar';
      // a planilha recusou por um motivo que a pessoa pode corrigir (e-mail, muitos envios): diz qual
      const motivo = /e-mail|muitas|mensagem/.test(e.message || '') ? ` (${N.esc(e.message)})` : '';
      const link = linkFormulario(ctx.CFG, dados);
      erro(`<p>Não foi possível enviar agora${motivo}. Tente de novo daqui a pouco${link ? ', ou mande pelo formulário do Google: o seu texto já vai preenchido.' : '.'}</p>
        ${link ? `<a class="btn btn-sec btn-peq" href="${N.esc(link)}" target="_blank" rel="noopener">Abrir o formulário do Google</a>` : ''}`);
    }
  });
}

function sucesso(m, ctx, protocolo, email) {
  const { N } = ctx;
  const corpo = m.el.querySelector('.modal-corpo');
  corpo.innerHTML = `<div class="sug-ok" role="status">
      <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor" opacity=".14"/>
        <path d="M7 12.5 10.5 16 17 8.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <h3>Recebido, obrigado!</h3>
      ${/^[A-Z0-9]{4,10}$/.test(protocolo || '') ? `<p>Protocolo <strong class="sug-prot">${protocolo}</strong></p>` : ''}
      <p class="mudo">${email
        ? `Quando houver resposta, ela chega em <strong>${N.esc(email)}</strong>.`
        : 'Sem e-mail não dá para responder a você, mas as correções e novidades aparecem em O que mudou, no fim da página inicial.'}</p>
      <div class="sug-acoes"><button type="button" class="btn" data-ok>Fechar</button></div>
    </div>`;
  const ok = corpo.querySelector('[data-ok]');
  ok.addEventListener('click', () => m.fechar());
  ok.focus();
}

/** O formulário de contato do Google, já com o assunto, a mensagem e o e-mail (config.js → contato). */
function linkFormulario(CFG, d) {
  const c = CFG.contato || {};
  const curto = typeof c.formulario === 'string' && /^https:\/\//.test(c.formulario) ? c.formulario : '';
  if (typeof c.formularioCompleto !== 'string' || !/^https:\/\/docs\.google\.com\/forms\//.test(c.formularioCompleto)) return curto;
  const u = new URL(c.formularioCompleto);
  const campos = c.campos || {};
  const preencher = (campo, valor) => /^\d+$/.test(campos[campo] || '') && valor && u.searchParams.set(`entry.${campos[campo]}`, valor);
  u.searchParams.set('usp', 'pp_url');
  preencher('assunto', d.tipo === 'problema' ? c.assuntoProblema || 'Outro' : 'Sugestão');
  preencher('mensagem', `${d.mensagem}\n\n— ${d.tipo === 'problema' ? 'Problema no site' : 'Sugestão'} · versão ${d.versao} (${d.build}) · página ${d.pagina} · ${d.aparelho}`);
  preencher('email', d.email);
  return u.href;
}
