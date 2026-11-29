// Supabase Storage as the second cache for read-aloud audio: disk, then Storage, then ElevenLabs. No network: one
// fake fetch answers both the Storage REST API and ElevenLabs and records every call.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import app from "../../../config/app.json";
import { audioFile, statusAudio, type VoiceDeps } from "../src/lib/voice/service";
import { voiceStorage } from "../src/lib/voice/storage";
import { T0 } from "./warranty-fixtures";

const cfg = app.web.voice;
const BASE = "https://project.supabase.test";
const ENV = { [cfg.storage.urlEnv]: `${BASE}/`, [cfg.storage.keyEnv]: "service-key" };
const STORED = new Uint8Array([7, 7, 7]);
const SPOKEN = new Uint8Array([1, 2, 3]);

function counterStore() {
  const counts = new Map<string, number>();
  return {
    counts,
    async hit(key: string) {
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return n;
    },
  };
}

type Call = { url: string; init: RequestInit };
/** Storage answers with `storage`, ElevenLabs with the spoken bytes. */
function fakeFetch(storage: (call: Call) => Promise<Response> | Response) {
  const calls: Call[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(url), init: init ?? {} };
    calls.push(call);
    if (call.url.startsWith(BASE)) return storage(call);
    return new Response(SPOKEN);
  }) as typeof fetch;
  const to = (prefix: string) => calls.filter((c) => c.url.startsWith(prefix));
  return { f, calls, storageCalls: () => to(BASE), voiceCalls: () => to(cfg.apiBase) };
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kekal-voice-storage-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** The deps plus `counts`, the limit counters they hit. */
function deps(f: typeof fetch, over: Partial<VoiceDeps> = {}): VoiceDeps & { counts: Map<string, number> } {
  const store = counterStore();
  const d: VoiceDeps = { key: "test-key", store, cacheDir: dir, now: T0, fetch: f, storage: voiceStorage(ENV, cfg.storage, f), ...over };
  return { ...d, counts: store.counts };
}
const objectUrl = (text: string) => `${BASE}/storage/v1/object/${cfg.storage.bucket}/${basename(audioFile(dir, text, "en"))}`;

describe("voice audio with Supabase Storage", () => {
  it("plays a Storage hit without ElevenLabs or any limit, and keeps it on disk", async () => {
    const fake = fakeFetch(() => new Response(STORED));
    const d = deps(fake.f);
    const out = await statusAudio("w1", "Stored text.", "en", d);
    expect(out).toEqual({ ok: true, audio: STORED, cached: true, storage: true });
    expect(fake.voiceCalls()).toHaveLength(0);
    expect(d.counts.size).toBe(0);
    const [get] = fake.storageCalls();
    expect(get!.url).toBe(objectUrl("Stored text."));
    expect(get!.init.method ?? "GET").toBe("GET");
    expect(get!.init.headers).toMatchObject({ authorization: "Bearer service-key", apikey: "service-key" });
    expect([...readFileSync(audioFile(dir, "Stored text.", "en"))]).toEqual([...STORED]);
    // The next play comes from the disk: no Storage call, still no limit.
    const again = await statusAudio("w1", "Stored text.", "en", d);
    expect(again).toMatchObject({ ok: true, cached: true });
    expect(again.ok && again.storage).toBeFalsy();
    expect(fake.calls).toHaveLength(1);
  });

  it("on a Storage miss generates once, counts the limits and uploads the audio", async () => {
    const fake = fakeFetch((c) =>
      c.init.method === "POST" ? Response.json({ Key: "ok" }) : Response.json({ statusCode: "404", error: "not_found" }, { status: 400 }),
    );
    const d = deps(fake.f);
    const out = await statusAudio("w1", "New text.", "en", d);
    expect(out).toEqual({ ok: true, audio: SPOKEN, cached: false });
    expect(fake.voiceCalls()).toHaveLength(1);
    expect(d.counts.get("voice:tts")).toBe(1);
    const put = fake.storageCalls().find((c) => c.init.method === "POST");
    expect(put!.url).toBe(objectUrl("New text."));
    expect(put!.init.headers).toMatchObject({ authorization: "Bearer service-key", apikey: "service-key", "x-upsert": "true", "content-type": "audio/mpeg" });
    expect([...(put!.init.body as Uint8Array)]).toEqual([...SPOKEN]);
    expect(readdirSync(dir).filter((x) => x.endsWith(".mp3"))).toHaveLength(1);
  });

  it("falls back to ElevenLabs without throwing when Storage errors or times out", async () => {
    const broken = fakeFetch(() => Promise.reject(new TypeError("fetch failed")));
    const out = await statusAudio("w1", "Broken storage.", "en", deps(broken.f));
    expect(out).toMatchObject({ ok: true, cached: false });
    expect(broken.voiceCalls()).toHaveLength(1);
    expect(broken.storageCalls().map((c) => c.init.method ?? "GET")).toEqual(["GET", "POST"]);

    const failing = fakeFetch(() => new Response("down", { status: 503 }));
    expect(await statusAudio("w1", "Failing storage.", "en", deps(failing.f))).toMatchObject({ ok: true, cached: false });

    // Hangs until the request's own timeout aborts it.
    const hanging = fakeFetch(
      (c) => new Promise<Response>((_, reject) => c.init.signal?.addEventListener("abort", () => reject(c.init.signal?.reason))),
    );
    const quick = { ...cfg.storage, timeoutMs: 30 };
    const started = Date.now();
    const slow = await statusAudio("w1", "Slow storage.", "en", deps(hanging.f, { storage: voiceStorage(ENV, quick, hanging.f) }));
    expect(slow).toMatchObject({ ok: true, cached: false });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(hanging.voiceCalls()).toHaveLength(1);
  });

  it("never calls Storage when it is not configured", async () => {
    const fake = fakeFetch(() => new Response(STORED));
    expect(voiceStorage({}, cfg.storage, fake.f)).toBeNull();
    expect(voiceStorage({ [cfg.storage.urlEnv]: BASE }, cfg.storage, fake.f)).toBeNull();
    expect(voiceStorage({ [cfg.storage.keyEnv]: "service-key" }, cfg.storage, fake.f)).toBeNull();
    expect(voiceStorage(ENV, { ...cfg.storage, enabled: false }, fake.f)).toBeNull();
    const d = deps(fake.f, { storage: voiceStorage({}, cfg.storage, fake.f) });
    expect(await statusAudio("w1", "No storage.", "en", d)).toEqual({ ok: true, audio: SPOKEN, cached: false });
    expect(fake.storageCalls()).toHaveLength(0);
    expect(fake.calls).toHaveLength(1);
  });
});
