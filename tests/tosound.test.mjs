// 淘声网端到端测试。页面样本是从网站另存的(tests/fixtures/tosound/*.html,不入库):
//   list.html  搜索结果页;modal.html  同一页面打开了「声音详情」弹窗的状态(只取其中弹窗的内容)
// 站点的搜索结果和弹窗内容都是异步加载的,这里从样本里截出来当作接口返回。
import fs from 'node:fs';
import path from 'node:path';
import { FIX, SHOTS, TONE, sleep, serve, launch, checker, proxyStatic } from './lib.mjs';

const dir = path.join(FIX, 'tosound');
const need = ['list.html', 'modal.html'].filter((f) => !fs.existsSync(path.join(dir, f)));
if (need.length) { console.log(`\n== 淘声网 ==\nSKIP  缺少页面样本 tests/fixtures/tosound/{${need.join(',')}}`); process.exit(0); }

const list = fs.readFileSync(path.join(dir, 'list.html'), 'utf8');
const modalPage = fs.readFileSync(path.join(dir, 'modal.html'), 'utf8');
const between = (text, from, start, end) => { const i = text.indexOf(start, text.indexOf(from)); return text.slice(i, text.indexOf(end, i)); };
// initSearch() 会清空卡片再请求这一段:第一个元素是卡片列表,第二个是结果统计
const searchHtml = between(list, 'id="masonry"', '<div class="soundlist">', '<div id="loading"') + '<div>找到 12 个相关声音</div>';
// sound_detail() 请求的弹窗内容(连同它自带的脚本)
const detailHtml = (() => { const i = modalPage.indexOf('<div class="content">', modalPage.indexOf('id="sound-detail"')) + '<div class="content">'.length; return modalPage.slice(i, modalPage.indexOf('</script>', i) + 9); })();

const site = await serve('www.tosound.com', async (req, res) => {
  const u = new URL('https://www.tosound.com' + req.url.replace(/^\/+/, '/'));
  const html = (body) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
  if (u.pathname === '/search') return html(list);
  if (u.pathname.startsWith('/search/')) return html(searchHtml);
  if (u.pathname === '/index.php') return html(u.searchParams.get('ac') === 'detail' ? detailHtml : '');
  if (!(await proxyStatic('https://www.tosound.com', u.pathname + u.search, res))) res.writeHead(404).end();
});
// 试听服务器:和真实的一样不带任何跨域响应头
const BAD_FILE = '636766'; // 第 2 张卡片 // 这条模拟「返回网页而不是音频」
const hits = [];
const preview = await serve('preview.tosound.com', (req, res) => {
  const file = new URL('https://x' + req.url).searchParams.get('file') || '';
  hits.push(file);
  if (file.includes(BAD_FILE)) return res.writeHead(200, { 'content-type': 'text/html' }).end('<html>error</html>');
  res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': TONE.length }).end(TONE);
});

const { browser, files, read } = await launch({ 'www.tosound.com': site.port, 'preview.tosound.com': preview.port });
const { check, done } = checker('淘声网');
const waitBtn = (page, sel, timeout = 15000) => page.waitForFunction((sel) => /已下载|失败/.test(document.querySelector(sel)?.textContent || ''), { timeout }, sel);
const sameAsTone = (name) => read('tosound', name).equals(TONE);

