// =============================================================
// eventos.js — o que acontece quando um celular manda uma mensagem.
//
// Com Socket.IO, o navegador faz:   socket.emit('nomeDoEvento', dados, resposta)
// e aqui no servidor recebemos:     socket.on('nomeDoEvento', (dados, resposta) => ...)
// "resposta" é uma função que devolve { ok: true } ou { ok: false, erro }.
// =============================================================
const { Sala, salas, MIN_JOGADORES, MAX_JOGADORES } = require('./salas');
const { Partida } = require('./partida');
const { listarCasos } = require('./casos');
const { FonteOffline } = require('./fontes/offline');
const { criarProvedor } = require('./ia/provedor');

// Cria a fonte certa para o modo escolhido.
function criarFonte(sala) {
  if (sala.modo === 'ia') {
    const provedor = criarProvedor();
    if (!provedor) throw new Error('Modo IA indisponível: configure a chave de API no arquivo .env.');
    // Só carregamos o código da IA quando ele é usado.
    const { FonteIA } = require('./fontes/ia');
    return new FonteIA(provedor);
  }
  return new FonteOffline(sala.casoId);
}

function registrarEventos(io) {
  io.on('connection', (socket) => {
    // Guardamos em "socket.data" a qual sala este socket pertence.
    const salaAtual = () => salas.get(socket.data.codigo);
    const ehAnfitriao = (sala) => sala && sala.anfitriao.socketId === socket.id;

    // Embrulha cada evento: se der erro, responde { ok:false, erro } em vez de derrubar o servidor.
    const evento = (nome, fn) => {
      socket.on(nome, async (dados = {}, responder = () => {}) => {
        if (typeof responder !== 'function') responder = () => {};
        try {
          const extra = await fn(dados || {});
          responder({ ok: true, ...(extra || {}) });
        } catch (erro) {
          responder({ ok: false, erro: erro.message });
        }
      });
    };

    // Informações para a tela inicial.
    evento('info', () => ({ casos: listarCasos(), iaDisponivel: !!criarProvedor() }));

    // ---------- ANFITRIÃO ----------
    evento('criarSala', () => {
      const casos = listarCasos();
      if (casos.length === 0) throw new Error('Nenhum caso encontrado na pasta casos/.');
      const sala = new Sala(casos[0].id);
      sala.anfitriao.socketId = socket.id;
      socket.data.codigo = sala.codigo;
      sala.transmitir(io);
      return { codigo: sala.codigo, token: sala.anfitriao.token };
    });

    evento('configurar', ({ modo, casoId, rodadas }) => {
      const sala = salaAtual();
      if (!ehAnfitriao(sala)) throw new Error('Só o anfitrião pode configurar.');
      if (sala.status !== 'lobby') throw new Error('A partida já começou.');
      if (modo === 'offline' || modo === 'ia') sala.modo = modo;
      if (casoId && listarCasos().some((c) => c.id === casoId)) sala.casoId = casoId;
      const r = Number(rodadas);
      if (Number.isInteger(r) && r >= 1 && r <= 6) sala.rodadas = r;
      sala.transmitir(io);
    });

    evento('iniciar', async () => {
      const sala = salaAtual();
      if (!ehAnfitriao(sala)) throw new Error('Só o anfitrião pode iniciar.');
      if (sala.status !== 'lobby') throw new Error('A partida já começou.');
      if (sala.jogadores.length < MIN_JOGADORES) throw new Error(`São precisos pelo menos ${MIN_JOGADORES} jogadores.`);

      const partida = new Partida({
        fonte: criarFonte(sala),
        jogadores: sala.jogadores,
        rodadas: sala.rodadas,
        modo: sala.modo,
      });
      sala.status = 'carregando';
      sala.aviso = sala.modo === 'ia' ? 'A IA está escrevendo o mistério… isso leva alguns segundos.' : null;
      sala.transmitir(io);
      try {
        await partida.iniciar();
        sala.partida = partida;
        sala.status = 'jogo';
        sala.aviso = null;
      } catch (erro) {
        console.error('Erro ao iniciar partida:', erro.message);
        sala.status = 'lobby';
        sala.aviso = `Não foi possível começar: ${erro.message}`;
      }
      sala.transmitir(io);
    });

    evento('pularVez', () => {
      const sala = salaAtual();
      if (!ehAnfitriao(sala) || !sala.partida) throw new Error('Só o anfitrião pode fazer isso.');
      sala.partida.pularVez();
      sala.transmitir(io);
    });

    evento('irParaAcusacao', () => {
      const sala = salaAtual();
      if (!ehAnfitriao(sala) || !sala.partida) throw new Error('Só o anfitrião pode fazer isso.');
      sala.partida.iniciarAcusacao();
      sala.transmitir(io);
    });

    // Revela mesmo que alguém não tenha acusado (ex.: celular desligou).
    evento('revelarAgora', async () => {
      const sala = salaAtual();
      if (!ehAnfitriao(sala) || !sala.partida) throw new Error('Só o anfitrião pode fazer isso.');
      await revelar(sala);
    });

    evento('novaPartida', () => {
      const sala = salaAtual();
      if (!ehAnfitriao(sala)) throw new Error('Só o anfitrião pode fazer isso.');
      sala.partida = null;
      sala.status = 'lobby';
      sala.aviso = null;
      sala.transmitir(io);
    });

    evento('removerJogador', ({ id }) => {
      const sala = salaAtual();
      if (!ehAnfitriao(sala)) throw new Error('Só o anfitrião pode fazer isso.');
      if (sala.status !== 'lobby') throw new Error('Só dá para remover jogadores antes de começar.');
      const jogador = sala.jogadores.find((j) => j.id === id);
      if (jogador && jogador.socketId) io.to(jogador.socketId).emit('removido');
      sala.jogadores = sala.jogadores.filter((j) => j.id !== id);
      sala.transmitir(io);
    });

    // ---------- JOGADOR ----------
    evento('entrar', ({ codigo, apelido }) => {
      const sala = salas.get(String(codigo || '').trim().toUpperCase());
      if (!sala) throw new Error('Sala não encontrada. Confira o código.');
      const nome = String(apelido || '').trim().slice(0, 16);
      if (!nome) throw new Error('Escolha um apelido.');
      if (sala.status !== 'lobby') throw new Error('A partida já começou.');
      if (sala.jogadores.length >= MAX_JOGADORES) throw new Error(`A sala está cheia (máximo ${MAX_JOGADORES}).`);
      if (sala.jogadores.some((j) => j.nome.toLowerCase() === nome.toLowerCase())) {
        throw new Error('Já tem alguém com esse apelido.');
      }
      const jogador = sala.adicionarJogador(nome, socket.id);
      socket.data.codigo = sala.codigo;
      sala.transmitir(io);
      return { codigo: sala.codigo, token: jogador.token };
    });

    evento('acao', async (acao) => {
      const sala = salaAtual();
      const jogador = sala && sala.jogadorPorSocket(socket.id);
      if (!jogador || !sala.partida) throw new Error('Você não está numa partida.');
      const promessa = sala.partida.agir(jogador.id, acao);
      sala.transmitir(io); // mostra "pensando…" enquanto a IA responde
      try {
        await promessa;
      } finally {
        sala.transmitir(io);
      }
    });

    evento('acusar', async (acusacao) => {
      const sala = salaAtual();
      const jogador = sala && sala.jogadorPorSocket(socket.id);
      if (!jogador || !sala.partida) throw new Error('Você não está numa partida.');
      const todosAcusaram = sala.partida.acusar(jogador.id, acusacao);
      sala.transmitir(io);
      if (todosAcusaram) await revelar(sala);
    });

    // ---------- RECONEXÃO ----------
    // O celular guarda { codigo, token }. Se a tela apagar e a conexão cair,
    // ao voltar ele manda isso e retoma o lugar na sala.
    evento('reconectar', ({ codigo, token }) => {
      const sala = salas.get(codigo);
      if (!sala) throw new Error('A sala não existe mais.');
      if (sala.anfitriao.token === token) {
        sala.anfitriao.socketId = socket.id;
      } else {
        const jogador = sala.jogadores.find((j) => j.token === token);
        if (!jogador) throw new Error('Você não está mais nesta sala.');
        jogador.socketId = socket.id;
        jogador.conectado = true;
      }
      socket.data.codigo = sala.codigo;
      sala.transmitir(io);
    });

    socket.on('disconnect', () => {
      const sala = salaAtual();
      if (!sala) return;
      const jogador = sala.jogadorPorSocket(socket.id);
      if (jogador) {
        jogador.conectado = false;
        jogador.socketId = null;
      }
      if (sala.anfitriao.socketId === socket.id) sala.anfitriao.socketId = null;
      sala.transmitir(io);
    });

    async function revelar(sala) {
      const promessa = sala.partida.revelar();
      sala.aviso = 'Revelando a verdade…';
      sala.transmitir(io);
      try {
        await promessa;
      } catch (erro) {
        console.error('Erro ao revelar:', erro.message);
        throw new Error('Não foi possível revelar agora. Tente de novo pelo anfitrião.');
      } finally {
        sala.aviso = null;
        sala.transmitir(io);
      }
    }
  });
}

module.exports = { registrarEventos };
