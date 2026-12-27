/**
 * The only path from this app to a hosted model. Used by the Vercel function
 * (api/tokenfactory/chat/completions.js) and by the Vite dev server.
 *
 * The browser sends a small summary made of known values. Anything else is
 * refused, and the prompt, model and output size are fixed here, so the endpoint
 * cannot be used as a general-purpose model proxy or be handed free text.
 */
import { createHash } from 'node:crypto'
import { STATES, ENERGY_LEVELS, SENSORY_LEVELS } from '../src/logic/stateMachine.js'
import { PATTERN_TYPES, WARNINGS } from '../src/logic/patternEngine.js'
import { reserveInsight } from './insightLimits.js'

const MAX_TRANSITIONS = 5
const MAX_OUTPUT_TOKENS = 300
const TEMPERATURE = 0.8
const TIMEOUT_MS = 30_000

// Default is the plain model id. Set ADAPTION_MODEL to serve an Adaption stack
// instead (e.g. `stack:gemma-4-31b-it-2`): with this call shape — tool_choice
// 'none', retention flags off, /responses — a stack returns one clean message
// item with no MCP scaffolding.
const ADAPTION_MODEL_DEFAULT = 'gemma-4-31b-it'
const NEBIUS_MODEL = 'nvidia/Nemotron-3_5-Lightning'

const SYSTEM_PROMPT = `You are a warm, concise cognitive insight generator for neurodivergent individuals.
You receive structured data about someone's current cognitive state, patterns, and energy levels.
Explain what their state means in plain language, offer one actionable suggestion, and reframe any self-blame.

Rules:
- Speak TO the person, not about them
- Maximum 3 sentences of insight + 1 concrete next action
- If overwhelm/scattered: validate first, suggest second
- If flow/hyperfocus: celebrate briefly, warn about boundaries
- If dormant/recovering: normalize rest, no productivity pressure
- Never diagnose or use clinical jargon
- Honour that ND brains are different, not broken`

const states = new Set(Object.values(STATES))
const energies = new Set(Object.values(ENERGY_LEVELS))
const sensoryLevels = new Set(Object.values(SENSORY_LEVELS))
const patternTypes = new Set(PATTERN_TYPES)
const warnings = new Set(WARNINGS)

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const hasOnly = (v, keys) => isObject(v) && Object.keys(v).every((k) => keys.includes(k))
const isListOf = (v, allowed) =>
  Array.isArray(v) && v.length <= allowed.size && v.every((item) => allowed.has(item))

/** Returns a clean copy of the summary, or null when any part of it is not a known value. */
export function parseSummary(body) {
  const keys = ['current_state', 'energy', 'sensory_load', 'recent_transitions', 'detected_patterns', 'warnings']
  if (!hasOnly(body, keys)) return null
  const { current_state, energy, sensory_load } = body
  const { recent_transitions = [], detected_patterns = [], warnings: raised = [] } = body
  if (!states.has(current_state) || !energies.has(energy) || !sensoryLevels.has(sensory_load)) return null
  if (!isListOf(detected_patterns, patternTypes) || !isListOf(raised, warnings)) return null
  if (!Array.isArray(recent_transitions) || recent_transitions.length > MAX_TRANSITIONS) return null
  if (!recent_transitions.every((t) => hasOnly(t, ['from', 'to']) && states.has(t.from) && states.has(t.to))) return null
  return {
    current_state,
    energy,
    sensory_load,
    recent_transitions: recent_transitions.map(({ from, to }) => ({ from, to })),
    detected_patterns: [...detected_patterns],
    warnings: [...raised],
  }
}

/**
 * Vendor is chosen by INSIGHT_PROVIDER (default `adaption`). A missing Adaption key
 * falls through to Nebius, so an unwired secret degrades instead of breaking the button.
 */
function chooseProvider(env) {
  if ((env.INSIGHT_PROVIDER || 'adaption') === 'adaption' && env.ADAPTION_API_KEY) {
    return { name: 'adaption', key: env.ADAPTION_API_KEY }
  }
  if (env.TOKEN_FACTORY_KEY) return { name: 'nebius', key: env.TOKEN_FACTORY_KEY }
  return null
}

function buildRequest(provider, env, summary) {
  const input = `Here is my cognitive state data:\n${JSON.stringify(summary, null, 2)}\n\nGive me my insight now.`
  if (provider.name === 'adaption') {
    return {
      // Only /responses accepts the retention flags; /chat/completions rejects them.
      url: `${env.ADAPTION_BASE_URL || 'https://api.prod.adaptionlabs.ai/api/v1'}/responses`,
      body: {
        model: env.ADAPTION_MODEL || ADAPTION_MODEL_DEFAULT,
        instructions: SYSTEM_PROMPT,
        input: [{ role: 'user', content: input }],
        max_output_tokens: MAX_OUTPUT_TOKENS,
        temperature: TEMPERATURE,
        store: false,
        agentic_memory: false,
        self_improvement: false,
        tool_choice: 'none',
      },
    }
  }
  return {
    url: 'https://api.tokenfactory.nebius.com/v1/chat/completions',
    body: {
      model: NEBIUS_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: input },
      ],
      max_tokens: MAX_OUTPUT_TOKENS,
      temperature: TEMPERATURE,
      chat_template_kwargs: { enable_thinking: false },
    },
  }
}

function readText(provider, data) {
  if (provider.name === 'nebius') return data?.choices?.[0]?.message?.content ?? ''
  return (data?.output ?? [])
    .filter((item) => item.type === 'message')
    .flatMap((item) => item.content ?? [])
    .filter((part) => part.type === 'output_text')
    .map((part) => part.text)
    .join('')
}

const fail = (status, error) => ({ status, body: { error } })
const UNAVAILABLE = 'Insight is unavailable right now. Please try again later.'

/** Handles one POST. `reserve` and `fetchImpl` are replaceable in tests. */
export async function handleInsight({ body, ip, env, reserve = reserveInsight, fetchImpl = fetch }) {
  const summary = parseSummary(body)
  if (!summary) return fail(400, 'Unexpected insight data. Refresh the page and try again.')

  const provider = chooseProvider(env)
  if (!provider) return fail(503, UNAVAILABLE)

  // Counted before the model is called, so parallel requests cannot slip past the cap.
  try {
    const secret = createHash('sha256').update(`nd-cognitive-os/insight|${provider.key}`).digest()
    if (!(await reserve({ ip, env, secret }))) {
      return fail(429, 'Insight limit reached for today. Please try again tomorrow.')
    }
  } catch (err) {
    console.error('insight: could not count the request', err.message)
    return fail(503, UNAVAILABLE)
  }

  try {
    const request = buildRequest(provider, env, summary)
    const response = await fetchImpl(request.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.key}` },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) {
      console.error(`insight: ${provider.name} answered ${response.status}`)
      return fail(502, UNAVAILABLE)
    }
    const insight = readText(provider, await response.json()).trim()
    return insight ? { status: 200, body: { insight } } : fail(502, UNAVAILABLE)
  } catch (err) {
    console.error(`insight: ${provider.name} call failed`, err.name)
    return fail(502, UNAVAILABLE)
  }
}