// ---- 搜索结果页 ----
const page = await browser.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('https://www.tosound.com/search', { waitUntil: 'load' });
await page.waitForSelector('.sfx-dl', { timeout: 8000 });
await sleep(1200); // 等瀑布流排版和按钮淡入
// 13 张卡片里有 1 张是广告位(没有播放器),不应该有按钮
const CARD = '.soundcard:has(.player a)';
const n = await page.$$eval(CARD, (a) => a.length), nb = await page.$$eval('.soundcard .sfx-dl', (a) => a.length);
check('每张音效卡片都有按钮,广告卡片没有', n === nb && n === 12 && (await page.$$eval('.soundcard', (a) => a.length)) === 13, `${nb}/${n}`);
// 按钮在「详情|下载」左边、同一行、不压住「来源」文字,且没有把卡片撑高
const rowOk = (p) => p.$$eval('.soundcard:has(.player a)', (cards) => cards.map((c) => {
  const b = c.querySelector('.sfx-dl').getBoundingClientRect(), g = c.querySelector('.btn-group').getBoundingClientRect(), s = c.querySelector('.m-3 > .float-left').getBoundingClientRect(), info = c.querySelector('.info').getBoundingClientRect();
  return b.right <= g.left && Math.abs((b.top + b.bottom) / 2 - (g.top + g.bottom) / 2) < 3 && b.left >= s.right && b.bottom <= info.top && Math.abs(s.top - g.top) < 12;
}));
const narrow = await rowOk(page);
const narrowW = await page.$eval(`${CARD} .sfx-dl`, (b) => ({ w: Math.round(b.getBoundingClientRect().width), card: Math.round(b.closest('.card').getBoundingClientRect().width), label: getComputedStyle(b.querySelector('.t')).display }));
check('窄卡片:按钮缩成圆形图标,在「详情」左边同一行', narrow.every(Boolean) && narrowW.w === 26 && narrowW.label === 'none', `${narrow.map((x) => (x ? 1 : 0)).join('')} ${JSON.stringify(narrowW)}`);
const overlap = await page.$$eval('.soundcard', (cards) => { const r = cards.map((c) => c.getBoundingClientRect()); let bad = 0; for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].left < r[j].right - 1 && r[j].left < r[i].right - 1 && r[i].top < r[j].bottom - 1 && r[j].top < r[i].bottom - 1) bad++; return bad; });
check('加按钮后瀑布流卡片没有互相重叠', overlap === 0, `重叠 ${overlap} 处`);
await page.screenshot({ path: path.join(SHOTS, 'tosound-list.png') });
const bulk = await page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const box = r('#sfx-bulk'), a = r('#sfx-bulk .sfx-all'), b = r('#sfx-bulk .sfx-stop'); return { sameTop: Math.abs(a.top - b.top) < 1, sameH: Math.abs(a.height - b.height) < 1, padL: Math.round(a.left - box.left), padR: Math.round(box.right - b.right), padT: Math.round(a.top - box.top) }; });
check('批量浮窗:两个按钮对齐,四周留白一致(不受站点 Bootstrap 样式影响)', bulk.sameTop && bulk.sameH && bulk.padL === bulk.padR && Math.abs(bulk.padL - bulk.padT) <= 1, JSON.stringify(bulk));
const first = await page.$eval('.soundcard', (c) => ({ title: c.querySelector('.title a').title, file: c.querySelector('.player a').href }));
const playersBefore = await page.evaluate(() => (window.soundManager?.soundIDs || []).length);
await page.click('.soundcard .sfx-dl');
await waitBtn(page, '.soundcard .sfx-dl');
const f1 = files('tosound');
check('单条:直接下载成功,没有触发播放', /已下载/.test(await page.$eval('.soundcard .sfx-dl', (b) => b.textContent)) && f1.length === 1 && sameAsTone(f1[0]) && (await page.evaluate(() => (window.soundManager?.soundIDs || []).length)) === playersBefore, f1.join(','));
check('文件名是 <id>_<标题>.mp3', f1[0]?.endsWith(`_${first.title.replace(/[\\/:*?"<>|\s]+/g, '_')}.mp3`), f1[0]);

await page.click('#sfx-bulk .sfx-all');
await page.waitForFunction(() => /^(完成|已停止|连续)/.test(document.querySelector('#sfx-bulk .sfx-msg').textContent), { timeout: 120000 });
const msg = await page.$eval('#sfx-bulk .sfx-msg', (e) => e.textContent);
check('批量:11 成功 1 失败', /成功 11,失败 1/.test(msg), msg);
const badText = await page.$eval(`.soundcard:has(.player a[href*="${BAD_FILE}"]) .sfx-dl`, (b) => b.textContent);
const badBtn = await page.$eval(`.soundcard:has(.player a[href*="${BAD_FILE}"]) .sfx-dl`, (b) => ({ title: b.title, mark: getComputedStyle(b, '::after').content, state: b.dataset.state }));
check('窄卡片失败时显示 !,完整原因在悬停提示里', badBtn.state === 'fail' && badBtn.mark.includes('!') && /不是音频/.test(badBtn.title), JSON.stringify(badBtn));
check('返回网页的那条:提示失败,文件已删除', /失败.*不是音频/.test(badText) && files('tosound').length === 11 && files('tosound').every(sameAsTone), `${badText};${files('tosound').length} 个文件`);
check('页面无报错', errs.length === 0, errs.slice(0, 3).join(' | '));
await page.evaluate(() => window.scrollTo(0, 0));
await sleep(700);
await page.screenshot({ path: path.join(SHOTS, 'tosound-done.png') });

