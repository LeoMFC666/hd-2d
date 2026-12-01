import * as THREE from 'three';

import { Gen3StateAdapter, type Gen3MetatileGraphics } from '../gen3/Gen3StateAdapter';
import { MapCatalog } from '../gen3/world/MapCatalog';
import { BARRIER_COLORS, fenceFamilyOf, type FenceFamily } from '../render/buildings/FenceFamilies';
import {
  analyzeFront,
  buildBridgeRail,
  buildEastWestFence,
  buildNorthSouthFence,
  buildLampPost,
  columnBandCenter,
  columnPostRows,
} from '../render/buildings/FenceKits';
import { fenceSprite, type FenceSprite } from '../render/buildings/FenceSprite';

/**
 * Folha dos modelos de cerca (ferramenta de conferencia, fora do jogo):
 * abre a ROM, pega os metatiles de cada familia de cerca nos mapas de
 * exemplo e mostra, por familia, o desenho original e o modelo 3D (vista
 * da camera do jogo e vista de lado). Os modelos saem do mesmo codigo do
 * jogo (FenceKits). Uso: tools/fence-sheet.html (Vite) e escolher a ROM.
 */

interface Sample {
  title: string;
  where: string;
  map: [number, number];
  // Fileira leste-oeste e coluna norte-sul (metatiles), ou uma coluna de
  // ponte / barreira, ou pedras soltas.
  eastWest?: number[];
  northSouth?: number[];
  bridge?: number[];
  // Poste de luz: a coluna, a cabeca da luminaria (bloco do lado do
  // primeiro) e a cerca cinza das pontas (referencia dos mouroes).
  lamp?: { column: number[]; head: number; fence: number };
  cells?: number[];
}

const SAMPLES: Sample[] = [
  { title: 'Mourão', where: 'Pallet, Viridian, Cerulean, Fuchsia, rotas', map: [3, 1], eastWest: [0xe7, 0xe7, 0xe7], northSouth: [0xf4, 0xf4, 0xf4] },
  { title: 'Troncos', where: 'Pewter, Safari, rotas', map: [3, 2], eastWest: [0xe6, 0xe6, 0xe6], northSouth: [0xf0, 0xf0, 0xf0] },
  { title: 'Grade azul', where: 'Saffron, Celadon', map: [3, 10], eastWest: [0x30d, 0x30d, 0x30d], northSouth: [0x320, 0x320, 0x320] },
  { title: 'Pedras', where: 'Indigo Plateau, Rota 23', map: [3, 9], cells: [0x2c7, 0x2c7, 0x2c7] },
  { title: 'Corrimão da ponte', where: 'Ponte Pepita (Cerulean, Rota 24)', map: [3, 3], bridge: [0x2ee, 0x2cd, 0x2ee, 0x2cd, 0x2d5] },
  { title: 'Poste de luz', where: 'Ciclovia (Rotas 16-18)', map: [3, 35], lamp: { column: [0x323, 0x32b, 0x333], head: 0x324, fence: 0xe7 } },
];

const BASE = 0x08000000;
// Esticada vertical dos objetos em pe na camera do jogo (1 / cos 42 graus).
const UPRIGHT = 1.35;

function romReader(rom: Uint8Array) {
  const u8 = (a: number): number => (a >= BASE && a - BASE < rom.length ? rom[a - BASE] : 0);
  const u16 = (a: number): number => u8(a) | (u8(a + 1) << 8);
  const u32 = (a: number): number => (u8(a) | (u8(a + 1) << 8) | (u8(a + 2) << 16) | (u8(a + 3) << 24)) >>> 0;
  const readRange = (a: number, n: number): Uint8Array => {
    const out = new Uint8Array(n);

    for (let i = 0; i < n; i++) {
      out[i] = u8(a + i);
    }

    return out;
  };

  return { readU8: u8, readU16: u16, readU32: u32, readRange };
}

/** Graficos dos metatiles pedidos, com os tilesets do mapa (grupo, numero). */
function metatiles(rom: Uint8Array, map: [number, number], ids: number[]): Map<number, Gen3MetatileGraphics | null> {
  const reader = romReader(rom);
  const adapter = new Gen3StateAdapter(reader as never, rom);
  // A tabela de grupos vem do mesmo achado estrutural do catalogo do jogo.
  const catalog = new MapCatalog() as unknown as { findMapGroupsByStructure(rom: Uint8Array): number };
  const groups = catalog.findMapGroupsByStructure(rom);
  const header = reader.readU32(reader.readU32(groups + map[0] * 4) + map[1] * 4);
  const layout = reader.readU32(header);
  const width = reader.readU32(layout);
  const height = reader.readU32(layout + 4);
  const data = adapter.getMapRenderData(
    reader.readU32(layout + 12),
    width,
    height,
    reader.readU32(layout + 16),
    reader.readU32(layout + 20),
    ids,
  );

  return data?.graphics ?? new Map();
}

