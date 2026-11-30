import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVoice } from "@/hooks/use-voice";

class RecognitionMock {
  static instances: RecognitionMock[] = [];
  lang = "";
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: ((event: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string; confidence: number } }[] }) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() { RecognitionMock.instances.push(this); }
}
class UtteranceMock {
  lang = "";
  rate = 1;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}
const synth = { cancel: vi.fn(), getVoices: vi.fn(() => []), speak: vi.fn<(utterance: UtteranceMock) => void>() };

describe("voice session lifecycle", () => {
  beforeEach(() => {
    RecognitionMock.instances = [];
    vi.stubGlobal("SpeechRecognition", RecognitionMock);
    vi.stubGlobal("SpeechSynthesisUtterance", UtteranceMock);
    vi.stubGlobal("speechSynthesis", synth);
    vi.clearAllMocks();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("stops speech without letting cancelled speech reopen the mic", () => {
    const after = vi.fn();
    const { result } = renderHook(() => useVoice("en", vi.fn(), vi.fn()));
    act(() => result.current.speak("Ready", after));
    const spoken = synth.speak.mock.calls[0]?.[0] as UtteranceMock | undefined;
    expect(spoken).toBeDefined();
    act(() => result.current.stop());
    act(() => spoken?.onend?.());
    expect(after).not.toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
  });

  it("ignores a stopped recognizer's late final transcript", () => {
    const final = vi.fn();
    const { result } = renderHook(() => useVoice("en", final, vi.fn()));
    act(() => result.current.listen());
    const rec = RecognitionMock.instances[0];
    expect(rec?.lang).toBe("en-IN");
    act(() => result.current.stop());
    act(() => rec?.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "yes", confidence: 0.9 } }] }));
    expect(final).not.toHaveBeenCalled();
  });

  it("reports silence once, not again when recognition ends", () => {
    const silence = vi.fn();
    const { result } = renderHook(() => useVoice("ta", vi.fn(), silence));
    act(() => result.current.listen());
    const rec = RecognitionMock.instances[0];
    expect(rec?.lang).toBe("ta-IN");
    act(() => { rec?.onerror?.({ error: "no-speech" }); rec?.onend?.(); });
    expect(silence).toHaveBeenCalledTimes(1);
  });

  it("delivers a final result only once", () => {
    const final = vi.fn();
    const { result } = renderHook(() => useVoice("en", final, vi.fn()));
    act(() => result.current.listen());
    const rec = RecognitionMock.instances[0];
    const event = { resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "Ravi paid 500", confidence: 0.9 } }] };
    act(() => { rec?.onresult?.(event); rec?.onresult?.(event); });
    expect(final).toHaveBeenCalledExactlyOnceWith("Ravi paid 500", 0.9);
  });
});