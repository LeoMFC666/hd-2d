import * as THREE from 'three';

/**
 * Cercas 3D a partir do proprio sprite: cada pixel opaco do desenho da
 * cerca (recortado do chao) vira um pedaco com espessura - frente e verso
 * com o desenho, e as laterais, o topo e a base com a cor do pixel da
 * borda (como os itens extrudados do Minecraft). O modelo fica igual a
 * cerca do jogo, so que em 3D.
 *
 * Cercas leste-oeste: o desenho da fileira, em pe na base do tile.
 * Cercas norte-sul (no GBA, uma linha vista de cima): um trecho da cerca
 * leste-oeste do mesmo estilo (mesmas cores) no mesmo mapa, girado ao
 * longo da coluna. Sem cerca leste-oeste parecida, o proprio desenho da
 * coluna vira uma grade baixa com mouroes.
 */

const PX = 16;

// Espessura (pixels do desenho).
const DEPTH_PX = 3;

export interface FenceSprite {
  // RGBA empacotado (0 = transparente), linha 0 em cima.
  pixels: Uint32Array;
  width: number;
  height: number;
}

/** Recorta o desenho (sem as linhas vazias de cima e de baixo). */
export function fenceSprite(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  // Pixel recortado do mapa (pixels do mapa), RGBA empacotado.
  artAt: (px: number, py: number) => number,
  // Cores do chao em volta: o chao que sobrou dentro da grade (entre as
  // travessas) nao e cerca - girado, ele virava uma parede.
  groundColors: ReadonlySet<number> = new Set(),
): FenceSprite | undefined {
  const width = (x1 - x0 + 1) * PX;
  const fullHeight = (y1 - y0 + 1) * PX;
  const keep = (value: number): number => {
    const r = value >>> 24;
    const g = (value >>> 16) & 255;
    const b = (value >>> 8) & 255;

    // Sombra no chao (tom de grama) nao e cerca.
    return value !== 0 && ((g > r + 10 && g + 10 > b) || groundColors.has(value)) ? 0 : value;
  };

  let first = fullHeight;
  let last = -1;
  const raw = new Uint32Array(width * fullHeight);

  for (let row = 0; row < fullHeight; row++) {
    for (let col = 0; col < width; col++) {
      const value = keep(artAt(x0 * PX + col, y0 * PX + row));

      raw[row * width + col] = value;

      if (value !== 0) {
        first = Math.min(first, row);
        last = Math.max(last, row);
      }
    }
  }

  if (last < first) {
    return undefined;
  }

  const height = last - first + 1;

  return {
    pixels: raw.slice(first * width, (last + 1) * width),
    width,
    height,
  };
}

/** Cores do desenho (para achar a cerca leste-oeste do mesmo estilo). */
export function spriteColors(sprite: FenceSprite): Set<number> {
  const colors = new Set<number>();

  for (const value of sprite.pixels) {
    if (value !== 0) {
      colors.add(value);
    }
  }

  return colors;
}

/** Trecho de 16 colunas do desenho, a partir da coluna `from`. */
export function spriteSlice(sprite: FenceSprite, from: number): FenceSprite {
  const pixels = new Uint32Array(PX * sprite.height);

  for (let row = 0; row < sprite.height; row++) {
    for (let col = 0; col < PX; col++) {
      const x = from + col;

      pixels[row * PX + col] = x < sprite.width ? sprite.pixels[row * sprite.width + x] : 0;
    }
  }

  return { pixels, width: PX, height: sprite.height };
}

/**
 * Geometria extrudada do desenho, em blocos: x de 0 a width/16, y de 0
 * (base do desenho) a height/16, z de -depth a 0 (frente em z = 0).
 */
