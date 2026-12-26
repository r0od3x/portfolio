/** The games' own sounds. Off until asked for. */
const NAMES = ["wood", "boom", "fall", "verdict", "card", "squeak", "yelp", "thud", "chime", "throw", "pop"];
let ctx: AudioContext | null = null;
let on = false;
const buffers = new Map<string, AudioBuffer>();

export async function setSound(want: boolean) {
  on = want;
  if (!want) return;
  ctx ??= new AudioContext();
  void ctx.resume();
  if (buffers.size) return;
  await Promise.all(NAMES.map(async (n) => {
    const r = await fetch(`/audio/${n}.mp3`);
    buffers.set(n, await ctx!.decodeAudioData(await r.arrayBuffer()));
  }));
  playSound("chime", 0.5);
}

export function playSound(name: string, volume = 0.6) {
  const b = on && ctx ? buffers.get(name) : null;
  if (!b || !ctx) return;
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = volume;
  src.buffer = b;
  src.connect(gain).connect(ctx.destination);
  src.start();
}
