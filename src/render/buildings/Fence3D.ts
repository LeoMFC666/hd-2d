import * as THREE from 'three';

import type { FenceSprite } from './FenceSprite';

/**
 * Cercas como modelos 3D de verdade: mouroes (caixas, com ponta quando o
 * desenho e pontudo) e travessas (vigas) ligando um mourao ao outro.
 *
 * O desenho da cerca do jogo so serve de referencia: dele saem a posicao
 * e a largura de cada mourao, a altura e a ponta, as linhas das
 * travessas e as cores (cor principal nas laterais, a mais clara no
 * topo, a mais escura embaixo). A geometria e montada do zero.
 *
 * Leste-oeste: os mouroes e as travessas onde estao no desenho.
 * Norte-sul: o mesmo estilo (de uma cerca leste-oeste parecida ou do
 * proprio desenho da coluna), com um mourao por bloco e as travessas ao
 * longo da coluna.
 */

const PX = 16;

// Espessura das pecas (px).
const RAIL_DEPTH = 2;
const MIN_POST_DEPTH = 3;
const MAX_POST_DEPTH = 6;

interface Palette {
  side: THREE.Color;
  top: THREE.Color;
  bottom: THREE.Color;
}

interface Post {
  // Colunas do desenho (px, inclusivo).
  c0: number;
  c1: number;
  // Altura (px, da base) do corpo e da ponta.
  height: number;
  tip: number;
}

interface Rail {
  // Linhas a partir da base (px): de y0 (baixo) a y1 (cima), exclusivo.
  y0: number;
  y1: number;
  // Trechos (px) ao longo da cerca.
  spans: Array<[number, number]>;
}

export interface FenceStyle {
  width: number;
  height: number;
  // Linhas de sombra no chao tiradas de baixo do desenho (o pe da cerca
  // fica acima delas).
  shadowRows: number;
  posts: Post[];
  rails: Rail[];
  post: Palette;
  rail: Palette;
}

function srgb(value: number): THREE.Color {
  return new THREE.Color().setRGB(
    (value >>> 24) / 255,
    ((value >>> 16) & 255) / 255,
    ((value >>> 8) & 255) / 255,
    THREE.SRGBColorSpace,
  );
}

function luma(value: number): number {
  return (value >>> 24) * 0.3 + ((value >>> 16) & 255) * 0.59 + ((value >>> 8) & 255) * 0.11;
}

/** Cor principal, a clara (topo) e a escura (base) de um conjunto de pixels. */
function palette(values: number[], fallback: number): Palette {
  const counts = new Map<number, number>();

  for (const value of values) {
    if (value !== 0) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }

  const total = [...counts.values()].reduce((sum, count) => sum + count, 0);

  if (total === 0) {
    const color = srgb(fallback);

    return { side: color, top: color.clone().multiplyScalar(1.15), bottom: color.clone().multiplyScalar(0.55) };
  }

  const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const common = entries.filter(([, count]) => count >= total * 0.08);
  // A principal: a mais comum que nao seja o contorno escuro.
  const darkest = common.reduce((best, entry) => (luma(entry[0]) < luma(best[0]) ? entry : best), common[0]);
  const main = common.find((entry) => entry !== darkest || common.length === 1) ?? entries[0];
  const brightest = common.reduce((best, entry) => (luma(entry[0]) > luma(best[0]) ? entry : best), main);
  const shadow = darkest === main ? srgb(main[0]).multiplyScalar(0.55) : srgb(darkest[0]);

  return { side: srgb(main[0]), top: srgb(brightest[0]), bottom: shadow };
}

