/*!
 * Meting 播放器：API 兜底 + pjax 后补初始化
 *
 * 1) API 兜底
 *    MetingJS 默认的 api.i-meto.com 早已停服，请求会一直等到超时，表现为
 *    "播放器一直转圈"。这里在 MetingJS 之前写好 window.meting_api，
 *    并在 5s / 15s 后仍没有播放器时切到备用镜像。
 *
 * 2) pjax 后补初始化
 *    Butterfly 的 pjax 只替换 #body-wrap，而 MetingJS 只在 DOMContentLoaded
 *    跑一次 loadMeting()。文章里的 <div class="aplayer" data-id="..."> 在
 *    换页后是全新的节点，不会有人初始化它 —— 于是从导航点进 /music/ 时歌单
 *    是空的，直接刷新该页反而正常。
 *
 *    以前用 {% meting %} 标签时之所以正常，是因为它生成的是文章内的内联
 *    <script>，pjax 换页后会被重新执行。
 *
 *    这里在 pjax:complete 时只初始化**还没被初始化过**的 .aplayer 节点，
 *    直接调 APlayer，不走 loadMeting()，避免把右下角常驻播放器一起重建
 *    （那样会把正在播的歌打断）。
 *
 * 本文件必须在 APlayer.min.js / Meting.min.js 之前加载（defer 顺序）。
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

  // 换歌单时换这个 id；默认取页面上第一个播放器的 data-id
  var DEFAULT_PLAYLIST = '498105854'

  function hasPlayer (el) {
    return !!(el && el.querySelector('.aplayer-body'))
  }

  function retryApi () {
    var el = document.querySelector('.aplayer[data-id]')
    if (hasPlayer(el) || index >= APIS.length - 1) return
    index += 1
    window.meting_api = APIS[index]
    if (typeof window.loadMeting === 'function') window.loadMeting()
  }

  function buildApiUrl (el) {
    var api = window.meting_api || APIS[0]
    return api
      .replace(':server', el.getAttribute('data-server') || 'netease')
      .replace(':type', el.getAttribute('data-type') || 'playlist')
      .replace(':id', el.getAttribute('data-id') || DEFAULT_PLAYLIST)
      .replace(':auth', '')
      .replace(':r', Math.random())
  }

  function initOne (el) {
    if (!el || el.getAttribute('data-meting-ready') === '1') return
    if (!el.getAttribute('data-id')) return
    if (hasPlayer(el)) {                       // MetingJS 已经处理过
      el.setAttribute('data-meting-ready', '1')
      return
    }
    if (typeof window.APlayer !== 'function') return

    el.setAttribute('data-meting-ready', '1')

    fetch(buildApiUrl(el), { credentials: 'omit' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status)
        return res.json()
      })
      .then(function (audio) {
        if (!audio || !audio.length) return
        var attr = function (name) { return el.getAttribute('data-' + name) }
        new window.APlayer({
          container: el,
          audio: audio,
          fixed: attr('fixed') === 'true',
          mini: attr('mini') === 'true',
          autoplay: attr('autoplay') === 'true',
          mutex: attr('mutex') !== 'false',
          theme: attr('theme') || '#2980b9',
          lrcType: attr('lrcType') !== null ? Number(attr('lrcType')) : (audio[0].lrc ? 3 : 0),
          listMaxHeight: attr('listmaxheight') || null,
          preload: attr('preload') || 'auto',
          storageName: 'metingjs'
        })
      })
      .catch(function () {
        // 拿不到歌单就保持原样，不抛出中断后续逻辑
        el.setAttribute('data-meting-ready', '0')
      })
  }

  function initPendingPlayers () {
    var els = document.querySelectorAll('.aplayer[data-id]')
    for (var i = 0; i < els.length; i++) initOne(els[i])
  }

  window.addEventListener('load', function () {
    setTimeout(retryApi, 5000)
    // 兜底：MetingJS 自己没跑起来（脚本异常等）时，4s 后自己把漏掉的播放器建起来。
    // 正常情况此刻元素里已经有 .aplayer-body，initOne 会直接跳过，不会重复创建。
    setTimeout(initPendingPlayers, 4000)
  })
  setTimeout(retryApi, 15000)

  // pjax 换页后补初始化（首次进入页面时 MetingJS 自己会处理）
  if (!window.__metingPjaxBound) {
    window.__metingPjaxBound = true
    document.addEventListener('pjax:complete', function () {
      // 等 pjax 把节点插进 DOM 再处理
      setTimeout(initPendingPlayers, 0)
      setTimeout(initPendingPlayers, 300)
    })
  }
})()
