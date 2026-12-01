import * as THREE from 'three';

import type { Gen3MetatileGraphics } from '../../gen3/Gen3StateAdapter';
import { PX } from './ModelKit';

/**
 * Cercas norte-sul.
 *
 * No GBA uma cerca que corre de norte a sul e desenhada de cima: um trilho
 * fino (4 a 7 px) na camada de cima do tile, o mesmo tile repetido coluna
 * abaixo (F0/F1 de madeira e F4/F5 brancas no tileset geral, 320 em
 * Saffron). Dobrada como os outros objetos, cada tile virava um cartao
 * virado para o sul com o trilho em pe: de longe, um poste alto e fino
 * (Pewter, Saffron, Vermilion) ou, solta no mapa, pedacos deitados na
 * grama (Cerulean).
 *
 * Aqui ela vira cerca de verdade, ao longo da coluna: mourao fino em cada
 * tile e duas travessas, nas cores do proprio desenho (pintadas, sem
 * textura, como os cartoes), esticada na vertical como os objetos em pe.
 * Um cartao norte-sul sozinho sumia de frente para a camera (virava uma
 * linha); os mouroes aparecem de qualquer angulo. As pontas (os cantos
 * que ligam com a cerca leste-oeste) continuam cartoes normais; a cerca
 * vai do pe do canto de cima ao pe do canto de baixo.
 */

export interface FenceRun {
  x: number;
  y0: number;
  y1: number;
  metatileId: number;
  // Faixa do trilho no tile (px, x0..x1 inclusive).
  band: [number, number];
  // Ha canto (objeto) logo acima / logo abaixo da fileira?
  capTop: boolean;
  capBottom: boolean;
  // Cerca (branca, cinza, azul, tileset geral) ou corrimao de ponte
  // (trilho amarelo/marrom nos tilesets das cidades e rotas).
  rail: 'fence' | 'bridge';
}

interface Block {
  metatileId: number;
  collision: number;
  elevation: number;
}

const MAX_BAND = 8;
const MIN_ROWS = 12;

// Cercas do tileset geral (todo o FRLG ao ar livre): F0/F1 de madeira e
// F4/F5 brancas. Nos tilesets das cidades a mesma forma (faixa estreita
// repetida) tambem e beira de penhasco, cano de predio...: ali so conta
// trilho claro (branco, cinza, azul) longe de parede.
const PRIMARY_FENCES = new Set([0xf0, 0xf1, 0xf4, 0xf5]);
const PRIMARY_COUNT = 0x280;

/** Faixa estreita e alta do desenho na camada de cima (o trilho). */
function railBand(
  graphics: Gen3MetatileGraphics | null | undefined,
  maxBand = MAX_BAND,
): [number, number] | null {
  if (!graphics) {
    return null;
  }

  let x0 = PX;
  let x1 = -1;
  let rows = 0;

  for (let y = 0; y < PX; y++) {
    let any = false;

    for (let x = 0; x < PX; x++) {
      if (graphics.topPixels[(y * PX + x) * 4 + 3] !== 0) {
        any = true;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
      }
    }

    rows += any ? 1 : 0;
  }

  return x1 >= 0 && x1 - x0 + 1 <= maxBand && rows >= MIN_ROWS ? [x0, x1] : null;
}