function opaqueAt(sprite: FenceSprite, col: number, row: number): boolean {
  return col >= 0 && row >= 0 && col < sprite.width && row < sprite.height && sprite.pixels[row * sprite.width + col] !== 0;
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

function isShadowTone(value: number): boolean {
  const r = value >>> 24;
  const g = (value >>> 16) & 255;
  const b = (value >>> 8) & 255;

  return Math.max(r, g, b) - Math.min(r, g, b) < 24 && luma(value) > 100 && luma(value) < 170;
}

/**
 * Tira do desenho o que nao e a cerca: a sombra cinza projetada no chao
 * (linhas de baixo de uma cor so) e, em cima, linhas de outro objeto que
 * vieram junto no bloco (cores que nao aparecem no resto do desenho).
 */
function cleanSprite(sprite: FenceSprite): { sprite: FenceSprite; shadowRows: number } {
  const { width } = sprite;
  let bottom = sprite.height;
  const lastColors = bottom > 0 ? rowColors(sprite, bottom - 1) : new Map();
  const shadow = [...lastColors.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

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

  // O maior bloco de linhas de cima (ate 4) sem nenhuma cor em comum com
  // o resto do desenho.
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

  // Linhas vazias que sobraram nas pontas.
  const empty = (row: number): boolean => rowColors(sprite, row).size === 0;

  while (top < bottom && empty(top)) {
    top++;
  }

  let shadowRows = sprite.height - bottom;

  while (bottom > top && empty(bottom - 1)) {
    bottom--;
    shadowRows++;
  }

  if (bottom <= top) {
    return { sprite, shadowRows: 0 };
  }

  return {
    sprite: { pixels: sprite.pixels.slice(top * width, bottom * width), width, height: bottom - top },
    shadowRows,
  };
}

/** Estrutura da cerca a partir do desenho (vista de frente). */
export function fenceStyle(original: FenceSprite): FenceStyle {
  const { sprite, shadowRows } = cleanSprite(original);
  const { width, height } = sprite;
  const columnRows = (col: number): number => {
    let count = 0;

    for (let row = 0; row < height; row++) {
      count += opaqueAt(sprite, col, row) ? 1 : 0;
    }

    return count;
  };
  const coverage = Array.from({ length: width }, (_, col) => columnRows(col) / height);
  const isPostColumn = coverage.map((value) => value >= 0.7);
  const posts: Post[] = [];

  for (let col = 0; col < width; col++) {
    if (!isPostColumn[col]) {
      continue;
    }

    const c0 = col;

    while (col + 1 < width && isPostColumn[col + 1]) {
      col++;
    }

    // Topo do mourao e largura da linha de cima (ponta).
    let top = height;

    for (let c = c0; c <= col; c++) {
      for (let row = 0; row < height; row++) {
        if (opaqueAt(sprite, c, row)) {
          top = Math.min(top, row);
          break;
        }
      }
    }

    const body = height - top;
    let tip = 0;

    // Linhas de cima mais estreitas que o corpo: ponta.
    const widthAt = (row: number): number => {
      let count = 0;

      for (let c = c0; c <= col; c++) {
        count += opaqueAt(sprite, c, row) ? 1 : 0;
      }

      return count;
    };
    const full = col - c0 + 1;

    for (let row = top; row < height && tip < 4 && widthAt(row) < full; row++) {
      tip++;
    }

    posts.push({ c0, c1: col, height: body - tip, tip });
  }

  // Travessas: linhas cheias entre os mouroes.
  const between: number[] = [];

  for (let col = 0; col < width; col++) {
    if (!isPostColumn[col]) {
      between.push(col);
    }
  }

  const rails: Rail[] = [];

  if (between.length > 0) {
    const isRailRow = (row: number): boolean => {
      let count = 0;

      for (const col of between) {
        count += opaqueAt(sprite, col, row) ? 1 : 0;
      }

      return count >= between.length * 0.5;
    };

    for (let row = 0; row < height; row++) {
      if (!isRailRow(row)) {
        continue;
      }

      const r0 = row;

      while (row + 1 < height && isRailRow(row + 1)) {
        row++;
      }

      // Trechos: colunas com pixel na faixa da travessa.
      const spans: Array<[number, number]> = [];

      for (let col = 0; col < width; col++) {
        let hit = false;

        for (let r = r0; r <= row && !hit; r++) {
          hit = opaqueAt(sprite, col, r);
        }

        if (!hit) {
          continue;
        }

        const s0 = col;

        while (col + 1 < width) {
          let next = false;

          for (let r = r0; r <= row && !next; r++) {
            next = opaqueAt(sprite, col + 1, r);
          }

          if (!next) {
            break;
          }

          col++;
        }

        spans.push([s0, col + 1]);
      }

      rails.push({ y0: height - 1 - row, y1: height - r0, spans });
    }
  }

  const postPixels: number[] = [];
  const railPixels: number[] = [];

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const value = sprite.pixels[row * width + col];

      if (value !== 0) {
        (isPostColumn[col] ? postPixels : railPixels).push(value);
      }
    }
  }

  let post = palette(postPixels.length > 0 ? postPixels : railPixels, 0xe8e8e0ff);

  // Mourao largo visto de cima (pedra de Indigo, mourao redondo): as
  // linhas de cima do desenho sao a face de cima, nao altura. A altura e
  // so a lateral; a face de cima da a cor do topo, a lateral a dos lados.
  if (posts.length > 0 && posts[0].c1 - posts[0].c0 + 1 >= 4) {
    const first = posts[0];
    const top = height - (first.height + first.tip);
    const brightest = post.top;
    const near = (value: number): boolean => {
      const color = srgb(value);

      return (
        Math.abs(color.r - brightest.r) + Math.abs(color.g - brightest.g) + Math.abs(color.b - brightest.b) < 0.12
      );
    };
    let faceEnd = top;
    let seen = false;

    for (let row = top; row < height - 2; row++) {
      let hits = 0;
      let count = 0;

      for (let col = first.c0; col <= first.c1; col++) {
        const value = sprite.pixels[row * width + col];

        if (value !== 0) {
          count++;
          hits += near(value) ? 1 : 0;
        }
      }

      if (count > 0 && hits * 2 >= count) {
        seen = true;
        faceEnd = row + 1;
      } else if (seen) {
        break;
      }
    }

    const faceRows = seen ? faceEnd - top : 0;

    if (faceRows > 0) {
      const sidePixels: number[] = [];

      for (let row = faceEnd; row < height; row++) {
        for (const p of posts) {
          for (let col = p.c0; col <= p.c1; col++) {
            sidePixels.push(sprite.pixels[row * width + col]);
          }
        }
      }

      const side = palette(sidePixels, 0xe8e8e0ff);

      post = { side: side.side, top: brightest, bottom: side.bottom };

      for (const p of posts) {
        const shrink = Math.min(faceRows, Math.max(0, p.height + p.tip - 3));

        p.height = Math.max(3, p.height + p.tip - shrink);
        p.tip = 0;
      }

      // Travessas nao passam do topo dos mouroes.
      const maxHeight = Math.max(...posts.map((p) => p.height));

      for (let i = rails.length - 1; i >= 0; i--) {
        const rail = rails[i];

        if (rail.y0 >= maxHeight - 1) {
          rails.splice(i, 1);
        } else {
          rail.y1 = Math.min(rail.y1, maxHeight - 1);
        }
      }
    }
  }

  const rail = railPixels.length > 0 ? palette(railPixels, 0xe8e8e0ff) : post;

  // Nem mourao nem travessa (desenho ralo): um bloco baixo do tamanho do
  // desenho, para nao sumir.
  if (posts.length === 0 && rails.length === 0) {
    posts.push({ c0: 0, c1: width - 1, height, tip: 0 });
  }

  return { width, height, shadowRows, posts, rails, post, rail };
}

