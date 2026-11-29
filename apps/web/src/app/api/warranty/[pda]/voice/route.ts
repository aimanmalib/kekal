// GET /api/warranty/[pda]/voice?lang=ms: the card read aloud by a stock ElevenLabs voice (ADR 0038), as MP3.
// The words come from the live warranty and locales; each distinct text is generated once and kept on disk, and in
// Supabase Storage when configured. x-voice-cache: hit (disk), storage (Supabase Storage) or miss (generated now).
// 404 voice_off when this deployment has no voice key; 429 voice_cap past the daily limits; 502 when the voice API fails.
// A single Range gets 206 (or 416): iOS Safari plays an <audio> source only from a server that honours byte ranges.
import { runtimeCluster } from "@/lib/config";
import { dataStore } from "@/lib/data";
import { rangedResponse } from "@/lib/http-range";
import { isLang, translator } from "@/lib/i18n";
import { requestLang } from "@/lib/request-lang";
import { voiceKey } from "@/lib/voice/elevenlabs";
import { narration } from "@/lib/voice/narration";
import { statusAudio, voiceCacheDir } from "@/lib/voice/service";
import { voiceStorage } from "@/lib/voice/storage";
import { readWarranty } from "@/lib/warranty/read";
import { readResponse } from "@/lib/warranty/read-response";
import { termsStore } from "@/lib/warranty/terms-store";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ pda: string }> }): Promise<Response> {
  const key = voiceKey();
  if (!key) return Response.json({ error: "voice_off" }, { status: 404 });
  const { pda } = await params;
  const q = new URL(req.url).searchParams.get("lang");
  const lang = isLang(q) ? q : await requestLang();
  const r = await readWarranty(pda, { store: termsStore(), cluster: runtimeCluster() });
  if (!r.ok) return readResponse(r);
  const out = await statusAudio(r.view.pda, narration(r.view, lang, translator(lang)), lang, {
    key,
    store: dataStore(),
    cacheDir: voiceCacheDir(),
    now: Math.floor(Date.now() / 1000),
    storage: voiceStorage(),
  });
  if (!out.ok) {
    const headers: Record<string, string> = out.retryAfterSecs ? { "retry-after": String(out.retryAfterSecs) } : {};
    return Response.json({ error: out.error }, { status: out.status, headers });
  }
  return rangedResponse(req, out.audio, {
    "content-type": "audio/mpeg",
    "cache-control": "private, max-age=300",
    "x-voice-cache": out.storage ? "storage" : out.cached ? "hit" : "miss",
  });
}
