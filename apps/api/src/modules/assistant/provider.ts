import { z } from 'zod';
import { logger } from '../../lib/logger';

/*
 * The AI provider for ChargeMate. This is the only file that knows Google Gemini: the agent
 * speaks the neutral types below, so switching providers means rewriting this file only.
 * The API key stays on the server (apps/api/.env); it is sent only in a request header to
 * Google and is never logged.
 */

/** A conversation turn in the agent's own, provider-neutral form. */
export type AgentTurn =
  | { kind: 'user'; text: string }
  | { kind: 'assistant'; text: string }
  /** The model asked for tools. `raw` is its message exactly as received (see below). */
  | { kind: 'toolCalls'; calls: ToolCall[]; raw: unknown }
  | { kind: 'toolResults'; results: ToolResult[] };

export interface ToolCall {
  /** Some providers number calls; results must then name the same id. */
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResult {
  id?: string;
  name: string;
  output: unknown;
}

/** A tool as the model sees it: parameters as an OpenAPI-style JSON schema. */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ModelReply {
  text: string;
  calls: ToolCall[];
  raw: unknown;
}

export interface ChatModel {
  generate(request: { system: string; turns: AgentTurn[]; tools: ToolSpec[] }): Promise<ModelReply>;
}

/** The provider could not answer (outage, quota, timeout, bad key). Shown as a 503. */
export class ModelUnavailableError extends Error {
  constructor(
    message: string,
    readonly busy = false,
  ) {
    super(message);
    this.name = 'ModelUnavailableError';
  }
}

export interface GeminiOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
}

const geminiPart = z
  .object({
    text: z.string().optional(),
    /** Gemini's own reasoning summary, never shown to the user. */
    thought: z.boolean().optional(),
    functionCall: z
      .object({
        id: z.string().optional(),
        name: z.string(),
        args: z.record(z.string(), z.unknown()).optional(),
      })
      .optional(),
  })
  .loose();

const geminiResponse = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({ role: z.string().optional(), parts: z.array(geminiPart).default([]) })
          .loose()
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).loose().optional(),
});

/** Turns neutral turns into Gemini `contents`. */
function toContents(turns: AgentTurn[]): unknown[] {
  return turns.map((turn) => {
    switch (turn.kind) {
      case 'user':
        return { role: 'user', parts: [{ text: turn.text }] };
      case 'assistant':
        return { role: 'model', parts: [{ text: turn.text }] };
      case 'toolCalls':
        // Sent back unchanged: thinking models attach signatures to these parts and reject a
        // follow-up request without them.
        return turn.raw;
      case 'toolResults':
        return {
          role: 'user',
          parts: turn.results.map((result) => ({
            functionResponse: {
              ...(result.id && { id: result.id }),
              name: result.name,
              response: { result: result.output },
            },
          })),
        };
    }
  });
}

export function createGeminiModel({
  apiKey,
  model,
  baseUrl = 'https://generativelanguage.googleapis.com/v1beta',
  fetch = globalThis.fetch,
  timeoutMs = 20_000,
}: GeminiOptions): ChatModel {
  const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;

  return {
    async generate({ system, turns, tools }) {
      const body = {
        systemInstruction: { parts: [{ text: system }] },
        contents: toContents(turns),
        tools: [{ functionDeclarations: tools }],
        toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
        generationConfig: { temperature: 0.2, maxOutputTokens: 1024 },
      };

      let response: Response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        logger.warn({ err: (err as Error).name }, 'Gemini request failed');
        throw new ModelUnavailableError('The assistant did not answer in time.');
      }
      if (!response.ok) {
        // Status only: the body may echo parts of the request.
        logger.warn({ status: response.status, model }, 'Gemini answered with an error');
        throw new ModelUnavailableError(
          response.status === 429
            ? 'The assistant is busy right now.'
            : 'The assistant is not available right now.',
          response.status === 429,
        );
      }

      const parsed = geminiResponse.safeParse(await response.json().catch(() => null));
      if (!parsed.success)
        throw new ModelUnavailableError('The assistant gave an unreadable answer.');
      const content = parsed.data.candidates?.[0]?.content;
      if (!content) {
        return {
          text: parsed.data.promptFeedback?.blockReason
            ? 'Sorry, I can’t help with that. I can find chargers, check free times and book them.'
            : '',
          calls: [],
          raw: null,
        };
      }
      const text = content.parts
        .filter((part) => part.text && !part.thought)
        .map((part) => part.text)
        .join('')
        .trim();
      const calls = content.parts.flatMap((part) =>
        part.functionCall
          ? [
              {
                ...(part.functionCall.id && { id: part.functionCall.id }),
                name: part.functionCall.name,
                args: part.functionCall.args ?? {},
              },
            ]
          : [],
      );
      return { text, calls, raw: { ...content, role: 'model' } };
    },
  };
}
