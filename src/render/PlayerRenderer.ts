import * as THREE from 'three';

// Teto de tentativas de montagem do catalogo e intervalo entre elas.
// Sem isso a montagem (que varre o ROM inteiro) era refeita a cada frame
// enquanto falhasse, travando a thread principal.
// Quantos metatiles de borda desenhar em volta do mapa ativo.
// Alcance do padding alem da borda de cada mapa. Calculado pela camera:
// altura 10, recuo 11, fov 48 -> o raio do topo da tela toca o chao ~20
// tiles ao norte do jogador, e as laterais da tela larga vao alem disso.
// Com 12 o horizonte ficava escuro. A repeticao e feita pela GPU
// (RepeatWrapping), entao alcance maior quase nao custa.
const MAP_PADDING_METATILES =
  56;

// Sobra em volta do plano de cada mapa, em tiles (ver buildMapVisual).
const MAP_SEAM_MARGIN =
  0.02;

// Altura do padding: logo abaixo do chao. Antes ficava em -0.4, e vista a
// 42 graus essa queda deslocava o padding ~0.44 tile para tras da borda
// do mapa - uma costura visivel. A precisao do z-buffer nessa distancia
// (~1e-4) permite degraus de 0.002 entre planos.
const PADDING_TOP_Y =
  -0.02;

const PADDING_STEP_Y =
  0.002;

// Movimento suave das entidades: o jogo move o sprite 1 tile em 16 quadros
// (60 fps) ao caminhar. As coordenadas na RAM pulam para o tile de destino
// no INICIO do passo; o sprite percorre o caminho nesse tempo.
// Desligar (false) volta ao comportamento antigo de pular de tile em tile.
const SMOOTH_ENTITY_MOVEMENT =
  true;

// Reconstrucao 2.5D (dobra de casas, arvores, cercas, ledges).
// false volta ao mapa plano.
const VOXEL_FOLDING =
  true;

// Terreno, em todos os jogos: a dobra nao deixa mais nada em pe alem das
// arvores (cartao com a arvore inteira). Montanhas viram modelo 3D com o
// desenho do mapa de textura (MountainModel), cercas viram modelo 3D
// (buildings/FenceModel), placas, pedras e o resto ficam no desenho do
// chao. O sistema antigo esta em backup/terreno-3d/ (e na branch
// backup-terreno-3d).
const FLAT_TERRAIN =
  true;

// Distancia (blocos) do jogador ate um mapa para ele ser montado.
const MAP_LOAD_DISTANCE = 40;

// Casas sem modelo proprio (dobradas) e ledges continuam em 3D.
const MODEL_TERRAIN =
  true;

// Altura maxima da fachada, em blocos. 2 reproduz bem casas da Gen 3
// (telhado ~2 linhas + fachada ~2 linhas).
const VOXEL_MAX_WALL_ROWS =
  2;

const WALK_TILES_PER_SECOND =
  60 / 16;

// Distancia acima da qual nao ha caminhada possivel: warp, porta,
// reconstrucao do mundo. Teleporta em vez de deslizar.
const ENTITY_SNAP_DISTANCE =
  3;

// Movimento pelo sprite vivo: se a posicao calculada sai do passo mais do
// que isto (tiles), o jogo rebaseou as coordenadas; recalibra.
const LIVE_RECALIBRATE_DISTANCE =
  0.25;

// Tempo (ms) com o sprite imovel para considerar a entidade parada mesmo
// sem a origem do passo ter sido atualizada. Medido em tempo e nao em
// quadros do navegador (monitores de 144 Hz leem o mesmo quadro do GBA
// varias vezes). Nenhum passo fica parado no meio tanto tempo - o mais
// lento anda 1 pixel a cada 2 quadros (33 ms).
const LIVE_STILL_MS =
  120;

// Raio-x: so a parte do jogador tapada por uma ESTRUTURA (predio,
// montanha, parede de interior) aparece atraves dela, com esta opacidade.
// Nada de predio inteiro transparente, longe ou na frente do jogador.
const XRAY_OPACITY =
  0.55;

// Ordem de desenho. As estruturas vem DEPOIS dos sprites: onde passam no
// teste de profundidade elas estao na frente do que ja foi desenhado e
// marcam o stencil; o "fantasma" do jogador so aparece ali.
const ORDER_PROPS =
  2;

const ORDER_SPRITES =
  3;

const ORDER_STRUCTURES =
  4;

const ORDER_XRAY =
  5;

// Efeito de campo preso a um personagem (grama em volta dos pes, prancha
// do surf, ! sobre a cabeca): na frente dele quando o GBA o desenha por
// cima (passa da grama alta em pe, que fica a 0.3 da frente do tile), atras
// quando por baixo.
const FIELD_FRONT =
  0.4;

const FIELD_BEHIND =
  0.1;

// Texturas de efeito guardadas (cada quadro e cada passo de fade da paleta
// e uma imagem nova); acima disto o cache e esvaziado.
const MAX_FIELD_TEXTURES =
  256;

// Marca no stencil dos pixels em que uma estrutura e a superficie da
// frente.
const STRUCTURE_STENCIL =
  1;

// Fundo da cena: o vazio dos interiores no GBA e preto (cantos do Centro
// Pokemon, fora das paredes); ao ar livre, o azul-escuro de antes.
const OUTDOOR_BACKGROUND =
  '#0b1220';

const INTERIOR_BACKGROUND =
  '#000000';

// Tiles de flor animados do tileset geral (iguais no RSE e no FRLG): o
// metatile que os usa na camada de cima e flor - vira objeto em pe.
const FLOWER_FIRST_TILE =
  508;

const FLOWER_LAST_TILE =
  511;

// Abaixo disto a entidade e considerada parada (animacao de pe).
const ENTITY_MOVING_EPSILON =
  0.02;

// Escala: 16 pixels do GBA = 1 tile = 1 unidade do mundo.
const PIXELS_PER_TILE =
  16;

// Tipos de mapa (offset 0x17 do cabecalho) que recebem padding.
// 1 TOWN, 2 CITY, 3 ROUTE, 5 UNDERWATER, 6 OCEAN_ROUTE.
// Ficam de fora 4 UNDERGROUND, 8 INDOOR e 9 SECRET_BASE: no jogo original
// o espaco fora desses mapas e preto mesmo.
const INDOOR_MAP_TYPE =
  8;

const UNDERGROUND_MAP_TYPE =
  4;

const SECRET_BASE_MAP_TYPE =
  9;

const OUTDOOR_MAP_TYPES =
  new Set<number>([1, 2, 3, 5, 6]);

const GBA_ROM_BASE_ADDRESS =
  0x08000000;

const METATILE_ID_MASK =
  0x03ff;

// Teto alto de proposito: com a espera por ancora plausivel acima, uma
// tentativa so e gasta quando ha dado real para tentar. Parar cedo foi o
// que deixou a Perfect Fire Red sem catalogo.
const MAX_CATALOG_BUILD_ATTEMPTS =
  60;

const CATALOG_BUILD_RETRY_MS =
  250;

import type {
  Gen3StateAdapter,
  Gen3MetatileGraphics,
} from '../gen3/Gen3StateAdapter';

import type {
  Direction,
  GameState,
} from '../gen3/GameState';

import {
  TileAnimator,
} from './TileAnimator';

import {
  buildGroundGeometry,
  CELL_PROP,
  CELL_PROP_TOP,
  mergeFoldGeometries,
  findTreeSprite,
  type StackShape,
  type TreeAtlas,
  markRocksInWater,
  type FoldGeometryData,
  type MapVolume,
  WATER_BEHAVIORS,
  WATER_DEPTH,
} from './VoxelFolding';

import { MOUNTAIN_STEPS } from './MountainModel';
import {
  computeMap,
  type MapComputeGraphics,
  type MapComputeInput,
  type MapComputeResult,
} from './MapCompute';
import {
  fenceSprite,
  type FenceSprite,
} from './buildings/FenceSprite';
import {
  BARRIER_COLORS,
  fenceFamilyOf,
  type FenceFamily,
} from './buildings/FenceFamilies';
import {
  analyzeFront,
  buildBridgeRail,
  buildEastWestFence,
  buildNorthSouthFence,
  columnBandCenter,
  columnPostRows,
  buildLampPost,
  eastWestLineZ,
  type FrontArt,
} from './buildings/FenceKits';

import {
  animationLayers,
  cutoutTile,
  modelPixelAt,
  modelRowOpaque,
  RECIPE_BASE,
  RECIPE_OVERLAY,
  tileColors,
  type AnimationLayer,
} from './GroundSubstitution';

import type {
  AnimatedTarget,
} from './TileAnimator';

// Elevacao da agua na grade de colisao da Gen 3.
const WATER_ELEVATION =
  1;

import {
  bakeBorderCard,
  buildPadding,
  findBorderCardShape,
  type BorderCardLayout,
  type PaddingMeshData,
  type WorldRelief,
  type PaddingMapInput,
} from './PaddingBuilder';

import {
  primaryTilesetSize,
} from '../gen3/GameProfile';

import {
  landmarkExtraMetatiles,
  substituteBuildings,
} from './buildings/BuildingSubstitution';

import {
  DoorAnimator,
} from './buildings/DoorAnimator';

import {
  Hd2dPipeline,
  type Hd2dEnvironment,
} from './hd2d/Hd2dPipeline';

import {
  loadHd2dSettings,
  type Hd2dSettings,
} from './hd2d/Hd2dSettings';

import {
  OverworldSprites,
  type SpriteFrame,
} from '../gen3/OverworldSprites';

import {
  LiveSprites,
  type LiveSpriteState,
  type RawSprite,
} from '../gen3/LiveSprites';

/**
 * Os brilhos das faces (VoxelFolding/PaddingBuilder) sao valores de TELA,
 * como no renderizador do pokeemerald-dualscreen. O three.js multiplica a
 * cor do vertice em espaco linear e so depois converte para sRGB; sem esta
 * conversao 0.7 viraria ~0.85 na tela e o volume ficaria apagado.
 */
function shadeToLinear(
  colors: Float32Array,
): Float32Array {
  const linear = new Float32Array(colors.length);

  for (let index = 0; index < colors.length; index++) {
    const value = colors[index];

    linear[index] =
      value <= 0.04045
        ? value / 12.92
        : Math.pow((value + 0.055) / 1.055, 2.4);
  }

  return linear;
}

import type {
  MapDefinition,
} from '../gen3/world/MapDefinition';

import {
  MapCatalog,
} from '../gen3/world/MapCatalog';

import {
  MapWorld,
} from '../gen3/world/MapWorld';

const GBA_METATILE_PIXELS =
  16;

interface EntityVisual {
  mesh: THREE.Mesh;
  frameKey: string;
  geometryKey: string;

  // Posicao exibida (suavizada) e alvo (tile atual na RAM).
  displayX: number;
  displayZ: number;
  targetX: number;
  targetZ: number;

  moving: boolean;
  walkStartedAt: number;

  // Movimento pelo sprite vivo do jogo (ver LiveSprites): mundo = sprite
  // em pixels / 16 + calibracao, acertada sempre que a entidade esta
  // parada num tile.
  calibX: number;
  calibZ: number;
  calibrated: boolean;

  // Ultima posicao lida do sprite e desde quando ela nao muda (ms).
  lastSpriteX: number;
  lastSpriteY: number;
  stillSince: number;

  // O jogo escondeu o sprite (porta, Fly).
  hidden: boolean;
}

/**
 * Movimento real de uma entidade, lido do jogo: sprite vivo e tile de
 * origem do passo (em coordenadas do mundo 3D).
 */
interface EntityMotion {
  live: LiveSpriteState;
  previousX: number;
  previousZ: number;
}

type MapRenderData =
  NonNullable<
    ReturnType<
      Gen3StateAdapter['getMapRenderData']
    >
  >;

// Mapa lido e com as construcoes trocadas pelos modelos, esperando o
// worker (MapCompute) para virar MapVisual.
interface PreparedMap {
  renderData: MapRenderData;
  substituted: ReturnType<typeof substituteBuildings>;
  data: MapRenderData;
}

interface MapVisual {
  baseMesh: THREE.Mesh;
  overlayMesh: THREE.Mesh;

  // Modelos de montanha (base e camada de cima), coordenadas do mapa.
  mountainMeshes?: THREE.Mesh[];

  // Ids de metatile por bloco, para a animacao de tiles montar suas
  // receitas. Uint16Array (2 bytes por bloco) em vez da lista de objetos.
  metatileIds: Uint16Array;

  baseTexture:
    THREE.DataTexture;

  overlayTexture:
    THREE.DataTexture;

  geometry:
    THREE.BufferGeometry;

  // Agua do mapa (1 por bloco), para os sprites afundarem junto.
  water:
    Uint8Array;

  width:
    number;

  height:
    number;

  // Volume reconstruido: estruturas 3D, objetos em pe e ledges.
  voxelGroup?:
    THREE.Group;

  // Textura dos modelos (o que fica em pe), animada junto com o chao.
  modelTexture?:
    THREE.DataTexture;

  // Malhas dos objetos em pe: esticadas na vertical como os sprites.
  propMeshes:
    THREE.Mesh[];

  // Receitas do animador para chao, camada de cima do chao e modelos.
  animation:
    AnimationLayer[];

  // Texturas animadas dos modelos de construcao (a fonte de Celadon): o
  // animador recompoe as celulas deles como as do mapa.
  modelTargets:
    AnimatedTarget[];

  mapDataAddress:
    number;
}

export class PlayerRenderer {
  // Ver updateCamera: so para depuracao e capturas.
  debugCameraOffset: { x: number; z: number } | null = null;

  debugCameraZoom: number | null = null;

  // Giro de depuracao da camera em volta do alvo (radianos, pelo console:
  // __gen3.scene.debugCameraYaw = 0.6): ver um modelo de lado.
  debugCameraYaw: number | null = null;

  private readonly container:
    HTMLElement;

  private readonly stateAdapter:
    Gen3StateAdapter;

  private readonly romBytes:
    Uint8Array;

  private readonly mapCatalog:
    MapCatalog;

  private readonly mapWorld:
    MapWorld;

  private readonly scene:
    THREE.Scene;

  private readonly camera:
    THREE.PerspectiveCamera;

  private readonly renderer:
    THREE.WebGLRenderer;

  private readonly root:
    THREE.Group;

  private readonly player:
    THREE.Mesh;

  private readonly mapVisuals =
    new Map<
      string,
      MapVisual
    >();

  private readonly buildQueue:
    MapDefinition[] = [];

  private readonly queuedMaps =
    new Set<string>();

  private currentState:
    GameState | null =
    null;

  private worldCatalogBuilt =
    false;

  private worldCatalogBuildAttempted =
    false;

  private worldCatalogBuildFailures =
    0;

  private nextCatalogBuildAt =
    0;

  private readonly worldBorderMeshes:
    THREE.Mesh[] = [];

  // Bloco de borda de cada mapa, em textura com repeticao.
  private readonly borderTextures =
    new Map<string, THREE.DataTexture>();

  // Tile de chao de cada mapa (16x16, repetido): chao do padding debaixo
  // das arvores em cartao.
  private readonly groundTileTextures =
    new Map<string, THREE.DataTexture>();

  // Arvores da borda com silhueta (o mesmo corte das matas do mapa):
  // textura do cartao e onde ficam as linhas de base.
  private readonly borderCards =
    new Map<string, { texture: THREE.DataTexture; layout: BorderCardLayout }>();

  // O padding de cada mapa sobe com a dobra? (ver isBorderRaised)
  // Mapas cuja borda e agua: o padding fica na altura da agua.
  private readonly paddingLowered =
    new Map<string, boolean>();

  private lastPaddingBuild = 0;

  private paddingSignature = '';

  // Borda de montanha (o padding vira relevo) e as montanhas de cada mapa.
  private readonly paddingMountain =
    new Map<string, boolean>();

  private readonly mapMountains =
    new Map<string, Uint8Array>();

  private readonly paddingRaised =
    new Map<string, boolean>();

  // Textura de borda ou elevacao de algum mapa chegou depois da ultima
  // montagem do padding (os mapas sao construidos ao longo de varios
  // quadros): refazer no proximo quadro.
  private paddingDirty = false;

  private readonly tileAnimator:
    TileAnimator;

  // Sprites do overworld lidos do ROM (jogador, NPCs, caminhao, itens).
  private readonly liveSprites:
    LiveSprites;

  private readonly overworldSprites:
    OverworldSprites;

  // Um visual por slot de ObjectEvent, reaproveitado entre frames.
  private readonly entityVisuals =
    new Map<number, EntityVisual>();

  // Onde o jogador parado aparece na tela do GBA e no mundo 3D: converte
  // os sprites que o jogo move pela tela (Fly).
  private cameraRef: {
    worldX: number;
    worldZ: number;
    screenX: number;
    screenBottom: number;
  } | null = null;

  // Efeitos de campo (grama, agua, surf, Fly) por id de sprite, e as
  // texturas deles (lidas da VRAM).
  private readonly fieldMeshes =
    new Map<number, THREE.Mesh>();

  private readonly fieldTextures =
    new Map<string, THREE.DataTexture>();

  // Copia do sprite do jogador desenhada so onde uma estrutura o tapa.
  private playerXray:
    THREE.Mesh | null = null;

  // Cartoes de arvore do padding: esticados como os objetos em pe.
  private readonly paddingCardMeshes:
    THREE.Mesh[] = [];

  private interiorBackground =
    false;

  private playerVisual:
    EntityVisual | null = null;

  private readonly spriteTextures =
    new Map<string, THREE.DataTexture>();

  private readonly spriteGeometries =
    new Map<string, THREE.PlaneGeometry>();

  private lastFrameAt = 0;

  private frameDeltaMs = 0;


  private activeMapKey =
    '';

  private frameId =
    0;

  private lastPlayerX =
    -1;

  private lastPlayerY =
    -1;

  private lastDirection =
    '';

  private lastMovementState =
    '';

  private lastMapGroup =
    -1;

  private lastMapNumber =
    -1;

  private lastMapLayoutId =
    -1;

  // Visual HD-2D (luz, sombra pontilhada, DOF, splat, paleta). Desligado
  // nos ajustes, renderiza direto como antes.
  private readonly hd2d:
    Hd2dPipeline;

  private readonly hd2dFocus =
    new THREE.Vector3();

  // Abre e fecha a porta dos modelos 3D (ginasio...) com a animacao do GBA.
  private readonly doorAnimator:
    DoorAnimator;

  private resizeHandler:
    () => void;

