// 小森平的免费音效(taira-komori.net)。每行一个音效:名称 | 播放器 | 文件名 + 站点自带的 DL 链接。
// 文件地址就是 DL 链接的地址,和页面同源,直接在页面里取字节即可。
// 相比站点自带的 DL:文件名里带上页面上的名称(如「敲铁制门1」),并统一存进 taira-komori/ 文件夹,还能整页批量下。
const AUDIO = /\.(mp3|wav|ogg|m4a)$/i;

SFX.start({
  folder: 'taira-komori',
  gap: [500, 400],
  css: `
.sfx-dl.sfx-inline{margin-left:8px}
`,
  findItems() {
    const items = [];
    document.querySelectorAll('a[download][href]').forEach((link) => {
      const file = link.pathname.split('/').pop();
      const el = link.closest('tr');
      if (!el || !AUDIO.test(file)) return;
      items.push({ id: decodeURIComponent(file.replace(AUDIO, '')), el, link });
    });
    return items;
  },
  // 第一格是音效名称;没有的话文件名里就只用 id(英文文件名)
  title: ({ el, id }) => { const t = el.cells[0]?.textContent.trim(); return t && t !== id ? t : ''; },
  place({ link }, btn) {
    btn.classList.add('sfx-inline');
    link.after(btn);
  },
  capture: ({ link }) => link.href,
});
