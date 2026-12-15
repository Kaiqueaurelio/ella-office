// Personagens customizados do Ella Office no WorkAdventure.
// Cada um dos 32 agentes tem sprite pixel-art próprio (32x32), gerado a
// partir da aparência registrada no Ella Office (pele, cabelo, camisa)
// + calça, sapato, penteado e acessório exclusivos. Ella e Miguel seguem
// os personagens existentes: Ella cabelo vermelho longo ondulado, regata
// verde, sardas e colar de coração; Miguel cabelo cacheado, óculos
// retangulares pretos, barba aparada e polo preta.
// O WorkAdventure não tem NPC com sprite livre no plano gratuito: o
// personagem entra como tile próprio no mapa (camada "characters").
import { deflateSync } from 'node:zlib';

// id, pele, cabelo, camisa, calça, sapato, penteado, acessório, descrição
export const CHARACTERS = [
  ['ella', '#f2c9a4', '#b3311f', '#2e9e5b', '#2f5fb2', '#ffffff', 'longo', 'coracao', 'cabelo vermelho longo ondulado, sardas, olhos verdes, regata verde, jeans azul, tênis branco, relógio dourado e colar de coração'],
  ['bia', '#c68863', '#3a2418', '#e05a8a', '#f2e6d8', '#b3311f', 'longo', 'headset', 'cabelo castanho longo, blusa rosa e headset de atendimento'],
  ['rafa', '#f2c9a4', '#1c1c1c', '#2f6fb2', '#22304a', '#1c1c1c', 'curto', 'barba', 'cabelo curto preto, barba, camisa azul'],
  ['camila', '#8a5a3b', '#5a3318', '#7a4fb5', '#1c1c1c', '#e05a8a', 'rabo', 'brinco', 'rabo de cavalo castanho, blusa roxa e brinco dourado'],
  ['diego', '#c68863', '#1c1c1c', '#2a9d8f', '#44546a', '#ffffff', 'franja', 'oculos', 'franja preta, óculos e camisa verde-água'],
  ['paula', '#f7d7b5', '#7a2e1a', '#e08a2e', '#7a2e1a', '#22304a', 'coque', 'lenco', 'coque ruivo, blusa laranja e lenço no pescoço'],
  ['igor', '#f2c9a4', '#2b2b2b', '#44546a', '#1c1c1c', '#d64545', 'raspado', 'barba', 'cabelo raspado, barba cheia e camisa grafite'],
  ['leo', '#c68863', '#1c1c1c', '#d64545', '#22304a', '#ffffff', 'moicano', 'brinco', 'moicano preto, brinco e camiseta vermelha'],
  ['nina', '#f7d7b5', '#b3311f', '#2f6fb2', '#f2e6d8', '#7a4fb5', 'longo', 'oculos', 'cabelo vermelho longo, óculos e blusa azul'],
  ['gabi', '#8a5a3b', '#3a2418', '#e05a8a', '#2a9d8f', '#ffffff', 'cacheado', 'tiara', 'cabelo cacheado com tiara, blusa rosa'],
  ['enzo', '#f2c9a4', '#5a3318', '#22304a', '#44546a', '#e08a2e', 'curto', 'headset', 'cabelo castanho curto, headset e camisa azul-marinho'],
  ['julia', '#c68863', '#1c1c1c', '#2e9e5b', '#1c1c1c', '#e05a8a', 'longo', 'brinco', 'cabelo preto longo, blusa verde e brinco'],
  ['caio', '#f2c9a4', '#2b2b2b', '#7a4fb5', '#22304a', '#2a9d8f', 'franja', 'barba', 'franja, barba curta e camisa roxa'],
  ['teo', '#8a5a3b', '#1c1c1c', '#e08a2e', '#44546a', '#1c1c1c', 'curto', 'bone', 'boné de produção e camisa laranja'],
  ['maya', '#f2c9a4', '#3a2418', '#2a9d8f', '#e05a8a', '#ffffff', 'rabo', 'lenco', 'rabo de cavalo, blusa verde-água e lenço'],
  ['ruan', '#c68863', '#1c1c1c', '#44546a', '#7a2e1a', '#22304a', 'raspado', 'oculos', 'cabelo raspado, óculos e camisa grafite'],
  ['alice', '#f7d7b5', '#c9a227', '#d64545', '#f2e6d8', '#b3311f', 'longo', 'tiara', 'cabelo loiro longo com tiara e blusa vermelha'],
  ['bruno', '#8a5a3b', '#2b2b2b', '#2f6fb2', '#1c1c1c', '#ffffff', 'curto', 'barba', 'cabelo curto, barba e camisa azul'],
  ['sofia', '#f2c9a4', '#5a3318', '#7a4fb5', '#2e9e5b', '#22304a', 'cacheado', 'oculos', 'cabelo cacheado castanho, óculos e blusa roxa'],
  ['ivo', '#f2c9a4', '#1c1c1c', '#22304a', '#1c1c1c', '#2f6fb2', 'franja', 'headset', 'franja preta, headset de tecnologia e camisa escura'],
  ['sara', '#c68863', '#3a2418', '#2e9e5b', '#22304a', '#ffffff', 'coque', 'oculos', 'coque castanho, óculos e blusa verde'],
  ['pedro', '#f7d7b5', '#2b2b2b', '#e05a8a', '#44546a', '#1c1c1c', 'curto', 'barba', 'cabelo curto, barba e camisa rosa'],
  ['larissa', '#8a5a3b', '#1c1c1c', '#2a9d8f', '#f2e6d8', '#7a4fb5', 'cacheado', 'brinco', 'cabelo cacheado preto, blusa verde-água e brinco'],
  ['felipe', '#f2c9a4', '#5a3318', '#44546a', '#22304a', '#e08a2e', 'moicano', 'oculos', 'moicano castanho, óculos e camisa grafite'],
  ['marina', '#f2c9a4', '#7a2e1a', '#e08a2e', '#2f6fb2', '#ffffff', 'longo', 'lenco', 'cabelo ruivo longo, blusa laranja e lenço'],
  ['otto', '#f2c9a4', '#9a9a9a', '#2f6fb2', '#22304a', '#1c1c1c', 'curto', 'gravata', 'cabelo grisalho, camisa azul e gravata'],
  ['lina', '#c68863', '#1c1c1c', '#d64545', '#1c1c1c', '#f2e6d8', 'rabo', 'oculos', 'rabo de cavalo preto, óculos e blusa vermelha'],
  ['andre', '#8a5a3b', '#3a2418', '#2e9e5b', '#44546a', '#22304a', 'curto', 'gravata', 'cabelo castanho curto, camisa verde e gravata'],
  ['beatriz', '#f7d7b5', '#5a3318', '#7a4fb5', '#f2e6d8', '#e05a8a', 'longo', 'tiara', 'cabelo castanho longo com tiara e blusa roxa'],
  ['thiago', '#c68863', '#1c1c1c', '#22304a', '#1c1c1c', '#d64545', 'franja', 'barba', 'franja preta, barba e camisa azul-marinho'],
  ['renata', '#f2c9a4', '#2b2b2b', '#e05a8a', '#22304a', '#ffffff', 'cacheado', 'lenco', 'cabelo cacheado, blusa rosa e lenço'],
  ['miguel', '#c68863', '#241a12', '#1a1a1a', '#22304a', '#1c1c1c', 'cacheado', 'oculos-barba', 'cabelo cacheado, óculos retangulares pretos, barba aparada e polo preta'],
].map(([id, skin, hair, shirt, pants, shoes, hairStyle, accessory, look]) =>
  ({ id, skin, hair, shirt, pants, shoes, hairStyle, accessory, look }));

