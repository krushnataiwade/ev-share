import { describe, expect, it, vi } from 'vitest';
import { createGeminiModel, ModelUnavailableError, type ToolSpec } from './provider';

const tools: ToolSpec[] = [
  {
    name: 'searchChargers',
    description: 'Find chargers near a place',
    parameters: { type: 'object', properties: { place: { type: 'string' } }, required: ['place'] },
  },
];

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Gemini provider', () => {
  it('sends the system prompt, turns and tools, with the key only in a header', async () => {
    const callContent = {
      role: 'model',
      parts: [
        { functionCall: { id: 'c1', name: 'searchChargers', args: { place: 'Baner' } } },
        { thoughtSignature: 'opaque-signature' },
      ],
    };
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(reply({ candidates: [{ content: callContent }] }))
      .mockResolvedValueOnce(
        reply({
          candidates: [
            {
              content: {
                role: 'model',
                parts: [{ text: 'thinking…', thought: true }, { text: 'Two chargers found.' }],
              },
            },
          ],
        }),
      );
    const model = createGeminiModel({
      apiKey: 'test-key-1234567890abcdef',
      model: 'gemini-x',
      fetch,
    });

    const first = await model.generate({
      system: 'Be brief.',
      turns: [{ kind: 'user', text: 'Chargers in Baner?' }],
      tools,
    });
    expect(first).toEqual({
      text: '',
      calls: [{ id: 'c1', name: 'searchChargers', args: { place: 'Baner' } }],
      raw: callContent,
    });

    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent',
    );
    expect(String(url)).not.toContain('test-key');
    expect(init?.headers).toMatchObject({ 'x-goog-api-key': 'test-key-1234567890abcdef' });
    expect(JSON.parse(String(init?.body))).toMatchObject({
      systemInstruction: { parts: [{ text: 'Be brief.' }] },
      contents: [{ role: 'user', parts: [{ text: 'Chargers in Baner?' }] }],
      tools: [{ functionDeclarations: tools }],
    });

    // The model's call goes back unchanged (with its signature), followed by the result.
    const second = await model.generate({
      system: 'Be brief.',
      turns: [
        { kind: 'user', text: 'Chargers in Baner?' },
        { kind: 'toolCalls', calls: first.calls, raw: first.raw },
        {
          kind: 'toolResults',
          results: [{ id: 'c1', name: 'searchChargers', output: { count: 2 } }],
        },
      ],
      tools,
    });
    expect(second.text).toBe('Two chargers found.'); // the thought part is not shown
    expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body)).contents.slice(1)).toEqual([
      callContent,
      {
        role: 'user',
        parts: [
          {
            functionResponse: {
              id: 'c1',
              name: 'searchChargers',
              response: { result: { count: 2 } },
            },
          },
        ],
      },
    ]);
  });

  it('turns quota, outage, timeout and unreadable answers into ModelUnavailableError', async () => {
    const run = (fetch: typeof globalThis.fetch) =>
      createGeminiModel({ apiKey: 'k'.repeat(30), model: 'm', fetch }).generate({
        system: '',
        turns: [{ kind: 'user', text: 'Hi' }],
        tools,
      });

    const busy = await run(async () => reply({ error: { message: 'quota' } }, 429)).catch((e) => e);
    expect(busy).toBeInstanceOf(ModelUnavailableError);
    expect(busy).toMatchObject({ busy: true, message: 'The assistant is busy right now.' });
    await expect(run(async () => reply({}, 500))).rejects.toThrow('not available');
    await expect(
      run(async () => {
        throw new DOMException('timeout', 'TimeoutError');
      }),
    ).rejects.toThrow('did not answer in time');
    await expect(run(async () => new Response('<html>'))).rejects.toThrow('unreadable');
  });

  it('answers politely when the prompt is blocked', async () => {
    const model = createGeminiModel({
      apiKey: 'k'.repeat(30),
      model: 'm',
      fetch: async () => reply({ promptFeedback: { blockReason: 'SAFETY' } }),
    });
    const result = await model.generate({
      system: '',
      turns: [{ kind: 'user', text: 'x' }],
      tools,
    });
    expect(result.calls).toEqual([]);
    expect(result.text).toMatch(/can’t help with that/);
  });
});
