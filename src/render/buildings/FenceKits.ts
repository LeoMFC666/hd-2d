import * as THREE from 'three';

import type { FenceFamily } from './FenceFamilies';
import type { FenceSprite } from './FenceSprite';
import { dataTexture } from './ModelKit';

/**
 * Modelos 3D das cercas, um por familia (FenceFamilies), com a textura do
 * proprio desenho do jogo - como as casas (ModelKit): pixel art em cima
 * de volumes, filtro "nearest".
 *
 * Leitura do desenho (vista de frente, a cerca leste-oeste):
 *  - mourao: coluna quase toda cheia; as linhas de cima com as cores mais
 *    claras sao a TAMPA (vira a face de cima, projetada de cima), o resto
 *    ate o pe e o CORPO (as laterais, projetadas de frente);
 *  - travessa: linhas cheias entre os mouroes (projetadas de frente).
 *
 * Os modelos de cada familia:
 *  - mourao: mourao redondo (prisma de 8 lados) com tampa branca
 *    abaulada e travessa de 2 px de espessura;
 *  - tronco: tronco redondo com o anel da madeira em cima, sem travessa;
 *  - grade: pe de ferro fino (caixa), corrimao de 3 px e barras de 1 px;
 *  - pedra: pedra octogonal baixa e larga, com a face de cima do desenho;
 *  - ponte: corrimao de madeira (viga com o desenho de cima), pilares e o
 *    poste da ponta, tudo da arte da ponte (buildBridgeRail).
 *
 * A cerca norte-sul do GBA e desenhada de cima e nao mostra o mourao de
 * frente: ela usa a textura da cerca leste-oeste da mesma familia (do
 * mapa, de outro mapa ja montado ou o metatile do tileset geral) e so tira
 * do proprio desenho onde ficam os mouroes.
 *
 * Unidades: 1 = 1 metatile, x leste, z sul, y para cima (16 px = 1).
 */

const PX = 16;

// --- desenho -------------------------------------------------------------

function luma(value: number): number {
  return (value >>> 24) * 0.3 + ((value >>> 16) & 255) * 0.59 + ((value >>> 8) & 255) * 0.11;
}

function isShadowTone(value: number): boolean {
  const r = value >>> 24;
  const g = (value >>> 16) & 255;
  const b = (value >>> 8) & 255;

  return Math.max(r, g, b) - Math.min(r, g, b) < 24 && luma(value) > 100 && luma(value) < 170;
}

/**
 * Cores claras de um desenho: as que ficam acima de 60% do caminho entre
 * a cor mais comum (o corpo) e a mais clara - a tampa branca do mourao, o
 * anel do tronco.
 */
function lightColors(counts: Map<number, number>): Set<number> {
  const entries = [...counts.entries()].filter(([, count]) => count >= 2);

  if (entries.length === 0) {
    return new Set();
  }

  const common = entries.reduce((best, entry) => (entry[1] > best[1] ? entry : best));
  const brightest = Math.max(...entries.map(([value]) => luma(value)));
  const threshold = luma(common[0]) + (brightest - luma(common[0])) * 0.6;

  return new Set(entries.filter(([value]) => luma(value) >= threshold).map(([value]) => value));
}

function rowColors(sprite: FenceSprite, row: number): Map<number, number> {
  const counts = new Map<number, number>();

  for (let col = 0; col < sprite.width; col++) {
    const value = sprite.pixels[row * sprite.width + col];

    if (value !== 0) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }

  return counts;
}

/**
 * Tira o que nao e a cerca: a sombra cinza no chao (linhas de baixo quase
 * so de uma cor de sombra) e, em cima, linhas de outro objeto que vieram
 * no mesmo bloco (cores que nao aparecem no resto do desenho).
 */
