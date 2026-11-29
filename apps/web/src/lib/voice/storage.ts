// Supabase Storage as a second cache for the read-aloud audio (web.voice.storage): the local disk is lost on every
// redeploy, the bucket is not. Server only: the service role key comes from the server environment and the bucket is
// private. Plain fetch to the Storage REST API; every call has a short timeout and any failure reads as a miss, so the
// voice works exactly as it does without Storage.
import { webConfig } from "../web-config";

export type VoiceStorageConfig = typeof webConfig.voice.storage;

export interface VoiceStorage {
  /** The stored audio, or null on a miss, an error or a timeout. Never throws. */
  get(name: string): Promise<Uint8Array | null>;
  /** Uploads (or replaces) the object; false on an error or a timeout. Never throws. */
  put(name: string, audio: Uint8Array): Promise<boolean>;
}

/** The bucket client, or null when Storage is off in config or either variable is missing. */
export function voiceStorage(
  env: Record<string, string | undefined> = process.env,
  cfg: VoiceStorageConfig = webConfig.voice.storage,
  f: typeof fetch = fetch,
): VoiceStorage | null {
  const base = env[cfg.urlEnv]?.trim().replace(/\/+$/, "");
  const key = env[cfg.keyEnv]?.trim();
  if (!cfg.enabled || !base || !key) return null;
  const auth = { authorization: `Bearer ${key}`, apikey: key };
  const url = (name: string) => `${base}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${encodeURIComponent(name)}`;
  return {
    async get(name) {
      try {
        const res = await f(url(name), { headers: auth, signal: AbortSignal.timeout(cfg.timeoutMs) });
        // A missing object answers 400 or 404: a plain miss, not worth a log line.
        if (!res.ok) {
          if (res.status !== 400 && res.status !== 404) console.error("voice: storage read answered HTTP", res.status);
          return null;
        }
        const audio = new Uint8Array(await res.arrayBuffer());
        return audio.byteLength > 0 ? audio : null;
      } catch (e) {
        console.error("voice: storage read", (e as Error).message);
        return null;
      }
    },
    async put(name, audio) {
      try {
        const res = await f(url(name), {
          method: "POST",
          headers: { ...auth, "content-type": "audio/mpeg", "x-upsert": "true" },
          body: audio as BodyInit,
          signal: AbortSignal.timeout(cfg.timeoutMs),
        });
        if (!res.ok) console.error("voice: storage upload answered HTTP", res.status);
        return res.ok;
      } catch (e) {
        console.error("voice: storage upload", (e as Error).message);
        return false;
      }
    },
  };
}