  constructor(
    container: HTMLElement,
    stateAdapter: Gen3StateAdapter,
    romBytes: Uint8Array,
    hd2dSettings: Hd2dSettings = loadHd2dSettings(),
  ) {
    this.container =
      container;

    this.stateAdapter =
      stateAdapter;

    this.romBytes =
      romBytes;

    this.mapCatalog =
      new MapCatalog();

    this.overworldSprites =
      new OverworldSprites(
        romBytes,
      );

    this.liveSprites =
      new LiveSprites(
        stateAdapter.getMemoryReader(),
        this.overworldSprites,
      );

    this.tileAnimator =
      new TileAnimator(
        stateAdapter.getMemoryReader(),
        stateAdapter,
      );

    this.mapWorld =
      new MapWorld(
        this.mapCatalog,
      );

    this.scene =
      new THREE.Scene();

    this.scene.background =
      new THREE.Color(
        OUTDOOR_BACKGROUND,
      );

    this.camera =
      new THREE.PerspectiveCamera(
        48,
        1,
        0.1,
        3000,
      );

    this.camera.position.set(
      0,
      12,
      12,
    );

    this.root =
      new THREE.Group();

    this.scene.add(
      this.root,
    );

    const playerMaterial =
      new THREE.MeshStandardMaterial({
        color:
          0x5ec6ff,

        emissive:
          0x1f4d63,

        roughness:
          0.45,

        metalness:
          0.2,
      });

    this.player =
      new THREE.Mesh(
        new THREE.BoxGeometry(
          0.55,
          1.0,
          0.55,
        ),
        playerMaterial,
      );

    this.player.position.y =
      0.5;

    this.root.add(
      this.player,
    );

    const ambient =
      new THREE.AmbientLight(
        0xffffff,
        1.5,
      );

    this.scene.add(
      ambient,
    );

    this.renderer =
      new THREE.WebGLRenderer({
        antialias: false,
        alpha: true,
        // Raio-x do jogador atras das estruturas (ver ORDER_STRUCTURES).
        stencil: true,
      });

    this.renderer.setPixelRatio(
      Math.min(
        window.devicePixelRatio,
        2,
      ),
    );

    this.renderer.setClearColor(
      0x000000,
      0,
    );

    this.container.appendChild(
      this.renderer.domElement,
    );

    this.doorAnimator =
      new DoorAnimator(
        stateAdapter.getMemoryReader(),
      );

    // O sol do HD-2D (com shadow map) vive no pipeline.
    this.hd2d =
      new Hd2dPipeline(
        this.renderer,
        this.scene,
        hd2dSettings,
      );

    this.resize();

    this.resizeHandler =
      () => {
        this.resize();
      };

    window.addEventListener(
      'resize',
      this.resizeHandler,
    );

    this.animate();
  }

  /**
   * O jogo esta no overworld, com o mapa que o 3D esta mostrando? Fora
   * disso (batalha, menus de tela cheia, titulo) a interface mostra a tela
   * do GBA inteira por cima.
   */
  isOverworldVisible(): boolean {
    return (
      this.worldCatalogBuilt &&
      this.tileAnimator.isShowingMap()
    );
  }

  private resize(): void {
    const width =
      this.container
        .clientWidth ||
      320;

    const height =
      this.container
        .clientHeight ||
      220;

    this.camera.aspect =
      width /
      height;

    this.camera.updateProjectionMatrix();

    this.renderer.setSize(
      width,
      height,
      false,
    );
  }

  private ensureWorldCatalog(
    state: GameState,
  ): void {
    if (
      this.worldCatalogBuilt ||
      this.worldCatalogBuildAttempted
    ) {
      return;
    }

    if (
      this.worldCatalogBuildFailures >=
      MAX_CATALOG_BUILD_ATTEMPTS
    ) {
      return;
    }

    if (
      performance.now() <
      this.nextCatalogBuildAt
    ) {
      return;
    }

    // Nao gastar tentativa enquanto a ancora nao for plausivel.
    //
    // Era aqui que a Perfect Fire Red voltava a quebrar: logo apos
    // carregar, a RAM do emulador ainda nao tem dado valido, e cada
    // avaliacao consumia uma das 8 tentativas. Com a Perfect demorando
    // mais para estabilizar, as tentativas acabavam ANTES de a RAM ficar
    // boa, o catalogo nunca era montado e caiam junto conexao de mapas e
    // Cinnabar. Carregar o Emerald antes mascarava isso porque a segunda
    // carga estabiliza mais rapido.
    //
    // Um ponteiro de layout fora da faixa do ROM e sinal claro de RAM
    // ainda fria: esperar nao conta como tentativa.
    if (
      state.map.mapLayoutAddress < GBA_ROM_BASE_ADDRESS ||
      state.map.mapLayoutAddress - GBA_ROM_BASE_ADDRESS >=
        this.romBytes.length
    ) {
      return;
    }

    this.worldCatalogBuildAttempted =
      true;

    const count =
      this.mapCatalog
        .buildGen3FromRom(
          this.romBytes,
          {
            family:
              state.game.family,

            mapGroup:
              state.map.mapGroup,

            mapNumber:
              state.map.mapNumber,

            mapLayoutId:
              state.map.mapLayoutId,

            mapLayoutAddress:
              state.map
                .mapLayoutAddress,
          },
        );

    if (
      count <= 0
    ) {
      // Antes isto zerava worldCatalogBuildAttempted incondicionalmente,
      // e a montagem do catalogo era refeita A CADA FRAME enquanto
      // falhasse. Cada tentativa varre o ROM inteiro (16 MB) duas vezes na
      // thread principal - era essa repeticao a 60fps que travava o app ao
      // carregar save em interior, onde a ancora costumava falhar.
      // Agora ha teto de tentativas e intervalo minimo entre elas.
      this.worldCatalogBuildFailures++;

      if (
        this.worldCatalogBuildFailures >=
        MAX_CATALOG_BUILD_ATTEMPTS
      ) {
        console.warn(
          'Gen 3 map catalog: desistindo apos',
          this.worldCatalogBuildFailures,
          'tentativas.',
        );

        return;
      }

      this.nextCatalogBuildAt =
        performance.now() +
        CATALOG_BUILD_RETRY_MS;

      this.worldCatalogBuildAttempted =
        false;

      console.warn(
        'Unable to build Gen 3 map catalog. Tentativa',
        this.worldCatalogBuildFailures,
      );

      return;
    }

    // Divergencia entre o layout da ancora (RAM) e o do cabecalho NAO
    // invalida o catalogo: a tabela vem da estrutura do ROM, e a Gen 3
    // carrega o layout do mapa atual a partir do save (mapLayoutId), que
    // pode ser outro (setmaplayoutindex). Medido na Perfect Fire Red em
    // Cinnabar. Antes isto descartava o catalogo a cada tentativa, e com
    // ele todas as conexoes; agora syncActiveMapLayout usa o layout vivo
    // so no mapa ativo.
    this.worldCatalogBuilt =
      true;

    console.log(
      'Gen 3 Map Catalog:',
      count,
      'maps',
    );
  }

  private isFireRedFamily(
    state: GameState,
  ): boolean {
    return state.game.family === 'FRLG';
  }

  private ensureCurrentMapDefinition(
    state: GameState,
  ): void {
    if (
      !this.isFireRedFamily(state) ||
      state.map.mapLayoutAddress === 0 ||
      state.map.width <= 0 ||
      state.map.height <= 0 ||
      state.map.mapDataAddress === 0 ||
      state.map.primaryTilesetAddress === 0 ||
      state.map.secondaryTilesetAddress === 0
    ) {
      return;
    }

    const existing =
      this.mapCatalog.get(
        state.map.mapGroup,
        state.map.mapNumber,
      );

    if (existing) {
      return;
    }

    const definition: MapDefinition = {
      mapGroup: state.map.mapGroup,
      mapNumber: state.map.mapNumber,
      // Este caminho monta a definicao a partir do estado vivo, que nao
      // carrega nem o tipo nem o bloco de borda; sem endereco, o
      // renderizador apenas nao desenha padding neste mapa.
      mapType: 0,
      borderAddress: 0,
      borderWidth: 2,
      borderHeight: 2,
      mapLayoutId: state.map.mapLayoutId,
      mapHeaderAddress: state.map.mapHeaderAddress,
      mapLayoutAddress: state.map.mapLayoutAddress,
      mapDataAddress: state.map.mapDataAddress,
      primaryTilesetAddress:
        state.map.primaryTilesetAddress,
      secondaryTilesetAddress:
        state.map.secondaryTilesetAddress,
      width: state.map.width,
      height: state.map.height,
      worldX: 0,
      worldY: 0,
      connections: [],
    };

    this.mapCatalog.register(
      definition,
    );
  }

  /**
   * Usa o layout que o JOGO esta usando para o mapa ativo.
   *
   * Na Gen 3 o layout do mapa atual vem do save (mapLayoutId ->
   * gMapLayouts), nao do cabecalho: scripts trocam o visual de um mapa com
   * setmaplayoutindex. Medido na Perfect Fire Red: o cabecalho de Cinnabar
   * (3:8) aponta para o layout 0x082E3B20, mas o save usa 0x08338738 - e
   * a ilha na tela do GBA e a do layout do save. Antes, essa divergencia
   * fazia o catalogo inteiro ser descartado (sem conexoes) ou, com os
   * remendos antigos so para 3:8 no FRLG, o mapa errado aparecia.
   *
   * Agora vale para qualquer mapa e qualquer jogo: a definicao do mapa
   * ativo recebe o layout vivo (mantendo as conexoes do cabecalho) e o
   * visual e reconstruido se ja tinha sido montado com o layout antigo.
   */
  private syncActiveMapLayout(
    state: GameState,
  ): void {
    const live =
      state.map;

    if (
      !this.worldCatalogBuilt ||
      live.mapLayoutAddress < GBA_ROM_BASE_ADDRESS ||
      live.mapLayoutAddress - GBA_ROM_BASE_ADDRESS >= this.romBytes.length ||
      live.width <= 0 ||
      live.height <= 0 ||
      live.mapDataAddress === 0 ||
      live.primaryTilesetAddress === 0 ||
      live.secondaryTilesetAddress === 0
    ) {
      return;
    }

    const key =
      this.createMapKey(live.mapGroup, live.mapNumber);

    let definition =
      this.mapCatalog.get(live.mapGroup, live.mapNumber);

    if (!definition) {
      return;
    }

    if (definition.mapLayoutAddress !== live.mapLayoutAddress) {
      const border =
        this.mapCatalog.readLayoutBorder(
          this.romBytes,
          live.mapLayoutAddress,
          this.isFireRedFamily(state),
        );

      const resized =
        definition.width !== live.width ||
        definition.height !== live.height;

      definition = {
        ...definition,
        mapLayoutId: live.mapLayoutId,
        mapLayoutAddress: live.mapLayoutAddress,
        mapDataAddress: live.mapDataAddress,
        primaryTilesetAddress: live.primaryTilesetAddress,
        secondaryTilesetAddress: live.secondaryTilesetAddress,
        width: live.width,
        height: live.height,
        borderAddress: border.borderAddress,
        borderWidth: border.borderWidth,
        borderHeight: border.borderHeight,
      };

      this.mapCatalog.register(definition);

      console.log(
        '[mapa]',
        key,
        'usa o layout do save (0x' + live.mapLayoutAddress.toString(16) +
          '), diferente do padrao do cabecalho.',
      );

      // Outro tamanho muda a posicao dos vizinhos: remonta o mundo.
      if (resized) {
        this.mapWorld.clearPositions();
        this.activeMapKey = '';
      }

      this.borderTextures.get(key)?.dispose();
      this.borderTextures.delete(key);
      this.groundTileTextures.get(key)?.dispose();
      this.groundTileTextures.delete(key);
      this.borderCards.get(key)?.texture.dispose();
      this.borderCards.delete(key);
      this.paddingDirty = true;
    }

    const visual =
      this.mapVisuals.get(key);

    if (
      !visual ||
      visual.mapDataAddress === definition.mapDataAddress
    ) {
      return;
    }

    this.root.remove(visual.baseMesh);
    this.root.remove(visual.overlayMesh);

    visual.baseTexture.dispose();
    visual.overlayTexture.dispose();
    visual.geometry.dispose();
    visual.overlayMesh.geometry.dispose();

    this.disposeVoxelGroup(visual);

    for (const mesh of [visual.baseMesh, visual.overlayMesh]) {
      const material = mesh.material;

      if (Array.isArray(material)) {
        material.forEach(entry => entry.dispose());
      } else {
        material.dispose();
      }
    }

    this.mapVisuals.delete(key);
    this.tileAnimator.clear();

    this.queuedMaps.delete(key);
    this.buildQueue.push(definition);
    this.queuedMaps.add(key);
  }


  /**
   * Posiciona o mundo em torno do mapa atual.
   *
   * O descarte das posicoes anteriores e OBRIGATORIO e nao pode ser
   * removido: cada mundo (exterior conectado, interior de casa, centro
   * pokemon) vive em um espaco de coordenadas proprio, todos ancorados
   * perto da origem. Se as posicoes antigas sobrevivem, o mundo anterior
   * continua visivel e ocupa as mesmas coordenadas do novo - os planos
   * ficam coplanares e o resultado e z-fighting (faixas horizontais e
   * triangulos pretos) com o mapa errado na tela no lugar do interior.
   *
   * Quem evita a reconstrucao desnecessaria ao andar entre mapas
   * conectados e o chamador: buildFrom ja posiciona os vizinhos, entao
   * mapas conectados caem em hasPosition() e nunca chegam aqui.
   */
  private rebuildWorldAround(
    state: GameState,
  ): void {
    this.buildQueue.length =
      0;

    this.queuedMaps.clear();

    this.mapWorld.clearPositions();

    this.mapWorld.buildFrom(
      state.map.mapGroup,
      state.map.mapNumber,
    );

    if (
      !this.mapWorld.hasPosition(
        state.map.mapGroup,
        state.map.mapNumber,
      )
    ) {
      // Mapa isolado (sem conexoes resolviveis): ancora na origem para
      // que ao menos ele apareca, em vez de ficar a cena vazia.
      this.mapWorld.setWorldPosition(
        state.map.mapGroup,
        state.map.mapNumber,
        {
          x: 0,
          y: 0,
        },
      );
    }
  }

  private updateActiveWorld(
    state: GameState,
  ): void {
    this.syncActiveMapLayout(
      state,
    );

    const mapKey =
      this.createMapKey(
        state.map.mapGroup,
        state.map.mapNumber,
      );

    const sameMap =
      mapKey === this.activeMapKey;

    const positioned =
      this.mapWorld.hasPosition(
        state.map.mapGroup,
        state.map.mapNumber,
      );

    const catalogHasMap =
      this.mapCatalog.get(
        state.map.mapGroup,
        state.map.mapNumber,
      ) !== null;

    // Nada mudou e o mundo ja esta montado: nao ha o que fazer.
    // Esta e a saida do caso comum, avaliado a cada frame.
    if (
      sameMap &&
      positioned
    ) {
      return;
    }

    // Mesmo mapa, mundo ainda nao posicionado: e o primeiro carregamento,
    // em que o catalogo so fica pronto alguns frames depois do estado.
    // Enquanto o catalogo nao chega nao da para montar nada; assim que
    // chega, seguimos para a montagem normal abaixo - antes isto retornava
    // cedo e o mapa so aparecia quando o jogador trocava de rota.
    if (
      sameMap &&
      !catalogHasMap
    ) {
      return;
    }

    this.activeMapKey =
      mapKey;

    if (
      !positioned
    ) {
      this.rebuildWorldAround(
        state,
      );
    }

    const maps =
      this.mapWorld
        .getPositionedMaps();

    const activeMap =
      this.mapCatalog.get(
        state.map.mapGroup,
        state.map.mapNumber,
      );

    if (activeMap) {
      this.queueMapBuild(
        activeMap,
      );
    }

    // Os outros mapas entram na fila pela distancia do jogador
    // (queueNearbyMaps, a cada poucos frames): montar o mundo inteiro de
    // uma vez (dezenas de mapas) travava a tela inicial e a troca de rota.
    this.queueNearbyMaps(state);

    this.syncMapVisualPositions(
      maps,
    );

    this.updateWorldVisibility(
      maps,
    );

    // Andar para outra rota do MESMO mundo nao muda o padding (os mesmos
    // mapas nas mesmas posicoes): refazer ali custava centenas de ms a
    // cada troca de rota.
    const signature =
      (activeMap && this.mapAcceptsPadding(activeMap) ? 'p|' : 'n|') +
      maps
        .map((entry) => {
          const position = this.mapWorld.getWorldPosition(entry.mapGroup, entry.mapNumber);

          return `${entry.mapGroup}:${entry.mapNumber}@${position?.x},${position?.y}`;
        })
        .join(';');

    if (signature !== this.paddingSignature || this.paddingDirty) {
      this.paddingSignature = signature;
      this.paddingDirty = false;
      this.lastPaddingBuild = performance.now();

      this.rebuildWorldBorder(
        maps,
        activeMap,
      );
    }

    console.log(
      'Active World:',
      {
        maps:
          maps.length,

        current:
          mapKey,

        rebuilt:
          !positioned,
      },
    );
  }

