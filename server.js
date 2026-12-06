// =============================================================
// server.js — ponto de partida. Rode com:  npm start
//
// 1. Carrega as configurações do .env
// 2. Cria um servidor web (Express) que entrega a pasta public/
// 3. Liga o Socket.IO (mensagens em tempo real com os celulares)
// 4. Mostra no terminal o endereço e um QR code para os amigos
// =============================================================
require('dotenv').config();
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { registrarEventos } = require('./src/eventos');
const { descobrirIPs } = require('./src/rede');

function iniciarServidor(porta) {
  const app = express();
  app.use(express.static(path.join(__dirname, 'public')));

  // QR code para a tela do anfitrião: já leva o código da sala no link.
  app.get('/qr.svg', async (req, res) => {
    const sala = String(req.query.sala || '').replace(/[^A-Z]/gi, '').slice(0, 4).toUpperCase();
    const url = enderecoPrincipal(servidor.address().port) + (sala ? `/?sala=${sala}` : '');
    res.type('image/svg+xml').send(await QRCode.toString(url, { type: 'svg', margin: 1 }));
  });
  app.get('/endereco', (req, res) => res.json({ url: enderecoPrincipal(servidor.address().port) }));

  const servidor = http.createServer(app);
  const io = new Server(servidor);
  registrarEventos(io);

  return new Promise((resolve) => {
    // '0.0.0.0' = aceitar conexões de outros aparelhos da rede, não só deste PC.
    servidor.listen(porta, '0.0.0.0', () => resolve({ servidor, io }));
  });
}

function enderecoPrincipal(porta) {
  const [principal] = descobrirIPs();
  return `http://${principal ? principal.ip : 'localhost'}:${porta}`;
}

// Só inicia sozinho quando rodamos "node server.js" (os testes importam sem iniciar).
if (require.main === module) {
  const porta = Number(process.env.PORTA) || 3000;
  iniciarServidor(porta).then(async () => {
    const url = enderecoPrincipal(porta);
    console.log('\n🕵️  JOGO DE DETETIVE — servidor ligado!\n');
    console.log(`   Neste computador:  http://localhost:${porta}`);
    console.log(`   Nos celulares:     ${url}\n`);
    const outros = descobrirIPs().slice(1);
    if (outros.length) {
      console.log('   Se não abrir no celular, tente:');
      outros.forEach((x) => console.log(`     http://${x.ip}:${porta}   (${x.nome})`));
      console.log('');
    }
    console.log(await QRCode.toString(url, { type: 'terminal', small: true }));
    console.log('   Aponte a câmera do celular para o QR code acima.');
    console.log('   Para desligar o servidor: Ctrl + C\n');
  });
}

module.exports = { iniciarServidor };
