// 测试公用:用本机 Chrome 加载本扩展,把目标域名指到本地 HTTPS 假站点。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';

export const HERE = path.dirname(new URL(import.meta.url).pathname);
export const EXT = path.dirname(HERE);
export const FIX = path.join(HERE, 'fixtures');
export const SHOTS = path.join(HERE, 'shots'); // 截图输出,已被 .gitignore 忽略
export const TONE = fs.readFileSync(path.join(FIX, 'tone.mp3'));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sfx-test-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
fs.mkdirSync(SHOTS, { recursive: true });

// 起一个自签证书的本地 HTTPS 服务
export async function serve(host, handler) {
  const key = path.join(tmp, `${host}.key`), cert = path.join(tmp, `${host}.crt`);
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', `/CN=${host}`, '-addext', `subjectAltName=DNS:${host}`], { stdio: 'ignore' });
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: server.address().port, host };
}

// 启动加载了扩展的 Chrome;maps 形如 { 'www.ear0.com': 端口 }。下载会落到返回的 downloads 目录
export async function launch(maps = {}) {
  const profile = path.join(tmp, 'profile-' + Math.random().toString(36).slice(2));
  const downloads = path.join(tmp, 'downloads-' + Math.random().toString(36).slice(2));
  fs.mkdirSync(path.join(profile, 'Default'), { recursive: true });
  fs.mkdirSync(downloads);
  fs.writeFileSync(path.join(profile, 'Default', 'Preferences'), JSON.stringify({ download: { default_directory: downloads, prompt_for_download: false } }));
  const rules = Object.entries(maps).map(([h, p]) => `MAP ${h} 127.0.0.1:${p}`);
  rules.push('MAP * 127.0.0.1:9', 'EXCLUDE 127.0.0.1'); // 其余域名一律不出网
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: true, pipe: true, enableExtensions: [EXT], userDataDir: profile,
    args: [`--host-resolver-rules=${rules.join(',')}`, '--ignore-certificate-errors', '--mute-audio', '--window-size=1440,1000'],
    defaultViewport: { width: 1440, height: 1000 },
  });
  // 扩展是启动后才装进去的:等它的后台脚本起来,否则最先打开的页面可能赶不上注入
  await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://'), { timeout: 15000 });
  const files = (folder) => (fs.existsSync(path.join(downloads, folder)) ? fs.readdirSync(path.join(downloads, folder)).filter((f) => !f.endsWith('.crdownload')) : []);
  const read = (folder, name) => fs.readFileSync(path.join(downloads, folder, name));
  return { browser, files, read };
}

// 断言收集:结束时按是否全部通过设置退出码
export function checker(suite) {
  let failed = 0;
  console.log(`\n== ${suite} ==`);
  const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  — ' + detail : ''}`); };
  const done = () => process.exit(failed ? 1 : 0);
  return { check, done };
}
