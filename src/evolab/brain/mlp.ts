/**
 * Multi-layer perceptron (one hidden layer), written by hand.
 *
 *   hidden = tanh(W1 · input + b1)
 *   output = tanh(W2 · hidden + b2)
 *
 * tanh squashes every value into (−1, 1), so outputs are always bounded and
 * easy to map onto steering weights, speeds and offsets.
 *
 * The weights are not stored in the network: they are read from a slice of a
 * genome array (`w`, starting at `wOffset`), laid out as
 *   [ W1 (nHid × nIn, row-major) | b1 (nHid) | W2 (nOut × nHid) | b2 (nOut) ]
 * so one MLP object can run every agent's brain, and evolution only has to
 * deal with flat arrays of numbers. The hidden-layer buffer is allocated once.
 */
export function mlpWeightCount(nIn: number, nHid: number, nOut: number): number {
  return nHid * nIn + nHid + nOut * nHid + nOut;
}

export class MLP {
  private readonly hidden: Float32Array;
  readonly weightCount: number;

  constructor(readonly nIn: number, readonly nHid: number, readonly nOut: number) {
    this.hidden = new Float32Array(nHid);
    this.weightCount = mlpWeightCount(nIn, nHid, nOut);
  }

  /** Runs the network: reads nIn inputs at inOffset, writes nOut outputs at outOffset. No allocation. */
  forward(
    w: Float32Array, wOffset: number,
    input: Float32Array, inOffset: number,
    output: Float32Array, outOffset: number,
  ): void {
    const { nIn, nHid, nOut, hidden } = this;
    let p = wOffset; // walks through the weights in layout order
    const b1 = wOffset + nHid * nIn;
    for (let h = 0; h < nHid; h++) {
      let sum = 0;
      for (let k = 0; k < nIn; k++) sum += w[p++] * input[inOffset + k];
      hidden[h] = Math.tanh(sum + w[b1 + h]);
    }
    p = b1 + nHid;
    const b2 = p + nOut * nHid;
    for (let o = 0; o < nOut; o++) {
      let sum = 0;
      for (let h = 0; h < nHid; h++) sum += w[p++] * hidden[h];
      output[outOffset + o] = Math.tanh(sum + w[b2 + o]);
    }
  }
}