  /**
   * Padding do mundo (ver PaddingBuilder): o espaco vazio em volta dos
   * mapas e dividido entre eles - cada celula fica com o mapa mais proximo
   * e recebe a borda DELE, alinhada como no GBA. Sem sobreposicao entre
   * mapas, sem buraco entre eles. Borda de arvores sobe na altura da dobra.
   */
  private rebuildWorldBorder(
    maps: MapDefinition[],
    activeMap: MapDefinition | null,
  ): void {
    // Interior, caverna e base secreta nao recebem padding: no jogo
    // original o que existe fora deles e preto mesmo.
    if (
      !activeMap ||
      !this.mapAcceptsPadding(activeMap)
    ) {
      this.latestPaddingJob = -1;
      this.disposeWorldBorder();

      return;
    }

    const inputs: PaddingMapInput[] = [];
    const definitions = new Map<string, MapDefinition>();

    for (
      const map of maps
    ) {
      const position =
        this.mapWorld.getWorldPosition(
          map.mapGroup,
          map.mapNumber,
        );

      if (!position) {
        continue;
      }

      const key =
        this.createMapKey(
          map.mapGroup,
          map.mapNumber,
        );

      definitions.set(key, map);

      inputs.push({
        key,
        x: position.x,
        z: position.y,
        width: map.width,
        height: map.height,
        borderWidth: Math.max(1, map.borderWidth),
        borderHeight: Math.max(1, map.borderHeight),
        spreads: this.mapAcceptsPadding(map),
        raised: this.paddingRaised.get(key) ?? false,
        lowered: this.paddingLowered.get(key) ?? false,
        mountain:
          !(this.paddingLowered.get(key) ?? false) &&
          (this.paddingMountain.get(key) ?? false),
        waterLevel: -WATER_DEPTH,
        cards:
          this.paddingRaised.get(key)
            ? this.borderCards.get(key)?.layout
            : undefined,
      });
    }

    const mountains: Record<string, Uint8Array> = {};

    for (const input of inputs) {
      const cells = this.mapMountains.get(input.key);

      if (cells) {
        mountains[input.key] = cells;
      }
    }

    const job = {
      inputs,
      radius: MAP_PADDING_METATILES,
      raisedHeight: VOXEL_MAX_WALL_ROWS,
      mountains,
    };

    const apply = (meshes: PaddingMeshData[], relief: WorldRelief | undefined): void => {
      this.disposeWorldBorder();

      if (relief) {
        this.applyWorldRelief(relief, inputs);
      }

      this.applyWorldBorder(meshes, definitions);
    };

    const worker = this.getMapWorker();

    // No worker o padding antigo fica na tela ate o novo chegar (sem
    // piscar); so o pedido mais recente e aplicado.
    if (worker) {
      const id = ++this.mapJobId;

      this.latestPaddingJob = id;
      this.pendingPaddingJobs.set(id, (result) => {
        if (id === this.latestPaddingJob) {
          apply(result.meshes, result.relief);
        }
      });
      worker.postMessage({ id, kind: 'padding', input: job });

      return;
    }

    const reliefOut: { relief?: WorldRelief } = {};
    const meshes =
      buildPadding(
        inputs,
        MAP_PADDING_METATILES,
        VOXEL_MAX_WALL_ROWS,
        (index, x, z) => {
          const cells = mountains[inputs[index].key];

          return !!cells && cells[z * inputs[index].width + x] === 1;
        },
        reliefOut,
      );

    apply(meshes, reliefOut.relief);
  }

