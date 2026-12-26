// 后台只负责把内容保存成文件,并等它真正下完再回报结果。
//   save     页面已取到字节,转成 data URL 保存。
//            (爱给网的 CDN 要求带 aigei.com 的 Referer,后台自己请求会 403,所以字节必须在页面里取)
//   saveUrl  让浏览器下载管理器直接按地址下载。用于页面里读不到字节的情况(音频服务器不允许跨域读取)
chrome.runtime.onMessage.addListener((msg, _s, send) => {
  const url = msg.type === 'save' ? 'data:application/octet-stream;base64,' + msg.b64 : msg.type === 'saveUrl' ? msg.url : null;
  if (!url) return;
  save(url, msg.filename, msg.type === 'saveUrl')
    .then(() => send({ ok: true }))
    .catch((e) => send({ ok: false, error: String(e.message || e) }));
  return true; // 异步响应
});

async function save(url, filename, checkType) {
  const id = await chrome.downloads.download({ url, filename, conflictAction: 'overwrite' });
  const item = await finished(id);
  if (item.state !== 'complete') throw new Error('下载中断' + (item.error ? ':' + item.error : ''));
  // 按地址直接下时没法事先看内容:下完发现是网页(登录页、报错页)就删掉
  if (checkType && /^text\/|json/i.test(item.mime || '')) {
    await chrome.downloads.removeFile(id).catch(() => {});
    await chrome.downloads.erase({ id }).catch(() => {});
    throw new Error('返回的不是音频');
  }
}

// 等一个下载结束(完成或中断),返回它的最终信息
function finished(id) {
  return new Promise((resolve) => {
    const check = async () => {
      const [item] = await chrome.downloads.search({ id });
      if (!item || item.state === 'in_progress') return;
      chrome.downloads.onChanged.removeListener(onChanged);
      resolve(item);
    };
    const onChanged = (delta) => { if (delta.id === id && delta.state) check(); };
    chrome.downloads.onChanged.addListener(onChanged);
    check(); // 可能在监听挂上之前就已经结束
  });
}

// ---------- Pixabay:告诉正在等待的页面「下载开始了」 ----------
// Pixabay 点下载后要先过它自己的人机验证,页面上没有任何反馈。sites/pixabay.js 在等待期间连过来,
// 这里看到浏览器开始下载 Pixabay 的文件时通知它们,好把「正在验证」的提示换成「已开始下载」。
const pixabayPorts = new Set();
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'pixabay-wait') return;
  pixabayPorts.add(port);
  port.onMessage.addListener(() => {}); // 页面定时发来的心跳,只为让后台保持清醒
  port.onDisconnect.addListener(() => pixabayPorts.delete(port));
});
chrome.downloads.onCreated.addListener((item) => {
  if (item.byExtensionId === chrome.runtime.id) return; // 扩展自己的「快速下载」不算站点的下载
  // 下载地址、最终地址、来源页,任何一个在 pixabay.com(含 cdn.pixabay.com)下就算
  const fromPixabay = [item.url, item.finalUrl, item.referrer].some((u) => { try { return /(^|\.)pixabay\.com$/.test(new URL(u).hostname); } catch (_) { return false; } });
  if (!fromPixabay) return;
  for (const port of pixabayPorts) { try { port.postMessage({ type: 'download-started' }); } catch (_) {} }
});
