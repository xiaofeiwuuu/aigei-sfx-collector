// 爱给网冒烟测试。没有真实页面样本,这里用一个只含扩展所依赖结构的最小模拟页:
// li.audio-item-box[itemid]、.audio-player-btn、.title-name、.audio-download-box、window.callBackAudioFilePlay。
import path from 'node:path';
import { SHOTS, TONE, sleep, serve, launch, checker } from './lib.mjs';

const play = (id, url) => `onclick="window.callBackAudioFilePlay('${id}', JSON.stringify({url:'${url}'}))"`;
const row = (id, t, url = `/audio/${id}.mp3`) => `<li class="audio-item-box" itemid="${id}" js-audio-wave-type="rowPc" style="display:flex;align-items:center;gap:16px;padding:14px 18px;border-bottom:1px solid #eee;list-style:none">
  <a class="audio-player-btn" href="javascript:;" ${play(id, url)} style="width:34px;height:34px;border-radius:50%;background:#ff7a00"></a>
  <span class="title-name" title="${t}" style="flex:1;font-size:15px">${t}</span>
  <span class="audio-download-box"><button style="height:30px;padding:0 12px;border:1px solid #ccc;background:#fff;border-radius:3px">下载</button></span></li>`;
const card = (id, t) => `<li class="audio-item-box" itemid="${id}" js-audio-wave-type="boxPc" style="list-style:none;width:210px;padding:10px;border:1px solid #eee;border-radius:4px">
  <a class="audio-player-btn" href="javascript:;" ${play(id, `/audio/${id}.mp3`)} style="width:28px;height:28px;border-radius:50%;background:#ff7a00;display:inline-block"></a>
  <span class="title-name" title="${t}">${t}</span><div class="audio-item-row1"><div class="info" style="overflow:hidden;line-height:24px;color:#999">00:03</div></div></li>`;
// 101 同时出现在热门卡片和列表里:两处都要有各自的按钮
const html = `<!doctype html><meta charset="utf-8"><title>模拟</title><body style="margin:0;font:14px sans-serif;background:#fff"><script>window.callBackAudioFilePlay=function(){}</script>
<ul style="display:flex;gap:12px;padding:20px">${card('101', '按键 点击')}${card('202', '热门卡片二')}</ul><ul style="padding:0 20px;margin:0">${row('101', '按键 点击')}${row('102', '水滴声')}${row('103', '取不到的', '/bad')}</ul></body>`;

let audioHits = 0;
const { port } = await serve('www.aigei.com', (req, res) => {
  if (req.url.startsWith('/audio/')) { audioHits++; return res.writeHead(200, { 'content-type': 'audio/mpeg', 'cache-control': 'no-store' }).end(TONE); }
  if (req.url === '/bad') return res.writeHead(403).end('no');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
});
const { browser, files, read } = await launch({ 'www.aigei.com': port });
const { check, done } = checker('爱给网(最小模拟页)');
const page = await browser.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.setViewport({ width: 900, height: 480 });
await page.goto('https://www.aigei.com/sound/', { waitUntil: 'load' });
await page.waitForSelector('.sfx-dl');

check('5 条都有按钮(同一音效出现两次也各有一个),卡片用小号', (await page.$$eval('.sfx-dl', (a) => a.length)) === 5 && (await page.$$eval('.sfx-mini', (a) => a.length)) === 2 && (await page.$$eval('.sfx-row', (a) => a.length)) === 3);
await page.click('li[js-audio-wave-type="rowPc"][itemid="102"] .sfx-dl');
await page.waitForFunction(() => /已下载|失败/.test(document.querySelector('li[itemid="102"] .sfx-dl').textContent));
await sleep(800);
const f = files('aigei');
check('单条下载成功且文件一致', f.length === 1 && f[0] === '102_水滴声.mp3' && read('aigei', f[0]).equals(TONE), f.join(','));
await page.click('#sfx-bulk .sfx-all');
await page.waitForFunction(() => /^(完成|已停止|连续)/.test(document.querySelector('#sfx-bulk .sfx-msg').textContent), { timeout: 60000 });
const msg = await page.$eval('#sfx-bulk .sfx-msg', (e) => e.textContent);
check('批量:4 成功 1 失败', /成功 4,失败 1/.test(msg), msg);
check('批量:取不到的那条显示 HTTP 403', /失败:HTTP 403/.test(await page.$eval('li[itemid="103"] .sfx-dl', (b) => b.textContent)));
check('文件:3 个不同音效', files('aigei').sort().join(',') === '101_按键_点击.mp3,102_水滴声.mp3,202_热门卡片二.mp3', files('aigei').join(','));
check('页面无报错', errs.length === 0, errs.join(' | '));
await sleep(700);
await page.screenshot({ path: path.join(SHOTS, 'aigei.png') });
await browser.close();
done();