  private applyWorldBorder(
    meshes: PaddingMeshData[],
    definitions: Map<string, MapDefinition>,
  ): void {
    for (
      const data of meshes
    ) {
      const map =
        definitions.get(data.key);

      // Textura existe quando o visual do mapa ja foi construido; se
      // ainda nao, o padding e refeito quando ele ficar pronto.
      const texture =
        map
          ? this.borderTextures.get(data.key) ?? null
          : null;

      if (!texture) {
        continue;
      }

      // Arvores com silhueta: o cartao usa a textura propria.
      const cardTexture =
        this.paddingRaised.get(data.key)
          ? this.borderCards.get(data.key)?.texture
          : undefined;

      const geometry =
        new THREE.BufferGeometry();

      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(data.positions, 3),
      );

      geometry.setAttribute(
        'uv',
        new THREE.BufferAttribute(data.uvs, 2),
      );

      geometry.setAttribute(
        'color',
        new THREE.BufferAttribute(shadeToLinear(data.colors), 3),
      );

      geometry.setIndex(
        new THREE.BufferAttribute(data.indices, 1),
      );

      const mesh =
        new THREE.Mesh(
          geometry,
          new THREE.MeshBasicMaterial({
            map: cardTexture ?? texture,
            side: THREE.DoubleSide,
            vertexColors: true,
            // Arvores recortadas: o fundo transparente nao desenha.
            alphaTest: 0.5,
          }),
        );

      // Um pouco abaixo do chao dos mapas: as celulas de padding nunca
      // coincidem com um mapa, mas a margem evita costura na emenda.
      mesh.position.y = -0.02;
      mesh.renderOrder = -10;

      this.worldBorderMeshes.push(mesh);
      this.root.add(mesh);

      // Borda elevada (arvores em cartoes): esticada como os sprites.
      if (data.floor) {
        mesh.position.y = 0;
        mesh.renderOrder = ORDER_PROPS;
        mesh.scale.y = this.getUprightSpriteScale();
        this.paddingCardMeshes.push(mesh);
      }

      // Chao debaixo das arvores da borda: o tile de chao do mapa (ou, sem
      // ele, a propria borda sem recorte - nunca fica buraco).
      if (data.floor) {
        const floorGeometry =
          new THREE.BufferGeometry();

        floorGeometry.setAttribute(
          'position',
          new THREE.BufferAttribute(data.floor.positions, 3),
        );

        floorGeometry.setAttribute(
          'uv',
          new THREE.BufferAttribute(data.floor.uvs, 2),
        );

        floorGeometry.setIndex(
          new THREE.BufferAttribute(data.floor.indices, 1),
        );

        const floor =
          new THREE.Mesh(
            floorGeometry,
            new THREE.MeshBasicMaterial({
              map: this.groundTileTextures.get(data.key) ?? texture,
              side: THREE.DoubleSide,
            }),
          );

        floor.position.y = -0.02;
        floor.renderOrder = -11;

        this.worldBorderMeshes.push(floor);
        this.root.add(floor);
      }
    }
  }

  private mapAcceptsPadding(
    map: MapDefinition,
  ): boolean {
    return (
      OUTDOOR_MAP_TYPES.has(
        map.mapType,
      ) &&
      map.borderAddress !== 0 &&
      map.borderWidth > 0 &&
      map.borderHeight > 0
    );
  }

  /**
   * Textura do bloco de borda de um mapa (tipicamente 2x2 metatiles), com
   * RepeatWrapping: a repeticao fica na GPU, pelas UVs do PaddingBuilder.
   *
   * Montada em buildMapVisual a partir dos graficos DAQUELE mapa (o
   * renderData ja resolve os metatiles da borda com os tilesets dele).
   * Antes usava getMetatileGraphics, que le dos tilesets do mapa ATIVO:
   * vizinho com outro tileset secundario saia com a borda errada.
   */
  private buildBorderTexture(
    key: string,
    map: MapDefinition,
    graphicsById: ReadonlyMap<number, Gen3MetatileGraphics | null>,
    groundTile?: Uint8ClampedArray,
  ): void {
    if (this.borderTextures.has(key)) {
      return;
    }

    // Borda elevada (arvores): recorta o fundo de grama de cada tile, como
    // nas arvores do mapa, e guarda o tile de chao para ir debaixo.
    const cutout =
      !!groundTile && (this.paddingRaised.get(key) ?? false);

    const borderMetatileIds =
      this.readBorderMetatileIds(
        map,
      );

    let texture: THREE.DataTexture | null = null;

    if (borderMetatileIds.length > 0) {
      const blockWidth =
        map.borderWidth * GBA_METATILE_PIXELS;

      const blockHeight =
        map.borderHeight * GBA_METATILE_PIXELS;

      const pixels =
        new Uint8ClampedArray(
          blockWidth * blockHeight * 4,
        );

      let painted = false;

      for (let tileY = 0; tileY < map.borderHeight; tileY++) {
        for (let tileX = 0; tileX < map.borderWidth; tileX++) {
          const graphics =
            graphicsById.get(
              borderMetatileIds[tileY * map.borderWidth + tileX],
            );

          if (!graphics) {
            continue;
          }

          painted = true;

          for (let sourceY = 0; sourceY < GBA_METATILE_PIXELS; sourceY++) {
            for (let sourceX = 0; sourceX < GBA_METATILE_PIXELS; sourceX++) {
              const sourceOffset =
                (sourceY * GBA_METATILE_PIXELS + sourceX) * 4;

              // Mesma inversao vertical das texturas de mapa.
              const destinationY =
                (map.borderHeight - 1 - tileY) * GBA_METATILE_PIXELS +
                GBA_METATILE_PIXELS - 1 - sourceY;

              const destinationOffset =
                (destinationY * blockWidth +
                  tileX * GBA_METATILE_PIXELS + sourceX) * 4;

              // Desenho completo (as duas camadas): nas bordas de mata do
              // FRLG parte da arvore fica na camada de cima.
              for (let channel = 0; channel < 4; channel++) {
                pixels[destinationOffset + channel] =
                  graphics.pixels[sourceOffset + channel];
              }
            }
          }
        }
      }

      if (painted && cutout && groundTile) {
        const colors =
          tileColors(groundTile);

        for (let tileY = 0; tileY < map.borderHeight; tileY++) {
          for (let tileX = 0; tileX < map.borderWidth; tileX++) {
            cutoutTile(
              pixels,
              blockWidth,
              tileX * GBA_METATILE_PIXELS,
              tileY * GBA_METATILE_PIXELS,
              colors,
            );
          }
        }

        // Tile de chao: mesma inversao vertical das texturas de mapa.
        const flipped =
          new Uint8ClampedArray(groundTile.length);

        for (let row = 0; row < GBA_METATILE_PIXELS; row++) {
          flipped.set(
            groundTile.subarray(
              row * GBA_METATILE_PIXELS * 4,
              (row + 1) * GBA_METATILE_PIXELS * 4,
            ),
            (GBA_METATILE_PIXELS - 1 - row) * GBA_METATILE_PIXELS * 4,
          );
        }

        const ground =
          this.createMapTexture(
            flipped,
            GBA_METATILE_PIXELS,
            GBA_METATILE_PIXELS,
          );

        ground.wrapS = THREE.RepeatWrapping;
        ground.wrapT = THREE.RepeatWrapping;
        ground.needsUpdate = true;

        this.groundTileTextures.get(key)?.dispose();
        this.groundTileTextures.set(key, ground);
      }

      if (painted) {
        texture =
          this.createMapTexture(
            pixels,
            blockWidth,
            blockHeight,
          );

        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.needsUpdate = true;
      }
    }

    if (texture) {
      this.borderTextures.set(key, texture);

      // O padding foi montado antes deste mapa existir: refaz.
      this.paddingDirty = true;
    }
  }

  /**
   * Cartao das arvores da borda com o mesmo corte das matas do mapa (ver
   * PaddingBuilder.findBorderCardShape). O desenho vem da textura dos
   * modelos do mapa (o mesmo recorte do chao das arvores de dentro); bloco
   * que nao aparece como objeto no mapa usa a textura da borda.
   */
  private buildBorderCards(
    map: MapDefinition,
    metatileIds: Uint16Array,
    kinds: Uint8Array,
    modelPixel: (px: number, py: number) => number,
    shapes: readonly StackShape[],
    // Chao debaixo de um bloco de objeto do mapa (o mesmo da textura de
    // chao debaixo das matas), 16x16 RGBA de cima para baixo.
    groundUnder: (cell: number) => Uint8ClampedArray | undefined,
    // Arvores reconstruidas do mapa: o cartao da borda usa o mesmo desenho
    // limpo (uma arvore inteira por periodo).
    treeSprites?: TreeAtlas['sprites'],
  ): void {
    const key =
      this.createMapKey(map.mapGroup, map.mapNumber);

    if (
      this.borderCards.has(key) ||
      !(this.paddingRaised.get(key) ?? false)
    ) {
      return;
    }

    const borderIds =
      this.readBorderMetatileIds(map);

    const borderWidth = Math.max(1, map.borderWidth);
    const borderHeight = Math.max(1, map.borderHeight);

    if (borderIds.length < borderWidth * borderHeight) {
      return;
    }

    // Uma celula do mapa com cada bloco da borda, como objeto em pe.
    const cellOf = new Map<number, number>();

    for (let index = 0; index < metatileIds.length; index++) {
      const id = metatileIds[index];
      const kind = kinds[index];

      if (kind === CELL_PROP && !cellOf.has(id)) {
        cellOf.set(id, index);
      }
    }

    for (let index = 0; index < metatileIds.length; index++) {
      const id = metatileIds[index];

      if (kinds[index] === CELL_PROP_TOP && !cellOf.has(id)) {
        cellOf.set(id, index);
      }
    }

    const fallback =
      this.borderTextures.get(key)?.image.data as Uint8Array | undefined;

    const patternHeight = borderHeight * GBA_METATILE_PIXELS;
    const patternWidth = borderWidth * GBA_METATILE_PIXELS;

    const artAt = (px: number, py: number): number => {
      const tileX = px >> 4;
      const tileY = py >> 4;
      const cell = cellOf.get(borderIds[tileY * borderWidth + tileX]);

      if (cell !== undefined) {
        const x = cell % map.width;
        const y = (cell - x) / map.width;

        return modelPixel(x * 16 + (px & 15), y * 16 + (py & 15));
      }

      if (!fallback) {
        return 0;
      }

      const offset =
        ((patternHeight - 1 - py) * patternWidth + px) * 4;

      return fallback[offset + 3] >= 128
        ? ((fallback[offset] << 24) |
            (fallback[offset + 1] << 16) |
            (fallback[offset + 2] << 8) |
            0xff) >>> 0
        : 0;
    };

    const spriteCard =
      FLAT_TERRAIN
        ? bakeSpriteBorderCard(treeSprites ?? new Map(), borderIds, borderWidth, borderHeight, (px, py) => artAt(px, py))
        : undefined;

    const shape =
      spriteCard
        ? { linePx: 0, spanPx: 0, offsets: new Uint8Array(0) }
        : findBorderCardShape(
            shapes,
            (x, y) => metatileIds[y * map.width + x],
            borderIds,
            borderWidth,
            borderHeight,
          );

    if (!shape) {
      return;
    }


    // Chao do padding debaixo dessas arvores: o mesmo chao que o mapa poe
    // debaixo da mata (o tile de chao "mais comum" do mapa pode ser o
    // calcamento da cidade). Vale o mais frequente debaixo dos blocos da
    // borda; tile com faixa (beira de caminho, sombra) repetido vira
    // listras, entao fica so a cor dominante dele.
    // So as arvores rente a borda do mapa: sao elas que continuam no
    // padding (as do meio da cidade podem estar no calcamento).
    const borderSet = new Set(borderIds);
    const groundVotes = new Map<Uint8ClampedArray, number>();

    for (let index = 0; index < metatileIds.length; index++) {
      const x = index % map.width;
      const y = (index - x) / map.width;

      if (
        kinds[index] !== CELL_PROP ||
        !borderSet.has(metatileIds[index]) ||
        (x >= 2 && y >= 2 && x < map.width - 2 && y < map.height - 2)
      ) {
        continue;
      }

      const ground = groundUnder(index);

      if (ground) {
        groundVotes.set(ground, (groundVotes.get(ground) ?? 0) + 1);
      }
    }

    const ground =
      [...groundVotes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

    if (ground) {
      const colorCounts = new Map<number, number>();
      let opaque = 0;

      for (let offset = 0; offset < ground.length; offset += 4) {
        if (ground[offset + 3] < 128) {
          continue;
        }

        const color =
          (ground[offset] << 16) | (ground[offset + 1] << 8) | ground[offset + 2];

        colorCounts.set(color, (colorCounts.get(color) ?? 0) + 1);
        opaque++;
      }

      const [dominant, count] =
        [...colorCounts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];

      const flipped =
        new Uint8ClampedArray(ground.length);

      if (opaque > 0 && count / opaque >= 0.75) {
        for (let row = 0; row < GBA_METATILE_PIXELS; row++) {
          flipped.set(
            ground.subarray(
              row * GBA_METATILE_PIXELS * 4,
              (row + 1) * GBA_METATILE_PIXELS * 4,
            ),
            (GBA_METATILE_PIXELS - 1 - row) * GBA_METATILE_PIXELS * 4,
          );
        }
      } else {
        for (let offset = 0; offset < flipped.length; offset += 4) {
          flipped[offset] = (dominant >> 16) & 0xff;
          flipped[offset + 1] = (dominant >> 8) & 0xff;
          flipped[offset + 2] = dominant & 0xff;
          flipped[offset + 3] = 0xff;
        }
      }

      const floor =
        this.createMapTexture(flipped, GBA_METATILE_PIXELS, GBA_METATILE_PIXELS);

      floor.wrapS = THREE.RepeatWrapping;
      floor.wrapT = THREE.RepeatWrapping;
      floor.needsUpdate = true;

      this.groundTileTextures.get(key)?.dispose();
      this.groundTileTextures.set(key, floor);
    }

    const baked =
      spriteCard ?? { ...bakeBorderCard(shape, borderWidth, artAt), linePx: shape.linePx, spanPx: shape.spanPx };

    const texture =
      this.createMapTexture(baked.pixels, baked.width, baked.height);

    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;

    this.borderCards.set(key, {
      texture,
      layout: {
        linePx: baked.linePx,
        spanPx: baked.spanPx,
        heightPx: baked.height,
      },
    });

    this.paddingDirty = true;
  }

  private disposeWorldBorder(): void {
    for (
      const mesh of this.worldBorderMeshes
    ) {
      this.root.remove(mesh);

      // A textura fica: e compartilhada pelo cache de bordas.
      (mesh.material as THREE.Material).dispose();
      mesh.geometry.dispose();
    }

    this.worldBorderMeshes.length = 0;
    this.paddingCardMeshes.length = 0;
  }

  /**
   * Aponta a animacao de tiles para o mapa ativo. So um mapa anima por vez:
   * registrar o mundo inteiro foi o que derrubou a versao anterior.
   */
  private syncTileAnimation(
    mapKey: string,
    activeMap: MapDefinition | null,
  ): void {
    if (!activeMap) {
      this.tileAnimator.clear();

      return;
    }

    const visual =
      this.mapVisuals.get(
        mapKey,
      );

    if (!visual) {
      // O visual ainda esta na fila; na proxima passagem ele existe.
      return;
    }

    const textures = [
      visual.baseTexture,
      visual.overlayTexture,
      visual.modelTexture,
    ];

    const targets: AnimatedTarget[] = [];

    visual.animation.forEach((layer, index) => {
      const texture = textures[index];

      if (texture) {
        targets.push({ texture, ...layer });
      }
    });

    targets.push(...visual.modelTargets);

    this.tileAnimator.setActiveMap(
      mapKey,
      activeMap,
      targets,
    );
  }

  /**
   * NPCs e demais entidades do overworld (caminhao do Emerald, itens,
   * Pokemon de overworld), com o sprite real do ROM.
   */
  private updateEntities(
    state: GameState,
  ): void {
    const now =
      performance.now();

    const seen =
      new Set<number>();

    for (
      const object of state.objects
    ) {
      // O jogador tem visual proprio (updatePlayer) e a camera presa nele.
      if (object.isPlayer) {
        continue;
      }

      // So entidades do mapa onde o jogador esta: as coordenadas sao
      // relativas a ele.
      if (
        object.mapGroup !== state.map.mapGroup ||
        object.mapNumber !== state.map.mapNumber
      ) {
        continue;
      }

      const target =
        this.getEntityWorldPosition(
          state,
          object.x,
          object.y,
        );

      if (!target) {
        continue;
      }

      seen.add(object.id);

      let visual =
        this.entityVisuals.get(object.id) ?? null;

      visual =
        this.updateSpriteVisual(
          visual,
          object.graphicsId ?? 0,
          (object.direction as Direction | undefined) ?? 'DOWN',
          target.x,
          target.z,
          now,
          this.readEntityMotion(state, object),
        );

      if (visual) {
        this.entityVisuals.set(object.id, visual);
        visual.mesh.visible = !visual.hidden;
      }
    }

    for (
      const [id, visual] of this.entityVisuals
    ) {
      if (!seen.has(id)) {
        visual.mesh.visible = false;
      }
    }

    // Sprites EM PE (plano vertical voltado para o sul, onde fica a
    // camera), esticados na vertical para aparecerem na proporcao do GBA.
    // Antes eles encaravam a camera e, inclinados para tras, a cabeca
    // atravessava o que estivesse no tile de tras (cartoes, paredes).
    const upright =
      this.getUprightSpriteScale();

    const sprites =
      [...this.entityVisuals.values()];

    if (this.playerVisual) {
      sprites.push(this.playerVisual);
    }

    for (const visual of sprites) {
      visual.mesh.quaternion.identity();
      visual.mesh.scale.set(1, upright, 1);
    }

    this.updatePropScale(upright);

    this.updateFieldSprites(state, upright);
  }

  /**
   * Efeitos de campo: todo sprite do jogo que nao e personagem - grama alta
   * e baixa mexendo, respingos e ondas na agua rasa e nas pocas, prancha do
   * surf, sombra do pulo, ! sobre a cabeca, passaro do Fly. A imagem vem da
   * VRAM (o quadro que o GBA esta mostrando) e a posicao do proprio sprite.
   *
   * Efeito que encosta num personagem fica preso a ele (na frente ou atras,
   * pela ordem de desenho do GBA; o que sobe na tela vira altura). O resto
   * fica no chao, onde o jogo o pos. Sprites que o jogo move pela TELA so
   * entram montados num personagem (o passaro carregando o jogador).
   */
  private updateFieldSprites(
    state: GameState,
    upright: number,
  ): void {
    const seen =
      new Set<number>();

    const anchors: Array<{ raw: RawSprite; visual: EntityVisual }> = [];
    const objectSprites = new Set<number>();
    const objectTiles = new Set<number>();
    let playerAnchor: { raw: RawSprite; visual: EntityVisual } | null = null;

    for (const object of state.objects) {
      if (object.spriteId === undefined) {
        continue;
      }

      objectSprites.add(object.spriteId);

      const raw = this.liveSprites.readRaw(object.spriteId);

      if (!raw) {
        continue;
      }

      // Reflexo na agua: copia do sprite com os mesmos tiles.
      objectTiles.add(raw.tileNum);

      const visual =
        object.isPlayer
          ? this.playerVisual
          : this.entityVisuals.get(object.id);

      if (!visual || !visual.mesh.visible) {
        continue;
      }

      anchors.push({ raw, visual });

      if (object.isPlayer) {
        playerAnchor = anchors[anchors.length - 1];
      }
    }

    // Fora do overworld (batalha, menus) a VRAM de objetos e de outra tela.
    const sprites =
      playerAnchor && this.tileAnimator.isShowingMap()
        ? this.liveSprites.readAll()
        : [];

    for (const raw of sprites) {
      if (
        raw.invisible ||
        objectSprites.has(raw.id) ||
        objectTiles.has(raw.tileNum)
      ) {
        continue;
      }

      let anchor: { raw: RawSprite; visual: EntityVisual } | null = null;
      let best = Number.POSITIVE_INFINITY;

      for (const candidate of anchors) {
        const other = candidate.raw;
        const dx = Math.abs(other.centerX - raw.centerX);
        const dy = Math.abs(other.centerY - raw.centerY);

        if (
          other.coordOffset !== raw.coordOffset ||
          dx * 2 >= other.width + raw.width ||
          dy * 2 >= other.height + raw.height ||
          dx + dy >= best
        ) {
          continue;
        }

        anchor = candidate;
        best = dx + dy;
      }

      const reference = anchor ?? playerAnchor;

      if (!reference || reference.raw.coordOffset !== raw.coordOffset) {
        continue;
      }

      const frame =
        this.liveSprites.frameFromVram(raw);

      if (!frame) {
        continue;
      }

      const onTop =
        raw.priority < reference.raw.priority ||
        (raw.priority === reference.raw.priority &&
          raw.subpriority < reference.raw.subpriority);

      const base = reference.visual.mesh.position;
      const bottom = raw.centerY + raw.height / 2;
      const referenceBottom = reference.raw.centerY + reference.raw.height / 2;
      const x = base.x + (raw.centerX - reference.raw.centerX) / PIXELS_PER_TILE;
      const nudge = onTop ? FIELD_FRONT : -FIELD_BEHIND;

      let y: number;
      let z: number;

      if (anchor) {
        z = base.z + nudge;
        y = base.y + Math.max(0, referenceBottom - bottom) / PIXELS_PER_TILE * upright;
      } else {
        // No chao, onde o jogo o pos (a linha de baixo do sprite e a borda
        // de baixo do tile, como a dos personagens).
        z =
          base.z +
          (bottom - raw.y2 - (referenceBottom - reference.raw.y2)) / PIXELS_PER_TILE +
          nudge;

        y = this.groundHeightAt(x, z) + Math.max(0, -raw.y2) / PIXELS_PER_TILE * upright;
      }

      let mesh = this.fieldMeshes.get(raw.id);

      if (!mesh) {
        mesh =
          new THREE.Mesh(
            this.getSpriteGeometry(frame),
            new THREE.MeshBasicMaterial({
              transparent: true,
              alphaTest: 0.5,
              side: THREE.DoubleSide,
            }),
          );

        mesh.renderOrder = ORDER_SPRITES;
        this.root.add(mesh);
        this.fieldMeshes.set(raw.id, mesh);
      }

      mesh.geometry = this.getSpriteGeometry(frame);
      (mesh.material as THREE.MeshBasicMaterial).map = this.getFieldTexture(frame);
      mesh.position.set(x, y, z);
      mesh.scale.set(1, upright, 1);
      mesh.visible = true;
      seen.add(raw.id);
    }

    for (const [id, mesh] of this.fieldMeshes) {
      if (!seen.has(id)) {
        mesh.visible = false;
      }
    }
  }

  private getFieldTexture(
    frame: SpriteFrame,
  ): THREE.DataTexture {
    const cached =
      this.fieldTextures.get(frame.key);

    if (cached) {
      return cached;
    }

    // Cada quadro de animacao e cada passo de fade da paleta e uma imagem
    // nova: esvazia de tempos em tempos (os materiais pegam de novo).
    if (this.fieldTextures.size >= MAX_FIELD_TEXTURES) {
      for (const texture of this.fieldTextures.values()) {
        texture.dispose();
      }

      this.fieldTextures.clear();
    }

    const texture =
      new THREE.DataTexture(
        frame.rgba,
        frame.width,
        frame.height,
        THREE.RGBAFormat,
        THREE.UnsignedByteType,
      );

    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;

    this.fieldTextures.set(frame.key, texture);

    return texture;
  }

  /**
   * Sprite vivo + tile de origem de uma entidade, ou null quando nao da
   * para ler (o visual cai no movimento estimado antigo).
   */
  private readEntityMotion(
    state: GameState,
    object: GameState['objects'][number],
  ): EntityMotion | null {
    if (
      object.spriteId === undefined ||
      object.previousX === undefined ||
      object.previousY === undefined
    ) {
      return null;
    }

    const live =
      this.liveSprites.read(
        object.spriteId,
        object.graphicsId ?? 0,
      );

    if (!live) {
      return null;
    }

    const previous =
      this.getEntityWorldPosition(
        state,
        object.previousX,
        object.previousY,
      );

    if (!previous) {
      return null;
    }

    return {
      live,
      previousX: previous.x,
      previousZ: previous.z,
    };
  }

  /**
   * Posicao exata pelo sprite vivo, passo a passo como no GBA.
   *
   * Parado (origem == destino): o sprite esta no centro do tile; acerta a
   * calibracao e mostra o tile. Andando: sprite / 16 + calibracao, preso
   * entre a origem e o destino do passo. Se a trava agir de verdade (o
   * jogo rebaseou as coordenadas ao cruzar uma conexao), recalibra a
   * partir do que esta na tela, para nao dar salto.
   */
  private applyLiveMotion(
    visual: EntityVisual,
    motion: EntityMotion,
    targetX: number,
    targetZ: number,
    now: number,
  ): void {
    const spriteX =
      motion.live.x / PIXELS_PER_TILE;

    const spriteZ =
      motion.live.y / PIXELS_PER_TILE;

    if (
      motion.live.x !== visual.lastSpriteX ||
      motion.live.y !== visual.lastSpriteY
    ) {
      visual.stillSince = now;
      visual.lastSpriteX = motion.live.x;
      visual.lastSpriteY = motion.live.y;
    }

    // Parado: origem == destino, ou o sprite nao se mexe ha alguns
    // quadros. O segundo caso existe porque a origem nem sempre e
    // atualizada ao parar (save carregado no meio de um passo, visto na
    // Perfect Fire Red: origem 18,13 e destino 19,13 com o jogador parado).
    const atRest =
      (Math.abs(motion.previousX - targetX) < 1e-6 &&
        Math.abs(motion.previousZ - targetZ) < 1e-6) ||
      now - visual.stillSince >= LIVE_STILL_MS;

    if (atRest) {
      visual.calibX = targetX - spriteX;
      visual.calibZ = targetZ - spriteZ;
      visual.calibrated = true;
      visual.displayX = targetX;
      visual.displayZ = targetZ;

      return;
    }

    // Passo longo demais para ser caminhada (warp com origem antiga):
    // vai direto.
    if (
      Math.abs(motion.previousX - targetX) + Math.abs(motion.previousZ - targetZ) >
      ENTITY_SNAP_DISTANCE
    ) {
      visual.displayX = targetX;
      visual.displayZ = targetZ;

      return;
    }

    if (!visual.calibrated) {
      // Primeiro quadro ja andando: assume a origem como ponto de partida.
      visual.calibX = motion.previousX - spriteX;
      visual.calibZ = motion.previousZ - spriteZ;
      visual.calibrated = true;
    }

    const rawX = spriteX + visual.calibX;
    const rawZ = spriteZ + visual.calibZ;

    const minX = Math.min(motion.previousX, targetX);
    const maxX = Math.max(motion.previousX, targetX);
    const minZ = Math.min(motion.previousZ, targetZ);
    const maxZ = Math.max(motion.previousZ, targetZ);

    const clampedX = Math.min(maxX, Math.max(minX, rawX));
    const clampedZ = Math.min(maxZ, Math.max(minZ, rawZ));

    if (
      Math.abs(clampedX - rawX) > LIVE_RECALIBRATE_DISTANCE ||
      Math.abs(clampedZ - rawZ) > LIVE_RECALIBRATE_DISTANCE
    ) {
      // Mantem o que esta na tela e reancora o sprite nele.
      const keepX = Math.min(maxX, Math.max(minX, visual.displayX));
      const keepZ = Math.min(maxZ, Math.max(minZ, visual.displayZ));

      visual.calibX = keepX - spriteX;
      visual.calibZ = keepZ - spriteZ;
      visual.displayX = keepX;
      visual.displayZ = keepZ;

      return;
    }

    visual.displayX = clampedX;
    visual.displayZ = clampedZ;
  }

  /**
   * Cria ou atualiza o visual de uma entidade: quadro do sprite, posicao
   * e animacao. Com `motion` (sprite vivo do jogo) tudo vem do GBA; sem
   * ele, posicao suavizada e caminhada pelo relogio. Devolve null se o
   * sprite nao puder ser resolvido (o chamador decide o fallback).
   */
  private updateSpriteVisual(
    visual: EntityVisual | null,
    graphicsId: number,
    direction: Direction,
    targetX: number,
    targetZ: number,
    now: number,
    motion: EntityMotion | null = null,
  ): EntityVisual | null {
    // ---- posicao ----
    if (visual && motion) {
      visual.targetX = targetX;
      visual.targetZ = targetZ;

      this.applyLiveMotion(visual, motion, targetX, targetZ, now);
    } else if (visual) {
      // O tile pulou mais de um passo de uma vez (warp, porta, troca de
      // mapa): vai direto em vez de deslizar ate la.
      const jumped =
        Math.hypot(targetX - visual.targetX, targetZ - visual.targetZ) > 1.5;

      visual.targetX = targetX;
      visual.targetZ = targetZ;

      const dx = targetX - visual.displayX;
      const dz = targetZ - visual.displayZ;
      const distance = Math.hypot(dx, dz);

      if (
        !SMOOTH_ENTITY_MOVEMENT ||
        jumped ||
        distance > ENTITY_SNAP_DISTANCE
      ) {
        visual.displayX = targetX;
        visual.displayZ = targetZ;
      } else if (distance > 0) {
        // Velocidade de caminhada; se ficar para tras (corrida, bike),
        // acelera proporcionalmente para nunca acumular atraso.
        const step =
          (WALK_TILES_PER_SECOND * Math.max(1, distance) *
            this.frameDeltaMs) / 1000;

        if (step >= distance) {
          visual.displayX = targetX;
          visual.displayZ = targetZ;
        } else {
          visual.displayX += (dx / distance) * step;
          visual.displayZ += (dz / distance) * step;
        }
      }
    }

    const displayX = visual ? visual.displayX : targetX;
    const displayZ = visual ? visual.displayZ : targetZ;

    const moving =
      Math.hypot(targetX - displayX, targetZ - displayZ) >
      ENTITY_MOVING_EPSILON;

    if (visual && moving && !visual.moving) {
      visual.walkStartedAt = now;
    }

    // ---- quadro ----
    // O do jogo quando ha sprite vivo (corrida, bike, pulo no passo
    // certo); senao, o estimado pela direcao e pelo relogio.
    const frame =
      motion?.live.frame ??
      this.overworldSprites.getFrame(
        graphicsId,
        direction,
        moving,
        visual ? now - visual.walkStartedAt : 0,
      );

    if (!frame) {
      return visual;
    }

    const texture =
      this.getSpriteTexture(frame);

    const geometryKey =
      frame.width + 'x' + frame.height;

    if (!visual) {
      const material =
        new THREE.MeshBasicMaterial({
          map: texture,
          transparent: true,
          // Recorte por pixel: borda nitida e profundidade correta entre
          // sprites sobrepostos.
          alphaTest: 0.5,
          side: THREE.DoubleSide,
        });

      const mesh =
        new THREE.Mesh(
          this.getSpriteGeometry(frame),
          material,
        );

      // Depois do chao e dos objetos em pe, antes das estruturas (ver
      // ORDER_STRUCTURES e o raio-x).
      mesh.renderOrder = ORDER_SPRITES;

      this.root.add(mesh);

      visual = {
        mesh,
        frameKey: frame.key,
        geometryKey,
        displayX: targetX,
        displayZ: targetZ,
        targetX,
        targetZ,
        moving: false,
        walkStartedAt: now,
        calibX: 0,
        calibZ: 0,
        calibrated: false,
        lastSpriteX: Number.NaN,
        lastSpriteY: Number.NaN,
        stillSince: now,
        hidden: false,
      };

      if (motion) {
        this.applyLiveMotion(visual, motion, targetX, targetZ, now);
      }
    } else {
      if (visual.frameKey !== frame.key) {
        (visual.mesh.material as THREE.MeshBasicMaterial).map = texture;
        visual.frameKey = frame.key;
      }

      // Bike e surf trocam o tamanho do sprite.
      if (visual.geometryKey !== geometryKey) {
        visual.mesh.geometry = this.getSpriteGeometry(frame);
        visual.geometryKey = geometryKey;
      }
    }

    visual.moving = moving;

    if (!motion) {
      // Sem sprite vivo a calibracao antiga nao vale mais.
      visual.calibrated = false;
    }

    // Pes no chao, no centro do tile; acima dele so durante um pulo. Na
    // agua (surf) o chao e a superficie, abaixo da terra.
    visual.mesh.position.set(
      visual.displayX,
      this.groundHeightAt(visual.displayX, visual.displayZ) +
        (motion?.live.lift ?? 0) / PIXELS_PER_TILE,
      visual.displayZ,
    );

    visual.hidden = motion?.live.invisible ?? false;

    return visual;
  }

  private getSpriteTexture(
    frame: SpriteFrame,
  ): THREE.DataTexture {
    const cached =
      this.spriteTextures.get(frame.key);

    if (cached) {
      return cached;
    }

    const texture =
      new THREE.DataTexture(
        frame.rgba,
        frame.width,
        frame.height,
        THREE.RGBAFormat,
        THREE.UnsignedByteType,
      );

    // Mesmos parametros das texturas de mapa.
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;

    this.spriteTextures.set(frame.key, texture);

    return texture;
  }

  private getSpriteGeometry(
    frame: SpriteFrame,
  ): THREE.PlaneGeometry {
    const key =
      frame.width + 'x' + frame.height;

    const cached =
      this.spriteGeometries.get(key);

    if (cached) {
      return cached;
    }

    const width =
      frame.width / PIXELS_PER_TILE;

    const height =
      frame.height / PIXELS_PER_TILE;

    const geometry =
      new THREE.PlaneGeometry(width, height);

    // Origem na borda de baixo: os pes ficam no ponto de apoio e o sprite
    // inclina em volta deles ao encarar a camera.
    geometry.translate(0, height / 2, 0);

    this.spriteGeometries.set(key, geometry);

    return geometry;
  }

  private getEntityWorldPosition(
    state: GameState,
    tileX: number,
    tileY: number,
  ): { x: number; z: number } | null {
    const position =
      this.mapWorld.getWorldPosition(
        state.map.mapGroup,
        state.map.mapNumber,
      );

    if (!position) {
      return null;
    }

    return {
      x: position.x + tileX + 0.5,
      z: position.y + tileY + 0.5,
    };
  }

  /**
   * Poe na fila os mapas do mundo a ate MAP_LOAD_DISTANCE blocos do
   * jogador, os mais perto primeiro. Os de longe sao montados quando o
   * jogador chega perto.
   */
  private queueNearbyMaps(
    state: GameState,
  ): void {
    const origin =
      this.mapWorld.getWorldPosition(
        state.map.mapGroup,
        state.map.mapNumber,
      );

    if (!origin) {
      return;
    }

    const px = origin.x + state.player.x;
    const pz = origin.y + state.player.y;
    const candidates: Array<[number, MapDefinition]> = [];

    for (const map of this.mapWorld.getPositionedMaps()) {
      const position = this.mapWorld.getWorldPosition(map.mapGroup, map.mapNumber);

      if (!position) {
        continue;
      }

      const dx = Math.max(position.x - px, 0, px - (position.x + map.width));
      const dz = Math.max(position.y - pz, 0, pz - (position.y + map.height));
      const distance = Math.max(dx, dz);

      if (distance <= MAP_LOAD_DISTANCE) {
        candidates.push([distance, map]);
      }
    }

    candidates.sort((a, b) => a[0] - b[0]);

    for (const [, map] of candidates) {
      this.queueMapBuild(map);
    }
  }

  private nearbyCheckFrame = 0;

  private queueMapBuild(
    map: MapDefinition,
  ): void {
    const key =
      this.createMapKey(
        map.mapGroup,
        map.mapNumber,
      );

    if (
      this.mapVisuals.has(
        key,
      )
    ) {
      return;
    }

    if (
      this.queuedMaps.has(
        key,
      ) ||
      this.pendingMapKeys.has(key)
    ) {
      return;
    }

    this.queuedMaps.add(
      key,
    );

    this.buildQueue.push(
      map,
    );
  }

  /**
   * Monta um mapa: a parte leve aqui, a pesada (MapCompute) no worker; o
   * resultado volta em onMapWorkerMessage. Sem worker, tudo aqui mesmo.
   */
  private startMapBuild(
    map: MapDefinition,
  ): void {
    const prepared =
      this.prepareMapBuild(map);

    if (!prepared) {
      return;
    }

    const input =
      this.mapComputeInput(map, prepared);

    const worker =
      this.getMapWorker();

    if (!worker) {
      this.buildMapVisual(map, prepared, computeMap(input));

      return;
    }

    const id = ++this.mapJobId;
    const key = this.createMapKey(map.mapGroup, map.mapNumber);

    this.pendingMapJobs.set(id, { map, prepared, input });
    this.pendingMapKeys.add(key);
    worker.postMessage({ id, kind: 'map', input });
  }

  private getMapWorker(): Worker | null {
    if (this.mapWorker !== undefined) {
      return this.mapWorker;
    }

    try {
      this.mapWorker =
        new Worker(new URL('./MapWorker.ts', import.meta.url), { type: 'module' });

      this.mapWorker.onmessage = (event) => this.onMapWorkerMessage(event.data);
      this.mapWorker.onerror = (event) => {
        console.warn('[mapas] worker falhou; montando na thread principal:', event.message);
        this.failMapWorker();
      };
    } catch (error) {
      console.warn('[mapas] sem worker; montando na thread principal:', error);
      this.mapWorker = null;
    }

    return this.mapWorker;
  }

  // Worker quebrado: termina os pendentes aqui e segue sem ele.
  private failMapWorker(): void {
    this.mapWorker?.terminate();
    this.mapWorker = null;

    const jobs = [...this.pendingMapJobs.values()];

    // Padding pedido ao worker: refeito aqui no proximo frame.
    if (this.pendingPaddingJobs.size > 0) {
      this.pendingPaddingJobs.clear();
      this.paddingDirty = true;
    }

    this.pendingMapJobs.clear();
    this.pendingMapKeys.clear();

    for (const job of jobs) {
      this.finishMapJob(job.map, job.prepared, computeMap(job.input));
    }
  }

  private onMapWorkerMessage(
    message: { id: number; result?: MapComputeResult; error?: string },
  ): void {
    const padding = this.pendingPaddingJobs.get(message.id);

    if (padding) {
      this.pendingPaddingJobs.delete(message.id);

      if (message.result) {
        padding(message.result as unknown as { meshes: PaddingMeshData[]; relief?: WorldRelief });
      } else {
        console.warn('[mapas] erro no padding do worker:', message.error);
      }

      return;
    }

    const job = this.pendingMapJobs.get(message.id);

    if (!job) {
      return;
    }

    this.pendingMapJobs.delete(message.id);
    this.pendingMapKeys.delete(this.createMapKey(job.map.mapGroup, job.map.mapNumber));

    let result = message.result;

    if (!result) {
      console.warn('[mapas] erro no worker; montando na thread principal:', message.error);
      result = computeMap(job.input);
    }

    this.finishMapJob(job.map, job.prepared, result);
  }

  private finishMapJob(
    map: MapDefinition,
    prepared: PreparedMap,
    result: MapComputeResult,
  ): void {
    if (this.mapVisuals.has(this.createMapKey(map.mapGroup, map.mapNumber))) {
      return;
    }

    try {
      this.buildMapVisual(map, prepared, result);
    } catch (error) {
      console.error('Failed to build map visual.', { key: this.createMapKey(map.mapGroup, map.mapNumber), error });
    }
  }

  private mapWorker: Worker | null | undefined;

  private mapJobId = 0;

  private latestPaddingJob = 0;

  private readonly pendingPaddingJobs =
    new Map<number, (result: { meshes: PaddingMeshData[]; relief?: WorldRelief }) => void>();

  private readonly pendingMapJobs =
    new Map<number, { map: MapDefinition; prepared: PreparedMap; input: MapComputeInput }>();

  private readonly pendingMapKeys =
    new Set<string>();

  private processMapBuildQueue():
    void {
    // No maximo 2 mapas no worker de cada vez: o mais perto chega antes.
    if (this.pendingMapKeys.size >= 2) {
      return;
    }

    // Fora do overworld (tela inicial, menus, batalha) so o mapa atual e
    // montado: o resto espera o jogo mostrar o mapa (a tela inicial
    // montava o mundo do save inteiro por tras e ficava lenta).
    if (
      this.activeMapKey &&
      this.mapVisuals.has(this.activeMapKey) &&
      !this.tileAnimator.isShowingMap()
    ) {
      return;
    }

    const map =
      this.buildQueue.shift();

    if (!map) {
      return;
    }

    const key =
      this.createMapKey(
        map.mapGroup,
        map.mapNumber,
      );

    this.queuedMaps.delete(
      key,
    );

    if (
      this.mapVisuals.has(
        key,
      )
    ) {
      return;
    }

    try {
      this.startMapBuild(
        map,
      );
    } catch (error) {
      console.error(
        'Failed to build map visual.',
        {
          key,
          error,
        },
      );
    }
  }

  private syncMapVisualPositions(
    maps: MapDefinition[],
  ): void {
    for (
      const map of maps
    ) {
      const visual =
        this.mapVisuals.get(
          this.createMapKey(
            map.mapGroup,
            map.mapNumber,
          ),
        );

      if (!visual) {
        continue;
      }

      const position =
        this.mapWorld
          .getWorldPosition(
            map.mapGroup,
            map.mapNumber,
          );

      if (!position) {
        continue;
      }

      const centerX =
        position.x +
        map.width / 2;

      const centerZ =
        position.y +
        map.height / 2;

      visual.baseMesh.position.set(
        centerX,
        0,
        centerZ,
      );

      visual.overlayMesh.position.set(
        centerX,
        0.002,
        centerZ,
      );

      visual.voxelGroup?.position.set(
        position.x,
        0,
        position.y,
      );
    }
  }

  private updateWorldVisibility(
    maps: MapDefinition[],
  ): void {
    const positionedKeys =
      new Set<string>();

    for (
      const map of maps
    ) {
      positionedKeys.add(
        this.createMapKey(
          map.mapGroup,
          map.mapNumber,
        ),
      );
    }

    for (
      const [
        key,
        visual,
      ] of this.mapVisuals
    ) {
      const visible =
        positionedKeys.has(
          key,
        );

      visual.baseMesh.visible =
        visible;

      visual.overlayMesh.visible =
        visible;

      if (visual.voxelGroup) {
        visual.voxelGroup.visible =
          visible;
      }

    }
  }

  private applyWorldRelief(
    relief: WorldRelief,
    inputs: readonly { key: string; x: number; z: number }[],
  ): void {
    const columns = relief.gridWidth * MOUNTAIN_STEPS + 1;
    const rows = relief.gridHeight * MOUNTAIN_STEPS + 1;

    for (const input of inputs) {
      const visual = this.mapVisuals.get(input.key);

      for (const mesh of visual?.mountainMeshes ?? []) {
        const attribute = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;

        for (let vertex = 0; vertex < attribute.count; vertex++) {
          const i = Math.round((input.x + attribute.getX(vertex) - relief.originX) * MOUNTAIN_STEPS);
          const j = Math.round((input.z + attribute.getZ(vertex) - relief.originZ) * MOUNTAIN_STEPS);

          if (i >= 0 && j >= 0 && i < columns && j < rows) {
            attribute.setY(vertex, relief.heights[j * columns + i]);
          }
        }

        attribute.needsUpdate = true;
        mesh.geometry.computeBoundingSphere();
        mesh.geometry.computeBoundingBox();
      }
    }
  }

  /**
   * Le os metatiles do bloco de borda do layout, direto do ROM.
   * Devolve lista vazia quando o layout nao tem borda utilizavel - nesse
   * caso o mapa simplesmente nao ganha padding.
   */
  private readBorderMetatileIds(
    map: MapDefinition,
  ): number[] {
    if (
      map.borderAddress === 0 ||
      map.borderWidth <= 0 ||
      map.borderHeight <= 0
    ) {
      return [];
    }

    const count =
      map.borderWidth *
      map.borderHeight;

    const offset =
      map.borderAddress -
      GBA_ROM_BASE_ADDRESS;

    if (
      offset < 0 ||
      offset + count * 2 >
        this.romBytes.length
    ) {
      return [];
    }

    const ids: number[] = [];

    for (
      let index = 0;
      index < count;
      index++
    ) {
      const value =
        this.romBytes[offset + index * 2] |
        (this.romBytes[offset + index * 2 + 1] << 8);

      ids.push(
        value & METATILE_ID_MASK,
      );
    }

    return ids;
  }

  /**
   * Volume 2.5D do mapa (ver VoxelFolding). Duas malhas sobre a MESMA
   * geometria: textura base e camada de cima, como o chao.
   */
  private disposeVoxelGroup(
    visual: MapVisual,
  ): void {
    if (!visual.voxelGroup) {
      return;
    }

    this.root.remove(visual.voxelGroup);

    for (const texture of (visual.voxelGroup.userData.textures ?? []) as THREE.Texture[]) {
      texture.dispose();
    }

    // As malhas da dobra compartilham atributos; dispose em cada
    // geometria e idempotente para os buffers ja liberados.
    visual.voxelGroup.traverse((object) => {
      const mesh = object as THREE.Mesh;

      if (!mesh.isMesh) {
        return;
      }

      mesh.geometry.dispose();

      // Os modelos de construcao tem caixas com um material por face.
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        material.dispose();
      }
    });

    visual.voxelGroup = undefined;
    visual.modelTexture = undefined;
    visual.propMeshes = [];
  }

  /**
   * Malhas do volume, todas com a textura dos MODELOS:
   *   - estruturas 3D (predios, montanhas, paredes): desenhadas depois dos
   *     sprites e marcando o stencil onde ficam na frente - e la que o
   *     jogador tapado aparece em raio-x;
   *   - objetos 2D em pe (arvores, cercas, placas, grama alta, flores):
   *     esticados na vertical como os sprites (propMeshes);
   *   - ledges: faixa baixa, sem esticar.
   */
  private buildVoxelGroup(
    volume: MapVolume,
    propGeometry: FoldGeometryData,
    modelTexture: THREE.DataTexture,
  ): { group: THREE.Group; propMeshes: THREE.Mesh[] } | undefined {
    const group =
      new THREE.Group();

    const structures =
      this.createFoldMesh(volume.structures, modelTexture, ORDER_STRUCTURES, true);

    const props =
      this.createFoldMesh(propGeometry, modelTexture, ORDER_PROPS, false);

    const details =
      this.createFoldMesh(volume.details, modelTexture, ORDER_PROPS, false);

    // Arvores reconstruidas: atlas proprio.
    const atlas = propGeometry.treeAtlas;
    const atlasTexture = atlas
      ? this.createMapTexture(atlas.pixels, atlas.width, atlas.height)
      : undefined;
    const trees =
      atlas && atlasTexture
        ? this.createFoldMesh(atlas.geometry, atlasTexture, ORDER_PROPS, false)
        : null;

    for (const mesh of [structures, props, details, trees]) {
      if (mesh) {
        group.add(mesh);
      }
    }

    if (group.children.length === 0) {
      atlasTexture?.dispose();

      return undefined;
    }

    // Texturas: liberadas junto com o grupo.
    group.userData.textures = atlasTexture ? [modelTexture, atlasTexture] : [modelTexture];

    return {
      group,
      propMeshes: [props, trees].filter((mesh): mesh is THREE.Mesh => !!mesh),
    };
  }

  /** Uma malha de volume sobre a textura dos modelos. */
  private createFoldMesh(
    data: FoldGeometryData,
    texture: THREE.DataTexture,
    renderOrder: number,
    structure: boolean,
  ): THREE.Mesh | null {
    if (data.quadCount === 0) {
      return null;
    }

    const geometry =
      new THREE.BufferGeometry();

    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(data.positions, 3),
    );

    geometry.setAttribute(
      'uv',
      new THREE.BufferAttribute(data.uvs, 2),
    );

    // Sombreamento por face (topo claro, laterais mais escuras).
    geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(shadeToLinear(data.colors), 3),
    );

    geometry.setIndex(
      new THREE.BufferAttribute(data.indices, 1),
    );

    const material =
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        vertexColors: true,
      });

    if (structure) {
      // Pixel em que a estrutura passa no teste de profundidade = ela e a
      // superficie da frente ali (foi desenhada depois de chao, objetos e
      // sprites). O raio-x do jogador so aparece nesses pixels.
      material.stencilWrite = true;
      material.stencilRef = STRUCTURE_STENCIL;
      material.stencilFunc = THREE.AlwaysStencilFunc;
      material.stencilFail = THREE.KeepStencilOp;
      material.stencilZFail = THREE.KeepStencilOp;
      material.stencilZPass = THREE.ReplaceStencilOp;
    }

    const mesh =
      new THREE.Mesh(
        geometry,
        material,
      );

    mesh.renderOrder = renderOrder;

    return mesh;
  }

  /**
   * Parte leve da montagem, na thread principal: le o mapa do ROM e troca
   * as construcoes pelos modelos (THREE). O resto (MapCompute) vai para o
   * worker.
   */
  private prepareMapBuild(
    map: MapDefinition,
  ): PreparedMap | null {
    type MapRenderData =
      NonNullable<
        ReturnType<
          Gen3StateAdapter['getMapRenderData']
        >
      >;

    let renderData:
      MapRenderData | null =
      null;

    // Metatiles do bloco de borda, lidos direto do ROM. Sao u16 em
    // sequencia; os 10 bits baixos identificam o metatile.
    const borderMetatileIds =
      this.readBorderMetatileIds(
        map,
      );

    if (
      !renderData
    ) {
      try {
        renderData =
          this.stateAdapter
            .getMapRenderData(
              map.mapDataAddress,
              map.width,
              map.height,
              map.primaryTilesetAddress,
              map.secondaryTilesetAddress,
              // + os metatiles das extensoes de construcoes (a parte alta
              // da Torre Pokemon, desenhada na Rota 10) e as cercas de
              // referencia do tileset geral.
              [...borderMetatileIds, ...landmarkExtraMetatiles(), ...fenceReferenceMetatiles()],
            );
      } catch (error) {
        console.warn(
          'Static FireRed/LeafGreen map render failed.',
          {
            key:
              this.createMapKey(
                map.mapGroup,
                map.mapNumber,
              ),
            error,
          },
        );
      }
    }

    if (
      !renderData
    ) {
      return null;
    }

    // Construcoes com modelo proprio (ginasio...): saem do chao antes da
    // dobra e voltam como modelo 3D (ver buildings/).
    const substituted =
      substituteBuildings(
        this.stateAdapter.getFamily(),
        map.width,
        map.height,
        renderData.blocks,
        renderData.graphics,
        {
          interior:
            map.mapType === INDOOR_MAP_TYPE ||
            map.mapType === SECRET_BASE_MAP_TYPE,
          // Cercas norte-sul: saem do chao e viram modelo (buildFenceModels).
          // Caverna: pedra/gelo em coluna nao e cerca.
          fences: map.mapType === UNDERGROUND_MAP_TYPE ? false : 'cells',
        },
      );

    const data =
      {
        ...renderData,
        blocks: substituted.blocks as typeof renderData.blocks,
        graphics: substituted.graphics,
      };

    return { renderData, substituted, data };
  }

  /** Entrada do MapCompute (so dados clonaveis). */
  private mapComputeInput(
    map: MapDefinition,
    prepared: PreparedMap,
  ): MapComputeInput {
    const { data, substituted } = prepared;
    const borderIds = this.readBorderMetatileIds(map);
    const used = new Set<number>(borderIds);

    for (const block of data.blocks) {
      if (block) {
        used.add(block.metatileId);
      }
    }

    const graphics = new Map<number, MapComputeGraphics>();

    for (const id of used) {
      const art = data.graphics.get(id);

      if (art) {
        graphics.set(id, {
          behavior: art.behavior,
          pixels: art.pixels,
          basePixels: art.basePixels,
          foregroundPixels: art.foregroundPixels,
          bottomPixels: art.bottomPixels,
          topPixels: art.topPixels,
          topTileIds: art.topTileIds,
        });
      }
    }

    let warps: Array<{ x: number; y: number }> = [];

    try {
      warps = this.mapCatalog
        .readWarps(this.romBytes, map.mapHeaderAddress)
        .map((warp: { x: number; y: number }) => ({ x: warp.x, y: warp.y }));
    } catch (error) {
      console.warn('[voxel] warps ilegiveis; sem predios neste mapa:', error);
    }

    let signs: Array<{ x: number; y: number }> = [];

    try {
      signs = this.mapCatalog.readSigns(this.romBytes, map.mapHeaderAddress);
    } catch (error) {
      console.warn('[voxel] placas ilegiveis:', error);
    }

    return {
      width: map.width,
      height: map.height,
      interior: map.mapType === INDOOR_MAP_TYPE || map.mapType === SECRET_BASE_MAP_TYPE,
      underground: map.mapType === UNDERGROUND_MAP_TYPE,
      rockDoorsAsMountains: this.stateAdapter.getFamily() === 'FRLG',
      primaryCount: primaryTilesetSize(this.stateAdapter.getFamily() ?? undefined),
      flat: FLAT_TERRAIN,
      modelTerrain: MODEL_TERRAIN,
      maxWallRows: VOXEL_MAX_WALL_ROWS,
      flowerFirstTile: FLOWER_FIRST_TILE,
      flowerLastTile: FLOWER_LAST_TILE,
      warps,
      signs,
      borderIds,
      blocks: data.blocks.map((block) =>
        block
          ? {
              metatileId: block.metatileId,
              collision: block.collision,
              elevation: block.elevation,
              solidModel: (block as { solidModel?: boolean }).solidModel,
            }
          : null,
      ),
      graphics,
      footprint: [...(substituted.footprint ?? [])],
      fenceCells: substituted.fenceCells ?? [],
    };
  }

  /** Parte final, na thread principal: texturas e malhas THREE. */
  private buildMapVisual(
    map: MapDefinition,
    prepared: PreparedMap,
    result: MapComputeResult,
  ): void {
    const { renderData, substituted, data } = prepared;

    const textureWidth =
      map.width *
      GBA_METATILE_PIXELS;

    const textureHeight =
      map.height *
      GBA_METATILE_PIXELS;

    const modelTargets: AnimatedTarget[] = [];
    const uprightMeshes: THREE.Mesh[] = [];

    // Volume (ver VoxelFolding / MapCompute), calculado no worker.
    const volume: MapVolume | undefined =
      VOXEL_FOLDING ? result.volume : undefined;

    if (volume && !(map.mapType === INDOOR_MAP_TYPE || map.mapType === SECRET_BASE_MAP_TYPE)) {
      const raisedKey = this.createMapKey(map.mapGroup, map.mapNumber);

      if (this.paddingRaised.get(raisedKey) !== result.borderRaised) {
        this.paddingRaised.set(raisedKey, result.borderRaised);
        this.paddingDirty = true;
      }
    }

    // Tile de chao do mapa (o passavel mais comum longe do volume): vai no
    // chao do padding, debaixo das arvores de borda recortadas.
    let groundTile: Uint8ClampedArray | undefined;

    if (volume && result.groundCell >= 0) {
      const id = data.blocks[result.groundCell]?.metatileId;
      groundTile = id === undefined ? undefined : data.graphics.get(id)?.basePixels;
    }

    this.buildBorderTexture(
      this.createMapKey(map.mapGroup, map.mapNumber),
      map,
      data.graphics,
      groundTile,
    );

    // Sem volume: tudo e chao (o desenho original, plano).
    const kinds =
      volume?.kinds ?? new Uint8Array(map.width * map.height);

    const sources =
      volume?.groundSources ?? new Int32Array(map.width * map.height).fill(-1);

    const composed = {
      groundBase: result.groundBase,
      groundOverlay: result.groundOverlay,
      model: result.model,
    };

    const layers =
      animationLayers(
        map.width,
        map.height,
        kinds,
        sources,
        (index) => data.blocks[index]?.metatileId ?? -1,
      );

    let animation: AnimationLayer[] =
      volume
        ? [layers.groundBase, layers.groundOverlay, layers.model]
        : [layers.groundBase, layers.groundOverlay];

    const baseTexture =
      this.createMapTexture(
        composed.groundBase,
        textureWidth,
        textureHeight,
      );

    const overlayTexture =
      this.createMapTexture(
        composed.groundOverlay,
        textureWidth,
        textureHeight,
      );

    // Chao: terra em 0, agua abaixo com barranco (ver buildGroundGeometry).
    // A margem contra a fresta de 1 pixel entre mapas vizinhos continua:
    // as bordas externas passam um pouco do mapa e repetem o pixel da
    // borda (ClampToEdge).
    const water =
      new Uint8Array(map.width * map.height);

    // Comportamentos (MB_*) da agua deste mapa: bloco com o mesmo
    // comportamento tambem e agua, mesmo sem a elevacao 1 (mar em volta
    // das pedras na rota de Cinnabar da Perfect Fire Red). Os de agua de
    // todo jogo entram sempre (mar fundo das Ilhas Sevii, elevacao 0).
    const waterBehaviors =
      new Set<number>(WATER_BEHAVIORS);

    for (let index = 0; index < water.length; index++) {
      const block = renderData.blocks[index];

      if (block?.elevation === WATER_ELEVATION) {
        water[index] = 1;

        const behavior = renderData.graphics.get(block.metatileId)?.behavior;

        if (behavior !== undefined && behavior !== 0) {
          waterBehaviors.add(behavior);
        }
      }
    }

    for (let index = 0; index < water.length; index++) {
      const block = renderData.blocks[index];
      const behavior =
        block ? renderData.graphics.get(block.metatileId)?.behavior : undefined;

      if (behavior !== undefined && waterBehaviors.has(behavior)) {
        water[index] = 1;
      }
    }

    // Pedras no mar (impassaveis, no meio da agua) ficam na altura da
    // agua: de pe na terra elas viravam blocos de mar levantados.
    markRocksInWater(map.width, map.height, water, (x, y) =>
      (renderData.blocks[y * map.width + x]?.collision ?? 0) !== 0,
    );

    // Terreno plano: a agua fica na altura do chao (sem barrancos).
    if (FLAT_TERRAIN && !MODEL_TERRAIN) {
      water.fill(0);
    }

    // A borda e agua? Compara o comportamento (MB_*) dos metatiles da
    // borda com o da agua do proprio mapa: se a maioria da borda tem um
    // comportamento de agua, o padding afunda junto. (Contar ocorrencias
    // da borda no mapa falhava em Cinnabar: o tile de mar da borda quase
    // nao aparece dentro do mapa.)
    {
      const waterBehaviors =
        new Set<number>(WATER_BEHAVIORS);

      for (let index = 0; index < water.length; index++) {
        // So agua de verdade (elevacao 1), nao as pedras rebaixadas.
        if (renderData.blocks[index]?.elevation === WATER_ELEVATION) {
          const id = renderData.blocks[index]?.metatileId ?? -1;
          const behavior = renderData.graphics.get(id)?.behavior;

          if (behavior !== undefined) {
            waterBehaviors.add(behavior);
          }
        }
      }

      const border =
        this.readBorderMetatileIds(map);

      let wet = 0;

      for (const id of border) {
        const behavior = renderData.graphics.get(id)?.behavior;

        if (behavior !== undefined && waterBehaviors.has(behavior)) {
          wet++;
        }
      }

      const lowered =
        (!FLAT_TERRAIN || MODEL_TERRAIN) && border.length > 0 && wet * 2 >= border.length;

      const key =
        this.createMapKey(map.mapGroup, map.mapNumber);

      if ((this.paddingLowered.get(key) ?? false) !== lowered) {
        this.paddingLowered.set(key, lowered);
        this.paddingDirty = true;
      }
    }

    const groundData =
      buildGroundGeometry(
        map.width,
        map.height,
        (x, y) => water[y * map.width + x] === 1,
        MAP_SEAM_MARGIN,
      );

    const geometry =
      new THREE.BufferGeometry();

    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(groundData.positions, 3),
    );

    geometry.setAttribute(
      'uv',
      new THREE.BufferAttribute(groundData.uvs, 2),
    );

    geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(shadeToLinear(groundData.colors), 3),
    );

    geometry.setIndex(
      new THREE.BufferAttribute(groundData.indices, 1),
    );

    // Centrado no mapa: o resto do codigo posiciona o chao pelo centro.
    geometry.translate(-map.width / 2, 0, -map.height / 2);

    const baseMaterial =
      new THREE.MeshBasicMaterial({
        map:
          baseTexture,

        vertexColors:
          true,

        transparent:
          true,

        depthWrite:
          true,

        side:
          THREE.DoubleSide,
      });

    // A camada de cima do chao agora TESTA profundidade: com volume, sem
    // isso ela era pintada por cima das paredes. polygonOffset evita a
    // briga com o chao (estao a 0.002 de distancia).
    const overlayMaterial =
      new THREE.MeshBasicMaterial({
        map:
          overlayTexture,

        vertexColors:
          true,

        transparent:
          true,

        depthTest:
          true,

        depthWrite:
          false,

        polygonOffset:
          true,

        polygonOffsetFactor:
          -1,

        polygonOffsetUnits:
          -4,

        side:
          THREE.DoubleSide,
      });

    const baseMesh =
      new THREE.Mesh(
        geometry,
        baseMaterial,
      );

    const overlayMesh =
      new THREE.Mesh(
        geometry.clone(),
        overlayMaterial,
      );

    const position =
      this.mapWorld
        .getWorldPosition(
          map.mapGroup,
          map.mapNumber,
        );

    if (!position) {
      geometry.dispose();
      baseTexture.dispose();
      overlayTexture.dispose();
      baseMaterial.dispose();
      overlayMaterial.dispose();
      overlayMesh.geometry.dispose();

      return;
    }

    const centerX =
      position.x +
      map.width / 2;

    const centerZ =
      position.y +
      map.height / 2;

    baseMesh.position.set(
      centerX,
      0,
      centerZ,
    );

    overlayMesh.position.set(
      centerX,
      0.002,
      centerZ,
    );

    overlayMesh.renderOrder =
      2;

    this.root.add(
      baseMesh,
    );

    this.root.add(
      overlayMesh,
    );

    const metatileIds =
      new Uint16Array(
        map.width * map.height,
      );

    for (
      let index = 0;
      index < metatileIds.length;
      index++
    ) {
      metatileIds[index] =
        data.blocks[index]?.metatileId ?? 0;
    }

    let modelTexture =
      volume
        ? this.createMapTexture(composed.model, textureWidth, textureHeight)
        : undefined;

    // Objetos em pe (calculados no worker) e o desenho dos modelos.
    const stackShapes: StackShape[] = result.stackShapes;
    const modelPixel = modelPixelAt(composed.model, map.width, map.height);
    const propGeometry = volume ? result.propGeometry : undefined;

    if (volume) {
      this.buildBorderCards(
        map,
        metatileIds,
        volume.kinds,
        modelPixel,
        stackShapes,
        (cell) => {
          const source = volume.groundSources[cell];
          const id = source >= 0 ? data.blocks[source]?.metatileId : undefined;

          return id === undefined ? undefined : data.graphics.get(id)?.basePixels;
        },
        propGeometry?.treeAtlas?.sprites,
      );
    }

    const voxel =
      volume && modelTexture
        ? this.buildVoxelGroup(
            volume,
            propGeometry ?? mergeFoldGeometries([]),
            modelTexture,
          )
        : undefined;

    if (!voxel && modelTexture) {
      modelTexture.dispose();
      modelTexture = undefined;
      animation = animation.slice(0, 2);
    }

    // Montanhas: modelo 3D com o desenho do mapa de textura (calculado no
    // worker); o padding continua o relevo.
    const mountainGeometry =
      volume ? result.mountainGeometry : undefined;

    {
      const key = this.createMapKey(map.mapGroup, map.mapNumber);
      const mountains = volume?.mountains;

      if (mountains) {
        this.mapMountains.set(key, mountains);
      }

      if ((this.paddingMountain.get(key) ?? false) !== result.borderMountain || mountains) {
        this.paddingMountain.set(key, result.borderMountain);
        this.paddingDirty = true;
      }
    }

    // Cercas: um modelo 3D por familia de cerca, com a textura do desenho
    // (ver FenceKits).
    const fenceModels: THREE.Group[] =
      volume?.fences
        ? buildFenceModels(
            map.width,
            map.height,
            volume.fences,
            volume.kinds,
            fenceLayerArt(
              map.width,
              map.height,
              modelPixel,
              data.blocks,
              data.graphics,
              [...(substituted.fenceCells ?? []), ...(substituted.lampHeads ?? [])],
              renderData.blocks,
              renderData.graphics,
            ),
            modelPixelAt(composed.groundBase, map.width, map.height),
            volume.groundSources,
            (id) => metatileTopSprite(renderData.graphics.get(id)),
            substituted.lampHeads ?? [],
          )
        : [];

    // Plano: o grupo so leva os modelos das construcoes.
    const voxelGroup =
      voxel?.group ??
      (substituted.buildings.length > 0 || mountainGeometry || fenceModels.length > 0
        ? new THREE.Group()
        : undefined);

    const mountainMeshes: THREE.Mesh[] = [];

    if (voxelGroup && mountainGeometry) {
      const base = this.createFoldMesh(mountainGeometry, baseTexture, ORDER_STRUCTURES, true);
      const overlay = this.createFoldMesh(mountainGeometry, overlayTexture, ORDER_STRUCTURES, true);

      for (const mesh of [base, overlay]) {
        if (mesh) {
          mountainMeshes.push(mesh);
        }
      }

      if (base) {
        (base.material as THREE.MeshBasicMaterial).transparent = false;
        (base.material as THREE.MeshBasicMaterial).alphaTest = 0;
        voxelGroup.add(base);
      }

      if (overlay) {
        overlay.position.y = 0.003;
        overlay.renderOrder = ORDER_STRUCTURES + 1;
        voxelGroup.add(overlay);
      }
    }

    for (const model of fenceModels) {
      voxelGroup?.add(model);

      for (const mesh of (model.userData.upright ?? []) as THREE.Mesh[]) {
        uprightMeshes.push(mesh);

        // A textura do desenho vai embora com o mapa (a de referencia, de
        // outro mapa, so e enviada de novo se for usada).
        const map = (mesh.material as THREE.MeshBasicMaterial).map;

        if (map && voxelGroup) {
          (voxelGroup.userData.textures ??= []).push(map);
        }
      }
    }

    if (voxelGroup) {
      voxelGroup.position.set(
        position.x,
        0,
        position.y,
      );

      // Modelos das construcoes, no espaco do mapa (descartados junto).
      // Desenhados como as estruturas da dobra: depois dos sprites e
      // marcando o stencil, para o raio-x mostrar so a parte do jogador
      // tapada pelo predio.
      const doorPlanes: THREE.Mesh[] = [];

      for (const building of substituted.buildings) {
        voxelGroup.add(building.model);

        if (building.model.userData.animated) {
          modelTargets.push(building.model.userData.animated as AnimatedTarget);
        }

        // Cartoes de modelo esticados como os objetos em pe (cercas).
        for (const mesh of (building.model.userData.upright ?? []) as THREE.Mesh[]) {
          uprightMeshes.push(mesh);
        }

        building.model.traverse(object => {
          const mesh = object as THREE.Mesh;

          if (!mesh.isMesh) {
            return;
          }

          if (mesh.userData.door) {
            doorPlanes.push(mesh);
            mesh.renderOrder = ORDER_STRUCTURES;

            return;
          }

          mesh.renderOrder = ORDER_STRUCTURES;

          for (const material of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshBasicMaterial[]) {
            material.stencilWrite = true;
            material.stencilRef = STRUCTURE_STENCIL;
            material.stencilFunc = THREE.AlwaysStencilFunc;
            material.stencilFail = THREE.KeepStencilOp;
            material.stencilZFail = THREE.KeepStencilOp;
            material.stencilZPass = THREE.ReplaceStencilOp;

            if (material.map) {
              (voxelGroup.userData.textures ??= []).push(material.map);
            }
          }
        });
      }

      voxelGroup.userData.doorPlanes = doorPlanes;

      // A entrada (porta e cobertura) usa a escala vertical dos sprites
      // em pe (1/cos da inclinacao da camera), na altura do jogador; o
      // resto do predio fica como esta.
      voxelGroup.userData.buildingModels =
        substituted.buildings
          .map(building => building.model.userData.entrance as THREE.Object3D | undefined)
          .filter(entrance => !!entrance);



      this.root.add(
        voxelGroup,
      );
    }

    const visual:
      MapVisual = {
        baseMesh,
        overlayMesh,
        metatileIds,
        baseTexture,
        overlayTexture,
        geometry,
        water,
        width:
          map.width,
        height:
          map.height,
        voxelGroup,
        modelTexture,
        propMeshes:
          [...(voxel?.propMeshes ?? []), ...uprightMeshes],
        mountainMeshes,
        animation,
        modelTargets,
        mapDataAddress:
          map.mapDataAddress,
      };

    const mapKey =
      this.createMapKey(
        map.mapGroup,
        map.mapNumber,
      );

    this.mapVisuals.set(
      mapKey,
      visual,
    );

    const visible =
      this.mapWorld.hasPosition(
        map.mapGroup,
        map.mapNumber,
      );

    baseMesh.visible =
      visible;

    overlayMesh.visible =
      visible;
  }

  private createMapTexture(
    pixels:
      Uint8ClampedArray,
    width: number,
    height: number,
  ): THREE.DataTexture {
    const texture =
      new THREE.DataTexture(
        new Uint8Array(
          pixels,
        ),
        width,
        height,
        THREE.RGBAFormat,
        THREE.UnsignedByteType,
      );

    texture.magFilter =
      THREE.NearestFilter;

    texture.minFilter =
      THREE.NearestFilter;

    texture.generateMipmaps =
      false;

    texture.flipY =
      false;

    texture.colorSpace =
      THREE.SRGBColorSpace;

    texture.needsUpdate =
      true;

    return texture;
  }

  private getPlayerWorldPosition(
    state: GameState,
  ): {
    x: number;
    z: number;
  } {
    const mapPosition =
      this.mapWorld
        .getWorldPosition(
          state.map.mapGroup,
          state.map.mapNumber,
        );

    if (!mapPosition) {
      return {
        x:
          state.player.x +
          0.5,

        z:
          state.player.y +
          0.5,
      };
    }

    return {
      x:
        mapPosition.x +
        state.player.x +
        0.5,

      z:
        mapPosition.y +
        state.player.y +
        0.5,
    };
  }

  private updatePlayer(
    state: GameState,
  ): {
    x: number;
    z: number;
  } {
    const target =
      this.getPlayerWorldPosition(
        state,
      );

    // O proprio ObjectEvent do jogador traz o graphicsId atual: andando,
    // de bike, surfando, pescando - o sprite acompanha sozinho.
    const playerObject =
      state.objects.find(
        object => object.isPlayer,
      );

    if (playerObject) {
      const now =
        performance.now();

      // O sprite do jogador e a ancora para achar gSprites na RAM.
      if (playerObject.spriteId !== undefined) {
        this.liveSprites.locate(
          playerObject.spriteId,
          playerObject.graphicsId ?? 0,
          now,
        );
      }

      this.playerVisual =
        this.updateSpriteVisual(
          this.playerVisual,
          playerObject.graphicsId ?? 0,
          state.player.direction,
          target.x,
          target.z,
          now,
          this.readEntityMotion(state, playerObject),
        );
    }

    if (this.playerVisual) {
      this.player.visible = false;
      this.playerVisual.mesh.visible = !this.playerVisual.hidden;

      const raw =
        playerObject?.spriteId !== undefined
          ? this.liveSprites.readRaw(playerObject.spriteId)
          : null;

      if (raw?.coordOffset && !raw.invisible) {
        // Referencia tela <-> mundo: onde o jogador parado aparece na tela.
        this.cameraRef = {
          worldX: this.playerVisual.displayX,
          worldZ: this.playerVisual.displayZ,
          screenX: raw.screenCenterX,
          screenBottom: raw.screenCenterY - raw.y2 + raw.height / 2,
        };
      } else if (raw && !raw.coordOffset && this.cameraRef) {
        // Montado no passaro do Fly: o jogo move o sprite pela TELA. Subir
        // na tela vira altura; a camera fica onde estava, como no GBA.
        const ref = this.cameraRef;
        const x = ref.worldX + (raw.centerX - ref.screenX) / PIXELS_PER_TILE;

        this.playerVisual.mesh.position.set(
          x,
          this.groundHeightAt(x, ref.worldZ) +
            Math.max(0, ref.screenBottom - (raw.centerY + raw.height / 2)) /
              PIXELS_PER_TILE * this.getUprightSpriteScale(),
          ref.worldZ,
        );

        return { x: ref.worldX, z: ref.worldZ };
      }

      // A camera segue a posicao EXIBIDA, presa ao sprite: o mundo rola
      // junto com o passo, como no GBA, sem atraso nem balanco.
      return {
        x: this.playerVisual.displayX,
        z: this.playerVisual.displayZ,
      };
    }

    // Sem sprite (ex.: Ruby/Sapphire ainda sem leitura de ObjectEvent):
    // mantem a caixa antiga como reserva.
    this.player.visible = true;
    this.player.position.x = target.x;
    this.player.position.z = target.z;

    const directionMap = {
      UP: -Math.PI / 2,
      DOWN: Math.PI / 2,
      LEFT: Math.PI,
      RIGHT: 0,
    } satisfies Record<string, number>;

    this.player.rotation.y =
      directionMap[state.player.direction] ?? 0;

    return target;
  }


  /**
   * Fundo da cena: preto fora de interiores e cavernas (o vazio do GBA,
   * onde os cantos pretos do desenho do Centro Pokemon se misturam), o
   * azul-escuro de antes ao ar livre.
   */
  private updateBackground(
    state: GameState,
  ): void {
    const map =
      this.mapCatalog.get(
        state.map.mapGroup,
        state.map.mapNumber,
      );

    const interior =
      !!map && !OUTDOOR_MAP_TYPES.has(map.mapType);

    if (interior === this.interiorBackground) {
      return;
    }

    this.interiorBackground = interior;

    (this.scene.background as THREE.Color).set(
      interior ? INTERIOR_BACKGROUND : OUTDOOR_BACKGROUND,
    );
  }

  /**
   * Raio-x: o jogador escondido atras de uma estrutura (predio, montanha,
   * parede) aparece atraves dela SO na parte tapada. Uma copia do sprite e
   * desenhada por ultimo, onde ha algo na frente dele (profundidade maior
   * que a gravada) e esse algo e uma estrutura (stencil). Arvores, cercas
   * e grama tapam o jogador como no GBA.
   */
  private updatePlayerXray(): void {
    const visual =
      this.playerVisual;

    if (!visual) {
      return;
    }

    const material =
      visual.mesh.material as THREE.MeshBasicMaterial;

    if (!this.playerXray) {
      const xrayMaterial =
        new THREE.MeshBasicMaterial({
          map: material.map,
          transparent: true,
          opacity: XRAY_OPACITY,
          // Alfa final = alfa do texel x opacidade: 0 ou XRAY_OPACITY.
          alphaTest: XRAY_OPACITY / 2,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthFunc: THREE.GreaterDepth,
        });

      xrayMaterial.stencilWrite = true;
      xrayMaterial.stencilRef = STRUCTURE_STENCIL;
      xrayMaterial.stencilFunc = THREE.EqualStencilFunc;
      xrayMaterial.stencilFail = THREE.KeepStencilOp;
      xrayMaterial.stencilZFail = THREE.KeepStencilOp;
      xrayMaterial.stencilZPass = THREE.KeepStencilOp;

      this.playerXray =
        new THREE.Mesh(
          visual.mesh.geometry,
          xrayMaterial,
        );

      this.playerXray.renderOrder = ORDER_XRAY;

      // O fantasma do raio-x nao projeta sombra (o sprite ja projeta).
      this.playerXray.userData.noShadow = true;
    }

    const xray =
      this.playerXray;

    // Filho do sprite: mesma posicao e mesma escala vertical.
    if (xray.parent !== visual.mesh) {
      xray.removeFromParent();
      visual.mesh.add(xray);
    }

    xray.geometry = visual.mesh.geometry;

    const xrayMaterial =
      xray.material as THREE.MeshBasicMaterial;

    if (xrayMaterial.map !== material.map) {
      xrayMaterial.map = material.map;
    }
  }

  /** Objetos em pe e arvores do padding: a mesma escala dos sprites. */
  private updatePropScale(
    upright: number,
  ): void {
    for (const visual of this.mapVisuals.values()) {
      for (const mesh of visual.propMeshes) {
        mesh.scale.y = upright;
      }
    }

    for (const mesh of this.paddingCardMeshes) {
      mesh.scale.y = upright;
    }


  }

  /**
   * Quanto esticar um sprite em pe para ele ter na tela a mesma altura que
   * teria encarando a camera: 1 / cos(inclinacao da camera).
   */
  private getUprightSpriteScale(): number {
    const direction =
      new THREE.Vector3();

    this.camera.getWorldDirection(direction);

    const horizontal =
      Math.hypot(direction.x, direction.z);

    // cos do angulo entre a direcao de visao e o plano horizontal.
    const cosine =
      horizontal / Math.max(1e-6, direction.length());

    return 1 / Math.max(0.3, cosine);
  }

  /**
   * Altura do chao num ponto do mundo: 0 na terra, -WATER_DEPTH na agua.
   */
  private groundHeightAt(
    worldX: number,
    worldZ: number,
  ): number {
    for (const visual of this.mapVisuals.values()) {
      if (!visual.baseMesh.visible) {
        continue;
      }

      const x =
        Math.floor(worldX - (visual.baseMesh.position.x - visual.width / 2));

      const y =
        Math.floor(worldZ - (visual.baseMesh.position.z - visual.height / 2));

      if (x < 0 || y < 0 || x >= visual.width || y >= visual.height) {
        continue;
      }

      return visual.water[y * visual.width + x] === 1
        ? -WATER_DEPTH
        : 0;
    }

    return 0;
  }

  private updateCamera(
    position: {
      x: number;
      z: number;
    },
  ): void {
    // Deslocamento de depuracao (pelo console: __gen3.scene.debugCameraOffset
    // = { x: 10, z: -8 }): olha outro ponto do mapa sem mover o jogador.
    const targetX =
      position.x + (this.debugCameraOffset?.x ?? 0);

    const targetZ =
      position.z + (this.debugCameraOffset?.z ?? 0);

    const cameraTargetX =
      targetX;

    // Zoom de depuracao (__gen3.scene.debugCameraZoom = 4): afasta a
    // camera para ver varios mapas de uma vez.
    const zoom =
      this.debugCameraZoom ?? 1;

    const cameraTargetY =
      10 * zoom;

    const yaw =
      this.debugCameraYaw ?? 0;

    const cameraTargetZ =
      targetZ + 11 * zoom * Math.cos(yaw);

    // A camera acompanha o jogador de forma rigida. Antes havia uma
    // interpolacao exponencial (fator 0.12 por frame) que fazia a camera
    // "escorregar" atras do personagem a cada passo - o balanco que
    // aparecia sempre que o jogador se movia.
    this.camera.position.x =
      cameraTargetX + 11 * zoom * Math.sin(yaw);

    this.camera.position.y =
      cameraTargetY;

    this.camera.position.z =
      cameraTargetZ;

    this.camera.lookAt(
      targetX,
      0,
      targetZ,
    );
  }

  private updateDebug(
    state: GameState,
  ): void {
    if (
      state.player.x !==
        this.lastPlayerX ||
      state.player.y !==
        this.lastPlayerY ||
      state.player.direction !==
        this.lastDirection ||
      state.player
        .movementState !==
        this.lastMovementState
    ) {
      console.log(
        'Player State:',
        {
          x:
            state.player.x,

          y:
            state.player.y,

          direction:
            state.player.direction,

          movementState:
            state.player.movementState,
        },
      );

      this.lastPlayerX =
        state.player.x;

      this.lastPlayerY =
        state.player.y;

      this.lastDirection =
        state.player.direction;

      this.lastMovementState =
        state.player.movementState;
    }

    if (
      state.map.mapGroup !==
        this.lastMapGroup ||
      state.map.mapNumber !==
        this.lastMapNumber ||
      state.map.mapLayoutId !==
        this.lastMapLayoutId
    ) {
      console.log(
        'Map State:',
        {
          mapGroup:
            state.map.mapGroup,

          mapNumber:
            state.map.mapNumber,

          mapLayoutId:
            state.map.mapLayoutId,
        },
      );

      this.lastMapGroup =
        state.map.mapGroup;

      this.lastMapNumber =
        state.map.mapNumber;

      this.lastMapLayoutId =
        state.map.mapLayoutId;
    }
  }

  private createMapKey(
    mapGroup: number,
    mapNumber: number,
  ): string {
    return `${mapGroup}:${mapNumber}`;
  }

  private animate =
    (): void => {
      this.frameId =
        requestAnimationFrame(
          this.animate,
        );

      const frameNow =
        performance.now();

      // Tempo desde o quadro anterior, limitado para a aba voltando do
      // segundo plano nao teleportar tudo de uma vez.
      this.frameDeltaMs =
        this.lastFrameAt === 0
          ? 0
          : Math.min(100, frameNow - this.lastFrameAt);

      this.lastFrameAt =
        frameNow;

      const state =
        this.stateAdapter
          .readState();

      this.currentState =
        state;

      this.ensureWorldCatalog(
        state,
      );

      if (
        this.isFireRedFamily(state)
      ) {

        this.ensureCurrentMapDefinition(
          state,
        );

        this.updateActiveWorld(
          state,
        );
      } else if (
        this.worldCatalogBuilt
      ) {
        this.updateActiveWorld(
          state,
        );
      }

      if (++this.nearbyCheckFrame % 20 === 0) {
        this.queueNearbyMaps(state);
      }

      this.processMapBuildQueue();

      // Padding: refeito quando a fila de mapas esvazia (ou a cada 2 s
      // enquanto ela anda). Refazer a cada mapa montado (dezenas de vezes
      // ao entrar no mundo) travava o jogo.
      const now = performance.now();

      if (
        this.paddingDirty &&
        (this.buildQueue.length === 0 || now - this.lastPaddingBuild > 2000)
      ) {
        this.paddingDirty = false;
        this.lastPaddingBuild = now;

        this.rebuildWorldBorder(
          this.mapWorld.getPositionedMaps(),
          this.mapCatalog.get(
            state.map.mapGroup,
            state.map.mapNumber,
          ),
        );
      }

      const playerPosition =
        this.updatePlayer(
          state,
        );

      this.updatePlayerXray();

      this.updateCamera(
        playerPosition,
      );

      this.updateBackground(
        state,
      );

      this.updateDebug(
        state,
      );

      // Registro da animacao roda TODO FRAME, nao so na troca de mapa.
      // Preso no fim de updateActiveWorld ele nunca pegava: naquele
      // instante o visual do mapa ainda esta na fila de construcao, entao
      // a tentativa falhava, e updateActiveWorld sai cedo nos frames
      // seguintes - a animacao nunca chegava a ser registrada.
      // Aqui a tentativa se repete ate o visual existir; depois disso
      // setActiveMap sai de imediato, entao o custo e desprezivel.
      // A animacao so entra depois do mundo montado. Durante a montagem
      // do catalogo ela nao disputa CPU - foi essa disputa que derrubou
      // conexao de mapas e Cinnabar na primeira tentativa de animacao.
      if (this.worldCatalogBuilt) {
        this.syncTileAnimation(
          this.createMapKey(
            state.map.mapGroup,
            state.map.mapNumber,
          ),
          this.mapCatalog.get(
            state.map.mapGroup,
            state.map.mapNumber,
          ),
        );

        this.tileAnimator.update();

        this.updateEntities(
          state,
        );

        const doorPlanes: THREE.Mesh[] = [];

        for (const visual of this.mapVisuals.values()) {
          const planes = visual.voxelGroup?.userData.doorPlanes as THREE.Mesh[] | undefined;

          if (planes && visual.voxelGroup?.visible !== false) {
            doorPlanes.push(...planes);
          }
        }

        this.doorAnimator.update(
          doorPlanes,
          this.hd2dFocus.set(playerPosition.x, 0, playerPosition.z),
          frameNow,
        );
      }

      this.hd2d.render(
        this.camera,
        {
          focus:
            this.hd2dFocus.set(
              playerPosition.x,
              this.groundHeightAt(playerPosition.x, playerPosition.z),
              playerPosition.z,
            ),
          environment:
            this.getHd2dEnvironment(state),
          mapKey:
            this.createMapKey(
              state.map.mapGroup,
              state.map.mapNumber,
            ),
        },
      );
    };

  /**
   * Ambiente da luz pelo tipo do mapa: caverna (UNDERGROUND) fica escura
   * com a luz do jogador; interiores com luz de cima; o resto ao ar livre.
   */
  private getHd2dEnvironment(
    state: GameState,
  ): Hd2dEnvironment {
    const mapType =
      this.mapCatalog.get(
        state.map.mapGroup,
        state.map.mapNumber,
      )?.mapType;

    if (mapType === UNDERGROUND_MAP_TYPE) {
      return 'cave';
    }

    if (
      mapType === INDOOR_MAP_TYPE ||
      mapType === SECRET_BASE_MAP_TYPE
    ) {
      return 'interior';
    }

    return 'outdoor';
  }

  destroy(): void {
    cancelAnimationFrame(
      this.frameId,
    );

    window.removeEventListener(
      'resize',
      this.resizeHandler,
    );

    this.disposeWorldBorder();

    for (const texture of [
      ...this.borderTextures.values(),
      ...this.groundTileTextures.values(),
      ...[...this.borderCards.values()].map((card) => card.texture),
    ]) {
      texture.dispose();
    }

    this.borderTextures.clear();
    this.groundTileTextures.clear();
    this.borderCards.clear();
    this.paddingRaised.clear();
    this.paddingLowered.clear();

    this.tileAnimator.clear();

    // Sprites: materiais por entidade, texturas e geometrias em cache.
    for (
      const visual of [
        ...this.entityVisuals.values(),
        ...(this.playerVisual ? [this.playerVisual] : []),
      ]
    ) {
      this.root.remove(visual.mesh);
      (visual.mesh.material as THREE.Material).dispose();
    }

    this.entityVisuals.clear();
    this.playerVisual = null;

    for (const mesh of this.fieldMeshes.values()) {
      this.root.remove(mesh);
      (mesh.material as THREE.Material).dispose();
    }

    for (const texture of this.fieldTextures.values()) {
      texture.dispose();
    }

    this.fieldMeshes.clear();
    this.fieldTextures.clear();

    if (this.playerXray) {
      this.playerXray.removeFromParent();
      (this.playerXray.material as THREE.Material).dispose();
      this.playerXray = null;
    }

    for (const texture of this.spriteTextures.values()) {
      texture.dispose();
    }

    for (const geometry of this.spriteGeometries.values()) {
      geometry.dispose();
    }

    this.spriteTextures.clear();
    this.spriteGeometries.clear();

    for (
      const visual of
        this.mapVisuals.values()
    ) {
      visual.baseTexture.dispose();
      visual.overlayTexture.dispose();
      visual.geometry.dispose();

      this.disposeVoxelGroup(visual);


      visual.overlayMesh
        .geometry
        .dispose();

      const baseMaterial =
        visual.baseMesh.material;

      const overlayMaterial =
        visual.overlayMesh.material;

      if (
        Array.isArray(
          baseMaterial,
        )
      ) {
        baseMaterial.forEach(
          (
            material,
          ) =>
            material.dispose(),
        );
      } else {
        baseMaterial.dispose();
      }

      if (
        Array.isArray(
          overlayMaterial,
        )
      ) {
        overlayMaterial.forEach(
          (
            material,
          ) =>
            material.dispose(),
        );
      } else {
        overlayMaterial.dispose();
      }
    }

    this.mapVisuals.clear();

    this.player.geometry.dispose();

    if (
      Array.isArray(
        this.player.material,
      )
    ) {
      this.player.material.forEach(
        (
          material,
        ) =>
          material.dispose(),
      );
    } else {
      this.player.material.dispose();
    }

    this.hd2d.dispose();

    this.doorAnimator.dispose();

    this.renderer.dispose();

    this.container.innerHTML =
      '';
  }
}
/**
 * Cartao da borda com as arvores reconstruidas: para cada coluna da borda,
 * o desenho limpo da arvore com os mesmos blocos (na fase em que todas as
 * colunas tem desenho). Linha 0 do buffer = base da arvore.
 */
