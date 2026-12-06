// =============================================================
// ia/falso.js — uma "IA de mentira" para testes.
// Não usa internet nem custa nada: devolve respostas prontas.
// Use PROVEDOR_IA=falso no .env para experimentar o modo IA.
// =============================================================
const { carregarCaso, listarCasos } = require('../casos');

// Estimativa grosseira: 1 token ≈ 4 caracteres.
const tokens = (texto) => Math.ceil(texto.length / 4);

class ProvedorFalso {
  async gerar({ sistema, mensagens, tarefa }) {
    const ultima = mensagens[mensagens.length - 1].content;
    let texto;
    if (tarefa === 'criar-caso') {
      // "Inventa" um caso reaproveitando o primeiro caso pronto.
      const caso = carregarCaso(listarCasos()[0].id);
      texto = JSON.stringify({ ...caso, id: 'caso-teste', titulo: `[Teste] ${caso.titulo}` });
    } else if (tarefa === 'interrogar') {
      texto = '(IA de teste) Eu não sei de nada, detetive. Estava longe daqui.';
    } else if (tarefa === 'examinar') {
      texto = `(IA de teste) Você vasculha o lugar e encontra algo. ${ultima.split('PISTA:')[1] || ''}`.trim();
    } else {
      texto = '(IA de teste) A verdade finalmente veio à tona.';
    }
    await new Promise((r) => setTimeout(r, 30)); // finge que pensou
    return { texto, tokensEntrada: tokens(sistema + ultima), tokensSaida: tokens(texto) };
  }
}

module.exports = { ProvedorFalso };
