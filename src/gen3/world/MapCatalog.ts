import type {
  MapConnection,
  MapConnectionDirection,
  MapDefinition,
} from './MapDefinition';

const GBA_ROM_BASE =
  0x08000000;

const GAME_CODE_OFFSET =
  0xac;

const REVISION_OFFSET =
  0xbc;

const MAP_HEADER_SIZE =
  0x1c;

const MAP_HEADER_LAYOUT_OFFSET =
  0x00;

const MAP_HEADER_CONNECTIONS_OFFSET =
  0x0c;

const MAP_HEADER_LAYOUT_ID_OFFSET =
  0x12;

const MAP_HEADER_MAP_TYPE_OFFSET =
  0x17;

const MAP_LAYOUT_SIZE =
  0x18;

const MAP_LAYOUT_WIDTH_OFFSET =
  0x00;

const MAP_LAYOUT_HEIGHT_OFFSET =
  0x04;

const MAP_LAYOUT_BORDER_OFFSET =
  0x08;

const MAP_LAYOUT_MAP_OFFSET =
  0x0c;

// Em FireRed/LeafGreen o layout guarda as dimensoes do bloco de borda.
// Em Ruby/Sapphire/Emerald nao existem: a borda e sempre 2x2.
const MAP_LAYOUT_BORDER_WIDTH_OFFSET =
  0x18;

const MAP_LAYOUT_BORDER_HEIGHT_OFFSET =
  0x19;

const DEFAULT_BORDER_DIMENSION =
  2;

const MAX_BORDER_DIMENSION =
  8;

const MAP_LAYOUT_PRIMARY_TILESET_OFFSET =
  0x10;

const MAP_LAYOUT_SECONDARY_TILESET_OFFSET =
  0x14;

const MAP_CONNECTIONS_SIZE =
  0x08;

const MAP_CONNECTIONS_COUNT_OFFSET =
  0x00;

const MAP_CONNECTIONS_DATA_OFFSET =
  0x04;

const MAP_CONNECTION_SIZE =
  0x0c;

const MAX_MAP_DIMENSION =
  512;

const MAX_CONNECTION_COUNT =
  64;

// Limites absolutos de sanidade para validar referencias de conexao.
// Nao usamos mais as contagens vanilla (MAP_GROUP_LENGTHS) para isso:
// hackroms expandem grupos de mapas e qualquer limite fixo derrubaria
// conexoes legitimas. Referencias invalidas sao filtradas naturalmente
// por MapWorld, que so posiciona alvos presentes no catalogo.
const MAX_MAP_GROUP_COUNT =
  64;

const MAX_MAPS_PER_GROUP =
  256;

// Teto de varredura ao derivar o tamanho de um grupo direto do ROM.
const MAX_GROUP_SCAN =
  MAX_MAPS_PER_GROUP;

// Quantos cabecalhos compativeis com a ancora testar antes de desistir.
// Interiores reaproveitam layouts, entao um layout pode casar com dezenas
// de mapas; precisamos tentar varios, mas com teto para nao varrer sem fim.
const MAX_HEADER_CANDIDATES =
  64;

// Quantos grupos consecutivos validos exigir para aceitar um endereco como
// gMapGroups. Medido nos ROMs: com 16, existe exatamente UMA regiao
// candidata em cada ROM (vanilla e hackrom), entao o criterio nao e
// ambiguo.
const MAP_GROUPS_MIN_VALID_GROUPS =
  16;

const MAP_DIRECTION_BY_VALUE:
  Record<
    number,
    MapConnectionDirection | null
  > = {
    1:
      'SOUTH',

    2:
      'NORTH',

    3:
      'WEST',

    4:
      'EAST',

    5:
      null,

    6:
      null,
  };

const MAP_GROUP_LENGTHS:
  Record<
    string,
    readonly number[]
  > = {
    BPEE: [
      57,
      5,
      5,
      6,
      7,
      8,
      9,
      7,
      7,
      14,
      8,
      17,
      10,
      23,
      13,
      15,
      15,
      2,
      2,
      2,
      3,
      1,
      1,
      1,
      108,
      61,
      89,
      2,
      1,
      13,
      1,
      1,
      1,
      1,
    ],

    BPRE: [
      5,
      123,
      60,
      66,
      4,
      6,
      8,
      10,
      6,
      8,
      20,
      10,
      8,
      2,
      10,
      4,
      2,
      2,
      2,
      1,
      1,
      2,
      2,
      3,
      2,
      3,
      2,
      1,
      1,
      1,
      1,
      7,
      5,
      5,
      8,
      8,
      5,
      5,
      1,
      1,
      1,
      2,
      1,
    ],

    BPGE: [
      5,
      123,
      60,
      66,
      4,
      6,
      8,
      10,
      6,
      8,
      20,
      10,
      8,
      2,
      10,
      4,
      2,
      2,
      2,
      1,
      1,
      2,
      2,
      3,
      2,
      3,
      2,
      1,
      1,
      1,
      1,
      7,
      5,
      5,
      8,
      8,
      5,
      5,
      1,
      1,
      1,
      2,
      1,
    ],

    AXVE: [
      54,
      5,
      5,
      6,
      7,
      7,
      8,
      7,
      7,
      13,
      8,
      17,
      10,
      24,
      13,
      13,
      14,
      2,
      2,
      2,
      3,
      1,
      1,
      1,
      86,
      44,
      12,
      2,
      1,
      13,
      1,
      1,
      3,
      1,
    ],

    AXPE: [
      54,
      5,
      5,
      6,
      7,
      7,
      8,
      7,
      7,
      13,
      8,
      17,
      10,
      24,
      13,
      13,
      14,
      2,
      2,
      2,
      3,
      1,
      1,
      1,
      86,
      44,
      12,
      2,
      1,
      13,
      1,
      1,
      3,
      1,
    ],
  };

function familyFromCode(
  gameCode: string,
): 'RS' | 'E' | 'FRLG' | null {
  const prefix =
    gameCode.slice(0, 3);

  if (prefix === 'AXV' || prefix === 'AXP') {
    return 'RS';
  }

  if (prefix === 'BPE') {
    return 'E';
  }

  if (prefix === 'BPR' || prefix === 'BPG') {
    return 'FRLG';
  }

  return null;
}

interface FireRedMapHeaderCandidate {
  mapHeaderAddress: number;
  mapLayoutAddress: number;
  mapLayoutId: number;
  width: number;
  height: number;
  mapDataAddress: number;
  primaryTilesetAddress: number;
  secondaryTilesetAddress: number;
  connections: MapConnection[];
}

export interface Gen3MapCatalogAnchor {
  // Motor da Gen 3, quando o adaptador ja sabe (hacks com header trocado).
  family?: 'RS' | 'E' | 'FRLG';
  mapGroup: number;
  mapNumber: number;
  mapLayoutId: number;
  mapLayoutAddress: number;
}

export class MapCatalog {
  private readonly maps =
    new Map<
      string,
      MapDefinition
    >();

  register(
    definition: MapDefinition,
  ): void {
    this.maps.set(
      this.createKey(
        definition.mapGroup,
        definition.mapNumber,
      ),
      definition,
    );
  }