const FONT = {
  A: ['010', '101', '111', '101', '101'], B: ['110', '101', '110', '101', '110'],
  C: ['011', '100', '100', '100', '011'], D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'], F: ['111', '100', '110', '100', '100'],
  G: ['011', '100', '101', '101', '011'], I: ['111', '010', '010', '010', '111'],
  J: ['001', '001', '001', '101', '010'], K: ['101', '110', '100', '110', '101'], L: ['100', '100', '100', '100', '111'],
  M: ['101', '111', '111', '101', '101'], N: ['101', '111', '111', '111', '101'],
  O: ['010', '101', '101', '101', '010'], P: ['110', '101', '110', '100', '100'],
  R: ['110', '101', '110', '101', '101'], S: ['011', '100', '010', '001', '110'],
  T: ['111', '010', '010', '010', '010'],
};
const INITIAL = { kaique: 'K', ella: 'E', bia: 'B', rafa: 'R', camila: 'C', diego: 'D', paula: 'P', igor: 'I', leo: 'L', nina: 'N', gabi: 'G', enzo: 'E', julia: 'J', caio: 'C', teo: 'T', maya: 'M', ruan: 'R', alice: 'A', bruno: 'B', sofia: 'S', ivo: 'I', sara: 'S', pedro: 'P', larissa: 'L', felipe: 'F', marina: 'M', otto: 'O', lina: 'L', andre: 'A', beatriz: 'B', thiago: 'T', renata: 'R', miguel: 'M' };

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}
function shade(hex, f) {
  const [r, g, b] = rgb(hex);
  return [Math.round(r * f), Math.round(g * f), Math.round(b * f), 255];
}

