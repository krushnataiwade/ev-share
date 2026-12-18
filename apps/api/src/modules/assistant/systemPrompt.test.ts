import { describe, expect, it } from 'vitest';
import { buildSystemPrompt, firstNameOf } from './systemPrompt';

describe('ChargeMate system prompt', () => {
  const now = new Date('2026-12-19T09:35:00Z'); // 3:05 pm in India

  it('gives today’s date in India time and only the first name and role', () => {
    const prompt = buildSystemPrompt({ name: 'Krushna T Rao', roles: ['USER', 'HOST'], now });
    expect(prompt).toContain('Today is Saturday, 19 December 2026, 3:05 pm India time');
    expect(prompt).toContain("Today's date is 2026-12-19.");
    expect(prompt).toContain('You are talking to Krushna, a signed-in host');
    expect(prompt).not.toContain('Rao');
  });

  it('states the rules: no invented data, one question, confirm before booking, ₹ and IST', () => {
    const prompt = buildSystemPrompt({ name: 'Asha', roles: ['USER'], now });
    expect(prompt).toContain('signed-in user.');
    expect(prompt).toMatch(/Never invent chargers/);
    expect(prompt).toMatch(/ask ONE short question/);
    expect(prompt).toMatch(/only after they clearly said yes/);
    expect(prompt).toMatch(/Nobody can book their own charger/);
    expect(prompt).toMatch(/rupees \(₹\)/);
  });

  it('takes the first word of a name', () => {
    expect(firstNameOf('  Meera   Host ')).toBe('Meera');
  });
});
