/*!
 * Defer the Live2D widget until after the page has loaded.
 *
 * hexo-helper-live2d injects its loader + init call right before </body>.
 * The widget and the model files (~600 KB) are not needed for first paint,
 * so we keep the exact same element but load it on the window `load` event.
 * Visual result is unchanged; it just appears a moment later.
 */
hexo.extend.filter.register('after_render:html', function (html) {
  return html.replace(
    /<script src="([^"]*\/live2dw\/lib\/L2Dwidget[^"]*)"><\/script><script>(L2Dwidget\.init\([\s\S]*?\));<\/script>/g,
    function (match, src, init) {
      return "<script>window.addEventListener('load',function(){var s=document.createElement('script');s.src='" + src + "';s.onload=function(){" + init + "};document.body.appendChild(s)});</script>"
    }
  )
}, 100)
