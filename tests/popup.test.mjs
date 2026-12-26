// 扩展图标弹窗:列出支持的网站,点击在新标签页打开
import path from 'node:path';
import { SHOTS, sleep, launch, checker } from './lib.mjs';

const { browser } = await launch();
const { check, done } = checker('扩展弹窗');
const sw = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://'), { timeout: 10000 });
const id = new URL(sw.url()).host;
const worker = await sw.worker();
check('图标点击会打开 popup.html', (await worker.evaluate(() => chrome.action.getPopup({}))).endsWith('/popup.html'));

// 前 6 个是加了按钮的网站,最后一个是本身就能免费下载、只放链接的网站
const want = ['https://www.aigei.com/sound/', 'https://www.ear0.com/sound', 'https://www.tosound.com/', 'https://taira-komori.net/freesoundcn.html', 'https://sc.chinaz.com/yinxiao/', 'https://100audio.com/', 'https://pixabay.com/zh/sound-effects/', 'https://www.zapsplat.com/'];
for (const [i, url] of want.entries()) {
  const page = await browser.newPage();
  await page.setViewport({ width: 320, height: 292, deviceScaleFactor: 2 });
  await page.goto(`chrome-extension://${id}/popup.html`);
  if (i === 0) {
    await sleep(900);
    await page.screenshot({ path: path.join(SHOTS, 'popup.png') });
    const imgs = await page.$$eval('.logo img', (a) => a.map((im) => im.complete && im.naturalWidth > 0));
    const grid = await page.evaluate(() => { const rows = new Set([...document.querySelectorAll('a.site')].map((a) => Math.round(a.getBoundingClientRect().top))); const ok = [...document.querySelectorAll('a.site')].every((a) => { const l = a.querySelector('.logo').getBoundingClientRect(), n = a.querySelector('.name'); const r = n.getBoundingClientRect(); return r.top >= l.bottom && n.scrollWidth <= n.clientWidth && Math.abs((l.left + l.right) / 2 - (r.left + r.right) / 2) < 1.5; }); return { rows: rows.size, ok, small: document.querySelectorAll('.desc, .label, header p').length, notice: document.querySelector('footer').textContent, overflow: document.documentElement.scrollWidth > innerWidth }; });
    check('图标在上、名字在下排成两行网格,名字不被截断', grid.rows === 2 && grid.ok && !grid.overflow, JSON.stringify(grid));
    check('没有多余的小字说明,底部有禁止转载、分享、售卖的提示', grid.small === 0 && /禁止以任何形式转载、分享、售卖本插件/.test(grid.notice), grid.notice);
    check('8 个网站用的都是它们自己的图标,都能显示', imgs.length === 8 && imgs.every(Boolean), JSON.stringify(imgs));
  }
  const opened = new Promise((r) => browser.on('targetcreated', (t) => t.type() === 'page' && r(t.url())));
  await (await page.$$('a.site'))[i].click();
  const got = await Promise.race([opened, sleep(4000).then(() => '超时')]);
  browser.removeAllListeners('targetcreated');
  check(`第 ${i + 1} 项在新标签页打开 ${url}`, got === url, got);
}
// 工具入口:在新标签页打开扩展自己的转换页面
{
  const page = await browser.newPage();
  await page.setViewport({ width: 320, height: 292, deviceScaleFactor: 2 });
  await page.goto(`chrome-extension://${id}/popup.html`);
  const opened = new Promise((r) => browser.on('targetcreated', (t) => t.type() === 'page' && r(t.url())));
  await page.click('a.tool');
  const got = await Promise.race([opened, sleep(4000).then(() => '超时')]);
  check('「音频转换」在新标签页打开转换页面', got === `chrome-extension://${id}/tools/converter.html`, got);
}
await browser.close();
done();
