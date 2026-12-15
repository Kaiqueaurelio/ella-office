// Tileset pixel-art do Ella Office no WorkAdventure (32x32).
// Gerado no build da Vercel (binário não vai pelo push de texto):
// pisos com textura, paredes com janela/placa/logo, móveis completos,
// plantas, iluminação acolhedora e identidade Decode (azul-noite,
// roxo e ciano) + Podka (laranja). Sem custo, sem asset de terceiro.
import { encodePng } from './workadventure-characters.mjs';

const C = {
  navy: '#0b1e3a', navy2: '#12294d', navy3: '#1a3560', ink: '#101827',
  cream: '#f3ead9', cream2: '#e7dbc4', wall: '#efe6d4', wallShadow: '#d8c9ab',
  wood: '#b07a45', woodLight: '#c99a63', woodDark: '#7d5230', woodPale: '#d9b98a',
  floorWood: '#c8a06d', floorWood2: '#bb9059',
  carpet: '#5b6b82', carpet2: '#4c5b70',
  purple: '#6b4fa1', purpleSoft: '#8a76b8', cyan: '#35b6c9', teal: '#2a9d8f',
  orange: '#e07b2a', orangeSoft: '#eda25c', pink: '#c95f83', red: '#c63d3d',
  green: '#3f7d4e', greenLight: '#5da46b', greenDark: '#2c5a38', sage: '#9db89a',
  gray: '#8a93a3', grayDark: '#4a5261', metal: '#c7cedb',
  white: '#ffffff', black: '#161a22', gold: '#c9a227', sky: '#bfe3ee', sky2: '#8fc9dd',
  warm: '#ffd98a', warmGlow: 'rgba(255,214,130,0.35)',
};
function rgba(hex) {
  if (Array.isArray(hex)) return hex;
  if (hex.startsWith('rgba')) {
    const [r, g, b, a] = hex.slice(5, -1).split(',').map(Number);
    return [r, g, b, Math.round(a * 255)];
  }
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}
function shade(hex, f) {
  const [r, g, b, a] = rgba(hex);
  return [Math.min(255, Math.round(r * f)), Math.min(255, Math.round(g * f)), Math.min(255, Math.round(b * f)), a];
}
// ruído determinístico (textura sem aleatoriedade entre builds)
function hash(x, y, s = 0) { let h = (x * 374761393 + y * 668265263 + s * 974634211) >>> 0; h = (h ^ (h >> 13)) >>> 0; return ((h * 1274126177) >>> 0) / 4294967295; }

class Tile {
  constructor(sheet, W, ox, oy) { this.s = sheet; this.W = W; this.ox = ox; this.oy = oy; }
  px(x, y, col) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || x > 31 || y < 0 || y > 31) return;
    const c = Array.isArray(col) ? col : rgba(col);
    const i = ((this.oy + y) * this.W + this.ox + x) * 4;
    if (c[3] >= 255) { this.s.set(c, i); return; }
    const a = c[3] / 255;
    for (let k = 0; k < 3; k++) this.s[i + k] = Math.round(c[k] * a + this.s[i + k] * (1 - a));
    this.s[i + 3] = Math.max(this.s[i + 3], c[3]);
  }
  rect(x, y, w, h, col) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px(i, j, col); }
  frame(x, y, w, h, col) { this.rect(x, y, w, 1, col); this.rect(x, y + h - 1, w, 1, col); this.rect(x, y, 1, h, col); this.rect(x + w - 1, y, 1, h, col); }
  circle(cx, cy, r, col) { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.4) this.px(cx + x, cy + y, col); }
  ring(cx, cy, r, col, w = 2) { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = Math.sqrt(x * x + y * y); if (d <= r && d > r - w) this.px(cx + x, cy + y, col); } }
  line(x0, y0, x1, y1, col, w = 1) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      const x = x0 + (x1 - x0) * i / steps, y = y0 + (y1 - y0) * i / steps;
      for (let a = 0; a < w; a++) for (let b = 0; b < w; b++) this.px(x + a, y + b, col);
    }
  }
  speckle(col, n = 26, seed = 1, alpha = null) {
    for (let i = 0; i < n; i++) {
      const x = Math.floor(hash(i, seed, 3) * 32), y = Math.floor(hash(seed, i, 7) * 32);
      this.px(x, y, alpha ? [...rgba(col).slice(0, 3), alpha] : col);
    }
  }
  shadow(y = 27, w = 24) { this.rect(16 - w / 2, y, w, 3, 'rgba(20,24,35,0.20)'); this.rect(16 - w / 2 + 2, y + 3, w - 4, 1, 'rgba(20,24,35,0.12)'); }
  bars(x, y, widths, col, gap = 4, h = 2) { widths.forEach((w, i) => this.rect(x, y + i * gap, w, h, col)); }
  plant(cx = 16, base = 28, s = 1) {
    this.rect(cx - 5 * s, base - 6 * s, 10 * s, 6 * s, '#a85f3d');
    this.rect(cx - 5 * s, base - 6 * s, 10 * s, 2, '#c47a4e');
    this.line(cx, base - 6 * s, cx, base - 13 * s, C.greenDark, 2);
    const leaves = [[-7, -14], [0, -18], [7, -14], [-4, -11], [4, -11], [0, -13]];
    for (const [dx, dy] of leaves) {
      this.circle(cx + dx * s, base + dy * s, Math.max(2, 4 * s), C.green);
      this.circle(cx + dx * s - 1, base + dy * s - 1, Math.max(1, 2 * s), C.greenLight);
    }
  }
  glow(cx = 16, cy = 16, r = 15) {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const d = Math.sqrt(x * x + y * y) / r;
      if (d < 1) this.px(cx + x, cy + y, [255, 216, 138, Math.round(70 * (1 - d) * (1 - d))]);
    }
  }
}

