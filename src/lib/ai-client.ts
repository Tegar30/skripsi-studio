import { GoogleGenAI } from "@google/genai";
import { METHOD_PROFILES, normalizeMethodId, getMethodProfile, type MethodId } from "./academic/methods";

export const AI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

let client: GoogleGenAI | null = null;

export function isAiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

export function getAiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY belum dikonfigurasi");
  }
  // ponytail: singleton aman untuk client stateless; upgrade ke factory bila perlu multi-key per request.
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

// Re-export academic methods for convenience
export { METHOD_PROFILES, normalizeMethodId, getMethodProfile, type MethodId };