// POST /api/warranty/[pda]/voice/claim (multipart: audio, lang): a spoken claim turned into text by ElevenLabs speech
// to text (ADR 0038). Only text comes back; the holder checks and edits it, and files the claim the usual way. The
// recording is not kept. 404 voice_off without a key; 413 past web.voice.maxClaimBytes; 429 voice_cap past the limits.
import { runtimeCluster, webConfig } from "@/lib/config";
import { readBodyBytes } from "@/lib/body";
import { dataStore } from "@/lib/data";
import { isLang } from "@/lib/i18n";
import { requestLang } from "@/lib/request-lang";
import { voiceKey } from "@/lib/voice/elevenlabs";
import { claimText } from "@/lib/voice/service";
import { readWarranty } from "@/lib/warranty/read";
import { readResponse } from "@/lib/warranty/read-response";
import { termsStore } from "@/lib/warranty/terms-store";

export const dynamic = "force-dynamic";

/** Room for the multipart envelope around the audio. */
const ENVELOPE_BYTES = 16 * 1024;

export async function POST(req: Request, { params }: { params: Promise<{ pda: string }> }): Promise<Response> {
  const key = voiceKey();
  if (!key) return Response.json({ error: "voice_off" }, { status: 404 });
  const { pda } = await params;
  const bytes = await readBodyBytes(req, webConfig.voice.maxClaimBytes + ENVELOPE_BYTES);
  if (!bytes) return Response.json({ error: "voice_too_big" }, { status: 413 });
  let form: FormData;
  try {
    form = await new Response(bytes as BodyInit, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const audio = form.get("audio");
  if (!(audio instanceof Blob)) return Response.json({ error: "bad_request" }, { status: 400 });
  const l = form.get("lang");
  const lang = isLang(l) ? l : await requestLang();
  const r = await readWarranty(pda, { store: termsStore(), cluster: runtimeCluster() });
  if (!r.ok) return readResponse(r);
  const out = await claimText(r.view.pda, audio, lang, { key, store: dataStore(), cacheDir: "", now: Math.floor(Date.now() / 1000) });
  if (!out.ok) {
    const headers: Record<string, string> = out.retryAfterSecs ? { "retry-after": String(out.retryAfterSecs) } : {};
    return Response.json({ error: out.error }, { status: out.status, headers });
  }
  return Response.json({ text: out.text });
}