// ---------- pisos ----------
const woodFloor = (base, alt, seed) => (d) => {
  d.rect(0, 0, 32, 32, base);
  for (let y = 0; y < 32; y += 8) { d.rect(0, y + 7, 32, 1, [...rgba(shade(base, 0.82)).slice(0,3),110]); }
  const joints = [6 + seed * 3, 20 - seed * 2, 12 + seed, 26 - seed * 3];
  joints.forEach((x, i) => d.rect(x % 32, i * 8, 1, 8, [...rgba(shade(base, 0.85)).slice(0,3),90]));
  for (let i = 0; i < 40; i++) { const x = Math.floor(hash(i, seed) * 32), y = Math.floor(hash(seed, i) * 32); d.px(x, y, [...rgba(alt).slice(0, 3), 90]); }
};
const carpet = (base, seed) => (d) => {
  d.rect(0, 0, 32, 32, base);
  for (let y = 0; y < 32; y += 2) for (let x = (y / 2) % 2; x < 32; x += 2) d.px(x, y, [...rgba(shade(base, 1.12).length ? base : base).slice(0, 3), 40]);
  d.speckle(shade(base, 0.85), 34, seed, 110); d.speckle(shade(base, 1.18), 22, seed + 9, 90);
};
const rug = (base, accent) => (d) => {
  d.rect(0, 0, 32, 32, base);
  d.speckle(shade(base, 1.1), 14, 5, 55); d.speckle(shade(base, 0.9), 12, 11, 55);
  d.px(16, 16, [...rgba(accent).slice(0,3),90]);
};
const checker = (a, b) => (d) => {
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) d.rect(x * 8, y * 8, 8, 8, (x + y) % 2 ? a : b);
  for (let i = 0; i <= 32; i += 8) { d.rect(i - 1, 0, 1, 32, 'rgba(90,80,60,0.25)'); d.rect(0, i - 1, 32, 1, 'rgba(90,80,60,0.25)'); }
  d.speckle('#ffffff', 14, 4, 60);
};
const grass = (base, seed) => (d) => {
  d.rect(0, 0, 32, 32, base);
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(hash(i, seed, 1) * 32), y = Math.floor(hash(seed, i, 2) * 32);
    d.px(x, y, hash(i, seed, 9) > 0.5 ? C.greenLight : C.greenDark);
    if (hash(i, seed, 5) > 0.8) d.px(x, y - 1, C.greenLight);
  }
};
// ---------- paredes ----------
const wallFace = (base, trim = C.navy) => (d) => {
  d.rect(0, 0, 32, 32, base);
  d.rect(0, 0, 32, 4, shade(base, 1.05)); d.rect(0, 4, 32, 1, [...rgba(trim).slice(0,3),120]);
  d.rect(0, 27, 32, 5, shade(base, 0.9)); d.rect(0, 27, 32, 1, shade(base, 0.75));
  d.speckle('#ffffff', 10, 8, 50);
};
const windowTile = (d) => {
  wallFace(C.wall)(d);
  d.rect(3, 3, 26, 22, C.sky); d.rect(3, 3, 26, 8, C.sky2);
  d.circle(23, 8, 3, C.warm); d.circle(9, 9, 3, '#ffffff'); d.circle(13, 9, 2, '#ffffff');
  d.rect(3, 18, 26, 7, '#a8c8a0'); d.circle(7, 19, 3, C.greenLight); d.circle(25, 20, 3, C.green);
  d.frame(3, 3, 26, 22, C.woodDark); d.rect(15, 3, 2, 22, C.woodDark); d.rect(3, 13, 26, 2, C.woodDark);
  d.rect(2, 25, 28, 3, C.wood); d.plant(7, 29, 0.55);
};
const glassWall = (d) => {
  d.rect(0, 0, 32, 32, '#cfe6ec'); d.rect(0, 0, 32, 5, C.navy2); d.rect(0, 27, 32, 5, C.navy2);
  d.line(4, 26, 16, 6, 'rgba(255,255,255,0.65)', 3); d.line(14, 26, 24, 8, 'rgba(255,255,255,0.45)', 2);
  d.frame(0, 0, 32, 32, C.grayDark); d.rect(15, 5, 2, 22, C.grayDark);
};
const doorTile = (d) => {
  d.rect(0, 0, 32, 32, C.cream2);
  d.rect(5, 1, 22, 31, C.wood); d.rect(7, 3, 18, 12, C.woodLight); d.frame(7, 3, 18, 12, C.woodDark);
  d.rect(7, 18, 18, 11, C.woodLight); d.frame(7, 18, 18, 11, C.woodDark);
  d.circle(23, 16, 2, C.gold); d.rect(0, 0, 5, 32, C.wallShadow); d.rect(27, 0, 5, 32, C.wallShadow);
  d.rect(5, 29, 22, 3, C.navy2);
};
const acoustic = (a, b) => (d) => {
  d.rect(0, 0, 32, 32, a);
  for (let x = 0; x < 32; x += 8) { d.rect(x, 0, 4, 32, b); d.rect(x + 4, 0, 1, 32, shade(a, 0.7)); }
  d.rect(0, 0, 32, 3, 'rgba(0,0,0,0.25)'); d.rect(0, 29, 32, 3, 'rgba(0,0,0,0.25)');
};
function signTile(bg, accent, icon) {
  return (d) => {
    wallFace(C.wall)(d);
    d.rect(2, 6, 28, 19, bg); d.frame(2, 6, 28, 19, accent); d.rect(2, 6, 28, 3, accent);
    icon(d);
    d.bars(18, 13, [9, 7], '#ffffff', 5, 2);
  };
}
const decodeLogo = (d) => {
  d.rect(0, 0, 32, 32, C.navy);
  d.rect(0, 0, 32, 3, C.purple); d.rect(0, 29, 32, 3, C.cyan);
  // símbolo </> em degradê roxo->ciano
  d.line(11, 9, 5, 16, C.purpleSoft, 3); d.line(5, 16, 11, 23, C.purpleSoft, 3);
  d.line(21, 9, 27, 16, C.cyan, 3); d.line(27, 16, 21, 23, C.cyan, 3);
  d.line(18, 8, 14, 24, '#ffffff', 3);
  d.bars(9, 26, [14], '#ffffff', 4, 2);
};
const podkaLogo = (d) => {
  d.rect(0, 0, 32, 32, '#1c2430');
  d.ring(16, 15, 11, C.orange, 3);
  d.rect(10, 7, 4, 9, C.cyan); d.circle(12, 7, 2, C.cyan); d.line(12, 16, 12, 21, C.cyan, 2);
  d.rect(19, 7, 4, 9, C.orangeSoft); d.circle(21, 7, 2, C.orangeSoft); d.line(21, 16, 21, 21, C.orangeSoft, 2);
  d.bars(9, 27, [14], '#ffffff', 4, 2);
};
const onAir = (d) => {
  d.rect(0, 0, 32, 32, '#241016'); d.frame(2, 8, 28, 16, C.red); d.rect(4, 10, 24, 12, '#3d1220');
  d.circle(9, 16, 3, '#ff4d4d'); d.bars(14, 13, [11, 8], '#ffb3b3', 5, 2); d.glow(16, 16, 15);
};
// ---------- móveis ----------
const deskBase = (d, top = C.woodLight) => {
  d.shadow(29, 30);
  d.rect(0, 10, 32, 16, top); d.rect(0, 10, 32, 4, shade(top, 1.12)); d.rect(0, 23, 32, 3, shade(top, 0.78));
  d.frame(0, 10, 32, 16, C.woodDark);
  d.rect(2, 26, 4, 4, C.woodDark); d.rect(26, 26, 4, 4, C.woodDark);
};
const monitor = (screen, accent) => (d) => {
  deskBase(d);
  d.rect(5, 0, 22, 16, C.black); d.rect(7, 2, 18, 12, screen);
  d.bars(9, 4, [10, 13, 8], accent, 3, 2);
  d.rect(14, 16, 4, 3, C.grayDark); d.rect(9, 19, 14, 2, C.grayDark);
  d.rect(5, 21, 22, 4, '#e8ecf2'); d.frame(5, 21, 22, 4, C.gray);
  d.circle(28, 20, 2, C.white); d.rect(27, 17, 2, 3, C.pink);
};
const chair = (col) => (d) => {
  d.shadow(28, 18);
  d.rect(8, 5, 16, 14, col); d.rect(8, 5, 16, 3, shade(col, 1.2)); d.frame(8, 5, 16, 14, shade(col, 0.65));
  d.rect(6, 18, 20, 6, shade(col, 0.9)); d.frame(6, 18, 20, 6, shade(col, 0.6));
  d.rect(15, 24, 2, 4, C.grayDark); d.line(9, 29, 23, 29, C.grayDark, 2);
  d.circle(9, 30, 1, C.black); d.circle(23, 30, 1, C.black);
};
const sofa = (col, part) => (d) => {
  d.shadow(29, 32);
  d.rect(0, 5, 32, 15, shade(col, 0.92)); d.rect(0, 5, 32, 4, shade(col, 1.15));
  d.rect(0, 18, 32, 10, col); d.frame(0, 18, 32, 10, shade(col, 0.65));
  if (part === 'left') { d.rect(0, 9, 8, 19, shade(col, 0.8)); d.frame(0, 9, 8, 19, shade(col, 0.55)); }
  if (part === 'right') { d.rect(24, 9, 8, 19, shade(col, 0.8)); d.frame(24, 9, 8, 19, shade(col, 0.55)); }
  d.rect(11, 11, 10, 8, C.cream); d.frame(11, 11, 10, 8, shade(col, 0.7));
};
const shelf = (d) => {
  d.shadow(29, 26);
  d.rect(3, 2, 26, 27, C.woodDark); d.rect(5, 4, 22, 23, '#5d3d24');
  const cols = [C.red, C.teal, C.gold, C.purple, C.cyan, C.orange, C.pink, C.green];
  for (let row = 0; row < 3; row++) {
    const y = 5 + row * 8;
    for (let i = 0; i < 7; i++) { const h = 5 + ((i + row) % 3); d.rect(6 + i * 3, y + 6 - h, 2, h, cols[(i + row * 3) % cols.length]); }
    d.rect(5, y + 6, 22, 2, C.wood);
  }
};
const tableRound = (d) => {
  d.shadow(27, 24); d.circle(16, 16, 12, C.woodLight); d.ring(16, 16, 12, C.woodDark, 2);
  d.circle(16, 16, 8, shade(C.woodLight, 1.06));
  d.circle(11, 13, 2, C.white); d.circle(21, 18, 2, C.pink); d.rect(14, 20, 5, 3, C.teal);
};
const meetingTable = (part) => (d) => {
  d.rect(0, 5, 32, 22, C.wood); d.rect(0, 5, 32, 4, C.woodLight); d.rect(0, 23, 32, 4, C.woodDark);
  d.rect(0, 14, 32, 5, shade(C.wood, 1.08));
  if (part === 'left') { d.rect(0, 5, 3, 22, C.woodDark); d.circle(9, 16, 3, C.navy2); d.circle(9, 16, 1, C.cyan); }
  if (part === 'right') { d.rect(29, 5, 3, 22, C.woodDark); d.rect(18, 13, 7, 5, C.white); d.bars(19, 14, [5, 4], C.gray, 2, 1); }
  if (part === 'mid') { d.rect(12, 13, 8, 6, C.black); d.bars(13, 14, [6, 4], C.cyan, 2, 1); }
  d.speckle(C.woodDark, 12, 6, 70);
};
const tvScreen = (chart) => (d) => {
  wallFace(C.wall)(d);
  d.rect(2, 4, 28, 19, C.black); d.rect(4, 6, 24, 15, C.navy2);
  if (chart) {
    const hs = [5, 8, 6, 11, 9];
    hs.forEach((h, i) => d.rect(7 + i * 4, 19 - h, 3, h, [C.cyan, C.purpleSoft, C.teal, C.orangeSoft, C.pink][i]));
    d.line(6, 19, 27, 19, '#ffffff');
  } else {
    d.line(12, 9, 7, 13, C.purpleSoft, 2); d.line(7, 13, 12, 17, C.purpleSoft, 2);
    d.line(20, 9, 25, 13, C.cyan, 2); d.line(25, 13, 20, 17, C.cyan, 2);
    d.line(17, 8, 15, 18, '#ffffff', 2);
  }
  d.rect(14, 23, 4, 3, C.grayDark);
};
const whiteboard = (kanban) => (d) => {
  wallFace(C.wall)(d);
  d.rect(2, 4, 28, 21, '#f7f9fb'); d.frame(2, 4, 28, 21, C.gray);
  if (kanban) {
    const cols = [C.pink, C.gold, C.teal];
    cols.forEach((c, i) => { d.rect(5 + i * 9, 7, 7, 15, shade(c, 1.35)); d.rect(6 + i * 9, 9, 5, 4, c); d.rect(6 + i * 9, 15, 5, 4, '#ffffff'); });
  } else {
    d.bars(5, 7, [12, 18, 9], C.gray, 4, 2);
    d.circle(23, 16, 5, 'rgba(53,182,201,0.35)'); d.ring(23, 16, 5, C.cyan, 2);
    d.line(5, 21, 12, 17, C.orange, 2); d.line(12, 17, 17, 19, C.orange, 2);
  }
  d.rect(8, 25, 16, 2, C.gray);
};
const poster = (a, b) => (d) => {
  wallFace(C.wall)(d);
  d.rect(6, 3, 20, 24, a); d.rect(6, 15, 20, 12, b);
  d.circle(16, 11, 5, C.warm); d.line(6, 22, 13, 15, C.navy2, 3); d.line(13, 15, 19, 20, C.navy2, 3); d.line(19, 20, 26, 14, C.navy2, 3);
  d.frame(6, 3, 20, 24, C.woodDark); d.bars(10, 24, [12], '#ffffff', 4, 2);
};
const counter = (items) => (d) => {
  d.shadow(29, 30);
  d.rect(1, 13, 30, 14, C.navy2); d.rect(1, 13, 30, 3, C.metal); d.frame(1, 13, 30, 14, C.navy);
  d.rect(5, 19, 9, 6, C.navy3); d.rect(18, 19, 9, 6, C.navy3);
  items(d);
};
const plantBig = (d) => { d.shadow(29, 20); d.plant(16, 30, 1.25); };
const plantSmall = (d) => { d.shadow(28, 14); d.plant(16, 29, 0.8); };
const tree = (d) => {
  d.shadow(29, 24); d.rect(14, 20, 4, 9, C.woodDark);
  d.circle(16, 12, 10, C.greenDark); d.circle(10, 16, 7, C.green); d.circle(22, 16, 7, C.green);
  d.circle(13, 9, 5, C.greenLight); d.circle(20, 8, 4, C.greenLight);
  d.circle(11, 14, 1, C.orange); d.circle(21, 17, 1, C.pink); d.circle(17, 11, 1, C.gold);
};
const lampFloor = (d) => {
  d.glow(16, 12, 15); d.shadow(29, 14);
  d.line(16, 12, 16, 27, C.grayDark, 2); d.rect(10, 27, 12, 2, C.grayDark);
  d.rect(9, 3, 14, 10, C.warm); d.rect(11, 3, 10, 3, '#ffe9b0'); d.frame(9, 3, 14, 10, C.gold);
};
const hangingLamp = (d) => {
  d.glow(16, 14, 15);
  d.line(16, 0, 16, 7, C.grayDark, 2);
  d.rect(8, 7, 16, 4, C.navy2); d.rect(10, 11, 12, 4, C.warm); d.circle(16, 15, 3, '#ffe9b0');
};
const beanbag = (col) => (d) => {
  d.shadow(28, 24); d.circle(16, 19, 10, col); d.circle(16, 15, 7, shade(col, 1.12));
  d.ring(16, 17, 6, shade(col, 0.8), 2); d.circle(13, 13, 2, shade(col, 1.3));
};
const micBoom = (flip) => (d) => {
  const x = flip ? 24 : 8;
  d.line(x, 28, x, 12, C.black, 2); d.line(x, 12, flip ? 13 : 19, 7, C.black, 2);
  d.rect(flip ? 9 : 18, 4, 5, 8, C.grayDark); d.frame(flip ? 9 : 18, 4, 5, 8, C.black);
  d.circle(flip ? 11 : 20, 13, 3, 'rgba(53,182,201,0.5)');
};
const cameraTripod = (d) => {
  d.shadow(29, 20);
  d.line(16, 16, 9, 29, C.black, 2); d.line(16, 16, 23, 29, C.black, 2); d.line(16, 16, 16, 29, C.black, 2);
  d.rect(8, 6, 16, 10, C.black); d.circle(16, 11, 4, C.navy3); d.circle(16, 11, 2, C.cyan);
  d.circle(22, 8, 1, '#ff4d4d');
};
const ringLight = (d) => {
  d.shadow(29, 18); d.line(16, 18, 16, 28, C.black, 2); d.line(10, 29, 22, 29, C.black, 2);
  d.ring(16, 11, 8, '#fff3cf', 3); d.ring(16, 11, 8, C.gold, 1); d.glow(16, 11, 14);
  d.rect(14, 9, 4, 5, C.black);
};
const serverRack = (d) => {
  d.shadow(29, 22); d.rect(6, 2, 20, 27, '#1c2430'); d.frame(6, 2, 20, 27, C.black);
  for (let i = 0; i < 5; i++) {
    const y = 5 + i * 5; d.rect(8, y, 16, 3, C.navy3);
    d.circle(10, y + 1, 1, i % 2 ? C.teal : '#7ee787'); d.circle(14, y + 1, 1, C.cyan);
    d.bars(17, y + 1, [5], C.gray, 3, 1);
  }
};
const fridge = (d) => {
  d.shadow(29, 22); d.rect(7, 2, 18, 27, '#dfe6ee'); d.frame(7, 2, 18, 27, C.gray);
  d.rect(7, 11, 18, 2, C.gray); d.rect(21, 5, 2, 5, C.grayDark); d.rect(21, 14, 2, 7, C.grayDark);
  d.rect(10, 5, 4, 3, C.pink); d.rect(15, 6, 3, 3, C.gold);
};
const coffeeMachine = (d) => counter((dd) => {
  dd.rect(9, 3, 14, 11, C.black); dd.rect(11, 5, 10, 4, C.grayDark); dd.circle(20, 6, 1, '#ff4d4d');
  dd.rect(13, 10, 6, 3, C.white); dd.line(12, 1, 13, 3, 'rgba(255,255,255,0.8)'); dd.line(18, 1, 19, 3, 'rgba(255,255,255,0.8)');
});
const printer = (d) => {
  d.shadow(28, 26); d.rect(4, 14, 24, 12, '#e8ecf2'); d.frame(4, 14, 24, 12, C.gray);
  d.rect(8, 5, 16, 10, C.white); d.frame(8, 5, 16, 10, C.gray); d.bars(10, 8, [12, 9], C.gray, 3, 1);
  d.rect(8, 20, 16, 3, C.navy3); d.circle(24, 17, 1, '#7ee787');
};
const cabinet = (d) => {
  d.shadow(29, 26); d.rect(3, 6, 26, 22, C.wood); d.frame(3, 6, 26, 22, C.woodDark);
  d.rect(15, 6, 2, 22, C.woodDark); d.circle(13, 17, 1, C.gold); d.circle(19, 17, 1, C.gold);
  d.plant(9, 8, 0.45); d.rect(19, 2, 7, 5, C.teal); d.rect(20, 0, 5, 3, C.orange);
};
const divider = (col) => (d) => {
  d.rect(0, 10, 32, 14, shade(col, 1.25)); d.rect(0, 10, 32, 3, col); d.rect(0, 22, 32, 2, shade(col, 0.8));
  for (let x = 4; x < 32; x += 8) d.rect(x, 13, 1, 9, 'rgba(255,255,255,0.35)');
  d.plant(8, 12, 0.4); d.plant(24, 12, 0.4);
};
const fountain = (d) => {
  d.shadow(28, 28); d.circle(16, 18, 12, C.metal); d.circle(16, 18, 10, C.sky2); d.circle(16, 18, 7, C.sky);
  d.rect(14, 6, 4, 12, C.gray); d.circle(16, 6, 3, C.sky);
  d.line(16, 7, 9, 15, 'rgba(255,255,255,0.85)', 2); d.line(16, 7, 23, 15, 'rgba(255,255,255,0.85)', 2);
};
const bench = (d) => {
  d.shadow(27, 28);
  d.rect(2, 10, 28, 4, C.wood); d.rect(2, 16, 28, 5, C.woodLight); d.frame(2, 16, 28, 5, C.woodDark);
  d.rect(4, 21, 3, 6, C.grayDark); d.rect(25, 21, 3, 6, C.grayDark);
  for (let x = 6; x < 28; x += 6) d.rect(x, 10, 1, 4, C.woodDark);
};
const clockTile = (d) => {
  wallFace(C.wall)(d); d.circle(16, 14, 9, C.white); d.ring(16, 14, 9, C.navy2, 2);
  d.line(16, 14, 16, 8, C.ink, 2); d.line(16, 14, 21, 16, C.ink, 2); d.circle(16, 14, 1, C.orange);
};
const neonStrip = (d) => {
  wallFace(C.navy2)(d);
  d.line(2, 14, 15, 14, C.purpleSoft, 3); d.line(15, 14, 30, 14, C.cyan, 3);
  d.glow(16, 14, 15); d.bars(10, 20, [12], '#ffffff', 4, 2);
};
const plantWall = (d) => {
  d.rect(0, 0, 32, 32, C.greenDark);
  for (let i = 0; i < 26; i++) {
    const x = 3 + Math.floor(hash(i, 3) * 26), y = 3 + Math.floor(hash(3, i) * 26);
    d.circle(x, y, 3, i % 3 ? C.green : C.greenLight);
  }
  d.circle(8, 9, 1, C.pink); d.circle(24, 20, 1, C.gold); d.circle(18, 7, 1, '#ffffff');
};
const welcomeMat = (d) => {
  d.rect(1, 6, 30, 20, C.navy2); d.frame(1, 6, 30, 20, C.cyan);
  d.line(12, 11, 8, 16, C.purpleSoft, 2); d.line(8, 16, 12, 21, C.purpleSoft, 2);
  d.line(20, 11, 24, 16, C.cyan, 2); d.line(24, 16, 20, 21, C.cyan, 2);
};
const glowTile = (d) => d.glow(16, 16, 16);
const shadowTile = (d) => { d.rect(2, 24, 28, 5, 'rgba(20,24,35,0.16)'); d.rect(5, 29, 22, 2, 'rgba(20,24,35,0.10)'); };
const arcade = (d) => {
  d.shadow(29, 20); d.rect(7, 2, 18, 27, C.purple); d.frame(7, 2, 18, 27, C.navy);
  d.rect(9, 5, 14, 11, C.black); d.rect(11, 7, 10, 7, C.cyan); d.circle(16, 10, 2, C.pink);
  d.circle(12, 20, 2, C.red); d.circle(20, 20, 2, C.gold); d.bars(11, 24, [10], '#ffffff', 4, 2);
};
const guitar = (d) => {
  d.shadow(29, 18); d.circle(14, 21, 7, C.wood); d.circle(18, 16, 5, C.woodLight); d.circle(15, 19, 2, C.black);
  d.line(19, 13, 27, 3, C.woodDark, 3); d.rect(25, 1, 5, 4, C.woodDark);
};
const booksStack = (d) => {
  d.shadow(28, 20);
  d.rect(7, 23, 18, 4, C.teal); d.rect(9, 19, 15, 4, C.orange); d.rect(8, 15, 13, 4, C.purple);
  d.rect(10, 11, 10, 4, C.pink); d.bars(9, 24, [10], '#ffffff', 4, 1);
};
const trophy = (d) => {
  d.shadow(29, 22); d.rect(5, 20, 22, 8, C.woodDark); d.rect(5, 20, 22, 2, C.wood);
  d.circle(16, 11, 6, C.gold); d.rect(13, 15, 6, 5, C.gold); d.ring(10, 11, 3, C.gold, 2); d.ring(22, 11, 3, C.gold, 2);
  d.circle(16, 10, 2, '#ffe9b0');
};
const waterCooler = (d) => {
  d.shadow(29, 16); d.rect(11, 12, 10, 16, '#e8ecf2'); d.frame(11, 12, 10, 16, C.gray);
  d.rect(12, 3, 8, 10, 'rgba(120,200,230,0.85)'); d.frame(12, 3, 8, 10, C.sky2);
  d.circle(14, 17, 1, C.cyan); d.circle(18, 17, 1, C.red);
};
const kitchenTable = (d) => {
  d.shadow(29, 32); d.rect(0, 8, 32, 18, C.woodPale); d.frame(0, 8, 32, 18, C.woodDark);
  d.circle(9, 18, 3, C.white); d.circle(23, 18, 3, C.white); d.circle(16, 18, 2, C.orange);
  d.rect(3, 25, 3, 4, C.woodDark); d.rect(26, 25, 3, 4, C.woodDark);
};
const stool = (col) => (d) => {
  d.shadow(27, 16); d.circle(16, 15, 8, col); d.ring(16, 15, 8, shade(col, 0.7), 2);
  d.line(11, 21, 9, 28, C.grayDark, 2); d.line(21, 21, 23, 28, C.grayDark, 2);
};
const sinkCounter = (d) => counter((dd) => {
  dd.rect(8, 5, 16, 8, C.metal); dd.frame(8, 5, 16, 8, C.gray); dd.line(16, 5, 16, 1, C.grayDark, 2); dd.line(16, 1, 20, 1, C.grayDark, 2);
});
const stove = (d) => counter((dd) => {
  dd.rect(7, 4, 18, 9, C.black);
  dd.ring(12, 8, 3, C.gray, 1); dd.ring(20, 8, 3, C.gray, 1); dd.circle(12, 8, 1, C.red);
});
const receptionDesk = (d) => {
  d.shadow(29, 30);
  d.rect(1, 10, 30, 17, C.navy2); d.rect(1, 10, 30, 4, C.woodLight); d.frame(1, 10, 30, 17, C.navy);
  d.line(13, 17, 10, 21, C.purpleSoft, 2); d.line(10, 21, 13, 25, C.purpleSoft, 2);
  d.line(19, 17, 22, 21, C.cyan, 2); d.line(22, 21, 19, 25, C.cyan, 2);
  d.plant(6, 12, 0.45); d.rect(24, 5, 5, 6, C.black); d.bars(25, 6, [3, 3], C.cyan, 2, 1);
};
const focusBooth = (d) => {
  d.shadow(29, 26); d.rect(4, 3, 24, 25, C.navy3); d.frame(4, 3, 24, 25, C.navy);
  d.rect(7, 6, 18, 13, '#cfe6ec'); d.line(9, 18, 17, 7, 'rgba(255,255,255,0.7)', 2);
  d.rect(7, 21, 18, 4, C.woodLight); d.circle(24, 22, 1, C.gold);
};
const hedge = (d) => {
  d.rect(0, 8, 32, 20, C.greenDark);
  for (let i = 0; i < 22; i++) d.circle(3 + Math.floor(hash(i, 8) * 26), 11 + Math.floor(hash(8, i) * 14), 4, i % 2 ? C.green : C.greenLight);
  d.circle(9, 14, 1, C.pink); d.circle(23, 19, 1, C.gold);
};
const flowers = (d) => {
  grass('#4a7d52', 12)(d);
  const cols = [C.pink, C.gold, '#ffffff', C.orangeSoft, C.purpleSoft];
  for (let i = 0; i < 12; i++) {
    const x = 3 + Math.floor(hash(i, 21) * 26), y = 4 + Math.floor(hash(21, i) * 24);
    d.circle(x, y, 2, cols[i % cols.length]); d.circle(x, y, 1, C.warm);
  }
};
const stonePath = (d) => {
  grass('#527f57', 7)(d);
  d.circle(10, 9, 6, '#cfc8b8'); d.circle(22, 20, 7, '#c2bba8'); d.circle(9, 25, 5, '#d8d1c0');
  d.speckle(C.gray, 16, 3, 90);
};
const deck = (d) => woodFloor('#a87c52', C.woodDark, 4)(d);
const signDept = (col, letter) => signTile(C.navy2, col, (d) => {
  d.circle(9, 16, 5, col); d.bars(7, 14, [4, 4], '#ffffff', 3, 1);
  if (letter) d.rect(8, 15, 2, 2, C.navy);
});