  get(
    mapGroup: number,
    mapNumber: number,
  ): MapDefinition | null {
    return (
      this.maps.get(
        this.createKey(
          mapGroup,
          mapNumber,
        ),
      ) ?? null
    );
  }

  has(
    mapGroup: number,
    mapNumber: number,
  ): boolean {
    return this.maps.has(
      this.createKey(
        mapGroup,
        mapNumber,
      ),
    );
  }

  getAll(): MapDefinition[] {
    return Array.from(
      this.maps.values(),
    );
  }

  clear(): void {
    this.maps.clear();
  }

  buildGen3FromRom(
    romBytes: Uint8Array,
    anchor: Gen3MapCatalogAnchor,
  ): number {
    this.clear();

    const gameCode =
      this.readAscii(
        romBytes,
        GAME_CODE_OFFSET,
        4,
      );

    // O motor (RS, E, FRLG) decide o caminho; o codigo do ROM so escolhe os
    // tamanhos vanilla de referencia. Qualquer idioma, revisao ou hack com
    // header trocado (motor vindo do adaptador) monta o catalogo: a tabela
    // gMapGroups e os tamanhos dos grupos saem da estrutura do ROM.
    const family =
      anchor.family ??
      familyFromCode(gameCode);

    if (!this.isPlausibleAnchor(anchor)) {
      return 0;
    }

    if (family === 'FRLG') {
      return this.buildFireRedFromGlobalMapGroups(
        romBytes,
        anchor,
        gameCode.startsWith('BPG')
          ? MAP_GROUP_LENGTHS.BPGE
          : MAP_GROUP_LENGTHS.BPRE,
      );
    }

    if (family !== 'RS' && family !== 'E') {
      return 0;
    }

    const groupLengths =
      MAP_GROUP_LENGTHS[gameCode] ??
      (family === 'E'
        ? MAP_GROUP_LENGTHS.BPEE
        : MAP_GROUP_LENGTHS.AXVE);

    if (
      !this.isValidRomPointer(
        romBytes,
        anchor.mapLayoutAddress,
        MAP_LAYOUT_SIZE,
      )
    ) {
      return 0;
    }

    const mapGroupsAddress =
      this.resolveMapGroupsAddress(
        romBytes,
        anchor,
        groupLengths,
      );

    if (
      mapGroupsAddress === 0
    ) {
      return 0;
    }

    // Tamanhos derivados do proprio ROM. Em ROMs originais coincidem com
    // os valores vanilla; em hackroms revelam os mapas adicionados, que
    // antes ficavam fora do catalogo e quebravam as conexoes.
    const effectiveGroupLengths =
      this.deriveGroupLengths(
        romBytes,
        mapGroupsAddress,
        groupLengths,
      );

    let count =
      0;

    for (
      let mapGroup = 0;
      mapGroup <
        effectiveGroupLengths.length;
      mapGroup++
    ) {
      const currentGroupLength =
        effectiveGroupLengths[
          mapGroup
        ];

      const groupAddress =
        this.readU32(
          romBytes,
          (
            mapGroupsAddress -
            GBA_ROM_BASE
          ) +
          mapGroup * 4,
        );

      if (
        !this.isValidRomPointer(
          romBytes,
          groupAddress,
          currentGroupLength * 4,
        )
      ) {
        continue;
      }

      for (
        let mapNumber = 0;
        mapNumber <
          currentGroupLength;
        mapNumber++
      ) {
        const mapHeaderAddress =
          this.readU32(
            romBytes,
            (
              groupAddress -
              GBA_ROM_BASE
            ) +
            mapNumber * 4,
          );

        if (
          !this.isValidRomPointer(
            romBytes,
            mapHeaderAddress,
            MAP_HEADER_SIZE,
          )
        ) {
          continue;
        }

        const headerOffset =
          mapHeaderAddress -
          GBA_ROM_BASE;

        const mapLayoutAddress =
          this.readU32(
            romBytes,
            headerOffset +
            MAP_HEADER_LAYOUT_OFFSET,
          );

        if (
          !this.isValidRomPointer(
            romBytes,
            mapLayoutAddress,
            MAP_LAYOUT_SIZE,
          )
        ) {
          continue;
        }

        const layoutOffset =
          mapLayoutAddress -
          GBA_ROM_BASE;

        const width =
          this.readU32(
            romBytes,
            layoutOffset +
            MAP_LAYOUT_WIDTH_OFFSET,
          );

        const height =
          this.readU32(
            romBytes,
            layoutOffset +
            MAP_LAYOUT_HEIGHT_OFFSET,
          );

        if (
          !this.isValidMapDimension(
            width,
          ) ||
          !this.isValidMapDimension(
            height,
          )
        ) {
          continue;
        }

        const mapDataAddress =
          this.readU32(
            romBytes,
            layoutOffset +
            MAP_LAYOUT_MAP_OFFSET,
          );

        const primaryTilesetAddress =
          this.readU32(
            romBytes,
            layoutOffset +
            MAP_LAYOUT_PRIMARY_TILESET_OFFSET,
          );

        const secondaryTilesetAddress =
          this.readU32(
            romBytes,
            layoutOffset +
            MAP_LAYOUT_SECONDARY_TILESET_OFFSET,
          );

        if (
          !this.isValidRomPointer(
            romBytes,
            mapDataAddress,
            width *
              height *
              2,
          )
        ) {
          continue;
        }

        if (
          !this.isValidRomPointer(
            romBytes,
            primaryTilesetAddress,
            0x04,
          ) ||
          !this.isValidRomPointer(
            romBytes,
            secondaryTilesetAddress,
            0x04,
          )
        ) {
          continue;
        }

        const mapLayoutId =
          this.readU16(
            romBytes,
            headerOffset +
            MAP_HEADER_LAYOUT_ID_OFFSET,
          );

        const connections =
          this.readConnections(
            romBytes,
            mapHeaderAddress,
          );

        const border =
          this.readBorder(
            romBytes,
            layoutOffset,
            false,
          );

        this.register({
          mapGroup,
          mapNumber,
          mapLayoutId,

          mapHeaderAddress,
          mapLayoutAddress,
          mapDataAddress,

          primaryTilesetAddress,
          secondaryTilesetAddress,

          mapType:
            this.readU8(
              romBytes,
              headerOffset + MAP_HEADER_MAP_TYPE_OFFSET,
            ),

          borderAddress:
            border.borderAddress,

          borderWidth:
            border.borderWidth,

          borderHeight:
            border.borderHeight,

          width,
          height,

          worldX: 0,
          worldY: 0,

          connections,
        });

        count++;
      }
    }

    return count;
  }

