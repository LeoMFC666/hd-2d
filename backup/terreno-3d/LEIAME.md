# Backup do terreno "falso 3D" (dobra de montanhas, arvores e objetos em pe)

Copia dos arquivos do renderizador como estavam no commit `1e8adff`
(branch `4`), antes de o terreno ficar plano de vez. Tambem existe a branch
`backup-terreno-3d` apontando para esse commit.

Arquivos:
- `VoxelFolding.ts` - dobra das montanhas, predios dobrados, ledges, cartoes
  em pe (arvores, objetos), arvores reconstruidas.
- `GroundSubstitution.ts` - chao debaixo do volume, recortes.
- `PaddingBuilder.ts` - borda do mundo (arvores da borda em pe, agua rebaixada).
- `PlayerRenderer.ts` - liga tudo (flags `VOXEL_FOLDING`, `FLAT_TERRAIN`,
  `MODEL_TERRAIN`).
- `KnownStacks.ts`, `KnownTrees.ts` - tabelas geradas das matas.

Para voltar: `git checkout backup-terreno-3d -- src/render` (ou copiar estes
arquivos de volta para `src/render/`).

Estes arquivos nao entram no build (ficam fora de `src/`).
