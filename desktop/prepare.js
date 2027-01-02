// ゲーム本体を app/ にコピーし、外部の読み込み（three.js・TypeScript）をこのフォルダ内のファイルに差し替える
// オフラインでも動くようにするため
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const app = path.join(__dirname, 'app');

fs.rmSync(app, { recursive: true, force: true });
fs.mkdirSync(path.join(app, 'js', 'vendor'), { recursive: true });

// 1) ゲームの HTML・CSS・JS
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const THREE_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
if (html.indexOf(THREE_CDN) < 0) throw new Error('three.js の読み込みが見つかりません');
html = html.replace(THREE_CDN, 'js/vendor/three.min.js');
fs.writeFileSync(path.join(app, 'index.html'), html);
fs.cpSync(path.join(root, 'css'), path.join(app, 'css'), { recursive: true });
fs.cpSync(path.join(root, 'js'), path.join(app, 'js'), { recursive: true });

// 2) three.js（r128）
fs.copyFileSync(path.join(__dirname, 'node_modules', 'three', 'build', 'three.min.js'), path.join(app, 'js', 'vendor', 'three.min.js'));

// 3) TypeScript（TypeScript の MOD を動かすため。遅延読み込み先を差し替え）
fs.copyFileSync(path.join(__dirname, 'node_modules', 'typescript', 'lib', 'typescript.js'), path.join(app, 'js', 'vendor', 'typescript.min.js'));
const modsPath = path.join(app, 'js', 'mods.js');
const mods = fs.readFileSync(modsPath, 'utf8');
const TS_CDN = "'https://cdnjs.cloudflare.com/ajax/libs/typescript/5.4.5/typescript.min.js'";
if (mods.indexOf(TS_CDN) < 0) throw new Error('TypeScript の読み込み先が見つかりません');
fs.writeFileSync(modsPath, mods.replace(TS_CDN, "'js/vendor/typescript.min.js'"));

console.log('app/ を作りました');
