// =============================================================
// partida.js — as REGRAS do jogo (iguais nos dois modos).
//
// Cuida de: turnos, rodadas, caderno secreto de cada jogador,
// pistas compartilhadas, diário público, acusações e pontuação.
// Quem "inventa" o conteúdo é a fonte (offline ou IA).
// =============================================================

const PONTOS = { culpado: 3, arma: 1, motivo: 1 };
const LIMITE_PERGUNTA = 200; // caracteres

class Partida {
  constructor({ fonte, jogadores, rodadas, modo }) {
    this.fonte = fonte;
    this.modo = modo; // 'offline' ou 'ia'
    // "ordem" é a sequência de turnos: uma lista de ids de jogadores.
    this.ordem = jogadores.map((j) => j.id);
    this.nomes = Object.fromEntries(jogadores.map((j) => [j.id, j.nome]));
    this.rodadas = rodadas;
    this.rodadaAtual = 1;
    this.vezIndice = 0;
    this.fase = 'preparando'; // preparando -> investigacao -> acusacao -> fim
    this.caso = null; // só a parte PÚBLICA do caso
    this.log = []; // diário que todo mundo vê
    this.cadernos = Object.fromEntries(this.ordem.map((id) => [id, []])); // pistas secretas
    this.compartilhadas = [];
    this.historico = {}; // perguntas já feitas a cada suspeito (a IA usa)
    this.acusacoes = {};
    this.resultado = null;
    this.ocupado = false; // true enquanto esperamos a fonte (ex.: a IA) responder
    this.contadorPistas = 0;
  }

  get vez() {
    return this.ordem[this.vezIndice];
  }

  async iniciar() {
    const { publico, secretasPorJogador } = await this.fonte.preparar(this.ordem.length);
    this.caso = publico;
    secretasPorJogador.forEach((pistas, i) => {
      for (const texto of pistas) this.anotar(this.ordem[i], texto, 'Pista secreta inicial');
    });
    this.registrar('narracao', publico.introducao);
    this.registrar('sistema', `Vez de ${this.nomes[this.vez]}. Rodada 1 de ${this.rodadas}.`);
    this.fase = 'investigacao';
  }

  registrar(tipo, texto, extra = {}) {
    this.log.push({ tipo, texto, ...extra });
  }

  anotar(jogadorId, texto, origem) {
    this.contadorPistas += 1;
    this.cadernos[jogadorId].push({ id: `p${this.contadorPistas}`, texto, origem });
  }

  // Executa a ação do jogador da vez. Lança um Error com mensagem
  // amigável se algo estiver errado (o servidor mostra ao jogador).
  async agir(jogadorId, acao) {
    if (this.fase !== 'investigacao') throw new Error('Não é hora de investigar.');
    if (jogadorId !== this.vez) throw new Error('Calma, detetive: não é a sua vez.');
    if (this.ocupado) throw new Error('Aguarde a resposta anterior.');
    const nome = this.nomes[jogadorId];

    this.ocupado = true;
    try {
      if (acao.tipo === 'interrogar') {
        const suspeito = this.caso.suspeitos.find((s) => s.id === acao.alvo);
        if (!suspeito) throw new Error('Escolha um suspeito.');
        const pergunta = String(acao.pergunta || '').trim().slice(0, LIMITE_PERGUNTA);
        if (this.modo === 'ia' && !pergunta) throw new Error('Escreva uma pergunta.');
        const historico = this.historico[suspeito.id] || [];
        const resposta = await this.fonte.interrogar({ suspeitoId: suspeito.id, pergunta, historico, jogadorNome: nome });
        historico.push({ pergunta, resposta });
        this.historico[suspeito.id] = historico;
        this.registrar('depoimento', resposta, { autor: nome, suspeito: suspeito.nome, pergunta });
      } else if (acao.tipo === 'examinar') {
        const local = this.caso.locais.find((l) => l.id === acao.alvo);
        if (!local) throw new Error('Escolha um local.');
        const { texto, nova } = await this.fonte.examinar({ localId: local.id, jogadorNome: nome });
        if (nova) {
          // A pista vai SÓ para o caderno de quem examinou.
          this.anotar(jogadorId, texto, local.nome);
          this.registrar('acao', `${nome} examinou ${local.nome} e anotou algo no caderno.`);
        } else {
          this.registrar('acao', `${nome} examinou ${local.nome}, mas não achou nada novo.`);
        }
      } else if (acao.tipo === 'compartilhar') {
        const pista = this.cadernos[jogadorId].find((p) => p.id === acao.pistaId);
        if (!pista) throw new Error('Escolha uma pista do seu caderno.');
        if (pista.compartilhada) throw new Error('Essa pista já foi compartilhada.');
        pista.compartilhada = true;
        this.compartilhadas.push({ texto: pista.texto, origem: pista.origem, autor: nome });
        this.registrar('pista', pista.texto, { autor: nome });
      } else {
        throw new Error('Ação desconhecida.');
      }
    } finally {
      // "finally" roda sempre, com ou sem erro: assim nunca travamos o jogo.
      this.ocupado = false;
    }
    this.avancarVez();
  }

