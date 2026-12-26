// 音频转换(内置 ffmpeg):用本机的 ffmpeg 现场生成几个小文件,在扩展的转换页面里转,再用 ffprobe / ffmpeg 检查结果。
// 本机没有 ffmpeg 时跳过。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { SHOTS, tmp, sleep, launch, checker } from './lib.mjs';

const has = (cmd) => { try { execFileSync(cmd, ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } };
if (!has('ffmpeg') || !has('ffprobe')) { console.log('\n== 音频转换 ==\nSKIP  本机没有 ffmpeg / ffprobe'); process.exit(0); }

const src = path.join(tmp, 'media');
fs.mkdirSync(src);
const ff = (...args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const TONE = (sec, extra = '') => ['-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=44100:duration=${sec}${extra}`];
const PICTURE = ['-f', 'lavfi', '-i', 'testsrc=size=160x120:rate=10'];
const file = (name, ...args) => { const f = path.join(src, name); ff(...args, f); return f; };
const mp4 = file('旅行 vlog.mp4', ...PICTURE, ...TONE(3), '-t', '3', '-c:v', 'mpeg4', '-c:a', 'aac', '-b:a', '128k', '-ac', '2');
const webm = file('screen.webm', ...PICTURE, ...TONE(3), '-t', '3', '-c:v', 'libvpx', '-c:a', 'libopus');
const mkv = file('movie.mkv', ...PICTURE, ...TONE(3), '-t', '3', '-c:v', 'mpeg4', '-c:a', 'ac3', '-ac', '6');           // MKV + 5.1 声道 AC-3
const silent = file('silent.mp4', ...PICTURE, '-t', '1', '-c:v', 'mpeg4');
const song = file('song.wav', '-f', 'lavfi', '-i', 'anoisesrc=color=pink:sample_rate=44100:duration=10', '-ac', '2');   // 10 秒立体声 WAV,约 1.7 MB
const oldMp3 = file('old.mp3', ...TONE(3), '-c:a', 'libmp3lame', '-b:a', '128k');
const gap = file('gap.wav', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=1', ...TONE(1), '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:d=1', '-filter_complex', '[0][1][2]concat=n=3:v=0:a=1'); // 1 秒静音 + 1 秒声音 + 1 秒静音
const quiet = file('quiet.wav', ...TONE(4), '-af', 'volume=-30dB');
const long = file('long.flac', ...TONE(1500), '-c:a', 'flac');                                                            // 25 分钟,用来测取消
const notMedia = path.join(src, 'notes.txt'); fs.writeFileSync(notMedia, 'hello');

const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f]).toString());
const packetMd5 = (f) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', f, '-map', '0:a:0', '-c', 'copy', '-f', 'md5', '-']).toString().trim();
const decodes = (f) => { try { execFileSync('ffmpeg', ['-hide_banner', '-v', 'error', '-xerror', '-i', f, '-f', 'null', '-']); return true; } catch { return false; } };
const volume = (f) => Number(spawnSync('ffmpeg', ['-hide_banner', '-i', f, '-af', 'volumedetect', '-f', 'null', '-']).stderr.toString().match(/mean_volume: (-?[\d.]+) dB/)?.[1]);

const { browser } = await launch();
const { check, done } = checker('音频转换');
const sw = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://'), { timeout: 10000 });
const id = new URL(sw.url()).host;
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('页面报错:', e.message));
await page.goto(`chrome-extension://${id}/tools/converter.html`);
await page.evaluate(() => localStorage.clear());
await page.reload();
await sleep(900);
await page.screenshot({ path: path.join(SHOTS, 'converter-empty.png') });
const dlDir = () => { const d = fs.readdirSync(tmp).filter((x) => x.startsWith('downloads-')).map((x) => path.join(tmp, x)); return d[d.length - 1]; };
const dl = (name) => path.join(dlDir(), name);
const input = await page.$('#file');
const set = async (opts) => { for (const [k, v] of Object.entries(opts)) { if (typeof v === 'boolean') { if ((await page.$eval('#' + k, (b) => b.getAttribute('aria-checked') === 'true')) !== v) await page.$eval('#' + k, (b) => b.click()); } else await page.$eval(`#${k} button[data-value="${v}"]`, (b) => b.click()); } };
let total = 0;
// 每次选文件都是新的一批(替换掉之前的),所以只等这一批
const run = async (...files) => { total = files.length; await input.uploadFile(...files); await page.click('#start'); await page.waitForFunction((n) => document.querySelectorAll('.item').length === n && document.querySelectorAll('.item[data-state="done"], .item[data-state="error"]').length === n, { timeout: 120000 }, total); return rows(); };
const rows = () => page.$$eval('.item', (els) => els.map((e) => ({ name: e.querySelector('.name').textContent, state: e.dataset.state, meta: e.querySelector('.meta').textContent, tag: e.querySelector('.tag')?.textContent || '' })));

