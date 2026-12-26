// 在后台线程里跑 ffmpeg(vendor/ffmpeg,WebAssembly 版)。页面通过 engine.js 和它通信。
// 输入文件用 WORKERFS 挂进来:ffmpeg 按需读取文件的某一段,不把整个文件拷进内存,所以几 GB 的视频也能处理。
// 输出写在内存里(只有音频,体积小),转完读出来交回页面。
importScripts('../vendor/ffmpeg/ffmpeg-core.js');

const base = new URL('../vendor/ffmpeg/', self.location.href).href;
let logs = [];
let onLog = null;
const boot = createFFmpegCore({
  // 核心脚本从这个地址的 # 后面读出 wasm 文件的位置
  mainScriptUrlOrBlob: `${base}ffmpeg-core.js#${btoa(JSON.stringify({ wasmURL: base + 'ffmpeg-core.wasm' }))}`,
}).then((core) => {
  core.setLogger(({ message }) => { logs.push(message); onLog?.(message); });
  try { core.FS.mkdir('/in'); core.FS.mkdir('/out'); } catch (_) {}
  return core;
});
boot.then(() => postMessage({ type: 'ready' }), (e) => postMessage({ type: 'fatal', error: String(e?.message || e) }));

const seconds = (h, m, s) => Number(h) * 3600 + Number(m) * 60 + Number(s);

// 从 ffmpeg 打印的文件信息里读出时长和第一条音轨
function parseInfo(text) {
  const d = text.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  const a = text.match(/Stream #\d+[:.]\d+[^\n]*?: Audio: ([\w-]+)([^\n]*)/);
  const info = { duration: d ? seconds(d[1], d[2], d[3]) : 0, hasVideo: /Stream #\d+[:.]\d+[^\n]*?: Video: (?!mjpeg|png|bmp|gif)/.test(text), audio: null };
  if (a) {
    const rest = a[2];
    const layout = rest.match(/Hz, ([^,\n]+)/)?.[1]?.trim() || '';
    const channels = /^mono/.test(layout) ? 1 : /^stereo/.test(layout) ? 2 : (layout.match(/^(\d+)\.(\d+)/) ? Number(RegExp.$1) + Number(RegExp.$2) : Number(layout.match(/^(\d+) channels/)?.[1]) || 2);
    info.audio = { codec: a[1], sampleRate: Number(rest.match(/(\d+) Hz/)?.[1]) || 0, channels, bitrate: Number(rest.match(/(\d+) kb\/s/)?.[1]) || 0 };
  }
  return info;
}

// 把 ffmpeg 的报错翻成人话
function explain(text) {
  if (/does not contain any stream|matches no streams|Output file #0 does not contain/i.test(text)) return '这个文件里没有声音';
  if (/Invalid data found when processing input|Invalid argument|moov atom not found/i.test(text)) return '不是能识别的音视频文件(或者文件不完整)';
  if (/out of memory|Cannot allocate|memory access out of bounds|Aborted\(/i.test(text)) return '内存不够,文件太大或太长';
  const last = text.split('\n').map((l) => l.trim()).filter((l) => l && !/^(size=|video:|frame=|\[|Conversion failed)/.test(l)).pop();
  return '转换失败' + (last ? ':' + last.slice(0, 120) : '');
}

// 16 位 PCM(用 16 位是为了很小声的文件也能量出起伏)→ 最多 800 段,每段取最大振幅(换算成 0~255),并按全曲最大值拉满,小声的文件也能看出起伏
function toPeaks(pcm) {
  const n = Math.min(800, pcm.length);
  if (!n) return null;
  const max = new Int32Array(n);
  let top = 1;
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = Math.floor((i * pcm.length) / n), end = Math.floor(((i + 1) * pcm.length) / n); j < end; j++) { const v = Math.abs(pcm[j]); if (v > m) m = v; }
    max[i] = m;
    if (m > top) top = m;
  }
  const peaks = new Uint8Array(n);
  for (let i = 0; i < n; i++) peaks[i] = Math.round((max[i] / top) * 255);
  return peaks;
}

self.onmessage = async ({ data }) => {
  const { id, cmd, file, inName, args, outName } = data;
  let core;
  try { core = await boot; } catch (e) { return postMessage({ id, type: 'error', error: '转换引擎加载失败' }); }
  const input = '/in/' + inName;
  let mounted = false;
  try {
    core.FS.mount(core.FS.filesystems.WORKERFS, { blobs: [{ name: inName, data: file }] }, '/in');
    mounted = true;
    logs = [];
    if (cmd === 'probe') {
      core.exec('-hide_banner', '-i', input); // 不给输出文件:ffmpeg 打印完文件信息就退出
      const text = logs.join('\n');
      const info = parseInfo(text);
      if (!info.audio) return postMessage({ id, type: 'error', error: /Invalid data|moov atom not found/i.test(text) || !/Stream #/.test(text) ? '不是能识别的音视频文件(或者文件不完整)' : '这个文件里没有声音' });
      return postMessage({ id, type: 'done', info });
    }
    let last = 0;
    onLog = (line) => {
      const t = line.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
      const now = Date.now();
      if (t && now - last > 150) { last = now; postMessage({ id, type: 'progress', seconds: seconds(t[1], t[2], t[3]) }); }
    };
    const out = '/out/' + outName;
    const ret = core.exec('-hide_banner', '-i', input, ...args, out);
    onLog = null;
    if (ret !== 0) return postMessage({ id, type: 'error', error: explain(logs.join('\n')) });
    const bytes = core.FS.readFile(out);
    if (!bytes.length) { core.FS.unlink(out); return postMessage({ id, type: 'error', error: '这个文件里没有声音' }); }
    // 顺手算出波形:把结果解成很低采样率的单声道,再按段取最大振幅。这样再长的文件也只占很少内存
    let peaks = null;
    try {
      core.reset();
      if (core.exec('-hide_banner', '-v', 'error', '-i', out, '-vn', '-ac', '1', '-ar', '4000', '-f', 's16le', '/out/peaks.raw') === 0) {
        { const raw = core.FS.readFile('/out/peaks.raw'); peaks = toPeaks(new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength >> 1)); }
        core.FS.unlink('/out/peaks.raw');
      }
    } catch (_) {}
    core.FS.unlink(out);
    postMessage({ id, type: 'done', bytes, peaks }, [bytes.buffer]);
  } catch (e) {
    postMessage({ id, type: 'error', error: explain(logs.join('\n') + '\n' + String(e?.message || e)) });
  } finally {
    onLog = null;
    try { core.reset(); } catch (_) {}
    if (mounted) try { core.FS.unmount('/in'); } catch (_) {}
  }
};
