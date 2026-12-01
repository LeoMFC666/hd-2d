/**
 * Leitura do desenho de uma cerca no mapa (recorte sem o chao, cores),
 * usada pelos modelos 3D das cercas (FenceKits): o desenho da a forma,
 * a altura e a textura de cada peca.
 */

const PX = 16;

export interface FenceSprite {
  // RGBA empacotado (0 = transparente), linha 0 em cima.
  pixels: Uint32Array;
  width: number;
  height: number;
  // Linha do mapa (px, a partir do topo do primeiro bloco do recorte) da
  // linha 0 do desenho: o recorte tira as linhas vazias de cima.
  top: number;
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
    top: first,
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
