import { GoogleGenAI } from "@google/genai";
import { AppSettings, ModeConfig } from "../types";
import { STRUCTURED_OUTPUT_TEMPLATE } from "../constants";

export async function* streamGeminiChat(
  settings: AppSettings,
  mode: ModeConfig,
  history: { role: 'user' | 'model', parts: { text: string }[] }[],
  prompt: string
) {
  const apiKey = settings.geminiApiKey || process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Gemini API Key is missing");

  const genAI = new GoogleGenAI({ apiKey });
  
  const response = await genAI.models.generateContentStream({
    model: settings.geminiModel,
    contents: [
      ...history,
      { role: 'user', parts: [{ text: prompt }] }
    ],
    config: {
      systemInstruction: `${mode.systemPrompt}\n${STRUCTURED_OUTPUT_TEMPLATE}`,
      temperature: mode.temperature,
      maxOutputTokens: mode.maxTokens,
    },
  });

  for await (const chunk of response) {
    yield chunk.text;
  }
}

export async function testGeminiConnection(apiKey: string, model: string) {
  const keyToUse = apiKey || process.env.GEMINI_API_KEY;
  if (!keyToUse) {
    console.error("Gemini test failed: No API key provided in settings or environment.");
    return false;
  }

  try {
    const genAI = new GoogleGenAI({ apiKey: keyToUse });
    const response = await genAI.models.generateContent({
      model: model,
      contents: "ping",
      config: { maxOutputTokens: 5 }
    });
    return !!response.text;
  } catch (error) {
    console.error("Gemini test failed:", error);
    return false;
  }
}