  private buildFireRedFromGlobalMapGroups(
    romBytes: Uint8Array,
    anchor: Gen3MapCatalogAnchor,
    groupLengths: readonly number[],
  ): number {
    // Sem limite pelos tamanhos vanilla: hacks expandem os grupos (o
    // mapa atual pode estar alem deles). isPlausibleAnchor ja barrou lixo.
    if (
      !this.isValidRomPointer(
        romBytes,
        anchor.mapLayoutAddress,
        MAP_LAYOUT_SIZE,
      )
    ) {
      return 0;
    }

    const mapGroupsAddress =
      this.resolveMapGroupsAddress(
        romBytes,
        anchor,
        groupLengths,
      );

    if (
      mapGroupsAddress === 0
    ) {
      return 0;
    }

    // Tamanhos derivados do proprio ROM. Em ROMs originais coincidem com
    // os valores vanilla; em hackroms revelam os mapas adicionados, que
    // antes ficavam fora do catalogo e quebravam as conexoes.
    const effectiveGroupLengths =
      this.deriveGroupLengths(
        romBytes,
        mapGroupsAddress,
        groupLengths,
      );

    let count =
      0;

    for (
      let mapGroup = 0;
      mapGroup <
        effectiveGroupLengths.length;
      mapGroup++
    ) {
      const currentGroupLength =
        effectiveGroupLengths[
          mapGroup
        ];

      const groupAddress =
        this.readU32(
          romBytes,
          (
            mapGroupsAddress -
            GBA_ROM_BASE
          ) +
          mapGroup * 4,
        );

      if (
        !this.isValidRomPointer(
          romBytes,
          groupAddress,
          currentGroupLength * 4,
        )
      ) {
        continue;
      }

      for (
        let mapNumber = 0;
        mapNumber <
          currentGroupLength;
        mapNumber++
      ) {
        const mapHeaderAddress =
          this.readU32(
            romBytes,
            (
              groupAddress -
              GBA_ROM_BASE
            ) +
            mapNumber * 4,
          );

        if (
          !this.isValidRomPointer(
            romBytes,
            mapHeaderAddress,
            MAP_HEADER_SIZE,
          )
        ) {
          continue;
        }

        const headerOffset =
          mapHeaderAddress -
          GBA_ROM_BASE;

        const mapLayoutAddress =
          this.readU32(
            romBytes,
            headerOffset +
              MAP_HEADER_LAYOUT_OFFSET,
          );

        if (
          !this.isValidRomPointer(
            romBytes,
            mapLayoutAddress,
            MAP_LAYOUT_SIZE,
          )
        ) {
          continue;
        }

        const layoutOffset =
          mapLayoutAddress -
          GBA_ROM_BASE;

        const width =
          this.readU32(
            romBytes,
            layoutOffset +
              MAP_LAYOUT_WIDTH_OFFSET,
          );

        const height =
          this.readU32(
            romBytes,
            layoutOffset +
              MAP_LAYOUT_HEIGHT_OFFSET,
          );

        if (
          !this.isValidMapDimension(
            width,
          ) ||
          !this.isValidMapDimension(
            height,
          )
        ) {
          continue;
        }

        const mapDataAddress =
          this.readU32(
            romBytes,
            layoutOffset +
              MAP_LAYOUT_MAP_OFFSET,
          );

        const primaryTilesetAddress =
          this.readU32(
            romBytes,
            layoutOffset +
              MAP_LAYOUT_PRIMARY_TILESET_OFFSET,
          );

        const secondaryTilesetAddress =
          this.readU32(
            romBytes,
            layoutOffset +
              MAP_LAYOUT_SECONDARY_TILESET_OFFSET,
          );

        if (
          !this.isValidRomPointer(
            romBytes,
            mapDataAddress,
            width *
              height *
              2,
          ) ||
          !this.isValidRomPointer(
            romBytes,
            primaryTilesetAddress,
            0x04,
          ) ||
          !this.isValidRomPointer(
            romBytes,
            secondaryTilesetAddress,
            0x04,
          )
        ) {
          continue;
        }

        const mapLayoutId =
          this.readU16(
            romBytes,
            headerOffset +
              MAP_HEADER_LAYOUT_ID_OFFSET,
          );

        const connections =
          this.readConnections(
            romBytes,
            mapHeaderAddress,
          );

        const border =
          this.readBorder(
            romBytes,
            layoutOffset,
            true,
          );

        this.register({
          mapGroup,
          mapNumber,
          mapLayoutId,
          mapHeaderAddress,
          mapLayoutAddress,
          mapDataAddress,
          primaryTilesetAddress,
          secondaryTilesetAddress,
          mapType:
            this.readU8(
              romBytes,
              headerOffset + MAP_HEADER_MAP_TYPE_OFFSET,
            ),

          borderAddress:
            border.borderAddress,

          borderWidth:
            border.borderWidth,

          borderHeight:
            border.borderHeight,

          width,
          height,
          worldX: 0,
          worldY: 0,
          connections,
        });

        count++;
      }
    }

    return count;
  }

  private buildFireRedLeafGreenFromRom(
    romBytes: Uint8Array,
    anchor: Gen3MapCatalogAnchor,
  ): number {
    const groupLengths =
      MAP_GROUP_LENGTHS.BPRE;

    if (
      !groupLengths ||
      anchor.mapGroup < 0 ||
      anchor.mapGroup >= groupLengths.length ||
      anchor.mapNumber < 0 ||
      anchor.mapNumber >= groupLengths[anchor.mapGroup]
    ) {
      return 0;
    }

    if (
      !this.isValidRomPointer(
        romBytes,
        anchor.mapLayoutAddress,
        MAP_LAYOUT_SIZE,
      )
    ) {
      return 0;
    }

    const candidates: FireRedMapHeaderCandidate[] = [];
    const anchorCandidates: FireRedMapHeaderCandidate[] = [];

    for (
      let offset = 0;
      offset <= romBytes.length - MAP_HEADER_SIZE;
      offset += 4
    ) {
      const candidate =
        this.readFireRedMapHeaderCandidate(
          romBytes,
          GBA_ROM_BASE + offset,
          groupLengths,
        );

      if (!candidate) {
        continue;
      }

      candidates.push(candidate);

      if (
        candidate.mapLayoutAddress === anchor.mapLayoutAddress &&
        candidate.mapLayoutId === anchor.mapLayoutId
      ) {
        anchorCandidates.push(candidate);
      }
    }

    if (anchorCandidates.length === 0) {
      return 0;
    }

    const reverseIndex =
      new Map<string, FireRedMapHeaderCandidate[]>();

    for (const candidate of candidates) {
      for (const connection of candidate.connections) {
        const key = this.createFireRedConnectionIndexKey(
          connection.mapGroup,
          connection.mapNumber,
          connection.direction,
        );
        const bucket = reverseIndex.get(key) ?? [];
        bucket.push(candidate);
        reverseIndex.set(key, bucket);
      }
    }

    let bestAssignment:
      Map<string, FireRedMapHeaderCandidate> | null = null;

    for (const anchorCandidate of anchorCandidates) {
      const assignment = this.resolveFireRedWorld(
        anchorCandidate,
        anchor,
        reverseIndex,
      );

      if (
        bestAssignment === null ||
        assignment.size > bestAssignment.size
      ) {
        bestAssignment = assignment;
      }
    }

    if (!bestAssignment) {
      return 0;
    }

    for (const [mapKey, candidate] of bestAssignment) {
      const separator = mapKey.indexOf(':');

      if (separator <= 0) {
        continue;
      }

      const mapGroup = Number(mapKey.slice(0, separator));
      const mapNumber = Number(mapKey.slice(separator + 1));

      const candidateBorder =
        this.readBorder(
          romBytes,
          candidate.mapLayoutAddress - GBA_ROM_BASE,
          true,
        );

      this.register({
        mapGroup,
        mapNumber,
        mapType:
          this.readU8(
            romBytes,
            candidate.mapHeaderAddress - GBA_ROM_BASE +
              MAP_HEADER_MAP_TYPE_OFFSET,
          ),
        borderAddress: candidateBorder.borderAddress,
        borderWidth: candidateBorder.borderWidth,
        borderHeight: candidateBorder.borderHeight,
        mapLayoutId: candidate.mapLayoutId,
        mapHeaderAddress: candidate.mapHeaderAddress,
        mapLayoutAddress: candidate.mapLayoutAddress,
        mapDataAddress: candidate.mapDataAddress,
        primaryTilesetAddress: candidate.primaryTilesetAddress,
        secondaryTilesetAddress: candidate.secondaryTilesetAddress,
        width: candidate.width,
        height: candidate.height,
        worldX: 0,
        worldY: 0,
        connections: candidate.connections,
      });
    }

    return bestAssignment.size;
  }