function cleanFrontSprite(sprite: FenceSprite): FenceSprite {
  const { width } = sprite;
  let bottom = sprite.height;
  const last = bottom > 0 ? rowColors(sprite, bottom - 1) : new Map<number, number>();
  const shadow = [...last.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  if (shadow !== undefined && isShadowTone(shadow)) {
    while (bottom > 1) {
      const counts = rowColors(sprite, bottom - 1);
      const total = [...counts.values()].reduce((sum, count) => sum + count, 0);

      if ((counts.get(shadow) ?? 0) < total * 0.85) {
        break;
      }

      bottom--;
    }
  }

  // O maior bloco de linhas de cima (ate 4) sem cor em comum com o resto.
  let top = 0;

  for (let k = 1; k <= 4 && k < bottom - 4; k++) {
    const upper = new Set<number>();
    const lower = new Set<number>();

    for (let row = 0; row < k; row++) {
      for (const value of rowColors(sprite, row).keys()) {
        upper.add(value);
      }
    }

    for (let row = k; row < bottom; row++) {
      for (const value of rowColors(sprite, row).keys()) {
        lower.add(value);
      }
    }

    if (upper.size > 0 && ![...upper].some((value) => lower.has(value))) {
      top = k;
    }
  }

  while (top < bottom && rowColors(sprite, top).size === 0) {
    top++;
  }

  while (bottom > top && rowColors(sprite, bottom - 1).size === 0) {
    bottom--;
  }

  if (bottom <= top || (top === 0 && bottom === sprite.height)) {
    return sprite;
  }

  return {
    pixels: sprite.pixels.slice(top * width, bottom * width),
    width,
    height: bottom - top,
    top: sprite.top + top,
  };
}

export interface FrontPost {
  // Colunas (inclusivas) e linhas do desenho: topo, fim da tampa, pe.
  c0: number;
  c1: number;
  top: number;
  capEnd: number;
}

export interface FrontRail {
  // Linhas r0..r1 (inclusivas) e trechos [c0, c1) com desenho.
  r0: number;
  r1: number;
  spans: Array<[number, number]>;
  // Linha mais clara (a face de cima da travessa).
  topRow: number;
}

/** Cerca vista de frente, lida em mouroes e travessas. */
export interface FrontArt {
  sprite: FenceSprite;
  posts: FrontPost[];
  rails: FrontRail[];
  // Linha do pe (a mesma para todos os mouroes).
  bottom: number;
  // Coluna de travessa fora dos mouroes (lateral das travessas norte-sul).
  railColumn: number;
  texture?: THREE.DataTexture;
}

export function analyzeFront(raw: FenceSprite): FrontArt {
  const sprite = cleanFrontSprite(raw);
  const { width, height, pixels } = sprite;
  const opaque = (col: number, row: number): boolean => pixels[row * width + col] !== 0;
  const isPost: boolean[] = [];

  for (let col = 0; col < width; col++) {
    let count = 0;

    for (let row = 0; row < height; row++) {
      count += opaque(col, row) ? 1 : 0;
    }

    isPost.push(count >= height * 0.6);
  }

  const groups: Array<{ c0: number; c1: number; top: number; bottom: number }> = [];

  for (let col = 0; col < width; col++) {
    if (!isPost[col]) {
      continue;
    }

    const c0 = col;

    while (col + 1 < width && isPost[col + 1]) {
      col++;
    }

    let top = height;
    let bottom = -1;

    // O pe sem a sombra (o canto da fileira tem a sombra do vizinho embaixo).
    for (let c = c0; c <= col; c++) {
      for (let row = 0; row < height; row++) {
        if (opaque(c, row)) {
          top = Math.min(top, row);

          if (!isShadowTone(pixels[row * width + c])) {
            bottom = Math.max(bottom, row);
          }
        }
      }
    }

    groups.push({ c0, c1: col, top, bottom: bottom < 0 ? height - 1 : bottom });
  }

  // Pe comum: o mais frequente (o canto que desce para a cerca norte-sul
  // tem o trilho dela embaixo, abaixo do pe dos outros).
  const bottoms = new Map<number, number>();

  for (const group of groups) {
    bottoms.set(group.bottom, (bottoms.get(group.bottom) ?? 0) + 1);
  }

  const bottom = groups.length
    ? [...bottoms.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]
    : height - 1;

  const posts: FrontPost[] = groups.map((group) => {
    const counts = new Map<number, number>();

    for (let row = group.top; row <= bottom; row++) {
      for (let col = group.c0; col <= group.c1; col++) {
        const value = pixels[row * width + col];

        if (value !== 0) {
          counts.set(value, (counts.get(value) ?? 0) + 1);
        }
      }
    }

    // Tampa: ate a ultima linha (nos 3/4 de cima) com cor clara.
    const light = lightColors(counts);
    const limit = group.top + Math.floor((bottom - group.top) * 0.75);
    let capEnd = group.top;

    for (let row = group.top; row <= limit; row++) {
      for (let col = group.c0; col <= group.c1; col++) {
        if (light.has(pixels[row * width + col])) {
          capEnd = row;
        }
      }
    }

    return { c0: group.c0, c1: group.c1, top: group.top, capEnd: Math.min(capEnd, bottom - 1) };
  });

  // Travessas: linhas (acima do pe) cheias entre os mouroes.
  const between: number[] = [];

  for (let col = 0; col < width; col++) {
    if (!isPost[col]) {
      between.push(col);
    }
  }

  const rails: FrontRail[] = [];
  let railColumn = -1;

  if (between.length > 0) {
    const isRailRow = (row: number): boolean => {
      let count = 0;

      for (const col of between) {
        count += opaque(col, row) ? 1 : 0;
      }

      return count >= between.length * 0.5;
    };

    for (let row = 0; row <= bottom; row++) {
      if (!isRailRow(row)) {
        continue;
      }

      const r0 = row;

      while (row + 1 <= bottom && isRailRow(row + 1)) {
        row++;
      }

      const spans: Array<[number, number]> = [];
      const hit = (col: number): boolean => {
        for (let r = r0; r <= row; r++) {
          if (opaque(col, r)) {
            return true;
          }
        }

        return false;
      };

      for (let col = 0; col < width; col++) {
        if (!hit(col)) {
          continue;
        }

        const s0 = col;

        while (col + 1 < width && hit(col + 1)) {
          col++;
        }

        spans.push([s0, col + 1]);
      }

      let topRow = r0;

      for (let r = r0; r <= row; r++) {
        const sample = between.find((col) => opaque(col, r));
        const best = between.find((col) => opaque(col, topRow));

        if (sample !== undefined && (best === undefined || luma(pixels[r * width + sample]) > luma(pixels[topRow * width + best]))) {
          topRow = r;
        }
      }

      rails.push({ r0, r1: row, spans, topRow });

      if (railColumn < 0) {
        railColumn = between.find((col) => hit(col)) ?? -1;
      }
    }
  }

  // Coluna de travessa tipica: a de desenho (nas linhas das travessas)
  // mais repetido - a primeira podia cair na curva de um canto.
  if (rails.length > 0) {
    const signatures = new Map<string, { col: number; count: number }>();

    for (const col of between) {
      const values = rails.flatMap((rail) => [...Array(rail.r1 - rail.r0 + 1).keys()].map((i) => pixels[(rail.r0 + i) * width + col]));

      if (values.every((value) => value === 0)) {
        continue;
      }

      const key = values.join(',');
      const entry = signatures.get(key) ?? { col, count: 0 };

      entry.count++;
      signatures.set(key, entry);
    }

    const best = [...signatures.values()].sort((a, b) => b.count - a.count)[0];

    if (best) {
      railColumn = best.col;
    }
  }

  return { sprite, posts, rails, bottom, railColumn };
}

/**
 * Mourao tipico de uma cerca: o de desenho mais repetido (a fileira pode
 * comecar num canto, com outro desenho).
 */
export function typicalPost(art: FrontArt): FrontPost | undefined {
  const { sprite } = art;
  const counts = new Map<string, { post: FrontPost; count: number }>();

  for (const post of art.posts) {
    const values: number[] = [];

    for (let row = post.top; row <= art.bottom; row++) {
      for (let col = post.c0; col <= post.c1; col++) {
        values.push(sprite.pixels[row * sprite.width + col]);
      }
    }

    const key = `${post.c1 - post.c0}:${values.join(',')}`;
    const entry = counts.get(key) ?? { post, count: 0 };

    entry.count++;
    counts.set(key, entry);
  }

  return [...counts.values()].sort((a, b) => b.count - a.count)[0]?.post;
}

// --- textura -------------------------------------------------------------

/**
 * Textura do desenho, sem buracos: os pixels transparentes recebem a cor
 * do opaco mais perto (as faces sao solidas; na borda de um mourao o
 * "nearest" pegava o transparente do lado e abria um risco).
 */
function solidTexture(sprite: FenceSprite): THREE.DataTexture {
  const { width, height, pixels } = sprite;
  const out = new Uint8Array(width * height * 4);
  const filled = new Uint32Array(pixels);

  for (let pass = 0; pass < 24; pass++) {
    let changed = false;
    const source = filled.slice();

    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        if (source[row * width + col] !== 0) {
          continue;
        }

        const near = [
          col > 0 ? source[row * width + col - 1] : 0,
          col + 1 < width ? source[row * width + col + 1] : 0,
          row > 0 ? source[(row - 1) * width + col] : 0,
          row + 1 < height ? source[(row + 1) * width + col] : 0,
        ].find((value) => value !== 0);

        if (near) {
          filled[row * width + col] = near;
          changed = true;
        }
      }
    }

    if (!changed) {
      break;
    }
  }

  for (let i = 0; i < filled.length; i++) {
    const value = filled[i];

    out[i * 4] = value >>> 24;
    out[i * 4 + 1] = (value >>> 16) & 255;
    out[i * 4 + 2] = (value >>> 8) & 255;
    out[i * 4 + 3] = 255;
  }

  return dataTexture(out, width, height);
}

