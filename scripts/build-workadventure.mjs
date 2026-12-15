#!/usr/bin/env node
// Gera workadventure/tileset.png e characters.png no build
// (binário não vai pelo push de texto). characters.png traz os 32
// personagens customizados, um sprite próprio por agente.
import { writeFileSync, mkdirSync } from 'node:fs';
import { CHARACTERS, charactersSheetPng, kaiquePng, kaiqueWokaPng } from './workadventure-characters.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'workadventure');
mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, 'tileset.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAQAAAACACAYAAADktbcKAAADtklEQVR4nO3dv2skZRwG8GcltVWKFBIOCeEIIYoEBLE4Du+KFGKRKqYQyyu0kcM/QQ4bLa4Ui5gqhVikuJPjikMQgmgI4QhBjmCRIpX/QCz8QVzlsjuZudnl+/lUIbvvPO8MzLPvzuyygyTnAUqaSZLT3456CZ97ZTFJsri01kv+0eFukmRtebOX/N2DrSTJ5utzveRv/XyaJFle62f/D3b/3P+3Nm/2kv/D1qMkyUfry73kf7lzkCTZP/y1l/yVpVfzUi/JwERQAFCYAoDCFAAUpgCgMAUAhSkAKEwBQGEKAApTAFCYAoDCFAAUpgCgMAUAhSkAKEwBQGEKAApTAFCYAoDCFAAUpgCgMAUAhSkAKEwBQGEKAApTAFCYAoDCFAAUpgCgsEH8PDiUNdP3BKC4QZ/hM0myunqjl/C9vcdJkk/XV3vJ/2xnL0nywY3rveR//fhpkuT+7Y1e8u882E6SzM8v9JJ/cnKcJFn5/HYv+fufPEiSnB/3c/wHC9u95F7kGgAUpgCgMAUAhSkAKMxdABp7ND/3z983T057nAlNKQDGdvHEH/6fIpguE1sA354utrq99+aOWt1eVf938g8/rgSmh2sAUJgCYGSXvfqP+zz6pwCgMAUAhSkAKEwBQGEKgJGNenvPbcDpoQCgMAXAWC57dffqP10m9pOATK6/T3LfBZh+CoDGnPTTz1sAKGxiVwC+vAPdswKAwhQAFKYAoDAFAIUpAChMAUBhCgAKUwBQmAKAwgZJzvueBBTW68+DAwAVNV5+vL0w96+3Dk+OT1/oUka+/Mr5bRl70sM7PqzrAyFffuX8to11F+CynR/1OU3Jl185vwtuA0JhIxfAOM3WRQvKl185vytWAFDYOBcszn//cWukJ7785ua425YvX34PrACgMAUAhY1TAIO/ljbP1eHyR778yvmdsAKAwpo01XmSDF8QudCOXbeffPmV81t1lckO3+t80TsuX37l/FaMMumrfqjhqgdGvvzK+Z0a6afBnm3ca7Txa9t3G40bdnjrVqNxSw8ftpL/7N5Ko3HX7u63kv/ax981GvfLF++2kv/O+p1G477fud9K/spX7zcat//hN63kz87ONhp3dnbWSn6XXASEwhQAFKYAoDAFAIUpAChMAUBhCgAKUwBQmE8Cypc/2fmdGnly19/Y+M+BePrT9uCyx9oiX37l/K54CwCFKQAoTAFAYQoAClMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwHH8AhvBVDpTmGqMAAAAASUVORK5CYII=', 'base64'));
console.log('workadventure/tileset.png gerado');
writeFileSync(path.join(dir, 'characters.png'), charactersSheetPng());
writeFileSync(path.join(dir, 'characters.json'), JSON.stringify(CHARACTERS, null, 1));
console.log(`workadventure/characters.png gerado (${CHARACTERS.length} personagens customizados)`);

writeFileSync(path.join(dir, 'kaique.png'), kaiquePng());
writeFileSync(path.join(dir, 'kaique-woka.png'), kaiqueWokaPng());
console.log('workadventure/kaique.png e kaique-woka.png gerados (personagem do Kaique)');
