import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const background = readFileSync(new URL('../src/landing/background.png', import.meta.url))
const viteConfig = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8')

test('Loading screen uses the landing background image', () => {
  const match = html.match(
    /<img src="data:image\/png;base64,([^"]+)" alt="" fetchpriority="high" \/>/,
  )
  assert.ok(match, 'built loading screen embeds the PNG landing background')
  assert.deepEqual(
    Buffer.from(match[1], 'base64'),
    background,
    'loading background matches src/landing/background.png',
  )
  assert.match(
    viteConfig,
    /src\/landing\/background\.png/,
    'each build resolves the loading background from src/landing/background.png',
  )
  assert.match(html, /<section id="loading" aria-labelledby="title">/)
  assert.match(html, /id="progress"/)
})
