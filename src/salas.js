// =============================================================
// salas.js — guarda as salas abertas e os jogadores de cada uma.
//
// Tudo fica na MEMÓRIA do servidor (num Map). Se você fechar o
// servidor, as salas somem. Para um jogo entre amigos, tudo bem!
// =============================================================
const crypto = require('crypto');

const MIN_JOGADORES = 2;
const MAX_JOGADORES = 6;
// Sem I e O, para ninguém confundir com 1 e 0.
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

const salas = new Map(); // código -> Sala

function gerarCodigo() {
  let codigo;
  do {
    codigo = Array.from({ length: 4 }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join('');
  } while (salas.has(codigo));
  return codigo;
}

// Um "token" é uma senha aleatória que fica guardada no celular.
// Com ela o jogador volta para a sala se a conexão cair.
const novoToken = () => crypto.randomUUID();

class Sala {
  constructor(casoPadrao) {
    this.codigo = gerarCodigo();
    this.anfitriao = { token: novoToken(), socketId: null };
    this.jogadores = []; // { id, token, nome, socketId, conectado }
    this.modo = 'offline';
    this.casoId = casoPadrao;
    this.rodadas = 3;
    this.partida = null;
    this.status = 'lobby'; // lobby | carregando | jogo
    this.aviso = null; // mensagem para todos (ex.: erro da IA)
    this.criadaEm = Date.now();
    salas.set(this.codigo, this);
  }

  adicionarJogador(nome, socketId) {
    const id = crypto.randomBytes(4).toString('hex');
    const jogador = { id, token: novoToken(), nome, socketId, conectado: true };
    this.jogadores.push(jogador);
    return jogador;
  }

  jogadorPorSocket(socketId) {
    return this.jogadores.find((j) => j.socketId === socketId);
  }

  // Monta o "estado" que cada tela recebe. O anfitrião vê a visão pública;
  // cada jogador vê a visão pública + o próprio caderno secreto.
  visaoPara(jogador) {
    return {
      codigo: this.codigo,
      status: this.status,
      modo: this.modo,
      casoId: this.casoId,
      rodadas: this.rodadas,
      aviso: this.aviso,
      minJogadores: MIN_JOGADORES,
      maxJogadores: MAX_JOGADORES,
      jogadores: this.jogadores.map((j) => ({ id: j.id, nome: j.nome, conectado: j.conectado })),
      papel: jogador ? 'jogador' : 'anfitriao',
      eu: jogador ? { id: jogador.id, nome: jogador.nome } : null,
      partida: this.partida
        ? jogador
          ? this.partida.visaoJogador(jogador.id)
          : this.partida.visaoPublica()
        : null,
    };
  }

  // Envia a cada tela conectada o seu estado atualizado.
  transmitir(io) {
    if (this.anfitriao.socketId) io.to(this.anfitriao.socketId).emit('estado', this.visaoPara(null));
    for (const j of this.jogadores) {
      if (j.socketId) io.to(j.socketId).emit('estado', this.visaoPara(j));
    }
  }
}

// Apaga salas abandonadas há mais de 12 horas (para não acumular memória).
setInterval(() => {
  const limite = Date.now() - 12 * 60 * 60 * 1000;
  for (const [codigo, sala] of salas) if (sala.criadaEm < limite) salas.delete(codigo);
}, 60 * 60 * 1000).unref();

module.exports = { Sala, salas, MIN_JOGADORES, MAX_JOGADORES };
