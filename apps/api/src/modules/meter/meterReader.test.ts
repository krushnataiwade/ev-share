import { describe, expect, it, vi } from 'vitest';
import { createGeminiMeterReader } from './meterReader';

const answer = (text: string, extraParts: object[] = []) =>
  new Response(
    JSON.stringify({ candidates: [{ content: { parts: [...extraParts, { text }] } }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );

describe('Gemini meter reader', () => {
  it('sends the photo with a JSON schema and returns the rounded kWh', async () => {
    const fetch = vi.fn(async () =>
      answer('{"kwh": 1234.567, "note": ""}', [{ text: 'thinking…', thought: true }]),
    );
    const reader = createGeminiMeterReader({ apiKey: 'test-key', model: 'm', fetch });
    expect(await reader.read(Buffer.from('img'), 'image/webp')).toEqual({
      valueKwh: 1234.57,
      note: null,
    });

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/models\/m:generateContent$/);
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
    const body = JSON.parse(init.body as string);
    expect(body.contents[0].parts[0].inlineData).toEqual({
      mimeType: 'image/webp',
      data: Buffer.from('img').toString('base64'),
    });
    expect(body.generationConfig).toMatchObject({
      temperature: 0,
      responseMimeType: 'application/json',
    });
  });

  it('returns null for unreadable or impossible numbers, and throws on HTTP errors', async () => {
    const unreadable = createGeminiMeterReader({
      apiKey: 'k',
      model: 'm',
      fetch: async () => answer('{"kwh": null, "note": "Display shows watts"}'),
    });
    expect(await unreadable.read(Buffer.from('x'), 'image/webp')).toEqual({
      valueKwh: null,
      note: 'Display shows watts',
    });

    const negative = createGeminiMeterReader({
      apiKey: 'k',
      model: 'm',
      fetch: async () => answer('{"kwh": -4, "note": "odd"}'),
    });
    expect((await negative.read(Buffer.from('x'), 'image/webp')).valueKwh).toBeNull();

    const down = createGeminiMeterReader({
      apiKey: 'k',
      model: 'm',
      fetch: async () => new Response('{}', { status: 503 }),
    });
    await expect(down.read(Buffer.from('x'), 'image/webp')).rejects.toThrow('503');
  });
});
