// =============================================================
// teste-partida.js — joga uma partida inteira sozinho, simulando
// o anfitrião e 3 celulares. Rode com:  npm test
//
// Ele confere, entre outras coisas, que a SOLUÇÃO nunca chega aos
// celulares antes do fim da partida.
// =============================================================
process.env.PROVEDOR_IA = 'falso'; // o modo IA é testado sem gastar nada
const assert = require('assert');
const { io: conectar } = require('socket.io-client');
const { iniciarServidor } = require('../server');
const { carregarCaso, listarCasos } = require('../src/casos');

// Um "cliente" de teste: guarda o último estado recebido e tudo que já chegou.
function criarCliente(url) {
  const socket = conectar(url, { transports: ['websocket'], forceNew: true });
  const cliente = { socket, estado: null, tudoQueChegou: '' };
  socket.on('estado', (e) => {
    cliente.estado = e;
    cliente.tudoQueChegou += JSON.stringify(e);
  });
  cliente.enviar = (evento, dados = {}) =>
    new Promise((resolve) => socket.emit(evento, dados, resolve));
  cliente.esperar = async (condicao, ms = 5000) => {
    const inicio = Date.now();
    while (!(cliente.estado && condicao(cliente.estado))) {
      if (Date.now() - inicio > ms) throw new Error('Tempo esgotado esperando o estado.');
      await new Promise((r) => setTimeout(r, 20));
    }
    return cliente.estado;
  };
  return cliente;
}

async function jogarPartida(url, modo, casoId) {
  console.log(`\n▶ Partida no modo "${modo}"${casoId ? ` (${casoId})` : ''}`);
  const anfitriao = criarCliente(url);
  const r = await anfitriao.enviar('criarSala');
  assert.ok(r.ok && /^[A-Z]{4}$/.test(r.codigo), 'código de 4 letras');
  console.log(`  ✔ sala criada: ${r.codigo}`);

  // Só 1 jogador: não pode começar.
  const nomes = ['Ana', 'Beto', 'Caio'];
  const jogadores = nomes.map(() => criarCliente(url));
  assert.ok((await jogadores[0].enviar('entrar', { codigo: r.codigo, apelido: nomes[0] })).ok);
  await anfitriao.esperar((e) => e.jogadores.length === 1);
  assert.strictEqual((await anfitriao.enviar('iniciar')).ok, false, 'não começa com 1 jogador');
  console.log('  ✔ bloqueia início com menos de 2 jogadores');

  // Apelido repetido é recusado.
  const repetido = await jogadores[1].enviar('entrar', { codigo: r.codigo, apelido: 'ana' });
  assert.strictEqual(repetido.ok, false);
  for (let i = 1; i < nomes.length; i++) {
    assert.ok((await jogadores[i].enviar('entrar', { codigo: r.codigo.toLowerCase(), apelido: nomes[i] })).ok);
  }
  await anfitriao.esperar((e) => e.jogadores.length === 3);
  console.log('  ✔ 3 jogadores entraram (apelido repetido recusado)');

  // Jogador comum não pode configurar.
  assert.strictEqual((await jogadores[0].enviar('configurar', { rodadas: 1 })).ok, false);
  assert.ok((await anfitriao.enviar('configurar', { modo, casoId, rodadas: 2 })).ok);
  const inicio = await anfitriao.enviar('iniciar');
  assert.ok(inicio.ok, inicio.erro);
  const e0 = await jogadores[0].esperar((e) => e.status === 'jogo');
  assert.ok(e0.partida.caderno.length > 0, 'recebeu pistas secretas');
  console.log(`  ✔ partida começou: "${e0.partida.caso.titulo}"`);

  // Cada um recebe pistas secretas diferentes.
  const cadernos = jogadores.map((j) => j.estado.partida.caderno.map((p) => p.texto).join('|'));
  assert.notStrictEqual(cadernos[0], cadernos[1]);

  // Jogador fora da vez não pode agir.
  const vez = () => anfitriao.estado.partida.vez;
  const daVez = () => jogadores.find((j) => j.estado.eu.id === vez());
  const foraDaVez = jogadores.find((j) => j.estado.eu.id !== vez());
  assert.strictEqual((await foraDaVez.enviar('acao', { tipo: 'examinar', alvo: e0.partida.caso.locais[0].id })).ok, false);
  console.log('  ✔ ninguém joga fora da vez');

  // 2 rodadas x 3 jogadores = 6 ações.
  const caso = e0.partida.caso;
  for (let n = 0; n < 6; n++) {
    const j = daVez();
    let acao;
    if (n % 3 === 0) acao = { tipo: 'interrogar', alvo: caso.suspeitos[n % caso.suspeitos.length].id, pergunta: 'Onde você estava?' };
    else if (n % 3 === 1) acao = { tipo: 'examinar', alvo: caso.locais[n % caso.locais.length].id };
    else acao = { tipo: 'compartilhar', pistaId: j.estado.partida.caderno.find((x) => !x.compartilhada).id };
    const resp = await j.enviar('acao', acao);
    assert.ok(resp.ok, `ação ${acao.tipo}: ${resp.erro}`);
    console.log(`  ✔ ${j.estado.eu.nome} fez "${acao.tipo}"`);
  }
  await anfitriao.esperar((e) => e.partida.fase === 'acusacao');
  console.log('  ✔ fim das rodadas → fase de acusação');

  // Ninguém pode ter recebido a solução até aqui.
  const sol = modo === 'offline' ? carregarCaso(casoId).solucao : null;
  for (const c of [anfitriao, ...jogadores]) {
    assert.ok(!c.tudoQueChegou.includes('"solucao"'), 'campo solucao vazou!');
    assert.ok(!c.tudoQueChegou.includes('"segredo"'), 'segredo de suspeito vazou!');
    if (sol) assert.ok(!c.tudoQueChegou.includes(sol.explicacao), 'explicação vazou!');
  }
  console.log('  ✔ a solução não vazou para nenhuma tela');

  // Acusações: Ana acerta tudo (offline), os outros chutam.
  const p = jogadores[0].estado.partida;
  const certo = sol || { culpado: p.caso.suspeitos[0].id, arma: p.caso.armas[0].id, motivo: p.caso.motivos[0].id };
  assert.ok((await jogadores[0].enviar('acusar', certo)).ok);
  assert.strictEqual((await jogadores[0].enviar('acusar', certo)).ok, false, 'não acusa duas vezes');
  const errado = {
    culpado: p.caso.suspeitos.find((s) => s.id !== certo.culpado).id,
    arma: certo.arma,
    motivo: p.caso.motivos.find((m) => m.id !== certo.motivo).id,
  };
  assert.ok((await jogadores[1].enviar('acusar', errado)).ok);
  assert.ok((await jogadores[2].enviar('acusar', errado)).ok);
  const fim = await jogadores[2].esperar((e) => e.partida.fase === 'fim');
  const placar = fim.partida.resultado.placar;
  console.log('  ✔ revelação:', placar.map((x) => `${x.nome}=${x.pontos}`).join(', '));
  if (sol) {
    assert.strictEqual(placar.find((x) => x.nome === 'Ana').pontos, 5);
    assert.strictEqual(placar.find((x) => x.nome === 'Beto').pontos, 1);
  }
  if (modo === 'ia') assert.ok(fim.partida.custo && fim.partida.custo.tokensEntrada > 0, 'custo calculado');

  // Reconexão: Beto "perde o sinal" e volta com o token.
  const sessaoBeto = { codigo: r.codigo };
  jogadores[1].socket.disconnect();
  await anfitriao.esperar((e) => e.jogadores.some((j) => j.nome === 'Beto' && !j.conectado));
  const beto2 = criarCliente(url);
  // O token do Beto foi devolvido no "entrar"; buscamos de novo pela sala no servidor:
  const { salas } = require('../src/salas');
  sessaoBeto.token = salas.get(r.codigo).jogadores.find((j) => j.nome === 'Beto').token;
  assert.ok((await beto2.enviar('reconectar', sessaoBeto)).ok);
  await beto2.esperar((e) => e.eu && e.eu.nome === 'Beto');
  console.log('  ✔ jogador reconectou e voltou ao seu lugar');

  // Nova partida volta ao lobby.
  assert.ok((await anfitriao.enviar('novaPartida')).ok);
  await anfitriao.esperar((e) => e.status === 'lobby');
  console.log('  ✔ nova partida → lobby');

  [anfitriao, ...jogadores, beto2].forEach((c) => c.socket.disconnect());
}

