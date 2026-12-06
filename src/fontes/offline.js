// =============================================================
// fontes/offline.js — a "fonte" do modo SEM IA.
//
// Uma "fonte" é quem responde às ações dos jogadores. A Partida
// (src/partida.js) não sabe se está falando com um arquivo JSON
// ou com uma IA: ela só chama estes métodos:
//
//   preparar(qtdJogadores) -> { publico, secretasPorJogador }
//   interrogar({ suspeitoId, pergunta, historico }) -> texto
//   examinar({ localId }) -> { texto, nova }
//   revelar({ acusacoes }) -> texto
//   solucao() -> { culpado, arma, motivo }
//   custo() -> null ou { usd, tokensEntrada, tokensSaida }
//
// A fonte de IA (fontes/ia.js) tem exatamente os mesmos métodos.
// =============================================================
const { carregarCaso, publicoDoCaso, distribuirPistas } = require('../casos');

class FonteOffline {
  constructor(casoId) {
    this.casoId = casoId;
    this.caso = null;
    // Contadores: quantos depoimentos/pistas já foram revelados.
    this.proximoDepoimento = {};
    this.proximaPista = {};
  }

  async preparar(quantidadeJogadores) {
    this.caso = carregarCaso(this.casoId);
    return {
      publico: publicoDoCaso(this.caso),
      secretasPorJogador: distribuirPistas(this.caso.pistasSecretas, quantidadeJogadores),
    };
  }

  async interrogar({ suspeitoId }) {
    const suspeito = this.caso.suspeitos.find((s) => s.id === suspeitoId);
    const i = this.proximoDepoimento[suspeitoId] || 0;
    if (i >= suspeito.depoimentos.length) {
      return 'Já disse tudo o que sabia, detetive. Agora me deixe em paz.';
    }
    this.proximoDepoimento[suspeitoId] = i + 1;
    return suspeito.depoimentos[i];
  }

  async examinar({ localId }) {
    const local = this.caso.locais.find((l) => l.id === localId);
    const i = this.proximaPista[localId] || 0;
    if (i >= local.pistas.length) {
      return { texto: 'Você vasculha cada canto, mas não há mais nada de útil aqui.', nova: false };
    }
    this.proximaPista[localId] = i + 1;
    return { texto: local.pistas[i], nova: true };
  }

  async revelar() {
    return this.caso.solucao.explicacao;
  }

  solucao() {
    return this.caso.solucao;
  }

  custo() {
    return null; // modo offline é de graça :)
  }
}

module.exports = { FonteOffline };