// ---- 宽卡片(窗口较窄、每行一张时):显示完整文字 ----
const wide = await browser.newPage();
await wide.setViewport({ width: 560, height: 900 });
await wide.goto('https://www.tosound.com/search', { waitUntil: 'load' });
await wide.waitForSelector('.soundcard .sfx-dl', { timeout: 8000 });
await sleep(1200);
const wideOk = await rowOk(wide);
const wideW = await wide.$eval('.soundcard:has(.player a) .sfx-dl', (b) => ({ w: Math.round(b.getBoundingClientRect().width), card: Math.round(b.closest('.card').getBoundingClientRect().width), text: b.textContent }));
check('宽卡片:显示完整的「直接下载」,在「详情」左边同一行', wideOk.every(Boolean) && wideW.w > 60 && wideW.text === '直接下载', `${wideOk.map((x) => (x ? 1 : 0)).join('')} ${JSON.stringify(wideW)}`);
await wide.screenshot({ path: path.join(SHOTS, 'tosound-wide.png') });
await wide.close();

// ---- 详情弹窗:在卡片上点「详情」,站点异步加载弹窗内容 ----
const ID = 'YVokBBqV';
const mp = await browser.newPage();
await mp.goto('https://www.tosound.com/search', { waitUntil: 'load' });
await mp.waitForSelector('.soundcard .sfx-dl', { timeout: 8000 });
const open = () => mp.evaluate((id) => sound_detail(id, 'info'), ID);
await open();
await mp.waitForSelector('#sound-detail .sfx-dl', { timeout: 8000 });
await sleep(1200);
const m = await mp.evaluate(() => { const b = document.querySelectorAll('#sound-detail .sfx-dl'), nav = document.querySelector('#sound-detail .nav'); return { n: b.length, big: b[0].classList.contains('sfx-big'), text: b[0].textContent, under: b[0].previousElementSibling === nav, w: Math.round(b[0].getBoundingClientRect().width), wn: Math.round(nav.getBoundingClientRect().width) }; });
check('弹窗:左侧导航下面有一个整行大按钮', m.n === 1 && m.big && m.under && m.text === '直接下载试听' && m.w > 100 && Math.abs(m.w - m.wn) <= 2, JSON.stringify(m));
await mp.screenshot({ path: path.join(SHOTS, 'tosound-modal.png') });
await mp.click('#sound-detail .sfx-dl');
await waitBtn(mp, '#sound-detail .sfx-dl');
const title = await mp.$eval('#sound-info h4', (h) => h.textContent.trim());
const got = files('tosound').filter((f) => f.startsWith(ID));
check('弹窗:下载成功,文件名用弹窗里的标题', got.length === 1 && got[0] === `${ID}_${title}.mp3` && sameAsTone(got[0]), got.join(','));
await sleep(600);
await mp.screenshot({ path: path.join(SHOTS, 'tosound-modal-done.png') });
// 再点一次「详情」:站点会重新加载弹窗内容,按钮应重新出现且回到初始状态
await open();
await sleep(1500);
check('弹窗重新加载内容后按钮重新注入', (await mp.$$eval('#sound-detail .sfx-dl', (a) => a.length)) === 1 && (await mp.$eval('#sound-detail .sfx-dl', (b) => b.dataset.state)) === '');
// 弹窗开着时跑批量:只下卡片,不把弹窗重复算一条
await mp.evaluate(() => document.querySelector('#sfx-bulk .sfx-all').click());
await mp.waitForFunction(() => /^(完成|已停止|连续)/.test(document.querySelector('#sfx-bulk .sfx-msg').textContent), { timeout: 120000 });
const msg2 = await mp.$eval('#sfx-bulk .sfx-msg', (e) => e.textContent);
check('弹窗开着时批量:仍是 11 成功 1 失败', /成功 11,失败 1/.test(msg2), msg2);

await browser.close();
done();