check('默认是 MP3 + 自动音质,更多设置收起', await page.evaluate(() => document.querySelector('#format [aria-checked="true"]').dataset.value === 'mp3' && document.querySelector('#quality [aria-checked="true"]').dataset.value === 'auto' && !document.getElementById('panel').classList.contains('open')));

// ---- 选了文件不会自动开始 ----
await input.uploadFile(mp4);
await sleep(1500);
let first = await page.evaluate(() => ({ state: document.querySelector('.item').dataset.state, meta: document.querySelector('.item .meta').textContent, btn: document.getElementById('start').textContent, disabled: document.getElementById('start').disabled, go: !document.getElementById('go').hidden }));
check('选好文件后只是列出来「待转换」,不会自己开始;出现「开始转换」按钮', first.state === 'ready' && /待转换/.test(first.meta) && first.go && !first.disabled && first.btn === '开始转换 1 个文件 → MP3' && fs.readdirSync(dlDir()).length === 0, JSON.stringify(first));
await set({ format: 'm4a', quality: '128' });
check('改设置时按钮上的目标格式跟着变', (await page.$eval('#start', (b) => b.textContent)) === '开始转换 1 个文件 → M4A 128k');
await set({ format: 'mp3', quality: 'auto' });
await page.screenshot({ path: path.join(SHOTS, 'converter-ready.png'), fullPage: true });
await page.click('.item .act.x');
await sleep(400);

// ---- MP3(默认) ----
let r = await run(mp4, oldMp3, mkv, silent, notMedia);
await page.screenshot({ path: path.join(SHOTS, 'converter-list.png'), fullPage: true });
let p = probe(dl('旅行 vlog.mp3'));
check('视频 → MP3:只有一条 mp3 音轨,约 192 kbps,时长约 3 秒', r[0].state === 'done' && p.streams.length === 1 && p.streams[0].codec_name === 'mp3' && Math.abs(p.streams[0].bit_rate - 192000) < 12000 && Math.abs(p.format.duration - 3) < 0.15 && decodes(dl('旅行 vlog.mp3')), `${r[0].meta} | ${p.streams[0].codec_name} ${p.streams[0].bit_rate} ${p.format.duration}s`);
check('转出来确实有声音', volume(dl('旅行 vlog.mp3')) > -30, `平均音量 ${volume(dl('旅行 vlog.mp3'))} dB`);
check('本来就是 MP3 的:标记「无损提取」,数据原样', r[1].tag === '无损提取' && packetMd5(dl('old.mp3')) === packetMd5(oldMp3), JSON.stringify(r[1]));
p = probe(dl('movie.mp3'));
check('MKV + 5.1 声道:能转,压成立体声 MP3', r[2].state === 'done' && p.streams[0].codec_name === 'mp3' && p.streams[0].channels === 2 && Math.abs(p.format.duration - 3) < 0.2, `${JSON.stringify(r[2])} ${p.streams[0].channels}ch`);
check('没有声音的视频:提示原因,不生成文件', r[3].state === 'error' && /没有声音/.test(r[3].meta) && !fs.existsSync(dl('silent.mp3')), JSON.stringify(r[3]));
check('不是音视频的文件:提示原因', r[4].state === 'error' && /不是能识别的音视频文件/.test(r[4].meta), JSON.stringify(r[4]));

// ---- M4A ----
await set({ format: 'm4a' });
r = await run(mp4, webm);
check('重新选文件后列表里只有新选的 2 个(之前的 5 个被替换),提示写着会替换', r.length === 2 && (await page.$eval('#drop .title', (e) => e.textContent)) === '重新选择文件' && /替换/.test(await page.$eval('#drop .sub', (e) => e.textContent)) && fs.existsSync(dl('movie.mp3')), JSON.stringify(r.map((x) => x.name)));
check('MP4 → M4A 自动:无损提取,音频数据和原视频逐包一致', r[0].tag === '无损提取' && packetMd5(dl('旅行 vlog.m4a')) === packetMd5(mp4) && probe(dl('旅行 vlog.m4a')).streams.length === 1 && decodes(dl('旅行 vlog.m4a')), JSON.stringify(r[0]));
p = probe(dl('screen.m4a'));
check('WebM → M4A:重新编码成 AAC', r[1].tag === 'M4A' && p.streams[0].codec_name === 'aac' && Math.abs(p.format.duration - 3) < 0.2 && decodes(dl('screen.m4a')), `${JSON.stringify(r[1])} ${p.streams[0].codec_name}`);

