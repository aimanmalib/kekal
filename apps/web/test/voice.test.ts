// Voice (ADR 0038): the read-aloud text, the cache and daily limits around ElevenLabs, and spoken claims. No network:
// fetch is a stub that records what would be sent.
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ClaimStatus, WarrantyStatus } from "@kekal/sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import app from "../../../config/app.json";
import { liveFeatures } from "../src/lib/health";
import { translator } from "../src/lib/i18n";
import { voiceKey } from "../src/lib/voice/elevenlabs";
import { narration, spokenAmount, spokenDate } from "../src/lib/voice/narration";
import { claimText, statusAudio, voiceCacheDir, type VoiceDeps } from "../src/lib/voice/service";
import { T0, entry, view, warrantyAcc } from "./warranty-fixtures";

const cfg = app.web.voice;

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

function stubFetch(reply: () => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return reply();
  }) as typeof fetch;
  return { f, calls };
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kekal-voice-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const deps = (over: Partial<VoiceDeps> = {}): VoiceDeps => ({ key: "test-key", store: counterStore(), cacheDir: dir, now: T0, ...over });

describe("read-aloud text", () => {
  it("speaks whole amounts without trailing zeros and dates with the full month", () => {
    expect(spokenAmount("25000000", 6)).toBe("25");
    expect(spokenAmount("12500000", 6)).toBe("12.5");
    expect(spokenDate(Date.UTC(2027, 10, 26, 12) / 1000, "en")).toMatch(/26 November 2027/);
    expect(spokenDate(Date.UTC(2027, 10, 26, 12) / 1000, "ms")).toMatch(/26 November 2027/);
  });

  it("names the product, the status, the reserve and the next step, in English and in Malay", () => {
    const terms = JSON.stringify({ product: { en: "Air conditioner", ms: "Penghawa dingin" } });
    const v = view({ terms: { json: terms, matches: true } });
    const en = narration(v, "en", translator("en"));
    const ms = narration(v, "ms", translator("ms"));
    expect(en.startsWith("Your warranty for")).toBe(true);
    expect(en).toContain("25 test dollars");
    expect(en).toContain("held on Solana until");
    expect(ms.startsWith("Waranti anda untuk")).toBe(true);
    expect(ms).toContain("disimpan di Solana sehingga");
    for (const s of [en, ms]) {
      expect(s).not.toMatch(/\{\w+\}/);
      expect(s.length).toBeLessThanOrEqual(cfg.maxChars);
    }
  });

  it("after a payout it says what was paid instead of the reserve", () => {
    const paid = entry({ events: ["ReservePaid"], blockTime: T0 + 99, paid: { amount: "25000000", claimStatus: ClaimStatus.PaidOrphan } });
    const v = view({ warranty: warrantyAcc({ status: WarrantyStatus.PaidOut }), timeline: [paid, entry({ events: ["WarrantyIssued"] })] });
    const en = narration(v, "en", translator("en"));
    expect(en).toContain("Paid to this card: 25 test dollars.");
    expect(en).toContain(translator("en")("status.claim.paidOrphan"));
  });
});