function extrudeGeometry(sprite: FenceSprite): THREE.BufferGeometry {
  const { pixels, width, height } = sprite;
  const depth = DEPTH_PX / PX;
  const opaque = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && pixels[y * width + x] !== 0;
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const shade: number[] = [];
  const indices: number[] = [];

  // u/v de um ponto do desenho (coluna, linha; linha 0 em cima).
  const u = (col: number): number => col / width;
  const v = (row: number): number => 1 - row / height;
  const X = (col: number): number => col / PX;
  const Y = (row: number): number => (height - row) / PX;

  const quad = (
    corners: number[][],
    cornerUvs: number[][],
    normal: number[],
    light: number,
  ): void => {
    const base = positions.length / 3;

    for (let corner = 0; corner < 4; corner++) {
      positions.push(...corners[corner]);
      uvs.push(...cornerUvs[corner]);
      normals.push(...normal);
      shade.push(light, light, light);
    }

    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // Frente e verso: o desenho inteiro (o recorte faz o resto).
  quad(
    [[0, 0, 0], [X(width), 0, 0], [X(width), Y(0), 0], [0, Y(0), 0]],
    [[0, 0], [1, 0], [1, 1], [0, 1]],
    [0, 0, 1],
    1,
  );
  quad(
    [[X(width), 0, -depth], [0, 0, -depth], [0, Y(0), -depth], [X(width), Y(0), -depth]],
    [[1, 0], [0, 0], [0, 1], [1, 1]],
    [0, 0, -1],
    0.8,
  );

  // Topo e base: trechos seguidos da linha com o pixel de cima (ou de
  // baixo) transparente; a cor vem do proprio pixel (v no meio da linha).
  for (let row = 0; row < height; row++) {
    for (const up of [true, false]) {
      let col = 0;

      while (col < width) {
        if (!opaque(col, row) || opaque(col, up ? row - 1 : row + 1)) {
          col++;
          continue;
        }

        const start = col;

        while (col < width && opaque(col, row) && !opaque(col, up ? row - 1 : row + 1)) {
          col++;
        }

        const y = up ? Y(row) : Y(row + 1);
        const vv = v(row + 0.5);

        if (up) {
          quad(
            [[X(start), y, 0], [X(col), y, 0], [X(col), y, -depth], [X(start), y, -depth]],
            [[u(start), vv], [u(col), vv], [u(col), vv], [u(start), vv]],
            [0, 1, 0],
            1,
          );
        } else {
          quad(
            [[X(start), y, -depth], [X(col), y, -depth], [X(col), y, 0], [X(start), y, 0]],
            [[u(start), vv], [u(col), vv], [u(col), vv], [u(start), vv]],
            [0, -1, 0],
            0.6,
          );
        }
      }
    }
  }

  // Laterais: trechos seguidos da coluna com o pixel do lado transparente.
  for (let col = 0; col < width; col++) {
    for (const left of [true, false]) {
      let row = 0;

      while (row < height) {
        if (!opaque(col, row) || opaque(left ? col - 1 : col + 1, row)) {
          row++;
          continue;
        }

        const start = row;

        while (row < height && opaque(col, row) && !opaque(left ? col - 1 : col + 1, row)) {
          row++;
        }

        const x = left ? X(col) : X(col + 1);
        const uu = u(col + 0.5);

        if (left) {
          quad(
            [[x, Y(row), -depth], [x, Y(row), 0], [x, Y(start), 0], [x, Y(start), -depth]],
            [[uu, v(row)], [uu, v(row)], [uu, v(start)], [uu, v(start)]],
            [-1, 0, 0],
            0.75,
          );
        } else {
          quad(
            [[x, Y(row), 0], [x, Y(row), -depth], [x, Y(start), -depth], [x, Y(start), 0]],
            [[uu, v(row)], [uu, v(row)], [uu, v(start)], [uu, v(start)]],
            [1, 0, 0],
            0.85,
          );
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shade.map((value) => Math.pow(value, 2.2)), 3));
  geometry.setIndex(indices);

  return geometry;
}

function spriteTexture(sprite: FenceSprite): THREE.DataTexture {
  const data = new Uint8Array(sprite.width * sprite.height * 4);

  // DataTexture: a primeira linha do buffer e a de baixo (v = 0).
  for (let row = 0; row < sprite.height; row++) {
    for (let col = 0; col < sprite.width; col++) {
      const value = sprite.pixels[row * sprite.width + col];
      const offset = ((sprite.height - 1 - row) * sprite.width + col) * 4;

      data[offset] = value >>> 24;
      data[offset + 1] = (value >>> 16) & 255;
      data[offset + 2] = (value >>> 8) & 255;
      data[offset + 3] = value === 0 ? 0 : 255;
    }
  }

  const texture = new THREE.DataTexture(data, sprite.width, sprite.height, THREE.RGBAFormat);

  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  return texture;
}

function fenceMesh(sprite: FenceSprite): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({
    map: spriteTexture(sprite),
    vertexColors: true,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });

  return new THREE.Mesh(extrudeGeometry(sprite), material);
}

/**
 * Cerca leste-oeste: o desenho das colunas x0..x1 (linhas y0..y1 do mapa,
 * a de baixo e a base), extrudado e em pe na base do desenho.
 */
export function buildExtrudedEastWest(
  sprite: FenceSprite,
  x0: number,
  // Linha do mapa (pixels) do pe do desenho.
  baseRowPx: number,
): THREE.Group {
  const root = new THREE.Group();
  const mesh = fenceMesh(sprite);

  root.name = 'fence-ew';
  // Frente um pouco antes do pe do desenho: a espessura fica no meio.
  mesh.position.set(x0, 0, baseRowPx / PX + DEPTH_PX / PX / 2);
  root.add(mesh);
  root.userData.upright = [mesh];

  return root;
}

/**
 * Cerca norte-sul na coluna x, das linhas y0 a y1: um trecho (16 colunas)
 * de cerca leste-oeste girado ao longo da coluna, um por bloco.
 */
export function buildExtrudedNorthSouth(
  unit: FenceSprite,
  x: number,
  y0: number,
  y1: number,
): THREE.Group {
  const root = new THREE.Group();
  const meshes: THREE.Mesh[] = [];

  root.name = 'fence-ns';

  for (let y = y0; y <= y1; y++) {
    const mesh = fenceMesh(unit);

    // Girada: o comprimento (x local) vai para +z (sul), a frente olha
    // para oeste.
    mesh.rotation.y = -Math.PI / 2;
    mesh.position.set(x + 0.5 + DEPTH_PX / PX / 2, 0, y);
    root.add(mesh);
    meshes.push(mesh);
  }

  root.userData.upright = meshes;

  return root;
}

/**
 * Sem cerca leste-oeste parecida no mapa: um trecho com o desenho da
 * propria coluna - mourao nas pontas e duas travessas, nas cores dela.
 */
export function syntheticUnit(column: FenceSprite): FenceSprite {
  const counts = new Map<number, number>();

  for (const value of column.pixels) {
    if (value !== 0) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }

  const luma = (value: number): number =>
    (value >>> 24) * 0.3 + ((value >>> 16) & 255) * 0.59 + ((value >>> 8) & 255) * 0.11;
  const all = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const main = all[0]?.[0] ?? 0xffffffff;
  const dark = all.reduce((best, entry) => (luma(entry[0]) < luma(best) ? entry[0] : best), main);
  const height = 12;
  const pixels = new Uint32Array(PX * height);

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < PX; col++) {
      const post = col <= 2 || col >= 13;
      const rail = row === 1 || row === 2 || row === 6 || row === 7;

      if (post || rail) {
        const edge = row === 0 || (post && (col === 0 || col === PX - 1));

        pixels[row * PX + col] = edge ? dark : main;
      }
    }
  }

  return { pixels, width: PX, height };
}
