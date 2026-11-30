import type { FoldGeometryData } from './VoxelFolding';

/**
 * Montanhas como modelo 3D de verdade.
 *
 * A area de montanha do mapa (os blocos de pedra que o VoxelFolding acha,
 * findRockMasses) vira um relevo: uma malha com altura propria em cada
 * ponto, subindo da borda da area ate um planalto. A textura e o proprio
 * desenho do mapa, projetado de cima (o sprite da montanha "veste" o
 * modelo) - nada de cartao em pe nem de caixa com a fachada esticada.
 *
 * A altura sai da distancia ate a borda da area (nivelamento automatico):
 * rochedo estreito fica baixo, macico largo chega ao planalto. A malha tem
 * 2 vertices por bloco em cada direcao, para a encosta sair arredondada.
 */

// Altura do planalto (blocos) e distancia da borda (blocos) ate ele.
const MOUNTAIN_HEIGHT = 1.6;
const MOUNTAIN_RISE = 1.5;

// Subdivisoes por bloco.
const STEPS = 2;

// Acima do chao: sem briga de profundidade na borda.
const LIFT = 0.004;

/**
 * Alturas do relevo numa grade de (width*STEPS+1) x (height*STEPS+1)
 * pontos: distancia de cada ponto ate o fora da montanha (chanfro),
 * suavizada ate o planalto. cell(x, y): bloco de montanha (ou ancora).
 */
export function mountainHeights(
  width: number,
  height: number,
  cell: (x: number, y: number) => boolean,
): Float32Array {
  const columns = width * STEPS + 1;
  const rows = height * STEPS + 1;
  const vertexIndex = (i: number, j: number): number => j * columns + i;

  // Ponto da malha dentro da montanha: todos os blocos em volta dele sao
  // montanha (no meio do bloco, so o bloco; na aresta, os dois; no canto,
  // os quatro).
  const inside = new Uint8Array(columns * rows);

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const xs = i % STEPS === 0 ? [i / STEPS - 1, i / STEPS] : [Math.floor(i / STEPS)];
      const ys = j % STEPS === 0 ? [j / STEPS - 1, j / STEPS] : [Math.floor(j / STEPS)];
      let all = true;

      for (const y of ys) {
        for (const x of xs) {
          all &&= cell(x, y);
        }
      }

      inside[vertexIndex(i, j)] = all ? 1 : 0;
    }
  }

  // Distancia (em blocos) ate o ponto de fora mais proximo: chanfro 3-4.
  const distance = new Float32Array(columns * rows).fill(Number.POSITIVE_INFINITY);

  for (let index = 0; index < distance.length; index++) {
    if (!inside[index]) {
      distance[index] = 0;
    }
  }

  const straight = 1 / STEPS;
  const diagonal = Math.SQRT2 / STEPS;

  for (let pass = 0; pass < 2; pass++) {
    const forward = pass === 0;

    for (let n = 0; n < distance.length; n++) {
      const index = forward ? n : distance.length - 1 - n;
      const i = index % columns;
      const j = (index - i) / columns;
      const sign = forward ? -1 : 1;
      let best = distance[index];

      for (const [di, dj, cost] of [
        [sign, 0, straight],
        [0, sign, straight],
        [sign, sign, diagonal],
        [-sign, sign, diagonal],
      ] as const) {
        const ni = i + di;
        const nj = j + dj;

        if (ni >= 0 && nj >= 0 && ni < columns && nj < rows) {
          best = Math.min(best, distance[vertexIndex(ni, nj)] + cost);
        }
      }

      distance[index] = best;
    }
  }

  const heightAt = new Float32Array(columns * rows);

  for (let index = 0; index < heightAt.length; index++) {
    const t = Math.min(1, distance[index] / MOUNTAIN_RISE);
    // Encosta suave no pe e no alto.
    const eased = t * t * (3 - 2 * t);

    heightAt[index] = eased * MOUNTAIN_HEIGHT + LIFT;
  }

  return heightAt;
}

/**
 * Brilho do ponto (i, j) da grade: luz plena, as cores do desenho
 * original (sem escurecer as encostas).
 */
export function mountainShade(
  _heightAt: Float32Array,
  _width: number,
  _height: number,
  _i: number,
  _j: number,
): number {
  return 1;
}