/** Estilo padrao (mourao por bloco, duas travessas) nas cores do desenho. */
export function defaultFenceStyle(column: FenceSprite): FenceStyle {
  const colors = palette(Array.from(column.pixels), 0xe8e8e0ff);

  return {
    width: PX,
    height: 12,
    shadowRows: 0,
    posts: [{ c0: 0, c1: 2, height: 11, tip: 1 }],
    rails: [
      { y0: 8, y1: 10, spans: [[0, PX]] },
      { y0: 3, y1: 5, spans: [[0, PX]] },
    ],
    post: colors,
    rail: colors,
  };
}

/** Trecho de um bloco (16 px) do estilo, a partir da coluna `from`. */
export function styleSlice(style: FenceStyle, from: number): FenceStyle {
  const posts = style.posts
    .filter((post) => post.c0 >= from && post.c0 < from + PX)
    .map((post) => ({ ...post, c0: post.c0 - from, c1: Math.min(PX - 1, post.c1 - from) }));

  return {
    ...style,
    width: PX,
    posts: posts.length > 0 ? posts : style.posts.slice(0, 1).map((post) => ({ ...post, c1: post.c1 - post.c0, c0: 0 })),
    rails: style.rails.map((rail) => ({ ...rail, spans: [[0, PX]] })),
  };
}