function bakeSpriteBorderCard(
  sprites: TreeAtlas['sprites'],
  borderIds: readonly number[],
  borderWidth: number,
  borderHeight: number,
  // Pixel do desenho da borda (padrao), RGBA empacotado.
  artAt: (px: number, py: number) => number,
): { pixels: Uint8ClampedArray; width: number; height: number; linePx: number; spanPx: number } | undefined {
  const span = borderHeight * 16;

  for (let rotation = 0; rotation < borderHeight; rotation++) {
    const columns: Array<{ pixels: Uint32Array; tip: number; span: number }> = [];

    for (let bx = 0; bx < borderWidth; bx++) {
      const ids: number[] = [];

      for (let k = 0; k < borderHeight; k++) {
        ids.push(borderIds[((rotation + k) % borderHeight) * borderWidth + bx]);
      }

      let sprite = sprites.get(borderHeight + ':' + ids.join(','));

      if (!sprite) {
        const interior = new Uint32Array(span * 16);

        for (let row = 0; row < span; row++) {
          for (let column = 0; column < 16; column++) {
            interior[row * 16 + column] = artAt(bx * 16 + column, (rotation * 16 + row) % span);
          }
        }

        sprite = findTreeSprite(span, interior);
      }

      if (!sprite) {
        break;
      }

      columns.push(sprite);
    }

    if (columns.length !== borderWidth) {
      continue;
    }

    let height = span;

    for (const column of columns) {
      height = Math.max(height, column.span + column.tip);
    }

    const width = borderWidth * 16;
    const pixels = new Uint8ClampedArray(width * height * 4);

    columns.forEach((column, bx) => {
      const rows = column.span + column.tip;

      for (let t = 0; t < rows; t++) {
        for (let c = 0; c < 16; c++) {
          const value = column.pixels[(rows - 1 - t) * 16 + c];

          if (value === 0) {
            continue;
          }

          const offset = (t * width + bx * 16 + c) * 4;

          pixels[offset] = value >>> 24;
          pixels[offset + 1] = (value >>> 16) & 255;
          pixels[offset + 2] = (value >>> 8) & 255;
          pixels[offset + 3] = 255;
        }
      }
    });

    return { pixels, width, height, linePx: rotation * 16, spanPx: span };
  }

  return undefined;
}

