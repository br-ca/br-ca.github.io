// Política de Privacidade (LGPD) e Termos de Uso. Só é baixado quando alguém abre uma das páginas.
// Ao mudar o que o site coleta ou envia, atualize o texto e a data abaixo.
const ATUALIZADO = '17 de dezembro de 2026';

function contato(cfg) {
  const f = cfg.contato && cfg.contato.formulario;
  return f
    ? `pelo <a href="${f.replace(/"/g, '&quot;')}" target="_blank" rel="noopener">formulário de contato</a>`
    : 'pelo formulário de contato (o link será publicado aqui)';
}

const pagina = (titulo, corpo) => `
  <section class="hero hero-sm">
    <h1 class="page-title">${titulo}</h1>
    <p class="lead mudo">Última atualização: ${ATUALIZADO}</p>
  </section>
  <article class="card legal">${corpo}</article>`;

export function htmlPrivacidade(cfg) {
  // os trechos sobre o login com Google só aparecem quando ele está ligado (config.js → google.clientId)
  const google = !!(cfg.google && typeof cfg.google.clientId === 'string' && cfg.google.clientId.trim());
  // placar online dos desafios e médias da comunidade numa planilha do Google (config.js → planilha.url)
  const planilha = !!(cfg.planilha && typeof cfg.planilha.url === 'string' && cfg.planilha.url.trim());
  const ondeMedias = planilha
    ? 'numa planilha do Google do responsável (Google Planilhas e Apps Script, com servidores do Google)'
    : 'no Supabase, serviço de banco de dados com servidores em São Paulo';
  return pagina(
    'Política de Privacidade',
    `
    <p>Esta política explica quais dados os Simulados ANPEC (<strong class="legal-url">br-ca.github.io/simulados</strong>) tratam,
    para quê e quais são os seus direitos, nos termos da Lei Geral de Proteção de Dados Pessoais
    (Lei nº 13.709/2018, LGPD).</p>

    <div class="legal-resumo">
      <h2>Em resumo</h2>
      <ul>
        <li>${google ? 'Não pedimos cadastro. Entrar com Google é opcional.' : 'Não pedimos nome nem cadastro.'}${planilha
          ? ' E-mail, só se você quiser resposta a uma sugestão ou a um problema que nos mandar.'
          : ''}</li>
        <li>Seu histórico, suas respostas, sua Revisão e suas preferências ficam guardados só no seu navegador${google
          ? '. Se você entrar com Google (opcional), uma cópia vai para uma pasta oculta do app no seu próprio Google Drive, à qual só você e o site, no seu navegador, têm acesso'
          : ''}.</li>
        <li>Só saem do seu navegador os resultados anônimos, se você escolher contribuir para as médias da
          comunidade, os avisos de erro e as sugestões que você mesmo enviar${planilha ? ' e, nos desafios entre amigos, o seu nome no placar e o seu resultado' : ''}.</li>
        <li>Não usamos cookies, publicidade nem ferramentas de análise de visitas.</li>
      </ul>
    </div>

    <h2>1. Quem é o responsável</h2>
    <p>O controlador dos dados é <strong>Bruno Castro Alves</strong>, pessoa física, autor deste projeto gratuito e
    independente, sem vínculo com a ANPEC. Para qualquer assunto sobre dados pessoais, fale com ele ${contato(cfg)}.</p>

    <h2>2. O que fica só no seu navegador</h2>
    <p>Para o site funcionar sem cadastro, o seu navegador guarda (no armazenamento local, o <em>localStorage</em>):</p>
    <ul>
      <li>os simulados feitos: questões, respostas marcadas, notas e tempos;</li>
      <li>o simulado em andamento;</li>
      <li>a Revisão: questões guardadas, motivos dos erros, anotações e favoritas;</li>
      <li>os desafios entre amigos que você criou ou recebeu;</li>
      <li>preferências: tema claro ou escuro, a última configuração de simulado, se você aceita contribuir para
        as médias, quais dicas já viu e um código aleatório que identifica o navegador (não a pessoa).</li>
    </ul>
    <p>Esses dados não são enviados para nós, exceto nos casos do item 3. Você controla tudo em
    <a href="desempenho/">Desempenho</a>, na seção Seus dados: dá para exportar um arquivo com tudo e apagar o
    histórico. Limpar os dados do site nas configurações do navegador também apaga tudo.</p>

    <h2>3. O que sai do seu navegador</h2>
    <h3>Médias da comunidade (opcional e desligado de início)</h3>
    <p>Se você marcar a opção de enviar resultados de forma anônima, cada simulado entregue envia: o código aleatório
    do navegador, a prova, a nota, o tempo de prova, se o cronômetro estava ligado e, para cada questão, a nota e as
    alternativas marcadas. Nada disso inclui nome, e-mail ou outro dado que identifique você.</p>
    <ul>
      <li><strong>Para quê:</strong> calcular a média de cada prova e o percentual de acerto de cada questão, e
        refazer essas contas se um gabarito for corrigido. O código do navegador serve para limitar envios repetidos.</li>
      <li><strong>Base legal:</strong> o seu consentimento (art. 7º, I, da LGPD). Você pode desmarcar a opção a
        qualquer momento em Desempenho, na seção Seus dados; a partir daí nada mais é enviado.</li>
      <li><strong>Onde fica:</strong> ${ondeMedias}.</li>
    </ul>
    <h3>Avisos de erro nas questões</h3>
    <p>Ao usar "Reportar erro", são enviados o código da questão, o item, o tipo de erro, a sua mensagem e a versão
    do banco de questões. O envio vai para um formulário do Google (Google Forms), e as respostas ficam numa planilha
    do responsável. Não escreva dados pessoais na mensagem.</p>
    <ul>
      <li><strong>Para quê:</strong> corrigir enunciados, gabaritos, figuras e temas.</li>
      <li><strong>Base legal:</strong> legítimo interesse em manter o banco de questões correto (art. 7º, IX).</li>
    </ul>
    ${planilha
      ? `<h3>Sugestões e problemas no site</h3>
    <p>Ao usar "Sugestão ou problema", são enviados: se é uma sugestão ou um problema, a sua mensagem, a versão do site,
    a página aberta e se o aparelho é celular ou computador. Se você quiser resposta, também o e-mail que escrever (é
    opcional). Isso fica numa planilha do Google do responsável. Não escreva outros dados pessoais na mensagem.</p>
    <ul>
      <li><strong>Para quê:</strong> melhorar o site e, se você deixou e-mail, avisar se a sugestão foi feita ou o problema
        foi corrigido, ou por que não.</li>
      <li><strong>Base legal:</strong> o seu consentimento (art. 7º, I), dado ao enviar a mensagem.</li>
      <li><strong>O e-mail:</strong> serve só para essa resposta, que sai do e-mail do responsável. Depois dela, o endereço
        é apagado da planilha; fica apenas a mensagem enviada na caixa de saída do responsável, como em qualquer e-mail.</li>
    </ul>`
      : ''}
    <h3>Links de desafio e de simulado compartilhado</h3>
    <p>Nesses links, as questões e as respostas ficam dentro do próprio endereço, depois do sinal #. Essa parte não é
    enviada a nenhum servidor: só quem recebe o link vê o conteúdo.</p>
    ${planilha
      ? `<h3>Placar online dos desafios entre amigos</h3>
    <p>Para o placar de um desafio se atualizar sozinho, quem termina o desafio envia o nome que escolheu para o placar
    (pode ser um apelido), o tempo de prova, o que marcou em cada questão e um código aleatório. Isso fica numa planilha
    do Google do responsável, ligado ao código do desafio, e aparece para quem tem o link dele. Não vão e-mail nem
    outros dados.</p>
    <ul>
      <li><strong>Para quê:</strong> mostrar o placar a quem participa do desafio.</li>
      <li><strong>Base legal:</strong> o seu consentimento (art. 7º, I), dado ao aceitar o desafio, com o aviso na tela.</li>
      <li><strong>Exclusão:</strong> peça ${contato(cfg)}, informando o link do desafio e o seu nome no placar.</li>
    </ul>`
      : ''}
    <h3>Apoio via Pix</h3>
    <p>O QR Code é gerado no seu navegador, e o pagamento acontece no aplicativo do seu banco. O responsável recebe
    apenas o que o Pix informa a qualquer recebedor, como o nome de quem pagou e o valor, e usa isso só para registrar
    a contribuição.</p>
    <h3>Login com Google (opcional)</h3>
    ${google
      ? `<p>Quem quiser guardar os dados fora do navegador e usá-los em outro aparelho pode entrar com a conta Google. O
    Google pede a sua autorização para o escopo <em>drive.appdata</em>: com ele, o site só consegue ver, criar e apagar
    os próprios dados numa pasta oculta do app no seu Google Drive, e nenhum outro arquivo seu.</p>
    <ul>
      <li><strong>O que vai para o seu Drive:</strong> um arquivo (simulados_anpec.json) com os simulados, a Revisão e a
        data em que o histórico foi apagado, se for o caso.</li>
      <li><strong>O que fica no navegador:</strong> o seu e-mail e o seu nome da conta Google, para mostrar com quem você
        entrou, e um acesso temporário (de cerca de 1 hora) fornecido pelo Google.</li>
      <li><strong>O que o responsável recebe:</strong> nada. Não há servidor nosso no meio: o navegador fala direto com o
        Google, e os dados ficam na sua conta.</li>
      <li><strong>Base legal:</strong> o seu consentimento (art. 7º, I), dado ao entrar e autorizar no Google.</li>
      <li><strong>Como desfazer:</strong> em Conta → "Apagar do Drive e sair". Você também pode remover o acesso do app
        em Google Drive → Configurações → Gerenciar apps, ou em myaccount.google.com → Segurança.</li>
    </ul>`
      : '<p>O login está desligado. Se ele voltar a ser oferecido, esta política será atualizada antes.</p>'}

    <h2>4. Serviços de terceiros</h2>
    <p>Ao abrir o site, o seu navegador se conecta a serviços que o fazem funcionar:</p>
    <ul>
      <li><strong>GitHub Pages</strong> (GitHub, Inc., Estados Unidos): hospedagem do site;</li>
      <li><strong>Google Fonts</strong> (Google, Estados Unidos): a fonte do texto;</li>
      <li><strong>jsDelivr</strong>: a biblioteca que desenha as fórmulas matemáticas (KaTeX);</li>
      ${planilha
        ? '<li><strong>Google Apps Script</strong>: as médias da comunidade, o placar dos desafios e as sugestões;</li>'
        : '<li><strong>Supabase</strong>: as médias da comunidade (leitura e, se você optar, envio);</li>'}
      <li><strong>Google Forms</strong>: apenas quando você reporta um erro.</li>
      ${google ? '<li><strong>Google (login e Google Drive)</strong>: apenas se você entrar com Google.</li>' : ''}
    </ul>
    <p>Como em qualquer acesso à internet, esses serviços recebem dados técnicos da conexão, como o endereço IP, o
    navegador e o horário, e os tratam conforme as próprias políticas de privacidade. Alguns ficam fora do Brasil; a
    transferência internacional acontece porque é necessária para o site funcionar (art. 33 da LGPD). O responsável
    não recebe esses registros de acesso.</p>

    <h2>5. Cookies</h2>
    <p>O site não usa cookies. O armazenamento local descrito no item 2 serve só para o funcionamento do site: não há
    publicidade, criação de perfis nem venda de dados.</p>

    <h2>6. Por quanto tempo</h2>
    <ul>
      <li><strong>No seu navegador:</strong> até você apagar.</li>
      ${google ? '<li><strong>No seu Google Drive:</strong> até você apagar ou remover o acesso do app.</li>' : ''}
      <li><strong>Médias da comunidade:</strong> enquanto o projeto existir, porque alimentam estatísticas agregadas.
        Podem ser excluídos a pedido (veja o item 7).</li>
      ${planilha ? '<li><strong>Placar dos desafios:</strong> enquanto o projeto existir, ou até você pedir a exclusão.</li>' : ''}
      ${planilha ? '<li><strong>Sugestões e problemas:</strong> a mensagem, enquanto servir de registro das mudanças no site; o e-mail, só até a resposta.</li>' : ''}
      <li><strong>Avisos de erro:</strong> enquanto servirem de registro das correções feitas no banco de questões.</li>
    </ul>

    <h2>7. Seus direitos</h2>
    <p>A LGPD (art. 18) garante a você, entre outros, os direitos de: confirmar se tratamos dados seus e acessá-los;
    corrigi-los; pedir anonimização, bloqueio ou eliminação; pedir a portabilidade; saber com quem foram
    compartilhados; e revogar o consentimento.</p>
    <p>Os dados do seu navegador você mesmo consulta, exporta e apaga. Para os resultados já enviados às médias, faça
    o pedido ${contato(cfg)} informando o <strong>código anônimo do navegador</strong>, que aparece em Desempenho, na
    seção Seus dados: como não sabemos quem você é, esse código é o único jeito de encontrar os seus registros. A
    resposta vem em até 15 dias. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</p>

    <h2>8. Segurança</h2>
    <p>O site usa conexão segura (HTTPS). O banco de dados só aceita, de quem visita, o envio de resultados, de
    avisos de erro e de sugestões e a leitura de médias agregadas: ninguém consegue ler os envios individuais de outra pessoa${planilha ? ', exceto o placar de um desafio, que aparece para quem tem o link dele' : ''}.</p>

    <h2>9. Público</h2>
    <p>O site é feito para candidatos ao Exame ANPEC, em geral estudantes de graduação ou graduados. Não coletamos de
    propósito dados de crianças ou adolescentes.</p>

    <h2>10. Mudanças nesta política</h2>
    <p>A data no topo mostra a última atualização. Mudanças importantes serão avisadas no site.</p>
    <p class="legal-rodape">Veja também os <a href="termos/">Termos de Uso</a>.</p>`
  );
}

