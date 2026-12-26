// 后台只负责把内容保存成文件。
// 注意:后台自己 fetch 爱给 CDN 会因缺少 aigei.com 的 Referer 而 403,所以下载请求都在页面里发起。
chrome.runtime.onMessage.addListener((msg, _s, send) => {
  // save:页面已取到字节,转成 data URL 保存
  // saveUrl:页面内读不到字节时的兜底(耳聆网),让浏览器下载管理器直接按地址下载
  const url = msg.type === 'save' ? 'data:application/octet-stream;base64,' + msg.b64 : msg.type === 'saveUrl' ? msg.url : null;
  if (!url) return;
  chrome.downloads
    .download({ url, filename: msg.filename, conflictAction: 'overwrite' })
    .then(() => send({ ok: true }))
    .catch((e) => send({ ok: false, error: String(e.message || e) }));
  return true; // 异步响应
});