export const MOUNTAIN_STEPS = STEPS;

export function buildMountainGeometry(
  width: number,
  height: number,
  // Bloco de montanha.
  isMountain: (x: number, y: number) => boolean,
  // Bloco de construcao com modelo (torre, casa): a montanha encosta
  // nela na altura cheia, sem descer - a parede do predio fecha o relevo.
  isAnchor: (x: number, y: number) => boolean = () => false,
): FoldGeometryData | undefined {
  const cell = (x: number, y: number): boolean => {
    // Fora do mapa: continua como a borda do mapa (a montanha segue no
    // vizinho e a emenda fica na mesma altura).
    const cx = Math.min(width - 1, Math.max(0, x));
    const cy = Math.min(height - 1, Math.max(0, y));

    return isMountain(cx, cy) || isAnchor(cx, cy);
  };

  let any = false;

  for (let y = 0; y < height && !any; y++) {
    for (let x = 0; x < width && !any; x++) {
      any = isMountain(x, y);
    }
  }

  if (!any) {
    return undefined;
  }

  const columns = width * STEPS + 1;
  const rows = height * STEPS + 1;
  const vertexIndex = (i: number, j: number): number => j * columns + i;
  const heightAt = mountainHeights(width, height, cell);

  // So os vertices usados (dentro dos blocos de montanha).
  const used = new Int32Array(columns * rows).fill(-1);
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const vertex = (i: number, j: number): number => {
    const index = vertexIndex(i, j);

    if (used[index] >= 0) {
      return used[index];
    }

    const x = i / STEPS;
    const z = j / STEPS;
    const h = heightAt[index];

    const shade = mountainShade(heightAt, width, height, i, j);

    used[index] = positions.length / 3;
    positions.push(x, h, z);
    uvs.push(x / width, (height - z) / height);
    colors.push(shade, shade, shade);

    return used[index];
  };

  // Bloco plano (todos os pontos na mesma altura), longe da borda do mapa
  // (la a altura do mundo pode mudar depois, ver applyWorldRelief): um
  // retangulo so, juntando os blocos planos seguidos da linha. O planalto
  // e a maior parte da montanha; sem isso eram 8 triangulos por bloco.
  const flatCell = (x: number, y: number): boolean => {
    if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2 || !isMountain(x, y)) {
      return false;
    }

    const first = heightAt[vertexIndex(x * STEPS, y * STEPS)];

    for (let sj = 0; sj <= STEPS; sj++) {
      for (let si = 0; si <= STEPS; si++) {
        if (Math.abs(heightAt[vertexIndex(x * STEPS + si, y * STEPS + sj)] - first) > 1e-4) {
          return false;
        }
      }
    }

    return true;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isMountain(x, y)) {
        continue;
      }

      if (flatCell(x, y)) {
        let end = x;

        while (end + 1 < width && flatCell(end + 1, y)) {
          end++;
        }

        const a = vertex(x * STEPS, y * STEPS);
        const b = vertex((end + 1) * STEPS, y * STEPS);
        const c = vertex((end + 1) * STEPS, (y + 1) * STEPS);
        const d = vertex(x * STEPS, (y + 1) * STEPS);

        indices.push(a, d, c, a, c, b);
        x = end;
        continue;
      }

      for (let sj = 0; sj < STEPS; sj++) {
        for (let si = 0; si < STEPS; si++) {
          const i = x * STEPS + si;
          const j = y * STEPS + sj;
          const a = vertex(i, j);
          const b = vertex(i + 1, j);
          const c = vertex(i + 1, j + 1);
          const d = vertex(i, j + 1);

          // Diagonal que segue a encosta (menos dobra no relevo).
          if (
            Math.abs(heightAt[vertexIndex(i, j)] - heightAt[vertexIndex(i + 1, j + 1)]) <=
            Math.abs(heightAt[vertexIndex(i + 1, j)] - heightAt[vertexIndex(i, j + 1)])
          ) {
            indices.push(a, d, c, a, c, b);
          } else {
            indices.push(a, d, b, b, d, c);
          }
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
    fullIndexCount: indices.length,
    quadCount: indices.length / 6,
  };
}