// Um material por modelo (o mapa descarta os seus ao ser refeito); a
// textura do desenho e guardada no proprio desenho e reaproveitada.
function materialOf(art: { sprite: FenceSprite; texture?: THREE.DataTexture }): THREE.MeshBasicMaterial {
  art.texture ??= solidTexture(art.sprite);

  return new THREE.MeshBasicMaterial({ map: art.texture, vertexColors: true, side: THREE.DoubleSide });
}

// --- geometria -----------------------------------------------------------

type V3 = [number, number, number];
type V2 = [number, number];

// Luz: cima 1, sul 0.97, leste 0.84, oeste 0.74, norte 0.61 (as casas usam
// 0.97 / 0.82 / 0.72 / 0.6).
function sideShade(nx: number, nz: number): number {
  return 0.79 + 0.18 * nz + 0.05 * nx;
}

class Geo {
  readonly positions: number[] = [];
  readonly uvs: number[] = [];
  readonly colors: number[] = [];

  tri(points: [V3, V3, V3], uv: [V2, V2, V2], shade: number): void {
    for (let i = 0; i < 3; i++) {
      this.positions.push(...points[i]);
      this.uvs.push(...uv[i]);
      this.colors.push(shade, shade, shade);
    }
  }

  quad(points: [V3, V3, V3, V3], uv: [V2, V2, V2, V2], shade: number): void {
    this.tri([points[0], points[1], points[2]], [uv[0], uv[1], uv[2]], shade);
    this.tri([points[0], points[2], points[3]], [uv[0], uv[2], uv[3]], shade);
  }

  /**
   * Caixa com UV por face: frente e fundo pela projecao de frente (x, y),
   * leste e oeste pela lateral (z, y), cima e baixo pela de cima (x, z).
   */
  box(
    b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number },
    front: (x: number, y: number) => V2,
    side: (z: number, y: number) => V2,
    top: (x: number, z: number) => V2,
  ): void {
    const { x0, x1, y0, y1, z0, z1 } = b;

    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [front(x0, y0), front(x1, y0), front(x1, y1), front(x0, y1)], sideShade(0, 1));
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [front(x1, y0), front(x0, y0), front(x0, y1), front(x1, y1)], sideShade(0, -1));
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [side(z1, y0), side(z0, y0), side(z0, y1), side(z1, y1)], sideShade(1, 0));
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [side(z0, y0), side(z1, y0), side(z1, y1), side(z0, y1)], sideShade(-1, 0));
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [top(x0, z1), top(x1, z1), top(x1, z0), top(x0, z0)], 1);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [top(x0, z0), top(x1, z0), top(x1, z1), top(x0, z1)], 0.55);
  }

  mesh(material: THREE.Material): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();

    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingSphere();

    return new THREE.Mesh(geometry, material);
  }
}

/** UV do canto (col, row) do desenho (bordas dos pixels; v de baixo). */
function uvAt(sprite: FenceSprite, col: number, row: number): V2 {
  return [col / sprite.width, 1 - row / sprite.height];
}

// --- pecas ---------------------------------------------------------------

interface PostShape {
  round: boolean;
  // Cupula da tampa (px).
  dome: number;
}

