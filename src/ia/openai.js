// =============================================================
// ia/openai.js — conversa com a API da OpenAI.
// Usamos "fetch" (já vem no Node 18+) em vez de uma biblioteca,
// para você ver exatamente o que é enviado e recebido.
// =============================================================

class ProvedorOpenAI {
  constructor(chave, modelo) {
    this.chave = chave;
    this.modelo = modelo;
  }

  async gerar({ sistema, mensagens, maxTokens, json }) {
    const corpo = {
      model: this.modelo,
      messages: [{ role: 'system', content: sistema }, ...mensagens],
      max_completion_tokens: maxTokens, // limite do tamanho da resposta
    };
    if (json) corpo.response_format = { type: 'json_object' };

    const resposta = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(120000), // desiste depois de 2 minutos
    });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
      throw new Error(`OpenAI respondeu ${resposta.status}: ${(dados.error && dados.error.message) || 'erro desconhecido'}`);
    }
    return {
      texto: (dados.choices && dados.choices[0].message.content) || '',
      tokensEntrada: (dados.usage && dados.usage.prompt_tokens) || 0,
      tokensSaida: (dados.usage && dados.usage.completion_tokens) || 0,
    };
  }
}

module.exports = { ProvedorOpenAI };