export function htmlTermos(cfg) {
  const googleT = !!(cfg.google && typeof cfg.google.clientId === 'string' && cfg.google.clientId.trim());
  const planilhaT = !!(cfg.planilha && typeof cfg.planilha.url === 'string' && cfg.planilha.url.trim());
  return pagina(
    'Termos de Uso',
    `
    <p>Ao usar os Simulados ANPEC (<strong class="legal-url">br-ca.github.io/simulados</strong>), você concorda com estes termos.</p>

    <h2>1. O serviço</h2>
    <p>Os Simulados ANPEC são uma plataforma gratuita e independente de estudo para o Exame Nacional de Seleção da
    ANPEC, mantida por Bruno Castro Alves, <strong>sem vínculo com a ANPEC</strong>. As questões são de provas
    públicas do exame, reproduzidas com a fonte para fins educacionais, e a correção segue os gabaritos oficiais. A
    classificação por tema, as estatísticas, as dicas e os textos do site são do autor.</p>

    <h2>2. Sem garantia de resultado</h2>
    <ul>
      <li>O banco pode ter erros de transcrição, de figura ou de gabarito. Se achar um, use "Reportar erro".</li>
      <li>A posição estimada é uma aproximação feita com médias e desvios-padrão não oficiais; ela não prevê nem
        garante o seu resultado no exame.</li>
      <li>As dicas são orientações de estudo. Datas, regras e conteúdos valem sempre pelo edital oficial, publicado
        pela ANPEC.</li>
    </ul>

    <h2>3. Uso permitido</h2>
    <p>Você pode usar o site para estudar e compartilhar os links dele à vontade. Não é permitido:</p>
    <ul>
      <li>copiar o banco de questões em massa, inclusive por programas automáticos, para republicar ou vender;</li>
      <li>tentar burlar limites, invadir ou sobrecarregar o site ou o banco de dados;</li>
      <li>enviar conteúdo ofensivo, ilegal ou dados pessoais de outras pessoas nos avisos de erro${planilhaT ? ', nas sugestões ou nos nomes do placar dos desafios' : ''};</li>
      <li>se passar por outra pessoa no placar dos desafios.</li>
    </ul>
    ${planilhaT ? '<p>Nomes do placar e mensagens que desrespeitem estes termos podem ser apagados sem aviso.</p>' : ''}

    <h2>4. Propriedade intelectual</h2>
    <p>As questões pertencem aos seus autores e à ANPEC. O código, o design, a classificação das questões e os textos
    do site pertencem a Bruno Castro Alves, salvo indicação em contrário.</p>

    <h2>5. Os seus dados</h2>
    ${googleT
      ? `<p>O seu histórico fica no seu navegador. Entrar com Google é opcional: se você entrar, uma cópia fica numa pasta
    oculta do app no seu próprio Google Drive, e você pode usá-la em outro aparelho. Sem entrar, se os dados do
    navegador forem apagados, o histórico se perde: exporte um backup de vez em quando, em Desempenho.</p>
    <ul>
      <li>A conta Google é sua e segue os termos do Google. O site não vê a sua senha nem outros arquivos do Drive.</li>
      <li>A sincronização depende do Google e da sua conexão; o site não garante que ela funcione sempre. Para dados
        importantes, mantenha também um backup.</li>
      <li>Você pode sair e apagar a cópia do Drive quando quiser, em Conta.</li>
    </ul>`
      : `<p>O seu histórico fica só no seu navegador: se os dados do navegador forem apagados, ele se perde. Exporte um
    backup de vez em quando, em Desempenho.</p>`}
    <p>Como tratamos dados está na <a href="privacidade/">Política de Privacidade</a>.</p>

    <h2>6. Apoio via Pix</h2>
    <p>As contribuições são doações voluntárias para manter o projeto. Elas não dão acesso a conteúdo exclusivo: o
    site é igual para todos.</p>

    <h2>7. Disponibilidade</h2>
    <p>O site pode ficar fora do ar, mudar ou ser encerrado a qualquer momento, inclusive por falhas dos serviços que
    o hospedam. O autor não responde por decisões tomadas com base no site, na extensão permitida pela lei.</p>

    <h2>8. Mudanças e lei aplicável</h2>
    <p>Estes termos podem mudar; a data no topo mostra a última atualização. Eles seguem a legislação brasileira.</p>

    <h2>9. Contato</h2>
    <p>Dúvidas sobre estes termos: ${contato(cfg)}.</p>`
  );
}