  avancarVez() {
    this.vezIndice += 1;
    if (this.vezIndice >= this.ordem.length) {
      this.vezIndice = 0;
      this.rodadaAtual += 1;
    }
    if (this.rodadaAtual > this.rodadas) {
      this.iniciarAcusacao();
    } else {
      this.registrar('sistema', `Vez de ${this.nomes[this.vez]}. Rodada ${this.rodadaAtual} de ${this.rodadas}.`);
    }
  }

  pularVez() {
    if (this.fase !== 'investigacao' || this.ocupado) return;
    this.registrar('sistema', `${this.nomes[this.vez]} passou a vez.`);
    this.avancarVez();
  }

  iniciarAcusacao() {
    if (this.fase !== 'investigacao') return;
    this.fase = 'acusacao';
    this.registrar('sistema', 'A investigação acabou! Hora de cada detetive fazer sua acusação.');
  }

  // Retorna true se todos já acusaram (aí o servidor chama revelar()).
  acusar(jogadorId, { culpado, arma, motivo }) {
    if (this.fase !== 'acusacao') throw new Error('Ainda não é hora de acusar.');
    if (!this.ordem.includes(jogadorId)) throw new Error('Você não está nesta partida.');
    if (this.acusacoes[jogadorId]) throw new Error('Você já fez sua acusação.');
    const existe = (lista, id) => lista.some((x) => x.id === id);
    if (!existe(this.caso.suspeitos, culpado) || !existe(this.caso.armas, arma) || !existe(this.caso.motivos, motivo)) {
      throw new Error('Escolha culpado, arma e motivo.');
    }
    this.acusacoes[jogadorId] = { culpado, arma, motivo };
    this.registrar('sistema', `${this.nomes[jogadorId]} fez sua acusação.`);
    return this.ordem.every((id) => this.acusacoes[id]);
  }

  // Confere as acusações, calcula os pontos e pede à fonte o texto final.
  async revelar() {
    if (this.fase !== 'acusacao' || this.ocupado) return;
    this.ocupado = true;
    try {
      const sol = this.fonte.solucao();
      const nomeDe = (lista, id) => (lista.find((x) => x.id === id) || {}).nome || '—';
      const placar = this.ordem.map((id) => {
        const a = this.acusacoes[id];
        const acertos = {
          culpado: !!a && a.culpado === sol.culpado,
          arma: !!a && a.arma === sol.arma,
          motivo: !!a && a.motivo === sol.motivo,
        };
        const pontos = Object.keys(PONTOS).reduce((soma, k) => soma + (acertos[k] ? PONTOS[k] : 0), 0);
        return {
          id,
          nome: this.nomes[id],
          acusacao: a
            ? {
                culpado: nomeDe(this.caso.suspeitos, a.culpado),
                arma: nomeDe(this.caso.armas, a.arma),
                motivo: nomeDe(this.caso.motivos, a.motivo),
              }
            : null,
          acertos,
          pontos,
        };
      });
      placar.sort((x, y) => y.pontos - x.pontos);

      const texto = await this.fonte.revelar({ placar });
      this.resultado = {
        texto,
        solucao: {
          culpado: nomeDe(this.caso.suspeitos, sol.culpado),
          arma: nomeDe(this.caso.armas, sol.arma),
          motivo: nomeDe(this.caso.motivos, sol.motivo),
        },
        placar,
      };
      this.fase = 'fim';
    } finally {
      this.ocupado = false;
    }
  }

  // O que TODOS podem ver (anfitrião e jogadores).
  visaoPublica() {
    return {
      fase: this.fase,
      modo: this.modo,
      caso: this.caso,
      rodadaAtual: Math.min(this.rodadaAtual, this.rodadas),
      rodadas: this.rodadas,
      vez: this.fase === 'investigacao' ? this.vez : null,
      ocupado: this.ocupado,
      log: this.log,
      compartilhadas: this.compartilhadas,
      jaAcusaram: Object.keys(this.acusacoes),
      resultado: this.resultado, // só existe no fim
      custo: this.fonte.custo(),
    };
  }

  // O que só ESTE jogador vê: o próprio caderno.
  visaoJogador(jogadorId) {
    return {
      ...this.visaoPublica(),
      caderno: this.cadernos[jogadorId] || [],
      minhaAcusacao: this.acusacoes[jogadorId] || null,
    };
  }
}

module.exports = { Partida, PONTOS, LIMITE_PERGUNTA };
