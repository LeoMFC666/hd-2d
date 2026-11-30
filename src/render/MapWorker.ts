/// <reference lib="webworker" />

import { computeMap, resultTransferables, type MapComputeInput } from './MapCompute';
import { buildPadding, type PaddingMapInput, type WorldRelief } from './PaddingBuilder';

/**
 * Worker da montagem: mapas ({ kind: 'map' }, ver MapCompute) e o padding
 * do mundo ({ kind: 'padding' }, ver buildPadding). Devolve { id, result }
 * ou { id, error }.
 */
export interface PaddingJobInput {
  inputs: PaddingMapInput[];
  radius: number;
  raisedHeight: number;

  // Montanhas de cada mapa (por chave do mapa).
  mountains: Record<string, Uint8Array>;
}

type Job =
  | { id: number; kind: 'map'; input: MapComputeInput }
  | { id: number; kind: 'padding'; input: PaddingJobInput };

const post = (message: unknown, transfer: Transferable[] = []): void =>
  (self as unknown as Worker).postMessage(message, transfer);

self.onmessage = (event: MessageEvent<Job>) => {
  const job = event.data;

  try {
    if (job.kind === 'map') {
      const result = computeMap(job.input);

      post({ id: job.id, result }, resultTransferables(result));

      return;
    }

    const { inputs, radius, raisedHeight, mountains } = job.input;
    const reliefOut: { relief?: WorldRelief } = {};
    const meshes = buildPadding(
      inputs,
      radius,
      raisedHeight,
      (index, x, z) => {
        const input = inputs[index];
        const cells = mountains[input.key];

        return !!cells && cells[z * input.width + x] === 1;
      },
      reliefOut,
    );

    const transfer: Transferable[] = [];

    for (const mesh of meshes) {
      transfer.push(mesh.positions.buffer, mesh.uvs.buffer, mesh.colors.buffer, mesh.indices.buffer);

      if (mesh.floor) {
        transfer.push(mesh.floor.positions.buffer, mesh.floor.uvs.buffer, mesh.floor.indices.buffer);
      }
    }

    if (reliefOut.relief) {
      transfer.push(reliefOut.relief.heights.buffer);
    }

    post({ id: job.id, result: { meshes, relief: reliefOut.relief } }, transfer as Transferable[]);
  } catch (error) {
    post({
      id: job.id,
      error: error instanceof Error ? `${error.message}\n${error.stack}` : String(error),
    });
  }
};
