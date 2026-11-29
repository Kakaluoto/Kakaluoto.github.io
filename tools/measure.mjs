import { performance } from 'node:perf_hooks'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const pages = process.argv.slice(2)
if (!pages.length) {
  pages.push('https://kakaluoto.github.io/')
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function fetchTimed (url, timeout = 30000) {
  const t0 = performance.now()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeout)
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': UA, 'accept-encoding': 'gzip, br', accept: '*/*' },
      redirect: 'follow',
      signal: ctrl.signal
    })
    let first = null
    let bytes = 0
    for await (const chunk of r.body) {
      if (first === null) first = performance.now() - t0
      bytes += chunk.length
    }
    return {
      url,
      finalUrl: r.url,
      status: r.status,
      ttfb: first,
      total: performance.now() - t0,
      bytes,
      headers: Object.fromEntries(r.headers)
    }
  } catch (e) {
    return { url, error: e.name + ': ' + e.message, total: performance.now() - t0 }
  } finally {
    clearTimeout(timer)
  }
}

function extractUrls (base, html) {
  const set = new Set()
  const add = raw => {
    if (!raw) return
    let u = raw.trim().replace(/&amp;/g, '&')
    if (!u || u.startsWith('data:') || u.startsWith('#') || u.startsWith('mailto:') || u.startsWith('javascript:')) return
    if (u.startsWith('//')) u = 'https:' + u
    try { u = new URL(u, base).href } catch { return }
    if (!/^https?:/.test(u)) return
    set.add(u.split('#')[0])
  }
  for (const m of html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) add(m[1])
  for (const m of html.matchAll(/<link[^>]*\shref="([^"]+)"/g)) add(m[1])
  for (const m of html.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)) add(m[1])
  for (const m of html.matchAll(/url\((['"]?)([^)'"]+)\1\)/g)) add(m[2])
  for (const m of html.matchAll(/srcset="([^"]+)"/g)) {
    for (const part of m[1].split(',')) add(part.trim().split(/\s+/)[0])
  }
  return [...set]
}

async function pool (items, n, fn) {
  const out = new Array(items.length)
  let i = 0
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) {
      const idx = i++
      out[idx] = await fn(items[idx])
    }
  }))
  return out
}

const fmt = n => n >= 1024 * 1024 ? (n / 1024 / 1024).toFixed(2) + ' MB' : (n / 1024).toFixed(1) + ' KB'

const report = []

for (const page of pages) {
  console.log('\n=== PAGE ' + page + ' ===')
  const nav = await fetchTimed(page)
  if (nav.error) {
    console.log('DOC ERROR', nav.error)
    continue
  }
  const html = await (await fetch(page, { headers: { 'user-agent': UA } })).text()
  console.log(`DOC status=${nav.status} ttfb=${Math.round(nav.ttfb)}ms total=${Math.round(nav.total)}ms bytes=${fmt(nav.bytes)} enc=${nav.headers['content-encoding'] || '-'} cache=${nav.headers['cache-control'] || '-'} server=${nav.headers.server || '-'} proto=${nav.headers[':status'] || ''}`)

  const urls = extractUrls(page, html)
  const results = await pool(urls, 8, u => fetchTimed(u, 25000))

  const ok = results.filter(r => !r.error && r.status < 400)
  const bad = results.filter(r => r.error || r.status >= 400)
  const totalBytes = ok.reduce((s, r) => s + r.bytes, 0)
  const byHost = {}
  for (const r of ok) {
    const h = new URL(r.url).hostname
    byHost[h] = byHost[h] || { count: 0, bytes: 0, slow: 0 }
    byHost[h].count++
    byHost[h].bytes += r.bytes
    byHost[h].slow = Math.max(byHost[h].slow, r.total)
  }

  console.log(`RESOURCES ${ok.length} ok / ${bad.length} failed; bytes=${fmt(totalBytes)}`)
  console.log('BY HOST:')
  for (const [h, v] of Object.entries(byHost).sort((a, b) => b[1].bytes - a[1].bytes)) {
    console.log(`  ${h.padEnd(52)} n=${String(v.count).padStart(2)}  ${fmt(v.bytes).padStart(9)}  slowest=${Math.round(v.slow)}ms`)
  }
  console.log('TOP 15 BY BYTES:')
  for (const r of ok.sort((a, b) => b.bytes - a.bytes).slice(0, 15)) {
    console.log(`  ${fmt(r.bytes).padStart(9)} ${String(Math.round(r.total)).padStart(6)}ms ${r.status} ${r.url}`)
  }
  if (bad.length) {
    console.log('FAILED:')
    for (const r of bad) console.log(`  ${r.error || 'HTTP ' + r.status} ${r.url}`)
  }
  const slow = ok.filter(r => r.total > 1000).sort((a, b) => b.total - a.total).slice(0, 10)
  if (slow.length) {
    console.log('SLOWEST:')
    for (const r of slow) console.log(`  ${Math.round(r.total)}ms ${fmt(r.bytes)} ${r.url}`)
  }

  report.push({ page, nav, totalBytes, count: ok.length, bad: bad.length, byHost })
  await sleep(500)
}

console.log('\n=== SUMMARY ===')
for (const r of report) {
  console.log(`${r.page}  docTTFB=${Math.round(r.nav.ttfb)}ms  req=${r.count}  bytes=${fmt(r.totalBytes)}  failed=${r.bad}`)
}
