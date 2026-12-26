/**
 * creatorHint.js
 * Picks the one-word suggestion that may cross to Creator OS, or null.
 *
 * Runs in the browser. The state itself never leaves: only `brain_dump` or
 * `focus_block` goes into the link, after the #, which browsers do not send to
 * servers. Creator OS shows it once and does not save it.
 */
import { STATES, ENERGY_LEVELS, SENSORY_LEVELS } from './stateMachine.js';

const CREATOR_OS_URL = 'https://app.indigos.uk/';

const SUGGESTIONS = {
  [STATES.OVERWHELMED]: 'brain_dump',
  [STATES.SCATTERED]: 'brain_dump',
  [STATES.HYPERFOCUS]: 'focus_block',
  [STATES.FLOW]: 'focus_block',
  [STATES.FOCUSED]: 'focus_block',
};

const COPY = {
  brain_dump: {
    offer: 'Put it all down in a Brain Dump',
    detail: 'Write it out messy in Creator OS and get one small next step.',
    name: 'Brain Dump',
  },
  focus_block: {
    offer: 'Protect this time',
    detail: 'Open Creator OS on your one next action.',
    name: 'Next action',
  },
};

/** Recovering, dormant, dissociated, depleted or overloaded: rest here, no work prompt. */
export function getCreatorHint(state) {
  if (state.energy === ENERGY_LEVELS.DEPLETED || state.sensory === SENSORY_LEVELS.OVERLOAD) return null;
  const hint = SUGGESTIONS[state.current];
  return hint ? { hint, ...COPY[hint], url: `${CREATOR_OS_URL}#indigo=1&hint=${hint}` } : null;
}
