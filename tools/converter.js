// 「音频转换」页面:选文件 → 选设置 → 点「开始转换」→ 逐个转换并自动存到「下载」。转换由 engine.js(ffmpeg)完成。
// 转好的每一条带一条波形,点哪里就从哪里听。
(() => {
  const $ = (id) => document.getElementById(id);
  const drop = $('drop'), input = $('file'), list = $('list'), tools = $('tools'), summary = $('summary'), panel = $('panel'), go = $('go'), startBtn = $('start');

  startBtn.textContent = '';
  const startLabel = startBtn.appendChild(document.createElement('span')); // 文字单独放一层,刷新文字时不会冲掉按钮上的光效

  const ICON = {
    ready: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7.5A2.5 2.5 0 0 0 5 5.5v13A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V8z"/><path d="M14 3v5h5"/></svg>',
    wait: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    busy: '<span class="ring"></span>',
    done: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/></svg>',
    play: '<svg viewBox="0 0 12 12" fill="currentColor"><path d="M2.5 1.2v9.6a.6.6 0 0 0 .9.5l8-4.8a.6.6 0 0 0 0-1L3.4.7a.6.6 0 0 0-.9.5z"/></svg>',
    pause: '<svg viewBox="0 0 12 12" fill="currentColor"><rect x="2" y="1" width="3" height="10" rx="1"/><rect x="7" y="1" width="3" height="10" rx="1"/></svg>',
    folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.6l2 2.5h7.4A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>',
    redo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 4.5V11h-6.5"/></svg>',
  };

  const size = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const time = (s) => { s = Math.max(0, Math.floor(s)); const m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
  const safeName = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120) || 'audio';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- 设置 ----------
  const DEFAULTS = { format: 'mp3', quality: 'auto', channels: 'keep', rate: 'keep', loudnorm: false, trim: false };
  const settings = { ...DEFAULTS, ...(() => { try { return JSON.parse(localStorage.getItem('sfx-convert-settings')) || {}; } catch (_) { return {}; } })() };
  const typed = (key, v) => (v === 'auto' || v === 'keep' || key === 'format' ? v : Number(v));
  const label = (s) => s.format.toUpperCase() + (SFXEngine.FORMATS[s.format].lossy && s.quality !== 'auto' ? ` ${s.quality}k` : '');

  const NOTES = {
    format: { mp3: '最通用,手机、电脑、剪辑软件都能播', m4a: '同样大小下音质比 MP3 好,苹果设备和剪辑软件都支持', wav: '不压缩,音质最好但文件最大(约每分钟 10 MB),适合拿去剪辑', flac: '压缩但不损失音质,文件大约是 WAV 的一半' },
    channels: { keep: '和原文件一样', 2: '分左右耳,有空间感', 1: '左右耳一样,文件小一半,适合人声和简单音效' },
    rate: { keep: '和原文件一样,一般不用改', 48000: '每秒记录 48000 次声音,视频常用的标准', 44100: '每秒记录 44100 次声音,CD 和音乐常用的标准', 22050: '文件更小,但声音会发闷,只适合人声' },
  };

  // 说明文字变了才换,换的时候轻轻浮上来
  function note(id, text) {
    const el = $(id);
    if (el.textContent === text) return;
    el.textContent = text;
    el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap');
  }

  function paint() {
    for (const key of ['format', 'quality', 'channels', 'rate']) {
      const seg = $(key), buttons = [...seg.querySelectorAll('button')];
      let i = buttons.findIndex((b) => typed(key, b.dataset.value) === settings[key]);
      if (i < 0) { i = 0; settings[key] = typed(key, buttons[0].dataset.value); }
      seg.style.setProperty('--n', buttons.length);
      seg.style.setProperty('--i', i);
      buttons.forEach((b, n) => { b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(n === i)); });
    }
    for (const key of ['loudnorm', 'trim']) $(key).setAttribute('aria-checked', String(!!settings[key]));
    const lossy = SFXEngine.FORMATS[settings.format].lossy;
    $('quality-row').classList.toggle('off', !lossy);
    // 每一项只解释当前选中的那个选项
    note('format-note', NOTES.format[settings.format]);
    note('quality-note', lossy ? describe() : '无损格式,不用选');
    note('channels-note', NOTES.channels[settings.channels]);
    note('rate-note', NOTES.rate[settings.rate]);
    localStorage.setItem('sfx-convert-settings', JSON.stringify(settings));
    refresh();
  }

  // 用一句话说明当前设置会得到什么
  function describe() {
    const s = settings, f = s.format;
    const touched = s.channels !== 'keep' || s.rate !== 'keep' || s.loudnorm || s.trim;
    const perMin = (kbps) => `约每分钟 ${(kbps * 60 / 8 / 1024).toFixed(1)} MB`;
    const same = f === 'mp3' ? 'MP3' : 'AAC(MP4 / MOV 视频里通常就是)';
    if (s.quality === 'auto') return touched ? `自动:按 ${SFXEngine.AUTO_KBPS} kbps 压缩,${perMin(SFXEngine.AUTO_KBPS)}` : `自动:原文件的声音本来就是 ${same} 时原样取出、音质不变;否则按 ${SFXEngine.AUTO_KBPS} kbps 压缩`;
    const q = s.quality >= 256 ? '高音质' : s.quality >= 160 ? '标准音质' : s.quality >= 112 ? '体积较小,听感基本不变' : s.quality >= 90 ? '体积小,音乐会略有损失' : '体积最小,适合人声';
    return `每秒用 ${s.quality} kb 存声音:${q},${perMin(s.quality)}`;
  }

  for (const key of ['format', 'quality', 'channels', 'rate']) {
    $(key).addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { settings[key] = typed(key, b.dataset.value); paint(); } });
  }
  for (const key of ['loudnorm', 'trim']) $(key).addEventListener('click', () => { settings[key] = !settings[key]; paint(); });
  $('toggle').addEventListener('click', () => {
    const open = panel.classList.toggle('open');
    $('toggle').setAttribute('aria-expanded', String(open));
    $('toggle').querySelector('span').textContent = open ? '收起' : '更多设置';
  });

  // ---------- 列表 ----------
  // 状态:ready 已选好、还没开始 → wait 排队中 → busy 转换中 → done / error
  const items = [];
  let running = false;

  function render(it, state, meta, progress) {
    it.state = state;
    it.el.dataset.state = state;
    it.el.querySelector('.icon').innerHTML = ICON[state];
    it.el.querySelector('.meta').innerHTML = meta;
    const prog = it.el.querySelector('.prog');
    prog.classList.toggle('unknown', progress == null);
    prog.querySelector('i').style.width = progress == null ? '' : Math.round(progress * 100) + '%';
    const q = (c) => it.el.querySelector('.' + c);
    q('show').hidden = !(state === 'done' && it.downloadId != null);
    q('retry').hidden = !(state === 'error' || state === 'done');
    // 完成后是一个「选中」开关:选中 → 在下面改设置 → 点底部按钮重新转换。失败时是文字「重试」
    if (state !== 'done') it.selected = false;
    it.el.classList.toggle('selected', !!it.selected);
    q('retry').classList.toggle('ico', state === 'done');
    q('retry').classList.toggle('on', !!it.selected);
    q('retry').innerHTML = state === 'done' ? ICON.redo : '重试';
    q('retry').title = state === 'done' ? (it.selected ? '取消选中' : '选中它,换设置重新转换') : '';
    q('retry').setAttribute('aria-label', state === 'done' ? '选中以重新转换' : '重试');
    q('retry').setAttribute('aria-pressed', String(!!it.selected));
    q('cancel').hidden = !(state === 'busy' || state === 'wait');
    q('x').hidden = state === 'busy' || state === 'wait';
    q('wave').hidden = !(state === 'done' && it.audio);
    refresh();
  }

  function refresh() {
    drop.classList.toggle('compact', items.length > 0);
    drop.querySelector('.title').textContent = items.length ? '重新选择文件' : '把视频或音频拖到这里';
    drop.querySelector('.sub').textContent = items.length ? '新选的文件会替换掉下面这些(转好的已经存在「下载」里,不受影响)' : SUB;
    tools.hidden = !items.length;
    go.hidden = !items.length;
    const count = (s) => items.filter((i) => i.state === s).length;
    const done = items.filter((i) => i.state === 'done'), ready = count('ready'), active = count('wait') + count('busy'), failed = count('error');
    const before = done.reduce((n, i) => n + i.file.size, 0), after = done.reduce((n, i) => n + i.outSize, 0);
    summary.textContent = `共 ${items.length} 个` + (ready ? `,待转换 ${ready}` : '') + (done.length ? `,完成 ${done.length}(${size(before)} → ${size(after)})` : '') + (failed ? `,失败 ${failed}` : '');
    const picked = items.filter((i) => i.selected).length, todo = ready + picked;
    go.classList.toggle('idle', !todo); // 没有要转的文件时不再贴在窗口底部,免得挡住列表
    startBtn.disabled = !todo;
    startLabel.textContent = ready ? `开始转换 ${todo} 个文件 → ${label(settings)}` : picked ? `重新转换选中的 ${picked} 个 → ${label(settings)}` : active ? `转换中…还剩 ${active} 个` : done.length ? '已全部转完 · 点选上面的文件,可以换设置重新转换' : '开始转换';
  }

  const SUB = drop.querySelector('.sub').textContent;
  const pending = (it) => `${size(it.file.size)} · 待转换`;

  // 每次选文件(一次可以选很多个)都是新的一批:之前列表里的会被清掉,正在转和排队中的除外
  function add(files) {
    if (!files.length) return;
    [...items].filter((i) => i.state !== 'busy' && i.state !== 'wait').forEach((i) => remove(i, true));
    for (const file of files) {
      const el = document.createElement('li');
      el.className = 'item glass';
      el.innerHTML = '<div class="icon"></div><div class="name"></div><div class="acts">'
        + `<button class="act ico show" type="button" hidden aria-label="在文件夹中显示" title="在文件夹中显示">${ICON.folder}</button><button class="act retry" type="button" hidden></button>`
        + '<button class="act cancel" type="button" hidden>取消</button><button class="act x" type="button" aria-label="移除" title="移除">×</button></div><div class="meta"></div>'
        + `<div class="wave" hidden><button class="play" type="button" aria-label="播放" title="播放">${ICON.play}</button><canvas aria-label="波形,点击从该位置播放"></canvas><span class="clock">0:00</span></div>`
        + '<div class="prog"><i></i></div>';
      el.querySelector('.name').textContent = file.name;
      el.querySelector('.name').title = file.name;
      const it = { file, settings: null, el, state: 'ready', downloadId: null, url: null, outSize: 0, audio: null, peaks: null };
      el.querySelector('.x').onclick = () => remove(it);
      el.querySelector('.retry').onclick = () => (it.state === 'done' ? pick(it) : enqueue([it]));
      // 点转好的那一条(按钮和波形以外的地方)也是选中
      el.addEventListener('click', (e) => { if (it.state === 'done' && !e.target.closest('button, .wave')) pick(it); });
      el.querySelector('.show').onclick = () => chrome.downloads.show(it.downloadId);
      el.querySelector('.cancel').onclick = () => {
        if (it.state === 'wait') return render(it, 'ready', pending(it)); // 还在排队:退回「待转换」
        it.cancelled = true;
        SFXEngine.cancel();
      };
      wire(it);
      list.appendChild(el);
      items.push(it);
      render(it, 'ready', pending(it));
    }
  }

  // 选中 / 取消选中一条转好的:选中后设置区滚到眼前,改完点底部按钮就按新设置重新转换
  function pick(it) {
    it.selected = !it.selected;
    render(it, 'done', it.el.querySelector('.meta').innerHTML, 1);
    if (it.selected) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // 把这些条目按「当前设置」排进队列
  function enqueue(which) {
    for (const it of which) {
      free(it);
      it.selected = false;
      it.settings = { ...settings };
      it.el.querySelector('.name').textContent = it.file.name;
      render(it, 'wait', `${size(it.file.size)} · 排队中,将转成 ${label(it.settings)}`);
    }
    pump();
  }
  startBtn.onclick = () => {
    const boom = document.createElement('span'); // 点下去时炸开一圈光
    boom.className = 'boom';
    startBtn.appendChild(boom);
    setTimeout(() => boom.remove(), 700);
    enqueue(items.filter((i) => i.state === 'ready' || i.selected));
  };

  // 释放这条的结果(试听用的那份)
  function free(it) {
    if (playing === it) stopPlaying();
    if (it.audio) { it.audio.pause(); it.audio.removeAttribute('src'); it.audio = null; }
    if (it.url) URL.revokeObjectURL(it.url);
    it.url = null; it.downloadId = null; it.outSize = 0; it.peaks = null; it.born = null;
  }
  function remove(it, instant) {
    const i = items.indexOf(it);
    if (i < 0 || it.state === 'busy') return;
    free(it);
    items.splice(i, 1);
    if (instant) it.el.remove(); // 被新一批替换:直接换掉,不等离场动画
    else { it.el.classList.add('leaving'); setTimeout(() => it.el.remove(), 280); }
    refresh();
  }

  async function pump() {
    if (running) return;
    running = true;
    for (let it; (it = items.find((i) => i.state === 'wait'));) {
      it.cancelled = false;
      render(it, 'busy', '准备中…', null);
      try {
        const r = await SFXEngine.convert(it.file, it.settings, (p, what) => it.state === 'busy' && render(it, 'busy', esc(what) + (p != null ? ` ${Math.round(p * 100)}%` : ''), p));
        render(it, 'busy', '保存中…', null);
        const name = safeName(it.file.name.replace(/\.[^.]+$/, '')) + '.' + r.ext;
        it.url = URL.createObjectURL(r.blob);
        it.outSize = r.blob.size;
        it.downloadId = await save(it.url, name);
        it.peaks = r.peaks;
        it.audio = new Audio(it.url);
        it.audio.preload = 'metadata';
        it.length = r.info.duration || 0; // 先用源文件的时长,音频自己的时长读出来后以它为准(去静音后会变短)
        it.audio.addEventListener('loadedmetadata', () => { if (isFinite(it.audio.duration)) it.length = it.audio.duration; draw(it); });
        it.audio.addEventListener('ended', () => { if (playing === it) stopPlaying(); it.audio.currentTime = 0; draw(it); });
        const tag = r.copy ? '<span class="tag copy" title="音频数据原样取出,没有重新压缩">无损提取</span>' : '<span class="tag encode">' + esc(label(it.settings)) + '</span>';
        const saved = it.file.size > 0 ? Math.round((1 - r.blob.size / it.file.size) * 100) : 0;
        const delta = saved >= 1 ? ` <span class="save">小了 ${saved}%</span>` : saved <= -1 ? ` · 大了 ${-saved}%` : '';
        render(it, 'done', `${tag}${size(it.file.size)} → ${size(r.blob.size)}${delta}`, 1);
        it.el.querySelector('.name').textContent = name;
        it.el.querySelector('.name').title = `${it.file.name} → ${name}`;
        draw(it);
      } catch (e) {
        free(it);
        render(it, 'error', it.cancelled || e instanceof SFXEngine.Cancelled ? '已取消' : esc(String(e?.message || e)), 0);
      }
    }
    running = false;
    refresh();
  }

  // 交给浏览器的下载管理器存到「下载」;同名文件自动加序号
  async function save(url, filename) {
    const id = await chrome.downloads.download({ url, filename, conflictAction: 'uniquify', saveAs: false });
    await new Promise((resolve, reject) => {
      const finish = (ok) => { chrome.downloads.onChanged.removeListener(onChange); ok ? resolve() : reject(new Error('保存被中断')); };
      const onChange = (d) => { if (d.id === id && d.state && d.state.current !== 'in_progress') finish(d.state.current === 'complete'); };
      chrome.downloads.onChanged.addListener(onChange);
      chrome.downloads.search({ id }).then(([d]) => { if (d?.state === 'complete') finish(true); else if (d?.state === 'interrupted') finish(false); });
    });
    return id;
  }

  // ---------- 波形与试听 ----------
  let playing = null; // 同一时间只播一条
  let raf = 0;
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  function draw(it) {
    const wave = it.el.querySelector('.wave'), canvas = wave.querySelector('canvas');
    if (wave.hidden || !it.audio) return;
    const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w) return;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const BAR = 3, GAP = 2, n = Math.max(1, Math.floor((w + GAP) / (BAR + GAP)));
    const pos = it.length ? Math.min(1, it.audio.currentTime / it.length) : 0;
    it.born ??= performance.now();
    const age = (performance.now() - it.born) / 700; // 出现后的 0.7 秒里,柱子从左到右依次长出来
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#FFB020'); grad.addColorStop(0.55, '#FF7A3D'); grad.addColorStop(1, css('--pink'));
    const live = playing === it, t = performance.now() / 160;
    for (let i = 0; i < n; i++) {
      // 这一根柱子对应的那一段里的最大振幅;没有波形数据时画成一条平线
      let v = 0.12;
      if (it.peaks?.length) {
        v = 0;
        for (let j = Math.floor((i * it.peaks.length) / n), end = Math.max(j + 1, Math.floor(((i + 1) * it.peaks.length) / n)); j < end; j++) v = Math.max(v, it.peaks[j] / 255);
      }
      const x = (i + 0.5) / n, on = x <= pos;
      const grow = Math.max(0, Math.min(1, age * 2.2 - x * 1.2));
      const near = live ? Math.max(0, 1 - Math.abs(x - pos) * 14) : 0; // 播放头附近的几根跟着跳
      const bh = Math.max(2, v * (h - 6) * (1 - Math.pow(1 - grow, 3)) * (1 + near * 0.16 * Math.sin(t + i)));
      g.fillStyle = on ? grad : 'rgba(80, 45, 20, .22)';
      g.shadowColor = on ? css('--cyan') : 'transparent';
      g.shadowBlur = on ? 4 : 0;
      g.beginPath();
      g.roundRect(i * (BAR + GAP), (h - bh) / 2, BAR, bh, 1.5);
      g.fill();
    }
    g.shadowBlur = 0;
    if (pos > 0 && pos < 1) { g.fillStyle = '#2A1F1A'; g.shadowColor = 'rgba(80, 45, 20, .4)'; g.shadowBlur = 4; g.fillRect(Math.round(pos * w), 0, 1.5, h); g.shadowBlur = 0; }
    if (age < 1.2 && !live) requestAnimationFrame(() => draw(it));
    g.globalAlpha = 1;
    wave.querySelector('.clock').textContent = `${time(it.audio.currentTime)} / ${time(it.length)}`;
    wave.dataset.pos = it.audio.currentTime.toFixed(2);
  }

  function stopPlaying() {
    cancelAnimationFrame(raf);
    if (!playing) return;
    const it = playing;
    playing = null;
    it.audio?.pause();
    const b = it.el.querySelector('.wave .play');
    b.innerHTML = ICON.play; b.title = '播放'; b.setAttribute('aria-label', '播放');
    it.el.querySelector('.wave').classList.remove('playing');
    draw(it);
  }
  function play(it) {
    if (playing && playing !== it) stopPlaying();
    playing = it;
    const b = it.el.querySelector('.wave .play');
    b.innerHTML = ICON.pause; b.title = '暂停'; b.setAttribute('aria-label', '暂停');
    it.el.querySelector('.wave').classList.add('playing');
    it.audio.play().catch(() => { if (playing === it) stopPlaying(); });
    const tick = () => { if (playing !== it) return; draw(it); raf = requestAnimationFrame(tick); };
    cancelAnimationFrame(raf);
    tick();
  }

  // 波形上的点击 / 拖动:跳到那个时间点并开始播放
  function wire(it) {
    const wave = it.el.querySelector('.wave'), canvas = wave.querySelector('canvas');
    wave.querySelector('.play').onclick = () => (playing === it ? stopPlaying() : play(it));
    const seek = (e) => {
      if (!it.audio || !it.length) return;
      const r = canvas.getBoundingClientRect();
      it.audio.currentTime = Math.max(0, Math.min(0.999, (e.clientX - r.left) / r.width)) * it.length;
      draw(it);
    };
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); seek(e); if (playing !== it) play(it); });
    canvas.addEventListener('pointermove', (e) => { if (e.buttons & 1) seek(e); });
  }
  new ResizeObserver(() => items.forEach(draw)).observe(list);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => items.forEach(draw));

  // ---------- 选文件 / 拖放 ----------
  drop.addEventListener('click', () => input.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  input.addEventListener('change', () => { add([...input.files]); input.value = ''; });
  let depth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; drop.classList.add('over'); });
  window.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; drop.classList.remove('over'); } });
  window.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; drop.classList.remove('over'); add([...e.dataTransfer.files].filter((f) => f.size > 0)); });
  $('clear').onclick = () => { [...items].filter((i) => i.state !== 'busy' && i.state !== 'wait').forEach(remove); };

  // 鼠标在卡片上移动时,脚下亮一小块
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest?.('.glass');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', e.clientX - r.left + 'px');
    card.style.setProperty('--my', e.clientY - r.top + 'px');
  });

  if (settings.channels !== 'keep' || settings.rate !== 'keep' || settings.loudnorm || settings.trim) $('toggle').click(); // 用着更多设置时默认展开,免得忘了
  paint();
  SFXEngine.warm(); // 打开页面就开始加载转换引擎,等选好文件时基本已经就绪
})();