describe("read-aloud audio", () => {
  it("is off without a key", async () => {
    expect(voiceKey({})).toBeNull();
    expect(await statusAudio("w1", "Hello.", "en", deps({ key: null }))).toMatchObject({ ok: false, status: 404, error: "voice_off" });
  });

  it("calls ElevenLabs once per distinct text, then plays from the cache without counting", async () => {
    const { f, calls } = stubFetch(() => new Response(new Uint8Array([1, 2, 3])));
    const store = counterStore();
    const first = await statusAudio("w1", "Waranti anda.", "ms", deps({ fetch: f, store }));
    expect(first).toMatchObject({ ok: true, cached: false });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(`${cfg.apiBase}/v1/text-to-speech/${cfg.voiceId}?output_format=${cfg.outputFormat}`);
    expect((calls[0]!.init.headers as Record<string, string>)["xi-api-key"]).toBe("test-key");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ text: "Waranti anda.", model_id: cfg.ttsModel, language_code: "ms" });
    const again = await statusAudio("w1", "Waranti anda.", "ms", deps({ fetch: f, store }));
    expect(again).toMatchObject({ ok: true, cached: true });
    expect(calls).toHaveLength(1);
    expect(store.counts.get("voice:tts")).toBe(1);
    expect(readdirSync(dir).filter((x) => x.endsWith(".mp3"))).toHaveLength(1);
  });

  it("stops generating past the per-card limit and the daily limit", async () => {
    const { f } = stubFetch(() => new Response(new Uint8Array([1])));
    const store = counterStore();
    for (let i = 0; i < cfg.perWarrantyDaily; i++) expect((await statusAudio("w1", `Text ${i}.`, "en", deps({ fetch: f, store }))).ok).toBe(true);
    const over = await statusAudio("w1", "One more.", "en", deps({ fetch: f, store }));
    expect(over).toMatchObject({ ok: false, status: 429, error: "voice_cap" });
    store.counts.set("voice:tts", cfg.dailyCap);
    expect(await statusAudio("w2", "Other card.", "en", deps({ fetch: f, store }))).toMatchObject({ ok: false, status: 429 });
  });

  it("answers 502 when ElevenLabs fails and caches nothing", async () => {
    const { f } = stubFetch(() => new Response("no", { status: 500 }));
    expect(await statusAudio("w1", "Hello.", "en", deps({ fetch: f }))).toMatchObject({ ok: false, status: 502, error: "voice_failed" });
    expect(readdirSync(dir)).toHaveLength(0);
  });

  it("refuses a text longer than maxChars", async () => {
    expect(await statusAudio("w1", "x".repeat(cfg.maxChars + 1), "en", deps())).toMatchObject({ ok: false, status: 422 });
  });
});

describe("spoken claim", () => {
  const audio = new Blob([new Uint8Array([9, 9, 9])], { type: "audio/webm" });

  it("sends the recording to speech to text with the language and returns the words", async () => {
    const { f, calls } = stubFetch(() => Response.json({ text: " Aircond tak sejuk sejak semalam. " }));
    const out = await claimText("w1", audio, "ms", deps({ fetch: f }));
    expect(out).toEqual({ ok: true, text: "Aircond tak sejuk sejak semalam." });
    expect(calls[0]!.url).toBe(`${cfg.apiBase}/v1/speech-to-text`);
    const body = calls[0]!.init.body as FormData;
    expect(body.get("model_id")).toBe(cfg.sttModel);
    expect(body.get("language_code")).toBe("msa");
    expect(body.get("file")).toBeInstanceOf(Blob);
  });

  it("refuses empty or oversized audio, and stops at the limits", async () => {
    expect(await claimText("w1", new Blob([]), "en", deps())).toMatchObject({ ok: false, status: 400 });
    expect(await claimText("w1", new Blob([new Uint8Array(cfg.maxClaimBytes + 1)]), "en", deps())).toMatchObject({ ok: false, status: 413 });
    const { f } = stubFetch(() => Response.json({ text: "ok" }));
    const store = counterStore();
    for (let i = 0; i < cfg.transcribePerWarrantyDaily; i++) expect((await claimText("w1", audio, "en", deps({ fetch: f, store }))).ok).toBe(true);
    expect(await claimText("w1", audio, "en", deps({ fetch: f, store }))).toMatchObject({ ok: false, status: 429 });
  });

  it("answers 502 when nothing was heard", async () => {
    const { f } = stubFetch(() => Response.json({ text: "  " }));
    expect(await claimText("w1", audio, "en", deps({ fetch: f }))).toMatchObject({ ok: false, status: 502 });
  });
});

describe("cache folder", () => {
  it("follows KEKAL_VOICE_CACHE_DIR, else the config path under the working folder", () => {
    expect(voiceCacheDir({ KEKAL_VOICE_CACHE_DIR: "/app/data/voice" }, "/app/apps/web")).toBe("/app/data/voice");
    expect(voiceCacheDir({}, "/x")).toBe(join("/x", cfg.cacheDir));
  });
});

describe("health features", () => {
  it("lists elevenlabs only when its key is set", () => {
    expect(liveFeatures("sqlite", { voice: false, mobileWallet: false })).toEqual([]);
    expect(liveFeatures("supabase", { voice: true, mobileWallet: false })).toEqual(["supabase", "elevenlabs"]);
    expect(liveFeatures("sqlite", { voice: true, mobileWallet: true })).toEqual(["elevenlabs", "solana-mobile"]);
  });
});