  private resolveFireRedWorld(
    anchorCandidate: FireRedMapHeaderCandidate,
    anchor: Gen3MapCatalogAnchor,
    reverseIndex: Map<string, FireRedMapHeaderCandidate[]>,
  ): Map<string, FireRedMapHeaderCandidate> {
    const assignment = new Map<string, FireRedMapHeaderCandidate>();
    const usedHeaders = new Set<number>();
    const anchorKey = this.createKey(anchor.mapGroup, anchor.mapNumber);

    assignment.set(anchorKey, anchorCandidate);
    usedHeaders.add(anchorCandidate.mapHeaderAddress);

    const queue: Array<{
      mapGroup: number;
      mapNumber: number;
      candidate: FireRedMapHeaderCandidate;
    }> = [{
      mapGroup: anchor.mapGroup,
      mapNumber: anchor.mapNumber,
      candidate: anchorCandidate,
    }];

    while (queue.length > 0) {
      const current = queue.shift();

      if (!current) {
        continue;
      }

      for (const connection of current.candidate.connections) {
        const targetKey = this.createKey(
          connection.mapGroup,
          connection.mapNumber,
        );

        if (assignment.has(targetKey)) {
          continue;
        }

        const reverseDirection =
          this.getFireRedOppositeDirection(connection.direction);

        if (!reverseDirection) {
          continue;
        }

        const candidates = reverseIndex.get(
          this.createFireRedConnectionIndexKey(
            current.mapGroup,
            current.mapNumber,
            reverseDirection,
          ),
        ) ?? [];

        let selected: FireRedMapHeaderCandidate | null = null;
        let bestScore = -1;

        for (const candidate of candidates) {
          if (usedHeaders.has(candidate.mapHeaderAddress)) {
            continue;
          }

          const reverseMatch = candidate.connections.some(
            candidateConnection =>
              candidateConnection.mapGroup === current.mapGroup &&
              candidateConnection.mapNumber === current.mapNumber &&
              candidateConnection.direction === reverseDirection &&
              candidateConnection.offset === -connection.offset,
          );

          if (!reverseMatch) {
            continue;
          }

          const score = this.countResolvableFireRedConnections(
            candidate,
            reverseIndex,
            usedHeaders,
          );

          if (score > bestScore) {
            bestScore = score;
            selected = candidate;
          }
        }

        if (!selected) {
          continue;
        }

        assignment.set(targetKey, selected);
        usedHeaders.add(selected.mapHeaderAddress);

        queue.push({
          mapGroup: connection.mapGroup,
          mapNumber: connection.mapNumber,
          candidate: selected,
        });
      }
    }

    return assignment;
  }

  private countResolvableFireRedConnections(
    candidate: FireRedMapHeaderCandidate,
    reverseIndex: Map<string, FireRedMapHeaderCandidate[]>,
    usedHeaders: Set<number>,
  ): number {
    let score = 0;

    for (const connection of candidate.connections) {
      const reverseDirection =
        this.getFireRedOppositeDirection(connection.direction);

      if (!reverseDirection) {
        continue;
      }

      const candidates = reverseIndex.get(
        this.createFireRedConnectionIndexKey(
          connection.mapGroup,
          connection.mapNumber,
          reverseDirection,
        ),
      ) ?? [];

      if (
        candidates.some(
          candidateMatch =>
            !usedHeaders.has(
              candidateMatch.mapHeaderAddress,
            ),
        )
      ) {
        score++;
      }
    }

    return score;
  }

  private readFireRedMapHeaderCandidate(
    romBytes: Uint8Array,
    mapHeaderAddress: number,
    groupLengths: readonly number[],
  ): FireRedMapHeaderCandidate | null {
    if (!this.isValidRomPointer(romBytes, mapHeaderAddress, MAP_HEADER_SIZE)) {
      return null;
    }

    const headerOffset = mapHeaderAddress - GBA_ROM_BASE;
    const mapLayoutAddress = this.readU32(
      romBytes,
      headerOffset + MAP_HEADER_LAYOUT_OFFSET,
    );

    if (!this.isValidRomPointer(romBytes, mapLayoutAddress, MAP_LAYOUT_SIZE)) {
      return null;
    }

    const layoutOffset = mapLayoutAddress - GBA_ROM_BASE;
    const width = this.readU32(
      romBytes,
      layoutOffset + MAP_LAYOUT_WIDTH_OFFSET,
    );
    const height = this.readU32(
      romBytes,
      layoutOffset + MAP_LAYOUT_HEIGHT_OFFSET,
    );

    if (!this.isValidMapDimension(width) || !this.isValidMapDimension(height)) {
      return null;
    }

    const mapDataAddress = this.readU32(
      romBytes,
      layoutOffset + MAP_LAYOUT_MAP_OFFSET,
    );
    const primaryTilesetAddress = this.readU32(
      romBytes,
      layoutOffset + MAP_LAYOUT_PRIMARY_TILESET_OFFSET,
    );
    const secondaryTilesetAddress = this.readU32(
      romBytes,
      layoutOffset + MAP_LAYOUT_SECONDARY_TILESET_OFFSET,
    );

    if (
      !this.isValidRomPointer(romBytes, mapDataAddress, width * height * 2) ||
      !this.isValidRomPointer(romBytes, primaryTilesetAddress, 0x04) ||
      !this.isValidRomPointer(romBytes, secondaryTilesetAddress, 0x04)
    ) {
      return null;
    }

    const connectionsAddress = this.readU32(
      romBytes,
      headerOffset + MAP_HEADER_CONNECTIONS_OFFSET,
    );

    let connections: MapConnection[] = [];

    if (connectionsAddress !== 0) {
      if (!this.isValidRomPointer(romBytes, connectionsAddress, MAP_CONNECTIONS_SIZE)) {
        return null;
      }

      const connectionsOffset = connectionsAddress - GBA_ROM_BASE;
      const count = this.readI32(
        romBytes,
        connectionsOffset + MAP_CONNECTIONS_COUNT_OFFSET,
      );

      if (count < 0 || count > MAX_CONNECTION_COUNT) {
        return null;
      }

      if (count > 0) {
        const dataAddress = this.readU32(
          romBytes,
          connectionsOffset + MAP_CONNECTIONS_DATA_OFFSET,
        );

        if (!this.isValidRomPointer(
          romBytes,
          dataAddress,
          count * MAP_CONNECTION_SIZE,
        )) {
          return null;
        }

        const dataOffset = dataAddress - GBA_ROM_BASE;
        connections = [];

        for (let index = 0; index < count; index++) {
          const connectionOffset =
            dataOffset + index * MAP_CONNECTION_SIZE;
          const direction = MAP_DIRECTION_BY_VALUE[
            this.readU8(romBytes, connectionOffset)
          ];

          // Valores 5 e 6 sao DIVE/EMERGE: conexoes legitimas que este
          // renderizador nao posiciona no plano. Pular apenas elas, em vez
          // de descartar o mapa inteiro.
          if (!direction) {
            continue;
          }

          const mapGroup = this.readU8(
            romBytes,
            connectionOffset + 8,
          );
          const mapNumber = this.readU8(
            romBytes,
            connectionOffset + 9,
          );

          if (
            mapGroup < 0 ||
            mapGroup >= MAX_MAP_GROUP_COUNT ||
            mapNumber < 0 ||
            mapNumber >= MAX_MAPS_PER_GROUP
          ) {
            continue;
          }

          connections.push({
            direction,
            mapGroup,
            mapNumber,
            offset: this.readI32(
              romBytes,
              connectionOffset + 4,
            ),
          });
        }
      }
    }

    return {
      mapHeaderAddress,
      mapLayoutAddress,
      mapLayoutId: this.readU16(
        romBytes,
        headerOffset + MAP_HEADER_LAYOUT_ID_OFFSET,
      ),
      width,
      height,
      mapDataAddress,
      primaryTilesetAddress,
      secondaryTilesetAddress,
      connections,
    };
  }