/** Desenho de uma grade de metatiles: a camada de cima (ou o bloco inteiro, se ela esta vazia). */
function gridArt(
  graphics: Map<number, Gen3MetatileGraphics | null>,
  grid: number[][],
): (px: number, py: number) => number {
  const layer = (id: number): Uint8ClampedArray | undefined => {
    const source = graphics.get(id);

    if (!source) {
      return undefined;
    }

    let opaque = 0;

    for (let i = 3; i < source.topPixels.length; i += 4) {
      opaque += source.topPixels[i] !== 0 ? 1 : 0;
    }

    return opaque >= 12 ? source.topPixels : source.pixels;
  };

  return (px, py) => {
    const id = grid[Math.floor(py / 16)]?.[Math.floor(px / 16)];
    const pixels = id === undefined ? undefined : layer(id);

    if (!pixels || px < 0 || py < 0) {
      return 0;
    }

    const o = ((py % 16) * 16 + (px % 16)) * 4;

    return pixels[o + 3] === 0 ? 0 : ((pixels[o] << 24) | (pixels[o + 1] << 16) | (pixels[o + 2] << 8) | 0xff) >>> 0;
  };
}

function familyOf(sprite: FenceSprite): FenceFamily | undefined {
  return fenceFamilyOf([...sprite.pixels].filter((value) => value !== 0).map((value) => value >>> 8));
}

/** Modelos de uma amostra, ja arrumados lado a lado (blocos). */
function sampleModels(sample: Sample, graphics: Map<number, Gen3MetatileGraphics | null>): THREE.Group {
  const group = new THREE.Group();
  let ref: ReturnType<typeof analyzeFront> | undefined;
  let family: FenceFamily | undefined;

  if (sample.eastWest) {
    const art = gridArt(graphics, [sample.eastWest]);
    const sprite = fenceSprite(0, sample.eastWest.length - 1, 0, 0, art);

    if (sprite && (family = familyOf(sprite))) {
      ref = analyzeFront(sprite);
      group.add(buildEastWestFence(family, ref, 0, (ref.sprite.top + ref.bottom + 1) / 16));
    }
  }

  if (sample.northSouth && ref && family) {
    const column = fenceSprite(0, 0, 0, sample.northSouth.length - 1, gridArt(graphics, sample.northSouth.map((id) => [id])));

    if (column) {
      const posts = columnPostRows(column, family).map((row) => (column.top + row + 2) / 16);
      const model = buildNorthSouthFence(family, ref, columnBandCenter(column) / 16, posts, posts[0] ?? 0, posts[posts.length - 1] ?? 1);

      model.position.x = sample.eastWest!.length + 1;
      group.add(model);
    }
  }

  if (sample.cells) {
    sample.cells.forEach((id, i) => {
      const sprite = fenceSprite(0, 0, 0, 0, gridArt(graphics, [[id]]));

      if (sprite) {
        const art = analyzeFront(sprite);

        group.add(buildEastWestFence('pedra', art, i * 1.2, (art.sprite.top + art.bottom + 1) / 16));
      }
    });
  }

  if (sample.bridge) {
    const column = fenceSprite(0, 0, 0, sample.bridge.length - 1, gridArt(graphics, sample.bridge.map((id) => [id])));

    if (column) {
      group.add(buildBridgeRail(column, 0, 0));
    }
  }

  if (sample.lamp) {
    const { column: ids, head, fence } = sample.lamp;
    const column = fenceSprite(0, 0, 0, ids.length - 1, gridArt(graphics, ids.map((id) => [id])));
    const headArt = gridArt(graphics, [[head]]);
    const headPixels = new Uint32Array(256);

    for (let i = 0; i < 256; i++) {
      headPixels[i] = headArt(i % 16, Math.floor(i / 16));
    }

    const fenceSpriteRow = fenceSprite(0, 0, 0, 0, gridArt(graphics, [[fence]]));

    if (column) {
      group.add(
        buildLampPost(column, 0, 0, BARRIER_COLORS, {
          post: fenceSpriteRow ? { ref: analyzeFront(fenceSpriteRow) } : undefined,
          head: { sprite: { pixels: headPixels, width: 16, height: 16, top: 0 }, x: 1, y: 0 },
        }),
      );
    }
  }

  group.traverse((object) => {
    for (const mesh of (object.userData.upright ?? []) as THREE.Mesh[]) {
      mesh.scale.y = UPRIGHT;
    }
  });

  return group;
}

