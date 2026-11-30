import { useCallback, useEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/flow";

export type MicStatus = "idle" | "listening" | "thinking" | "speaking" | "noisy" | "blocked";

interface RecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string; confidence: number };
}
interface RecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<RecognitionResultLike>;
}
interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: RecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => RecognitionLike;

function getCtor(): RecognitionCtor | null {
  const w = window as unknown as Record<string, RecognitionCtor | undefined>;
  return w["SpeechRecognition"] ?? w["webkitSpeechRecognition"] ?? null;
}

export function useVoice(lang: Lang, onFinal: (text: string, confidence: number) => void, onNoSpeech: () => void) {
  const [supported, setSupported] = useState(false);
  const [status, setStatus] = useState<MicStatus>("idle");
  const [interim, setInterim] = useState("");
  const recRef = useRef<RecognitionLike | null>(null);
  const generation = useRef(0);
  const finalRef = useRef(onFinal);
  const noSpeechRef = useRef(onNoSpeech);
  finalRef.current = onFinal;
  noSpeechRef.current = onNoSpeech;

  useEffect(() => {
    setSupported(getCtor() !== null);
    window.speechSynthesis?.getVoices();
    return () => {
      generation.current += 1;
      recRef.current?.abort();
      window.speechSynthesis?.cancel();
    };
  }, []);

  const stop = useCallback(() => {
    generation.current += 1;
    recRef.current?.abort();
    recRef.current = null;
    window.speechSynthesis?.cancel();
    setInterim("");
    setStatus("idle");
  }, []);

  const listen = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor) return;
    const current = ++generation.current;
    window.speechSynthesis?.cancel();
    recRef.current?.abort();
    const rec = new Ctor();
    rec.lang = lang === "ta" ? "ta-IN" : "en-IN";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    let gotFinal = false;
    let failed = false;
    rec.onresult = (e) => {
      if (current !== generation.current || gotFinal) return;
      let text = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (!r) continue;
        text += r[0].transcript;
        if (r.isFinal) {
          gotFinal = true;
          setInterim("");
          setStatus("thinking");
          finalRef.current(r[0].transcript.trim(), r[0].confidence);
          return;
        }
      }
      setInterim(text);
    };
    rec.onerror = (e) => {
      if (current !== generation.current || failed) return;
      failed = true;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") setStatus("blocked");
      else if (e.error === "no-speech" || e.error === "audio-capture") {
        setStatus("noisy");
        noSpeechRef.current();
      } else if (e.error !== "aborted") setStatus("noisy");
    };
    rec.onend = () => {
      if (current !== generation.current) return;
      setStatus((s) => (s === "listening" ? (gotFinal ? "thinking" : "idle") : s));
      if (!gotFinal && !failed) noSpeechRef.current();
    };
    recRef.current = rec;
    setInterim("");
    setStatus("listening");
    try {
      rec.start();
    } catch {
      setStatus("idle");
    }
  }, [lang]);

  const speak = useCallback(
    (text: string, after?: () => void) => {
      const current = ++generation.current;
      recRef.current?.abort();
      const synth = window.speechSynthesis;
      if (!synth) {
        after?.();
        return;
      }
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const code = lang === "ta" ? "ta-IN" : "en-IN";
      u.lang = code;
      const voices = synth.getVoices();
      const v = voices.find((x) => x.lang === code) ?? voices.find((x) => x.lang.startsWith(lang === "ta" ? "ta" : "en-IN"));
      if (v) u.voice = v;
      u.rate = 0.95;
      setStatus("speaking");
      let done = false;
      const finish = () => {
        if (done || current !== generation.current) return;
        done = true;
        setStatus("idle");
        after?.();
      };
      u.onend = finish;
      u.onerror = finish;
      synth.speak(u);
    },
    [lang],
  );

  return { supported, status, setStatus, interim, listen, stop, speak };
}
