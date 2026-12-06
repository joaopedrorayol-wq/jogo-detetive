// =============================================================
// app.js — roda no NAVEGADOR (celular ou computador).
//
// Como funciona:
//  1. Conecta ao servidor com Socket.IO.
//  2. Sempre que algo muda, o servidor manda um "estado".
//  3. A função render() redesenha a tela a partir desse estado.
//  4. Quando o jogador clica em algo, mandamos um evento ao servidor.
//
// O navegador NUNCA decide nada importante (quem é o culpado, de
// quem é a vez...). Ele só mostra o que o servidor mandou.
// =============================================================

const socket = io();
const app = document.getElementById('app');

let estado = null; // último estado recebido do servidor
let info = { casos: [], iaDisponivel: false };
let aba = 'diario'; // aba aberta na tela do jogador
let acaoEscolhida = 'interrogar';
let enderecoServidor = '';

// ---------- Sessão salva no celular (para reconectar) ----------
const CHAVE_SESSAO = 'detetive-sessao';
const salvarSessao = (s) => localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s));
const lerSessao = () => {
  try { return JSON.parse(localStorage.getItem(CHAVE_SESSAO)); } catch { return null; }
};
const apagarSessao = () => localStorage.removeItem(CHAVE_SESSAO);

// ---------- Utilidades ----------

