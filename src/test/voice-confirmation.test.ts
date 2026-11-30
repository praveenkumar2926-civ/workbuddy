import { describe, expect, it } from "vitest";
import { voiceConfirmation } from "@/lib/voice-confirmation";

describe("standalone voice confirmations", () => {
  it("recognizes English and Tamil confirmation without a network call", () => {
    expect(voiceConfirmation("Yes, save it!")).toBe("yes");
    expect(voiceConfirmation("ஆமாம்")).toBe("yes");
    expect(voiceConfirmation("சரி")).toBe("yes");
  });
  it("recognizes explicit cancellation", () => {
    expect(voiceConfirmation("Don't save.")).toBe("no");
    expect(voiceConfirmation("வேண்டாம்")).toBe("no");
  });
  it("never discards corrections or payment amounts", () => {
    expect(voiceConfirmation("yes but change the amount to 900")).toBeNull();
    expect(voiceConfirmation("no, he paid 500")).toBeNull();
    expect(voiceConfirmation("yes 800 rupees")).toBeNull();
  });
});