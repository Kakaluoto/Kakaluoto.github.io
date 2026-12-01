/*!
 * 电子时钟卡片（替代 hexo-butterfly-clock-anzhiyu 自带的那份 clock.js）
 *
 * 原脚本的依赖全部失效，卡片会一直停在 loading 图：
 *   restapi.amap.com/v3/ip          → {"info":"USER_KEY_RECYCLED"}   内置 key 已回收
 *   devapi.qweather.com/v7/weather  → 403 account_suspension          内置 key 已停用
 *   widget.qweather.net/...         → 域名已停止服务（连接超时，且是阻塞脚本）
 *
 * 这里换成不需要任何密钥的组合：
 *   定位  ip.zxinc.org（中文城市名）+ ipwho.is / ipinfo.io（经纬度）
 *   天气  api.open-meteo.com（免密钥、开放 CORS，WMO 天气代码）
 *
 * 卡片外壳（.card-widget.card-clock）仍由插件注入，本脚本只负责填充
 * #hexo_electric_clock 内部，沿用原来的 class 名，所以样式完全不变。
 * 天气请求失败时只丢天气数值，时钟部分照常走动。
 */
;(function () {
  'use strict'

  var CFG = {
    defaultCity: '长沙',
    defaultLat: 28.19409,
    defaultLon: 112.982279,
    cacheKey: 'hexo-clock-weather',
    cacheTtl: 10 * 60 * 1000,
    ipTimeout: 3500,
    weatherTimeout: 7000
  }

  // WMO 天气代码 -> [中文描述, 和风图标编号]（图标编号对应本地 qweather-icons 字体）
  var WMO = {
    0: ['晴', '100'],
    1: ['晴间多云', '102'],
    2: ['多云', '101'],
    3: ['阴', '104'],
    45: ['雾', '501'],
    48: ['雾凇', '501'],
    51: ['毛毛雨', '309'],
    53: ['毛毛雨', '309'],
    55: ['毛毛雨', '309'],
    56: ['冻毛毛雨', '313'],
    57: ['冻毛毛雨', '313'],
    61: ['小雨', '305'],
    63: ['中雨', '306'],
    65: ['大雨', '307'],
    66: ['冻雨', '313'],
    67: ['冻雨', '313'],
    71: ['小雪', '400'],
    73: ['中雪', '401'],
    75: ['大雪', '402'],
    77: ['雪粒', '407'],
    80: ['阵雨', '300'],
    81: ['强阵雨', '301'],
    82: ['暴雨', '302'],
    85: ['阵雪', '407'],
    86: ['强阵雪', '407'],
    95: ['雷阵雨', '302'],
    96: ['雷阵雨伴冰雹', '304'],
    99: ['雷阵雨伴冰雹', '304']
  }

  // 图标 -> 颜色（沿用原插件的配色）
  var ICON_COLOR = {
    100: '#fdcc45',
    101: '#fe6976',
    102: '#fe7f5b',
    103: '#fe7f5b',
    104: '#fe7f5b',
    300: '#49b1f5',
    301: '#49b1f5',
    302: '#fdcc46',
    303: '#fdcc46',
    304: '#fdcc46',
    305: '#49b1f5',
    306: '#49b1f5',
    307: '#49b1f5',
    309: '#49b1f5',
    313: '#49b1f5',
    400: '#a3c2dc',
    401: '#a3c2dc',
    402: '#a3c2dc',
    407: '#a3c2dc',
    501: '#97acba',
    999: 'red'
  }

  var WIND_DIRS = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风']
  var WEEK = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']

  // ---------------------------------------------------------------- 工具

  function zeroPad (num, digit) {
    var zero = ''
    for (var i = 0; i < digit; i++) zero += '0'
    return (zero + num).slice(-digit)
  }

  function fetchJSON (url, timeout) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null
    var timer = setTimeout(function () { if (ctrl) ctrl.abort() }, timeout)
    return fetch(url, ctrl ? { signal: ctrl.signal } : {})
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status)
        return res.json()
      })
      .then(function (json) {
        clearTimeout(timer)
        return json
      }, function (err) {
        clearTimeout(timer)
        throw err
      })
  }

  // 谁先成功用谁；全部失败才 reject
  function firstSuccess (tasks) {
    return new Promise(function (resolve, reject) {
      var failed = 0
      tasks.forEach(function (task) {
        task().then(resolve, function () {
          failed += 1
          if (failed === tasks.length) reject(new Error('all failed'))
        })
      })
    })
  }

  function weatherOf (code) {
    var pair = WMO[code] || ['未知', '999']
    return { text: pair[0], icon: pair[1], color: ICON_COLOR[pair[1]] || '#000' }
  }

  function windDirOf (deg) {
    if (typeof deg !== 'number' || isNaN(deg)) return '—'
    return WIND_DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]
  }

  // ip.zxinc.org 的 location 形如 "中国\t江苏省\t\t南京市 中国联通\t公众宽带"
  // 注意只能按空格切分组，不能按 \s（\t 也是 \s，会切碎成 中国/江苏省/南京市）
  function cityFromZxinc (data) {
    var raw = (data && (data.location || data.country)) || ''
    var head = String(raw).split(' ')[0] || ''
    var parts = head.split('\t').filter(function (s) { return s })
    return parts.length ? parts[parts.length - 1] : ''
  }

  // ---------------------------------------------------------------- 缓存

  function readCache () {
    try {
      var raw = window.localStorage.getItem(CFG.cacheKey)
      if (!raw) return null
      var cached = JSON.parse(raw)
      if (!cached || !cached.at || (Date.now() - cached.at) > CFG.cacheTtl) return null
      return cached.data
    } catch (err) {
      return null
    }
  }

  function writeCache (data) {
    try {
      window.localStorage.setItem(CFG.cacheKey, JSON.stringify({ at: Date.now(), data: data }))
    } catch (err) { /* 隐私模式下写不了，忽略 */ }
  }

  // ---------------------------------------------------------------- 数据

  var IP_SOURCES = [
    // 中文城市名
    function () {
      return fetchJSON('https://ip.zxinc.org/api.php?type=json', CFG.ipTimeout).then(function (d) {
        var city = cityFromZxinc(d.data)
        if (!city) throw new Error('no city')
        return { city: city }
      })
    },
    // 经纬度
    function () {
      return fetchJSON('https://ipwho.is/', CFG.ipTimeout).then(function (d) {
        if (d.success === false || typeof d.latitude !== 'number') throw new Error('bad ipwho')
        return { city: d.city, lat: d.latitude, lon: d.longitude }
      })
    },
    function () {
      return fetchJSON('https://ipinfo.io/json', CFG.ipTimeout).then(function (d) {
        var loc = String(d.loc || '').split(',')
        if (loc.length !== 2) throw new Error('no loc')
        return { city: d.city, lat: parseFloat(loc[0]), lon: parseFloat(loc[1]) }
      })
    }
  ]

  function resolveLocation () {
    // 三个来源并行，成功的片段合并；城市名固定优先用中文源（zxinc），
    // 避免 ipwho.is / ipinfo.io 先返回时把 "Nanjing" 顶上去
    return new Promise(function (resolve) {
      var result = {}
      var pending = IP_SOURCES.length
      IP_SOURCES.forEach(function (source, index) {
        source().then(function (part) {
          if (index === 0 && part.city) result.cityZh = part.city
          if (part.city && !result.cityEn) result.cityEn = part.city
          if (typeof part.lat === 'number' && typeof result.lat !== 'number') {
            result.lat = part.lat
            result.lon = part.lon
          }
        }, function () {}).then(function () {
          pending -= 1
          if (pending === 0) {
            result.city = result.cityZh || result.cityEn || ''
            resolve(result)
          }
        })
      })
    })
  }

  function loadWeather (loc) {
    var lat = typeof loc.lat === 'number' ? loc.lat : CFG.defaultLat
    var lon = typeof loc.lon === 'number' ? loc.lon : CFG.defaultLon
    var url = 'https://api.open-meteo.com/v1/forecast' +
      '?latitude=' + lat + '&longitude=' + lon +
      '&current=temperature_2m,relative_humidity_2m,weather_code,wind_direction_10m' +
      '&timezone=auto'
    return fetchJSON(url, CFG.weatherTimeout).then(function (d) {
      var cur = d.current || {}
      var w = weatherOf(cur.weather_code)
      return {
        city: loc.city || CFG.defaultCity,
        text: w.text,
        icon: w.icon,
        color: w.color,
        temp: typeof cur.temperature_2m === 'number' ? Math.round(cur.temperature_2m) : '—',
        humidity: typeof cur.relative_humidity_2m === 'number' ? Math.round(cur.relative_humidity_2m) : '—',
        wind: windDirOf(cur.wind_direction_10m)
      }
    })
  }

  // ---------------------------------------------------------------- 渲染

  function clockMarkup () {
    return '' +
      '<div class="clock-row">' +
        '<span id="card-clock-clockdate" class="card-clock-clockdate"></span>' +
        '<span class="card-clock-weather"></span>' +
        '<span class="card-clock-humidity"></span>' +
      '</div>' +
      '<div class="clock-row">' +
        '<span id="card-clock-time" class="card-clock-time"></span>' +
      '</div>' +
      '<div class="clock-row">' +
        '<span class="card-clock-windDir"></span>' +
        '<span class="card-clock-location"></span>' +
        '<span id="card-clock-dackorlight" class="card-clock-dackorlight"></span>' +
      '</div>'
  }

  function paintWeather (box, w) {
    var weatherEl = box.querySelector('.card-clock-weather')
    if (weatherEl) {
      weatherEl.innerHTML = '<i class="qi-' + w.icon + '-fill" style="color: ' + w.color + '"></i> ' +
        w.text + ' <span>' + w.temp + '</span> ℃'
    }
    var humidityEl = box.querySelector('.card-clock-humidity')
    if (humidityEl) humidityEl.textContent = '💧 ' + w.humidity + '%'
    var windEl = box.querySelector('.card-clock-windDir')
    if (windEl) windEl.innerHTML = ' <i class="qi-gale"></i> ' + w.wind
    var locEl = box.querySelector('.card-clock-location')
    if (locEl) locEl.textContent = w.city
  }

  function startClock () {
    var timeEl = document.getElementById('card-clock-time')
    var dateEl = document.getElementById('card-clock-clockdate')
    var halfDayEl = document.getElementById('card-clock-dackorlight')
    if (!timeEl || !dateEl) return

    function tick () {
      var now = new Date()
      timeEl.innerHTML = zeroPad(now.getHours(), 2) + ':' + zeroPad(now.getMinutes(), 2) + ':' + zeroPad(now.getSeconds(), 2)
      dateEl.innerHTML = now.getFullYear() + '-' + zeroPad(now.getMonth() + 1, 2) + '-' + zeroPad(now.getDate(), 2) + ' ' + WEEK[now.getDay()]
      if (halfDayEl) halfDayEl.innerHTML = now.getHours() >= 12 ? ' P M' : ' A M'
    }

    tick()
    if (window.__hexoClockTimer) clearInterval(window.__hexoClockTimer)
    window.__hexoClockTimer = setInterval(tick, 1000)
  }

  // ---------------------------------------------------------------- 入口

  function init () {
    var box = document.getElementById('hexo_electric_clock')
    if (!box) return false

    var loading = document.getElementById('card-clock-loading')
    if (loading) loading.style.display = 'none'

    // 已经有内容就不再重建（pjax 返回时会重新执行本脚本）
    if (box.getAttribute('data-clock-ready') === '1') {
      startClock()
      return true
    }

    box.setAttribute('data-clock-ready', '1')
    box.innerHTML = clockMarkup()
    startClock()

    var placeholder = { city: CFG.defaultCity, text: '—', icon: '999', color: '#000', temp: '—', humidity: '—', wind: '—' }
    paintWeather(box, placeholder)

    var cached = readCache()
    if (cached) {
      paintWeather(box, cached)
      return true
    }

    resolveLocation()
      .then(function (loc) { return loadWeather(loc) })
      .catch(function () { return loadWeather({}) })
      .then(function (weather) {
        writeCache(weather)
        var target = document.getElementById('hexo_electric_clock')
        if (target) paintWeather(target, weather)
      })
      .catch(function () {
        // 天气拿不到就不显示数值，时钟照常走
      })

    return true
  }

  function boot () {
    if (init()) return
    // 插件注入的卡片外壳可能还没到，补几次
    ;[0, 200, 600, 1200].forEach(function (ms) {
      setTimeout(init, ms)
    })
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot)
  } else {
    boot()
  }

  // pjax 会换掉 #body-wrap（侧栏在里面），本脚本带 data-pjax 会重新执行，
  // 这里再兜一层，防止外壳已重置而脚本没跑到。
  if (!window.__hexoClockPjaxBound) {
    window.__hexoClockPjaxBound = true
    document.addEventListener('pjax:complete', function () {
      setTimeout(boot, 0)
    })
  }
})()