export function findNorthSouthFences(
  width: number,
  height: number,
  blocks: readonly (Block | undefined)[],
  graphics: ReadonlyMap<number, Gen3MetatileGraphics | null>,
  taken: ReadonlySet<number>,
  // Inclui os corrimaos de ponte (rail: 'bridge').
  options: { bridges?: boolean } = {},
): FenceRun[] {
  const runs: FenceRun[] = [];
  const bands = new Map<number, [number, number] | null>();
  const bridgeIds = new Set<number>();
  const bandOf = (id: number): [number, number] | null => {
    if (!bands.has(id)) {
      const source = graphics.get(id);
      let band = railBand(source);

      if (band && id < PRIMARY_COUNT && !PRIMARY_FENCES.has(id)) {
        band = null;
      }

      if (band && id >= PRIMARY_COUNT && source) {
        const [main] = railColors(source, band);
        const luma = main[0] * 0.3 + main[1] * 0.59 + main[2] * 0.11;
        const blue = main[2] > main[0] + 30 && main[2] >= main[1];

        const saturation =
          (Math.max(...main) - Math.min(...main)) / Math.max(1, Math.max(...main));

        // Claro e sem cor (branco, cinza) ou azul; o amarelo das pontes e o
        // corrimao da ponte, nao cerca.
        if (!((luma >= 150 && saturation < 0.3) || blue)) {
          // Trilho amarelo ou marrom claro: corrimao de ponte.
          const warm = main[0] >= main[2] + 30 && main[1] >= main[2] + 10 && luma >= 120;

          if (options.bridges && warm) {
            bridgeIds.add(id);
          } else {
            band = null;
          }
        }
      }

      bands.set(id, band);
    }

    return bands.get(id)!;
  };
  // Parede ao lado (bloco solido com desenho grande na camada de cima):
  // cano de predio, nao cerca.
  const wallAt = (x: number, y: number): boolean => {
    const block = x >= 0 && x < width ? blocks[y * width + x] : undefined;
    const top = block && block.collision !== 0 ? graphics.get(block.metatileId)?.topPixels : undefined;

    if (!top) {
      return false;
    }

    let opaque = 0;

    for (let p = 3; p < top.length; p += 4) {
      opaque += top[p] !== 0 ? 1 : 0;
    }

    return opaque > (PX * PX) / 2;
  };
  const solid = (x: number, y: number): boolean => {
    const block = y >= 0 && y < height ? blocks[y * width + x] : undefined;

    return !!block && block.collision !== 0 && block.elevation !== 1;
  };

  for (let x = 0; x < width; x++) {
    let y = 0;

    while (y < height) {
      const block = blocks[y * width + x];
      const band = block && block.collision !== 0 && !taken.has(y * width + x) ? bandOf(block.metatileId) : null;

      if (!block || !band) {
        y++;
        continue;
      }

      const center = (band[0] + band[1]) / 2;

      // A fileira segue pelo mesmo tile ou por outro trilho no mesmo lugar
      // do tile: o corrimao da Ponte Pepita alterna trecho liso e trecho
      // com pilar (2EE/2CD), e cada um sozinho virava cartao em pe.
      const continues = (row: number): boolean => {
        const next = row >= 0 && row < height ? blocks[row * width + x] : undefined;

        if (!next || next.collision === 0 || taken.has(row * width + x)) {
          return false;
        }

        if (next.metatileId === block.metatileId) {
          return true;
        }

        // So nos trilhos dos tilesets das cidades; as cercas do tileset
        // geral ja eram fileiras do mesmo tile, com os cantos como cartao.
        if (block.metatileId < PRIMARY_COUNT || next.metatileId < PRIMARY_COUNT) {
          return false;
        }

        // O pilar e um pouco mais largo que o trilho (ate 12 px).
        const nextBand =
          bandOf(next.metatileId) ?? railBand(graphics.get(next.metatileId), 12);

        return (
          !!nextBand &&
          nextBand[0] <= center &&
          nextBand[1] >= center &&
          Math.abs((nextBand[0] + nextBand[1]) / 2 - center) <= 3
        );
      };

      // Pilar logo acima do primeiro trilho (comeco da ponte, borda do mapa).
      let y0 = y;

      while (continues(y0 - 1) && blocks[(y0 - 1) * width + x]?.metatileId !== block.metatileId) {
        y0--;
      }

      while (continues(y)) {
        y++;
      }

      const secondary = block.metatileId >= PRIMARY_COUNT;
      let walls = 0;

      for (let row = y0; secondary && row < y; row++) {
        walls += wallAt(x - 1, row) || wallAt(x + 1, row) ? 1 : 0;
      }

      if (y - y0 >= 2 && walls * 2 < y - y0) {
        runs.push({
          x,
          y0,
          y1: y - 1,
          metatileId: block.metatileId,
          band,
          capTop: solid(x, y0 - 1),
          capBottom: solid(x, y),
          rail: bridgeIds.has(block.metatileId) ? 'bridge' : 'fence',
        });
      }
    }
  }

  return runs;
}

/** Cores do trilho: a mais comum, a mais escura e a mais clara. */
function railColors(graphics: Gen3MetatileGraphics, band: [number, number]): [number[], number[], number[]] {
  const counts = new Map<string, { rgb: number[]; count: number }>();

  for (let y = 0; y < PX; y++) {
    for (let x = band[0]; x <= band[1]; x++) {
      const p = (y * PX + x) * 4;

      if (graphics.topPixels[p + 3] === 0) {
        continue;
      }

      const rgb = [graphics.topPixels[p], graphics.topPixels[p + 1], graphics.topPixels[p + 2]];
      const key = rgb.join(',');
      const entry = counts.get(key) ?? { rgb, count: 0 };

      entry.count++;
      counts.set(key, entry);
    }
  }

  const entries = [...counts.values()].filter((entry) => entry.count >= 2);
  const all = entries.length ? entries : [...counts.values()];
  const luma = (rgb: number[]): number => rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
  const dark = all.reduce((best, entry) => (luma(entry.rgb) < luma(best.rgb) ? entry : best)).rgb;
  const light = all.reduce((best, entry) => (luma(entry.rgb) > luma(best.rgb) ? entry : best)).rgb;
  // Cor da cerca: a mais comum tirando o contorno (o mais escuro).
  const body = all.filter((entry) => entry.rgb !== dark);
  const main = (body.length ? body : all).reduce((best, entry) => (entry.count > best.count ? entry : best)).rgb;

  return [main, dark, light];
}