  private createFireRedConnectionIndexKey(
    mapGroup: number,
    mapNumber: number,
    direction: MapConnectionDirection,
  ): string {
    return String(mapGroup) + ':' + String(mapNumber) + ':' + direction;
  }

  private getFireRedOppositeDirection(
    direction: MapConnectionDirection,
  ): MapConnectionDirection | null {
    switch (direction) {
      case 'NORTH':
        return 'SOUTH';
      case 'SOUTH':
        return 'NORTH';
      case 'WEST':
        return 'EAST';
      case 'EAST':
        return 'WEST';
    }
  }
  /**
   * Retorna TODOS os cabecalhos de mapa compativeis com a ancora.
   *
   * Antes isto devolvia so o primeiro acerto, e era ai que a carga de save
   * em interiores quebrava: casas, centros pokemon e lojas reaproveitam o
   * MESMO layout entre dezenas de mapas, entao o primeiro cabecalho com
   * aquele layoutAddress/layoutId quase nunca e o mapa onde o jogador
   * esta. Com o cabecalho errado, findMapGroupsAddress nao valida, o build
   * retorna 0 e o catalogo nunca sai do lugar.
   *
   * Devolvendo a lista, quem chama consegue testar candidato por candidato
   * ate um validar de fato.
   */
  private findStaticMapHeaderCandidates(
    romBytes: Uint8Array,
    anchor: Gen3MapCatalogAnchor,
  ): number[] {
    const candidates: number[] = [];

    for (
      let offset = 0;
      offset <=
        romBytes.length -
          MAP_HEADER_SIZE;
      offset += 4
    ) {
      const layoutAddress =
        this.readU32(
          romBytes,
          offset +
          MAP_HEADER_LAYOUT_OFFSET,
        );

      if (
        layoutAddress !==
        anchor.mapLayoutAddress
      ) {
        continue;
      }

      const mapLayoutId =
        this.readU16(
          romBytes,
          offset +
          MAP_HEADER_LAYOUT_ID_OFFSET,
        );

      if (
        mapLayoutId !==
        anchor.mapLayoutId
      ) {
        continue;
      }

      candidates.push(
        GBA_ROM_BASE + offset,
      );

      if (
        candidates.length >=
        MAX_HEADER_CANDIDATES
      ) {
        break;
      }
    }

    return candidates;
  }

  /**
   * Localiza gMapGroups pela ESTRUTURA do ROM, sem depender da ancora.
   *
   * Por que isto substitui a resolucao por ancora: gMapGroups e uma
   * propriedade do ROM, nao do mapa onde o jogador esta. A resolucao por
   * ancora partia de um cabecalho com layout compativel, mas varios mapas
   * compartilham layout - inclusive mapas da beta que sobraram no ROM.
   * Quando o candidato errado validava primeiro, a tabela saia deslocada e
   * o catalogo inteiro vinha errado: Cinnabar virando mapa de beta, mundo
   * sem conexoes. Em hackroms o risco e maior ainda, porque a tabela muda
   * de endereco (0x83526A8 no Perfect Fire Red contra 0x8352718 no
   * FireRed vanilla).
   *
   * O criterio aqui e direto: um endereco so e aceito se N ponteiros
   * consecutivos a partir dele apontarem, cada um, para um array cujo
   * primeiro elemento e um cabecalho de mapa valido. Medido nos ROMs
   * reais, isso produz exatamente uma regiao candidata por ROM, e o menor
   * offset dessa regiao e o inicio da tabela.
   */
  private findMapGroupsByStructure(
    romBytes: Uint8Array,
  ): number {
    for (
      let offset = 0;
      offset + 4 <= romBytes.length;
      offset += 4
    ) {
      const firstGroup =
        this.readU32(
          romBytes,
          offset,
        );

      // Filtro barato antes da checagem cara.
      if (
        !this.isValidRomPointer(
          romBytes,
          firstGroup,
          0x04,
        )
      ) {
        continue;
      }

      let validGroups = 0;

      while (
        validGroups < MAP_GROUPS_MIN_VALID_GROUPS
      ) {
        const entryOffset =
          offset + validGroups * 4;

        if (
          entryOffset + 4 > romBytes.length
        ) {
          break;
        }

        const groupAddress =
          this.readU32(
            romBytes,
            entryOffset,
          );

        if (
          !this.isValidRomPointer(
            romBytes,
            groupAddress,
            0x04,
          )
        ) {
          break;
        }

        const firstHeader =
          this.readU32(
            romBytes,
            groupAddress - GBA_ROM_BASE,
          );

        if (
          !this.isPlausibleMapHeader(
            romBytes,
            firstHeader,
          )
        ) {
          break;
        }

        validGroups++;
      }

      if (
        validGroups >=
        MAP_GROUPS_MIN_VALID_GROUPS
      ) {
        return GBA_ROM_BASE + offset;
      }
    }

    return 0;
  }

