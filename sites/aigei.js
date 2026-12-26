// 爱给网(aigei.com)。取试听地址的顺序:
//   1) 这条已经手动试听过 → 站点不会再发请求,地址缓存在播放器对象上,由 aigei-inject.js 读出来;
//   2) 没试听过 → 点站点的播放按钮,等站点自己的回调把地址交出来(同样经 aigei-inject.js 转发)。
// 音频在 CDN 上且要求带 aigei.com 的 Referer,所以只能在页面里取字节,不能交给后台按地址下载。
const { sleep, askPage } = SFX;

let waiter = null; // 正在等地址的那一条
window.addEventListener('message', (e) => {
  if (e.source === window && e.data?.source === 'aigei-sfx-collector' && waiter) waiter(e.data.url);
});

async function findPlayBtn(li) {
  for (let i = 0; i < 15; i++) {
    const btn = li.querySelector('.audio-player-btn');
    if (btn) return btn;
    await sleep(200);
  }
  return null;
}

const previewCache = new Map(); // 音效 id → 本次页面里已取到的地址

async function capture({ id, el: li }) {
  if (previewCache.has(id)) return previewCache.get(id);
  let url = (await askPage('aigei-sfx-collector-req', 'aigei-sfx-collector-res', { type: 'getCachedUrl', itemId: id }, 600))?.url || null;
  if (!url) {
    const play = await findPlayBtn(li);
    if (!play) return null;
    url = await new Promise((resolve) => {
      const timer = setTimeout(() => { waiter = null; resolve(null); }, 8000);
      waiter = (u) => { clearTimeout(timer); waiter = null; resolve(u); };
      play.click();
    });
    if (url) setTimeout(() => play.click(), 300); // 再点一次暂停,避免多条同时播放
  }
  if (url) previewCache.set(id, url);
  return url;
}

SFX.start({
  folder: 'aigei',
  css: `
.sfx-dl.sfx-row{height:30px;max-width:200px;padding:0 14px;margin-left:8px;border-radius:15px;font-size:13px}
/* 热门卡片很窄:缩小并靠右 */
.sfx-dl.sfx-mini{float:right;height:22px;max-width:120px;padding:0 9px;margin-left:6px;border-radius:11px}
.sfx-dl.sfx-mini[data-state=busy]::before{width:8px;height:8px}
`,
  findItems: () => [...document.querySelectorAll('li.audio-item-box')].map((li) => ({ id: li.getAttribute('itemid'), el: li })),
  // 详情页的主音效没有 .title-name,退回用页面标题(去掉站点后缀)
  title: ({ el }) => el.querySelector('.title-name')?.title || document.title.split(' - ')[0].trim(),
  place({ el: li }, btn) {
    // 列表行(rowPc)放在下载按钮旁;热门卡片(boxPc)放在时长那一行
    const isBox = li.getAttribute('js-audio-wave-type') === 'boxPc';
    const host = isBox ? li.querySelector('.audio-item-row1 .info') : li.querySelector('.audio-download-box');
    if (!host) return false;
    btn.classList.add(isBox ? 'sfx-mini' : 'sfx-row');
    host.appendChild(btn);
  },
  capture,
});
