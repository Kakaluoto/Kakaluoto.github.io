/*!
 * Back-to-top scroll indicator.
 *
 * Originally a jQuery snippet ($(window).scroll / $('.back-to-top').click).
 * Butterfly 5 no longer ships jQuery, and loading 89 KB of jQuery for 20 lines
 * of scroll handling is not worth it, so this is the same behaviour rewritten
 * against the DOM with requestAnimationFrame. Threshold (500px), the
 * sliding top offset and the 600ms animated scroll are unchanged.
 */
(function () {
  'use strict'

  var SHOW_AFTER = 500
  var HIDDEN_TOP = '-999px'
  var SHOWN_TOP = '-200px'
  var DURATION = 600

  var button = document.querySelector('.back-to-top')
  if (!button) return

  var visible = false

  function scrollTop () {
    return window.pageYOffset || document.documentElement.scrollTop || 0
  }

  function onScroll () {
    var shouldShow = scrollTop() > SHOW_AFTER
    if (shouldShow === visible) return
    visible = shouldShow
    button.style.top = shouldShow ? SHOWN_TOP : HIDDEN_TOP
  }

  // easeInOutQuad, the closest match for jQuery's default "swing" easing
  function ease (p) {
    return p < 0.5 ? 2 * p * p : -1 + (4 - 2 * p) * p
  }

  function toTop () {
    var start = scrollTop()
    if (start <= 0) return

    var startTime = null

    function step (now) {
      if (startTime === null) startTime = now
      var progress = Math.min((now - startTime) / DURATION, 1)
      window.scrollTo(0, Math.round(start * (1 - ease(progress))))
      if (progress < 1) window.requestAnimationFrame(step)
    }

    window.requestAnimationFrame(step)
  }

  window.addEventListener('scroll', onScroll, { passive: true })
  button.addEventListener('click', toTop)
  onScroll()
})()
