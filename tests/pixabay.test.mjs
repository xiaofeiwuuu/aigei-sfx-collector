// Pixabay:「快速下载」按钮 + 点站点下载后的等待提示条 + 不显示下载后的「好一个!」弹窗。
// 页面样本是从网站另存的(tests/fixtures/pixabay/dialog.html,弹窗开着时的状态,不入库)。
// 站点是 React 应用,本地没法让它真的跑起来,所以去掉样本里的脚本,用几行代码模拟站点的行为:
// 「点下载 → 插入弹窗并锁住页面滚动」「点弹窗的关闭按钮 → 移除弹窗并解锁滚动」。
import fs from 'node:fs';
import path from 'node:path';
import { FIX, SHOTS, TONE, sleep, serve, launch, checker } from './lib.mjs';

const file = path.join(FIX, 'pixabay', 'dialog.html');
if (!fs.existsSync(file)) { console.log('\n== Pixabay ==\nSKIP  缺少页面样本 tests/fixtures/pixabay/dialog.html'); process.exit(0); }
const html = fs.readFileSync(file, 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<link[^>]*>/g, '')
  .replace('</body>', `<script>
    // 页面上还有别的元素类名也以 overlay-- 开头(缩略图的遮罩),要按「里面有感谢窗」来找
    const overlay = document.querySelector('[role="dialog"] a[href*="/service/license-summary"]').closest('[role="dialog"]').parentElement;
    overlay.id = 'thanks-overlay';
    const holder = overlay.parentElement;
    window.closedBySite = 0;
    // 关闭方式照着常见的弹窗实现:先拿掉里面的窗口,再给遮罩做淡出,过渡结束事件触发后才移除遮罩
    const dialogEl = overlay.querySelector('[role="dialog"]');
    Object.assign(overlay.style, { position: 'fixed', inset: '0', background: 'rgba(0,0,0,.4)', backdropFilter: 'blur(8px)', transition: 'opacity .25s', zIndex: 999 });
    overlay.addEventListener('transitionend', () => { overlay.remove(); for (const el of [document.documentElement, document.body]) el.style.overflow = ''; });
    overlay.querySelector('[class*="close--"] button').addEventListener('click', () => { window.closedBySite++; dialogEl.remove(); overlay.style.opacity = '0'; });
    // 记录遮罩有没有在任何一帧露出来过
    window.maskSeen = 0;
    (function watch() { if (overlay.isConnected && getComputedStyle(overlay).visibility !== 'hidden') window.maskSeen++; requestAnimationFrame(watch); })();
    overlay.remove();
    for (const el of [document.documentElement, document.body]) el.style.overflow = '';
    window.showThanks = () => { overlay.style.opacity = '1'; overlay.appendChild(dialogEl); holder.appendChild(overlay); for (const el of [document.documentElement, document.body]) el.style.overflow = 'hidden'; };
    // 另一个无关的模态窗(比如登录):不应该被关掉
    // 模拟站点的下载按钮:统计真正到达站点的点击次数;startDownload() 模拟验证通过后浏览器开始下载
    window.siteClicks = 0;
    document.querySelectorAll('button:has([aria-label="Download"])').forEach((b) => b.addEventListener('click', () => window.siteClicks++));
    window.startDownload = (url) => { const a = document.createElement('a'); a.href = url; a.download = ''; document.body.appendChild(a); a.click(); a.remove(); };
    // 站点有时一点下载就先放出弹窗层(整页模糊遮罩),内容要等验证完才填上:showEarly() 放出空的层,fillEarly() 再填内容
    window.showEarly = () => { overlay.style.opacity = '1'; dialogEl.remove(); holder.appendChild(overlay); for (const el of [document.documentElement, document.body]) el.style.overflow = 'hidden'; };
    window.fillEarly = () => overlay.appendChild(dialogEl);
    // 需要用户操作的弹窗(带输入框的登录窗),和感谢窗用同一种层
    window.showLogin = () => { const d = document.createElement('div'); d.className = 'overlay--Login'; d.id = 'login-layer'; d.style.cssText = 'position:fixed;inset:0;z-index:998'; d.innerHTML = '<div role="dialog" aria-modal="true"><input type="email" placeholder="邮箱"></div>'; holder.appendChild(d); };
    // 模拟站点的试听:点播放 → 请求这条的音频(地址页面里原本没有)并把图标换成 Pause;再点 → 暂停
    window.plays = 0;
    document.querySelectorAll('[class^="audioRow--"]').forEach((row, n) => {
      const b = row.querySelector('button[class^="playOverlay--"]'); const icon = b.querySelector('[role="img"]');
      const audio = new Audio(); audio.preload = 'auto'; row._audio = audio;
      b.addEventListener('click', () => {
        if (icon.getAttribute('aria-label') === 'Play') { window.plays++; if (!audio.src) audio.src = '/audio/2026/12/20/audio_' + n + '.mp3'; audio.play().catch(() => {}); icon.setAttribute('aria-label', 'Pause'); }
        else { audio.pause(); icon.setAttribute('aria-label', 'Play'); }
      });
    });
    window.showOther = () => { const d = document.createElement('div'); d.className = 'overlay--other'; d.innerHTML = '<div role="dialog" aria-modal="true" id="other-dialog" style="position:fixed;top:40px;left:40px;padding:30px;background:#fff;border:1px solid #ccc;z-index:9999">登录 <div class="close--x"><button aria-label="关闭">x</button></div></div>'; document.body.appendChild(d); };
  </script></body>`);

