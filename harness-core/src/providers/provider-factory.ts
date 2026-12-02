import type { ModelProvider } from '../core/types.js';
import { OpenAICompatibleProvider } from './openai-compatible-provider.js';
import { ScriptedProvider } from './scripted-provider.js';

export function createProviderFromEnvironment(): ModelProvider {
  const apiKey = process.env.LLM_API_KEY?.trim();
  if (!apiKey) return new ScriptedProvider();

  const baseUrl = process.env.LLM_BASE_URL?.trim();
  const model = process.env.LLM_MODEL?.trim();
  if (!baseUrl) throw new Error('LLM_BASE_URL is required when LLM_API_KEY is set');
  if (!model) throw new Error('LLM_MODEL is required when LLM_API_KEY is set');

  return new OpenAICompatibleProvider({ apiKey, baseUrl, model });
}