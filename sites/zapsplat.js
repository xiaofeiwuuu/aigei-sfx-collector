// Zapsplat(zapsplat.com)免费音效站。站点自己的下载要先登录,免费账号还要等倒计时。
// 这里加「直接下载」:一点就把页面上正在试听的那份 MP3 存下来,文件名带上音效名称。
// 试听地址写在播放器的 data-mp3 里,不需要先播放。
// 凡是页面上能试听的都加按钮,存下来的就是试听的那一份。其中两类在「下载本页全部」时跳过,只能逐条点:
//   音效包卡片(播放器放的是整包的预览串烧,不是包里的单个音效)、带皇冠的付费(Premium)内容。
// 注意:站点的免费授权要求署名(标注 zapsplat.com);付费内容要购买后才能正式使用。
(() => {
  const PLAYER = '.zs-audio-player[data-mp3]';
  SFX.start({
    folder: 'zapsplat',
    urlFallback: true,
    gap: [700, 600],
    css: `
/* 站点给操作区里所有 button 定了 48px 方形、透明底,这里把尺寸和各状态的颜色都钉住 */
.sound-effect-container .sfx-dl{flex:none;width:auto!important;min-width:0!important;height:26px!important;padding:0 13px!important;margin:0 8px;background:#FF3B30!important;color:#fff!important;vertical-align:middle;position:relative;z-index:3}
.sound-effect-container .sfx-dl:hover{background:#FF453A!important}
.sound-effect-container .sfx-dl[data-state=busy]{background:#E9E9EB!important;color:#6E6E73!important}
.sound-effect-container .sfx-dl[data-state=ok]{background:#34C759!important}
.sound-effect-container .sfx-dl[data-state=fail]{background:#FFE5E3!important;color:#D70015!important}
.sound-effect-container.small-format .sound-effect-title:has(.sfx-dl){display:flex;align-items:center;justify-content:space-between;gap:10px}
.sound-effect-container.small-format .sound-effect-title .sfx-dl{margin:0}
.sound-effect-actions-container:has(.sfx-dl){align-items:center}
`,
    findItems() {
      const items = [];
      document.querySelectorAll(PLAYER).forEach((player) => {
        const el = player.closest('.sound-effect-container');
        const url = player.dataset.mp3;
        if (!el || !/^https?:/.test(url)) return;
        const premium = player.dataset.premium === '1' || el.classList.contains('premium-item');
        // 音效包(列表里的卡片、包详情页顶部)的播放器放的是整包预览
        const pack = el.classList.contains('sound-pack-archive-card') || !!el.querySelector(':scope .pack-header') || /sound-effect-pack-previews\//.test(url);
        items.push({ id: player.dataset.id || url.split('/').pop().replace(/\.\w+$/, ''), el, url, extra: pack || premium });
      });
      return items;
    },
    title({ el }) {
      return (el.querySelector('.sound-effect-title a, .sound-effect-title')?.textContent || document.querySelector('h1')?.textContent || '').trim();
    },
    place({ el }, btn) {
      // 有站点自己的下载按钮时放在它前面;包详情页里的小条目没有操作区,放在标题右边
      const actions = el.querySelector('.sound-effect-actions-container');
      const title = el.querySelector('.sound-effect-title');
      if (actions) actions.prepend(btn);
      else if (title) title.append(btn);
      else return false;
      return '直接下载';
    },
    capture: ({ url }) => url,
  });
})();
