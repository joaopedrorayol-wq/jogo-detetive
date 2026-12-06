# 🕵️ Detetive Noir

Jogo de detetive multiplayer para jogar com amigos na mesma rede Wi-Fi. O servidor roda no seu computador e cada pessoa joga pelo navegador do celular. Não é preciso instalar nada nos celulares.

- **De 2 a 6 detetives** por sala, mais uma tela de anfitrião.
- **Modo sem IA:** casos prontos da pasta `casos/`. Funciona sem internet.
- **Modo IA narradora:** a IA inventa um mistério novo a cada partida, interpreta os suspeitos e narra a história.

---

## 1. Instalação (só na primeira vez)

1. Instale o **Node.js** (versão 18 ou mais nova): https://nodejs.org. No Windows também dá para usar o comando `winget install OpenJS.NodeJS.LTS`.
2. Abra um terminal **na pasta do projeto** e rode:

   ```bash
   npm install
   ```

   Esse comando baixa as bibliotecas listadas no `package.json` para a pasta `node_modules/`.

3. Copie o arquivo `.env.example` para um novo arquivo chamado `.env`:

   ```bash
   copy .env.example .env      # Windows
   cp .env.example .env        # Mac/Linux
   ```

   Para jogar só o modo sem IA, você não precisa mudar nada no `.env`.

## 2. Como jogar

```bash
npm start
```

O terminal mostra o endereço (por exemplo `http://192.168.1.168:3000`) e um **QR code**.

1. **Anfitrião:** abra o endereço no computador (ou num celular que fique à vista de todos) e toque em **Criar sala**. Aparecem um código de 4 letras e um QR code.
2. **Jogadores:** leiam o QR code com a câmera do celular, ou abram o endereço e digitem o código e um apelido.
3. O anfitrião escolhe o **modo**, o **caso** e o número de **rodadas** e toca em **Começar investigação**.
4. Cada jogador recebe **pistas secretas** que só aparecem no próprio celular. Na sua vez, você pode:
   - 🗣️ **Interrogar** um suspeito (no modo IA, você escreve a pergunta);
   - 🔍 **Examinar** um local (o que você achar vai só para o seu caderno);
   - 📌 **Compartilhar** uma pista do seu caderno com todos.
5. Quando as rodadas acabam (ou o anfitrião encerra a investigação), cada um faz a **acusação**: culpado (3 pontos), arma (1 ponto) e motivo (1 ponto).
6. A verdade é revelada junto com o placar.

Se a tela do celular apagar, não tem problema: ao reabrir a página, o jogador volta para o mesmo lugar.

### O celular não abre a página?

- O celular precisa estar **no mesmo Wi-Fi** que o computador (não pode estar nos dados móveis nem na rede de convidados).
- **Firewall do Windows:** na primeira vez que rodar `npm start`, o Windows pergunta se o Node.js pode usar a rede. Marque **Redes privadas** e permita. Se você recusou sem querer, procure "Permitir um aplicativo pelo Firewall do Windows" e marque o Node.js.
- Se o computador tiver mais de uma rede, o terminal lista outros endereços para tentar.

## 3. Modo IA narradora

1. Crie uma chave em https://platform.openai.com/api-keys.
2. No `.env`, preencha:

   ```
   PROVEDOR_IA=openai
   OPENAI_API_KEY=sk-...sua-chave...
   OPENAI_MODELO=gpt-4o-mini
   ```

3. Reinicie o servidor (`Ctrl + C` e depois `npm start`). A opção "IA narradora" fica disponível no lobby.

**Custo:** cada partida mostra o custo aproximado. A conta usa os tokens que a API informa e os preços `PRECO_..._POR_MILHAO` do `.env`. Se trocar de modelo, atualize os preços conforme a página de preços do provedor. As respostas têm tamanho limitado (veja `LIMITES` em `src/fontes/ia.js`), e as perguntas dos jogadores têm no máximo 200 caracteres.

**Segurança:** o caso completo, com a solução, fica só no servidor. Os celulares recebem apenas a parte pública e as próprias pistas. Por isso ninguém consegue "colar" olhando o código da página.

