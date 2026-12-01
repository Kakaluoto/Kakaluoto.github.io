/*!
 * Meting API fallback for the APlayer/Meting player.
 *
 * The default api.i-meto.com endpoint has been offline for years: MetingJS waits
 * for the request to time out and the player simply never appears. This sets a
 * working API before MetingJS runs and, if no player body shows up within a
 * few seconds, re-runs MetingJS against the next mirror.
 *
 * Loaded (deferred) ahead of Meting.min.js from _config.butterfly.yml
 * inject.bottom, so `window.meting_api` is in place before Meting initialises.
 */
(function () {
  'use strict'

  var APIS = [
    'https://api.injahow.cn/meting/?server=:server&type=:type&id=:id&r=:r',
    'https://meting.mikus.ink/api?server=:server&type=:type&id=:id&r=:r',
    'https://meting.elysium-stack.cn/api?server=:server&type=:type&id=:id&r=:r'
  ]

  var index = 0
  window.meting_api = APIS[index]

  function hasPlayer () {
    var el = document.querySelector('.aplayer')
    return !!(el && el.querySelector('.aplayer-body'))
  }

  function retry () {
    if (hasPlayer() || index >= APIS.length - 1) return
    index += 1
    window.meting_api = APIS[index]
    if (typeof window.loadMeting === 'function') window.loadMeting()
  }

  window.addEventListener('load', function () {
    setTimeout(retry, 5000)
  })
  setTimeout(retry, 15000)
})()
