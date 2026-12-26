// Pixabay「快速下载」:和其他网站一样,保存的是试听用的那份音频,不经过站点自己的下载流程(那个要先过人机验证,很慢)。
// 试听地址不在页面里,要播放时才出现。所以:
//   - 监听页面发出的音频请求,把它记到刚刚被点了播放的那一条上;
//   - 点「快速下载」时,这条已经试听过就直接下,没试听过就替你点一下播放、拿到地址后马上暂停。
// 只做逐条下载,不提供整页批量。
(() => {
  const ROW = '[class^="audioRow--"]';
  const PLAY_BTN = 'button[class^="playOverlay--"], button:has([aria-label="Play"]), button:has([aria-label="Pause"])';
  const AUDIO_URL = /\.(mp3|m4a|ogg|wav|aac|flac)(\?|#|$)/i;

  const urls = new WeakMap(); // 音效行 → 试听地址
  let lastPlay = null;        // 最近一次被点播放的行 { el, at }

  // 捕获阶段旁观播放按钮的点击(你自己点的、扩展代点的都算)
  document.addEventListener('click', (e) => {
    const row = e.target.closest?.(PLAY_BTN)?.closest(ROW) || e.target.closest?.('[class^="thumbnail--"]')?.closest(ROW);
    if (row) lastPlay = { el: row, at: performance.now() };
  }, true);

  // 页面发出的音频请求:归到 20 秒内最近被点播放的那一行
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!AUDIO_URL.test(entry.name) && entry.initiatorType !== 'audio') continue;
      if (!/^https?:/.test(entry.name)) continue;
      if (!lastPlay || entry.startTime < lastPlay.at - 100 || entry.startTime > lastPlay.at + 20000) continue;
      if (!urls.has(lastPlay.el)) urls.set(lastPlay.el, entry.name);
    }
  }).observe({ type: 'resource', buffered: false });

  const playButton = (row) => row.querySelector(PLAY_BTN);
  const isPlaying = (row) => { const b = playButton(row); return !!b && !b.querySelector('[aria-label="Play"]'); };

  SFX.start({
    folder: 'pixabay',
    direct: true,   // 音频在 CDN 上,交给浏览器的下载管理器按地址下
    noBulk: true,
    css: `
.sfx-dl.sfx-px{margin:0 6px 0 2px;flex:none;align-self:center}
`,
    findItems() {
      const items = [];
      document.querySelectorAll(ROW).forEach((el) => {
        const link = el.querySelector('a[class^="title--"][href], a[href*="/sound-effects/"][href$="/"]');
        const id = link?.getAttribute('href').match(/-(\d+)\/?$/)?.[1];
        if (id && playButton(el)) items.push({ id, el, link });
      });
      return items;
    },
    title: ({ link }) => link.textContent.trim(),
    place({ el }, btn) {
      // 放在站点自己的下载按钮左边
      const dl = el.querySelector('button:has([aria-label="Download"])');
      const actions = el.querySelector('[class^="actionButtons--"]');
      if (!dl && !actions) return false;
      btn.classList.add('sfx-px');
      const anchor = dl && (dl.closest('[class^="triggerWrapper--"]') || dl);
      if (anchor) anchor.before(btn); else actions.append(btn);
      return '快速下载';
    },
    async capture({ el }, onStage) {
      if (urls.has(el)) return urls.get(el);
      const wasPlaying = isPlaying(el);
      if (wasPlaying) return null; // 正在播放却没记到地址(比如扩展是播放之后才装上的):让它先停下再试
      onStage('试听中…');
      playButton(el)?.click();
      for (let i = 0; i < 75 && !urls.has(el); i++) await SFX.sleep(200);
      if (isPlaying(el)) playButton(el)?.click(); // 拿到地址(或超时)后停止播放
      return urls.get(el) || null;
    },
  });
})();
