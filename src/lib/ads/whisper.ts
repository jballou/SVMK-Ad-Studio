import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { toCaptions, type Caption } from "./captions";

const run = promisify(execFile);

/** The open-source Whisper model that turns speech into timed phrases. It runs on our own server: no key, no billing, and the audio never leaves it. */
const MODEL = process.env.WHISPER_MODEL?.trim() || "Xenova/whisper-base.en";
const MAX_SECONDS = 600;

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ chunks?: { timestamp: [number, number | null]; text: string }[] }>;
let model: Promise<Asr> | undefined;
function loadModel(): Promise<Asr> {
  // The first load downloads the model (about 75 MB) and keeps it in /tmp for later reads on the same server.
  model ??= (async () => {
    const { env, pipeline } = await import("@huggingface/transformers");
    env.cacheDir = join(tmpdir(), "whisper-cache");
    env.allowLocalModels = false;
    return (await pipeline("automatic-speech-recognition", MODEL, { dtype: "q8" })) as unknown as Asr;
  })().catch((e) => { model = undefined; throw e; });
  return model;
}

/** Mono 16 kHz samples from any audio or video file, or null when the file has no sound track. */
async function samples(bytes: Uint8Array): Promise<Float32Array | null> {
  const ffmpeg = (await import("ffmpeg-static")).default as unknown as string | null;
  if (!ffmpeg) throw new Error("ffmpeg isn't available on this server");
  const dir = await mkdtemp(join(tmpdir(), "speech-"));
  try {
    const file = join(dir, "input");
    await writeFile(file, bytes); // a file, not a pipe: some video containers can't be read from a stream
    const { stdout } = await run(ffmpeg, ["-v", "error", "-i", file, "-t", String(MAX_SECONDS), "-vn", "-f", "f32le", "-ac", "1", "-ar", "16000", "-"], { encoding: "buffer", maxBuffer: 1 << 29 });
    if (stdout.byteLength < 4 * 16000) return null; // under a second
    return new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength - (stdout.byteLength % 4)));
  } catch (e) {
    if (/does not contain any stream|Output file does not contain|no audio/i.test(String((e as { stderr?: unknown }).stderr ?? e))) return null;
    throw e;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** True when the sound is too quiet to hold speech (Whisper invents words from silence). */
function silent(a: Float32Array): boolean {
  let sum = 0;
  for (let i = 0; i < a.length; i += 7) sum += a[i] * a[i];
  return Math.sqrt(sum / Math.ceil(a.length / 7)) < 0.004;
}

/** Drops phrases Whisper makes up on music and silence: bracketed sound labels and the same line repeated. */
function clean(captions: Caption[]): Caption[] {
  const out: Caption[] = [];
  for (const c of captions) {
    if (/^[\[(♪*].*[\])♪*]$/.test(c.text) || !/[a-z0-9]/i.test(c.text)) continue;
    if (out.filter((o) => o.text.toLowerCase() === c.text.toLowerCase()).length >= 2) continue;
    out.push(c);
  }
  return out;
}

/** The timed phrases spoken in an audio or video file; empty when there is no speech. */
export async function transcribeFile(bytes: Uint8Array): Promise<Caption[]> {
  const audio = await samples(bytes);
  if (!audio || silent(audio)) return [];
  const asr = await loadModel();
  const out = await asr(audio, { return_timestamps: true, chunk_length_s: 30 });
  const segments = (out.chunks ?? []).map((c) => ({ start: c.timestamp[0], end: c.timestamp[1] ?? c.timestamp[0] + 2, text: c.text }));
  return clean(toCaptions(segments));
}
