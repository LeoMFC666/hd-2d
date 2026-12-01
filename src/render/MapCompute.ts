import {
  composeMapTextures,
  modelPixelAt,
  modelRowOpaque,
  type CellArt,
} from './GroundSubstitution';
import { buildMountainGeometry } from './MountainModel';
import { isBorderRaised } from './PaddingBuilder';
import {
  buildMapVolume,
  buildPropGeometry,
  findGroundCell,
  keepTreesAndFences,
  leafyArt,
  type FoldGeometryData,
  type MapVolume,
  type StackShape,
  type VolumeBlock,
} from './VoxelFolding';

/**
 * A parte pesada da montagem de um mapa (dobra, texturas do chao e dos
 * modelos, cartoes em pe, relevo das montanhas), sem nada de THREE nem de
 * DOM: roda num Web Worker (MapWorker.ts) para nao travar o jogo, ou na
 * thread principal se o worker nao existir.
 *
 * Entrada e saida so com dados clonaveis (objetos, typed arrays, Map).
 */

export interface MapComputeGraphics {
  behavior: number;
  pixels: Uint8ClampedArray;
  basePixels: Uint8ClampedArray;
  foregroundPixels: Uint8ClampedArray;
  bottomPixels: Uint8ClampedArray;
  topPixels: Uint8ClampedArray;
  topTileIds: number[];
}

export interface MapComputeInput {
  width: number;
  height: number;
  interior: boolean;
  underground: boolean;
  rockDoorsAsMountains: boolean;

  // Metatiles do tileset primario (640 FRLG, 512 RSE).
  primaryCount: number;
  flat: boolean;
  modelTerrain: boolean;
  maxWallRows: number;
  flowerFirstTile: number;
  flowerLastTile: number;
  warps: Array<{ x: number; y: number }>;

  // Placas, caixas de correio, placas de ginasio (eventos de fundo).
  signs?: Array<{ x: number; y: number }>;
  borderIds: number[];

  // Blocos ja com as construcoes substituidas.
  blocks: Array<{ metatileId: number; collision: number; elevation: number; solidModel?: boolean } | null | undefined>;
  graphics: Map<number, MapComputeGraphics>;

  // Blocos ocupados pelos modelos de construcao (ancoras do relevo).
  footprint: number[];

  // Cercas norte-sul tiradas do chao (viram modelo de cerca).
  fenceCells?: number[];
}

export interface MapComputeResult {
  volume: MapVolume;
  groundBase: Uint8ClampedArray;
  groundOverlay: Uint8ClampedArray;
  model: Uint8ClampedArray;
  propGeometry?: FoldGeometryData;
  stackShapes: StackShape[];
  mountainGeometry?: FoldGeometryData;

  // Borda sobe (arvores em cartao) e e de montanha.
  borderRaised: boolean;
  borderMountain: boolean;

  // Bloco de chao tipico (indice), para o chao debaixo das arvores da borda.
  groundCell: number;
}

const TILE = 16;