const { port } = await serve('pixabay.com', (req, res) => {
  if (req.url.startsWith('/zh/sound-effects')) return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
  if (req.url.startsWith('/audio/')) return res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': TONE.length }).end(TONE);
  if (req.url.startsWith('/download/')) return res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-disposition': 'attachment; filename="sound.mp3"' }).end(TONE);
  res.writeHead(404).end();
});
const other = await serve('example.org', (req, res) => (req.url === '/page' ? res.writeHead(200, { 'content-type': 'text/html' }).end('<body>other</body>') : res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-disposition': 'attachment; filename="other.mp3"' }).end(TONE)));
const { browser, files: listFiles, read } = await launch({ 'pixabay.com': port, 'example.org': other.port });
const { check, done } = checker('Pixabay');
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('页面报错:', e.message));
await page.goto('https://pixabay.com/zh/sound-effects/', { waitUntil: 'domcontentloaded' });
await sleep(500);
const state = () => page.evaluate(() => { const o = document.getElementById('thanks-overlay'); return { present: !!o, visible: !!o && getComputedStyle(o).visibility !== 'hidden', maskSeen: window.maskSeen, closedBySite: window.closedBySite, bodyLocked: document.body.style.overflow === 'hidden', htmlLocked: document.documentElement.style.overflow === 'hidden' }; });

check('没弹窗时不动页面', (await state()).closedBySite === 0);
// 样本里带着站点的人机验证组件(结果框还是空的 = 验证进行中)
check('样本里有未完成的人机验证组件', await page.evaluate(() => [...document.querySelectorAll('input[name="cf-turnstile-response"]')].some((i) => !i.value)));
const flash = await page.evaluate(() => { window.showThanks(); return getComputedStyle(document.getElementById('thanks-overlay')).visibility; });
check('弹窗一出现就不可见,不会闪', flash === 'hidden', flash);
await sleep(4500);
let s = await state();
check('验证没结果时:只藏住并解开滚动,不去点关闭(不打断下载流程)', s.present && !s.visible && s.closedBySite === 0 && !s.bodyLocked && !s.htmlLocked, JSON.stringify(s));
// 验证通过(结果框被填上)后,再等几秒才真正关闭
await page.evaluate(() => document.querySelectorAll('input[name="cf-turnstile-response"]').forEach((i) => { i.value = 'token'; }));
await sleep(1500);
s = await state();
check('验证刚通过的头几秒仍不关闭,给下载留时间', s.present && s.closedBySite === 0, JSON.stringify(s));
await sleep(3000);
s = await state();
check('随后自动点站点自己的关闭按钮,窗口和遮罩都被站点正常移除', !s.present && s.closedBySite === 1 && !s.bodyLocked, JSON.stringify(s));
check('整个过程(含关闭时的淡出)模糊遮罩一帧都没露出来', s.maskSeen === 0, `露出 ${s.maskSeen} 帧`);
// 再下载一个:弹窗再次出现(这里复用同一个元素,是更难的情况),同样处理
await page.evaluate(() => window.showThanks());
await sleep(300);
s = await state();
check('第二次弹出:同样立刻藏住并解开滚动', s.present && !s.visible && !s.bodyLocked, JSON.stringify(s));
await sleep(4000);
s = await state();
check('第二次弹出:几秒后同样被关掉,遮罩仍然没露过面', !s.present && s.closedBySite === 2 && s.maskSeen === 0, JSON.stringify(s));
// 关闭按钮失效时(站点改版):弹窗仍被藏住,并且解开页面滚动
await page.evaluate(() => { const o = document.createElement('div'); o.className = 'overlay--New1'; o.id = 'changed'; o.innerHTML = '<div role="dialog" aria-modal="true"><a href="/service/license-summary/">许可政策</a><p>好一个!</p></div>'; document.body.appendChild(o); for (const el of [document.documentElement, document.body]) el.style.overflow = 'hidden'; });
await sleep(900);
const fb = await page.evaluate(() => ({ h: getComputedStyle(document.getElementById('changed')).visibility === 'hidden' ? 0 : 1, body: document.body.style.overflow, html: document.documentElement.style.overflow }));
check('找不到关闭按钮时:仍然藏住,并解开页面滚动', fb.h === 0 && fb.body !== 'hidden' && fb.html !== 'hidden', JSON.stringify(fb));
// 其他弹窗不受影响
await page.evaluate(() => window.showOther());
await sleep(500);
// 站点把打过标记的那一层拿去放别的弹窗时,标记要撤掉
await page.evaluate(() => { const o = document.getElementById('changed'); o.innerHTML = '<div role="dialog" aria-modal="true" id="reused">登录</div>'; });
await sleep(400);
check('同一层被站点拿去放别的弹窗时不会被连带藏掉', await page.evaluate(() => getComputedStyle(document.getElementById('reused')).visibility !== 'hidden'));
check('无关的弹窗(如登录)不会被关', await page.evaluate(() => { const d = document.getElementById('other-dialog'); return !!d && d.getBoundingClientRect().height > 0; }));
check('缩略图上同样以 overlay-- 开头的普通遮罩没有被藏掉', await page.evaluate(() => [...document.querySelectorAll('div[class^="overlay--"]')].filter((d) => !d.querySelector('[role="dialog"]') && d.id !== 'changed').every((d) => getComputedStyle(d).visibility !== 'hidden')));

// ---- 点下载后的等待提示条 ----
const BTN = 'button:has([aria-label="Download"])';
const toastState = () => page.evaluate(() => { const t = document.getElementById('sfx-px-toast'); return t ? { state: t.dataset.state, hidden: !!t.dataset.hide, title: t.querySelector('.sfx-px-title').textContent, sub: t.querySelector('.sfx-px-sub').textContent } : null; });
check('没点下载时不显示提示条', (await toastState()) === null);
const btns = await page.$$(BTN);
await btns[0].scrollIntoView();
await btns[0].click();
await sleep(300);
let t = await toastState();
const pos = await page.evaluate(() => { const r = document.getElementById('sfx-px-toast').getBoundingClientRect(); return { top: Math.round(r.top), center: Math.round((r.left + r.right) / 2 - innerWidth / 2) }; });
check('提示条在页面顶部居中(顶栏下方)', pos.top >= 60 && pos.top <= 120 && Math.abs(pos.center) <= 2, JSON.stringify(pos));
check('点下载后立刻出现「正在通过网站的安全验证」提示,第一次点击照常交给网站', t?.state === 'wait' && !t.hidden && /安全验证/.test(t.title) && (await page.evaluate(() => window.siteClicks)) === 1, JSON.stringify(t));
await page.screenshot({ path: path.join(SHOTS, 'pixabay-wait.png') });
await btns[0].click(); await btns[1].click(); await btns[0].click();
await sleep(2200);
t = await toastState();
check('等待期间重复点击(同一个或别的下载按钮)都被拦住,秒数在走', (await page.evaluate(() => window.siteClicks)) === 1 && /已等待 [2-9] 秒/.test(t.sub), `到达网站的点击 ${await page.evaluate(() => window.siteClicks)} 次;${t.sub}`);
// 等待期间站点提前放出的弹窗层(整页模糊遮罩)不应该露出来
const seenBefore = await page.evaluate(() => { window.showEarly(); return window.maskSeen; });
await sleep(1200);
let early = await page.evaluate(() => ({ present: document.getElementById('thanks-overlay').isConnected, hidden: getComputedStyle(document.getElementById('thanks-overlay')).visibility === 'hidden', seen: window.maskSeen, locked: document.body.style.overflow === 'hidden' }));
check('等待期间提前出现的遮罩层(里面还没内容)不显示,页面也不被锁住', early.present && early.hidden && early.seen === seenBefore && !early.locked, JSON.stringify(early));
await page.evaluate(() => window.fillEarly());
await sleep(600);
early = await page.evaluate(() => ({ hidden: getComputedStyle(document.getElementById('thanks-overlay')).visibility === 'hidden', seen: window.maskSeen }));
check('内容填上后仍然不显示', early.hidden && early.seen === seenBefore, JSON.stringify(early));
// 等待期间出现的登录窗(带输入框)必须照常显示
await page.evaluate(() => window.showLogin());
await sleep(400);
check('等待期间需要你操作的弹窗(带输入框)照常显示', await page.evaluate(() => getComputedStyle(document.getElementById('login-layer')).visibility !== 'hidden'));
await page.evaluate(() => document.getElementById('login-layer').remove());
// 别的标签页里、别的网站的下载不算(从 Pixabay 页面发起的下载,无论文件在哪个域名,都算)
const elsewhere = await browser.newPage();
await elsewhere.goto('https://example.org/page', { waitUntil: 'domcontentloaded' });
await elsewhere.evaluate(() => { const a = document.createElement('a'); a.href = '/x.mp3'; a.download = ''; document.body.appendChild(a); a.click(); });
await sleep(1500);
await elsewhere.close();
await page.bringToFront();
check('别的网站开始下载时不会误报', (await toastState()).state === 'wait');
// 浏览器真正开始下载 Pixabay 的文件
await page.evaluate(() => window.startDownload('/download/audio/sound.mp3'));
await page.waitForFunction(() => document.getElementById('sfx-px-toast').dataset.state === 'done', { timeout: 8000 });
t = await toastState();
check('下载开始后提示变成「已开始下载」', t.state === 'done' && /已开始下载/.test(t.title), JSON.stringify(t));
await page.screenshot({ path: path.join(SHOTS, 'pixabay-done.png') });
await sleep(3800);
check('提示条几秒后自动消失', (await toastState()).hidden);
await sleep(3500);
const after = await page.evaluate(() => ({ present: !!document.getElementById('thanks-overlay'), seen: window.maskSeen, wait: document.documentElement.hasAttribute('data-sfx-px-wait') }));
check('下载开始后那一层被正常关闭,遮罩全程没露面', !after.present && after.seen === seenBefore, JSON.stringify(after));
await sleep(4500);
check('之后等待标记撤掉,不再影响页面上的其他弹窗', !(await page.evaluate(() => document.documentElement.hasAttribute('data-sfx-px-wait'))));
await btns[1].click();
await sleep(300);
check('下载开始后可以马上下载下一个', (await page.evaluate(() => window.siteClicks)) === 2 && (await toastState()).state === 'wait');
// 放弃等待时:被藏住的层要重新显示出来(不能留一个看不见、又不知道是什么的弹窗在页面上)
await page.evaluate(() => { const d = document.createElement('div'); d.className = 'overlay--Unknown'; d.id = 'unknown-layer'; d.style.cssText = 'position:fixed;inset:0;z-index:997'; d.innerHTML = '<div role="dialog" aria-modal="true">别的提示</div>'; document.querySelector('#thanks-overlay')?.remove(); document.body.lastElementChild.before(Object.assign(document.createElement('div'), { id: 'portal2' })); document.getElementById('portal2').appendChild(d); });
await sleep(300);
const hiddenWhileWaiting = await page.evaluate(() => getComputedStyle(document.getElementById('unknown-layer')).visibility === 'hidden');
// 「不等了」:放开点击并收起提示
await page.click('#sfx-px-toast .sfx-px-cancel');
await sleep(500);
check('点「不等了」后,等待期间被藏住的不明弹窗重新显示出来', hiddenWhileWaiting && (await page.evaluate(() => getComputedStyle(document.getElementById('unknown-layer')).visibility !== 'hidden')));
await page.evaluate(() => document.getElementById('portal2').remove());
await btns[0].click();
await sleep(300);
check('点「不等了」后提示收起,可以重新点下载', (await page.evaluate(() => window.siteClicks)) === 3 && (await toastState()).state === 'wait');
await page.click('#sfx-px-toast .sfx-px-cancel');

// ---- 快速下载 ----
const rows = await page.$$eval('[class^="audioRow--"]', (a) => a.length);
const quick = await page.$$('.sfx-dl.sfx-px');
check('每条音效都有「快速下载」按钮,紧挨在站点下载按钮左边', rows > 0 && quick.length === rows && await page.evaluate(() => [...document.querySelectorAll('.sfx-dl.sfx-px')].every((b) => b.textContent === '快速下载' && b.nextElementSibling?.querySelector('[aria-label="Download"]'))), `${quick.length}/${rows}`);
check('不提供整页批量下载', (await page.$('#sfx-bulk')) === null);
const files = () => listFiles('pixabay');
await quick[0].scrollIntoView();
await quick[0].click();
await page.waitForFunction(() => document.querySelector('.sfx-dl.sfx-px').dataset.state === 'ok', { timeout: 15000 }).catch(() => {});
let q = await page.evaluate(() => { const r = document.querySelector('[class^="audioRow--"]'); return { state: r.querySelector('.sfx-dl').dataset.state, text: r.querySelector('.sfx-dl').textContent, plays: window.plays, paused: r._audio.paused, icon: r.querySelector('[class^="playOverlay--"] [role="img"]').getAttribute('aria-label') }; });
check('没试听过的:自动点一下播放拿到地址,下载后已停止播放', q.state === 'ok' && q.plays === 1 && q.paused && q.icon === 'Play', JSON.stringify(q));
check('文件存到 pixabay/ 下,名字是 编号_标题.mp3,内容是试听音频', files().length === 1 && /^654838_Epic_Trailer_Short\.mp3$/.test(files()[0]) && read('pixabay', files()[0]).equals(TONE), files().join(','));
check('快速下载不会触发「正在通过安全验证」的等待提示', (await toastState()).hidden || (await toastState()).state !== 'wait' || !(await page.evaluate(() => document.documentElement.hasAttribute('data-sfx-px-wait'))));
// 自己先试听过的那条:不用再播放,直接下
await page.evaluate(() => { const b = document.querySelectorAll('[class^="audioRow--"]')[1].querySelector('button[class^="playOverlay--"]'); b.click(); });
await sleep(1200);
await page.evaluate(() => document.querySelectorAll('[class^="audioRow--"]')[1].querySelector('button[class^="playOverlay--"]').click());
const playsBefore = await page.evaluate(() => window.plays);
await quick[1].click();
await page.waitForFunction(() => document.querySelectorAll('.sfx-dl.sfx-px')[1].dataset.state === 'ok', { timeout: 15000 }).catch(() => {});
check('已经试听过的:不再播放,直接下载', (await page.evaluate(() => window.plays)) === playsBefore && files().length === 2, `播放 ${playsBefore} → ${await page.evaluate(() => window.plays)};文件 ${files().join(',')}`);
await page.evaluate(() => document.querySelector('.sfx-dl.sfx-px').scrollIntoView({ block: 'center' }));
await page.screenshot({ path: path.join(SHOTS, 'pixabay-quick.png') });
await page.screenshot({ path: path.join(SHOTS, 'pixabay.png') });
await browser.close();
done();