/**
 * Desenho das cercas so com a camada de cima do metatile: no GBA a cerca
 * fica na camada de cima e o chao (grama, calcamento que aparece entre as
 * grades de Saffron) na de baixo. Blocos sem camada de cima (cerca
 * desenhada na de baixo) usam o desenho inteiro.
 */
function fenceLayerArt(
  width: number,
  height: number,
  artAt: (px: number, py: number) => number,
  blocks: ReadonlyArray<{ metatileId: number }>,
  graphics: ReadonlyMap<number, { topPixels: Uint8ClampedArray } | null | undefined>,
  // Cercas norte-sul tiradas do chao: o desenho vem do metatile original.
  fenceCells: readonly number[] = [],
  originalBlocks?: ReadonlyArray<{ metatileId: number } | undefined>,
  originalGraphics?: ReadonlyMap<number, { topPixels: Uint8ClampedArray; pixels: Uint8ClampedArray } | null | undefined>,
): (px: number, py: number) => number {
  const removed = new Set(fenceCells);
  const opaqueCounts = new Map<Uint8ClampedArray, number>();
  const opaqueTop = (top: Uint8ClampedArray): number => {
    let count = opaqueCounts.get(top);

    if (count === undefined) {
      count = 0;

      for (let i = 3; i < top.length; i += 4) {
        count += top[i] !== 0 ? 1 : 0;
      }

      opaqueCounts.set(top, count);
    }

    return count;
  };
  const topCounts = new Map<number, number>();
  const topOf = (cell: number): Uint8ClampedArray | undefined => {
    const id = blocks[cell]?.metatileId;
    const top = id === undefined ? undefined : graphics.get(id)?.topPixels;

    if (!top || id === undefined) {
      return undefined;
    }

    let count = topCounts.get(id);

    if (count === undefined) {
      count = 0;

      for (let i = 3; i < top.length; i += 4) {
        count += top[i] !== 0 ? 1 : 0;
      }

      topCounts.set(id, count);
    }

    return count >= 12 ? top : undefined;
  };

  return (px, py) => {
    const cx = Math.floor(px / 16);
    const cy = Math.floor(py / 16);

    if (cx < 0 || cy < 0 || cx >= width || cy >= height) {
      return 0;
    }

    if (removed.has(cy * width + cx)) {
      const id = originalBlocks?.[cy * width + cx]?.metatileId;
      const graphicsOf = id === undefined ? undefined : originalGraphics?.get(id);
      // Desenho na camada de cima; a barreira da Ciclovia, na de baixo.
      const original = graphicsOf && opaqueTop(graphicsOf.topPixels) >= 12 ? graphicsOf.topPixels : graphicsOf?.pixels;
      const offset = ((py % 16) * 16 + (px % 16)) * 4;

      if (!original || original[offset + 3] === 0) {
        return 0;
      }

      return ((original[offset] << 24) | (original[offset + 1] << 16) | (original[offset + 2] << 8) | 0xff) >>> 0;
    }

    const top = topOf(cy * width + cx);

    if (top && top[((py % 16) * 16 + (px % 16)) * 4 + 3] === 0) {
      return 0;
    }

    return artAt(px, py);
  };
}

