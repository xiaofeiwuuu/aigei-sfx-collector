// 100Audio:试听文件的「直接下载」按钮。
// 页面样本是从网站另存的(tests/fixtures/100audio/list.html 首页列表、detail.html 详情页,不入库)。
// 去掉样本里的脚本(播放器已经是渲染好的状态),样式和图片从真实站点代理。
import fs from 'node:fs';
import path from 'node:path';
import { FIX, SHOTS, TONE, sleep, serve, launch, checker, proxyStatic } from './lib.mjs';

const dir = path.join(FIX, '100audio');
const need = ['list.html', 'detail.html'].filter((f) => !fs.existsSync(path.join(dir, f)));
if (need.length) { console.log(`\n== 100Audio ==\nSKIP  缺少页面样本 tests/fixtures/100audio/{${need.join(',')}}`); process.exit(0); }
const load = (f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '');

const site = await serve('100audio.com', async (req, res) => {
  const p = req.url.split('?')[0];
  const html = (body) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
  if (p === '/') return html(load('list.html'));
  if (p === '/download/4238326/') return html(load('detail.html'));
  if (!(await proxyStatic('https://100audio.com', req.url, res))) res.writeHead(404).end();
});
const cdn = await serve('lightrain.com.cn', async (req, res) => { if (!(await proxyStatic('https://lightrain.com.cn', req.url, res))) res.writeHead(404).end(); });
// 试听文件服务器:和真实的一样允许跨域读取
const hits = [];
const media = await serve('100audio.100market.net', (req, res) => { hits.push(req.url); res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': TONE.length, 'access-control-allow-origin': '*' }).end(TONE); });

const { browser, files, read } = await launch({ '100audio.com': site.port, 'lightrain.com.cn': cdn.port, '100audio.100market.net': media.port });
const { check, done } = checker('100Audio');
const waitBtn = (page, sel) => page.waitForFunction((sel) => /已下载|失败/.test(document.querySelector(sel)?.textContent || ''), { timeout: 15000 }, sel);

// ---------- 列表 ----------
const page = await browser.newPage();
await page.goto('https://100audio.com/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.sfx-dl', { timeout: 8000 });
await sleep(1200);
const n = await page.$$eval('.wavesurfer-block', (a) => a.length);
check('每个播放器一个「直接下载」按钮,紧跟在站点的「下载」按钮后面', n === 10 && await page.$$eval('.wavesurfer-block', (bs) => bs.every((b) => { const d = b.querySelector('.sfx-dl'); return d && d.textContent === '直接下载' && d.previousElementSibling.matches('[class*="wavesurfer-download"]'); })), `${await page.$$eval('.sfx-dl', (a) => a.length)}/${n}`);
check('按钮是红底白字', await page.$$eval('.sfx-dl', (bs) => bs.every((b) => getComputedStyle(b.querySelector('.t')).color === 'rgb(255, 255, 255)' && getComputedStyle(b).backgroundColor === 'rgb(255, 59, 48)')));
const vis = await page.$$eval('.sfx-dl', (bs) => bs.map((b) => { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 40 && r.height > 15 && (top === b || b.contains(top)); }));
check('按钮都看得见、点得到(没有被别的元素盖住)', vis.every(Boolean), JSON.stringify(vis));
check('不提供整页批量下载', (await page.$('#sfx-bulk')) === null);
await page.$eval('.sfx-dl', (b) => b.scrollIntoView({ block: 'center' }));
await sleep(300);
check('按钮是统一规格:26px 高的圆角胶囊', await page.$$eval('.sfx-dl:not(.sfx-lg)', (bs) => bs.length > 0 && bs.every((b) => { const r = b.getBoundingClientRect(); return Math.round(r.height) === 26 && parseFloat(getComputedStyle(b).borderRadius) >= 13; })));
await page.screenshot({ path: path.join(SHOTS, '100audio-list.png') });
const first = await page.$eval('.wavesurfer-block', (b) => ({ url: b.querySelector('.wavesurfer-player').dataset.url, id: b.querySelector('.wavesurfer-player').dataset.url.match(/(\d+)Preview/)[1] }));
await page.click('.wavesurfer-block .sfx-dl');
await waitBtn(page, '.wavesurfer-block .sfx-dl');
let f = files('100audio');
check('单条:文件名是 <产品编号>_<曲名>.mp3,内容是试听文件', f.length === 1 && f[0].startsWith(first.id + '_') && f[0].endsWith('.mp3') && f[0].length > first.id.length + 6 && read('100audio', f[0]).equals(TONE) && hits.some((h) => first.url.endsWith(h)), `${f.join(',')};${await page.$eval('.wavesurfer-block .sfx-dl', (b) => b.textContent)}`);
await page.close();

// ---------- 详情页 ----------
const detail = await browser.newPage();
await detail.goto('https://100audio.com/download/4238326/', { waitUntil: 'domcontentloaded' });
await detail.waitForSelector('.sfx-dl', { timeout: 8000 });
await sleep(1200);
check('详情页:播放器上有一个「直接下载」按钮', (await detail.$$eval('.sfx-dl', (a) => a.length)) === 1);
await detail.screenshot({ path: path.join(SHOTS, '100audio-detail.png') });
const before = hits.length;
await detail.click('.sfx-dl');
await waitBtn(detail, '.sfx-dl');
f = files('100audio');
check('详情页:下载成功,名字是 4238326_<页面标题>.mp3(同名文件覆盖)', /已下载/.test(await detail.$eval('.sfx-dl', (b) => b.textContent)) && f.includes('4238326_超燃_国风_东方_华章_国潮.mp3') && hits.length === before + 1, `${f.join(',')};请求 ${hits.length - before} 次`);
await browser.close();
done();
