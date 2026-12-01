/*!
 * 占位脚本，不执行任何逻辑。
 *
 * hexo-butterfly-clock-anzhiyu 默认会注入
 *   https://widget.qweather.net/simple/static/js/he-simple-common.js
 * 作为 ip_api。该域名已停止服务，而它是**阻塞加载**的 <script>，
 * 浏览器会一直等到连接超时，表现为"电子时钟一直转圈 / 页面加载卡住"。
 *
 * 在 _config.yml 里把 ip_api 指向本文件即可顶掉它；
 * 真正的定位与天气请求在 source/js/clock.js 里完成。
 */
