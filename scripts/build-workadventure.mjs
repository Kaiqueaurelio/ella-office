#!/usr/bin/env node
// Gera o WorkAdventure no build da Vercel (binário não vai pelo push de
// texto): tileset pixel-art detalhado, mapa organizado com móveis,
// placas e logos, os 32 personagens customizados e o personagem do Kaique.
import { writeFileSync, mkdirSync } from 'node:fs';
import { CHARACTERS, charactersSheetPng, kaiquePng, kaiqueWokaPng } from './workadventure-characters.mjs';
import { tilesetPng, TILE_COUNT } from './workadventure-tiles.mjs';
import { buildMap, agentsJson } from './workadventure-map.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'workadventure');
mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, 'tileset.png'), tilesetPng());
console.log(`workadventure/tileset.png gerado (${TILE_COUNT} tiles detalhados)`);
writeFileSync(path.join(dir, 'decode-ella-office.tmj'), JSON.stringify(buildMap(), null, 1));
writeFileSync(path.join(dir, 'agents.json'), JSON.stringify(agentsJson(), null, 1));
console.log('workadventure/decode-ella-office.tmj e agents.json gerados (salas organizadas, 32 agentes)');
writeFileSync(path.join(dir, 'characters.png'), charactersSheetPng());
writeFileSync(path.join(dir, 'characters.json'), JSON.stringify(CHARACTERS, null, 1));
console.log(`workadventure/characters.png gerado (${CHARACTERS.length} personagens customizados)`);

writeFileSync(path.join(dir, 'kaique.png'), kaiquePng());
writeFileSync(path.join(dir, 'kaique-woka.png'), kaiqueWokaPng());
console.log('workadventure/kaique.png e kaique-woka.png gerados (personagem do Kaique)');
