// 100Audio(100audio.com)版权音乐。站点自己的「下载」按钮下的就是试听文件(带水印的小样),但要先登录。
// 这里加「直接下载」:不用登录,一点就把同一份试听文件存下来,文件名带上曲名。
// 试听地址写在播放器的 data-url 里,不需要先播放。
// 注意:这是付费授权的音乐,试听文件只供挑选,正式使用要在站点购买授权。所以只做逐条下载,不提供整页批量。
(() => {
  SFX.start({
    folder: '100audio',
    urlFallback: true,
    noBulk: true,
    css: `
.wavesurfer-buttons_set .sfx-dl{margin:0 6px;position:relative;z-index:11}
`,
    findItems() {
      const items = [];
      document.querySelectorAll('.wavesurfer-block').forEach((el) => {
        const url = el.querySelector('.wavesurfer-player[data-url]')?.dataset.url;
        if (!url || !/^https?:/.test(url)) return;
        // 试听文件名里的数字就是站点的产品编号(站点说明:可按这个编号搜到该产品)
        const id = url.split('?')[0].split('/').pop().match(/\d+/)?.[0] || el.querySelector('[data-download-id]')?.dataset.downloadId;
        if (id) items.push({ id, el, url });
      });
      return items;
    },
    title({ el }) {
      // 列表:往上找到带标题的那张卡片;详情页:页面大标题
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const t = p.querySelector('.entry-title, h1.page-title');
        if (t) return t.textContent.trim();
      }
      return el.querySelector('[data-title]')?.dataset.title || '';
    },
    place({ el }, btn) {
      const set = el.querySelector('.wavesurfer-buttons_set');
      if (!set) return false;
      const dl = set.querySelector('[class*="wavesurfer-download"]');
      if (dl) dl.after(btn); else set.append(btn);
      return '直接下载';
    },
    capture: ({ url }) => url,
  });
})();
