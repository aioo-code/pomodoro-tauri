import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync,copyFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { root, env } from './environment.mjs';
import { archiveChecks } from './installer-stage.mjs';
import {verifyShortcutIcons} from './shortcut-icons-fixture.mjs';
const read=file=>JSON.parse(readFileSync(file,'utf8'));
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const receipt=read(path.join(root,'tmp/installer-current.json')),output=path.dirname(receipt.installer);
const installSmoke=read(path.join(output,'install-smoke.json'));
assert.equal(installSmoke.passed,true);
assert.equal(installSmoke.version,receipt.version);
assert.equal(installSmoke.sha256,receipt.sha256);
assert.equal(installSmoke.programSha256,receipt.programSha256);
const run=path.join(receipt.stage,'checks',randomUUID());mkdirSync(run,{recursive:true});
const extract=path.join(receipt.stage,'extracted');
assert.equal(hash(receipt.installer),receipt.sha256);
assert.equal(hash(path.join(extract,'pomodoro-connected.exe')),receipt.programSha256);
const helperFiles=[];
function findHelpers(directory){for(const entry of readdirSync(directory,{withFileTypes:true})){const file=path.join(directory,entry.name);if(entry.isDirectory())findHelpers(file);else if(entry.name==='pomodoro-update.exe')helperFiles.push(file);}}
findHelpers(extract);assert.ok(helperFiles.length>=1);for(const helper of helperFiles)assert.equal(hash(helper),receipt.programSha256,'update helper is the exact accepted binary');
for(const file of ['installation.json','preferences.json','binding.json','usage.json'])assert.equal(existsSync(path.join(extract,file)),false,'no personal configuration or usage history in payload');
assert.equal(read(path.join(extract,'licenses/fonts/font-source.json')).weight,700);
assert.ok(existsSync(path.join(extract,'licenses/windows-material-reference.md')));
for(const file of ['LICENSE','THIRD_PARTY_NOTICES.md']) assert.equal(hash(path.join(extract,'licenses',file)),hash(path.join(root,file)));
assert.ok(existsSync(path.join(extract,'licenses/fonts/OFL-Outfit.txt')));
assert.ok(existsSync(path.join(extract,'licenses/react-bits-scroll-chroma.md')));
assert.ok(existsSync(path.join(extract,'licenses/react-bits-scroll-chroma-sources.json')));
assert.ok(existsSync(path.join(extract,'licenses/react-bits-timer-effects.md')));
assert.equal(readFileSync(path.join(extract,'licenses/react-bits-timer-effect-sources.json'),'utf8'),readFileSync(path.join(root,'frontend/components/reactbits/timer-effect-sources.json'),'utf8'));
assert.equal(readFileSync(path.join(extract,'licenses/audio-original.md'),'utf8'),readFileSync(path.join(root,'licenses/audio-original.md'),'utf8'));
assert.equal(readFileSync(path.join(extract,'licenses/react-bits-elastic-slider.md'),'utf8'),readFileSync(path.join(root,'frontend/components/reactbits/ElasticSlider.LICENSE.md'),'utf8'));
assert.equal(readdirSync(path.join(extract,'icons')).filter(file=>file.endsWith('.ico')).length,5);
const shortcutIcon=path.join(extract,`pomodoro-app-icon-${receipt.version}.ico`),shortcutHelper=path.join(extract,'scripts/refresh-shortcut-icons.ps1');
assert.equal(hash(shortcutIcon),hash(path.join(extract,'icons/flow.ico')));assert.ok(existsSync(shortcutHelper));
const shortcutFixture=verifyShortcutIcons({run,helper:shortcutHelper,icon:shortcutIcon,program:receipt.acceptedProgram,version:receipt.version});
assert.ok(readFileSync(path.join(extract,'scripts/tool-call.ps1'),'utf8').includes("'../pomodoro-connected.exe'"));
console.log('Installer payload matches the accepted executable; licenses, icons and agent entry are present; no personal configuration bundled');
const nsisRoot=path.join(receipt.target,'.tauri/NSIS'),compiler=path.join(nsisRoot,'Bin/makensis.exe'),hooks=path.join(root,'packaging/windows/install-hooks.nsh');
const qaEnv={...env,NSISDIR:nsisRoot};
function command(file,args){const result=spawnSync(file,args,{cwd:run,env:qaEnv,encoding:'utf8',windowsHide:true,timeout:30000});if(result.error)throw result.error;return result;}
function compile(name,lines){const script=path.join(run,name+'.nsi');writeFileSync(script,'\ufeff'+lines.join('\n'));const result=command(compiler,['/V2',script]);assert.equal(result.status,0,result.stdout+'\n'+result.stderr);return path.join(run,name+'.exe');}
const id='local.cosweel.pomodoro.installerqa-'+randomUUID();
const common=name=>['Unicode true','RequestExecutionLevel user','SilentInstall silent','!include "MUI2.nsh"','!include "FileFunc.nsh"','!include "Win\\RestartManager.nsh"',`!define POMODORO_UPDATE_BINARY "${receipt.acceptedProgram}"`,'!define POMODORO_UPDATE_ARGS "--tool-qa"','!macro CheckIfAppIsRunning exe product','!macroend',`Name "${name}"`,`OutFile "${path.join(run,name+'.exe')}"`];
const shortcutInstall=path.join(shortcutFixture.run,'安装 位置'),fixtureLinks=path.join(shortcutFixture.run,'links');
mkdirSync(path.join(shortcutInstall,'scripts'),{recursive:true});copyFileSync(shortcutHelper,path.join(shortcutInstall,'scripts/refresh-shortcut-icons.ps1'));
const iconHook=compile('shortcut-hooks',[...common('shortcut-hooks'),`!define BUNDLEID "${id}"`,`!define POMODORO_ICON_VERSION "${receipt.version}"`,`!define POMODORO_ICON_EXTRA_ARGS '-ShortcutDirectory $\\"${fixtureLinks}$\\"'`,`!include "${hooks}"`,'!insertmacro MUI_LANGUAGE "SimpChinese"','Section',`StrCpy $INSTDIR "${shortcutInstall}"`,`Delete "${path.join(fixtureLinks,'Desktop.lnk')}"`,'!insertmacro NSIS_HOOK_POSTINSTALL',`CreateShortcut "${path.join(fixtureLinks,'Desktop.lnk')}" "$INSTDIR\\pomodoro-connected.exe" "--late-shortcut-sentinel"`,'Call PomodoroRefreshShortcutIcons','SectionEnd']);
assert.equal(command(iconHook,['/S']).status,0);
const lateShortcut=command('pwsh',['-NoProfile','-Command',`[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);$s=New-Object -ComObject WScript.Shell;$l=$s.CreateShortcut('${path.join(fixtureLinks,'Desktop.lnk').replaceAll("'","''")}');@{icon=$l.IconLocation;args=$l.Arguments;target=$l.TargetPath}|ConvertTo-Json -Compress`]);assert.equal(lateShortcut.status,0,lateShortcut.stderr);const late=JSON.parse(lateShortcut.stdout);assert.equal(late.icon,path.join(shortcutInstall,path.basename(shortcutIcon))+',0');assert.equal(late.args,'--late-shortcut-sentinel');
console.log('Versioned shortcut icons refresh after payload update and late finish-page creation; direct and PowerShell launcher arguments, custom icons and unrelated shortcuts are preserved.');
const oldRoam=path.join(run,'旧版','roaming'),newRoam=path.join(run,'新版','roaming'),oldLocal=path.join(run,'旧版','local'),newLocal=path.join(run,'新版','local');
mkdirSync(path.join(oldRoam,'tool-integration/records'),{recursive:true});mkdirSync(path.join(oldLocal,'EBWebView/Default/Local Storage/leveldb'),{recursive:true});
writeFileSync(path.join(oldRoam,'preferences.json'),'图标与主题 fixture-only');writeFileSync(path.join(oldRoam,'tool-integration/records/events.txt'),'fixture-only events');writeFileSync(path.join(oldLocal,'EBWebView/Default/Local Storage/leveldb/000001.log'),'fixture-only theme choice');
const migration=compile('migration',[...common('migration'),`!define POMODORO_OLD_ROAMING "${oldRoam}"`,`!define POMODORO_NEW_ROAMING "${newRoam}"`,`!define POMODORO_OLD_LOCAL "${oldLocal}"`,`!define POMODORO_NEW_LOCAL "${newLocal}"`,`!include "${hooks}"`,`!define BUNDLEID "${id}"`,'!insertmacro MUI_LANGUAGE "SimpChinese"','Section','!insertmacro NSIS_HOOK_POSTINSTALL','SectionEnd']);
assert.equal(command(migration,['/S']).status,0);
for(const relative of ['preferences.json','tool-integration/records/events.txt'])assert.equal(hash(path.join(oldRoam,relative)),hash(path.join(newRoam,relative)));
assert.equal(hash(path.join(oldLocal,'EBWebView/Default/Local Storage/leveldb/000001.log')),hash(path.join(newLocal,'EBWebView/Default/Local Storage/leveldb/000001.log')));
writeFileSync(path.join(newRoam,'preferences.json'),'keep existing destination');writeFileSync(path.join(oldRoam,'preferences.json'),'new source must not overwrite');
assert.equal(command(migration,['/S']).status,0);assert.equal(readFileSync(path.join(newRoam,'preferences.json'),'utf8'),'keep existing destination');
assert.ok(existsSync(path.join(oldRoam,'tool-integration/records/events.txt')),'source profile retained');
console.log('NSIS migration copies Chinese-path profiles recursively, retains originals and never overwrites an existing destination');
const pathsFile=path.join(run,'default-paths.txt');
const defaultPaths=compile('default-paths',[...common('default-paths'),`!include "${hooks}"`,'!define BUNDLEID "local.cosweel.pomodoro"','!insertmacro MUI_LANGUAGE "SimpChinese"','Section',`FileOpen $0 "${pathsFile}" w`,'FileWrite $0 "${POMODORO_OLD_ROAMING}$\\r$\\n${POMODORO_NEW_ROAMING}$\\r$\\n${POMODORO_OLD_LOCAL}$\\r$\\n${POMODORO_NEW_LOCAL}"','FileClose $0','SectionEnd']);
assert.equal(command(defaultPaths,['/S']).status,0);const defaultValues=readFileSync(pathsFile,'utf8');assert.ok(!defaultValues.includes('${BUNDLEID}'));assert.ok(defaultValues.includes('OpenAI.Codex_2p2nqsd0c76g0'));assert.equal(defaultValues.split(/\r?\n/).length,4);assert.ok(defaultValues.split(/\r?\n/).every(value=>value.endsWith('local.cosweel.pomodoro')));
const ready=path.join(run,'hold-ready.txt');
const hold=compile('hold',[...common('hold'),'!insertmacro MUI_LANGUAGE "SimpChinese"','Section',`FileOpen $0 "${ready}" w`,'FileWrite $0 "ready"','FileClose $0','Sleep 2500','SectionEnd']);
const marker=path.join(run,'guard-passed.txt');
const guard=compile('guard',[...common('guard'),`!include "${hooks}"`,`!define BUNDLEID "${id}"`,'!insertmacro MUI_LANGUAGE "SimpChinese"','Function .onInit','ClearErrors','${GetOptions} $CMDLINE "--mutex" $R8','${IfNot} ${Errors}',`System::Call 'kernel32::CreateMutexW(p 0,i 0,w "${id}-sim") p .R9'`,'${EndIf}','FunctionEnd','Section',`!insertmacro CheckIfAppIsRunning "${hold}" "番茄时钟"`,`FileOpen $0 "${marker}" w`,'FileWrite $0 "passed"','FileClose $0','SectionEnd']);
assert.equal(command(guard,['/S']).status,0);assert.ok(existsSync(marker));unlinkSync(marker);
assert.equal(command(guard,['/S','--mutex']).status,2);assert.equal(existsSync(marker),false);
const child=spawn(hold,['/S'],{cwd:run,env:qaEnv,windowsHide:true,stdio:'ignore'});
const end=Date.now()+6000;while(!existsSync(ready)&&Date.now()<end)await delay(25);assert.ok(existsSync(ready));
const stopped=once(child,'exit');assert.equal(command(guard,['/S']).status,2);assert.equal(child.exitCode,null,'guard must not terminate the process');assert.equal(existsSync(marker),false);await stopped;
console.log('Running-instance and Restart Manager guards refuse changes without killing the owned test process; empty-state guard proceeds');
const fixture=path.join(run,'真实旧版关闭');mkdirSync(fixture,{recursive:true});
const oldReceipt=read(process.env.POMODORO_PREVIOUS_INSTALLER_RECEIPT ?? path.join(root,'artifacts/installers/0.6.0-dev.20261107.5/installer.json'));
const oldExe=process.env.POMODORO_PREVIOUS_QA_EXE ?? oldReceipt.acceptedProgram;
assert.equal(oldReceipt.validation,'passed');
assert.equal(hash(oldExe),oldReceipt.programSha256,'previous-version QA executable matches its accepted installer');
const absentTarget=path.join(fixture,'新安装目录','pomodoro-connected.exe');
const newProgram=receipt.acceptedProgram;
const quietArgs=['--prepare-update',absentTarget,'--tool-qa'];
assert.equal(command(newProgram,[...quietArgs,'--check']).status,0,'no existing QA app before owned fixture');
const settingsResult=read(path.join(path.dirname(newProgram),'acceptance/settings-result.json'));
const ownedPrefs=path.join(fixture,'preferences.json'),ownedUsage=path.join(fixture,'usage.json');
writeFileSync(ownedPrefs,readFileSync(path.join(settingsResult.evidence,'preferences.json')));
writeFileSync(ownedUsage,JSON.stringify({days:{'2026-11-06':4}}));
const ownedPrefsHash=hash(ownedPrefs),ownedUsageHash=hash(ownedUsage);
const preparedMarker=path.join(fixture,'prepared.txt');
const prepare=compile('prepare-real-old',[...common('prepare-real-old'),`!include "${hooks}"`,'!define BUNDLEID "local.cosweel.pomodoro.toolqa"','!insertmacro MUI_LANGUAGE "SimpChinese"','Section',`!insertmacro CheckIfAppIsRunning "${absentTarget}" "番茄时钟"`,`FileOpen $0 "${preparedMarker}" w`,'FileWrite $0 "passed"','FileClose $0','SectionEnd']);
const owned=spawn(oldExe,['--qa-hidden','--qa-preferences-file='+ownedPrefs,'--tool-data-dir='+path.join(fixture,'tool-state')],{cwd:fixture,env:qaEnv,windowsHide:true,stdio:'ignore'});
let verifiedOwned=false;
try{
 const deadline=Date.now()+20000;
 while(Date.now()<deadline){assert.equal(owned.exitCode,null,'owned previous app must be alive');const probe=command(newProgram,[...quietArgs,'--check']);if(probe.status===10){const body=JSON.parse(probe.stdout.trim());assert.ok(body.instances.every(item=>item.pid===owned.pid),'only the owned fixture may be closed');verifiedOwned=true;break;}await delay(60);}
 assert.equal(verifiedOwned,true);
 const description={schema:'cosy.tool.request/1',id:randomUUID(),operation:'qa.desktop',params:{}};
 assert.equal(command(oldExe,['--tool-request',JSON.stringify(description),'--tool-qa']).status,0,'old main/reminder windows finish initializing');
 assert.equal(command(prepare,['/S']).status,0,'new NSIS guard closes the actual old app before file changes');
 const exited=Date.now()+10000;while(owned.exitCode===null&&Date.now()<exited)await delay(40);assert.equal(owned.exitCode,0);
 assert.ok(existsSync(preparedMarker));
 assert.equal(hash(ownedPrefs),ownedPrefsHash);assert.equal(hash(ownedUsage),ownedUsageHash);
}finally{
 if(owned.exitCode===null&&verifiedOwned){command(oldExe,['--tool-request',JSON.stringify({schema:'cosy.tool.request/1',id:randomUUID(),operation:'qa.exit',params:{}}),'--tool-qa']);await delay(200);}
}
console.log('Compiled NSIS preparation closes the real previous-version hidden instance before file changes; preferences and usage history remain unchanged');
const generated=readFileSync(path.join(receipt.target,'release/nsis/x64/installer.nsi'),'utf8');
assert.ok(generated.includes('RequestExecutionLevel user'));assert.ok(generated.includes(receipt.version));
const signature=command('pwsh',['-NoProfile','-Command',`(Get-AuthenticodeSignature -LiteralPath '${receipt.installer.replaceAll("'","''")}').Status.ToString()`]);assert.equal(signature.stdout.trim(),'NotSigned');
receipt.validation='passed';receipt.checks={payloadSha256:receipt.programSha256,updateHelperPayloadSha256:receipt.programSha256,profileMigration:'passed in project-owned Chinese-path fixtures',existingDestinationPreserved:true,runningMutexGuard:'passed',runningFileGuard:'passed; unrelated holder retained',runningAppClose:'passed against the real previous-version hidden instance with data retained',installerMode:'current user',signed:false,method:'payload extraction and silent hook harnesses',limits:['Interactive prompt cancellation was not exercised.']};
receipt.checks.shortcutIcons={passed:true,result:path.join(shortcutFixture.run,'result.json'),versionedFile:path.basename(shortcutIcon),lateCreationHook:'passed in compiled silent fixture',launchDetailsPreserved:true,customIconsPreserved:true};
receipt.checks.installSmoke=installSmoke;
// Legacy receipts have no ownership proof and must keep their original files.
const archive = receipt.owner ? archiveChecks(root, receipt, oldExe, oldReceipt.programSha256) : null;
if (archive) writeFileSync(path.join(output, 'install-smoke.json'), JSON.stringify(installSmoke, null, 2));
writeFileSync(path.join(output, 'installer.json'), JSON.stringify(archive?.delivery ?? receipt, null, 2));
writeFileSync(path.join(output, 'acceptance.json'), JSON.stringify({
  at: new Date().toISOString(), passed: true, version: receipt.version, sha256: receipt.sha256,
  run: archive?.evidence ?? run, ...receipt.checks,
}, null, 2));
writeFileSync(path.join(root,'artifacts/installer-latest.json'),JSON.stringify({version:receipt.version,installer:receipt.installer,sha256:receipt.sha256,bytes:receipt.bytes,validation:'passed'},null,2));
archive?.finish();
console.log(JSON.stringify({passed:true,installer:receipt.installer,sha256:receipt.sha256,bytes:receipt.bytes}));
