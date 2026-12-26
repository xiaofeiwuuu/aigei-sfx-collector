// 站长素材·音效(sc.chinaz.com/yinxiao)。音效本身是免费的,但列表里的「免费下载」只是跳到详情页,
// 详情页的下载链接又是在新标签页里打开音频。这里加「直接下载」:一点就存成文件,文件名带上音效名称。
// 音频地址就写在页面的 <audio> 里,不需要试听。广告由 chinaz.css 去掉。
(() => {
  const abs = (u) => { try { return new URL(u, location.href).href; } catch (_) { return ''; } };
  const idOf = (href) => href?.match(/\/yinxiao\/(\d+)\.htm/)?.[1];
  const fileOf = (url) => url.split('?')[0].split('/').pop().replace(/\.\w+$/, '');

  SFX.start({
    folder: 'chinaz',
    direct: true, // 音频在另一个域名(downsc.chinaz.net)上,交给浏览器的下载管理器按地址下
    gap: [600, 500],
    css: `
.audio-item .audio-operation:has(.sfx-dl){display:flex;align-items:flex-start}
.audio-item .sfx-dl{flex:none;margin:26px 10px 0 0}
#AudioList .audio-item:has(.sfx-dl) .audio-time{margin-left:85px}
.sfx-cz-row{display:flex;justify-content:center;gap:12px;margin:22px 0 0}
`,
    findItems() {
      const items = [];
      // 列表里的每一条(首页、分类页、搜索页,以及详情页下方的相关音效)
      document.querySelectorAll('.audio-item').forEach((el) => {
        const src = el.querySelector('audio')?.getAttribute('src') || el.querySelector('audio source')?.getAttribute('src');
        if (!src) return;
        const link = el.querySelector('a[href*="/yinxiao/"][href$=".htm"]');
        items.push({ id: idOf(link?.href) || fileOf(src), el, url: abs(src), name: el.querySelector('.name')?.textContent.trim() || '' });
      });
      // 详情页主音效:MP3 一条;站点同时给了 WAV 的话再加一条(同一个音效的另一种格式,批量时跳过)
      const box = document.querySelector('.play-box');
      const top = box?.querySelector('.play-top');
      const main = box?.querySelector(':scope > audio') || box?.querySelector('audio');
      const src = main?.querySelector('source')?.getAttribute('src') || main?.getAttribute('src');
      if (top && src) {
        const id = idOf(location.pathname) || fileOf(src);
        const name = top.querySelector('.title')?.textContent.trim() || '';
        items.push({ id, el: top, url: abs(src), name, big: 'MP3' });
        const wav = document.querySelector('#wavbox a[href$=".wav"]');
        if (wav) items.push({ id, el: wav.closest('#wavbox'), url: wav.href, name, big: 'WAV', host: top, extra: true });
      }
      return items;
    },
    title: ({ name }) => name,
    place(item, btn) {
      if (item.big) {
        // 详情页:播放器下面放一行大按钮
        const top = item.host || item.el;
        let row = top.querySelector('.sfx-cz-row');
        if (!row) { row = document.createElement('div'); row.className = 'sfx-cz-row'; top.appendChild(row); }
        btn.classList.add('sfx-lg');
        row.appendChild(btn);
        return '直接下载 ' + item.big;
      }
      const op = item.el.querySelector('.audio-operation');
      if (!op) return false;
      op.prepend(btn);
    },
    capture: ({ url }) => url,
  });
})();
