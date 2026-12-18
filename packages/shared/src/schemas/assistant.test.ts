import { describe, expect, it } from 'vitest';
import { ASSISTANT_MAX_HISTORY, assistantChatSchema, confirmProposalSchema } from './assistant';

describe('assistantChatSchema', () => {
  it('takes plain user and assistant texts ending with the user', () => {
    const parsed = assistantChatSchema.parse({
      messages: [
        { role: 'user', text: ' Find a charger in Baner ' },
        { role: 'assistant', text: 'For which day?' },
        { role: 'user', text: 'Tomorrow evening' },
      ],
    });
    expect(parsed.messages[0]).toEqual({ role: 'user', text: 'Find a charger in Baner' });
  });

  it('refuses tool messages, empty or long texts, a trailing assistant turn and long histories', () => {
    const bad = (messages: unknown) => assistantChatSchema.safeParse({ messages }).success;
    expect(bad([{ role: 'tool', text: '{"chargers":[]}' }])).toBe(false);
    expect(bad([{ role: 'user', text: '   ' }])).toBe(false);
    expect(bad([{ role: 'user', text: 'x'.repeat(1001) }])).toBe(false);
    expect(
      bad([
        { role: 'user', text: 'Hi' },
        { role: 'assistant', text: 'Hello' },
      ]),
    ).toBe(false);
    expect(bad([])).toBe(false);
    const long = Array.from({ length: ASSISTANT_MAX_HISTORY + 1 }, () => ({
      role: 'user',
      text: 'Hi',
    }));
    expect(bad(long)).toBe(false);
  });
});

describe('confirmProposalSchema', () => {
  it('needs a proposal id', () => {
    expect(confirmProposalSchema.safeParse({ proposalId: 'abc' }).success).toBe(false);
  });
});
