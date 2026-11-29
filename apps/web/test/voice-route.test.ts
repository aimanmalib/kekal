// GET /api/warranty/[pda]/voice with byte ranges: iOS Safari asks for bytes=0-1 before it plays an <audio> source.
// The warranty read and the audio are stubs: no RPC, no ElevenLabs.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../../config/app.json";
import type { AudioResult } from "../src/lib/voice/service";
import { view } from "./warranty-fixtures";

const stub = vi.hoisted(() => ({ readWarranty: vi.fn(), statusAudio: vi.fn() }));
vi.mock("../src/lib/warranty/read", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/warranty/read")>()),
  readWarranty: stub.readWarranty,
}));
vi.mock("../src/lib/voice/service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/voice/service")>()),
  statusAudio: stub.statusAudio,
}));

const saved = { ...process.env };
const keyEnv = app.web.voice.keyEnv;
const AUDIO = Uint8Array.from({ length: 100 }, (_, i) => i);
const card = view();

let GET: typeof import("../src/app/api/warranty/[pda]/voice/route").GET;
// Loaded once, after the env is set, so a slow module load falls under this hook's timeout.
beforeAll(async () => {
  process.env.KEKAL_SQLITE_PATH = ":memory:";
  ({ GET } = await import("../src/app/api/warranty/[pda]/voice/route"));
}, 30_000);
afterAll(() => {
  process.env = { ...saved };
});
beforeEach(() => {
  process.env[keyEnv] = "test-key";
  stub.readWarranty.mockResolvedValue({ ok: true, view: card });
  stub.statusAudio.mockResolvedValue({ ok: true, audio: AUDIO, cached: true } satisfies AudioResult);
});

const get = (headers: Record<string, string> = {}) =>
  GET(new Request(`http://x/api/warranty/${card.pda}/voice?lang=en`, { headers }), { params: Promise.resolve({ pda: card.pda }) });
const bytes = async (res: Response) => [...new Uint8Array(await res.arrayBuffer())];

describe("GET /api/warranty/[pda]/voice byte ranges", () => {
  it("answers 200 with the whole MP3 and accept-ranges when there is no Range", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(Object.fromEntries(res.headers)).toMatchObject({
      "content-type": "audio/mpeg",
      "cache-control": "private, max-age=300",
      "x-voice-cache": "hit",
      "accept-ranges": "bytes",
      "content-length": "100",
    });
    expect(res.headers.has("content-range")).toBe(false);
    expect(await bytes(res)).toEqual([...AUDIO]);
  });

  it("answers the bytes=0-1 probe with 206, two bytes and the same audio headers", async () => {
    const res = await get({ range: "bytes=0-1" });
    expect(res.status).toBe(206);
    expect(Object.fromEntries(res.headers)).toMatchObject({
      "content-range": "bytes 0-1/100",
      "content-length": "2",
      "content-type": "audio/mpeg",
      "cache-control": "private, max-age=300",
      "x-voice-cache": "hit",
      "accept-ranges": "bytes",
    });
    expect(await bytes(res)).toEqual([0, 1]);
  });

  it("serves an open range, a suffix and an end clamped to the length", async () => {
    const cases: [string, string, number[]][] = [
      ["bytes=10-", "bytes 10-99/100", [...AUDIO.subarray(10)]],
      ["bytes=-5", "bytes 95-99/100", [95, 96, 97, 98, 99]],
      ["bytes=97-500", "bytes 97-99/100", [97, 98, 99]],
    ];
    for (const [range, contentRange, body] of cases) {
      const res = await get({ range });
      expect(res.status, range).toBe(206);
      expect(res.headers.get("content-range"), range).toBe(contentRange);
      expect(res.headers.get("content-length"), range).toBe(String(body.length));
      expect(await bytes(res), range).toEqual(body);
    }
  });

  it("answers 416 with the total when the start is past the end", async () => {
    const res = await get({ range: "bytes=100-" });
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe("bytes */100");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.has("content-type")).toBe(false);
    expect(await bytes(res)).toEqual([]);
  });

  it("serves the whole MP3 for a malformed, multi-range or other-unit header, and when If-Range is sent", async () => {
    const sent: Record<string, string>[] = [
      { range: "bytes=abc" },
      { range: "bytes=0-1,5-6" },
      { range: "items=0-1" },
      { range: "bytes=0-1", "if-range": '"v1"' },
    ];
    for (const headers of sent) {
      const res = await get(headers);
      expect(res.status, JSON.stringify(headers)).toBe(200);
      expect(res.headers.has("content-range")).toBe(false);
      expect(await bytes(res)).toEqual([...AUDIO]);
    }
  });

  it("says miss on a 206 of freshly generated audio", async () => {
    stub.statusAudio.mockResolvedValue({ ok: true, audio: AUDIO, cached: false } satisfies AudioResult);
    const res = await get({ range: "bytes=0-1" });
    expect(res.status).toBe(206);
    expect(res.headers.get("x-voice-cache")).toBe("miss");
  });

  it("says storage on a Supabase Storage hit, with or without a Range", async () => {
    stub.statusAudio.mockResolvedValue({ ok: true, audio: AUDIO, cached: true, storage: true } satisfies AudioResult);
    const whole = await get();
    expect(whole.status).toBe(200);
    expect(whole.headers.get("x-voice-cache")).toBe("storage");
    const part = await get({ range: "bytes=0-1" });
    expect(part.status).toBe(206);
    expect(part.headers.get("x-voice-cache")).toBe("storage");
    expect(await bytes(part)).toEqual([0, 1]);
  });

  it("passes no Storage client unless both Supabase variables are set", async () => {
    const { urlEnv, keyEnv: storageKeyEnv } = app.web.voice.storage;
    delete process.env[urlEnv];
    delete process.env[storageKeyEnv];
    await get();
    expect(stub.statusAudio.mock.lastCall?.[3].storage).toBeNull();
    process.env[urlEnv] = "https://project.supabase.test";
    process.env[storageKeyEnv] = "service-key";
    await get();
    expect(stub.statusAudio.mock.lastCall?.[3].storage).not.toBeNull();
    delete process.env[urlEnv];
    delete process.env[storageKeyEnv];
  });

  it("keeps voice_off, the daily cap and voice_failed as they were when a Range is sent", async () => {
    delete process.env[keyEnv];
    const off = await get({ range: "bytes=0-1" });
    expect(off.status).toBe(404);
    expect(await off.json()).toEqual({ error: "voice_off" });
    process.env[keyEnv] = "test-key";
    stub.statusAudio.mockResolvedValue({ ok: false, status: 429, error: "voice_cap", retryAfterSecs: 60 } satisfies AudioResult);
    const capped = await get({ range: "bytes=0-1" });
    expect(capped.status).toBe(429);
    expect(capped.headers.get("retry-after")).toBe("60");
    expect(await capped.json()).toEqual({ error: "voice_cap" });
    stub.statusAudio.mockResolvedValue({ ok: false, status: 502, error: "voice_failed" } satisfies AudioResult);
    expect((await get({ range: "bytes=0-1" })).status).toBe(502);
  });
});