// ---- 压缩 ----
await set({ format: 'mp3', quality: '64' });
r = await run(song);
p = probe(dl('song.mp3'));
const before = fs.statSync(song).size, after = fs.statSync(dl('song.mp3')).size;
check('音质 64:码率约 64 kbps,体积明显变小,界面显示小了多少', Math.abs(p.streams[0].bit_rate - 64000) < 6000 && after < before * 0.08 && /小了 9\d%/.test(r[0].meta) && r[0].tag === 'MP3 64k', `${before} → ${after};${r[0].meta}`);
await set({ quality: '320' });
r = await run(mp4);
check('音质 320:码率约 320 kbps;同名文件自动加序号', Math.abs(probe(dl('旅行 vlog (1).mp3')).streams[0].bit_rate - 320000) < 16000, fs.readdirSync(dlDir()).join(','));

// ---- 更多设置 ----
await page.click('#toggle');
await set({ quality: 'auto', channels: '1', rate: '22050' });
r = await run(song);
p = probe(dl('song (1).mp3')).streams[0];
check('单声道 + 22 k 采样率生效', p.channels === 1 && Number(p.sample_rate) === 22050, `${p.channels}ch ${p.sample_rate}Hz`);
await set({ channels: 'keep', rate: 'keep', trim: true, format: 'wav' });
r = await run(gap);
p = probe(dl('gap.wav'));
check('去掉首尾静音:3 秒(中间 1 秒有声)裁成约 1 秒;WAV 是 16 位 PCM', p.streams[0].codec_name === 'pcm_s16le' && Math.abs(p.format.duration - 1) < 0.15, `${p.streams[0].codec_name} ${p.format.duration}s`);
check('无损格式时音质一栏不可选', await page.$eval('#quality-row', (e) => e.classList.contains('off')));
await set({ trim: false, loudnorm: true, format: 'flac' });
r = await run(quiet);
p = probe(dl('quiet.flac'));
check('统一响度:很小声的文件被拉大,采样率保持 44.1 k;FLAC 输出', p.streams[0].codec_name === 'flac' && Number(p.streams[0].sample_rate) === 44100 && volume(dl('quiet.flac')) > volume(quiet) + 10, `${volume(quiet)} dB → ${volume(dl('quiet.flac'))} dB,${p.streams[0].sample_rate}Hz`);
await page.screenshot({ path: path.join(SHOTS, 'converter-settings.png'), fullPage: true });

// ---- 取消 ----
await set({ format: 'mp3', loudnorm: false });
await input.uploadFile(long, mp4);
await page.click('#start');
total = 2;
await page.waitForFunction(() => /转换中… \d+%/.test(document.querySelector('.item[data-state="busy"] .meta')?.textContent || ''), { timeout: 60000 });
const seen = await page.$eval('.item[data-state="busy"] .meta', (e) => e.textContent);
await page.click('.item[data-state="busy"] .act.cancel');
await page.waitForFunction((n) => document.querySelectorAll('.item[data-state="done"], .item[data-state="error"]').length >= n, { timeout: 60000 }, total);
r = (await rows()).slice(-2);
check('转换时显示进度,可以取消;取消后队列里下一个照常完成', /\d+%/.test(seen) && r[0].state === 'error' && r[0].meta === '已取消' && !fs.existsSync(dl('long.mp3')) && r[1].state === 'done', `${seen} | ${JSON.stringify(r)}`);