const SHAPES: Record<FenceFamily, PostShape> = {
  mourao: { round: true, dome: 1 },
  tronco: { round: true, dome: 0 },
  grade: { round: false, dome: 0 },
  pedra: { round: true, dome: 0.75 },
  ponte: { round: false, dome: 0 },
  barreira: { round: true, dome: 1 },
};

/**
 * Mourao do desenho `art` (post) em pe em (cx, cz): corpo com as linhas
 * do corpo projetadas de frente, tampa com as linhas da tampa projetadas
 * de cima. Redondo (8 lados, face reta para o sul) ou caixa.
 */
function addPost(geo: Geo, art: FrontArt, post: FrontPost, cx: number, cz: number, shape: PostShape): void {
  const { sprite, bottom } = art;
  const widthPx = post.c1 - post.c0 + 1;
  const half = widthPx / PX / 2;
  // Pe de ferro (caixa): todo ele e corpo; a tampa e so a linha de cima.
  const capEnd = shape.round ? post.capEnd : post.top;
  const bodyH = (bottom - capEnd) / PX;
  // Projecao de frente: x -> coluna, y -> linha (o pe na borda de baixo
  // da linha `bottom`, o alto do corpo na de cima da linha capEnd + 1;
  // na caixa, da linha de cima).
  const front = (x: number, y: number): V2 =>
    uvAt(sprite, post.c0 + ((x - (cx - half)) / (2 * half)) * widthPx, bottom + 1 - y * PX);
  // De cima: x -> coluna, z (norte -> sul) -> linhas da tampa.
  const capRows = capEnd - post.top + 1;
  const top = (x: number, z: number): V2 =>
    uvAt(sprite, post.c0 + ((x - (cx - half)) / (2 * half)) * widthPx, post.top + ((z - (cz - half)) / (2 * half)) * capRows);

  if (!shape.round) {
    // Lateral: a coluna do meio do mourao.
    const middle = post.c0 + widthPx / 2;
    const side = (_z: number, y: number): V2 => uvAt(sprite, middle, bottom + 1 - y * PX);

    geo.box({ x0: cx - half, x1: cx + half, y0: 0, y1: bodyH, z0: cz - half, z1: cz + half }, front, side, top);
    return;
  }

  const sides = 8;
  // Raio dos cantos: a silhueta (de frente) tem a largura do desenho.
  const radius = half / Math.cos(Math.PI / sides);
  const ring = (scale: number, y: number): V3[] =>
    Array.from({ length: sides }, (_, i) => {
      const angle = ((i + 0.5) / sides) * Math.PI * 2;

      return [cx + Math.cos(angle) * radius * scale, y, cz + Math.sin(angle) * radius * scale];
    });
  const base = ring(1, 0);
  const rim = ring(1, bodyH);

  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const normal = ((i + 1) / sides) * Math.PI * 2;

    geo.quad(
      [base[i], base[j], rim[j], rim[i]],
      [front(base[i][0], 0), front(base[j][0], 0), front(rim[j][0], bodyH), front(rim[i][0], bodyH)],
      sideShade(Math.cos(normal), Math.sin(normal)),
    );
  }

  // Tampa: anel abaulado ate o centro.
  const dome = shape.dome / PX;
  const inner = ring(0.62, bodyH + dome * 0.7);
  const apex: V3 = [cx, bodyH + dome, cz];

  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;

    if (dome > 0) {
      geo.quad(
        [rim[i], rim[j], inner[j], inner[i]],
        [top(rim[i][0], rim[i][2]), top(rim[j][0], rim[j][2]), top(inner[j][0], inner[j][2]), top(inner[i][0], inner[i][2])],
        0.97,
      );
      geo.tri([inner[i], inner[j], apex], [top(inner[i][0], inner[i][2]), top(inner[j][0], inner[j][2]), top(apex[0], apex[2])], 1);
    } else {
      geo.tri([rim[i], rim[j], apex], [top(rim[i][0], rim[i][2]), top(rim[j][0], rim[j][2]), top(apex[0], apex[2])], 1);
    }
  }
}

// Espessura da travessa (px): o corrimao da grade (3 linhas) 3, barra
// fina (1 linha) 1, travessa comum 2.
function railDepth(rail: FrontRail, family: FenceFamily): number {
  const rows = rail.r1 - rail.r0 + 1;

  return rows <= 1 ? 1 : family === 'grade' && rows >= 3 ? 3 : 2;
}

function railHeights(art: FrontArt, rail: FrontRail): [number, number] {
  return [(art.bottom - rail.r1) / PX, (art.bottom + 1 - rail.r0) / PX];
}

function finish(geo: Geo, material: THREE.Material, name: string): THREE.Group {
  const root = new THREE.Group();
  const mesh = geo.mesh(material);

  root.name = name;
  root.add(mesh);
  root.userData.upright = [mesh];

  return root;
}

// --- cercas --------------------------------------------------------------

/** z (blocos) do centro de uma cerca leste-oeste com o pe em baseZ. */
export function eastWestLineZ(art: FrontArt, baseZ: number): number {
  return baseZ - Math.max(1.5, ...art.posts.map((post) => (post.c1 - post.c0 + 1) / 2)) / PX;
}

/**
 * Cerca leste-oeste com o proprio desenho (art), a partir da coluna x0 do
 * mapa, com o pe dos mouroes na linha `baseZ` (blocos; a borda sul do
 * mourao fica nela).
 */