// Desenha um personagem 32x32 e devolve os pixels RGBA.
export function spritePixels(c) {
  const px = new Uint8Array(32 * 32 * 4);
  const set = (x, y, col) => {
    if (x < 0 || x > 31 || y < 0 || y > 31) return;
    px.set(col, (y * 32 + x) * 4);
  };
  const rect = (x, y, w, h, col) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, col); };
  const skin = rgb(c.skin), hair = rgb(c.hair), shirt = rgb(c.shirt);
  const pants = rgb(c.pants), shoes = rgb(c.shoes), dark = [20, 20, 24, 255];

  // sombra
  rect(8, 30, 16, 2, [0, 0, 0, 70]);
  // pernas e sapatos
  rect(11, 23, 4, 6, pants); rect(17, 23, 4, 6, shade(c.pants, 0.8));
  rect(10, 29, 6, 2, shoes); rect(16, 29, 6, 2, shoes);
  // tronco (camisa) com sombra lateral e cinto
  rect(9, 15, 14, 8, shirt); rect(20, 15, 3, 8, shade(c.shirt, 0.75));
  rect(9, 22, 14, 1, shade(c.shirt, 0.6));
  // braços: manga + mão
  rect(6, 15, 3, 5, shade(c.shirt, 0.85)); rect(23, 15, 3, 5, shade(c.shirt, 0.7));
  rect(6, 20, 3, 3, skin); rect(23, 20, 3, 3, skin);
  // pescoço e cabeça
  rect(14, 13, 4, 3, shade(c.skin, 0.88));
  rect(10, 3, 12, 11, skin);
  rect(10, 3, 12, 1, shade(c.skin, 0.92));
  // rosto: olhos, sobrancelhas, boca
  rect(12, 8, 2, 2, dark); rect(18, 8, 2, 2, dark);
  rect(12, 7, 2, 1, hair); rect(18, 7, 2, 1, hair);
  rect(14, 11, 4, 1, [150, 70, 60, 255]);
  if (c.id === 'ella') { // sardas
    for (const [x, y] of [[11, 10], [13, 10], [18, 10], [20, 10], [12, 11], [19, 11]]) set(x, y, [190, 110, 70, 255]);
  }
  // cabelo por penteado
  const hs = c.hairStyle;
  if (hs === 'longo') {
    rect(9, 2, 14, 4, hair); rect(8, 4, 3, 15, hair); rect(21, 4, 3, 15, shade(c.hair, 0.8));
    rect(9, 2, 14, 1, shade(c.hair, 1.25));
  } else if (hs === 'cacheado') {
    for (let x = 9; x <= 20; x += 3) { rect(x, 1, 3, 3, hair); }
    rect(9, 3, 14, 3, hair); rect(8, 5, 2, 6, hair); rect(22, 5, 2, 6, shade(c.hair, 0.8));
  } else if (hs === 'coque') {
    rect(13, 0, 6, 3, hair); rect(10, 3, 12, 3, hair);
  } else if (hs === 'rabo') {
    rect(10, 2, 12, 4, hair); rect(22, 3, 3, 12, hair); rect(21, 3, 2, 2, [224, 90, 138, 255]);
  } else if (hs === 'moicano') {
    rect(14, 0, 4, 5, hair); rect(10, 4, 12, 2, shade(c.hair, 0.85));
  } else if (hs === 'raspado') {
    rect(10, 3, 12, 2, shade(c.hair, 0.9));
  } else if (hs === 'franja') {
    rect(10, 2, 12, 5, hair); rect(10, 7, 12, 1, shade(c.hair, 0.8));
  } else { // curto
    rect(10, 2, 12, 4, hair); rect(10, 2, 12, 1, shade(c.hair, 1.3));
  }
  // acessórios
  const acc = c.accessory;
  if (acc.includes('oculos')) {
    rect(11, 7, 4, 4, dark); rect(17, 7, 4, 4, dark);
    rect(12, 8, 2, 2, [200, 225, 240, 255]); rect(18, 8, 2, 2, [200, 225, 240, 255]);
    rect(15, 8, 2, 1, dark);
  }
  if (acc.includes('barba')) {
    rect(11, 11, 10, 3, hair); rect(14, 11, 4, 1, [150, 70, 60, 255]);
  }
  if (acc === 'headset') {
    rect(9, 4, 2, 6, [220, 60, 60, 255]); rect(21, 4, 2, 6, [220, 60, 60, 255]); rect(9, 3, 14, 2, [220, 60, 60, 255]);
    rect(9, 10, 5, 1, dark); set(14, 10, [220, 60, 60, 255]);
  }
  if (acc === 'bone') {
    rect(10, 1, 12, 4, shade(c.shirt, 0.7)); rect(8, 5, 16, 2, shade(c.shirt, 0.55));
  }
  if (acc === 'tiara') rect(10, 3, 12, 2, [255, 220, 90, 255]);
  if (acc === 'brinco') { set(9, 11, [255, 220, 90, 255]); set(22, 11, [255, 220, 90, 255]); }
  if (acc === 'lenco') rect(12, 14, 8, 2, [255, 220, 90, 255]);
  if (acc === 'gravata') { rect(15, 15, 2, 6, [180, 40, 50, 255]); rect(14, 15, 4, 2, [150, 30, 40, 255]); }
  if (acc === 'coracao') { // colar de coração da Ella
    set(13, 14, [212, 175, 55, 255]); set(18, 14, [212, 175, 55, 255]);
    rect(14, 15, 4, 2, [220, 60, 80, 255]); set(15, 17, [220, 60, 80, 255]); set(16, 17, [220, 60, 80, 255]);
  }
  // Fidelidade Kaique/Ella: traços reais, sem inicial no peito.
  if (c.id === 'kaique') {
    // fade nas laterais, topo curto preto, sobrancelhas grossas
    rect(10, 2, 12, 3, hair); rect(10, 5, 2, 4, shade(c.hair, 1.6)); rect(20, 5, 2, 4, shade(c.hair, 1.6));
    rect(11, 7, 4, 1, dark); rect(17, 7, 4, 1, dark);
    rect(12, 8, 2, 2, [70, 42, 28, 255]); rect(18, 8, 2, 2, [70, 42, 28, 255]);
    set(12, 8, [255, 255, 255, 255]); set(18, 8, [255, 255, 255, 255]);
    // barba desenhada na mandíbula + sorriso com dentes (rosto dele)
    rect(10, 9, 12, 5, skin); // bochechas de pele (barba não é bloco)
    rect(10, 10, 1, 4, hair); rect(21, 10, 1, 4, hair); rect(11, 13, 10, 1, hair);
    rect(12, 12, 1, 1, hair); rect(19, 12, 1, 1, hair);
    rect(13, 11, 6, 2, [255, 255, 255, 255]); rect(13, 11, 6, 1, [210, 210, 210, 255]);
    rect(12, 10, 8, 1, hair); // bigode
    // camiseta branca lisa, gola, mangas curtas e braços de pele
    rect(9, 15, 14, 8, [255, 255, 255, 255]); rect(20, 15, 3, 8, [225, 228, 232, 255]);
    rect(13, 15, 6, 1, [210, 214, 220, 255]);
    rect(6, 15, 3, 4, [240, 242, 245, 255]); rect(23, 15, 3, 4, [225, 228, 232, 255]);
    rect(6, 19, 3, 4, skin); rect(23, 19, 3, 4, shade(c.skin, 0.92));
    // jeans azul escuro e tênis brancos separados
    rect(11, 23, 4, 6, [38, 78, 138, 255]); rect(17, 23, 4, 6, [32, 66, 118, 255]);
    rect(10, 29, 6, 2, [255, 255, 255, 255]); rect(16, 29, 6, 2, [240, 242, 245, 255]);
    rect(10, 30, 6, 1, [200, 205, 212, 255]); rect(16, 30, 6, 1, [200, 205, 212, 255]);
  }
  if (c.id === 'ella') {
    // olhos verdes, sardas reforçadas, boca natural
    rect(12, 8, 2, 2, [34, 139, 74, 255]); rect(18, 8, 2, 2, [34, 139, 74, 255]);
    set(12, 8, [255, 255, 255, 255]); set(18, 8, [255, 255, 255, 255]);
    for (const [x, y] of [[11, 9], [13, 10], [15, 10], [16, 10], [18, 10], [20, 9]]) set(x, y, [190, 110, 70, 255]);
    rect(14, 11, 4, 1, [190, 90, 90, 255]);
    // cabelo vermelho longo ondulado: ondas e brilho
    for (let y = 4; y < 20; y++) {
      const wave = (y % 4 < 2) ? 0 : 1;
      rect(7 + wave, y, 3, 1, hair); rect(22 - wave, y, 3, 1, shade(c.hair, 0.82));
      if (y % 3 === 0) { set(8 + wave, y, [215, 90, 60, 255]); set(23 - wave, y, [190, 70, 48, 255]); }
    }
    rect(9, 2, 14, 4, hair); rect(9, 2, 14, 1, [215, 90, 60, 255]);
    // regata verde: decote, alças, braços de pele, relógio dourado
    rect(9, 15, 14, 8, shirt); rect(20, 15, 3, 8, shade(c.shirt, 0.75));
    rect(13, 15, 6, 2, skin); rect(14, 17, 4, 1, skin);
    rect(9, 15, 3, 3, shirt); rect(20, 15, 3, 3, shade(c.shirt, 0.8));
    rect(6, 15, 3, 8, skin); rect(23, 15, 3, 8, shade(c.skin, 0.92));
    rect(23, 20, 3, 2, [212, 175, 55, 255]); // relógio dourado
    // colar de coração sobre o decote
    set(13, 15, [212, 175, 55, 255]); set(18, 15, [212, 175, 55, 255]);
    rect(14, 16, 4, 2, [220, 60, 80, 255]); set(15, 18, [220, 60, 80, 255]); set(16, 18, [220, 60, 80, 255]);
    // jeans e tênis brancos
    rect(11, 23, 4, 6, [47, 95, 178, 255]); rect(17, 23, 4, 6, [40, 80, 150, 255]);
    rect(10, 29, 6, 2, [255, 255, 255, 255]); rect(16, 29, 6, 2, [240, 242, 245, 255]);
  }
  // inicial no peito (identificação), contraste com a camisa
  const glyph = (c.id === 'kaique' || c.id === 'ella') ? null : FONT[INITIAL[c.id]];
  const ink = (rgb(c.shirt)[0] + rgb(c.shirt)[1] + rgb(c.shirt)[2]) > 330 ? dark : [255, 255, 255, 255];
  if (glyph && acc !== 'gravata' && acc !== 'coracao') {
    glyph.forEach((row, j) => [...row].forEach((bit, i) => { if (bit === '1') set(14 + i, 16 + j, ink); }));
  }
  return px;
}

