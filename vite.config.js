import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import fs from 'node:fs'
import path from 'node:path'
import { handleInsight } from './server/insight.js'

// Serves the Insight endpoint in development with the same code as the Vercel function.
function insightApi(env) {
  return {
    name: 'insight-api',
    configureServer(server) {
      server.middlewares.use('/api/tokenfactory/chat/completions', async (req, res) => {
        const send = (status, body) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(body))
        }
        if (req.method !== 'POST') return send(405, { error: 'Method not allowed' })
        let raw = ''
        for await (const chunk of req) raw += chunk
        let body = null
        try {
          body = JSON.parse(raw)
        } catch {
          // Left null, which is refused as invalid.
        }
        const result = await handleInsight({ body, ip: req.socket.remoteAddress ?? '', env })
        send(result.status, result.body)
      })
    }
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), insightApi(env)],
    server: {
      port: 3001,
      strictPort: true,
      open: false,
    },
    test: {
      environment: 'node',
      setupFiles: ['src/test/setup.js'],
      // Any immediate subfolder carrying its own package.json is a separate project
      // (creator-os-pilot, archetype-astro-compass, cosmic-astrology-portal...) whose
      // tests import aliases and dependencies that only resolve inside it. Listing them
      // by hand is how `npm test` broke again the moment a repo was cloned in, so the
      // exclusion is derived from the tree instead.
      exclude: ['**/node_modules/**', '.scratch/**', ...nestedProjects()],
    }
  }
})

function nestedProjects() {
  const root = process.cwd()
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules' && d.name !== 'src')
    .filter((d) => fs.existsSync(path.join(root, d.name, 'package.json')))
    .map((d) => `${d.name}/**`)
}