export function computeMap(input: MapComputeInput): MapComputeResult {
  const { width, height, graphics, blocks } = input;

  const foreground = new Map<number, boolean>();
  const reaches = new Map<number, boolean>();

  const hasForeground = (id: number): boolean => {
    let found = foreground.get(id);

    if (found === undefined) {
      const pixels = graphics.get(id)?.foregroundPixels;

      found = false;

      for (let alpha = 3; pixels && alpha < pixels.length; alpha += 4) {
        if (pixels[alpha] > 127) {
          found = true;
          break;
        }
      }

      foreground.set(id, found);
    }

    return found;
  };

  const topReachesBottom = (id: number): boolean => {
    let found = reaches.get(id);

    if (found === undefined) {
      const pixels = graphics.get(id)?.topPixels;

      found = false;

      for (let alpha = (TILE - 1) * TILE * 4 + 3; pixels && alpha < pixels.length; alpha += 4) {
        if (pixels[alpha] > 127) {
          found = true;
          break;
        }
      }

      reaches.set(id, found);
    }

    return found;
  };

  const isFlower = (id: number): boolean =>
    id < input.primaryCount &&
    (graphics.get(id)?.topTileIds ?? []).some(
      (tile) => tile >= input.flowerFirstTile && tile <= input.flowerLastTile,
    );

  const blockAt = (x: number, y: number): VolumeBlock | undefined => {
    if (x < 0 || y < 0 || x >= width || y >= height) {
      return undefined;
    }

    const block = blocks[y * width + x];

    if (!block) {
      return undefined;
    }

    const metatile = graphics.get(block.metatileId);

    return {
      ...block,
      behavior: metatile?.behavior ?? 0,
      hasForeground: hasForeground(block.metatileId),
      topReachesBottom: metatile ? topReachesBottom(block.metatileId) : undefined,
      flower: isFlower(block.metatileId),
      basePixels: metatile?.basePixels,
      pixels: metatile?.pixels,
      topPixels: metatile?.topPixels,
      secondary: block.metatileId >= input.primaryCount,
    };
  };

  let volume = buildMapVolume(
    width,
    height,
    blockAt,
    input.warps,
    input.interior ? 'interior' : 'outdoor',
    input.maxWallRows,
    new Set(input.borderIds),
    {
      rockDoorsAsMountains: input.rockDoorsAsMountains,
      underground: input.underground,
      noThinMasses: input.flat,
      mountainModels: input.flat,
      signs: input.signs,
    },
  );

  // Borda sobe (arvores em cartao)?
  let borderRaised = false;

  if (!input.interior) {
    const metatileIds = new Uint16Array(width * height);

    for (let index = 0; index < metatileIds.length; index++) {
      metatileIds[index] = blocks[index]?.metatileId ?? 0;
    }

    const leafyBorder =
      input.borderIds.filter((id) => leafyArt(graphics.get(id)?.pixels)).length * 2 >=
      input.borderIds.length;

    borderRaised =
      (!input.flat || leafyBorder) && isBorderRaised(input.borderIds, metatileIds, volume.mask);
  }

  if (input.flat && !input.interior) {
    volume = keepTreesAndFences(volume, width, height, blockAt, input.underground, {
      structures: input.modelTerrain,
      fenceCells: input.fenceCells,
    });
  }

  const groundCellXY = findGroundCell(width, height, volume.mask, (x, y) => blocks[y * width + x] ?? undefined);
  const groundCell = groundCellXY ? groundCellXY.y * width + groundCellXY.x : -1;

  const artAt = (x: number, y: number): CellArt | undefined => {
    const block = blocks[y * width + x];
    const art = block ? graphics.get(block.metatileId) : undefined;

    return art
      ? {
          base: art.basePixels,
          foreground: art.foregroundPixels,
          bottom: art.bottomPixels,
          top: art.topPixels,
          merged: art.pixels,
        }
      : undefined;
  };

  const composed = composeMapTextures(width, height, volume.kinds, volume.groundSources, artAt, input.flat);
  const modelPixel = modelPixelAt(composed.model, width, height);
  const stackShapes: StackShape[] = [];

  // Cercas leste-oeste viram modelo 3D: fora dos cartoes.
  const fences = volume.fences;
  const propKinds = fences ? volume.kinds.map((kind, index) => (fences[index] ? 0 : kind)) : volume.kinds;

  const propGeometry = buildPropGeometry(
    width,
    height,
    propKinds,
    blockAt,
    modelRowOpaque(composed.model, width, height),
    modelPixel,
    stackShapes,
    input.flat,
  );

  // Relevo das montanhas, encostado nas construcoes.
  const mountains = volume.mountains;
  let mountainGeometry: FoldGeometryData | undefined;
  let borderMountain = false;

  if (mountains) {
    const anchors = new Uint8Array(width * height);

    for (let index = 0; index < anchors.length; index++) {
      anchors[index] = volume.buildingIds[index] > 0 ? 1 : 0;
    }

    for (const cell of input.footprint) {
      anchors[cell] = 1;
    }

    mountainGeometry = buildMountainGeometry(
      width,
      height,
      (x, y) => mountains[y * width + x] === 1,
      (x, y) => anchors[y * width + x] === 1,
    );

    const borderSet = new Set(input.borderIds);
    let occurrences = 0;
    let inMountain = 0;

    for (let index = 0; index < mountains.length; index++) {
      if (borderSet.has(blocks[index]?.metatileId ?? -1)) {
        occurrences++;
        inMountain += mountains[index];
      }
    }

    borderMountain = occurrences > 0 && inMountain * 2 >= occurrences;
  }

  return {
    volume,
    groundBase: composed.groundBase,
    groundOverlay: composed.groundOverlay,
    model: composed.model,
    propGeometry,
    stackShapes,
    mountainGeometry,
    borderRaised,
    borderMountain,
    groundCell,
  };
}

/** Buffers grandes do resultado, para transferir sem copiar. */
export function resultTransferables(result: MapComputeResult): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>();
  const add = (array: { buffer: ArrayBufferLike } | undefined): void => {
    if (array && array.buffer instanceof ArrayBuffer) {
      buffers.add(array.buffer);
    }
  };
  const addGeometry = (geometry: FoldGeometryData | undefined): void => {
    if (geometry) {
      add(geometry.positions);
      add(geometry.uvs);
      add(geometry.colors);
      add(geometry.indices);
    }
  };

  add(result.groundBase);
  add(result.groundOverlay);
  add(result.model);
  addGeometry(result.propGeometry);
  addGeometry(result.mountainGeometry);
  addGeometry(result.propGeometry?.treeAtlas?.geometry);
  add(result.propGeometry?.treeAtlas?.pixels);
  addGeometry(result.volume.structures);
  addGeometry(result.volume.details);

  return [...buffers];
}
