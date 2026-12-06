// =============================================================
// ia/provedor.js — escolhe qual empresa de IA usar.
//
// Todo provedor tem UM método só:
//   gerar({ sistema, mensagens, maxTokens, json, tarefa })
//     -> { texto, tokensEntrada, tokensSaida }
//
// Para trocar de OpenAI para Anthropic basta mudar PROVEDOR_IA no .env.
// Para adicionar outro provedor: crie um arquivo nesta pasta com o
// mesmo método "gerar" e acrescente um "case" abaixo.
// =============================================================

function criarProvedor() {
  const nome = (process.env.PROVEDOR_IA || 'openai').trim().toLowerCase();
  switch (nome) {
    case 'openai': {
      if (!process.env.OPENAI_API_KEY) return null;
      const { ProvedorOpenAI } = require('./openai');
      return new ProvedorOpenAI(process.env.OPENAI_API_KEY, process.env.OPENAI_MODELO || 'gpt-4o-mini');
    }
    case 'anthropic': {
      if (!process.env.ANTHROPIC_API_KEY) return null;
      const { ProvedorAnthropic } = require('./anthropic');
      return new ProvedorAnthropic(process.env.ANTHROPIC_API_KEY, process.env.ANTHROPIC_MODELO || 'claude-haiku-5-5');
    }
    case 'falso': {
      const { ProvedorFalso } = require('./falso');
      return new ProvedorFalso();
    }
    default:
      console.warn(`⚠️  PROVEDOR_IA="${nome}" desconhecido. Use openai, anthropic ou falso.`);
      return null;
  }
}

module.exports = { criarProvedor };