// Alturas (px do desenho): cerca de 12 px, como as leste-oeste; travessas
// de 2 px nas linhas 3-5 e 8-10 contadas do topo.
const FENCE_PX = 12;
const POST = 3 / PX;
const RAIL = 1.2 / PX;

/** Caixa com uma cor por face (laterais e fundo mais escuros). */
function coloredBox(
  x0: number, x1: number, y0: number, y1: number, z0: number, z1: number,
  light: THREE.Color, dark: THREE.Color,
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);

  geometry.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

  const colors = new Float32Array(24 * 3);
  // +x, -x, +y, -y, +z, -z
  const faces = [dark, dark, light, dark, light, dark];

  for (let face = 0; face < 6; face++) {
    for (let vertex = 0; vertex < 4; vertex++) {
      colors.set([faces[face].r, faces[face].g, faces[face].b], (face * 4 + vertex) * 3);
    }
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  return geometry;
}

/** Junta caixas numa geometria so (posicao, cor e indice). */
function merge(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (const geometry of geometries) {
    const base = positions.length / 3;
    const position = geometry.attributes.position;
    const color = geometry.attributes.color;

    for (let i = 0; i < position.count; i++) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i));
      colors.push(color.getX(i), color.getY(i), color.getZ(i));
    }

    for (const index of geometry.index!.array) {
      indices.push(base + index);
    }

    geometry.dispose();
  }

  const merged = new THREE.BufferGeometry();

  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  merged.setIndex(indices);

  return merged;
}

const toColor = (rgb: number[], shade = 1): THREE.Color =>
  new THREE.Color().setRGB((rgb[0] / 255) * shade, (rgb[1] / 255) * shade, (rgb[2] / 255) * shade, THREE.SRGBColorSpace);

export function buildFenceRun(run: FenceRun, graphics: Gen3MetatileGraphics): THREE.Group {
  const root = new THREE.Group();
  root.name = 'fence-ns';

  // Frente e topo na cor mais clara do desenho (o branco da cerca branca,
  // o claro da madeira); laterais na cor do corpo; cabeca e sombra das
  // travessas no contorno.
  const [main, dark, bright] = railColors(graphics, run.band);
  const light = toColor(bright);
  const shadow = toColor(main, 0.9);
  const outline = toColor(dark);
  const z0 = run.y0;
  const z1 = run.capBottom ? run.y1 + 2 : run.y1 + 1;
  const height = FENCE_PX / PX;
  const x = run.x + (run.band[0] + run.band[1] + 1) / 2 / PX;
  const parts: THREE.BufferGeometry[] = [];

  // Mourao no pe de cada tile (onde ficam os da cerca leste-oeste), com a
  // cabeca escura do contorno.
  for (let z = z0 + 1; z <= z1 + 0.001; z++) {
    parts.push(coloredBox(x - POST / 2, x + POST / 2, 0, height, z - POST, z, light, shadow));
    parts.push(coloredBox(x - POST / 2 - 0.004, x + POST / 2 + 0.004, height - 0.02, height + 0.012, z - POST - 0.004, z + 0.004, outline, outline));
  }

  // Duas travessas ao longo da coluna.
  for (const fromTop of [3, 8]) {
    const top = height - fromTop / PX;

    parts.push(coloredBox(x - RAIL / 2, x + RAIL / 2, top - 2 / PX, top, z0 + POST / 2, z1 - POST / 2, light, shadow));
    parts.push(coloredBox(x - RAIL / 2, x + RAIL / 2, top - 2.6 / PX, top - 2 / PX, z0 + POST / 2, z1 - POST / 2, outline, outline));
  }

  const mesh = new THREE.Mesh(merge(parts), new THREE.MeshBasicMaterial({ vertexColors: true }));

  root.add(mesh);

  // Esticada na vertical como os cartoes dos objetos (PlayerRenderer).
  root.userData.upright = [mesh];

  return root;
}

