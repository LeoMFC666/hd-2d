/**
 * Familias de cerca do FRLG, reconhecidas pelas cores do desenho.
 *
 * Cada familia tem o seu modelo 3D (FenceKits). As cores-chave sao as do
 * corpo de cada cerca no jogo; o contorno escuro e a sombra cinza, comuns
 * a todas, nao contam.
 *
 *  - mourao: mouroes cinza-azulados com tampa branca e travessa (a cerca
 *    mais comum: Pallet, Viridian, rotas, Cerulean, Fuchsia...);
 *  - tronco: paliçada de troncos (Pewter, Safari, rotas);
 *  - grade: grade azul de metal (Saffron, Celadon);
 *  - pedra: pedras brancas octogonais (Indigo Plateau e a rota de antes);
 *  - ponte: corrimao amarelo de madeira das pontes (Ponte Pepita);
 *  - barreira: poste de luz vermelho da Ciclovia, entre as pontas das
 *    cercas cinza (desenhado em pe na camada de baixo, o chao).
 */

export type FenceFamily = 'mourao' | 'tronco' | 'grade' | 'pedra' | 'ponte' | 'barreira';

const KEYS: ReadonlyArray<[FenceFamily, ReadonlySet<number>]> = [
  ['mourao', new Set([0x94a5b5, 0xf7f7ff, 0xcedeef, 0xadbdce])],
  ['tronco', new Set([0x7b4a4a, 0x946b6b, 0xdec6a5, 0xbd948c, 0x5a3942])],
  ['grade', new Set([0x9ccef7, 0x2152a5, 0x52a5ce, 0xefefef])],
  ['pedra', new Set([0xd6d6de, 0xb5b5a5, 0x94948c, 0xffffff])],
  ['ponte', new Set([0xefe78c, 0xad944a, 0xc6ad6b])],
  ['barreira', new Set([0xc64a42, 0xde6b63, 0xffce8c])],
];

/** Cores-chave do poste de luz da Ciclovia (vermelho e laranja). */
export const BARRIER_COLORS: ReadonlySet<number> = KEYS[KEYS.length - 1][1];

// Contorno e sombra (iguais em todas as cercas).
const NEUTRAL = new Set([0x7b7b84, 0x5a5a73, 0x424a6b, 0x52526b]);

/**
 * Familia do desenho (cores RGB, uma por pixel opaco, sem o chao), ou
 * undefined se nao parece cerca nenhuma (bicicleta, beirada de barranco).
 */
export function fenceFamilyOf(colors: Iterable<number>): FenceFamily | undefined {
  const hits = new Map<FenceFamily, number>();
  let own = 0;

  for (const color of colors) {
    if (NEUTRAL.has(color)) {
      continue;
    }

    own++;

    for (const [family, keys] of KEYS) {
      if (keys.has(color)) {
        hits.set(family, (hits.get(family) ?? 0) + 1);
      }
    }
  }

  let best: FenceFamily | undefined;
  let bestHits = 0;

  for (const [family, count] of hits) {
    if (count > bestHits) {
      best = family;
      bestHits = count;
    }
  }

  return best && bestHits >= 12 && bestHits * 10 >= own * 3 ? best : undefined;
}

/**
 * Como fenceFamilyOf, mas sem cor de outra familia no desenho (uma placa
 * ao lado da cerca tem o cinza do mourao e o vermelho das letras).
 */
export function fenceFamilyStrict(colors: readonly number[]): FenceFamily | undefined {
  const family = fenceFamilyOf(colors);

  if (!family) {
    return undefined;
  }

  for (const [other, keys] of KEYS) {
    if (other === family) {
      continue;
    }

    let hits = 0;

    for (const color of colors) {
      hits += keys.has(color) ? 1 : 0;
    }

    if (hits >= 4) {
      return undefined;
    }
  }

  return family;
}

/** Cor RGB de um pixel RGBA empacotado (r << 24 | g << 16 | b << 8 | a). */
export function packedRgb(value: number): number {
  return value >>> 8;
}
