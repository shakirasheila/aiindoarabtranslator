export type TranslationDirection = "id-to-ar" | "ar-to-id";

export type TranslatorStatus =
  | "warming"
  | "ready"
  | "recording"
  | "translating"
  | "speaking"
  | "offline"
  | "error";

export interface TranslationMessage {
  id: string;
  direction: TranslationDirection;
  translatedText: string;
  timestamp: number;
  durationSec: number;
  status: "translating" | "done" | "error";
  errorNote?: string;
}
