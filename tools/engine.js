// 页面这边的转换引擎:管理跑 ffmpeg 的后台线程,决定每个文件用什么参数。
// 全部在本机完成,文件不上传。
globalThis.SFXEngine = (() => {
  class Cancelled extends Error { constructor() { super('已取消'); } }

  // ---------- 后台线程 ----------
  let worker = null, ready = null, current = null, seq = 0;
  function start() {
    worker = new Worker('ffmpeg-worker.js');
    const w = worker;
    ready = new Promise((resolve, reject) => {
      w.addEventListener('message', ({ data }) => { if (data.type === 'ready') resolve(); else if (data.type === 'fatal') reject(new Error('转换引擎加载失败:' + data.error)); });
      w.addEventListener('error', (e) => { reject(new Error('转换引擎加载失败')); if (current && worker === w) { current.reject(new Error('转换引擎出错:' + (e.message || '未知错误'))); current = null; stop(); } });
    });
    ready.catch(() => { if (worker === w) stop(); });
    w.addEventListener('message', ({ data }) => {
      if (!current || data.id !== current.id) return;
      if (data.type === 'progress') return current.onProgress?.(data.seconds);
      const c = current;
      current = null;
      if (data.type === 'done') c.resolve(data); else c.reject(new Error(data.error));
    });
  }
  function stop() { worker?.terminate(); worker = null; ready = null; }
  async function call(msg, onProgress) {
    if (!worker) start();
    await ready;
    return new Promise((resolve, reject) => {
      current = { id: ++seq, resolve, reject, onProgress };
      worker.postMessage({ ...msg, id: current.id });
    });
  }
  // 取消正在进行的转换:ffmpeg 一旦开跑就停不下来,只能把整个线程关掉,下次用时再起一个
  function cancel() {
    const c = current;
    current = null;
    stop();
    c?.reject(new Cancelled());
  }
  // 提前把引擎加载好(34 MB 的 wasm,首次要一两秒)
  const warm = () => { if (!worker) start(); return ready.catch(() => {}); };

  // ---------- 参数 ----------
  const FORMATS = {
    mp3: { ext: 'mp3', mime: 'audio/mpeg', lossy: true, same: ['mp3'], encode: (k) => ['-c:a', 'libmp3lame', '-b:a', k + 'k'] },
    m4a: { ext: 'm4a', mime: 'audio/x-m4a', lossy: true, same: ['aac'], encode: (k) => ['-c:a', 'aac', '-b:a', k + 'k'], extra: ['-movflags', '+faststart'] },
    wav: { ext: 'wav', mime: 'audio/wav', lossy: false, encode: () => ['-c:a', 'pcm_s16le'] },
    flac: { ext: 'flac', mime: 'audio/flac', lossy: false, encode: () => ['-c:a', 'flac'] },
  };
  const AUTO_KBPS = 192;

  // settings = { format, quality: 'auto' | 码率数字, channels: 'keep' | 1 | 2, rate: 'keep' | 采样率数字, loudnorm: bool, trim: bool }
  // 返回 { args, copy }:copy 为 true 表示音频数据原样搬过去,不重新压缩
  function plan(info, s) {
    const f = FORMATS[s.format];
    const a = info.audio;
    const filters = [];
    // 去首尾静音:先去开头,倒过来再去一次开头(也就是结尾),再倒回来
    if (s.trim) { const cut = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.02'; filters.push(cut, 'areverse', cut, 'areverse'); }
    if (s.loudnorm) filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
    const touched = filters.length || s.channels !== 'keep' || s.rate !== 'keep';
    const copy = f.lossy && s.quality === 'auto' && !touched && f.same.includes(a.codec);
    const args = ['-vn', '-sn', '-dn', '-map', '0:a:0', '-map_chapters', '-1'];
    if (copy) args.push('-c:a', 'copy');
    else {
      if (filters.length) args.push('-af', filters.join(','));
      if (s.channels !== 'keep') args.push('-ac', String(s.channels));
      else if (a.channels > 2 && s.format !== 'wav' && s.format !== 'flac') args.push('-ac', '2'); // 多声道(5.1 等)压成立体声
      // 响度统一的滤镜内部会升到 192 kHz,不指定的话输出也会变成 192 kHz
      const rate = s.rate !== 'keep' ? s.rate : s.loudnorm ? Math.min(a.sampleRate || 48000, 48000) : s.format === 'mp3' && a.sampleRate > 48000 ? 48000 : 0;
      if (rate) args.push('-ar', String(rate));
      args.push(...f.encode(s.quality === 'auto' ? AUTO_KBPS : s.quality));
    }
    if (f.extra) args.push(...f.extra);
    return { args, copy };
  }

  // ---------- 对外 ----------
  // 转换一个文件。onProgress(0~1 或 null, 文字)
  // 返回 { blob, ext, copy, info, peaks: 波形(Uint8Array,可能为 null) }
  async function convert(file, settings, onProgress) {
    const f = FORMATS[settings.format];
    const inName = 'in.' + ((file.name.match(/\.([A-Za-z0-9]{1,5})$/)?.[1] || 'bin').toLowerCase());
    onProgress?.(null, '读取文件信息…');
    const { info } = await call({ cmd: 'probe', file, inName });
    const { args, copy } = plan(info, settings);
    const label = copy ? '提取音轨…' : settings.loudnorm ? '分析响度并转换…' : '转换中…';
    onProgress?.(info.duration ? 0 : null, label);
    const { bytes, peaks } = await call({ cmd: 'run', file, inName, args, outName: 'out.' + f.ext }, (sec) => info.duration && onProgress?.(Math.min(0.99, sec / info.duration), label));
    return { blob: new Blob([bytes], { type: f.mime }), ext: f.ext, copy, info, peaks };
  }

  return { convert, cancel, warm, Cancelled, FORMATS, AUTO_KBPS };
})();
