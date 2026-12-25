/**
 * Daily caps on model calls, per visitor and for the whole app.
 *
 * With DATABASE_URL set the counts live in Postgres, hold across every server
 * instance, and fail closed. Without it they live in memory: that still slows a
 * single visitor, but resets on a cold start and is separate on each instance.
 */
import { createHmac } from 'node:crypto'
import { neon } from '@neondatabase/serverless'

export const VISITOR_DAILY_LIMIT = 30
export const GLOBAL_DAILY_LIMIT = 500
const DB_TIMEOUT_MS = 5_000
/** Visitor keys are 64 hex characters, so this name can never collide with one. */
const GLOBAL_KEY = 'global'

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS insight_usage (
  day date NOT NULL,
  visitor_hash text NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, visitor_hash)
)`
const DELETE_OLD = 'DELETE FROM insight_usage WHERE day < $1::date - 7'

// One statement, so both caps hold under concurrent requests: each upsert locks its row
// and re-checks the cap. The app-wide row is only touched once the visitor row passed.
const RESERVE = `WITH visitor AS (
  INSERT INTO insight_usage AS u (day, visitor_hash, count) VALUES ($1::date, $2, 1)
  ON CONFLICT (day, visitor_hash) DO UPDATE SET count = u.count + 1 WHERE u.count < $3::int
  RETURNING u.count
), total AS (
  INSERT INTO insight_usage AS u (day, visitor_hash, count) SELECT $1::date, $4, 1 FROM visitor
  ON CONFLICT (day, visitor_hash) DO UPDATE SET count = u.count + 1 WHERE u.count < $5::int
  RETURNING u.count
)
SELECT EXISTS (SELECT 1 FROM total) AS allowed`

/** One IPv6 connection owns a whole /64, so count the network rather than each address. */
export function visitorNetwork(ip) {
  const clean = ip.trim().toLowerCase()
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(clean)
  if (mapped) return mapped[1]
  if (!clean.includes(':')) return clean || 'unknown'
  const [head, tail] = clean.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length)
  return [...left, ...Array(zeros).fill('0'), ...right]
    .slice(0, 4)
    .map((part) => part.replace(/^0+(?=.)/, ''))
    .join(':')
}

/** Keyed hash, never the address itself. It includes the day, so days cannot be linked. */
const visitorHash = (ip, day, secret) =>
  createHmac('sha256', secret).update(`${day}|${visitorNetwork(ip)}`).digest('hex')

export function createDatabaseLimiter(query) {
  let ready
  const prepare = (day) => {
    // Two first requests can race on CREATE TABLE IF NOT EXISTS; the loser succeeds on a retry.
    ready ??= query(CREATE_TABLE)
      .catch(() => query(CREATE_TABLE))
      .then(() => query(DELETE_OLD, [day]))
      .catch((err) => {
        ready = undefined
        throw err
      })
    return ready
  }
  return async (hash, day) => {
    await prepare(day)
    const [row] = await query(RESERVE, [day, hash, VISITOR_DAILY_LIMIT, GLOBAL_KEY, GLOBAL_DAILY_LIMIT])
    return row?.allowed === true
  }
}

export function createMemoryLimiter() {
  let today = ''
  let counts = new Map()
  return async (hash, day) => {
    if (day !== today) {
      today = day
      counts = new Map()
    }
    const mine = counts.get(hash) ?? 0
    const total = counts.get(GLOBAL_KEY) ?? 0
    if (mine >= VISITOR_DAILY_LIMIT || total >= GLOBAL_DAILY_LIMIT) return false
    counts.set(hash, mine + 1)
    counts.set(GLOBAL_KEY, total + 1)
    return true
  }
}

let limiter

/** Counts one call. Resolves false at a cap, and throws when the count cannot be stored. */
export async function reserveInsight({ ip, env, secret }) {
  if (!limiter) {
    if (env.DATABASE_URL) {
      const sql = neon(env.DATABASE_URL)
      limiter = createDatabaseLimiter((text, params = []) =>
        sql.query(text, params, { fetchOptions: { signal: AbortSignal.timeout(DB_TIMEOUT_MS) } }),
      )
    } else {
      console.warn('insight: DATABASE_URL is not set, so daily limits reset with each server instance')
      limiter = createMemoryLimiter()
    }
  }
  const day = new Date().toISOString().slice(0, 10)
  return limiter(visitorHash(ip, day, secret), day)
}