// --- geometria ---

class Builder {
  positions: number[] = [];
  colors: number[] = [];

  private face(points: number[][], color: THREE.Color, shade: number): void {
    const [a, b, c, d] = points;

    for (const point of [a, b, c, a, c, d]) {
      this.positions.push(point[0], point[1], point[2]);
      this.colors.push(color.r * shade, color.g * shade, color.b * shade);
    }
  }

  /** Caixa (coordenadas em blocos). */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colors: Palette): void {
    // Frente (+z, sul), verso, oeste, leste, topo, base.
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], colors.side, 0.95);
    this.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], colors.side, 0.7);
    this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], colors.side, 0.78);
    this.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], colors.side, 0.86);
    this.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], colors.top, 1);
    this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], colors.bottom, 1);
  }

  /** Ponta piramidal sobre a caixa (x0..x1, z0..z1) na altura y. */
  pyramid(x0: number, x1: number, y: number, z0: number, z1: number, tip: number, colors: Palette): void {
    const apex = [(x0 + x1) / 2, y + tip, (z0 + z1) / 2];
    const tri = (a: number[], b: number[], shade: number, color: THREE.Color): void => {
      for (const point of [a, b, apex]) {
        this.positions.push(point[0], point[1], point[2]);
        this.colors.push(color.r * shade, color.g * shade, color.b * shade);
      }
    };

    tri([x0, y, z1], [x1, y, z1], 1, colors.top);
    tri([x1, y, z1], [x1, y, z0], 0.9, colors.top);
    tri([x1, y, z0], [x0, y, z0], 0.75, colors.top);
    tri([x0, y, z0], [x0, y, z1], 0.85, colors.top);
  }

  /** Mourao redondo (prisma de 8 lados) com cupula de altura `dome`. */
  roundPost(cx: number, cz: number, rx: number, rz: number, height: number, dome: number, colors: Palette): void {
    const sides = 8;
    const ring = (radiusScale: number, y: number): number[][] =>
      Array.from({ length: sides }, (_, i) => {
        const angle = ((i + 0.5) / sides) * Math.PI * 2;

        return [cx + Math.cos(angle) * rx * radiusScale, y, cz + Math.sin(angle) * rz * radiusScale];
      });
    const base = ring(1, 0);
    const top = ring(1, height);
    // Luz de cima e da frente (+z): lados virados para o sul mais claros.
    const sideShade = (i: number): number => {
      const angle = ((i + 1) / sides) * Math.PI * 2;

      return 0.78 + 0.17 * Math.sin(angle) + 0.05 * Math.cos(angle);
    };

    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;

      this.face([base[j], base[i], top[i], top[j]], colors.side, sideShade(i));
    }

    // Cupula arredondada: aneis cada vez mais estreitos ate o topo.
    const apex = [cx, height + dome, cz];
    const rings = dome > 0 ? [ring(0.92, height + dome * 0.4), ring(0.7, height + dome * 0.75)] : [];
    let previous = top;

    for (const next of rings) {
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;

        this.face([previous[j], previous[i], next[i], next[j]], colors.top, Math.min(1, sideShade(i) + 0.12));
      }

      previous = next;
    }

    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;

      this.tri(previous[j], previous[i], apex, colors.top, 1);
    }
  }

  private tri(a: number[], b: number[], c: number[], color: THREE.Color, shade: number): void {
    for (const point of [a, b, c]) {
      this.positions.push(point[0], point[1], point[2]);
      this.colors.push(color.r * shade, color.g * shade, color.b * shade);
    }
  }

  mesh(): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();

    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingSphere();

    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  }
}

