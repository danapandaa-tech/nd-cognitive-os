/**
 * Vercel Serverless Function: POST /api/tokenfactory/chat/completions
 * Server side of the Insight feature. It accepts only the validated state summary;
 * server/insight.js owns the prompt, the model, the vendor choice and the limits.
 */
import { handleInsight } from '../../../server/insight.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  let body = null
  try {
    body = req.body // Vercel parses on access and throws on malformed JSON.
  } catch {
    // Left null, which is refused as invalid.
  }
  // Vercel sets these headers itself and discards any value the visitor sends.
  const ip = req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip'] || req.socket?.remoteAddress || ''
  const result = await handleInsight({ body, ip: ip.split(',')[0], env: process.env })
  res.setHeader('Cache-Control', 'no-store')
  return res.status(result.status).json(result.body)
}