  /**
   * Resolve gMapGroups testando cada cabecalho candidato da ancora.
   */
  private resolveMapGroupsAddress(
    romBytes: Uint8Array,
    anchor: Gen3MapCatalogAnchor,
    groupLengths: readonly number[],
  ): number {
    // Caminho principal: achar a tabela pela estrutura do ROM.
    const structural =
      this.findMapGroupsByStructure(
        romBytes,
      );

    if (structural !== 0) {
      return structural;
    }

    // Fallback: resolucao por ancora, para ROMs cuja tabela nao satisfaca
    // o criterio estrutural.
    const candidates =
      this.findStaticMapHeaderCandidates(
        romBytes,
        anchor,
      );

    for (
      const staticHeader of candidates
    ) {
      const mapGroupsAddress =
        this.findMapGroupsAddress(
          romBytes,
          staticHeader,
          anchor.mapGroup,
          anchor.mapNumber,
          groupLengths,
        );

      if (mapGroupsAddress !== 0) {
        return mapGroupsAddress;
      }
    }

    return 0;
  }

  private findMapGroupsAddress(
    romBytes: Uint8Array,
    staticHeaderAddress: number,
    mapGroup: number,
    mapNumber: number,
    groupLengths:
      readonly number[],
  ): number {
    for (
      let offset = 0;
      offset + 4 <=
        romBytes.length;
      offset += 4
    ) {
      const value =
        this.readU32(
          romBytes,
          offset,
        );

      if (
        value !==
        staticHeaderAddress
      ) {
        continue;
      }

      const groupAddress =
        GBA_ROM_BASE +
        offset -
        mapNumber * 4;

      if (
        !this.validateMapGroup(
          romBytes,
          groupAddress,
          mapGroup,
          mapNumber,
          groupLengths,
        )
      ) {
        continue;
      }

      for (
        let tableOffset = 0;
        tableOffset <=
          romBytes.length -
            groupLengths.length * 4;
        tableOffset += 4
      ) {
        if (
          this.readU32(
            romBytes,
            tableOffset,
          ) !==
          groupAddress
        ) {
          continue;
        }

        const tableAddress =
          GBA_ROM_BASE +
          tableOffset -
          mapGroup * 4;

        if (
          this.validateMapGroupsTable(
            romBytes,
            tableAddress,
            groupLengths,
          )
        ) {
          return tableAddress;
        }
      }
    }

    return 0;
  }

  private validateMapGroup(
    romBytes: Uint8Array,
    groupAddress: number,
    mapGroup: number,
    mapNumber: number,
    groupLengths:
      readonly number[],
  ): boolean {
    const groupLength =
      groupLengths[
        mapGroup
      ];

    if (
      groupLength ===
      undefined
    ) {
      return false;
    }

    if (
      !this.isValidRomPointer(
        romBytes,
        groupAddress,
        groupLength * 4,
      )
    ) {
      return false;
    }

    const targetHeader =
      this.readU32(
        romBytes,
        (
          groupAddress -
          GBA_ROM_BASE
        ) +
          mapNumber * 4,
      );

    return this.isValidRomPointer(
      romBytes,
      targetHeader,
      MAP_HEADER_SIZE,
    );
  }

  private validateMapGroupsTable(
    romBytes: Uint8Array,
    tableAddress: number,
    groupLengths:
      readonly number[],
  ): boolean {
    if (
      !this.isValidRomPointer(
        romBytes,
        tableAddress,
        groupLengths.length * 4,
      )
    ) {
      return false;
    }

    for (
      let mapGroup = 0;
      mapGroup <
        groupLengths.length;
      mapGroup++
    ) {
      const groupAddress =
        this.readU32(
          romBytes,
          (
            tableAddress -
            GBA_ROM_BASE
          ) +
            mapGroup * 4,
        );

      const groupLength =
        groupLengths[
          mapGroup
        ];

      if (
        !this.isValidRomPointer(
          romBytes,
          groupAddress,
          groupLength * 4,
        )
      ) {
        return false;
      }
    }

    return true;
  }

  private readConnections(
    romBytes: Uint8Array,
    mapHeaderAddress: number,
  ): MapConnection[] {
    const headerOffset =
      mapHeaderAddress -
      GBA_ROM_BASE;

    const connectionsAddress =
      this.readU32(
        romBytes,
        headerOffset +
          MAP_HEADER_CONNECTIONS_OFFSET,
      );

    if (
      connectionsAddress === 0
    ) {
      return [];
    }

    if (
      !this.isValidRomPointer(
        romBytes,
        connectionsAddress,
        MAP_CONNECTIONS_SIZE,
      )
    ) {
      return [];
    }

    const connectionsOffset =
      connectionsAddress -
      GBA_ROM_BASE;

    const count =
      this.readI32(
        romBytes,
        connectionsOffset +
          MAP_CONNECTIONS_COUNT_OFFSET,
      );

    if (
      count <= 0 ||
      count >
        MAX_CONNECTION_COUNT
    ) {
      return [];
    }

    const dataAddress =
      this.readU32(
        romBytes,
        connectionsOffset +
          MAP_CONNECTIONS_DATA_OFFSET,
      );

    if (
      !this.isValidRomPointer(
        romBytes,
        dataAddress,
        count *
          MAP_CONNECTION_SIZE,
      )
    ) {
      return [];
    }

    const dataOffset =
      dataAddress -
      GBA_ROM_BASE;

    const result:
      MapConnection[] = [];

    for (
      let index = 0;
      index < count;
      index++
    ) {
      const connectionOffset =
        dataOffset +
        index *
          MAP_CONNECTION_SIZE;

      const directionValue =
        this.readU8(
          romBytes,
          connectionOffset,
        );

      const direction =
        MAP_DIRECTION_BY_VALUE[
          directionValue
        ];

      if (!direction) {
        continue;
      }

      const connectionOffsetValue =
        this.readI32(
          romBytes,
          connectionOffset + 4,
        );

      const mapGroup =
        this.readU8(
          romBytes,
          connectionOffset + 8,
        );

      const mapNumber =
        this.readU8(
          romBytes,
          connectionOffset + 9,
        );

      // Antes isto comparava com as contagens vanilla e descartava toda
      // conexao que apontasse para mapa adicionado por hackrom - a causa
      // de "os mapas carregam mas nao conectam". Agora so aplicamos
      // limites absolutos de sanidade; alvos inexistentes sao ignorados
      // depois por MapWorld, que resolve cada conexao contra o catalogo.
      if (
        mapGroup <
          0 ||
        mapGroup >=
          MAX_MAP_GROUP_COUNT
      ) {
        continue;
      }

      if (
        mapNumber <
          0 ||
        mapNumber >=
          MAX_MAPS_PER_GROUP
      ) {
        continue;
      }

      result.push({
        direction,
        mapGroup,
        mapNumber,
        offset:
          connectionOffsetValue,
      });
    }

    return result;
  }