// "Escapa" texto antes de colocar no HTML. Sem isso, alguém poderia
// usar um apelido como <script>...</script> e bagunçar a tela dos outros.
function esc(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

let timerToast;
function toast(mensagem) {
  const el = document.getElementById('toast');
  el.textContent = mensagem;
  el.hidden = false;
  clearTimeout(timerToast);
  timerToast = setTimeout(() => (el.hidden = true), 3500);
}

// Envia um evento e espera a resposta do servidor. Mostra o erro, se houver.
function enviar(evento, dados = {}) {
  return new Promise((resolve) => {
    socket.timeout(60000).emit(evento, dados, (falhou, resposta) => {
      if (falhou) {
        toast('O servidor não respondeu.');
        return resolve({ ok: false });
      }
      if (!resposta.ok) toast(resposta.erro);
      resolve(resposta);
    });
  });
}

const nomeDoJogador = (id) => (estado.jogadores.find((j) => j.id === id) || {}).nome || '?';

// ---------- Conexão ----------
socket.on('connect', async () => {
  document.getElementById('offline').hidden = true;
  info = await enviar('info');
  const sessao = lerSessao();
  if (sessao) {
    const r = await enviar('reconectar', sessao);
    if (r.ok) return; // o servidor vai mandar o estado
    apagarSessao();
  }
  estado = null;
  render();
});

socket.on('disconnect', () => {
  document.getElementById('offline').hidden = false;
});

socket.on('estado', (novo) => {
  estado = novo;
  render();
});

socket.on('removido', () => {
  apagarSessao();
  estado = null;
  toast('Você foi removido da sala.');
  render();
});

fetch('/endereco').then((r) => r.json()).then((d) => (enderecoServidor = d.url)).catch(() => {});

// ---------- Desenho da tela ----------

function render() {
  // Guardamos o que a pessoa estava digitando, para não perder ao redesenhar.
  const guardados = {};
  app.querySelectorAll('[data-guardar]').forEach((el) => (guardados[el.id] = el.value));
  const focado = document.activeElement && document.activeElement.id;

  app.className = estado && estado.papel === 'anfitriao' && estado.status === 'jogo' ? 'largo' : '';
  app.innerHTML = escolherTela();

  for (const [id, valor] of Object.entries(guardados)) {
    const el = document.getElementById(id);
    if (el && valor !== undefined && el.tagName !== 'SELECT') el.value = valor;
    else if (el && [...el.options].some((o) => o.value === valor)) el.value = valor;
  }
  if (focado && document.getElementById(focado)) document.getElementById(focado).focus();

  // Rola o diário para a última mensagem.
  app.querySelectorAll('.diario.alto').forEach((d) => (d.scrollTop = d.scrollHeight));
}

function escolherTela() {
  if (!estado) return telaInicio();
  if (estado.status === 'carregando') return telaCarregando();
  const anfitriao = estado.papel === 'anfitriao';
  if (estado.status === 'lobby') return anfitriao ? telaLobbyAnfitriao() : telaLobbyJogador();
  const p = estado.partida;
  if (p.fase === 'fim') return telaResultado();
  if (anfitriao) return telaAnfitriaoJogo();
  if (p.fase === 'acusacao') return telaAcusacao();
  return telaJogadorInvestigacao();
}

// ----- Tela inicial: criar ou entrar -----
function telaInicio() {
  const salaDoLink = new URLSearchParams(location.search).get('sala') || '';
  return `
    <h1 class="titulo-jogo">Detetive Noir</h1>
    <p class="subtitulo">A cidade dorme. O crime, não.</p>

    <section class="cartao">
      <h2>Entrar numa sala</h2>
      <label for="codigo">Código da sala</label>
      <input id="codigo" data-guardar class="codigo-input" maxlength="4" autocomplete="off" value="${esc(salaDoLink)}" placeholder="ABCD">
      <label for="apelido">Seu apelido</label>
      <input id="apelido" data-guardar maxlength="16" autocomplete="nickname" placeholder="Ex.: Sam Spade">
      <button class="principal cheio" data-acao="entrar">Entrar</button>
    </section>

    <section class="cartao">
      <h2>Ser o anfitrião</h2>
      <p class="apagado pequeno">Abra num computador ou num celular que fique à vista de todos. Esta tela mostra a história e controla a partida.</p>
      <button class="cheio" data-acao="criarSala">Criar sala</button>
    </section>`;
}

function telaCarregando() {
  return `
    <h1 class="titulo-jogo">Detetive Noir</h1>
    <div class="cartao centro">
      <p class="pensando">${esc(estado.aviso || 'Preparando o caso')}</p>
    </div>`;
}

// ----- Lobby do anfitrião -----
function telaLobbyAnfitriao() {
  const n = estado.jogadores.length;
  const casos = info.casos
    .map((c) => `<option value="${esc(c.id)}" ${c.id === estado.casoId ? 'selected' : ''}>${esc(c.titulo)}</option>`)
    .join('');
  const casoAtual = info.casos.find((c) => c.id === estado.casoId);
  const rodadas = [1, 2, 3, 4, 5, 6]
    .map((r) => `<option value="${r}" ${r === estado.rodadas ? 'selected' : ''}>${r}</option>`)
    .join('');

  return `
    <section class="cartao centro">
      <p class="apagado">Código da sala</p>
      <p class="codigo-sala">${esc(estado.codigo)}</p>
      <img class="qr" src="/qr.svg?sala=${esc(estado.codigo)}" alt="QR code para entrar">
      <p class="apagado pequeno">Leia o QR code ou abra <strong>${esc(enderecoServidor)}</strong> no celular.</p>
    </section>

    ${estado.aviso ? `<p class="aviso">${esc(estado.aviso)}</p>` : ''}

    <section class="cartao">
      <h2>Detetives (${n}/${estado.maxJogadores})</h2>
      ${n === 0 ? '<p class="apagado">Ninguém entrou ainda…</p>' : ''}
      <ul class="lista-jogadores">
        ${estado.jogadores
          .map(
            (j) => `<li><span class="ponto ${j.conectado ? '' : 'off'}"></span><span class="nome">${esc(j.nome)}</span>
              <button class="mini perigo" data-acao="removerJogador" data-id="${esc(j.id)}">remover</button></li>`
          )
          .join('')}
      </ul>
    </section>

    <section class="cartao">
      <h2>Modo de jogo</h2>
      <div class="opcoes-modo">
        <label class="opcao"><input type="radio" name="modo" value="offline" ${estado.modo === 'offline' ? 'checked' : ''}>
          <span><strong>Casos prontos (sem IA)</strong><br><span class="apagado pequeno">Funciona sem internet.</span></span></label>
        <label class="opcao ${info.iaDisponivel ? '' : 'desligada'}"><input type="radio" name="modo" value="ia" ${estado.modo === 'ia' ? 'checked' : ''} ${info.iaDisponivel ? '' : 'disabled'}>
          <span><strong>IA narradora</strong><br><span class="apagado pequeno">${
            info.iaDisponivel ? 'Um mistério inédito a cada partida. Usa a API (tem custo).' : 'Indisponível: configure a chave no arquivo .env.'
          }</span></span></label>
      </div>
      ${
        estado.modo === 'offline'
          ? `<label for="caso">Caso</label><select id="caso">${casos}</select>
             ${casoAtual ? `<p class="apagado pequeno">${esc(casoAtual.resumo)}</p>` : ''}`
          : ''
      }
      <label for="rodadas">Rodadas (cada detetive age 1 vez por rodada)</label>
      <select id="rodadas">${rodadas}</select>
      <button class="principal cheio" data-acao="iniciar" ${n < estado.minJogadores ? 'disabled' : ''}>
        ${n < estado.minJogadores ? `Esperando ${estado.minJogadores - n} detetive(s)…` : 'Começar investigação'}
      </button>
    </section>`;
}

// ----- Lobby do jogador -----
function telaLobbyJogador() {
  return `
    <h1 class="titulo-jogo">Detetive Noir</h1>
    <section class="cartao centro">
      <p>Você é <strong>${esc(estado.eu.nome)}</strong> na sala</p>
      <p class="codigo-sala">${esc(estado.codigo)}</p>
      <p class="pensando">Aguardando o anfitrião começar</p>
    </section>
    ${estado.aviso ? `<p class="aviso">${esc(estado.aviso)}</p>` : ''}
    <section class="cartao">
      <h2>Detetives na sala</h2>
      <ul class="lista-jogadores">
        ${estado.jogadores.map((j) => `<li><span class="ponto ${j.conectado ? '' : 'off'}"></span><span class="nome">${esc(j.nome)}</span></li>`).join('')}
      </ul>
      <p class="apagado pequeno">Modo: ${estado.modo === 'ia' ? 'IA narradora' : 'caso pronto'} · ${estado.rodadas} rodada(s)</p>
    </section>
    <button class="perigo cheio" data-acao="sair">Sair da sala</button>`;
}

// ----- Pedaços reutilizados -----
function htmlDiario(log, alto) {
  return `<div class="diario ${alto ? 'alto' : ''}">${log.map(htmlEntrada).join('')}</div>`;
}

function htmlEntrada(e) {
  switch (e.tipo) {
    case 'narracao':
      return `<div class="papel">${esc(e.texto)}</div>`;
    case 'depoimento':
      return `<div class="entrada-depoimento">
        <div class="quem">${esc(e.autor)} interrogou <strong>${esc(e.suspeito)}</strong></div>
        ${e.pergunta ? `<div class="pergunta">“${esc(e.pergunta)}”</div>` : ''}
        <blockquote>${esc(e.texto)}</blockquote></div>`;
    case 'pista':
      return `<div class="entrada-pista">📌 <strong>${esc(e.autor)}</strong> compartilhou uma pista:<br>${esc(e.texto)}</div>`;
    case 'acao':
      return `<div class="entrada-acao">${esc(e.texto)}</div>`;
    default:
      return `<div class="entrada-sistema">— ${esc(e.texto)} —</div>`;
  }
}

function htmlCaso(caso) {
  return `
    <div class="papel">${esc(caso.introducao)}</div>
    <h3>Vítima</h3>
    <div class="ficha"><strong>${esc(caso.vitima.nome)}</strong><br>${esc(caso.vitima.descricao)}</div>
    <h3>Suspeitos</h3>
    ${caso.suspeitos.map((s) => `<div class="ficha"><strong>${esc(s.nome)}</strong><br>${esc(s.descricao)}</div>`).join('')}
    <h3>Locais</h3>
    ${caso.locais.map((l) => `<div class="ficha"><strong>${esc(l.nome)}</strong><br>${esc(l.descricao)}</div>`).join('')}`;
}

function htmlPistas(lista, vazio) {
  if (!lista.length) return `<p class="apagado">${vazio}</p>`;
  return lista
    .map(
      (p) => `<div class="pista-item ${p.compartilhada ? 'compartilhada' : ''}">${esc(p.texto)}
        <span class="origem">${esc(p.origem)}${p.autor ? ` · por ${esc(p.autor)}` : ''}${p.compartilhada ? ' · já compartilhada' : ''}</span></div>`
    )
    .join('');
}

function htmlCusto(custo) {
  if (!custo) return '';
  return `<p class="custo">Custo aproximado da IA: US$ ${custo.usd.toFixed(4)} · ${custo.tokensEntrada + custo.tokensSaida} tokens</p>`;
}

// ----- Tela do jogador durante a investigação -----
function telaJogadorInvestigacao() {
  const p = estado.partida;
  const minhaVez = p.vez === estado.eu.id;
  const status = minhaVez ? '<span class="sua-vez">Sua vez!</span>' : `Vez de ${esc(nomeDoJogador(p.vez))}`;

  const abas = [
    ['diario', 'Diário'],
    ['caderno', `Caderno (${p.caderno.length})`],
    ['publicas', `Pistas (${p.compartilhadas.length})`],
    ['caso', 'Caso'],
  ];
  let conteudo = '';
  if (aba === 'diario') conteudo = htmlDiario(p.log, false);
  if (aba === 'caderno') conteudo = `<p class="apagado pequeno">🔒 Só você vê estas pistas. Compartilhe as importantes!</p>` + htmlPistas(p.caderno, 'Seu caderno está vazio.');
  if (aba === 'publicas') conteudo = htmlPistas(p.compartilhadas, 'Ninguém compartilhou pistas ainda.');
  if (aba === 'caso') conteudo = htmlCaso(p.caso);

  return `
    <div class="status"><span>${esc(p.caso.titulo)}</span><span>Rodada ${p.rodadaAtual}/${p.rodadas} · ${status}</span></div>
    ${minhaVez ? htmlPainelAcao(p) : ''}
    ${p.ocupado ? '<p class="pensando">Investigando</p>' : ''}
    <nav class="abas">${abas.map(([id, nome]) => `<button class="${aba === id ? 'ativa' : ''}" data-acao="aba" data-aba="${id}">${nome}</button>`).join('')}</nav>
    <section class="aba-conteudo">${conteudo}</section>
    ${htmlCusto(p.custo)}`;
}

function htmlPainelAcao(p) {
  if (p.ocupado) return '';
  const tipos = [
    ['interrogar', '🗣️ Interrogar'],
    ['examinar', '🔍 Examinar'],
    ['compartilhar', '📌 Compartilhar'],
  ];
  let campos = '';
  if (acaoEscolhida === 'interrogar') {
    campos = `
      <label for="alvo-suspeito">Quem você quer interrogar?</label>
      <select id="alvo-suspeito" data-guardar>${p.caso.suspeitos.map((s) => `<option value="${esc(s.id)}">${esc(s.nome)}</option>`).join('')}</select>
      ${p.modo === 'ia' ? `<label for="pergunta">Sua pergunta</label><textarea id="pergunta" data-guardar maxlength="200" placeholder="Onde o senhor estava à meia-noite?"></textarea>` : ''}
      <button class="principal cheio" data-acao="fazer" data-tipo="interrogar">Interrogar</button>`;
  } else if (acaoEscolhida === 'examinar') {
    campos = `
      <label for="alvo-local">Qual local você quer examinar?</label>
      <select id="alvo-local" data-guardar>${p.caso.locais.map((l) => `<option value="${esc(l.id)}">${esc(l.nome)}</option>`).join('')}</select>
      <p class="apagado pequeno">O que você achar vai só para o seu caderno.</p>
      <button class="principal cheio" data-acao="fazer" data-tipo="examinar">Examinar</button>`;
  } else {
    const disponiveis = p.caderno.filter((x) => !x.compartilhada);
    campos = disponiveis.length
      ? `<label for="pista">Qual pista do seu caderno mostrar a todos?</label>
         <select id="pista" data-guardar>${disponiveis.map((x) => `<option value="${esc(x.id)}">${esc(x.texto.slice(0, 70))}${x.texto.length > 70 ? '…' : ''}</option>`).join('')}</select>
         <button class="principal cheio" data-acao="fazer" data-tipo="compartilhar">Compartilhar</button>`
      : '<p class="apagado">Você não tem pistas novas para compartilhar.</p>';
  }
  return `
    <section class="cartao">
      <h2>O que você vai fazer?</h2>
      <div class="linha">${tipos.map(([id, nome]) => `<button class="${acaoEscolhida === id ? 'escolhido' : ''}" data-acao="tipoAcao" data-tipo="${id}">${nome}</button>`).join('')}</div>
      ${campos}
    </section>`;
}

// ----- Tela de acusação (jogador) -----
function telaAcusacao() {
  const p = estado.partida;
  const faltam = estado.jogadores.filter((j) => !p.jaAcusaram.includes(j.id)).map((j) => esc(j.nome));
  const opcoes = (lista) => `<option value="">— escolha —</option>` + lista.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join('');

  const formulario = p.minhaAcusacao
    ? `<p class="aviso">Acusação registrada. Aguardando: ${faltam.join(', ') || 'revelação'}…</p>`
    : `<label for="acusar-culpado">Quem é o culpado?</label><select id="acusar-culpado" data-guardar>${opcoes(p.caso.suspeitos)}</select>
       <label for="acusar-arma">Com o quê?</label><select id="acusar-arma" data-guardar>${opcoes(p.caso.armas)}</select>
       <label for="acusar-motivo">Por quê?</label><select id="acusar-motivo" data-guardar>${opcoes(p.caso.motivos)}</select>
       <button class="principal cheio" data-acao="acusar">Fazer acusação</button>
       <p class="apagado pequeno">Culpado vale 3 pontos, arma 1 e motivo 1. Não dá para mudar depois!</p>`;

  return `
    <div class="status"><span>${esc(p.caso.titulo)}</span><span class="sua-vez">Acusação</span></div>
    <section class="cartao"><h2>J'accuse!</h2>${formulario}</section>
    <details class="cartao"><summary>Meu caderno (${p.caderno.length})</summary>${htmlPistas(p.caderno, 'Vazio.')}</details>
    <details class="cartao"><summary>Pistas compartilhadas (${p.compartilhadas.length})</summary>${htmlPistas(p.compartilhadas, 'Nenhuma.')}</details>
    <details class="cartao"><summary>Diário</summary>${htmlDiario(p.log, false)}</details>`;
}

// ----- Tela do anfitrião durante o jogo -----
function telaAnfitriaoJogo() {
  const p = estado.partida;
  const emAcusacao = p.fase === 'acusacao';
  const jogadores = estado.jogadores
    .map((j) => {
      const marca = emAcusacao ? (p.jaAcusaram.includes(j.id) ? ' ✔️' : ' …') : p.vez === j.id ? ' 🔎' : '';
      return `<li><span class="ponto ${j.conectado ? '' : 'off'}"></span><span class="nome">${esc(j.nome)}${marca}</span></li>`;
    })
    .join('');

  const controles = emAcusacao
    ? `<button class="cheio" data-acao="revelarAgora">Revelar agora</button>
       <p class="apagado pequeno">Use se alguém não conseguir acusar (por ex. o celular desligou).</p>`
    : `<button class="cheio" data-acao="pularVez" ${p.ocupado ? 'disabled' : ''}>Pular a vez de ${esc(nomeDoJogador(p.vez))}</button>
       <button class="cheio" data-acao="irParaAcusacao">Encerrar investigação</button>`;

  return `
    <div class="status"><span>Sala ${esc(estado.codigo)} · ${esc(p.caso.titulo)}</span>
      <span>${emAcusacao ? '<span class="sua-vez">Hora da acusação</span>' : `Rodada ${p.rodadaAtual}/${p.rodadas} · Vez de <strong>${esc(nomeDoJogador(p.vez))}</strong>`}</span></div>
    ${estado.aviso ? `<p class="aviso">${esc(estado.aviso)}</p>` : ''}
    <div class="colunas">
      <section class="cartao">
        <h2>Diário da investigação</h2>
        ${htmlDiario(p.log, true)}
        ${p.ocupado ? '<p class="pensando">Investigando</p>' : ''}
      </section>
      <aside>
        <section class="cartao"><h2>Detetives</h2><ul class="lista-jogadores">${jogadores}</ul>${controles}</section>
        <section class="cartao"><h2>Pistas compartilhadas</h2>${htmlPistas(p.compartilhadas, 'Nenhuma ainda.')}</section>
        <details class="cartao"><summary>Ficha do caso</summary>${htmlCaso(p.caso)}</details>
        ${htmlCusto(p.custo)}
      </aside>
    </div>`;
}

// ----- Resultado final -----
function telaResultado() {
  const r = estado.partida.resultado;
  const marca = (ok, texto) => `<span class="${ok ? 'certo' : 'errado'}">${esc(texto)}</span>`;
  const linhas = r.placar
    .map((x, i) => {
      const a = x.acusacao;
      const palpite = a
        ? `${marca(x.acertos.culpado, a.culpado)}<br>${marca(x.acertos.arma, a.arma)}<br>${marca(x.acertos.motivo, a.motivo)}`
        : '<span class="apagado">não acusou</span>';
      return `<tr><td>${i === 0 && x.pontos > 0 ? '🏆 ' : ''}${esc(x.nome)}</td><td>${palpite}</td><td><strong>${x.pontos}</strong></td></tr>`;
    })
    .join('');

  return `
    <h1 class="titulo-jogo">Caso encerrado</h1>
    <section class="cartao">
      <h2>A verdade</h2>
      <p><strong>Culpado:</strong> ${esc(r.solucao.culpado)}<br><strong>Arma:</strong> ${esc(r.solucao.arma)}<br><strong>Motivo:</strong> ${esc(r.solucao.motivo)}</p>
      <div class="papel">${esc(r.texto).replace(/\n/g, '<br>')}</div>
    </section>
    <section class="cartao">
      <h2>Placar</h2>
      <table class="placar"><tr><th>Detetive</th><th>Acusação</th><th>Pts</th></tr>${linhas}</table>
    </section>
    ${htmlCusto(estado.partida.custo)}
    ${estado.papel === 'anfitriao' ? '<button class="principal cheio" data-acao="novaPartida">Nova partida (mesmos detetives)</button>' : '<p class="apagado centro">O anfitrião pode começar uma nova partida.</p>'}`;
}

// ---------- Cliques e mudanças ----------
// Em vez de um "onclick" em cada botão, ouvimos cliques no app inteiro
// e olhamos o atributo data-acao do botão clicado ("delegação de eventos").

const valor = (id) => (document.getElementById(id) || {}).value;

app.addEventListener('click', async (ev) => {
  const botao = ev.target.closest('[data-acao]');
  if (!botao || botao.disabled) return;
  const acao = botao.dataset.acao;

  switch (acao) {
    case 'criarSala': {
      const r = await enviar('criarSala');
      if (r.ok) salvarSessao({ codigo: r.codigo, token: r.token });
      break;
    }
    case 'entrar': {
      const r = await enviar('entrar', { codigo: valor('codigo'), apelido: valor('apelido') });
      if (r.ok) {
        salvarSessao({ codigo: r.codigo, token: r.token });
        history.replaceState(null, '', '/'); // tira o ?sala= do endereço
      }
      break;
    }
    case 'sair':
      apagarSessao();
      location.reload();
      break;
    case 'iniciar':
      enviar('iniciar');
      break;
    case 'removerJogador':
      enviar('removerJogador', { id: botao.dataset.id });
      break;
    case 'aba':
      aba = botao.dataset.aba;
      render();
      break;
    case 'tipoAcao':
      acaoEscolhida = botao.dataset.tipo;
      render();
      break;
    case 'fazer': {
      const tipo = botao.dataset.tipo;
      const dados = { tipo };
      if (tipo === 'interrogar') Object.assign(dados, { alvo: valor('alvo-suspeito'), pergunta: valor('pergunta') });
      if (tipo === 'examinar') dados.alvo = valor('alvo-local');
      if (tipo === 'compartilhar') dados.pistaId = valor('pista');
      botao.disabled = true;
      const r = await enviar('acao', dados);
      if (r.ok) {
        const campo = document.getElementById('pergunta');
        if (campo) campo.value = '';
        // Depois de examinar, abre o caderno para a pessoa ver o que achou.
        aba = tipo === 'examinar' ? 'caderno' : 'diario';
        render();
      }
      break;
    }
    case 'acusar':
      enviar('acusar', { culpado: valor('acusar-culpado'), arma: valor('acusar-arma'), motivo: valor('acusar-motivo') });
      break;
    case 'pularVez':
    case 'irParaAcusacao':
    case 'revelarAgora':
      if (acao !== 'pularVez' && !confirm('Tem certeza?')) return;
      enviar(acao);
      break;
    case 'novaPartida':
      enviar('novaPartida');
      break;
  }
});

app.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.name === 'modo') enviar('configurar', { modo: el.value });
  if (el.id === 'caso') enviar('configurar', { casoId: el.value });
  if (el.id === 'rodadas') enviar('configurar', { rodadas: Number(el.value) });
});

// Enter no campo de apelido também entra na sala.
app.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && (ev.target.id === 'apelido' || ev.target.id === 'codigo')) {
    app.querySelector('[data-acao="entrar"]').click();
  }
});
