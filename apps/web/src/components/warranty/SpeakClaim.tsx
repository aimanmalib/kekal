"use client";

import { useEffect, useRef, useState } from "react";
import type { Lang, Translate } from "@/lib/i18n";

interface Props {
  t: Translate;
  pda: string;
  lang: Lang;
  maxSecs: number;
  disabled: boolean;
  /** The words heard, for the holder to check and edit before sending. */
  onText: (text: string) => void;
}

type State = "idle" | "recording" | "sending" | "done" | "denied" | "error";

const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"];

/** "Say the fault": records up to maxSecs, POST /api/warranty/<pda>/voice/claim turns it into text. Nothing is sent on chain here. */
export function SpeakClaim({ t, pda, lang, maxSecs, disabled, onText }: Props) {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<State>("idle");
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    setSupported(typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia);
    return () => {
      window.clearTimeout(timer.current);
      if (rec.current?.state === "recording") rec.current.stop();
    };
  }, []);
  if (!supported) return null;

  const start = async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setState("denied");
      return;
    }
    const type = TYPES.find((x) => MediaRecorder.isTypeSupported(x));
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    r.onstop = async () => {
      window.clearTimeout(timer.current);
      stream.getTracks().forEach((tr) => tr.stop());
      setState("sending");
      const form = new FormData();
      form.set("audio", new Blob(chunks, { type: r.mimeType || type || "audio/webm" }), "claim");
      form.set("lang", lang);
      try {
        const res = await fetch(`/api/warranty/${encodeURIComponent(pda)}/voice/claim`, { method: "POST", body: form });
        const body = (await res.json().catch(() => ({}))) as { text?: string };
        if (res.ok && body.text) {
          onText(body.text);
          setState("done");
        } else setState("error");
      } catch {
        setState("error");
      }
    };
    rec.current = r;
    r.start();
    setState("recording");
    timer.current = window.setTimeout(() => {
      if (r.state === "recording") r.stop();
    }, maxSecs * 1000);
  };

  const recording = state === "recording";
  const note =
    state === "done" ? t("voice.transcribed") : state === "denied" ? t("voice.micDenied") : state === "error" ? t("voice.recordError") : t("voice.recordLabel");
  return (
    <div className="voice-row">
      <button
        type="button"
        className="button button-quiet voice-button"
        aria-pressed={recording}
        disabled={disabled || state === "sending"}
        onClick={() => (recording ? rec.current?.stop() : void start())}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
          {recording ? (
            <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" />
          ) : (
            <path d="M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3zM6 11.5a6 6 0 0 0 12 0M12 17.5v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          )}
        </svg>
        <span>{recording ? t("voice.recording") : state === "sending" ? t("voice.transcribing") : t("voice.record")}</span>
      </button>
      <p className={state === "denied" || state === "error" ? "warn" : "note"} role={state === "denied" || state === "error" ? "alert" : undefined}>
        {note}
      </p>
    </div>
  );
}
