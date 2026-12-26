// Zapsplat:试听 MP3 的「直接下载」按钮。
// 页面样本是从网站另存的(tests/fixtures/zapsplat/home.html 首页、detail.html 音效包详情、list.html 音效包列表,不入库)。
// 去掉样本里的脚本(播放器已经是渲染好的状态),样式和图片从真实站点代理。
import fs from 'node:fs';
import path from 'node:path';
import { FIX, SHOTS, TONE, sleep, serve, launch, checker, proxyStatic } from './lib.mjs';

const dir = path.join(FIX, 'zapsplat');
const need = ['home.html', 'detail.html', 'list.html'].filter((f) => !fs.existsSync(path.join(dir, f)));
if (need.length) { console.log(`\n== Zapsplat ==\nSKIP  缺少页面样本 tests/fixtures/zapsplat/{${need.join(',')}}`); process.exit(0); }
const load = (f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '');

const hits = [];
const site = await serve('www.zapsplat.com', async (req, res) => {
  const p = req.url.split('?')[0];
  const html = (body) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
  if (p === '/') return html(load('home.html'));
  if (p === '/sound-effect-packs/game-chimes/') return html(load('detail.html'));
  if (p === '/sound-effect-packs/') return html(load('list.html'));
  if (p.endsWith('.mp3')) { hits.push(p); return res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': TONE.length }).end(TONE); }
  if (!(await proxyStatic('https://www.zapsplat.com', req.url, res))) res.writeHead(404).end();
});

const { browser, files, read } = await launch({ 'www.zapsplat.com': site.port });
const { check, done } = checker('Zapsplat');
const waitBtn = (page, sel) => page.waitForFunction((sel) => /已下载|失败/.test(document.querySelector(sel)?.textContent || ''), { timeout: 15000 }, sel);
const visible = (page) => page.$$eval('.sfx-dl', (bs) => bs.map((b) => { b.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 40 && r.height > 15 && (top === b || b.contains(top)); }));

// ---------- 首页 ----------
const home = await browser.newPage();
await home.setViewport({ width: 1440, height: 900 });
await home.goto('https://www.zapsplat.com/', { waitUntil: 'domcontentloaded' });
await home.waitForSelector('.sfx-dl', { timeout: 8000 });
await sleep(1500);
const h = await home.evaluate(() => {
  const rows = [...document.querySelectorAll('.sound-effect-container')].filter((e) => e.querySelector('.zs-audio-player[data-mp3]'));
  const of = (e) => e.querySelector('.sfx-dl')?.textContent || null;
  return { total: rows.length, premium: rows.filter((e) => e.matches('.premium-item')).map(of), free: rows.filter((e) => e.matches('.sound-row:not(.premium-item)')).map(of), packs: rows.filter((e) => !e.matches('.sound-row')).map(of) };
});
check('首页:能试听的每一条都有「直接下载」(免费音效、音效包卡片、付费音效)', h.total === 16 && [...h.free, ...h.packs, ...h.premium].length === 16 && [...h.free, ...h.packs, ...h.premium].every((t) => t === '直接下载') && h.premium.length >= 1, JSON.stringify(h));
{
  const bad = await home.$$eval('.sfx-dl', (bs) => bs.map((b) => [getComputedStyle(b.querySelector('.t')).color, getComputedStyle(b).backgroundColor, b.offsetHeight].join(' ')).filter((x) => x !== 'rgb(255, 255, 255) rgb(255, 59, 48) 26'));
  check('按钮是红底白字、统一的 26px 胶囊', bad.length === 0, JSON.stringify(bad));
}
let vis = await visible(home);
check('首页:按钮都看得见、点得到', vis.every(Boolean), JSON.stringify(vis));
const firstSel = '.sound-row:not(.premium-item) .sfx-dl';
await home.$eval(firstSel, (b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
await sleep(300);
await home.screenshot({ path: path.join(SHOTS, 'zapsplat-home.png') });
const first = await home.$eval(firstSel, (b) => { const e = b.closest('.sound-effect-container'), p = e.querySelector('.zs-audio-player'); return { id: p.dataset.id, url: p.dataset.mp3 }; });
await home.click(firstSel);
await waitBtn(home, firstSel);
let f = files('zapsplat');
check('单条:文件名是 <编号>_<音效名>.mp3,内容就是试听文件', f.length === 1 && f[0].startsWith(first.id + '_') && f[0].endsWith('.mp3') && f[0].length > first.id.length + 8 && read('zapsplat', f[0]).equals(TONE) && hits.some((x) => first.url.endsWith(x)), `${f.join(',')};${await home.$eval(firstSel, (b) => b.textContent)}`);
await home.close();

// ---------- 音效包详情 ----------
const detail = await browser.newPage();
await detail.setViewport({ width: 1440, height: 900 });
await detail.goto('https://www.zapsplat.com/sound-effect-packs/game-chimes/', { waitUntil: 'domcontentloaded' });
await detail.waitForSelector('.sfx-dl', { timeout: 8000 });
await sleep(1500);
const d = await detail.evaluate(() => ({ rows: document.querySelectorAll('.sound-row').length, btns: [...document.querySelectorAll('.sound-row .sfx-dl')].map((b) => b.textContent), right: [...document.querySelectorAll('.sound-row .sfx-dl')].every((b) => b.parentElement.matches('.sound-effect-title')), bulk: !!document.getElementById('sfx-bulk') }));
check('包详情:里面 31 条音效每条一个「直接下载」(在标题右边),有「下载本页全部」', d.rows === 31 && d.btns.length === 31 && d.btns.every((t) => t === '直接下载') && d.right && d.bulk, JSON.stringify({ ...d, btns: d.btns.length }));
vis = await visible(detail);
check('包详情:按钮都看得见、点得到', vis.every(Boolean), JSON.stringify(vis));
await detail.evaluate(() => scrollTo(0, 0));
await sleep(300);
await detail.screenshot({ path: path.join(SHOTS, 'zapsplat-detail.png') });
await detail.$eval('.sound-row .sfx-dl', (b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
await sleep(300);
await detail.screenshot({ path: path.join(SHOTS, 'zapsplat-detail-rows.png') });
await detail.close();

// ---------- 音效包列表 ----------
const list = await browser.newPage();
await list.setViewport({ width: 1440, height: 900 });
await list.goto('https://www.zapsplat.com/sound-effect-packs/', { waitUntil: 'domcontentloaded' });
await list.waitForSelector('.sfx-dl', { timeout: 8000 });
await sleep(1500);
const l = await list.$$eval('.sound-pack-archive-card', (cs) => cs.map((c) => c.querySelector('.sfx-dl')?.textContent || null));
check('包列表:每张卡片一个「直接下载」', l.length === 10 && l.every((t) => t === '直接下载'), JSON.stringify(l));
vis = await visible(list);
check('包列表:按钮都看得见、点得到', vis.every(Boolean), JSON.stringify(vis));
await list.$eval('.sfx-dl', (b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
await sleep(300);
await list.screenshot({ path: path.join(SHOTS, 'zapsplat-list.png') });
await list.click('.sound-pack-archive-card .sfx-dl');
await waitBtn(list, '.sound-pack-archive-card .sfx-dl');
f = files('zapsplat');
check('包列表:点按钮存下卡片上试听的那份文件', f.length === 2 && hits.some((x) => /sound-effect-pack-previews\//.test(x)), f.join(','));
await browser.close();
done();
