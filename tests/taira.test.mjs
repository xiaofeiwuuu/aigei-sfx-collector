// 小森平音效站端到端测试。页面样本是从网站另存的(tests/fixtures/taira/daily01cn.html,不入库)。
import fs from 'node:fs';
import path from 'node:path';
import { FIX, SHOTS, TONE, sleep, serve, launch, checker, proxyStatic } from './lib.mjs';

const file = path.join(FIX, 'taira', 'daily01cn.html');
if (!fs.existsSync(file)) { console.log('\n== 小森平音效站 ==\nSKIP  缺少页面样本 tests/fixtures/taira/daily01cn.html'); process.exit(0); }

const BAD = 'knocking_an_iron_door3'; // 这条模拟文件不存在
const hits = [];
const { port } = await serve('taira-komori.net', async (req, res) => {
  const p = req.url.split('?')[0];
  if (p === '/daily01cn.html') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(fs.readFileSync(file));
  if (p.startsWith('/sound_os2/')) {
    hits.push(p);
    if (p.includes(BAD)) return res.writeHead(404, { 'content-type': 'text/html' }).end('<html>Not Found</html>');
    return res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': TONE.length }).end(TONE);
  }
  if (!(await proxyStatic('https://taira-komori.net', req.url, res))) res.writeHead(404).end();
});
const { browser, files, read } = await launch({ 'taira-komori.net': port });
const { check, done } = checker('小森平音效站');
const page = await browser.newPage();
await page.goto('https://taira-komori.net/daily01cn.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.sfx-dl', { timeout: 8000 });
await sleep(900);

const n = await page.$$eval('a[download]', (a) => a.length), nb = await page.$$eval('.sfx-dl', (a) => a.length);
check('每个音效一个按钮', n === nb && n === 91, `${nb}/${n}`);
const inline = await page.$$eval('.sfx-dl', (bs) => bs.every((b) => { const r = b.getBoundingClientRect(), l = b.previousElementSibling.getBoundingClientRect(); return b.previousElementSibling.matches('a[download]') && r.left >= l.right && Math.abs((r.top + r.bottom) / 2 - (l.top + l.bottom) / 2) < 8; }));
check('按钮紧跟在站点自带的 DL 链接后面、同一行', inline);
await page.$eval('.sfx-dl', (b) => b.scrollIntoView({ block: 'center' }));
await sleep(300);
check('按钮是统一规格:26px 高的圆角胶囊', await page.$$eval('.sfx-dl:not(.sfx-lg)', (bs) => bs.length > 0 && bs.every((b) => { const r = b.getBoundingClientRect(); return Math.round(r.height) === 26 && parseFloat(getComputedStyle(b).borderRadius) >= 13; })));
await page.screenshot({ path: path.join(SHOTS, 'taira.png') });

// 页面是表格套表格,不能用 tr:has(...)(会先匹配到外层的行),直接取 DL 链接后面的那个按钮
const btnOf = (id) => `a[download="${id}.mp3"] + .sfx-dl`;
const wait = (id) => page.waitForFunction((sel) => /已下载|失败/.test(document.querySelector(sel).textContent), { timeout: 15000 }, btnOf(id));
await page.click(btnOf('knocking_an_iron_door1'));
await wait('knocking_an_iron_door1');
const f = files('taira-komori');
check('单条:文件名是 <英文文件名>_<页面上的名称>.mp3,内容一致', f.length === 1 && f[0] === 'knocking_an_iron_door1_敲铁制门1.mp3' && read('taira-komori', f[0]).equals(TONE), f.join(','));
await page.click(btnOf(BAD));
await wait(BAD);
check('文件不存在:提示失败且不保存', /失败:HTTP 404/.test(await page.$eval(btnOf(BAD), (b) => b.textContent)) && files('taira-komori').length === 1, `${await page.$eval(btnOf(BAD), (b) => b.textContent)};${files('taira-komori').join(',')}`);

// 批量:超过 30 条会先确认。这里确认后跑几条就点停止
let asked = '';
page.on('dialog', (d) => { asked = d.message(); d.accept(); });
await page.click('#sfx-bulk .sfx-all');
await page.waitForFunction(() => /处理 [4-9]\//.test(document.querySelector('#sfx-bulk .sfx-msg').textContent), { timeout: 60000 });
await page.screenshot({ path: path.join(SHOTS, 'taira-bulk.png') });
await page.click('#sfx-bulk .sfx-stop');
await page.waitForFunction(() => /^(完成|已停止|连续)/.test(document.querySelector('#sfx-bulk .sfx-msg').textContent), { timeout: 30000 });
const msg = await page.$eval('#sfx-bulk .sfx-msg', (e) => e.textContent);
check('批量:91 条先弹确认,可中途停止', /91 个音效/.test(asked) && /^已停止/.test(msg) && files('taira-komori').length >= 3, `${msg};${files('taira-komori').length} 个文件`);
check('保存的文件都是音频内容', files('taira-komori').every((x) => read('taira-komori', x).equals(TONE)));
await browser.close();
done();