// ---- 其他 ----
check('设置会记住', await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('sfx-convert-settings')); return s.format === 'mp3' && s.quality === 'auto'; }));
check('统计显示总数、完成数和前后体积', /共 \d+ 个,完成 \d+(.+ → .+),失败 1/.test(await page.$eval('#summary', (e) => e.textContent)), await page.$eval('#summary', (e) => e.textContent));
// ---- 选中转好的 → 改设置 → 重新转换 ----
await set({ format: 'flac' });
await run(quiet, gap, song);
await set({ format: 'mp3' });
{
  const idle = await page.evaluate(() => ({ t: document.getElementById('start').textContent, d: document.getElementById('start').disabled }));
  const card = await page.evaluateHandle(() => [...document.querySelectorAll('.item[data-state="done"]')].find((e) => e.querySelector('.name').textContent === 'quiet.flac'));
  await card.evaluate((e) => e.querySelector('.name').click());
  await set({ format: 'mp3', quality: '96' });
  const sel = await page.evaluate(() => ({ t: document.getElementById('start').textContent, d: document.getElementById('start').disabled, n: document.querySelectorAll('.item.selected').length }));
  check('点选一条转好的:它被选中,底部按钮变成「重新转换选中的 1 个 → 当前设置」', idle.d && !sel.d && sel.n === 1 && sel.t === '重新转换选中的 1 个 → MP3 96k', JSON.stringify({ idle, sel }));
  await page.screenshot({ path: path.join(SHOTS, 'converter-selected.png') });
  await page.click('#start');
  await page.waitForFunction(() => !document.querySelector('.item[data-state="wait"], .item[data-state="busy"]'), { timeout: 120000 });
  const after = await card.evaluate((e) => ({ name: e.querySelector('.name').textContent, tag: e.querySelector('.tag')?.textContent, sel: e.classList.contains('selected'), state: e.dataset.state }));
  check('点按钮后这一条按新设置重转(FLAC → MP3 96k),选中状态清除', after.state === 'done' && after.name === 'quiet.mp3' && after.tag === 'MP3 96k' && !after.sel && fs.existsSync(path.join(dlDir(), 'quiet.mp3')), JSON.stringify(after));
  await set({ format: 'mp3', quality: 'auto' });
}

// ---- 波形与试听 ----
const wave = await page.evaluate(() => {
  const it = [...document.querySelectorAll('.item[data-state="done"]')].find((e) => e.querySelector('.name').textContent === 'gap.flac');
  it.scrollIntoView({ block: 'center' });
  const c = it.querySelector('.wave canvas'), g = c.getContext('2d'), w = c.width, h = c.height;
  // 每一列里有多少个不透明的像素 = 那里的波形有多高
  const col = (x) => { const d = g.getImageData(Math.round(x), 0, 1, h).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; };
  const cols = []; for (let x = 1; x < w; x += 2) cols.push(col(x));
  return { shown: !it.querySelector('.wave').hidden, icon: getComputedStyle(it.querySelector('.icon')).color, hasNote: !!it.querySelector('.icon svg circle'), max: Math.max(...cols), min: Math.min(...cols.filter((n) => n > 0)), h, clock: it.querySelector('.clock').textContent };
});
check('转好的条目是音乐图标(不是绿色的勾),下面有波形', wave.shown && wave.hasNote && wave.icon === 'rgb(255, 59, 48)' && wave.max > wave.h * 0.6, JSON.stringify(wave));
const songSel = '.item[data-state="done"]';
const target = await page.evaluateHandle(() => [...document.querySelectorAll('.item[data-state="done"]')].find((e) => e.querySelector('.name').textContent === 'song.flac').querySelector('.wave canvas'));
await target.scrollIntoView();
const box = await target.boundingBox();
await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
await sleep(700);
let pl = await target.evaluate((c) => { const w = c.closest('.wave'); return { pos: Number(w.dataset.pos), playing: w.classList.contains('playing'), clock: w.querySelector('.clock').textContent, btn: w.querySelector('.play').title }; });
check('点波形中间:从一半的位置开始播放(10 秒的文件跳到约 5 秒),时间在走', pl.playing && pl.pos > 5 && pl.pos < 6.6 && /^0:0[56] \/ 0:10$/.test(pl.clock) && pl.btn === '暂停', JSON.stringify(pl));
await page.mouse.click(box.x + box.width * 0.2, box.y + box.height / 2);
await sleep(300);
pl = await target.evaluate((c) => Number(c.closest('.wave').dataset.pos));
check('再点前面的位置:跳回约 2 秒继续播', pl > 1.9 && pl < 2.9, String(pl));
await page.screenshot({ path: path.join(SHOTS, 'converter-wave.png') });
const other = await page.evaluateHandle(() => [...document.querySelectorAll('.item[data-state="done"]')].find((e) => e.querySelector('.name').textContent === 'gap.flac').querySelector('.wave .play'));
await other.evaluate((b) => b.click());
await sleep(300);
const two = await page.$$eval('.wave.playing', (a) => a.length);
await other.evaluate((b) => b.click());
await sleep(200);
check('同一时间只播一条;再点一次暂停', two === 1 && (await page.$$eval('.wave.playing', (a) => a.length)) === 0, `同时播放 ${two} 条`);
await page.click('#clear');
await sleep(500);
check('清空列表后回到初始的大拖放区', (await page.$$eval('.item', (e) => e.length)) === 0 && !(await page.$eval('#drop', (d) => d.classList.contains('compact'))));
check('页面没有向外发任何请求(文件不上传)', (await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => !e.name.startsWith('chrome-extension://') && !e.name.startsWith('blob:')).length)) === 0);
await browser.close();
done();
