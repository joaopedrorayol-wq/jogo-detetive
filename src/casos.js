// =============================================================
// casos.js — lê, valida e prepara os mistérios (arquivos JSON).
//
// Este arquivo é usado pelos DOIS modos:
//  - no modo offline, lê os casos prontos da pasta casos/;
//  - no modo IA, valida o caso que a IA inventou (mesmo formato!).
// =============================================================
const fs = require('fs');
const path = require('path');

const PASTA_CASOS = path.join(__dirname, '..', 'casos');

// Lista os casos disponíveis (só id, título e resumo, para o menu).
function listarCasos() {
  return fs
    .readdirSync(PASTA_CASOS)
    .filter((arquivo) => arquivo.endsWith('.json'))
    .map((arquivo) => {
      try {
        const caso = lerArquivo(arquivo);
        return { id: caso.id, titulo: caso.titulo, resumo: caso.resumo };
      } catch (erro) {
        console.warn(`⚠️  Caso ignorado (${arquivo}): ${erro.message}`);
        return null;
      }
    })
    .filter(Boolean);
}

function lerArquivo(arquivo) {
  const texto = fs.readFileSync(path.join(PASTA_CASOS, arquivo), 'utf8');
  const caso = JSON.parse(texto);
  validarCaso(caso);
  return caso;
}

// Carrega um caso completo (com a solução!) pelo id.
function carregarCaso(id) {
  const arquivos = fs.readdirSync(PASTA_CASOS).filter((a) => a.endsWith('.json'));
  for (const arquivo of arquivos) {
    const caso = lerArquivo(arquivo);
    if (caso.id === id) return caso;
  }
  throw new Error(`Caso "${id}" não encontrado.`);
}

// Confere se o caso tem tudo de que o jogo precisa.
// Se faltar algo, lança um erro explicando o quê.
function validarCaso(caso) {
  const erros = [];
  const texto = (v) => typeof v === 'string' && v.trim().length > 0;
  const listaComId = (lista, nome, minimo) => {
    if (!Array.isArray(lista) || lista.length < minimo) {
      erros.push(`"${nome}" precisa ser uma lista com pelo menos ${minimo} itens.`);
      return [];
    }
    lista.forEach((item, i) => {
      if (!item || !texto(item.id) || !texto(item.nome)) {
        erros.push(`${nome}[${i}] precisa de "id" e "nome".`);
      }
    });
    return lista.map((item) => item && item.id);
  };

  if (!caso || typeof caso !== 'object') throw new Error('O caso não é um objeto JSON.');
  for (const campo of ['id', 'titulo', 'resumo', 'introducao']) {
    if (!texto(caso[campo])) erros.push(`Falta o campo de texto "${campo}".`);
  }
  if (!caso.vitima || !texto(caso.vitima.nome)) erros.push('Falta "vitima.nome".');

  const suspeitos = listaComId(caso.suspeitos, 'suspeitos', 4);
  const locais = listaComId(caso.locais, 'locais', 3);
  const armas = listaComId(caso.armas, 'armas', 3);
  const motivos = listaComId(caso.motivos, 'motivos', 3);

  (caso.suspeitos || []).forEach((s, i) => {
    if (!Array.isArray(s.depoimentos) || s.depoimentos.length === 0) {
      erros.push(`suspeitos[${i}] precisa de uma lista "depoimentos".`);
    }
  });
  (caso.locais || []).forEach((l, i) => {
    if (!Array.isArray(l.pistas) || l.pistas.length === 0) {
      erros.push(`locais[${i}] precisa de uma lista "pistas".`);
    }
  });
  if (!Array.isArray(caso.pistasSecretas) || caso.pistasSecretas.length < 2) {
    erros.push('"pistasSecretas" precisa ter pelo menos 2 pistas.');
  }

  // Ids repetidos confundiriam o jogo.
  for (const [nome, ids] of Object.entries({ suspeitos, locais, armas, motivos })) {
    if (new Set(ids).size !== ids.length) erros.push(`Há ids repetidos em "${nome}".`);
  }

  const sol = caso.solucao;
  if (!sol) {
    erros.push('Falta a "solucao".');
  } else {
    if (!suspeitos.includes(sol.culpado)) erros.push('"solucao.culpado" não é o id de um suspeito.');
    if (!armas.includes(sol.arma)) erros.push('"solucao.arma" não é o id de uma arma.');
    if (!motivos.includes(sol.motivo)) erros.push('"solucao.motivo" não é o id de um motivo.');
    if (!texto(sol.explicacao)) erros.push('Falta "solucao.explicacao".');
  }

  if (erros.length > 0) throw new Error(erros.join(' '));
  return true;
}

// Monta a versão "pública" do caso: o que pode ir para os celulares.
// Repare que NÃO copiamos solução, depoimentos, pistas nem segredos.
function publicoDoCaso(caso) {
  return {
    titulo: caso.titulo,
    introducao: caso.introducao,
    vitima: { nome: caso.vitima.nome, descricao: caso.vitima.descricao || '' },
    suspeitos: caso.suspeitos.map((s) => ({ id: s.id, nome: s.nome, descricao: s.descricao || '' })),
    locais: caso.locais.map((l) => ({ id: l.id, nome: l.nome, descricao: l.descricao || '' })),
    armas: caso.armas.map((a) => ({ id: a.id, nome: a.nome })),
    motivos: caso.motivos.map((m) => ({ id: m.id, nome: m.nome })),
  };
}

// Divide as pistas secretas entre os jogadores, como cartas de baralho:
// jogador 1 recebe a 1ª, jogador 2 a 2ª... e recomeça.
// As pistas são embaralhadas antes, para cada partida ser diferente.
function distribuirPistas(pistas, quantidadeJogadores) {
  const embaralhadas = [...pistas].sort(() => Math.random() - 0.5);
  const maos = Array.from({ length: quantidadeJogadores }, () => []);
  embaralhadas.forEach((pista, i) => maos[i % quantidadeJogadores].push(pista));
  return maos;
}

module.exports = { listarCasos, carregarCaso, validarCaso, publicoDoCaso, distribuirPistas };

// Se rodar "npm run validar-casos", confere todos os arquivos da pasta casos/.
if (require.main === module) {
  let ok = true;
  for (const arquivo of fs.readdirSync(PASTA_CASOS).filter((a) => a.endsWith('.json'))) {
    try {
      const caso = lerArquivo(arquivo);
      console.log(`✅ ${arquivo}: "${caso.titulo}"`);
    } catch (erro) {
      ok = false;
      console.log(`❌ ${arquivo}: ${erro.message}`);
    }
  }
  process.exit(ok ? 0 : 1);
}