// nome, colide, desenho — ordem = gid-1
export const TILES = [
  ['empty', false, () => {}],
  ['grass', false, grass('#527f57', 2)],
  ['grassDark', false, grass('#40684a', 5)],
  ['flowers', false, flowers],
  ['stonePath', false, stonePath],
  ['deck', false, deck],
  ['corridorWood', false, woodFloor('#d3af7d', C.wood, 1)],
  ['woodWarm', false, woodFloor(C.floorWood, C.woodDark, 2)],
  ['woodPale', false, woodFloor('#dec39b', C.wood, 3)],
  ['woodDarkFloor', false, woodFloor('#8a6544', C.woodDark, 4)],
  ['carpetNavy', false, carpet('#46586f', 3)],
  ['carpetPurple', false, carpet('#66588a', 4)],
  ['carpetTeal', false, carpet('#4d7a78', 5)],
  ['carpetWarm', false, carpet('#8a7a68', 6)],
  ['carpetGreen', false, carpet('#5f7d63', 7)],
  ['kitchenTile', false, checker('#efe6d4', '#b7c4ae')],
  ['bathTile', false, checker('#e8f0f2', '#a9c6cf')],
  ['rugNavy', false, rug('#2c4066', C.cyan)],
  ['rugPurple', false, rug('#57457e', C.purpleSoft)],
  ['rugTeal', false, rug('#33665f', C.teal)],
  ['rugOrange', false, rug('#8a5a34', C.orangeSoft)],
  ['rugPink', false, rug('#7d4a5e', C.pink)],
  ['rugGreen', false, rug('#47684e', C.sage)],
  ['glow', false, glowTile],
  ['softShadow', false, shadowTile],
  ['welcomeMat', false, welcomeMat],
  ['wallCream', true, wallFace(C.wall)],
  ['wallNavy', true, wallFace(C.navy2, C.cyan)],
  ['wallPurple', true, wallFace('#5d4a82', C.purpleSoft)],
  ['wallTeal', true, wallFace('#3d6b66', C.teal)],
  ['wallOrange', true, wallFace('#8a5a34', C.orangeSoft)],
  ['window', true, windowTile],
  ['glassWall', true, glassWall],
  ['door', false, doorTile],
  ['acousticDark', true, acoustic('#333a47', '#454f61')],
  ['acousticOrange', true, acoustic('#7d5230', C.orange)],
  ['acousticBlue', true, acoustic('#2c4066', C.cyan)],
  ['decodeLogo', true, decodeLogo],
  ['podkaLogo', true, podkaLogo],
  ['onAir', true, onAir],
  ['neonStrip', true, neonStrip],
  ['tvDecode', true, tvScreen(false)],
  ['tvChart', true, tvScreen(true)],
  ['whiteboard', true, whiteboard(false)],
  ['kanban', true, whiteboard(true)],
  ['posterSunset', true, poster('#e8a56b', '#6b4fa1')],
  ['posterTeal', true, poster('#7fc4bd', '#2c4066')],
  ['clock', true, clockTile],
  ['plantWall', true, plantWall],
  ['signBigBoss', true, signTile(C.navy, C.gold, (d) => { d.rect(5, 14, 9, 5, C.gold); d.line(5, 14, 7, 10, C.gold, 2); d.line(9, 14, 9, 9, C.gold, 2); d.line(13, 14, 11, 10, C.gold, 2); })],
  ['signDiretoria', true, signTile('#57457e', C.purpleSoft, (d) => { d.circle(9, 16, 5, C.purpleSoft); d.circle(9, 14, 2, '#ffffff'); d.rect(6, 18, 6, 2, '#ffffff'); })],
  ['signReuniao', true, signTile('#33665f', C.teal, (d) => { d.circle(7, 15, 3, '#ffffff'); d.circle(12, 15, 3, C.teal); d.rect(5, 19, 9, 2, '#ffffff'); })],
  ['signPodka', true, signTile('#3d2a1a', C.orange, (d) => { d.rect(8, 10, 4, 8, C.orange); d.circle(10, 10, 2, C.orangeSoft); d.line(10, 18, 10, 22, C.orange, 2); })],
  ['signAtendimento', true, signDept(C.pink)],
  ['signMarketing', true, signDept(C.purpleSoft)],
  ['signProducao', true, signDept(C.orangeSoft)],
  ['signTecnologia', true, signDept(C.cyan)],
  ['signFinanceiro', true, signDept(C.teal)],
  ['signDescanso', true, signDept(C.sage)],
  ['signRefeitorio', true, signDept(C.gold)],
  ['wallSide', true, (d) => { d.rect(0, 0, 32, 32, C.wall); d.rect(0, 0, 5, 32, shade(C.wall, 0.9)); d.rect(27, 0, 5, 32, shade(C.wall, 0.94)); d.speckle('#ffffff', 8, 6, 45); }],
  ['desk', true, (d) => { deskBase(d); d.rect(5, 16, 9, 5, C.white); d.bars(6, 17, [7, 5], C.gray, 2, 1); d.circle(25, 18, 2, C.pink); d.plant(27, 15, 0.4); }],
  ['deskMonitor', true, monitor(C.navy2, C.cyan)],
  ['deskMonitorDesign', true, monitor('#57457e', C.pink)],
  ['deskMonitorChart', true, monitor('#1f4d44', '#7ee787')],
  ['deskLaptop', true, (d) => { deskBase(d); d.rect(10, 6, 13, 10, C.black); d.rect(12, 8, 9, 6, C.sky); d.bars(13, 9, [6, 4], C.navy2, 2, 1); d.rect(8, 16, 17, 3, C.metal); d.circle(27, 20, 2, C.white); }],
  ['chairNavy', true, chair(C.navy3)],
  ['chairPurple', true, chair(C.purple)],
  ['chairTeal', true, chair(C.teal)],
  ['chairOrange', true, chair('#c46a35')],
  ['sofaLeft', true, sofa('#4d6a8a', 'left')],
  ['sofaMid', true, sofa('#4d6a8a', 'mid')],
  ['sofaRight', true, sofa('#4d6a8a', 'right')],
  ['sofaGreenLeft', true, sofa('#5f7d63', 'left')],
  ['sofaGreenMid', true, sofa('#5f7d63', 'mid')],
  ['sofaGreenRight', true, sofa('#5f7d63', 'right')],
  ['armchair', true, (d) => { d.shadow(28, 24); d.rect(6, 7, 20, 13, '#a85f6d'); d.rect(6, 7, 20, 3, '#c47a88'); d.rect(4, 15, 6, 12, '#8a4a58'); d.rect(22, 15, 6, 12, '#8a4a58'); d.rect(9, 18, 14, 8, '#b56a78'); d.frame(9, 18, 14, 8, '#7d4250'); }],
  ['bookshelf', true, shelf],
  ['cabinet', true, cabinet],
  ['plantBig', true, plantBig],
  ['plantSmall', true, plantSmall],
  ['tree', true, tree],
  ['hedge', true, hedge],
  ['lampFloor', true, lampFloor],
  ['hangingLamp', false, hangingLamp],
  ['tableRound', true, tableRound],
  ['meetingLeft', true, meetingTable('left')],
  ['meetingMid', true, meetingTable('mid')],
  ['meetingRight', true, meetingTable('right')],
  ['podcastTable', true, (d) => { d.shadow(29, 32); d.rect(0, 9, 32, 17, '#3a2c22'); d.rect(0, 9, 32, 4, C.wood); d.frame(0, 9, 32, 17, C.black); d.circle(9, 18, 4, C.orange); d.circle(23, 18, 4, C.cyan); d.rect(14, 15, 5, 6, C.black); d.bars(15, 17, [3], '#ff4d4d', 2, 2); }],
  ['micLeft', true, micBoom(false)],
  ['micRight', true, micBoom(true)],
  ['camera', true, cameraTripod],
  ['ringLight', true, ringLight],
  ['reception', true, receptionDesk],
  ['printer', true, printer],
  ['server', true, serverRack],
  ['focusBooth', true, focusBooth],
  ['dividerPink', true, divider(C.pink)],
  ['dividerPurple', true, divider(C.purpleSoft)],
  ['dividerOrange', true, divider(C.orangeSoft)],
  ['dividerCyan', true, divider(C.cyan)],
  ['dividerTeal', true, divider(C.teal)],
  ['counter', true, counter((d) => { d.plant(8, 14, 0.45); d.circle(22, 10, 3, C.orange); d.circle(26, 11, 2, C.pink); })],
  ['coffee', true, coffeeMachine],
  ['fridge', true, fridge],
  ['sink', true, sinkCounter],
  ['stove', true, stove],
  ['kitchenTable', true, kitchenTable],
  ['stoolTeal', true, stool(C.teal)],
  ['stoolOrange', true, stool(C.orangeSoft)],
  ['waterCooler', true, waterCooler],
  ['beanbagPink', true, beanbag('#c47a94')],
  ['beanbagTeal', true, beanbag('#5d9a92')],
  ['beanbagGold', true, beanbag('#c9a86b')],
  ['arcade', true, arcade],
  ['guitar', true, guitar],
  ['booksStack', true, booksStack],
  ['trophy', true, trophy],
  ['fountain', true, fountain],
  ['bench', true, bench],
  ['sideTable', true, (d) => { d.shadow(28, 20); d.circle(16, 15, 9, C.woodLight); d.ring(16, 15, 9, C.woodDark, 2); d.rect(13, 11, 6, 4, C.purple); d.circle(21, 18, 2, C.white); }],
  ['rugRound', false, (d) => { d.circle(16, 16, 14, '#57457e'); d.ring(16, 16, 14, C.purpleSoft, 2); d.ring(16, 16, 9, shade('#57457e', 1.3), 2); d.circle(16, 16, 3, C.purpleSoft); }],
  ['carpetRunner', false, (d) => { d.rect(0, 4, 32, 24, '#2c4066'); d.rect(0, 4, 32, 2, C.cyan); d.rect(0, 26, 32, 2, C.cyan); d.line(16, 9, 22, 16, C.purpleSoft); d.line(22, 16, 16, 23, C.purpleSoft); d.line(16, 23, 10, 16, C.purpleSoft); d.line(10, 16, 16, 9, C.purpleSoft); }],
];

export const TILE = Object.fromEntries(TILES.map(([name], i) => [name, i + 1]));
export const TILE_COUNT = TILES.length;
export const TILE_COLUMNS = 16;
export const COLLIDING_TILES = TILES
  .map(([name, collides], i) => (collides ? { id: i, properties: [{ name: 'collides', type: 'bool', value: true }] } : null))
  .filter(Boolean);

export function tilesetPng() {
  const cols = TILE_COLUMNS;
  const rows = Math.ceil(TILES.length / cols);
  const W = cols * 32, H = rows * 32;
  const sheet = new Uint8Array(W * H * 4);
  TILES.forEach(([, , draw], i) => {
    draw(new Tile(sheet, W, (i % cols) * 32, Math.floor(i / cols) * 32));
  });
  return encodePng(W, H, sheet);
}