// Cerca leste-oeste de cada familia ja vista na sessao: referencia para as
// cercas norte-sul de um mapa sem cerca leste-oeste da mesma familia.
const SESSION_FENCE_REFS = new Map<FenceFamily, FrontArt>();

// Cerca leste-oeste do tileset geral de cada familia (metatile): a
// referencia que sempre existe ao ar livre.
const PRIMARY_FENCE_REFS: Partial<Record<FenceFamily, number>> = {
  mourao: 0xe7,
  tronco: 0xe6,
};

/** Metatiles que todo mapa precisa decodificar (referencias das cercas). */
export function fenceReferenceMetatiles(): number[] {
  return Object.values(PRIMARY_FENCE_REFS);
}

/** Camada de cima de um metatile como desenho de cerca (sem linhas vazias). */
function metatileTopSprite(graphics: { topPixels: Uint8ClampedArray } | null | undefined): FenceSprite | undefined {
  const top = graphics?.topPixels;

  if (!top) {
    return undefined;
  }

  return fenceSprite(0, 0, 0, 0, (px, py) => {
    if (px < 0 || py < 0 || px >= 16 || py >= 16) {
      return 0;
    }

    const offset = (py * 16 + px) * 4;

    return top[offset + 3] === 0
      ? 0
      : ((top[offset] << 24) | (top[offset + 1] << 16) | (top[offset + 2] << 8) | 0xff) >>> 0;
  });
}

