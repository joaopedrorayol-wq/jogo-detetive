// =============================================================
// rede.js — descobre o IP deste computador na rede local (Wi-Fi).
// É esse endereço que os celulares vão abrir no navegador.
// =============================================================
const os = require('os');

// Adaptadores virtuais (VirtualBox, WSL, VPN...) não servem para o Wi-Fi.
const VIRTUAL = /(vethernet|virtualbox|vmware|wsl|hyper-v|docker|loopback|tailscale|zerotier|vpn)/i;

function descobrirIPs() {
  const lista = [];
  for (const [nome, enderecos] of Object.entries(os.networkInterfaces())) {
    for (const e of enderecos || []) {
      if (e.family === 'IPv4' && !e.internal) lista.push({ nome, ip: e.address, virtual: VIRTUAL.test(nome) });
    }
  }
  // Coloca primeiro os adaptadores reais com IP típico de casa (192.168.x.x).
  const nota = (x) => (x.virtual ? 10 : 0) + (x.ip.startsWith('192.168.') ? 0 : 1);
  return lista.sort((a, b) => nota(a) - nota(b));
}

module.exports = { descobrirIPs };
