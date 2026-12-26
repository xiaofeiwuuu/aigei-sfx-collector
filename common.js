// 各网站共用的部分:按钮与浮窗的样式、状态切换、取字节并保存、批量下载。
// 每个网站只需要在 sites/<站点>.js 里调用 SFX.start({...}),说明三件事:
//   findItems()  页面上有哪些音效          → [{ id, el, ... }]
//   place()      「直接下载」按钮放在哪里
//   capture()    怎么拿到这条音效的试听地址 → url 或 null
globalThis.SFX = (() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- 与页面上下文(sites/*-inject.js)通信 ----------
  // 发 { source: reqSource, reqId, ...payload },等对方回 { source: resSource, reqId, ... };超时返回 null
  function askPage(reqSource, resSource, payload, timeout = 800) {
    return new Promise((resolve) => {
      const reqId = Math.random().toString(36).slice(2);
      const done = (v) => { window.removeEventListener('message', onMsg); clearTimeout(timer); resolve(v); };
      const onMsg = (e) => {
        const d = e.data;
        if (e.source === window && d?.source === resSource && d.reqId === reqId) done(d);
      };
      const timer = setTimeout(() => done(null), timeout);
      window.addEventListener('message', onMsg);
      window.postMessage({ source: reqSource, reqId, ...payload }, '*');
    });
  }

  // ---------- 下载 ----------
  const safeName = (s) => String(s).replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^[._]+|[._]+$/g, '').slice(0, 60) || 'sound';

  const MIME_EXT = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mp4': 'm4a' };
  function extOf(url, contentType) {
    const byType = MIME_EXT[(contentType || '').split(';')[0].trim().toLowerCase()];
    if (byType) return byType;
    const m = url.split('?')[0].match(/\.(mp3|ogg|wav|m4a)$/i) || url.match(/[?&]type=(mp3|ogg|wav|m4a)\b/i);
    return m ? m[1].toLowerCase() : 'mp3';
  }

  async function fetchAudio(url, credentials) {
    // 在页面里发起:浏览器自动带上站点的 Referer;force-cache 优先复用试听时已缓存的那份
    const res = await fetch(url, { cache: 'force-cache', ...(credentials ? { credentials } : {}) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const type = res.headers.get('content-type') || '';
    const buf = new Uint8Array(await res.arrayBuffer());
    // 拿到的如果是网页(登录页、验证页、报错页)而不是音频,就不保存
    if (!buf.length) throw new Error('返回内容为空');
    if (/text\/|json/i.test(type) || buf[0] === 0x3c /* < */ || buf[0] === 0x7b /* { */) throw new Error('返回的不是音频');
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { b64: btoa(bin), type };
  }

  // ---------- 样式 ----------
  const FONT = '-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC","Helvetica Neue","Microsoft YaHei",sans-serif';
  const EASE = 'cubic-bezier(.2,.8,.2,1)';
  const STYLE = `
@keyframes sfx-in{from{opacity:0;transform:scale(.92)}}
@keyframes sfx-up{from{opacity:0;transform:translateY(14px) scale(.98)}}
@keyframes sfx-spin{to{transform:rotate(360deg)}}
@keyframes sfx-pop{40%{transform:scale(1.07)}}
@keyframes sfx-shake{20%{transform:translateX(-3px)}45%{transform:translateX(3px)}70%{transform:translateX(-2px)}}

.sfx-dl{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:26px;max-width:190px;padding:0 13px;margin:0;border:0;border-radius:13px;
  background:#FF3B30;color:#fff;font:600 12px/1 ${FONT};letter-spacing:.2px;white-space:nowrap;vertical-align:middle;cursor:pointer;outline:none;user-select:none;-webkit-font-smoothing:antialiased;
  box-shadow:0 1px 2px rgba(255,59,48,.28);
  transition:background-color .25s ease,color .25s ease,box-shadow .25s ease,transform .25s ${EASE};
  animation:sfx-in .4s ${EASE} backwards}
.sfx-dl .t{overflow:hidden;text-overflow:ellipsis}
.sfx-dl:hover{background:#FF453A;box-shadow:0 5px 14px rgba(255,59,48,.34);transform:translateY(-1px)}
.sfx-dl:active{transform:scale(.96);box-shadow:0 1px 2px rgba(255,59,48,.2);transition-duration:.08s}
.sfx-dl:focus-visible{box-shadow:0 0 0 3px rgba(255,59,48,.32)}
.sfx-dl[data-state=busy]{background:#E9E9EB;color:#6E6E73;box-shadow:none;transform:none;cursor:default}
.sfx-dl[data-state=busy]::before{content:"";flex:none;width:10px;height:10px;box-sizing:border-box;border-radius:50%;border:1.5px solid rgba(110,110,115,.28);border-top-color:#6E6E73;animation:sfx-spin .7s linear infinite}
.sfx-dl[data-state=ok]{background:#34C759;box-shadow:0 1px 2px rgba(52,199,89,.28);animation:sfx-pop .45s ${EASE}}
.sfx-dl[data-state=ok]:hover{background:#30D158;box-shadow:0 5px 14px rgba(52,199,89,.34)}
.sfx-dl[data-state=fail]{background:#FFE5E3;color:#D70015;box-shadow:none;animation:sfx-shake .4s ease}
.sfx-dl[data-state=fail]:hover{background:#FFD6D3}

#sfx-bulk{position:fixed;right:20px;bottom:20px;z-index:99999;width:252px;box-sizing:border-box;padding:12px;border-radius:16px;
  background:rgba(255,255,255,.78);-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);
  border:.5px solid rgba(0,0,0,.08);box-shadow:0 10px 36px rgba(0,0,0,.14),0 1px 3px rgba(0,0,0,.06);
  font:12px/1.45 ${FONT};color:#6E6E73;-webkit-font-smoothing:antialiased;animation:sfx-up .55s ${EASE} backwards}
#sfx-bulk .row{display:flex;gap:8px}
#sfx-bulk button{flex:1;height:32px;margin:0;padding:0 10px;border:0;border-radius:10px;background:#FF3B30;color:#fff;font:600 12px/1 ${FONT};white-space:nowrap;cursor:pointer;outline:none;
  transition:background-color .25s ease,opacity .25s ease,transform .2s ${EASE}}
#sfx-bulk button:hover{background:#FF453A}
#sfx-bulk button:active{transform:scale(.97);transition-duration:.08s}
#sfx-bulk button.stop{flex:0 0 58px;background:rgba(120,120,128,.14);color:#1D1D1F}
#sfx-bulk button.stop:hover{background:rgba(120,120,128,.22)}
#sfx-bulk button:disabled{opacity:.38;cursor:default;transform:none}
#sfx-bulk .bar{height:3px;margin-top:0;border-radius:2px;background:rgba(120,120,128,.16);overflow:hidden;opacity:0;transition:opacity .3s ease,margin-top .3s ${EASE}}
#sfx-bulk[data-running] .bar{opacity:1;margin-top:10px}
#sfx-bulk .bar i{display:block;height:100%;width:0;border-radius:2px;background:#FF3B30;transition:width .45s ${EASE}}
#sfx-bulk .msg{margin-top:8px;word-break:break-all}
@media (prefers-reduced-motion:reduce){.sfx-dl,#sfx-bulk,.sfx-dl::before{animation-duration:.01s!important;transition-duration:.01s!important}}
`;

  function setBtn(btn, text, state) {
    let label = btn.querySelector('.t');
    if (!label) { label = document.createElement('span'); label.className = 't'; btn.appendChild(label); }
    label.textContent = text;
    btn.title = text;
    btn.dataset.state = state || '';
    btn.disabled = state === 'busy';
  }

  // ---------- 启动一个网站 ----------
  // site = {
  //   folder        保存到「下载」下的哪个子文件夹
  //   css           该网站特有的按钮定位样式(可选)
  //   bulkRight     批量浮窗距右边的距离,默认 20px(可选)
  //   gap           批量时两条之间的间隔 [固定毫秒, 随机毫秒],默认 [1200, 1000](可选)
  //   credentials   取音频时的 fetch credentials;跨域 CDN 不要设(可选)
  //   urlFallback   页面里读不到字节时,是否改让浏览器下载管理器按地址直接下(可选)
  //   findItems()   → [{ id, el }],el 是这条音效的容器元素,同一条每次要返回同一个元素
  //   title(item)   → 标题,用于文件名
  //   place(item, btn) 把按钮放进页面;返回 false 表示这条不放按钮,返回字符串则作为按钮初始文字
  //   capture(item, onStage) → 试听地址或 null;onStage('试听中…') 可更新按钮文字
  // }
  function start(site) {
    const buttons = new WeakMap(); // 音效容器元素 → 它的按钮
    const [gapBase, gapRand] = site.gap || [1200, 1000];
    let busy = false; // 同一时间只处理一条,避免播放响应对不上条目
    let stopFlag = false;

    async function download(item, onStage) {
      const url = await site.capture(item, onStage);
      if (!url) return { ok: false, why: '没取到试听地址' };
      onStage?.('下载中…');
      const base = `${site.folder}/${item.id}_${safeName(site.title(item) || item.id)}`;
      try {
        let res;
        try {
          const { b64, type } = await fetchAudio(url, site.credentials);
          res = await chrome.runtime.sendMessage({ type: 'save', b64, filename: `${base}.${extOf(url, type)}` });
        } catch (e) {
          // 页面内取不到(例如地址跳到了不允许跨域读取的 CDN):交给浏览器的下载管理器直接下
          if (!site.urlFallback || !(e instanceof TypeError)) throw e;
          res = await chrome.runtime.sendMessage({ type: 'saveUrl', url, filename: `${base}.${extOf(url)}` });
        }
        return res?.ok ? { ok: true } : { ok: false, why: res?.error || '保存失败' };
      } catch (e) {
        return { ok: false, why: String(e.message || e) };
      }
    }

    // 下载一条,并把过程反映到它的按钮上(没有按钮也能下)
    async function run(item) {
      const btn = buttons.get(item.el);
      const show = (text, state) => btn && setBtn(btn, text, state);
      show('处理中…', 'busy');
      const r = await download(item, (t) => show(t, 'busy'));
      show(r.ok ? '已下载 ✓' : '失败:' + r.why, r.ok ? 'ok' : 'fail');
      return r;
    }

    function injectButtons(items) {
      for (const item of items) {
        if (buttons.get(item.el)?.isConnected) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sfx-dl';
        const placed = site.place(item, btn);
        if (placed === false) continue;
        setBtn(btn, typeof placed === 'string' ? placed : '直接下载');
        buttons.set(item.el, btn);
        btn.addEventListener('click', async (e) => {
          e.preventDefault(); e.stopPropagation();
          if (busy) return;
          busy = true;
          // 页面可能已重新渲染,按容器元素找回当前这条
          await run(site.findItems().find((it) => it.el === item.el) || item);
          busy = false;
        });
      }
    }

    function injectBulkBar() {
      if (document.getElementById('sfx-bulk')) return;
      const bar = document.createElement('div');
      bar.id = 'sfx-bulk';
      if (site.bulkRight) bar.style.right = site.bulkRight;
      bar.innerHTML = '<div class="row"><button class="all" type="button">下载本页全部试听</button><button class="stop" type="button" disabled>停止</button></div><div class="bar"><i></i></div><div class="msg">就绪</div>';
      document.body.appendChild(bar);
      const all = bar.querySelector('.all'), stop = bar.querySelector('.stop'), msg = bar.querySelector('.msg'), prog = bar.querySelector('.bar i');
      stop.onclick = () => { stopFlag = true; msg.textContent = '正在停止…'; };
      all.onclick = async () => {
        if (busy) return;
        const items = site.findItems().filter((it) => it.el.offsetParent !== null);
        if (items.length > 30 && !confirm(`当前页有 ${items.length} 个音效,逐条下载约需 ${Math.ceil(items.length * 3 / 60)} 分钟。确认全部下载吗?`)) return;
        busy = true; stopFlag = false; all.disabled = true; stop.disabled = false; prog.style.width = '0'; bar.dataset.running = '1';
        let ok = 0, fail = 0, misses = 0;
        for (let i = 0; i < items.length && !stopFlag; i++) {
          msg.textContent = `处理 ${i + 1}/${items.length}:${String(site.title(items[i]) || '').slice(0, 18)}`;
          const r = await run(items[i]);
          if (r.ok) { ok++; misses = 0; } else { fail++; misses++; }
          prog.style.width = `${Math.round(((i + 1) / items.length) * 100)}%`;
          if (misses >= 3) break;
          if (i < items.length - 1 && !stopFlag) await sleep(gapBase + Math.random() * gapRand);
        }
        msg.textContent = misses >= 3
          ? `连续 3 条失败,已停止(可能需要登录/验证,或页面改版)。成功 ${ok},失败 ${fail}`
          : `${stopFlag ? '已停止' : '完成'}:成功 ${ok},失败 ${fail}(保存在「下载」/${site.folder}/)`;
        busy = false; all.disabled = false; stop.disabled = true;
        setTimeout(() => { if (!busy) delete bar.dataset.running; }, 1500);
      };
    }

    function init() {
      const items = site.findItems();
      if (!items.length) return; // 没有音效的页面不注入任何东西
      if (!document.getElementById('sfx-style')) {
        const style = document.createElement('style');
        style.id = 'sfx-style';
        style.textContent = STYLE + (site.css || '');
        document.head.appendChild(style);
      }
      injectButtons(items);
      injectBulkBar();
    }

    init();
    // 页面异步插入内容时补按钮;合并 200ms 内的多次变动
    let pending = false;
    new MutationObserver(() => {
      if (pending) return;
      pending = true;
      setTimeout(() => { pending = false; init(); }, 200);
    }).observe(document.body, { childList: true, subtree: true });
  }

  return { start, sleep, askPage };
})();
