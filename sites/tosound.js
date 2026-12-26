// 淘声网(tosound.com)。它是聚合搜索站,每张卡片的试听地址直接写在播放器链接上
// (.player a,指向 preview.tosound.com),所以不需要先试听。
// 试听服务器不允许页面跨域读取字节,但也不校验来源,因此交给浏览器下载管理器按地址直接下。
const idIn = (root) => root.querySelector('[onclick*="sound_detail("], [onclick*="push_task("]')?.getAttribute('onclick').match(/\(\s*'([^']+)'/)?.[1] || null;
const previewOf = (card) => card?.querySelector('.player a[href*="preview"]')?.href || null;

function findItems() {
  const items = [];
  const cards = new Map(); // 音效 id → 卡片
  document.querySelectorAll('.soundcard').forEach((el) => {
    const id = idIn(el);
    if (!id || !previewOf(el)) return;
    cards.set(id, el);
    items.push({ id, el, card: el });
  });
  // 详情弹窗:内容每次打开都会重新加载;它本身没有试听地址,用页面上同一条卡片的
  const modal = document.querySelector('#sound-detail .content > *');
  const id = modal && idIn(modal);
  if (id && cards.has(id)) items.push({ id, el: modal, card: cards.get(id), extra: true });
  return items;
}

SFX.start({
  folder: 'tosound',
  direct: true,
  gap: [800, 700],
  css: `
/* 卡片:底部「详情 | 下载」按钮组的左边(两者都右浮动,排在后面的显示在左边) */
.soundcard .card{container:sfxcard/inline-size}
.sfx-dl.sfx-card{float:right;margin:2px 8px 0 0}
/* 窄卡片这一行放不下文字:缩成圆形图标,状态用转圈 / ✓ / ! 表示,完整文字在悬停提示里 */
@container sfxcard (max-width:372px){
  .sfx-dl.sfx-card{width:26px;padding:0}
  .sfx-dl.sfx-card .t{display:none}
  .sfx-dl.sfx-card::after{content:"";width:14px;height:14px;background:center/contain no-repeat url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 14' fill='none' stroke='white' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M7 1.5v8M3.6 6.3L7 9.7l3.4-3.4M2 12.5h10'/%3E%3C/svg%3E")}
  .sfx-dl.sfx-card[data-state=busy]::after{display:none}
  .sfx-dl.sfx-card[data-state=ok]::after,.sfx-dl.sfx-card[data-state=fail]::after{width:auto;height:auto;background:none;font-size:15px;line-height:1}
  .sfx-dl.sfx-card[data-state=ok]::after{content:"✓"}
  .sfx-dl.sfx-card[data-state=fail]::after{content:"!"}
}
/* 详情弹窗:左侧导航下面的整行大按钮 */
.sfx-dl.sfx-big{display:flex;width:100%;margin-top:16px}
`,
  findItems,
  title: ({ el, card }) => (el.querySelector('#sound-info h4')?.textContent || card.querySelector('.title a')?.title || '').trim(),
  place({ el, extra }, btn) {
    if (extra) {
      const nav = el.querySelector('.nav');
      if (!nav) return false;
      btn.classList.add('sfx-big', 'sfx-lg');
      nav.after(btn);
      return '直接下载试听';
    }
    const group = el.querySelector('.btn-group');
    if (!group) return false;
    btn.classList.add('sfx-card');
    group.after(btn);
  },
  capture: ({ card }) => previewOf(card),
});
