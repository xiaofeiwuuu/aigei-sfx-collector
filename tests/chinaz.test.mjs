// 站长素材·音效:去广告 + 「直接下载」按钮。
// 页面样本是从网站另存的(tests/fixtures/chinaz/list.html 列表页、detail.html 详情页,不入库),
// 里面的广告已经是渲染好的状态。去掉样本里的脚本(广告和统计脚本本地也连不上),样式和图片从真实站点代理。
import fs from 'node:fs';
import path from 'node:path';
import { FIX, SHOTS, TONE, sleep, serve, launch, checker, proxyStatic } from './lib.mjs';

const dir = path.join(FIX, 'chinaz');
const need = ['list.html', 'detail.html'].filter((f) => !fs.existsSync(path.join(dir, f)));
if (need.length) { console.log(`\n== 站长素材 ==\nSKIP  缺少页面样本 tests/fixtures/chinaz/{${need.join(',')}}`); process.exit(0); }
const load = (f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '');

const site = await serve('sc.chinaz.com', async (req, res) => {
  const p = req.url.split('?')[0];
  const html = (body) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
  if (p === '/yinxiao/') return html(load('list.html'));
  if (p === '/yinxiao/261226184140.htm') return html(load('detail.html'));
  if (!(await proxyStatic('https://sc.chinaz.com', req.url, res))) res.writeHead(404).end();
});
// 文件服务器:和真实的一样,类型是 application/octet-stream,不带跨域响应头
const hits = [];
const files_ = await serve('downsc.chinaz.net', (req, res) => { hits.push(req.url); res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': TONE.length }).end(TONE); });

const { browser, files, read } = await launch({ 'sc.chinaz.com': site.port, 'downsc.chinaz.net': files_.port });
const { check, done } = checker('站长素材');
const shown = (page, sel) => page.$$eval(sel, (els) => els.filter((e) => e.getClientRects().length > 0).length);
const total = (page, sel) => page.$$eval(sel, (els) => els.length);
const waitBtn = (page, sel) => page.waitForFunction((sel) => /已下载|失败/.test(document.querySelector(sel)?.textContent || ''), { timeout: 15000 }, sel);

// ---------- 列表页 ----------
const page = await browser.newPage();
await page.goto('https://sc.chinaz.com/yinxiao/', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.sfx-dl', { timeout: 8000 });
await sleep(900);
const ADS = '[id^="AD"][class^="CLASS"], #leftFloatAd, .com-ggg-img-box, [data-ai-square-inflow], iframe[src*="pos.baidu.com"], .other-ad, .dl-left-gg';
check('列表页:样本里确实有广告', (await total(page, ADS)) >= 5, `${await total(page, ADS)} 处`);
check('列表页:顶部通栏、左下角浮窗、AI 配音推广条全部不显示', (await shown(page, ADS)) === 0, `还显示 ${await shown(page, ADS)} 处`);
const gap = await page.evaluate(() => { const h = document.querySelector('#Head').getBoundingClientRect(), n = document.querySelector('#Nav').getBoundingClientRect(), s = document.querySelector('#form1, #Screen').getBoundingClientRect(); return { headBottom: h.bottom, navTop: n.top, navBottom: n.bottom, contentTop: s.top + scrollY }; });
check('去掉推广条后导航紧贴顶栏,正文紧接导航(只剩站点原有的 20px 间距)', gap.navTop === gap.headBottom && gap.contentTop - gap.navBottom <= 20, JSON.stringify(gap));
check('站点自己的功能还在(右侧导航、筛选、热门推荐、页脚)', (await shown(page, '.new-right-nav')) === 1 && (await shown(page, '#Screen')) === 1 && (await shown(page, '#HotCollection')) === 1 && (await shown(page, '#Foot')) === 1);
const n = await total(page, '#AudioList .audio-item');
check('每条音效一个「直接下载」按钮', n === 20 && (await total(page, '#AudioList .audio-item .sfx-dl')) === 20, `${await total(page, '#AudioList .audio-item .sfx-dl')}/${n}`);
const layout = await page.$$eval('#AudioList .audio-item', (rows) => rows.every((row) => { const r = row.getBoundingClientRect(), b = row.querySelector('.sfx-dl').getBoundingClientRect(), f = row.querySelector('.free-download a').getBoundingClientRect(), t = row.querySelector('.audio-time').getBoundingClientRect(); return b.top >= r.top && b.bottom <= r.bottom && b.right <= f.left && b.left >= t.right && f.right <= r.right + 1 && Math.abs((b.top + b.bottom) / 2 - (f.top + f.bottom) / 2) < 6; }));
check('按钮在行内、时长和「免费下载」之间,和「免费下载」垂直对齐,不重叠不换行', layout);
check('按钮是红底白字(站点给所有文字定的黑色没有盖过来)', await page.$$eval('.sfx-dl', (bs) => bs.every((b) => getComputedStyle(b.querySelector('.t')).color === 'rgb(255, 255, 255)' && getComputedStyle(b).backgroundColor === 'rgb(255, 59, 48)')), await page.$eval('.sfx-dl .t', (t) => getComputedStyle(t).color));
check('按钮是统一规格:26px 高的圆角胶囊', await page.$$eval('.sfx-dl:not(.sfx-lg)', (bs) => bs.length > 0 && bs.every((b) => { const r = b.getBoundingClientRect(); return Math.round(r.height) === 26 && parseFloat(getComputedStyle(b).borderRadius) >= 13; })));
await page.screenshot({ path: path.join(SHOTS, 'chinaz-list.png') });

await page.click('#AudioList .audio-item .sfx-dl');
await waitBtn(page, '#AudioList .audio-item .sfx-dl');
let f = files('chinaz');
check('单条:文件名是 <编号>_<名称>.mp3,内容一致', f.length === 1 && f[0] === '261226184140_手机消息通知提示音.mp3' && read('chinaz', f[0]).equals(TONE), f.join(','));
check('列表页有批量下载浮窗', (await shown(page, '#sfx-bulk')) === 1);
await page.close();

// ---------- 详情页 ----------
const detail = await browser.newPage();
await detail.goto('https://sc.chinaz.com/yinxiao/261226184140.htm', { waitUntil: 'domcontentloaded' });
await detail.waitForSelector('.sfx-dl', { timeout: 8000 });
await sleep(900);
check('详情页:样本里确实有广告', (await total(detail, ADS)) >= 8, `${await total(detail, ADS)} 处`);
check('详情页:所有广告位、推广动图都不显示', (await shown(detail, ADS)) === 0 && (await shown(detail, '.down-box-head img[src*="img_AD"]')) === 0, `还显示 ${await shown(detail, ADS)} 处`);
const holes = await detail.$$eval('[id^="AD"][class^="CLASS"]', (ads) => ads.map((a) => a.parentElement).filter((p) => !p.matches('li, body') && [...p.children].every((c) => c.matches('[id^="AD"], script, style')) && p.getClientRects().length > 0).length);
check('只装广告的外层盒子也一并收起,不留空白条', holes === 0, `剩 ${holes} 个`);
check('侧栏「热门合集」里的站外图片广告不显示', (await total(detail, '.hot-colle .item')) === 2 && (await shown(detail, '.hot-colle')) === 0 && (await shown(detail, '.collection-recom')) === 1);
const rel = await detail.$$eval('.audio-item', (rows) => rows.every((row) => { const r = row.getBoundingClientRect(), b = row.querySelector('.sfx-dl').getBoundingClientRect(), f = row.querySelector('.free-download').getBoundingClientRect(), t = row.querySelector('.audio-time').getBoundingClientRect(); return b.top >= r.top && b.bottom <= r.bottom && b.right <= f.right && b.left >= t.right && f.right <= r.right + 1; }));
check('相关音效里按钮在行内、不换行', rel);
check('播放器、下载地址、相关音效都还在', (await shown(detail, '.play-box .operation-box')) === 1 && (await shown(detail, '.down-box')) === 1 && (await shown(detail, '.audio-item')) === 10);
const big = await detail.$$eval('.play-top .sfx-cz-row .sfx-dl', (bs) => bs.map((b) => b.textContent));
check('播放器下方有「直接下载 MP3」和「直接下载 WAV」两个大按钮', big.join('|') === '直接下载 MP3|直接下载 WAV', big.join('|'));
check('下方 10 条相关音效也各有按钮', (await total(detail, '.audio-item .sfx-dl')) === 10);
await detail.evaluate(() => document.querySelector('.play-box').scrollIntoView({ block: 'start' }));
await detail.evaluate(() => scrollBy(0, -140));
await sleep(300);
check('详情页的大按钮同样是白字', await detail.$$eval('.sfx-dl', (bs) => bs.every((b) => getComputedStyle(b.querySelector('.t')).color === 'rgb(255, 255, 255)')));
check('详情页大按钮是统一规格:44px 高的圆角胶囊', await detail.$$eval('.sfx-dl.sfx-lg', (bs) => bs.length === 2 && bs.every((b) => Math.round(b.getBoundingClientRect().height) === 44 && parseFloat(getComputedStyle(b).borderRadius) >= 22)));
await detail.screenshot({ path: path.join(SHOTS, 'chinaz-detail.png') });
hits.length = 0;
await detail.click('.sfx-cz-row .sfx-dl:nth-child(2)');
await waitBtn(detail, '.sfx-cz-row .sfx-dl:nth-child(2)');
f = files('chinaz');
check('WAV:存成 <编号>_<名称>.wav,取的是站点给的 WAV 地址', f.includes('261226184140_手机消息通知提示音.wav') && hits.some((h) => h.endsWith('xm4256.wav')), `${f.join(',')};请求 ${hits.join(',')}`);
await detail.evaluate(() => scrollTo(0, 0));
await sleep(200);
await detail.screenshot({ path: path.join(SHOTS, 'chinaz-detail-top.png') });
await browser.close();
done();
