/**
 * Gera src/render/KnownTrees.ts: o desenho limpo de cada coluna de arvore
 * (ponta + corpo, ver buildPropGeometry no modo simples) montado em todos
 * os mapas das ROMs dadas. Com ele, uma mata sem cabeca nem frente no
 * proprio mapa (Pallet, bordas) usa a mesma arvore limpa das outras.
 *
 * Uso: npx tsx tools/known-trees.mts rom.gba [outra.gba ...]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { Gen3StateAdapter } = await import(`${ROOT}/src/gen3/Gen3StateAdapter.ts`);
const { MapCatalog } = await import(`${ROOT}/src/gen3/world/MapCatalog.ts`);
const VF = await import(`${ROOT}/src/render/VoxelFolding.ts`);
const GS = await import(`${ROOT}/src/render/GroundSubstitution.ts`);
const { substituteBuildings } = await import(`${ROOT}/src/render/buildings/BuildingSubstitution.ts`);

const BASE = 0x08000000;
const INDOOR = 8;
const SECRET_BASE = 9;
const log = console.log;

for (const romPath of process.argv.slice(2)) {
  const rom = new Uint8Array(readFileSync(romPath));
  const u8 = (a: number) => (a >= BASE && a - BASE < rom.length ? rom[a - BASE] : 0);
  const u16 = (a: number) => u8(a) | (u8(a + 1) << 8);
  const u32 = (a: number) => (u8(a) | (u8(a + 1) << 8) | (u8(a + 2) << 16) | (u8(a + 3) << 24)) >>> 0;
  const isPointer = (value: number) => value >= BASE && value - BASE < rom.length;
  const reader = {
    readU8: u8,
    readU16: u16,
    readU32: u32,
    readRange: (a: number, n: number) => {
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i++) out[i] = u8(a + i);
      return out;
    },
  };

  const code = String.fromCharCode(...rom.slice(0xac, 0xb0));
  const family = code.startsWith('BP') && code !== 'BPEE' ? 'FRLG' : code === 'BPEE' ? 'E' : 'RS';
  const primary = family === 'FRLG' ? 640 : 512;

  console.log = () => {};
  console.warn = () => {};
  const adapter = new Gen3StateAdapter(reader, rom);
  const catalog: any = new MapCatalog();
  const groups = catalog.findMapGroupsByStructure(rom) as number;
  console.log = log;

  const seenHeaders = new Set<number>();
  let maps = 0;

  for (let group = 0; group < 64; group++) {
    const table = u32(groups + group * 4);

    if (!isPointer(table)) {
      break;
    }

    for (let number = 0; number < 256; number++) {
      const header = u32(table + number * 4);

      if (!isPointer(header) || seenHeaders.has(header)) {
        break;
      }

      seenHeaders.add(header);

      const layout = u32(header);
      const mapType = u8(header + 0x17);

      if (!isPointer(layout) || mapType === INDOOR || mapType === SECRET_BASE) {
        continue;
      }

      const width = u32(layout);
      const height = u32(layout + 4);

      if (width < 1 || height < 1 || width > 255 || height > 255) {
        continue;
      }

      try {
        console.log = () => {};
        console.warn = () => {};

        const border = catalog.readBorder(rom, layout - BASE, family === 'FRLG');
        const borderIds: number[] = [];

        for (let i = 0; i < border.borderWidth * border.borderHeight; i++) {
          borderIds.push(u16(border.borderAddress + i * 2) & 0x3ff);
        }

        const renderData = adapter.getMapRenderData(
          u32(layout + 12), width, height, u32(layout + 16), u32(layout + 20), borderIds,
        );
        const substituted = substituteBuildings(family, width, height, renderData.blocks, renderData.graphics, {
          interior: false,
        });
        const blocks = substituted.blocks;
        const graphics = substituted.graphics;
        const hasForeground = (id: number) => {
          const pixels = graphics.get(id)?.foregroundPixels;
          if (!pixels) return false;
          for (let a = 3; a < pixels.length; a += 4) if (pixels[a] > 127) return true;
          return false;
        };
        const topReachesBottom = (id: number) => {
          const pixels = graphics.get(id)?.topPixels;
          if (!pixels) return false;
          for (let a = 15 * 64 + 3; a < pixels.length; a += 4) if (pixels[a] > 127) return true;
          return false;
        };
        const blockAt = (x: number, y: number) => {
          const block = blocks[y * width + x];
          if (!block) return undefined;
          const metatile = graphics.get(block.metatileId);
          return {
            ...block,
            behavior: metatile?.behavior ?? 0,
            hasForeground: hasForeground(block.metatileId),
            topReachesBottom: metatile ? topReachesBottom(block.metatileId) : undefined,
            flower:
              block.metatileId < primary &&
              (metatile?.topTileIds ?? []).some((tile: number) => tile >= 508 && tile <= 511),
            basePixels: metatile?.basePixels,
            pixels: metatile?.pixels,
            secondary: block.metatileId >= primary,
          };
        };
        const warps = catalog.readWarps(rom, header);
        const underground = mapType === 4;
        const full = VF.buildMapVolume(width, height, blockAt, warps, 'outdoor', 2, new Set(borderIds), {
          rockDoorsAsMountains: family === 'FRLG',
          underground,
          noThinMasses: true,
        });
        const volume = VF.keepTreesAndFences(full, width, height, blockAt, underground, { structures: true });
        const artAt = (x: number, y: number) => {
          const block = blocks[y * width + x];
          const art = block ? graphics.get(block.metatileId) : undefined;
          return art
            ? { base: art.basePixels, foreground: art.foregroundPixels, bottom: art.bottomPixels, top: art.topPixels, merged: art.pixels }
            : undefined;
        };
        const composed = GS.composeMapTextures(width, height, volume.kinds, volume.groundSources, artAt, true);

        VF.buildPropGeometry(
          width, height, volume.kinds, blockAt,
          GS.modelRowOpaque(composed.model, width, height),
          GS.modelPixelAt(composed.model, width, height),
          [],
          true,
        );

        console.log = log;
        maps++;
      } catch (error) {
        console.log = log;
      }
    }
  }

  log(path.basename(romPath), family, 'mapas', maps);
}


const entries: string[] = [];

for (const entry of VF.exportTreeRegistry()) {
  const colors = new Map<number, number>();
  const encode = (values: Uint32Array): string | null => {
    let text = '';

    for (const value of values) {
      if (value === 0) {
        text += '0';
        continue;
      }

      let index = colors.get(value);

      if (index === undefined) {
        index = colors.size + 1;
        colors.set(value, index);
      }

      if (index > 35) {
        return null;
      }

      text += index.toString(36);
    }

    return text;
  };

  const interior = encode(entry.interior);
  const pixels = encode(entry.pixels);

  if (interior === null || pixels === null) {
    continue;
  }

  const palette = [...colors.keys()].map((value) => (value >>> 8).toString(16).padStart(6, '0')).join(',');

  entries.push(
    `  { span: ${entry.span}, tip: ${entry.tip}, palette: '${palette}',\n    interior: '${interior}',\n    pixels: '${pixels}' },`,
  );
}

const target = path.join(ROOT, 'src/render/KnownTrees.ts');

writeFileSync(
  target,
  `// Gerado por tools/known-trees.mts: arvores limpas (ponta + corpo) de todos
// os mapas, pelo desenho de um periodo do miolo. Ver seedTreeRegistry.
export const KNOWN_TREES: ReadonlyArray<{
  span: number;
  tip: number;
  palette: string;
  interior: string;
  pixels: string;
}> = [
${entries.join('\n')}
];
`,
);

log('arvores conhecidas:', entries.length);