export function buildEastWestFence(family: FenceFamily, art: FrontArt, x0: number, baseZ: number): THREE.Group {
  const geo = new Geo();
  const shape = SHAPES[family];
  const { sprite } = art;
  const zc = eastWestLineZ(art, baseZ);

  // Travessas: projecao de frente do proprio desenho (x da cerca = coluna).
  if (family !== 'tronco' && family !== 'pedra') {
    for (const rail of art.rails) {
      const [y0, y1] = railHeights(art, rail);
      const depth = railDepth(rail, family) / PX / 2;
      const front = (x: number, y: number): V2 => uvAt(sprite, (x - x0) * PX, art.bottom + 1 - y * PX);
      const top = (x: number): V2 => uvAt(sprite, (x - x0) * PX, rail.topRow + 0.5);

      for (const [s0, s1] of rail.spans) {
        const side = (_z: number, y: number): V2 => uvAt(sprite, s0 + 0.5, art.bottom + 1 - y * PX);

        geo.box(
          { x0: x0 + s0 / PX, x1: x0 + s1 / PX, y0, y1, z0: zc - depth, z1: zc + depth },
          front,
          side,
          (x) => top(x),
        );
      }
    }
  }

  for (const post of art.posts) {
    const cx = x0 + (post.c0 + post.c1 + 1) / 2 / PX;

    addPost(geo, art, post, cx, zc, shape);
  }

  return finish(geo, materialOf(art), `fence-ew-${family}`);
}

/**
 * Cerca norte-sul na coluna do mapa de centro `cx` (blocos), com os
 * mouroes nos z de `posts` e as travessas de `zStart` a `zEnd`: pecas e
 * textura da cerca leste-oeste `ref` da mesma familia.
 */
export function buildNorthSouthFence(
  family: FenceFamily,
  ref: FrontArt,
  cx: number,
  posts: number[],
  zStart: number,
  zEnd: number,
): THREE.Group {
  const geo = new Geo();
  const shape = SHAPES[family];
  const { sprite } = ref;
  const post = typicalPost(ref);

  if (family !== 'tronco' && family !== 'pedra' && ref.railColumn >= 0 && zEnd > zStart) {
    const column = ref.railColumn + 0.5;

    for (const rail of ref.rails) {
      const [y0, y1] = railHeights(ref, rail);
      const depth = railDepth(rail, family) / PX / 2;
      // A travessa vista de lado: a coluna de travessa do desenho, esticada.
      const side = (_z: number, y: number): V2 => uvAt(sprite, column, ref.bottom + 1 - y * PX);
      const top = (): V2 => uvAt(sprite, column, rail.topRow + 0.5);

      geo.box(
        { x0: cx - depth, x1: cx + depth, y0, y1, z0: zStart, z1: zEnd },
        (_x, y) => side(0, y),
        side,
        top,
      );
    }
  }

  if (post) {
    for (const z of posts) {
      addPost(geo, ref, post, cx, z, shape);
    }
  }

  return finish(geo, materialOf(ref), `fence-ns-${family}`);
}

/**
 * Onde ficam os mouroes numa coluna norte-sul (desenho de cima): os
 * grupos de linhas com as cores mais claras (tampa do mourao, anel do
 * tronco) ou, na grade, as linhas em que o trilho engorda (o pe). Devolve
 * linhas do desenho (centro do mourao).
 */
export function columnPostRows(column: FenceSprite, family: FenceFamily): number[] {
  const { width, height, pixels } = column;
  const rows: boolean[] = [];
  // So o trilho (o pedaco de travessa leste-oeste que sai do mourao da
  // ponta, branco, nao e mourao).
  const center = columnBandCenter(column);
  const inBand = (col: number): boolean => Math.abs(col + 0.5 - center) < 3;

  if (family === 'grade') {
    const widths: number[] = [];

    for (let row = 0; row < height; row++) {
      let count = 0;

      for (let col = 0; col < width; col++) {
        count += pixels[row * width + col] !== 0 ? 1 : 0;
      }

      widths.push(count);
    }

    const sorted = [...widths].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;

    for (const count of widths) {
      rows.push(count > median);
    }
  } else {
    const counts = new Map<number, number>();

    for (const value of pixels) {
      if (value !== 0) {
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }
    }

    const light = lightColors(counts);

    for (let row = 0; row < height; row++) {
      let any = false;

      for (let col = 0; col < width && !any; col++) {
        any = inBand(col) && light.has(pixels[row * width + col]);
      }

      rows.push(any);
    }
  }

  const centers: number[] = [];

  for (let row = 0; row < height; row++) {
    if (!rows[row]) {
      continue;
    }

    const r0 = row;

    while (row + 1 < height && rows[row + 1]) {
      row++;
    }

    centers.push((r0 + row + 1) / 2);
  }

  return centers;
}

/** Centro (coluna do desenho) do trilho de uma coluna norte-sul, sem a sombra. */
export function columnBandCenter(column: FenceSprite): number {
  const { width, height, pixels } = column;
  let sum = 0;
  let count = 0;

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const value = pixels[row * width + col];

      if (value !== 0 && !isShadowTone(value)) {
        sum += col + 0.5;
        count++;
      }
    }
  }

  return count > 0 ? sum / count : width / 2;
}

// --- ponte ---------------------------------------------------------------

/**
 * Corrimao de ponte (Ponte Pepita) numa coluna do mapa, do desenho de cima
 * da coluna (`column`, linhas a partir de y0 * 16 + column.top):
 *  - viga de madeira (2 px) a 7-9 px do chao, com o desenho de cima nela;
 *  - pilares onde o trilho engorda (o desenho do pilar na tampa e a face
 *    de baixo dele na frente), 1 px acima da viga;
 *  - poste da ponta (bloco da ponta com a metade de baixo diferente da de
 *    cima): tampa com a metade de cima, frente com a de baixo.
 */
