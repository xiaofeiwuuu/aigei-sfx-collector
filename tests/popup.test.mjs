// 扩展图标弹窗:列出支持的网站,点击在新标签页打开
import path from 'node:path';
import { SHOTS, sleep, launch, checker } from './lib.mjs';

const { browser } = await launch();
const { check, done } = checker('扩展弹窗');
const sw = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://'), { timeout: 10000 });
const id = new URL(sw.url()).host;
const worker = await sw.worker();
check('图标点击会打开 popup.html', (await worker.evaluate(() => chrome.action.getPopup({}))).endsWith('/popup.html'));

const want = ['https://www.aigei.com/sound/', 'https://www.ear0.com/sound'];
for (const [i, url] of want.entries()) {
  const page = await browser.newPage();
  await page.setViewport({ width: 300, height: 320, deviceScaleFactor: 2 });
  await page.goto(`chrome-extension://${id}/popup.html`);
  if (i === 0) { await sleep(900); await page.screenshot({ path: path.join(SHOTS, 'popup.png') }); }
  const opened = new Promise((r) => browser.on('targetcreated', (t) => t.type() === 'page' && r(t.url())));
  await page.click(`li:nth-child(${i + 1}) a.site`);
  const got = await Promise.race([opened, sleep(4000).then(() => '超时')]);
  browser.removeAllListeners('targetcreated');
  check(`第 ${i + 1} 项在新标签页打开 ${url}`, got === url, got);
}
await browser.close();
done();