function postDepth(post: Post): number {
  return Math.min(MAX_POST_DEPTH, Math.max(MIN_POST_DEPTH, post.c1 - post.c0 + 1));
}

/**
 * Mourao entre x0..x1 e z0..z1 (blocos): redondo quando o desenho e largo
 * (mourao de pedra, poste, estaca grossa), caixa quando e fino.
 */
function addPost(builder: Builder, post: Post, x0: number, x1: number, z0: number, z1: number, colors: Palette): void {
  const width = post.c1 - post.c0 + 1;

  if (width >= 4 && width <= 14) {
    const radius = Math.max(x1 - x0, z1 - z0) / 2;

    builder.roundPost(
      (x0 + x1) / 2,
      (z0 + z1) / 2,
      radius,
      radius,
      post.height / PX,
      Math.max(post.tip, 1) / PX,
      colors,
    );
    return;
  }

  builder.box(x0, x1, 0, post.height / PX, z0, z1, colors);

  if (post.tip > 0) {
    builder.pyramid(x0, x1, post.height / PX, z0, z1, post.tip / PX, colors);
  }
}

/**
 * Cerca leste-oeste: o estilo `style` (do desenho das colunas a partir de
 * x0), com o pe na linha `baseRowPx` (pixels do mapa).
 */
export function buildFenceEastWest(style: FenceStyle, x0: number, baseRowPx: number): THREE.Group {
  const root = new THREE.Group();
  const builder = new Builder();
  const depth = Math.max(MIN_POST_DEPTH, ...style.posts.map(postDepth));
  // Centro da cerca um pouco acima do pe: a espessura nao passa dele.
  const zc = (baseRowPx - style.shadowRows) / PX - depth / PX / 2;

  for (const rail of style.rails) {
    for (const [s0, s1] of rail.spans) {
      builder.box(
        x0 + s0 / PX,
        x0 + s1 / PX,
        rail.y0 / PX,
        rail.y1 / PX,
        zc - RAIL_DEPTH / PX / 2,
        zc + RAIL_DEPTH / PX / 2,
        style.rail,
      );
    }
  }

  for (const post of style.posts) {
    const half = postDepth(post) / PX / 2;
    const px0 = x0 + post.c0 / PX;
    const px1 = x0 + (post.c1 + 1) / PX;

    addPost(builder, post, px0, px1, zc - half, zc + half, style.post);
  }

  const mesh = builder.mesh();

  root.name = 'fence-ew';
  root.add(mesh);
  root.userData.upright = [mesh];

  return root;
}

/**
 * Cerca norte-sul na coluna x, das linhas y0 a y1: o estilo de um bloco
 * (`unit`, 16 px) repetido ao longo da coluna - mourao(oes) em cada bloco
 * e as travessas correndo de ponta a ponta.
 */
export function buildFenceNorthSouth(unit: FenceStyle, x: number, y0: number, y1: number): THREE.Group {
  const root = new THREE.Group();
  const builder = new Builder();
  const xc = x + 0.5;

  for (const rail of unit.rails) {
    builder.box(
      xc - RAIL_DEPTH / PX / 2,
      xc + RAIL_DEPTH / PX / 2,
      rail.y0 / PX,
      rail.y1 / PX,
      y0,
      y1 + 1,
      unit.rail,
    );
  }

  for (let y = y0; y <= y1 + 1; y++) {
    for (const post of unit.posts) {
      // Ultimo bloco: so o mourao do comeco (fecha a fileira).
      if (y === y1 + 1 && post !== unit.posts[0]) {
        continue;
      }

      const half = postDepth(post) / PX / 2;
      const z0 = Math.min(y1 + 1, y + post.c0 / PX) - (y === y1 + 1 ? (post.c1 - post.c0 + 1) / PX : 0);
      const z1 = Math.max(y0, z0 + (post.c1 - post.c0 + 1) / PX);

      addPost(builder, post, xc - half, xc + half, z0, z1, unit.post);
    }
  }

  const mesh = builder.mesh();

  root.name = 'fence-ns';
  root.add(mesh);
  root.userData.upright = [mesh];

  return root;
}