export function buildBridgeRail(column: FenceSprite, x: number, y0: number): THREE.Group {
  const geo = new Geo();
  const { width, height, pixels } = column;
  const at = (col: number, row: number): number => pixels[row * width + col];
  const zOf = (row: number): number => y0 + (column.top + row) / PX;
  const solid = (value: number): boolean => value !== 0 && !isShadowTone(value);

  // Faixa do trilho: colunas sem sombra com desenho em 60%+ das linhas
  // (o pe do pilar, so nos blocos de pilar, fica de fora).
  const colCount = (col: number): number => {
    let count = 0;

    for (let row = 0; row < height; row++) {
      count += solid(at(col, row)) ? 1 : 0;
    }

    return count;
  };
  let c0 = width;
  let c1 = -1;

  for (let col = 0; col < width; col++) {
    if (colCount(col) > height * 0.6) {
      c0 = Math.min(c0, col);
      c1 = Math.max(c1, col);
    }
  }

  const material = materialOf({ sprite: column });

  if (c1 < c0) {
    return finish(geo, material, 'fence-bridge');
  }

  const xOf = (col: number): number => x + col / PX;
  const fromAbove = (px: number, pz: number): V2 => uvAt(column, (px - x) * PX, (pz - y0) * PX - column.top);

  // Ponta: o ultimo (ou primeiro) bloco com a metade de baixo de outras cores.
  const halfColors = (r0: number, r1: number): Set<number> => {
    const colors = new Set<number>();

    for (let row = Math.max(0, r0); row < Math.min(height, r1); row++) {
      for (let col = c0; col <= c1; col++) {
        if (solid(at(col, row))) {
          colors.add(at(col, row));
        }
      }
    }

    return colors;
  };
  const isEnd = (r0: number): boolean => {
    const upper = halfColors(r0, r0 + 8);
    const lower = halfColors(r0 + 8, r0 + 16);

    return lower.size > 0 && [...lower].some((value) => !upper.has(value));
  };
  // Linhas do bloco (no desenho) do ultimo bloco da coluna.
  const lastCellTop = Math.floor((column.top + height - 1) / PX) * PX - column.top;
  const endTop = lastCellTop >= 0 && height - lastCellTop >= 12 && isEnd(lastCellTop) ? lastCellTop : -1;
  const beamEnd = endTop >= 0 ? endTop : height;
  const BEAM_LOW = 7 / PX;
  const BEAM_HIGH = 9 / PX;

  // Viga. Lateral: a coluna do trilho de cor do meio (nem o contorno
  // escuro nem a madeira clara de cima).
  const dominant = (col: number): number => {
    const counts = new Map<number, number>();

    for (let row = 0; row < height; row++) {
      const value = at(col, row);

      if (solid(value)) {
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }
    }

    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  };
  const lumas = [...Array(c1 - c0 + 1).keys()].map((i) => luma(dominant(c0 + i)));
  const middle = (Math.min(...lumas) + Math.max(...lumas)) / 2;
  let sideColumn = c0 + 0.5;

  for (let i = 0; i < lumas.length; i++) {
    if (Math.abs(lumas[i] - middle) < Math.abs(luma(dominant(Math.floor(sideColumn))) - middle)) {
      sideColumn = c0 + i + 0.5;
    }
  }

  const beamSide = (z: number): V2 => uvAt(column, sideColumn, Math.min(height - 0.5, Math.max(0.5, (z - y0) * PX - column.top)));

  geo.box(
    { x0: xOf(c0), x1: xOf(c1 + 1), y0: BEAM_LOW, y1: BEAM_HIGH, z0: zOf(0), z1: zOf(beamEnd) },
    (px) => fromAbove(px, zOf(beamEnd) - 0.5 / PX),
    (z) => beamSide(z),
    fromAbove,
  );

  // Pilares: grupos de linhas com a madeira clara 2+ px mais larga que
  // no trilho (a tampa do pilar); a face do pilar sao as 4 linhas de baixo.
  const lightest = (() => {
    const counts = new Map<number, number>();
    let total = 0;

    for (let row = 0; row < height; row++) {
      for (let col = c0; col <= c1; col++) {
        const value = at(col, row);

        if (solid(value)) {
          counts.set(value, (counts.get(value) ?? 0) + 1);
          total++;
        }
      }
    }

    return [...counts.entries()].filter(([, count]) => count >= total * 0.05).sort((a, b) => luma(b[0]) - luma(a[0]))[0]?.[0] ?? 0;
  })();
  const lightRow = (row: number): [number, number, number] => {
    let count = 0;
    let a = width;
    let b = -1;

    for (let col = 0; col < width; col++) {
      if (at(col, row) === lightest) {
        count++;
        a = Math.min(a, col);
        b = Math.max(b, col);
      }
    }

    return [count, a, b];
  };
  const lightCounts = [...Array(height).keys()].map((row) => lightRow(row)[0]).filter((count) => count > 0);
  const usual = [...lightCounts].sort((a, b) => a - b)[Math.floor(lightCounts.length / 2)] ?? 0;
  const PILLAR = 10 / PX;
  const FACE_ROWS = 4;

  for (let row = 0; row < beamEnd; row++) {
    if (lightRow(row)[0] < usual + 2) {
      continue;
    }

    const r0 = row;
    let left = lightRow(row)[1];
    let right = lightRow(row)[2];

    while (row + 1 < beamEnd && lightRow(row + 1)[0] >= usual + 2) {
      row++;
      left = Math.min(left, lightRow(row)[1]);
      right = Math.max(right, lightRow(row)[2]);
    }

    // Com o contorno: uma coluna de cada lado e a linha de cima.
    const top = Math.max(0, r0 - 1);
    const faceTop = row + 1;
    const face = (py: number): number => Math.min(height - 0.01, faceTop + (1 - py / PILLAR) * FACE_ROWS);

    geo.box(
      { x0: xOf(Math.max(0, left - 1)), x1: xOf(Math.min(width, right + 2)), y0: 0, y1: PILLAR, z0: zOf(top), z1: zOf(faceTop) },
      (px, py) => uvAt(column, (px - x) * PX, face(py)),
      (_z, py) => uvAt(column, sideColumn, face(py)),
      fromAbove,
    );
  }

  // Poste da ponta.
  if (endTop >= 0) {
    const [a, b] = [c0, c1];
    const z0 = zOf(endTop);
    const z1 = zOf(endTop + 8);
    const h = 9 / PX;
    const front = (px: number, py: number): V2 => uvAt(column, (px - x) * PX, endTop + 8 + (1 - py / h) * Math.min(8, height - endTop - 8));

    geo.box(
      { x0: xOf(a), x1: xOf(b + 1), y0: 0, y1: h, z0, z1 },
      front,
      (_z, py) => uvAt(column, (a + b + 1) / 2, endTop + 8 + (1 - py / h) * Math.min(8, height - endTop - 8)),
      fromAbove,
    );
  }

  return finish(geo, material, 'fence-bridge');
}