/** Desenho original (as duas camadas, como no GBA) de uma lista de metatiles. */
function drawTiles(canvas: HTMLCanvasElement, graphics: Map<number, Gen3MetatileGraphics | null>, rows: number[][], scale: number): void {
  const width = Math.max(...rows.map((row) => row.length)) * 16;
  const height = rows.length * 16;
  const image = new ImageData(width, height);

  rows.forEach((row, ty) =>
    row.forEach((id, tx) => {
      const pixels = graphics.get(id)?.pixels;

      for (let y = 0; y < 16 && pixels; y++) {
        for (let x = 0; x < 16; x++) {
          const from = (y * 16 + x) * 4;
          const to = ((ty * 16 + y) * width + tx * 16 + x) * 4;

          image.data.set(pixels.subarray(from, from + 4), to);
        }
      }
    }),
  );

  const small = document.createElement('canvas');

  small.width = width;
  small.height = height;
  small.getContext('2d')!.putImageData(image, 0, 0);
  canvas.width = width * scale;
  canvas.height = height * scale;

  const context = canvas.getContext('2d')!;

  context.imageSmoothingEnabled = false;
  context.drawImage(small, 0, 0, width * scale, height * scale);
}

function renderViews(models: THREE.Group, size: [number, number]): [HTMLCanvasElement, HTMLCanvasElement] {
  const box = new THREE.Box3().setFromObject(models);
  const center = box.getCenter(new THREE.Vector3());
  const extent = box.getSize(new THREE.Vector3());
  const radius = Math.max(extent.x, extent.z, extent.y * 1.5, 1.5) * 0.75;
  const scene = new THREE.Scene();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 8, radius * 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.45, 0.77, 0.64, THREE.SRGBColorSpace) }),
  );

  ground.rotation.x = -Math.PI / 2;
  ground.position.set(center.x, -0.001, center.z);
  scene.add(ground, models);

  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });

  renderer.setSize(size[0], size[1]);
  renderer.setClearColor(0x2a2d36);

  const views = [0, 0.75].map((yaw) => {
    const camera = new THREE.PerspectiveCamera(30, size[0] / size[1], 0.05, 100);
    // Perto o bastante para a largura do modelo encher a vista (de lado, a
    // diagonal do modelo).
    const distance =
      Math.max(yaw === 0 ? Math.max(extent.x, extent.z) * 1.4 : Math.hypot(extent.x, extent.z) * 1.35, extent.y * 1.9) + 1.4;

    // Mesma inclinacao da camera do jogo (10 para cima, 11 para tras).
    camera.position.set(
      center.x + Math.sin(yaw) * distance * 0.74,
      distance * 0.67,
      center.z + Math.cos(yaw) * distance * 0.74,
    );
    camera.lookAt(center.x, extent.y * 0.45, center.z);
    renderer.render(scene, camera);

    const canvas = document.createElement('canvas');

    canvas.width = size[0];
    canvas.height = size[1];
    canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0);

    return canvas;
  });

  renderer.dispose();

  return [views[0], views[1]];
}

async function run(rom: Uint8Array, root: HTMLElement): Promise<void> {
  root.textContent = '';

  for (const sample of SAMPLES) {
    const ids = [
      ...(sample.eastWest ?? []),
      ...(sample.northSouth ?? []),
      ...(sample.bridge ?? []),
      ...(sample.lamp ? [...sample.lamp.column, sample.lamp.head, sample.lamp.fence] : []),
      ...(sample.cells ?? []),
    ];
    const graphics = metatiles(rom, sample.map, ids);
    const row = document.createElement('section');
    const title = document.createElement('h2');
    const tiles = document.createElement('canvas');

    title.innerHTML = `${sample.title} <small>${sample.where}</small>`;
    row.append(title);

    const tileRows = sample.eastWest
      ? [sample.eastWest, ...(sample.northSouth ?? []).map((id) => [id])]
      : sample.lamp
        ? sample.lamp.column.map((id, i) => (i === 0 ? [id, sample.lamp!.head] : [id]))
        : sample.bridge
          ? sample.bridge.map((id) => [id])
          : [sample.cells ?? []];

    drawTiles(tiles, graphics, tileRows, 4);

    const [front, side] = renderViews(sampleModels(sample, graphics), [520, 320]);
    const figure = document.createElement('div');

    figure.className = 'views';
    figure.append(tiles, front, side);
    row.append(figure);
    root.append(row);
  }

  document.querySelector('.hint')?.replaceChildren('Desenho original do jogo | modelo na câmera do jogo | modelo de lado.');
  document.body.dataset.ready = '1';
}

const input = document.querySelector<HTMLInputElement>('#rom');
const root = document.querySelector<HTMLElement>('#sheet');

input?.addEventListener('change', async () => {
  const file = input.files?.[0];

  if (file && root) {
    await run(new Uint8Array(await file.arrayBuffer()), root);
  }
});
