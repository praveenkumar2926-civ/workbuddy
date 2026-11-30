// Match only standalone confirmations; corrections must still be interpreted.
export function voiceConfirmation(text: string): "yes" | "no" | null {
  const value = text.trim().toLocaleLowerCase().replace(/[.!?,।]/gu, "").replace(/\s+/g, " ").trim();
  if (["yes", "yes save it", "save it", "okay", "ok", "confirm", "ஆமாம்", "ஆம்", "சரி", "aamaa", "aama", "sari", "seri"].includes(value)) return "yes";
  if (["no", "cancel", "don't save", "do not save", "இல்லை", "வேண்டாம்", "illa", "illai", "vendaam"].includes(value)) return "no";
  return null;
}