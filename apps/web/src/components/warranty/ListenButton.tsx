"use client";

import { useEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/i18n";

export interface ListenLabels {
  listen: string;
  listenLabel: string;
  loading: string;
  stop: string;
  error: string;
  note: string;
}

/** Plays this card read aloud (GET /api/warranty/<pda>/voice). The server makes the audio the first time it is asked. */
export function ListenButton({ pda, lang, labels }: { pda: string; lang: Lang; labels: ListenLabels }) {
  const [state, setState] = useState<"idle" | "loading" | "playing" | "error">("idle");
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audio.current?.pause(), []);

  const toggle = () => {
    if (state === "loading" || state === "playing") {
      audio.current?.pause();
      setState("idle");
      return;
    }
    const a = audio.current ?? new Audio();
    audio.current = a;
    a.onplaying = () => setState("playing");
    a.onended = () => setState("idle");
    a.onerror = () => setState("error");
    a.src = `/api/warranty/${encodeURIComponent(pda)}/voice?lang=${lang}`;
    setState("loading");
    a.play().catch(() => setState("error"));
  };

  return (
    <div className="voice-row">
      <button type="button" className="button button-quiet voice-button" aria-label={labels.listenLabel} aria-pressed={state === "playing"} onClick={toggle}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" />
          {state === "playing" ? (
            <path d="M15.5 9.5h1.8v5h-1.8zM19 9.5h1.8v5H19z" fill="currentColor" />
          ) : (
            <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          )}
        </svg>
        <span>{state === "loading" ? labels.loading : state === "playing" ? labels.stop : labels.listen}</span>
      </button>
      <p className={state === "error" ? "warn" : "note"} role={state === "error" ? "alert" : undefined}>
        {state === "error" ? labels.error : labels.note}
      </p>
    </div>
  );
}
