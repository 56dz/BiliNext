// 生成预置 storage 文件（等价于在笔上手动写 storage）
// 用法：node tools/seed_settings.js on|off [soak秒] [BV号] [--merge <现有preferences.json>]
//   on  → bili_autotest={version:1,enabled:true}（真机自动跑完整链路自检）
//   on N → 追加 soak:N：自检通过后复播推荐第一个视频持续 N 秒（音画漂移长播验证）
//   on N BVxxx → 再追加 soakBv：soak 固定复播该稿件（跨轮次可复现同一稿件，便于 A/B 对比）
//   --merge <file> → 读取设备现有的 preferences.json 并保留登录态(bvp_session)与用户设置，仅更新 bili_autotest
const fs = require('fs');
const path = require('path');

const rawArgs = process.argv.slice(2);
let mergePath = '';
const args = [];
for (let i = 0; i < rawArgs.length; i++) {
  if (rawArgs[i] === '--merge' && rawArgs[i + 1]) {
    mergePath = rawArgs[++i];
  } else {
    args.push(rawArgs[i]);
  }
}

const on = (args[0] || 'on') !== 'off';
const soak = Number(args[1]) || 0;
const soakBv = /^BV[0-9A-Za-z]{10}$/.test(args[2] || '') ? args[2] : '';

const seed = { version: 1, enabled: on };
if (on && soak > 0) seed.soak = Math.round(soak);
if (on && soak > 0 && soakBv) seed.soakBv = soakBv;

let payload = {};
if (mergePath && fs.existsSync(mergePath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(mergePath, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      payload = parsed;
    }
  } catch (e) {
    // 设备旧文件损坏或为空时退回全新写入
  }
}
payload.bili_autotest = JSON.stringify(seed);

const outDir = path.join(__dirname, '..', '.deploy');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, 'preferences.json');
fs.writeFileSync(out, JSON.stringify(payload), 'utf8');
console.log('wrote ' + out + ' autotest=' + on + ' keys=' + Object.keys(payload).length);