async function sala7() {
  // Testa o limite de 6 jogadores.
  const { servidor } = await iniciarServidor(0);
  const url = `http://localhost:${servidor.address().port}`;
  const anfitriao = criarCliente(url);
  const { codigo } = await anfitriao.enviar('criarSala');
  const clientes = [];
  for (let i = 1; i <= 7; i++) {
    const c = criarCliente(url);
    clientes.push(c);
    const resp = await c.enviar('entrar', { codigo, apelido: `J${i}` });
    if (i <= 6) assert.ok(resp.ok);
    else assert.strictEqual(resp.ok, false, 'o 7º jogador deve ser recusado');
  }
  console.log('\n▶ Limite de jogadores\n  ✔ 6 entram, o 7º é recusado');
  [anfitriao, ...clientes].forEach((c) => c.socket.disconnect());
  servidor.close();
}

(async () => {
  const { servidor, io } = await iniciarServidor(0); // porta 0 = qualquer porta livre
  const url = `http://localhost:${servidor.address().port}`;
  try {
    for (const caso of listarCasos()) await jogarPartida(url, 'offline', caso.id);
    if (process.env.SO_OFFLINE !== '1') await jogarPartida(url, 'ia');
    await sala7();
    console.log('\n✅ Todos os testes passaram!\n');
    io.close();
    servidor.close();
    process.exit(0);
  } catch (erro) {
    console.error('\n❌ Teste falhou:', erro);
    process.exit(1);
  }
})();
