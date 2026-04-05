export type BackendType = 'gemini' | 'ollama';

export interface AppSettings {
  backend: BackendType;
  geminiApiKey: string;
  geminiModel: string;
  ollamaEndpoint: string;
  ollamaModel: string;
}

export type QMode = 
  | 'auto'
  | 'velocity'
  | 'core'
  | 'deep'
  | 'quantum'
  | 'code'
  | 'debug'
  | 'ux';

export interface ModeConfig {
  id: QMode;
  name: string;
  emoji: string;
  description: string;
  thaiDescription: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: QMode;
  autoPickedMode?: QMode;
  timestamp: number;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: Message[];
  lastUpdated: number;
}
