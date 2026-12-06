// =============================================================
// ia/anthropic.js — conversa com a API da Anthropic (Claude).
// Mesmo método "gerar" do openai.js: o resto do jogo nem percebe
// a troca. Para usar: PROVEDOR_IA=anthropic no .env.
// =============================================================

class ProvedorAnthropic {
  constructor(chave, modelo) {
    this.chave = chave;
    this.modelo = modelo;
  }

  async gerar({ sistema, mensagens, maxTokens, json }) {
    // A Anthropic não tem "modo JSON"; reforçamos o pedido no texto do sistema.
    const sistemaFinal = json ? `${sistema}\n\nResponda SOMENTE com o JSON, sem nenhum texto antes ou depois.` : sistema;

    const resposta = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': this.chave,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: this.modelo,
        max_tokens: maxTokens, // limite do tamanho da resposta
        system: sistemaFinal,
        messages: mensagens,
      }),
      signal: AbortSignal.timeout(120000),
    });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
      throw new Error(`Anthropic respondeu ${resposta.status}: ${(dados.error && dados.error.message) || 'erro desconhecido'}`);
    }
    return {
      texto: (dados.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''),
      tokensEntrada: (dados.usage && dados.usage.input_tokens) || 0,
      tokensSaida: (dados.usage && dados.usage.output_tokens) || 0,
    };
  }
}

module.exports = { ProvedorAnthropic };