// --- poste de luz da Ciclovia ----------------------------------------------

/** Prisma redondo (8 lados) com as laterais projetadas de frente e a tampa de cima. */
function addRoundSegment(
  geo: Geo,
  cx: number,
  cz: number,
  half: number,
  y0: number,
  y1: number,
  front: (x: number, y: number) => V2,
  top: (x: number, z: number) => V2,
): void {
  const sides = 8;
  const radius = half / Math.cos(Math.PI / sides);
  const ring = (y: number): V3[] =>
    Array.from({ length: sides }, (_, i) => {
      const angle = ((i + 0.5) / sides) * Math.PI * 2;

      return [cx + Math.cos(angle) * radius, y, cz + Math.sin(angle) * radius];
    });
  const base = ring(y0);
  const rim = ring(y1);

  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const normal = ((i + 1) / sides) * Math.PI * 2;

    geo.quad(
      [base[i], base[j], rim[j], rim[i]],
      [front(base[i][0], y0), front(base[j][0], y0), front(rim[j][0], y1), front(rim[i][0], y1)],
      sideShade(Math.cos(normal), Math.sin(normal)),
    );
  }

  const apex: V3 = [cx, y1, cz];

  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;

    geo.tri([rim[i], rim[j], apex], [top(rim[i][0], rim[i][2]), top(rim[j][0], rim[j][2]), top(cx, cz)], 1);
  }
}

/**
 * Poste de luz vermelho da Ciclovia numa coluna do mapa. O GBA desenha o
 * poste EM PE (de frente) ao longo da coluna: o pe embaixo, a base grossa
 * com a borda laranja, o cano fino e, no alto, o braco que vai para o lado
 * da pista ate a cabeca da luminaria (no bloco do lado: `head`). Aqui:
 *  - base e cano redondos, em pe no pe do desenho, com a altura do
 *    desenho e a textura dele de frente;
 *  - braco vermelho no alto ate a cabeca, que fica pendurada na altura do
 *    topo, com o proprio desenho;
 *  - as pontas brancas das cercas cinza vizinhas (desenhadas nos mesmos
 *    blocos): mouroes da cerca (`post`, da referencia da familia mourao).
 */