  /**
   * Le o bloco de borda de um layout.
   *
   * borderDimsInLayout deve ser true apenas para FireRed/LeafGreen, cujo
   * layout tem 0x1C bytes e carrega largura/altura da borda em 0x18/0x19.
   * Nos jogos RSE o layout tem 0x18 bytes e esses offsets ja pertencem a
   * outra estrutura - ler de la daria lixo, por isso a borda e fixada em
   * 2x2 nesse caso.
   */
  private readBorder(
    romBytes: Uint8Array,
    layoutOffset: number,
    borderDimsInLayout: boolean,
  ): {
    borderAddress: number;
    borderWidth: number;
    borderHeight: number;
  } {
    const borderAddress =
      this.readU32(
        romBytes,
        layoutOffset + MAP_LAYOUT_BORDER_OFFSET,
      );

    let borderWidth =
      DEFAULT_BORDER_DIMENSION;

    let borderHeight =
      DEFAULT_BORDER_DIMENSION;

    if (borderDimsInLayout) {
      const rawWidth =
        this.readU8(
          romBytes,
          layoutOffset + MAP_LAYOUT_BORDER_WIDTH_OFFSET,
        );

      const rawHeight =
        this.readU8(
          romBytes,
          layoutOffset + MAP_LAYOUT_BORDER_HEIGHT_OFFSET,
        );

      if (
        rawWidth >= 1 &&
        rawWidth <= MAX_BORDER_DIMENSION
      ) {
        borderWidth = rawWidth;
      }

      if (
        rawHeight >= 1 &&
        rawHeight <= MAX_BORDER_DIMENSION
      ) {
        borderHeight = rawHeight;
      }
    }

    // Ponteiro invalido: devolve 0 para o renderizador simplesmente nao
    // desenhar padding, em vez de ler fora do ROM.
    if (
      !this.isValidRomPointer(
        romBytes,
        borderAddress,
        borderWidth * borderHeight * 2,
      )
    ) {
      return {
        borderAddress: 0,
        borderWidth,
        borderHeight,
      };
    }

    return {
      borderAddress,
      borderWidth,
      borderHeight,
    };
  }

  /**
   * Warps (portas, entradas de caverna, escadas) de um mapa, em coordenadas
   * do mapa. struct MapEvents, igual em RSE e FRLG:
   *   0x01 warpCount | 0x08 ponteiro para WarpEvent[] (8 bytes: x s16, y s16, ...)
   */
  readWarps(
    romBytes: Uint8Array,
    mapHeaderAddress: number,
  ): Array<{ x: number; y: number }> {
    if (!this.isValidRomPointer(romBytes, mapHeaderAddress, MAP_HEADER_SIZE)) {
      return [];
    }

    const eventsAddress =
      this.readU32(romBytes, mapHeaderAddress - GBA_ROM_BASE + 0x04);

    if (!this.isValidRomPointer(romBytes, eventsAddress, 0x14)) {
      return [];
    }

    const eventsOffset =
      eventsAddress - GBA_ROM_BASE;

    const count =
      this.readU8(romBytes, eventsOffset + 0x01);

    const warpsAddress =
      this.readU32(romBytes, eventsOffset + 0x08);

    if (
      count === 0 ||
      !this.isValidRomPointer(romBytes, warpsAddress, count * 8)
    ) {
      return [];
    }

    const warps: Array<{ x: number; y: number }> = [];

    for (let index = 0; index < count; index++) {
      const offset =
        warpsAddress - GBA_ROM_BASE + index * 8;

      const x = this.readU16(romBytes, offset);
      const y = this.readU16(romBytes, offset + 2);

      warps.push({
        x: x >= 0x8000 ? x - 0x10000 : x,
        y: y >= 0x8000 ? y - 0x10000 : y,
      });
    }

    return warps;
  }

  /**
   * Placas do mapa: eventos de fundo com script (placa, caixa de correio,
   * placa de ginasio - tipos 0 a 4). Item escondido e base secreta ficam
   * de fora.
   */
  readSigns(
    romBytes: Uint8Array,
    mapHeaderAddress: number,
  ): Array<{ x: number; y: number }> {
    if (!this.isValidRomPointer(romBytes, mapHeaderAddress, MAP_HEADER_SIZE)) {
      return [];
    }

    const eventsAddress =
      this.readU32(romBytes, mapHeaderAddress - GBA_ROM_BASE + 0x04);

    if (!this.isValidRomPointer(romBytes, eventsAddress, 0x14)) {
      return [];
    }

    const eventsOffset = eventsAddress - GBA_ROM_BASE;
    const count = this.readU8(romBytes, eventsOffset + 0x03);
    const signsAddress = this.readU32(romBytes, eventsOffset + 0x10);

    if (count === 0 || !this.isValidRomPointer(romBytes, signsAddress, count * 12)) {
      return [];
    }

    const signs: Array<{ x: number; y: number }> = [];

    for (let index = 0; index < count; index++) {
      const offset = signsAddress - GBA_ROM_BASE + index * 12;
      const kind = this.readU8(romBytes, offset + 5);

      if (kind > 4) {
        continue;
      }

      const x = this.readU16(romBytes, offset);
      const y = this.readU16(romBytes, offset + 2);

      signs.push({
        x: x >= 0x8000 ? x - 0x10000 : x,
        y: y >= 0x8000 ? y - 0x10000 : y,
      });
    }

    return signs;
  }

  /**
   * Borda de um layout pelo ENDERECO do layout (para layouts que vem da
   * RAM, quando o save usa um layout diferente do padrao do cabecalho).
   */
  readLayoutBorder(
    romBytes: Uint8Array,
    layoutAddress: number,
    borderDimsInLayout: boolean,
  ): {
    borderAddress: number;
    borderWidth: number;
    borderHeight: number;
  } {
    if (
      !this.isValidRomPointer(
        romBytes,
        layoutAddress,
        MAP_LAYOUT_SIZE,
      )
    ) {
      return {
        borderAddress: 0,
        borderWidth: DEFAULT_BORDER_DIMENSION,
        borderHeight: DEFAULT_BORDER_DIMENSION,
      };
    }

    return this.readBorder(
      romBytes,
      layoutAddress - GBA_ROM_BASE,
      borderDimsInLayout,
    );
  }

  private isPlausibleAnchor(
    anchor: Gen3MapCatalogAnchor,
  ): boolean {
    return (
      anchor.mapGroup >= 0 &&
      anchor.mapGroup < MAX_MAP_GROUP_COUNT &&
      anchor.mapNumber >= 0 &&
      anchor.mapNumber < MAX_MAPS_PER_GROUP
    );
  }

  private isValidMapDimension(
    value: number,
  ): boolean {
    return (
      value >= 1 &&
      value <=
        MAX_MAP_DIMENSION
    );
  }

