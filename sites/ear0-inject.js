// 耳聆网(ear0.com),运行在页面上下文(MAIN world)。
// 站点的 playSound() 会用 Howler 创建播放器,并存进全局数组 window.sounds['sound' + id]。
// 播放过的音效都在这个数组里,试听地址就是 Howl 对象的 _src。
// 这里只读取这些对象、按需暂停,不自己发起任何请求。
(() => {
  const REQ = 'ear0-sfx-collector-req';
  const RES = 'ear0-sfx-collector-res';

  const getSound = (id) => {
    try {
      const list = window.sounds;
      return (list && list['sound' + id]) || null;
    } catch (_) {
      return null;
    }
  };

  // Howler 加载前 _src 是 [mp3, ogg] 数组,选定格式后变成字符串
  const srcOf = (sound) => {
    const src = sound && sound._src;
    if (typeof src === 'string') return src;
    if (Array.isArray(src)) return src.find((s) => typeof s === 'string' && /type=mp3|\.mp3(\?|$)/i.test(s)) || src.find((s) => typeof s === 'string') || null;
    return null;
  };

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.source !== REQ) return;
    const sound = getSound(d.id);
    const reply = { source: RES, reqId: d.reqId, exists: !!sound, url: null, playing: false };
    try {
      // 代点播放按钮:按钮的 href 是 javascript:void(0),从扩展这边点会被浏览器拦下并记一条错误(不影响功能),所以改在页面里点
      if (d.type === 'play') {
        const control = [...document.querySelectorAll('[onclick*="playSound("]')].find((c) => new RegExp(`playSound\\(\\s*['"]?${d.id}\\b`).test(c.getAttribute('onclick')));
        if (control) { control.click(); reply.clicked = true; }
      }
      if (sound) {
        if (d.type === 'pause') sound.pause(); // 还在加载时 Howler 会把暂停排进队列,加载完再执行
        reply.url = srcOf(sound);
        reply.playing = d.type === 'pause' ? false : !!sound.playing();
      }
    } catch (_) {}
    window.postMessage(reply, '*');
  });
})();
