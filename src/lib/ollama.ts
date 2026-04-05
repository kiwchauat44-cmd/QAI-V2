import { AppSettings, ModeConfig } from "../types";
import { STRUCTURED_OUTPUT_TEMPLATE } from "../constants";

export async function* streamOllamaChat(
  settings: AppSettings,
  mode: ModeConfig,
  history: { role: 'user' | 'assistant', content: string }[],
  prompt: string
) {
  const endpoint = settings.ollamaEndpoint.replace(/\/$/, '');
  
  const response = await fetch(`${endpoint}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: settings.ollamaModel,
      messages: [
        { role: 'system', content: `${mode.systemPrompt}\n${STRUCTURED_OUTPUT_TEMPLATE}` },
        ...history,
        { role: 'user', content: prompt }
      ],
      options: {
        temperature: mode.temperature,
        num_predict: mode.maxTokens,
      },
      stream: true,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Ollama error: ${error}`);
  }

  const reader = response.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const json = JSON.parse(line);
        if (json.message?.content) {
          yield json.message.content;
        }
      } catch (e) {
        console.error("Error parsing Ollama stream:", e);
      }
    }
  }
}

export async function testOllamaConnection(endpoint: string) {
  try {
    const response = await fetch(`${endpoint.replace(/\/$/, '')}/api/tags`);
    return response.ok;
  } catch (error) {
    console.error("Ollama test failed:", error);
    return false;
  }
}