// PNG RGBA mínimo (sem dependência), para gerar no build da Vercel.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
export function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4)
      .copy(raw, y * (width * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Folha 8x4 com os 32 personagens, na ordem de workadventure/agents.json.
export function charactersSheetPng() {
  const W = 256, H = 128;
  const sheet = new Uint8Array(W * H * 4);
  CHARACTERS.forEach((c, idx) => {
    const px = spritePixels(c);
    const ox = (idx % 8) * 32, oy = Math.floor(idx / 8) * 32;
    for (let y = 0; y < 32; y++) {
      sheet.set(px.subarray(y * 128, y * 128 + 128), ((oy + y) * W + ox) * 4);
    }
  });
  return encodePng(W, H, sheet);
}

// Personagem do Kaique (dono): camiseta branca, jeans azul, tênis branco,
// cabelo curto e barba — mesmo visual do avatar dele no Ella Office.
export const KAIQUE = { id: 'kaique', skin: '#d9a06b', hair: '#17120e', shirt: '#ffffff', pants: '#264e8a', shoes: '#ffffff', hairStyle: 'curto', accessory: 'barba', look: 'cabelo curto preto com fade, sobrancelhas grossas, barba desenhada, sorriso, camiseta branca lisa, jeans azul escuro e tênis branco' };

// Folha Woka do Kaique (96x128 = 3 quadros x 4 direções de 32x32),
// formato de personagem do WorkAdventure, gerada no build.
export function kaiqueWokaPng() {
  const W = 96, H = 128;
  const sheet = new Uint8Array(W * H * 4);
  const px = spritePixels(KAIQUE);
  for (let row = 0; row < 4; row++) for (let col = 0; col < 3; col++) {
    const ox = col * 32, oy = row * 32, bob = col === 1 ? 0 : 1;
    for (let y = 0; y < 32 - bob; y++) {
      sheet.set(px.subarray(y * 128, y * 128 + 128), ((oy + y + bob) * W + ox) * 4);
    }
  }
  return encodePng(W, H, sheet);
}
export function kaiquePng() { return encodePng(32, 32, spritePixels(KAIQUE)); }
