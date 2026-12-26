// Pixabay(pixabay.com)本身就能免费下载,这里不加下载按钮,只改善「点下载」前后的体验:
//
// 一、等待提示。Pixabay 点下载后要先通过它自己的人机验证(Cloudflare Turnstile)才开始下载,
//     慢的时候要十几秒,期间页面没有任何反馈,人会忍不住连点,而每多点一次又多跑一套验证,更慢。
//     所以:点下载后立刻显示提示条和已等待的秒数;等待期间拦住对下载按钮的重复点击;
//     浏览器真正开始下载时(由后台告知)提示「已开始下载」。验证本身是站点的,扩展不碰它,也加快不了它。
//
// 二、不让下载后的「好一个!」窗口(感谢作者 / 捐赠 / 关注 / Canva 推广)露面。
//     站点照样会把它放进页面,但 pixabay.css 让它和它的模糊遮罩从第一帧起就不可见;
//     这里给遮罩层打上标记(保证关闭过程中也不露出来)、解开它锁住的页面滚动,等下载启动后再点它自己的关闭按钮收尾。
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ================= 一、等待提示 =================
  const DOWNLOAD_BTN = 'button:has([aria-label="Download"])'; // 下载按钮:里面是 Download 图标
  const TIMEOUT = 45; // 等这么多秒还没开始下载就放开,让人可以重试
  let wait = null;    // 正在等的那一次:{ port, tick, seconds }
  let toast = null;
  let hideTimer = 0;

  function show(state, title, sub) {
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'sfx-px-toast';
      toast.setAttribute('role', 'status');
      toast.innerHTML = '<div class="sfx-px-icon"></div><div class="sfx-px-text"><div class="sfx-px-title"></div><div class="sfx-px-sub"></div></div><button class="sfx-px-cancel" type="button">不等了</button>';
      toast.querySelector('.sfx-px-cancel').addEventListener('click', () => { stop(); hide(); });
    }
    if (!toast.isConnected) document.body.appendChild(toast);
    clearTimeout(hideTimer);
    delete toast.dataset.hide;
    toast.dataset.state = state;
    toast.querySelector('.sfx-px-title').textContent = title;
    toast.querySelector('.sfx-px-sub').textContent = sub;
  }
  function hide(after = 0) {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (toast) toast.dataset.hide = '1'; }, after);
  }
  const waitingText = (s) => `已等待 ${s} 秒,通常需要 10–30 秒。请不要重复点击`;

  // 等待期间给 <html> 打标记,pixabay.css 据此不显示这段时间里冒出来的弹窗层和模糊遮罩
  let unmaskTimer = 0;
  function mask(on, delay = 0) {
    clearTimeout(unmaskTimer);
    if (on) document.documentElement.setAttribute('data-sfx-px-wait', '');
    else unmaskTimer = setTimeout(() => document.documentElement.removeAttribute('data-sfx-px-wait'), delay);
  }

  // keepMask:下载已开始时,感谢窗往往紧跟着才出现,标记多留几秒再撤;放弃等待或超时则立刻撤,让你看到页面上到底有什么
  function stop(keepMask = 0) {
    if (!wait) return;
    clearInterval(wait.tick);
    try { wait.port?.disconnect(); } catch (_) {}
    wait = null;
    mask(false, keepMask);
  }

  // 让后台在浏览器开始下载 Pixabay 的文件时通知这个页面;后台休眠重启导致连接断开时重连
  function listen() {
    if (!wait) return;
    try {
      const port = chrome.runtime.connect({ name: 'pixabay-wait' });
      wait.port = port;
      port.onMessage.addListener((m) => m?.type === 'download-started' && started());
      port.onDisconnect.addListener(() => { if (wait?.port === port) setTimeout(listen, 300); });
    } catch (_) {} // 扩展刚被重新加载时连不上:提示条照常显示,只是收不到「已开始」的通知,到时间自动放开
  }

  function begin() {
    wait = { port: null, tick: 0, seconds: 0 };
    mask(true);
    show('wait', '正在通过网站的安全验证…', waitingText(0));
    listen();
    wait.tick = setInterval(() => {
      wait.seconds++;
      if (wait.seconds % 20 === 0) { try { wait.port?.postMessage({ type: 'ping' }); } catch (_) {} } // 保持后台不休眠
      if (wait.seconds >= TIMEOUT) {
        stop();
        show('timeout', '还没开始下载', `已等待 ${TIMEOUT} 秒,可能是验证没通过或网络太慢。可以再点一次下载`);
        hide(8000);
      } else if (toast.dataset.state === 'wait') {
        toast.querySelector('.sfx-px-sub').textContent = waitingText(wait.seconds);
      }
    }, 1000);
  }

  function started() {
    if (!wait) return;
    stop(8000);
    show('done', '已开始下载', '文件在浏览器的下载列表里');
    hide(3000);
  }

  // 捕获阶段监听:第一次点击只是旁观(不影响站点处理);等待期间的重复点击拦下来,并晃一下提示条
  document.addEventListener('click', (e) => {
    if (!e.isTrusted || !e.target.closest?.(DOWNLOAD_BTN)) return;
    if (!wait) return begin();
    e.preventDefault();
    e.stopImmediatePropagation();
    toast.dataset.nudge = '1';
    setTimeout(() => { if (toast) delete toast.dataset.nudge; }, 400);
  }, true);

  // ================= 二、收起下载后的感谢窗 =================
  const GRACE = 3000;     // 验证有结果后再等这么久才真正关闭,给下载留出启动时间
  const MAX_WAIT = 60000; // 验证一直没结果时,最多等这么久
  const pending = new WeakSet(); // 已经在等着关闭的弹窗

  // 感谢窗:模态窗里带「许可政策」链接。登录、筛选等其他弹窗没有这个链接,不会被关
  const isThanks = (dialog) => !!dialog.querySelector('a[href*="/service/license-summary"]');

  function unlockScroll() {
    for (const el of [document.documentElement, document.body]) {
      el.style.removeProperty('overflow');
      el.style.removeProperty('overscroll-behavior');
    }
  }

  // 人机验证是否还在进行:页面上有验证组件的结果框,但还没填上结果
  const verifying = () => [...document.querySelectorAll('input[name="cf-turnstile-response"]')].some((i) => !i.value);

  // 弹窗所在的整层(含模糊遮罩)
  const layerOf = (dialog) => dialog.closest('[class^="overlay--"]') || dialog.parentElement;

  async function handle(dialog) {
    if (pending.has(dialog)) return;
    pending.add(dialog);
    layerOf(dialog)?.setAttribute('data-sfx-px-hidden', '');
    unlockScroll();
    const start = Date.now();
    while (verifying() && Date.now() - start < MAX_WAIT) await sleep(500);
    await sleep(GRACE);
    pending.delete(dialog); // 之后它要是再出现(站点可能复用同一个元素),照样再处理
    if (!dialog.isConnected) return;
    dialog.querySelector('[class*="close--"] button, button[aria-label="关闭"], button[aria-label="Close"]')?.click();
    setTimeout(() => dialog.isConnected && unlockScroll(), 400); // 关闭按钮没找到或没生效时的兜底
  }

  function scan() {
    // 等待期间被藏住的弹窗层仍会锁住页面滚动,解开
    if (document.documentElement.hasAttribute('data-sfx-px-wait') && document.querySelector('body > div:not(#app) > div[class^="overlay--"]')) unlockScroll();
    document.querySelectorAll('[role="dialog"][aria-modal="true"]').forEach((d) => isThanks(d) && handle(d));
    // 站点万一把同一层拿去放别的弹窗(如登录),就把标记撤掉,别把人家也藏了
    document.querySelectorAll('[data-sfx-px-hidden]').forEach((layer) => {
      const d = layer.querySelector('[role="dialog"]');
      if (d && !isThanks(d)) layer.removeAttribute('data-sfx-px-hidden');
    });
  }
  scan();
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
})();