  /**
   * Valida se um endereco aponta para um cabecalho de mapa Gen 3 real,
   * seguindo a cadeia header -> layout -> (dimensoes, map data, tilesets).
   * Dados aleatorios praticamente nunca passam nessa cadeia inteira, o que
   * torna a checagem confiavel para varrer grupos de tamanho desconhecido.
   */
  private isPlausibleMapHeader(
    romBytes: Uint8Array,
    mapHeaderAddress: number,
  ): boolean {
    if (
      !this.isValidRomPointer(
        romBytes,
        mapHeaderAddress,
        MAP_HEADER_SIZE,
      )
    ) {
      return false;
    }

    const headerOffset =
      mapHeaderAddress - GBA_ROM_BASE;

    const mapLayoutAddress =
      this.readU32(
        romBytes,
        headerOffset + MAP_HEADER_LAYOUT_OFFSET,
      );

    if (
      !this.isValidRomPointer(
        romBytes,
        mapLayoutAddress,
        MAP_LAYOUT_SIZE,
      )
    ) {
      return false;
    }

    const layoutOffset =
      mapLayoutAddress - GBA_ROM_BASE;

    const width =
      this.readU32(
        romBytes,
        layoutOffset + MAP_LAYOUT_WIDTH_OFFSET,
      );

    const height =
      this.readU32(
        romBytes,
        layoutOffset + MAP_LAYOUT_HEIGHT_OFFSET,
      );

    if (
      !this.isValidMapDimension(width) ||
      !this.isValidMapDimension(height)
    ) {
      return false;
    }

    const mapDataAddress =
      this.readU32(
        romBytes,
        layoutOffset + MAP_LAYOUT_MAP_OFFSET,
      );

    if (
      !this.isValidRomPointer(
        romBytes,
        mapDataAddress,
        width * height * 2,
      )
    ) {
      return false;
    }

    const primaryTilesetAddress =
      this.readU32(
        romBytes,
        layoutOffset + MAP_LAYOUT_PRIMARY_TILESET_OFFSET,
      );

    const secondaryTilesetAddress =
      this.readU32(
        romBytes,
        layoutOffset + MAP_LAYOUT_SECONDARY_TILESET_OFFSET,
      );

    return (
      this.isValidRomPointer(
        romBytes,
        primaryTilesetAddress,
        0x04,
      ) &&
      this.isValidRomPointer(
        romBytes,
        secondaryTilesetAddress,
        0x04,
      )
    );
  }

  /**
   * Deriva a quantidade de grupos de mapas lendo o proprio ROM.
   * Em Gen 3 os arrays de cada grupo costumam vir logo apos a tabela
   * gMapGroups, entao a distancia ate o primeiro ponteiro revela quantas
   * entradas a tabela tem. Cai no valor vanilla quando o layout nao bate.
   */
  private deriveGroupCount(
    romBytes: Uint8Array,
    mapGroupsAddress: number,
    fallbackCount: number,
  ): number {
    if (
      !this.isValidRomPointer(
        romBytes,
        mapGroupsAddress,
        0x04,
      )
    ) {
      return fallbackCount;
    }

    const firstGroupAddress =
      this.readU32(
        romBytes,
        mapGroupsAddress - GBA_ROM_BASE,
      );

    if (firstGroupAddress <= mapGroupsAddress) {
      return fallbackCount;
    }

    const implied =
      (firstGroupAddress - mapGroupsAddress) / 4;

    if (
      !Number.isInteger(implied) ||
      implied < fallbackCount ||
      implied > MAX_MAP_GROUP_COUNT
    ) {
      return fallbackCount;
    }

    return implied;
  }

  /**
   * Deriva o tamanho de cada grupo de mapas varrendo o ROM, em vez de
   * confiar nas contagens vanilla. Esta e a correcao central para hackroms:
   * eles mantem o gameCode original (ex. BPRE) mas adicionam mapas aos
   * grupos, de modo que qualquer tabela fixa trunca o catalogo e descarta
   * as conexoes que apontam para os mapas extras.
   *
   * O resultado nunca encolhe abaixo do valor vanilla, entao ROMs originais
   * mantem exatamente o comportamento anterior.
   */
  private deriveGroupLengths(
    romBytes: Uint8Array,
    mapGroupsAddress: number,
    fallbackGroupLengths: readonly number[],
  ): number[] {
    const groupCount =
      this.deriveGroupCount(
        romBytes,
        mapGroupsAddress,
        fallbackGroupLengths.length,
      );

    const groupAddresses: number[] = [];

    for (
      let groupIndex = 0;
      groupIndex < groupCount;
      groupIndex++
    ) {
      groupAddresses.push(
        this.readU32(
          romBytes,
          (mapGroupsAddress - GBA_ROM_BASE) +
            groupIndex * 4,
        ),
      );
    }

    // Inicio de outro grupo funciona como limite: parar ali evita que a
    // varredura de um grupo invada o array do grupo seguinte.
    const groupBoundaries =
      new Set<number>(
        groupAddresses.filter(
          address => address >= GBA_ROM_BASE,
        ),
      );

    const lengths: number[] = [];

    for (
      let groupIndex = 0;
      groupIndex < groupCount;
      groupIndex++
    ) {
      const fallbackLength =
        groupIndex < fallbackGroupLengths.length
          ? fallbackGroupLengths[groupIndex]
          : 0;

      const groupAddress =
        groupAddresses[groupIndex];

      if (
        !this.isValidRomPointer(
          romBytes,
          groupAddress,
          0x04,
        )
      ) {
        lengths.push(fallbackLength);
        continue;
      }

      let scanned = 0;

      while (scanned < MAX_GROUP_SCAN) {
        const entryAddress =
          groupAddress + scanned * 4;

        if (
          !this.isValidRomPointer(
            romBytes,
            entryAddress,
            0x04,
          )
        ) {
          break;
        }

        if (
          scanned > 0 &&
          groupBoundaries.has(entryAddress)
        ) {
          break;
        }

        const mapHeaderAddress =
          this.readU32(
            romBytes,
            entryAddress - GBA_ROM_BASE,
          );

        if (
          !this.isPlausibleMapHeader(
            romBytes,
            mapHeaderAddress,
          )
        ) {
          break;
        }

        scanned++;
      }

      lengths.push(
        Math.max(scanned, fallbackLength),
      );
    }

    return lengths;
  }

  private isValidRomPointer(
    romBytes: Uint8Array,
    address: number,
    size: number,
  ): boolean {
    if (
      address <
      GBA_ROM_BASE
    ) {
      return false;
    }

    const offset =
      address -
      GBA_ROM_BASE;

    return (
      offset >= 0 &&
      offset + size <=
        romBytes.length
    );
  }

  private readU8(
    romBytes: Uint8Array,
    offset: number,
  ): number {
    if (
      offset < 0 ||
      offset >=
        romBytes.length
    ) {
      return 0;
    }

    return romBytes[
      offset
    ];
  }

  private readU16(
    romBytes: Uint8Array,
    offset: number,
  ): number {
    return (
      this.readU8(
        romBytes,
        offset,
      ) |
      (
        this.readU8(
          romBytes,
          offset + 1,
        ) <<
        8
      )
    );
  }

  private readU32(
    romBytes: Uint8Array,
    offset: number,
  ): number {
    return (
      (
        this.readU8(
          romBytes,
          offset,
        )
      ) |
      (
        this.readU8(
          romBytes,
          offset + 1,
        ) <<
        8
      ) |
      (
        this.readU8(
          romBytes,
          offset + 2,
        ) <<
        16
      ) |
      (
        this.readU8(
          romBytes,
          offset + 3,
        ) *
        0x1000000
      )
    ) >>> 0;
  }

  private readI32(
    romBytes: Uint8Array,
    offset: number,
  ): number {
    return (
      this.readU32(
        romBytes,
        offset,
      ) | 0
    );
  }

  private readAscii(
    romBytes: Uint8Array,
    offset: number,
    length: number,
  ): string {
    let value =
      '';

    for (
      let index = 0;
      index < length;
      index++
    ) {
      value +=
        String.fromCharCode(
          this.readU8(
            romBytes,
            offset + index,
          ),
        );
    }

    return value;
  }

  private createKey(
    mapGroup: number,
    mapNumber: number,
  ): string {
    return `${mapGroup}:${mapNumber}`;
  }
}