/**
 * Cerca leste-oeste como modelo 3D: no GBA ela e desenhada de frente (os
 * mouroes e as travessas do tile). Do desenho saem as colunas dos
 * mouroes (colunas de pixel quase cheias), as linhas das travessas
 * (linhas quase cheias) e as cores; o modelo e feito de caixas nessas
 * posicoes, em pe na base do tile, ao longo da fileira.
 *
 * artAt(px, py): pixel do desenho recortado (sem o chao), RGBA empacotado
 * (0 = transparente), em pixels do mapa.
 */
export function buildEastWestFenceRun(
  x0: number,
  x1: number,
  y: number,
  artAt: (px: number, py: number) => number,
): THREE.Group | undefined {
  const width = (x1 - x0 + 1) * PX;
  const top = y * PX;
  // Sombra no chao (tom de grama/verde-agua) nao e cerca: cercas sao
  // cinza, branco, madeira.
  const raw = artAt;

  artAt = (px, py) => {
    const value = raw(px, py);
    const r = value >>> 24;
    const g = (value >>> 16) & 255;
    const b = (value >>> 8) & 255;

    return value !== 0 && g > r + 10 && g + 10 > b ? 0 : value;
  };

  const opaque = (px: number, row: number): boolean => artAt(x0 * PX + px, top + row) !== 0;

  // Linhas com desenho: altura da cerca.
  let firstRow = PX;
  let lastRow = -1;

  for (let row = 0; row < PX; row++) {
    for (let px = 0; px < width; px++) {
      if (opaque(px, row)) {
        firstRow = Math.min(firstRow, row);
        lastRow = Math.max(lastRow, row);
        break;
      }
    }
  }

  if (lastRow < firstRow) {
    return undefined;
  }

  const rows = lastRow - firstRow + 1;

  // Mouroes: colunas com 70%+ das linhas da cerca.
  const posts: Array<[number, number]> = [];

  for (let px = 0; px < width; px++) {
    let count = 0;

    for (let row = firstRow; row <= lastRow; row++) {
      count += opaque(px, row) ? 1 : 0;
    }

    if (count * 10 >= rows * 7) {
      const last = posts[posts.length - 1];

      if (last && last[1] === px - 1) {
        last[1] = px;
      } else {
        posts.push([px, px]);
      }
    }
  }

  // Travessas: linhas quase cheias (95%+ das colunas: passam por tras dos
  // mouroes e pelos vaos entre eles).
  const rails: Array<[number, number]> = [];

  for (let row = firstRow; row <= lastRow; row++) {
    let count = 0;

    for (let px = 0; px < width; px++) {
      count += opaque(px, row) ? 1 : 0;
    }

    if (count * 100 >= width * 95) {
      const last = rails[rails.length - 1];

      if (last && last[1] === row - 1) {
        last[1] = row;
      } else {
        rails.push([row, row]);
      }
    }
  }

  if (posts.length === 0 && rails.length === 0) {
    return undefined;
  }

  // Cores: a mais comum (corpo), a mais escura (contorno), a mais clara.
  const counts = new Map<number, number>();

  for (let row = firstRow; row <= lastRow; row++) {
    for (let px = 0; px < width; px++) {
      const value = artAt(x0 * PX + px, top + row);

      if (value !== 0) {
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }
    }
  }

  const rgb = (value: number): number[] => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255];
  const luma = (value: number): number => {
    const [r, g, b] = rgb(value);

    return r * 0.3 + g * 0.59 + b * 0.11;
  };
  const all = [...counts.entries()];
  const dark = all.reduce((best, entry) => (luma(entry[0]) < luma(best[0]) ? entry : best))[0];
  const light = all.reduce((best, entry) => (luma(entry[0]) > luma(best[0]) ? entry : best))[0];
  const body = all.filter((entry) => entry[0] !== dark);
  const main = (body.length ? body : all).reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0];

  // Frente na cor do corpo, topo no claro, contorno no escuro.
  const front = toColor(rgb(main));
  const side = toColor(rgb(main), 0.85);
  const outline = toColor(rgb(dark));
  const highlight = toColor(rgb(light));

  // Base no pe do desenho; profundidade no meio da faixa de baixo do tile.
  const base = lastRow + 1;
  const heightOf = (row: number): number => (base - row) / PX;
  const z = y + (lastRow + 1) / PX - 0.12;
  const depth = POST;
  const parts: THREE.BufferGeometry[] = [];

  for (const [from, to] of posts) {
    const left = x0 + from / PX;
    const right = x0 + (to + 1) / PX;
    // Topo do mourao: primeira linha com desenho nessas colunas.
    let postTop = lastRow;

    for (let row = firstRow; row <= lastRow; row++) {
      let hit = false;

      for (let px = from; px <= to && !hit; px++) {
        hit = opaque(px, row);
      }

      if (hit) {
        postTop = row;
        break;
      }
    }

    parts.push(coloredBox(left, right, 0, heightOf(postTop), z - depth / 2, z + depth / 2, front, side));
    parts.push(
      coloredBox(left - 0.004, right + 0.004, heightOf(postTop) - 0.02, heightOf(postTop) + 0.012, z - depth / 2 - 0.004, z + depth / 2 + 0.004, highlight, outline),
    );
  }

  for (const [from, to] of rails) {
    parts.push(
      coloredBox(x0, x1 + 1, heightOf(to + 1), heightOf(from), z - RAIL / 2, z + RAIL / 2, front, side),
    );
  }

  const root = new THREE.Group();
  root.name = 'fence-ew';

  const mesh = new THREE.Mesh(merge(parts), new THREE.MeshBasicMaterial({ vertexColors: true }));

  root.add(mesh);
  root.userData.upright = [mesh];

  return root;
}

