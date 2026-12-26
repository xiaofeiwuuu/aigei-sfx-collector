// 耳聆网端到端测试。页面样本是从网站另存的(tests/fixtures/ear0/*.html,不入库),
// 站点的静态资源(jQuery、Howler、CSS 等)测试时从真实站点取一次。
import fs from 'node:fs';
import path from 'node:path';
import { FIX, SHOTS, TONE, sleep, serve, launch, checker } from './lib.mjs';

const dir = path.join(FIX, 'ear0');
const need = ['home.html', 'list.html', 'detail.html'].filter((f) => !fs.existsSync(path.join(dir, f)));
if (need.length) { console.log(`\n== 耳聆网 ==\nSKIP  缺少页面样本 tests/fixtures/ear0/{${need.join(',')}}`); process.exit(0); }
const fixture = (f) => fs.readFileSync(path.join(dir, f), 'utf8')
  // 样本如果是装着扩展时另存的,先去掉扩展上次注入的内容
  .replace(/<style id="(ear0|sfx)-style"[\s\S]*?<\/style>/, '').replace(/<button[^>]*(ear0|sfx)-dl[\s\S]*?<\/button>/g, '').replace(/<div id="(ear0|sfx)-bulk"[\s\S]*?<\/div><\/div>/, '');

// 首页的「随机声音」是异步加载的:从样本里截出这段当作接口返回
const home = fixture('home.html');
const randomHtml = (() => {
  const start = home.indexOf('<div id="random_sound" class="w100">') + '<div id="random_sound" class="w100">'.length;
  const last = home.lastIndexOf('<div class="duration">');
  const end = home.indexOf('</div>', home.indexOf('</div>', last) + 1) + 6;
  return home.slice(start, end) + '\n</div>';
})();

