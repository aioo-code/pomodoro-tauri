import { lstatSync, realpathSync, readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, cpSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';
import { root, env } from './environment.mjs';

const read = file => {
  assert(lstatSync(file).isFile() && realpathSync.native(file) === path.resolve(file),
    'Redirected acceptance input: ' + file);
  return JSON.parse(readFileSync(file, 'utf8'));
};
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const build = read(path.join(root, 'tmp/settings-build-current.json'));
const dir = build.output, delivery = read(path.join(dir, 'delivery.json'));
const sha256 = hash(path.join(dir, 'pomodoro-connected.exe'));
const startupVisibility=read(path.join(dir,'acceptance/startup-visibility-result.json'));
const quotes=read(path.join(dir,'acceptance/quotes-result.json'));
assert.equal(quotes.passed,true);assert.equal(quotes.sha256,sha256);assert.equal(quotes.version,build.version);assert.equal(quotes.mode,'native');assert.equal(quotes.productionDataTouched,false);
assert.equal(startupVisibility.passed,true);assert.equal(startupVisibility.sha256,sha256);assert.equal(startupVisibility.version,build.version);assert.equal(startupVisibility.mode,'native');
assert.equal(delivery.sha256, sha256);
assert.equal(read(path.join(dir, 'package.json')).version, build.version);
for (const [file, digest] of Object.entries(delivery.sources)) assert.equal(hash(path.join(root, file)), digest, 'changed input: ' + file);
const touch = read(path.join(dir, 'acceptance/touch-result.json'));
const settings = read(path.join(dir, 'acceptance/settings-result.json'));
const legacy = read(path.join(dir, 'acceptance/legacy-material-result.json'));
const diagnostic = read(path.join(dir, 'acceptance/startup-diagnostic-result.json'));
const privateDirectory = read(path.join(dir, 'acceptance/private-directory-result.json'));
const micro = read(path.join(dir, 'acceptance/micro-result.json'));
const audio = read(path.join(dir, 'acceptance/audio-result.json'));
const elasticAcrylic = read(path.join(dir, 'acceptance/elastic-acrylic-result.json'));
assert.equal(audio.dsp.passed, true);
assert.equal(audio.dsp.sourceSha256, delivery.sources['frontend/lib/audio-dsp.ts']);
const scaling = read(path.join(dir, 'acceptance/scaling-result.json'));
const dragUsage = read(path.join(dir, 'acceptance/drag-usage-result.json'));
const update = read(path.join(dir, 'acceptance/update-result.json'));
const primaryGlass = read(path.join(dir, 'acceptance/primary-glass-result.json'));
const timerColor = read(path.join(dir,'acceptance/timer-color-result.json'));
const customAudio = read(path.join(dir,'acceptance/custom-audio-result.json'));
const popupMotion = read(path.join(dir,'acceptance/popup-motion-result.json'));
assert.equal(popupMotion.mode,'native');assert.equal(popupMotion.prototypeOnly,false);
assert.equal(timerColor.mode,'native');assert.equal(timerColor.prototypeOnly,false);
const scrollFeather=read(path.join(dir,'acceptance/scroll-feather-result.json'));
assert.equal(scrollFeather.passed,true);assert.equal(scrollFeather.prototypeOnly,false);assert.equal(scrollFeather.mode,'native');assert.equal(scrollFeather.sha256,sha256);assert.equal(scrollFeather.version,build.version);assert.deepEqual(scrollFeather.errors,[]);
const dragQueue = read(path.join(dir, 'acceptance/drag-queue-result.json'));
assert.equal(dragQueue.passed, true);
assert.equal(dragQueue.sourceSha256, delivery.sources['frontend/lib/drag-queue.ts']);
const desktop = read(path.join(dir, 'acceptance/desktop/desktop-acceptance.json'));
for (const result of [touch, settings, legacy, diagnostic, privateDirectory, micro, audio, elasticAcrylic, scaling, dragUsage, update, primaryGlass, timerColor, customAudio, popupMotion]) { assert.equal(result.passed, true); assert.equal(result.sha256, sha256); assert.equal(result.version, build.version); assert.deepEqual(result.errors, []); }
const attempt = read(path.join(dir, 'acceptance/desktop/desktop-attempt.json'));
assert.ok(attempt.runId && desktop.runId === attempt.runId, 'Missing or stale desktop report');
assert.equal(attempt.sha256, sha256);
assert.equal(desktop.result, 'passed'); assert.equal(desktop.sha256, sha256); assert.deepEqual(desktop.pageErrors, []);
const checks = { at: new Date().toISOString(), version: build.version, sha256, passed: true, touch: 'acceptance/touch-result.json', settingsAndSharedAppearance: 'acceptance/settings-result.json', legacyMaterial: 'acceptance/legacy-material-result.json', desktop: 'acceptance/desktop/desktop-acceptance.json', limits: [...touch.limits, ...legacy.limits] };
checks.startupDiagnostic = 'acceptance/startup-diagnostic-result.json';
checks.privateDirectory = 'acceptance/private-directory-result.json';
checks.microInteractionsAndLanguages = 'acceptance/micro-result.json';
checks.originalAudioAndCalmReminder = 'acceptance/audio-result.json';
checks.elasticVolumeAndMiniAcrylic = 'acceptance/elastic-acrylic-result.json';
checks.limits.push(...elasticAcrylic.limits);
checks.limits.push(...audio.limits);
checks.systemScaling = 'acceptance/scaling-result.json';
checks.dragAndDailyUsage = 'acceptance/drag-usage-result.json';
checks.prepareUpdate = 'acceptance/update-result.json';
checks.primaryButtonAndGlass = 'acceptance/primary-glass-result.json';
checks.settingsScrollFeather='acceptance/scroll-feather-result.json';
checks.timerViewsAndCustomColor='acceptance/timer-color-result.json';
checks.customMeditationAudio='acceptance/custom-audio-result.json';
checks.popupContainmentAndTransitions='acceptance/popup-motion-result.json';
checks.startupVisibility='acceptance/startup-visibility-result.json';checks.limits.push(...startupVisibility.limits);
checks.personalMaxims='acceptance/quotes-result.json';
checks.limits.push(...popupMotion.limits);
checks.limits.push(...timerColor.limits,...customAudio.limits);
const surfaceFile=path.join(dir,'acceptance/window-surface-inspection.json');
if(existsSync(surfaceFile)) {
  const surface=read(surfaceFile);assert.equal(surface.passed,true);assert.equal(surface.sha256,sha256);assert.equal(surface.version,build.version);assert.equal(surface.prototypeOnly,false);
  checks.windowSurfaceInspection='acceptance/window-surface-inspection.json';
}
checks.limits.push(...primaryGlass.limits);
checks.limits.push('Outer window rounding retains the native square/small/regular DWM presets. Arbitrary window-region masking and custom shadow rendering were not introduced.');
checks.limits.push('Visual previews are captures of the owned WebViews. Host desktop pixels and compositing during physical dragging were not captured for this build; the moving Acrylic path is verified by native lifecycle/material state.');
checks.limits.push(...update.limits);
checks.dragQueue = 'acceptance/drag-queue-result.json';
checks.limits.push(...dragUsage.limits);
checks.limits.push(...scaling.limits);
checks.limits.push(...micro.limits);
checks.limits.push(...privateDirectory.limits);
writeFileSync(path.join(dir, 'acceptance/verification.json'), JSON.stringify(checks, null, 2));
delivery.acceptance = 'passed'; delivery.checks = checks;
delivery.font = read(path.join(root,'frontend/public/fonts/font-source.json'));
const iconChoices=read(path.join(root,'src-tauri/icons/choices/manifest.json'));
assert.equal(iconChoices.length,5);
mkdirSync(path.join(dir,'icons'),{recursive:true});
for(const icon of iconChoices){
  const source=path.join(root,'frontend/assets/icons',icon.id+'.svg');assert.equal(hash(source),icon.sourceSha256);
  for(const asset of Object.values(icon.assets))assert.equal(hash(path.join(root,'src-tauri/icons/choices',asset.file)),asset.sha256);
  cpSync(source,path.join(dir,'icons',icon.id+'.svg'));
  const ico = path.join(dir,'icons',icon.id+'.ico');
  if (icon.id === 'flow') {
    cpSync(path.join(root,'src-tauri/icons/icon.ico'),ico);
  } else {
    const output = path.join(dir,'icon-build',icon.id);
    const result = spawnSync(process.execPath, [path.join(root,'scripts/tauri.mjs'),'icon',source,'--output',output], {cwd:root,env,encoding:'utf8',windowsHide:true});
    if (result.error) throw result.error;
    assert.equal(result.status,0,result.stderr);
    cpSync(path.join(output,'icon.ico'),ico);
  }
  const preview=path.join(root,'src-tauri/icons/choices',icon.id+'-128.png');
  assert.equal(hash(preview),delivery.sources['src-tauri/icons/choices/'+icon.id+'-128.png']);
  cpSync(preview,path.join(dir,'icons',icon.id+'.png'));
}
delivery.iconChoices=iconChoices;
writeFileSync(path.join(dir, 'delivery.json'), JSON.stringify(delivery, null, 2));
writeFileSync(path.join(root, 'artifacts/settings-latest.json'), JSON.stringify({ version: build.version, output: dir, sha256, acceptance: 'passed' }, null, 2));
writeFileSync(path.join(dir, 'README.txt'), `番茄时钟 ${build.version}\n\n运行 start.ps1 或直接打开番茄时钟。已有时钟时先从托盘退出。\n\n主窗：分秒无冒号，开始/暂停居中，重置位于右侧；标题栏喇叭按钮切换静音模式，保留原音量与独立开关。\n样式与配色：主窗左右箭头切换五种显示，包含光环和液态效果，切换保留计时；设置提供单行预设与自定义色盘。主窗按钮悬停和按住时保持位置和尺寸。\n本地音库：设置 > 声音中导入、命名、试听和移除音频，单文件不超过 100 MB，不改动原文件。\n提示与切换：小窗底部预留提示槽，异常文字优先；主窗样式不会改变小窗数字对齐。标题栏跟随应用图标，提醒长文可滚动。设置和样式使用共享元素过渡，大小窗协调内容淡入淡出，减少动效时简化。\n系统明暗：使用独立原生系统来源，自动模式释放窗口强制主题；系统变化同步到提醒。\n设置 > 外观 > 亚克力磨砂玻璃：默认开启并保存，关闭使用带轻微主题色的实色背景。\n小窗：距屏幕工作区边缘保留 12 个界面像素，吸附仍留边距。时间可切换细进度条，右侧保留开始/暂停和返回主窗。\n进度：主窗与小窗统一显示剩余比例，从满减少到空。\n到时提醒：跟随主窗明暗与主题色，手动关闭；原创轻柔交互音效与静心、空灵、颂钵三种冥想氛围，可分别开关和调节音量。\n\n实际 EXE 的布局、材质开关、系统主题输入切换、触摸、设置持久化、计时提醒已通过。系统主题切换验收使用独立 QA 输入，不修改宿主设置；实体触屏手感和多屏混合缩放未认证。\n`);
console.log(JSON.stringify({ version: build.version, sha256, acceptance: 'passed' }));