**Trocar de provedor:** para usar o Claude, da Anthropic, coloque `PROVEDOR_IA=anthropic` e `ANTHROPIC_API_KEY=...`. Para testar o modo IA **sem gastar nada**, use `PROVEDOR_IA=falso`, que dá respostas de mentira.

Para adicionar outro provedor, crie um arquivo em `src/ia/` com um método `gerar({ sistema, mensagens, maxTokens, json })` que devolve `{ texto, tokensEntrada, tokensSaida }`. Depois acrescente um `case` em `src/ia/provedor.js`.

## 4. Criando novos casos

Cada caso é um arquivo `.json` na pasta `casos/`. Copie um dos existentes e mude o conteúdo. O formato é este:

```jsonc
{
  "id": "meu-caso",                 // único, sem espaços nem acentos
  "titulo": "Título do caso",
  "resumo": "Uma frase que aparece no menu.",
  "introducao": "O texto lido no começo da partida.",
  "vitima": { "nome": "...", "descricao": "..." },
  "suspeitos": [                    // pelo menos 4
    {
      "id": "fulano", "nome": "Fulano", "descricao": "...",
      "segredo": "Opcional: o que ele esconde (o modo IA usa isso).",
      "depoimentos": ["1ª vez que é interrogado", "2ª vez", "..."]
    }
  ],
  "locais": [                       // pelo menos 3
    { "id": "cozinha", "nome": "Cozinha", "descricao": "...", "pistas": ["1º exame", "2º exame"] }
  ],
  "pistasSecretas": ["...", "..."], // divididas entre os jogadores no início
  "armas":   [{ "id": "faca", "nome": "Faca" }],       // pelo menos 3
  "motivos": [{ "id": "heranca", "nome": "Herança" }], // pelo menos 3
  "solucao": {
    "culpado": "fulano",            // id de um suspeito
    "arma": "faca",                 // id de uma arma
    "motivo": "heranca",            // id de um motivo
    "explicacao": "Texto mostrado no final."
  }
}
```

Dicas para um bom mistério:

- Cada inocente precisa de um **motivo aparente** e de um **álibi** que alguma pista confirme.
- Espalhe as informações importantes (hora da morte, causa da morte, álibis) pelas **pistas secretas**. Assim os jogadores precisam conversar e compartilhar.
- Inclua pistas que **descartem** as armas erradas.
- Nenhuma pista sozinha deve entregar a solução.

Depois de criar o arquivo, confira se está tudo certo:

```bash
npm run validar-casos
```

## 5. Testes

```bash
npm test
```

O teste simula um anfitrião e 3 celulares, joga uma partida inteira em cada caso e no modo IA (com o provedor falso) e confere várias coisas: turnos, pontuação, reconexão, limite de 6 jogadores e se a solução não vaza para os celulares.

## 6. Como o código está organizado

```
server.js              → liga o servidor web, o Socket.IO e mostra IP + QR code
src/
  eventos.js           → recebe as mensagens dos celulares (criar sala, agir, acusar...)
  salas.js             → guarda salas e jogadores na memória; monta o que cada tela vê
  partida.js           → as REGRAS: turnos, caderno, acusação e pontos (igual nos 2 modos)
  casos.js             → lê e valida os casos JSON
  rede.js              → descobre o IP do computador na rede
  fontes/
    offline.js         → responde às ações usando o caso JSON
    ia.js              → responde às ações pedindo à IA
  ia/
    provedor.js        → escolhe OpenAI, Anthropic ou falso pelo .env
    openai.js / anthropic.js / falso.js
public/
  index.html, estilo.css, app.js   → a tela do jogo (roda no navegador)
casos/                 → os mistérios prontos
testes/                → teste automático
```

A ideia central é que a `Partida` não sabe de onde vêm as respostas. Ela só chama a **fonte** (`interrogar`, `examinar`, `revelar`...). Por isso os dois modos usam as mesmas regras, e trocar ou adicionar um modo não mexe no resto do jogo.
