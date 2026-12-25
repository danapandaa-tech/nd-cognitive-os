/**
 * insightEngine.js
 * Browser side of the AI insight. It sends a summary of known values; the server
 * (server/insight.js) checks it, writes the prompt and calls the model.
 *
 * This module is an OPTIONAL enhancement layer.
 * The core logic (stateMachine, patternEngine, cognitiveMap) remains rule-based.
 */

const INSIGHT_URL = '/api/tokenfactory/chat/completions';

/**
 * Builds a compact context summary from local state. Every value comes from a fixed
 * list: no names, notes, dates or other text the person wrote.
 */
export function buildInsightContext(cognitiveState, patterns) {
  return {
    current_state: cognitiveState.current,
    energy: cognitiveState.energy,
    sensory_load: cognitiveState.sensory,
    recent_transitions: cognitiveState.history?.slice(-5).map(({ from, to }) => ({ from, to })) || [],
    detected_patterns: patterns?.patterns?.map(p => p.type) || [],
    warnings: patterns?.warnings || [],
  };
}

export async function generateInsight(context) {
  const response = await fetch(INSIGHT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(context),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Insight is unavailable right now. Please try again later.');
  return cleanInsight(data?.insight);
}

/**
 * Safety net: strips any residual thinking preamble from the response.
 */
function cleanInsight(text) {
  if (!text) return 'No insight generated.';
  // If thinking is properly disabled, this just trims whitespace
  const trimmed = text.trim();
  // Emergency: if old-style thinking leaks through, strip it
  if (/^Here'?s a thinking process:/i.test(trimmed)) {
    const parts = trimmed.split(/\n\n+/);
    const answer = parts.filter(p => !/^(\d+\.|\*\*|Here'?s a thinking|- )/i.test(p.trim()));
    return answer.join('\n\n').trim() || trimmed;
  }
  return trimmed;
}
