// 依次运行全部测试:cd tests && npm install && npm test
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const only = process.argv.slice(2);
let failed = 0;
for (const name of ['aigei', 'ear0', 'tosound', 'taira', 'chinaz', '100audio', 'zapsplat', 'pixabay', 'converter', 'popup']) {
  if (only.length && !only.includes(name)) continue;
  const r = spawnSync(process.execPath, [path.join(here, `${name}.test.mjs`)], { stdio: 'inherit', timeout: 300000 });
  if (r.status !== 0) { failed++; console.log(`>> ${name} 未通过(退出码 ${r.status ?? r.signal})`); }
}
console.log(failed ? `\n有 ${failed} 组测试未通过` : '\n全部通过');
process.exit(failed ? 1 : 0);
