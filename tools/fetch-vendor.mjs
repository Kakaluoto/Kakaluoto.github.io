// Fetch the third-party assets used by the blog into source/libs so the site
// no longer depends on cdn.jsdelivr.net at runtime.
//
// Usage: node tools/fetch-vendor.mjs
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const libDir = path.join(root, 'source', 'libs')

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

async function get (url) {
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60000) })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  return Buffer.from(await res.arrayBuffer())
}

async function save (rel, buf) {
  const dest = path.join(libDir, rel)
  await fs.mkdir(path.dirname(dest), { recursive: true })
  await fs.writeFile(dest, buf)
  console.log(`  ${(buf.length / 1024).toFixed(1).padStart(8)} KB  ${rel}`)
}

const files = [
  // Font Awesome 7.3.1 (same build currently resolved by @latest)
  ['fontawesome/css/all.min.css', 'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@7.3.1/css/all.min.css'],
  // APlayer 1.10.1 (already in node_modules, pinned here for a single source of truth)
  ['aplayer/APlayer.min.css', 'https://cdn.jsdelivr.net/npm/aplayer@1.10.1/dist/APlayer.min.css'],
  ['aplayer/APlayer.min.js', 'https://cdn.jsdelivr.net/npm/aplayer@1.10.1/dist/APlayer.min.js'],
  // MetingJS 1.2.0 (pairs with APlayer 1.10)
  ['meting/Meting.min.js', 'https://cdn.jsdelivr.net/npm/meting@1.2.0/dist/Meting.min.js'],
  // PJAX 0.2.8
  ['pjax/pjax.min.js', 'https://cdn.jsdelivr.net/npm/pjax@0.2.8/pjax.min.js'],
  // Fancybox 3.5.7
  ['fancybox/jquery.fancybox.min.css', 'https://cdn.jsdelivr.net/npm/@fancyapps/fancybox@3.5.7/dist/jquery.fancybox.min.css'],
  ['fancybox/jquery.fancybox.min.js', 'https://cdn.jsdelivr.net/npm/@fancyapps/fancybox@3.5.7/dist/jquery.fancybox.min.js'],
  // Valine 1.5.3
  ['valine/Valine.min.js', 'https://cdn.jsdelivr.net/npm/valine@1.5.3/dist/Valine.min.js'],
  // social-share.js 1.0.16
  ['social-share/social-share.min.js', 'https://cdn.jsdelivr.net/npm/social-share.js@1.0.16/dist/js/social-share.min.js'],
  ['social-share/share.min.css', 'https://cdn.jsdelivr.net/npm/social-share.js@1.0.16/dist/css/share.min.css'],
  ['social-share/fonts/iconfont.eot', 'https://cdn.jsdelivr.net/npm/social-share.js@1.0.16/dist/fonts/iconfont.eot'],
  ['social-share/fonts/iconfont.svg', 'https://cdn.jsdelivr.net/npm/social-share.js@1.0.16/dist/fonts/iconfont.svg'],
  ['social-share/fonts/iconfont.ttf', 'https://cdn.jsdelivr.net/npm/social-share.js@1.0.16/dist/fonts/iconfont.ttf'],
  ['social-share/fonts/iconfont.woff', 'https://cdn.jsdelivr.net/npm/social-share.js@1.0.16/dist/fonts/iconfont.woff'],
  // butterfly-extsrc 1.1.6 (fireworks / fluttering ribbon)
  ['extsrc/fireworks.min.js', 'https://cdn.jsdelivr.net/npm/butterfly-extsrc@1.1.6/dist/fireworks.min.js'],
  ['extsrc/canvas-fluttering-ribbon.min.js', 'https://cdn.jsdelivr.net/npm/butterfly-extsrc@1.1.6/dist/canvas-fluttering-ribbon.min.js'],
  // instant.page 5.2.0
  ['instantpage/instantpage.min.js', 'https://cdn.jsdelivr.net/npm/instant.page@5.2.0/instantpage.min.js'],
  // busuanzi 2.3
  ['busuanzi/busuanzi.pure.mini.js', 'https://busuanzi.ibruce.info/busuanzi/2.3/busuanzi.pure.mini.js']
]

console.log('Downloading pinned libraries...')
for (const [rel, url] of files) {
  await save(rel, await get(url))
}

// Font Awesome web fonts: read the @font-face URLs out of the CSS we just saved.
console.log('\nDownloading Font Awesome webfonts...')
const faCssPath = path.join(libDir, 'fontawesome/css/all.min.css')
const faCss = await fs.readFile(faCssPath, 'utf8')
const fontUrls = [...new Set([...faCss.matchAll(/url\((['"]?)([^)'"]+)\1\)/g)].map(m => m[2]))]
  .filter(u => /\.(woff2?|ttf|eot)(\?|$)/i.test(u))
for (const u of fontUrls) {
  const name = path.basename(new URL(u, 'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@7.3.1/css/all.min.css').pathname)
  const abs = new URL(u, 'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@7.3.1/css/all.min.css').href
  await save(`fontawesome/webfonts/${name}`, await get(abs))
}

// MathJax 3.2.2: the combined TeX+MathML+CHTML bundle plus the CHTML web fonts.
// The bundle resolves fonts relative to its own URL, so keep the es5 layout.
console.log('\nDownloading MathJax 3.2.2 (this is the big one)...')
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'mathjax-'))
const tgz = path.join(tmp, 'mathjax.tgz')
await fs.writeFile(tgz, await get('https://registry.npmjs.org/mathjax/-/mathjax-3.2.2.tgz'))
execFileSync('tar', ['-xzf', tgz, '-C', tmp], { stdio: 'inherit' })
const es5Src = path.join(tmp, 'package', 'es5')
const es5Dest = path.join(libDir, 'mathjax', 'es5')
await fs.cp(es5Src, es5Dest, { recursive: true })

// Keep only what the CHTML bundle can actually ask for: the combined
// TeX+MathML+CHTML bundle, CHTML web fonts, TeX extensions, menu and a11y.
// Drop the other prebuilt bundles and the 3.8 MB speech engine.
for (const entry of await fs.readdir(es5Dest)) {
  if (entry.endsWith('.js') && entry !== 'tex-mml-chtml.js') {
    await fs.rm(path.join(es5Dest, entry), { force: true })
  }
}
for (const extra of ['sre']) {
  await fs.rm(path.join(es5Dest, extra), { recursive: true, force: true })
}
await fs.rm(path.join(es5Dest, 'output', 'svg'), { recursive: true, force: true })
await fs.rm(path.join(es5Dest, 'output', 'svg.js'), { force: true })

await fs.rm(tmp, { recursive: true, force: true })
console.log('  copied es5/ -> libs/mathjax/es5/ (pruned to CHTML bundle + fonts)')

// Record what was vendored.
const manifest = {
  generatedAt: new Date().toISOString(),
  vendored: {
    '@fortawesome/fontawesome-free': '7.3.1',
    aplayer: '1.10.1',
    meting: '1.2.0',
    pjax: '0.2.8',
    '@fancyapps/fancybox': '3.5.7',
    valine: '1.5.3',
    'social-share.js': '1.0.16',
    'butterfly-extsrc': '1.1.6',
    'instant.page': '5.2.0',
    busuanzi: '2.3',
    mathjax: '3.2.2'
  }
}
await fs.writeFile(path.join(root, 'tools', 'vendor-manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log('\nDone.')