function spriteFamily(sprite: FenceSprite): FenceFamily | undefined {
  const colors: number[] = [];

  for (const value of sprite.pixels) {
    if (value !== 0) {
      colors.push(value >>> 8);
    }
  }

  return fenceFamilyOf(colors);
}

/**
 * Modelos das cercas do mapa (FenceKits), por familia:
 *  - fileiras leste-oeste: o modelo com o proprio desenho;
 *  - colunas norte-sul: mouroes onde o desenho de cima mostra e as pecas
 *    da cerca leste-oeste da mesma familia (do mapa, da sessao ou do
 *    tileset geral), com as travessas ate a fileira leste-oeste que elas
 *    encontram em cima e embaixo;
 *  - pedras (Indigo): uma por bloco, com o proprio desenho;
 *  - corrimao de ponte: o modelo da ponte, com o desenho dela.
 */
function buildFenceModels(
  width: number,
  height: number,
  fences: Uint8Array,
  kinds: Uint8Array,
  artAt: (px: number, py: number) => number,
  groundAt: (px: number, py: number) => number,
  groundSources: Int32Array,
  // Camada de cima de um metatile do mapa (as referencias do tileset geral).
  metatileSprite: (metatileId: number) => FenceSprite | undefined,
  // Cabecas das luminarias da Ciclovia (blocos tirados do chao).
  lampHeads: readonly number[] = [],
): THREE.Group[] {
  const PROP_TOP = 4;

  // Cores do chao debaixo do trecho: as dos blocos de chao que o recorte
  // usou no lugar de cada bloco da cerca.
  const groundColors = (x0: number, x1: number, y0: number, y1: number): Set<number> => {
    const colors = new Set<number>();

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const source = groundSources[y * width + x];

        if (source < 0) {
          continue;
        }

        const sx = source % width;
        const sy = (source - sx) / width;

        for (let py = sy * 16; py < sy * 16 + 16; py++) {
          for (let px = sx * 16; px < sx * 16 + 16; px++) {
            const value = groundAt(px, py);

            if (value !== 0) {
              colors.add(value);
            }
          }
        }
      }
    }

    return colors;
  };
  // Chao das casas logo acima e abaixo da fileira (o calcamento que
  // aparece entre as grades de Saffron nao e cerca).
  const besideColors = (x0: number, x1: number, y0: number, y1: number): Set<number> => {
    const colors = groundColors(x0, x1, y0, y1);

    for (const y of [y0 - 1, y1 + 1]) {
      for (let x = x0; x <= x1; x++) {
        if (y < 0 || y >= height || fences[y * width + x] === 1) {
          continue;
        }

        for (let py = y * 16; py < y * 16 + 16; py++) {
          for (let px = x * 16; px < x * 16 + 16; px++) {
            const value = groundAt(px, py);

            if (value !== 0) {
              colors.add(value);
            }
          }
        }
      }
    }

    return colors;
  };
  const opaqueCount = (sprite: FenceSprite | undefined): number =>
    sprite ? sprite.pixels.reduce((sum, value) => sum + (value !== 0 ? 1 : 0), 0) : 0;
  const isFence = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && fences[y * width + x] === 1;
  const horizontal = (x: number, y: number): boolean =>
    isFence(x, y) && (isFence(x - 1, y) || isFence(x + 1, y));
  const models: THREE.Group[] = [];
  const refs = new Map<FenceFamily, FrontArt>();
  // Centro (z) da fileira leste-oeste em cada bloco dela e o x (blocos)
  // dos mouroes dela: onde uma coluna norte-sul se liga.
  const lineZ = new Map<number, number>();
  const linePosts = new Map<number, number[]>();
  const referenceFor = (family: FenceFamily): FrontArt | undefined => {
    const own = refs.get(family) ?? SESSION_FENCE_REFS.get(family);

    if (own) {
      return own;
    }

    const id = PRIMARY_FENCE_REFS[family];
    const sprite = id === undefined ? undefined : metatileSprite(id);

    if (sprite && spriteFamily(sprite) === family) {
      const art = analyzeFront(sprite);

      SESSION_FENCE_REFS.set(family, art);

      return art;
    }

    return undefined;
  };
  // Uma pedra / um objeto por bloco, com o proprio desenho de frente.
  const buildCells = (family: FenceFamily, x: number, y0: number, y1: number): void => {
    for (let cy = y0; cy <= y1; cy++) {
      const cell = fenceSprite(x, x, cy, cy, artAt, groundColors(x, x, cy, cy));

      if (!cell) {
        continue;
      }

      const art = analyzeFront(cell);

      if (art.posts.length > 0) {
        models.push(buildEastWestFence(family, art, x, cy + (art.sprite.top + art.bottom + 1) / 16));
      }
    }
  };

  // Fileiras leste-oeste, com as linhas de cima (topo do desenho) juntas.
  for (let y = 0; y < height; y++) {
    let x = 0;

    while (x < width) {
      if (!horizontal(x, y)) {
        x++;
        continue;
      }

      const x0 = x;

      while (x < width && horizontal(x, y)) {
        x++;
      }

      const x1 = x - 1;
      const rowIsTop = (row: number): boolean => {
        for (let cx = x0; cx <= x1; cx++) {
          if (!isFence(cx, row) || kinds[row * width + cx] !== PROP_TOP) {
            return false;
          }
        }

        return true;
      };

      // Linha de topo com a fileira de baixo: entra junto com ela.
      if (rowIsTop(y) && y + 1 < height && horizontal(x0, y + 1)) {
        continue;
      }

      let y0 = y;

      while (y0 > 0 && rowIsTop(y0 - 1)) {
        y0--;
      }

      const plain = fenceSprite(x0, x1, y0, y, artAt, groundColors(x0, x1, y0, y));
      const trimmed = fenceSprite(x0, x1, y0, y, artAt, besideColors(x0, x1, y0, y));
      // O chao vizinho nao pode levar a cerca junto (cerca da cor do chao).
      const sprite = opaqueCount(trimmed) >= opaqueCount(plain) * 0.5 ? trimmed : plain;
      const family = sprite ? spriteFamily(sprite) : undefined;

      if (!sprite || !family) {
        continue;
      }

      if (family === 'pedra') {
        for (let cx = x0; cx <= x1; cx++) {
          buildCells(family, cx, y, y);
        }

        continue;
      }

      const art = analyzeFront(sprite);

      if (art.posts.length === 0 && art.rails.length === 0) {
        continue;
      }

      const baseZ = y0 + (art.sprite.top + art.bottom + 1) / 16;

      models.push(buildEastWestFence(family, art, x0, baseZ));

      const postXs = art.posts.map((post) => x0 + (post.c0 + post.c1 + 1) / 2 / 16);

      for (let cx = x0; cx <= x1; cx++) {
        lineZ.set(y * width + cx, eastWestLineZ(art, baseZ));
        linePosts.set(y * width + cx, postXs);
      }

      // Referencia: a fileira com mais mouroes (a mais tipica; a primeira
      // podia ser um canto, como em Saffron).
      if (art.posts.length > (refs.get(family)?.posts.length ?? 0)) {
        refs.set(family, art);
      }

      if (art.posts.length > (SESSION_FENCE_REFS.get(family)?.posts.length ?? 0)) {
        SESSION_FENCE_REFS.set(family, art);
      }
    }
  }

  // Desenho inteiro (16x16, sem recorte) de um bloco.
  const fullCell = (cx: number, cy: number): Uint32Array => {
    const out = new Uint32Array(256);

    for (let py = 0; py < 16; py++) {
      for (let px = 0; px < 16; px++) {
        const value = artAt(cx * 16 + px, cy * 16 + py);
        const r = value >>> 24;
        const g = (value >>> 16) & 255;
        const b = (value >>> 8) & 255;

        out[py * 16 + px] = value !== 0 && !(g > r + 10 && g + 10 > b) ? value : 0;
      }
    }

    return out;
  };

  // Colunas norte-sul, em trechos de uma familia so (na Ciclovia a cerca
  // cinza e o poste de luz se revezam na mesma coluna).
  const cellFamily = (x: number, y: number): FenceFamily | undefined => {
    const cell = fenceSprite(x, x, y, y, artAt, groundColors(x, x, y, y));

    return cell ? spriteFamily(cell) : undefined;
  };
  const buildColumn = (x: number, y0: number, y1: number): void => {
    const column = fenceSprite(x, x, y0, y1, artAt, groundColors(x, x, y0, y1));
    const family = column ? spriteFamily(column) : undefined;

    if (!column || !family) {
      return;
    }

    if (family === 'ponte') {
      models.push(buildBridgeRail(column, x, y0));
      return;
    }

    if (family === 'barreira') {
      const head = lampHeads.find((index) => {
        const hx = index % width;
        const hy = (index - hx) / width;

        return Math.abs(hx - x) === 1 && hy >= y0 && hy <= y1;
      });
      const hx = head === undefined ? 0 : head % width;
      const hy = head === undefined ? 0 : (head - hx) / width;

      models.push(
        buildLampPost(column, x, y0, BARRIER_COLORS, {
          post: (() => {
            const ref = referenceFor('mourao');

            return ref ? { ref } : undefined;
          })(),
          head: head === undefined ? undefined : { sprite: { pixels: fullCell(hx, hy), width: 16, height: 16, top: 0 }, x: hx, y: hy },
        }),
      );
      return;
    }

    const ref = family === 'pedra' ? undefined : referenceFor(family);

    if (!ref || ref.posts.length === 0) {
      buildCells(family, x, y0, y1);
      return;
    }

    // Mouroes: o centro do que o desenho de cima mostra, 2 px para o sul
    // (o desenho de cima e a tampa; o pe fica um pouco mais embaixo). A
    // grade sem o pe visivel no desenho: um por bloco, como no jogo.
    let posts = columnPostRows(column, family).map((row) => y0 + (column.top + row + 2) / 16);

    if (posts.length === 0 && family === 'grade') {
      posts = [...Array(y1 - y0 + 1).keys()].map((i) => y0 + i + 7.5 / 16);
    }

    let cx = x + columnBandCenter(column) / 16;
    const first = posts[0] ?? y0 + column.top / 16;
    const last = posts[posts.length - 1] ?? y0 + (column.top + column.height) / 16;
    // Ligacao com a fileira leste-oeste que a coluna encontra (como a cerca
    // do Minecraft): a coluna entra no mourao da fileira mais perto (ate 6
    // px de distancia, ela e puxada para ele) e, sem mourao ali, ganha um
    // mourao no encontro; as travessas vao ate o centro dele.
    const above = (y0 - 1) * width + x;
    const below = (y1 + 1) * width + x;
    const nearest = (index: number): number | undefined =>
      linePosts.get(index)?.reduce<number | undefined>(
        (best, postX) => (best === undefined || Math.abs(postX - cx) < Math.abs(best - cx) ? postX : best),
        undefined,
      );
    const snap = [nearest(above), nearest(below)].find((postX) => postX !== undefined && Math.abs(postX - cx) <= 6 / 16);

    if (snap !== undefined) {
      cx = snap;
    }

    for (const index of [above, below]) {
      const postX = nearest(index);
      const z = lineZ.get(index);

      if (z !== undefined && (postX === undefined || Math.abs(postX - cx) > 1 / 16)) {
        posts.push(z);
      }
    }

    // Ponta sem fileira: colado na coluna, o mourao da ponta desenhado no
    // bloco de outra familia (o poste de luz da Ciclovia tem as pontas das
    // cercas cinza nos blocos dele).
    const zStart = lineZ.get(above) ?? (isFence(x, y0 - 1) && !horizontal(x, y0 - 1) ? y0 - 1 + 14 / 16 : first);
    const zEnd = lineZ.get(below) ?? (isFence(x, y1 + 1) && !horizontal(x, y1 + 1) ? y1 + 1 + 6 / 16 : last);

    models.push(buildNorthSouthFence(family, ref, cx, posts, zStart, zEnd));
  };

  for (let x = 0; x < width; x++) {
    let y = 0;

    while (y < height) {
      if (!isFence(x, y) || horizontal(x, y)) {
        y++;
        continue;
      }

      const y0 = y;

      while (y < height && isFence(x, y) && !horizontal(x, y)) {
        y++;
      }

      // Trechos: um bloco sem familia clara fica com o trecho de cima.
      let start = y0;
      let current = cellFamily(x, y0);

      for (let cy = y0 + 1; cy < y; cy++) {
        const family = cellFamily(x, cy);

        if (family && current && family !== current) {
          buildColumn(x, start, cy - 1);
          start = cy;
        }

        current = family ?? current;
      }

      buildColumn(x, start, y - 1);
    }
  }

  return models;
}

function trailingEmptyRows(
  x0: number,
  x1: number,
  y: number,
  artAt: (px: number, py: number) => number,
): number {
  for (let row = 15; row >= 0; row--) {
    for (let px = x0 * 16; px < (x1 + 1) * 16; px++) {
      const value = artAt(px, y * 16 + row);
      const r = value >>> 24;
      const g = (value >>> 16) & 255;
      const b = (value >>> 8) & 255;

      if (value !== 0 && !(g > r + 10 && g + 10 > b)) {
        return 15 - row;
      }
    }
  }

  return 0;
}
