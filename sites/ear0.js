// 耳聆网(ear0.com)。取试听地址的顺序:
//   1) 这条已经试听过 → 站点把播放器缓存在 window.sounds 里,由 ear0-inject.js 读出地址,直接下载;
//   2) 没试听过 → 替你点一下站点的播放按钮(自动试听),拿到地址后暂停并下载。
const { sleep, askPage } = SFX;
const ask = (type, id) => askPage('ear0-sfx-collector-req', 'ear0-sfx-collector-res', { type, id });

const idOf = (control) => (control.getAttribute('onclick') || '').match(/playSound\(\s*['"]?(\d+)/)?.[1] || null;

function findItems() {
  const items = [];
  const seen = new Set();
  document.querySelectorAll('[onclick*="playSound("]').forEach((control) => {
    const id = idOf(control);
    if (!id || seen.has(id)) return;
    const el = document.getElementById('sound' + id) || control.closest('.soundbox, .soundbox-full');
    if (!el) return;
    seen.add(id);
    items.push({ id, el, control });
  });
  return items;
}

async function capture(item, onStage) {
  const st = await ask('state', item.id);
  if (st?.url) return st.url;

  // 没播放过:点站点自己的播放按钮,等它创建播放器
  onStage?.('试听中…');
  item.control.click();
  let url = null;
  for (let i = 0; i < 50 && !url; i++) {
    await sleep(160);
    url = (await ask('state', item.id))?.url || null;
  }
  // 地址到手就暂停,避免批量时多条同时响
  if (url) setTimeout(() => ask('pause', item.id), 400);
  return url;
}

SFX.start({
  folder: 'ear0',
  bulkRight: '64px', // 让开站点自带的 48px 右侧边栏
  gap: [1000, 800],
  credentials: 'include',
  urlFallback: true,
  css: `
/* 列表卡片:卡片顶部,点赞/合辑/下载三个圆钮的左边,垂直居中 */
.sfx-dl.sfx-top{position:absolute;right:100%;top:0;bottom:0;margin:auto 6px auto 0;max-width:150px}
.sfx-dl.sfx-corner{float:right;margin:-3px 12px 0 0}
/* 详情页:侧栏整行大按钮 */
.sfx-dl.sfx-big{display:flex;width:100%;max-width:none;height:46px;margin:10px 0 0;border-radius:12px;font-size:15px;letter-spacing:.3px;box-shadow:0 4px 14px rgba(255,59,48,.3)}
.sfx-dl.sfx-big[data-state=busy]::before{width:14px;height:14px;border-width:2px}
.sfx-dl.sfx-big[data-state=busy],.sfx-dl.sfx-big[data-state=fail]{box-shadow:none}
`,
  findItems,
  title({ el }) {
    const t = el.querySelector('.title');
    return (t?.getAttribute('title') || t?.textContent || document.title.split(' - ')[0]).trim();
  },
  place({ el, control }, btn) {
    const floatBtn = el.querySelector('.box_right .float_btn');
    if (floatBtn) { btn.classList.add('sfx-top'); floatBtn.prepend(btn); return; }
    // 详情页:侧栏「下载音频文件」大按钮的正下方,做成同样整行宽
    const official = el.classList.contains('soundbox-full') && document.querySelector('a.btn[onclick*="downloadSound("]');
    if (official) { btn.classList.add('sfx-big'); official.after(btn); return '直接下载试听'; }
    // 其他布局:右下角时长的左边,再不行就跟在播放按钮后面
    btn.classList.add('sfx-corner');
    const duration = el.querySelector('.box_right .duration');
    if (duration) duration.after(btn);
    else (el.querySelector('.box_right') || control.parentElement).appendChild(btn);
  },
  capture,
});