/**
 * Poste de luz vermelho da Ciclovia: desenhado em pe na camada de BAIXO do
 * bloco (o chao), numa faixa estreita (ate 9 px) com o vermelho do poste,
 * em colunas de 3+ blocos solidos, entre as pontas de duas cercas cinza. A
 * cabeca da luminaria fica no bloco do lado (camada de cima), na altura do
 * topo do poste: `head`. Nada disso passa por findNorthSouthFences (que le
 * a camada de cima); ficava deitado no chao.
 */
export function findBarrierColumns(
  width: number,
  height: number,
  blocks: readonly (Block | undefined)[],
  graphics: ReadonlyMap<number, Gen3MetatileGraphics | null>,
  taken: ReadonlySet<number>,
  barrierColors: ReadonlySet<number>,
): Array<{ x: number; y0: number; y1: number; head?: number }> {
  const cache = new Map<number, boolean>();
  const barrierArt = (metatileId: number): boolean => {
    let result = cache.get(metatileId);

    if (result !== undefined) {
      return result;
    }

    const source = graphics.get(metatileId);
    result = false;

    if (source) {
      let top = 0;

      for (let p = 3; p < source.topPixels.length; p += 4) {
        top += source.topPixels[p] !== 0 ? 1 : 0;
      }

      let red = 0;
      let rows = 0;
      let x0 = PX;
      let x1 = -1;

      for (let y = 0; y < PX; y++) {
        let any = false;

        for (let x = 0; x < PX; x++) {
          const p = (y * PX + x) * 4;
          const r = source.pixels[p];
          const g = source.pixels[p + 1];
          const b = source.pixels[p + 2];

          // Grama do chao fica de fora.
          if (source.pixels[p + 3] === 0 || (g > r + 10 && g + 10 > b)) {
            continue;
          }

          any = true;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          red += barrierColors.has((r << 16) | (g << 8) | b) ? 1 : 0;
        }

        rows += any ? 1 : 0;
      }

      result = top < 12 && red >= 8 && rows >= 12 && x1 - x0 + 1 <= 9;
    }

    cache.set(metatileId, result);

    return result;
  };
  const isBarrier = (x: number, y: number): boolean => {
    const block = blocks[y * width + x];

    return !!block && block.collision !== 0 && !taken.has(y * width + x) && barrierArt(block.metatileId);
  };
  // Cabeca da luminaria: camada de cima de um bloco vizinho com o vermelho.
  const headArt = (index: number): boolean => {
    const block = blocks[index];
    const top = block ? graphics.get(block.metatileId)?.topPixels : undefined;
    let opaque = 0;
    let red = 0;

    for (let p = 0; top && p < top.length; p += 4) {
      if (top[p + 3] !== 0) {
        opaque++;
        red += barrierColors.has((top[p] << 16) | (top[p + 1] << 8) | top[p + 2]) ? 1 : 0;
      }
    }

    return opaque >= 12 && red >= 8;
  };
  const columns: Array<{ x: number; y0: number; y1: number; head?: number }> = [];

  for (let x = 0; x < width; x++) {
    let y = 0;

    while (y < height) {
      if (!isBarrier(x, y)) {
        y++;
        continue;
      }

      const y0 = y;

      while (y < height && isBarrier(x, y)) {
        y++;
      }

      if (y - y0 >= 3) {
        let head: number | undefined;

        for (let row = y0; row < y && head === undefined; row++) {
          for (const nx of [x + 1, x - 1]) {
            const index = row * width + nx;

            if (nx >= 0 && nx < width && !taken.has(index) && headArt(index)) {
              head = index;
              break;
            }
          }
        }

        columns.push({ x, y0, y1: y - 1, head });
      }
    }
  }

  return columns;
}