const BAD_ID = '44493'; // 这条模拟「返回网页而不是音频」
const log = [];
const staticCache = new Map();
const { port } = await serve('www.ear0.com', async (req, res) => {
  const u = new URL('https://www.ear0.com' + req.url.replace(/^\/+/, '/'));
  const page = { '/': 'home.html', '/sound': 'list.html', '/sound/43572': 'detail.html' }[u.pathname];
  if (page) return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(fixture(page));
  if (u.pathname === '/index.php') {
    const cx = u.searchParams.get('cx'), id = u.searchParams.get('soundid');
    log.push({ cx, id });
    if (cx === 'random') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(randomHtml);
    if (cx !== 'preview') return res.writeHead(200, { 'content-type': 'text/html' }).end('');
    if (id === BAD_ID) return res.writeHead(200, { 'content-type': 'text/html' }).end('<html>please login</html>');
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (!range) return res.writeHead(200, { 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes', 'content-length': TONE.length }).end(TONE);
    const s = +range[1], e = range[2] ? +range[2] : TONE.length - 1;
    return res.writeHead(206, { 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes', 'content-range': `bytes ${s}-${e}/${TONE.length}`, 'content-length': e - s + 1 }).end(TONE.subarray(s, e + 1));
  }
  if (!/\.(css|js|png|jpe?g|gif|svg|woff2?|ttf|eot|ico)$/i.test(u.pathname)) return res.writeHead(404).end();
  try {
    if (!staticCache.has(u.pathname)) {
      const r = await fetch('https://www.ear0.com' + u.pathname + u.search, { headers: { 'user-agent': 'Mozilla/5.0 Chrome/131.0 Safari/537.36' } });
      staticCache.set(u.pathname, { status: r.status, type: r.headers.get('content-type') || 'application/octet-stream', body: Buffer.from(await r.arrayBuffer()) });
    }
    const c = staticCache.get(u.pathname);
    res.writeHead(c.status, { 'content-type': c.type }).end(c.body);
  } catch (e) { res.writeHead(502).end(String(e)); }
});

const { browser, files, read } = await launch({ 'www.ear0.com': port });
const { check, done } = checker('耳聆网');
const count = (cx, id) => log.filter((l) => l.cx === cx && l.id === id).length;
const btnText = (page, id) => page.$eval(`#sound${id} .sfx-dl`, (b) => b.textContent);
const waitBtn = (page, sel, timeout = 15000) => page.waitForFunction((sel) => /已下载|失败/.test(document.querySelector(sel)?.textContent || ''), { timeout }, sel);
const soundState = (page, id) => page.evaluate((id) => { const s = window.sounds['sound' + id]; return s ? { playing: s.playing(), state: s.state() } : null; }, id);
const saved = (id) => { const f = files('ear0').find((n) => n.startsWith(id + '_')); return f && read('ear0', f).equals(TONE) ? f : null; };

// ---- 列表页 ----
const page = await browser.newPage();
await page.goto('https://www.ear0.com/sound', { waitUntil: 'load' });
await page.waitForSelector('.sfx-dl', { timeout: 8000 });
const nBtn = await page.$$eval('.sfx-dl', (a) => a.length), nBox = await page.$$eval('.soundbox', (a) => a.length);
check('列表页每条音效都有按钮', nBtn === nBox && nBox === 10, `${nBtn}/${nBox}`);
check('按钮在卡片顶部圆钮的左边', await page.$eval('#sound44496', (box) => { const b = box.querySelector('.sfx-dl').getBoundingClientRect(), r = box.querySelector('.float_btn a').getBoundingClientRect(); return b.right <= r.left + 1 && Math.abs((b.top + b.bottom) / 2 - (r.top + r.bottom) / 2) < 3; }));
check('批量浮窗已注入', !!(await page.$('#sfx-bulk')));

const A = '44496'; // 未试听:自动试听后下载
check('点击前站点未缓存该条', (await soundState(page, A)) === null);
await page.click(`#sound${A} .sfx-dl`);
await waitBtn(page, `#sound${A} .sfx-dl`);
check('未试听:按钮显示已下载', /已下载/.test(await btnText(page, A)), await btnText(page, A));
check('未试听:触发了站点自己的播放(played 记录 1 次)', count('played', A) === 1, `played=${count('played', A)}`);
await sleep(1500);
check('未试听:拿到地址后已自动暂停', (await soundState(page, A))?.playing === false);
check('未试听:文件已保存且内容一致', !!saved(A), saved(A) || '无文件');

const B = '44495'; // 已试听(站点已缓存):直接下载,不再触发播放
await page.click(`#sound${B} .control`);
await page.waitForFunction((id) => window.sounds['sound' + id]?.playing(), { timeout: 8000 }, B);
await page.click(`#sound${B} .control`);
await sleep(300);
const playedBefore = count('played', B);
await page.click(`#sound${B} .sfx-dl`);
await waitBtn(page, `#sound${B} .sfx-dl`);
await sleep(600);
check('已试听:没有再次触发播放', count('played', B) === playedBefore && (await soundState(page, B)).playing === false, `played=${count('played', B)}`);
check('已试听:文件已保存且内容一致', !!saved(B), saved(B) || '无文件');

const C = '44494'; // 正在播放时点下载:不打断
await page.click(`#sound${C} .control`);
await page.waitForFunction((id) => window.sounds['sound' + id]?.playing(), { timeout: 8000 }, C);
await page.click(`#sound${C} .sfx-dl`);
await waitBtn(page, `#sound${C} .sfx-dl`);
check('播放中下载:成功且未打断播放', /已下载/.test(await btnText(page, C)) && (await soundState(page, C)).playing === true);
await page.click(`#sound${C} .control`);

await page.click(`#sound${BAD_ID} .sfx-dl`);
await waitBtn(page, `#sound${BAD_ID} .sfx-dl`);
check('异常内容:提示失败且不保存', /失败.*不是音频/.test(await btnText(page, BAD_ID)) && !files('ear0').some((f) => f.startsWith(BAD_ID + '_')), await btnText(page, BAD_ID));
await sleep(700);
await page.screenshot({ path: path.join(SHOTS, 'ear0-list.png') });

await page.click('#sfx-bulk .all');
await sleep(2500);
await page.screenshot({ path: path.join(SHOTS, 'ear0-bulk-running.png') });
await page.waitForFunction(() => /^(完成|已停止|连续)/.test(document.querySelector('#sfx-bulk .msg').textContent), { timeout: 90000 });
const bulkMsg = await page.$eval('#sfx-bulk .msg', (e) => e.textContent);
check('批量:9 成功 1 失败', /成功 9,失败 1/.test(bulkMsg), bulkMsg);
check('批量:共 9 个文件', files('ear0').length === 9, files('ear0').length + ' 个');
check('批量:每条按钮都更新了状态', (await page.$$eval('.sfx-dl[data-state=ok]', (a) => a.length)) === 9 && (await page.$$eval('.sfx-dl[data-state=fail]', (a) => a.length)) === 1);
await sleep(1500);
const playing = await page.evaluate(() => Object.keys(window.sounds).filter((k) => window.sounds[k].playing()));
check('批量结束后没有音效还在响', playing.length === 0, playing.join(','));

// ---- 首页(异步加载) ----
const hp = await browser.newPage();
await hp.goto('https://www.ear0.com/', { waitUntil: 'load' });
await hp.waitForSelector('.sfx-dl', { timeout: 8000 });
const hb = await hp.$$eval('.sfx-dl', (a) => a.length), hs = await hp.$$eval('.soundbox', (a) => a.length);
check('首页(异步加载)每条音效都有按钮', hb === hs && hs > 0, `${hb}/${hs}`);
await hp.evaluate(() => LoadRandomSound(5));
await sleep(2500);
const hb2 = await hp.$$eval('.sfx-dl', (a) => a.length), hs2 = await hp.$$eval('.soundbox', (a) => a.length);
check('首页点「换一组」后按钮重新注入', hb2 === hs2 && hs2 > 0, `${hb2}/${hs2}`);
const H = await hp.$eval('.soundbox', (e) => e.id.replace('sound', ''));
await hp.click(`#sound${H} .sfx-dl`);
await waitBtn(hp, `#sound${H} .sfx-dl`);
check('首页:下载成功', /已下载/.test(await btnText(hp, H)) && !!saved(H), await btnText(hp, H));

// ---- 详情页 ----
const det = await browser.newPage();
await det.goto('https://www.ear0.com/sound/43572', { waitUntil: 'load' });
await det.waitForSelector('.sfx-dl', { timeout: 8000 });
await sleep(700); // 等按钮淡入动画结束再量尺寸
const info = await det.evaluate(() => { const b = document.querySelectorAll('.sfx-dl'), o = document.querySelector('a.btn[onclick*="downloadSound("]'); return { n: b.length, big: b[0].classList.contains('sfx-big'), below: b[0].previousElementSibling === o, w: Math.round(b[0].getBoundingClientRect().width), wo: Math.round(o.getBoundingClientRect().width), text: b[0].textContent }; });
check('详情页:一个整行大按钮,紧跟在「下载音频文件」下面', info.n === 1 && info.big && info.below && Math.abs(info.w - info.wo) <= 2 && info.text === '直接下载试听', JSON.stringify(info));
await det.screenshot({ path: path.join(SHOTS, 'ear0-detail.png') });
await det.click('.sfx-dl');
await waitBtn(det, '.sfx-dl');
check('详情页:下载成功', /已下载/.test(await det.$eval('.sfx-dl', (b) => b.textContent)) && !!saved('43572'), saved('43572') || '无文件');
await sleep(1200);
check('详情页:自动试听后已暂停', (await soundState(det, '43572'))?.playing === false);

await browser.close();
done();
