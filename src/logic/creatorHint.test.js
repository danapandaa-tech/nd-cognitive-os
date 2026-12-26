import { describe, expect, it } from 'vitest';
import { getCreatorHint } from './creatorHint.js';
import { ENERGY_LEVELS, SENSORY_LEVELS, STATES } from './stateMachine.js';

const at = (current, over = {}) => ({ current, energy: 'medium', sensory: 'calm', history: [], ...over });

describe('Creator OS suggestion', () => {
  it('offers a brain dump or a focus block only in the agreed states', () => {
    const got = Object.fromEntries(Object.values(STATES).map((s) => [s, getCreatorHint(at(s))?.hint ?? null]));
    expect(got).toEqual({
      flow: 'focus_block', focused: 'focus_block', hyperfocus: 'focus_block',
      scattered: 'brain_dump', overwhelmed: 'brain_dump',
      recovering: null, dormant: null, dissociated: null,
    });
  });

  it('never sends someone who is depleted or overloaded off to work', () => {
    for (const s of Object.values(STATES)) {
      expect(getCreatorHint(at(s, { energy: ENERGY_LEVELS.DEPLETED }))).toBeNull();
      expect(getCreatorHint(at(s, { sensory: SENSORY_LEVELS.OVERLOAD }))).toBeNull();
    }
  });

  it('puts only the suggestion in the link, after the #', () => {
    const url = new URL(getCreatorHint(at(STATES.OVERWHELMED, { energy: 'low', sensory: 'elevated' })).url);
    expect(url.href).toBe('https://app.indigos.uk/#indigo=1&hint=brain_dump');
    expect(url.search).toBe('');
  });
});