export function buildLampPost(
  column: FenceSprite,
  x: number,
  y0: number,
  red: ReadonlySet<number>,
  options: { post?: { ref: FrontArt }; head?: { sprite: FenceSprite; x: number; y: number } } = {},
): THREE.Group {
  const geo = new Geo();
  const { width, height, pixels } = column;
  const at = (col: number, row: number): number => pixels[row * width + col];
  const zOf = (row: number): number => y0 + (column.top + row) / PX;
  const xOf = (col: number): number => x + col / PX;
  const root = new THREE.Group();
  const upright: THREE.Mesh[] = [];
  const isRed = (value: number): boolean => value !== 0 && red.has(value >>> 8);
  const isWhite = (value: number): boolean => value !== 0 && luma(value) >= 235;
  const rowHas = (row: number, test: (value: number) => boolean): boolean => {
    for (let col = 0; col < width; col++) {
      if (test(at(col, row))) {
        return true;
      }
    }

    return false;
  };
  // Faixa do poste numa linha: o desenho sem sombra e sem o branco.
  const band = (row: number): [number, number] => {
    let a = width;
    let b = -1;

    for (let col = 0; col < width; col++) {
      const value = at(col, row);

      if (value !== 0 && !isShadowTone(value) && !isWhite(value)) {
        a = Math.min(a, col);
        b = Math.max(b, col);
      }
    }

    return [a, b];
  };

  // Linhas do poste: do primeiro ao ultimo vermelho, mais o contorno do pe.
  let redTop = -1;
  let redBottom = -1;

  for (let row = 0; row < height; row++) {
    if (rowHas(row, isRed)) {
      redTop = redTop < 0 ? row : redTop;
      redBottom = row;
    }
  }

  if (redTop >= 0) {
    const base = redBottom + 1 < height && band(redBottom + 1)[1] >= 0 ? redBottom + 1 : redBottom;
    const heightOf = (row: number): number => (base + 1 - row) / PX;
    const wide = (row: number): boolean => {
      const [a, b] = band(row);

      return b - a + 1 >= 6;
    };
    // Base grossa: as linhas largas de baixo; o cano fino, o resto ate o
    // braco (as 2 linhas de cima).
    let thickTop = base;

    while (thickTop - 1 > redTop + 2 && wide(thickTop - 1)) {
      thickTop--;
    }

    const [ta, tb] = band(Math.min(base - 1, thickTop + 2));
    const thickHalf = (tb - ta + 1) / PX / 2;
    const thickX = xOf((ta + tb + 1) / 2);
    const poleZ = zOf(base + 1) - thickHalf;
    const material = materialOf({ sprite: column });
    const frontFor = (a: number, b: number, cx: number, half: number) => (px: number, py: number): V2 =>
      uvAt(column, a + ((px - (cx - half)) / (2 * half)) * (b - a + 1), Math.max(redTop, Math.min(base + 1, base + 1 - py * PX)));
    const capFor = (a: number, b: number, cx: number, half: number, row: number) => (px: number): V2 =>
      uvAt(column, a + ((px - (cx - half)) / (2 * half)) * (b - a + 1), row + 0.5);

    addRoundSegment(geo, thickX, poleZ, thickHalf, 0, heightOf(thickTop), frontFor(ta, tb, thickX, thickHalf), capFor(ta, tb, thickX, thickHalf, thickTop));

    // Cano fino: no desenho ele e 1 px de vermelho entre contornos; em
    // volta do cano, so o vermelho (o contorno vem da luz das faces).
    const middleRow = Math.max(redTop + 2, Math.floor((redTop + thickTop) / 2));
    const [na, nb] = band(middleRow);
    const thinHalf = Math.max(1, nb - na + 1) / PX / 2;
    const thinX = xOf((na + nb + 1) / 2);
    const poleTop = heightOf(redTop);
    const redColumn = (() => {
      for (let col = na; col <= nb; col++) {
        if (isRed(at(col, middleRow))) {
          return col + 0.5;
        }
      }

      return (na + nb + 1) / 2;
    })();
    const thinRed = (_px: number, py: number): V2 => uvAt(column, redColumn, Math.max(redTop + 2.5, Math.min(thickTop - 0.5, base + 1 - py * PX)));

    addRoundSegment(geo, thinX, poleZ, thinHalf, heightOf(thickTop), poleTop, thinRed, (px) => thinRed(px, poleTop));

    // Braco e cabeca da luminaria.
    const head = options.head;

    if (head) {
      const hs = head.sprite;
      let ha = hs.width;
      let hb = -1;
      let hr0 = hs.height;
      let hr1 = -1;

      for (let row = 0; row < hs.height; row++) {
        for (let col = 0; col < hs.width; col++) {
          const value = hs.pixels[row * hs.width + col];

          if (value !== 0 && !isShadowTone(value)) {
            ha = Math.min(ha, col);
            hb = Math.max(hb, col);
            hr0 = Math.min(hr0, row);
            hr1 = Math.max(hr1, row);
          }
        }
      }

      if (hb >= ha) {
        const headX0 = head.x + ha / PX;
        const headX1 = head.x + (hb + 1) / PX;
        const headTop = poleTop + 2 / PX;
        const headBottom = headTop - (hr1 - hr0 + 1) / PX;
        const headGeo = new Geo();
        const headFront = (px: number, py: number): V2 =>
          uvAt(hs, (px - head.x) * PX, hr0 + ((headTop - py) / (headTop - headBottom)) * (hr1 - hr0 + 1));

        headGeo.box(
          { x0: headX0, x1: headX1, y0: headBottom, y1: headTop, z0: poleZ - 3 / PX, z1: poleZ + 3 / PX },
          headFront,
          (_z, py) => headFront((headX0 + headX1) / 2, py),
          (px) => uvAt(hs, (px - head.x) * PX, hr0 + 0.5),
        );

        const headMesh = headGeo.mesh(materialOf({ sprite: hs }));

        root.add(headMesh);
        upright.push(headMesh);

        // Braco: do cano ate o meio da cabeca, 2 px abaixo do topo.
        const armRow = redTop + 1;
        const redCol = (() => {
          for (let col = 0; col < width; col++) {
            if (isRed(at(col, armRow))) {
              return col + 0.5;
            }
          }

          return (na + nb + 1) / 2;
        })();
        const armX0 = Math.min(thinX, (headX0 + headX1) / 2);
        const armX1 = Math.max(thinX, (headX0 + headX1) / 2);
        const armUv = (): V2 => uvAt(column, redCol, armRow + 0.5);

        geo.box(
          { x0: armX0, x1: armX1, y0: poleTop - 2 / PX, y1: poleTop, z0: poleZ - 1 / PX, z1: poleZ + 1 / PX },
          armUv,
          armUv,
          armUv,
        );
      }
    }

    const mesh = geo.mesh(material);

    root.add(mesh);
    upright.push(mesh);
  }

  // Pontas brancas das cercas cinza (mouroes).
  const posts: number[] = [];

  for (let row = 0; row < height; row++) {
    if (!rowHas(row, isWhite)) {
      continue;
    }

    const r0 = row;

    while (row + 1 < height && rowHas(row + 1, isWhite)) {
      row++;
    }

    // Branco dentro do poste vermelho (o brilho do vidro) nao e mourao.
    if (redTop >= 0 && r0 > redTop && row < redBottom) {
      continue;
    }

    posts.push((r0 + row + 1) / 2);
  }

  const ref = options.post?.ref;
  const refPost = ref ? typicalPost(ref) : undefined;

  if (ref && refPost && posts.length > 0) {
    const postGeo = new Geo();
    const center = columnBandCenter(column);

    for (const row of posts) {
      addPost(postGeo, ref, refPost, xOf(center), zOf(row) + 2 / PX, SHAPES.mourao);
    }

    const mesh = postGeo.mesh(materialOf(ref));

    root.add(mesh);
    upright.push(mesh);
  }

  root.name = 'fence-lamp';
  root.userData.upright = upright;

  return root;
}
