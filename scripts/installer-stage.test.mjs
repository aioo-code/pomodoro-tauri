import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { archiveChecks, beginSmoke, createStage, verifySmoke } from './installer-stage.mjs';

const digest = text => createHash('sha256').update(text).digest('hex');
const write = (file, data) => writeFileSync(file, JSON.stringify(data));

function setup(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'installer-check-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const version = '0.0.1';
  const { stage, target, output, owner } = createStage(root, version);
  const area = join(stage, 'checks', 'current', 'shortcut-icons');
  mkdirSync(area, { recursive: true });
  const result = join(area, 'result.json');
  write(result, { passed: true, run: area, version, programSha256: digest('program'),
    applied: { icon: join(area, 'icon.ico'), changed: [{ path: join(area, 'Desktop.lnk') }] } });
  const installer = join(output, 'pomodoro-tauri-' + version + '-windows-x64-setup.exe');
  const acceptedProgram = join(root, 'accepted.exe');
  const old = join(root, 'previous.exe');
  writeFileSync(installer, 'new');
  writeFileSync(acceptedProgram, 'program');
  writeFileSync(old, 'old');
  const sha256 = digest('new');
  const receipt = { version, installer, acceptedProgram, sha256, stage, target, owner,
    programSha256: digest('program'), validation: 'passed', checks: {
      shortcutIcons: { passed: true, result },
    } };
  write(join(root, 'tmp/installer-current.json'), receipt);
  const { run, runId } = beginSmoke(root, receipt);
  const desktop = join(run, 'desktop');
  mkdirSync(desktop);
  write(join(desktop, 'desktop-attempt.json'), { runId, sha256: receipt.programSha256 });
  write(join(desktop, 'desktop-acceptance.json'), { result: 'passed', runId,
    exe: join(run, 'installed', 'app.exe'), sha256: receipt.programSha256, pageErrors: [] });
  writeFileSync(join(desktop, 'shot.png'), 'image');
  receipt.checks.installSmoke = { passed: true, runId, version, sha256, evidence: desktop,
    programSha256: receipt.programSha256 };
  const archive = () => archiveChecks(root, receipt, old, digest('old'));
  return { root, version, output, stage, old, installer, receipt, archive };
}

test('publish evidence before removing the owned stage', t => {
  const { root, version, output, stage, old, receipt, archive } = setup(t);
  assert.throws(() => createStage(root, version), { code: 'EEXIST' });
  const { evidence, delivery, finish } = archive();
  assert.throws(finish); // final reports not published yet
  assert(existsSync(stage));
  write(join(output, 'installer.json'), delivery);
  write(join(output, 'install-smoke.json'), delivery.checks.installSmoke);
  const final = { passed: true, run: evidence, version, sha256: receipt.sha256, ...delivery.checks };
  write(join(output, 'acceptance.json'), { ...final, installSmoke: { passed: true, runId: 'old' } });
  write(join(root, 'artifacts/installer-latest.json'), delivery);
  assert.throws(finish);
  assert(existsSync(stage));
  write(join(output, 'acceptance.json'), final);
  finish();
  const archived = file => JSON.parse(readFileSync(file));
  assert.equal(archived(join(evidence, 'desktop/desktop-acceptance.json')).exe, receipt.acceptedProgram);
  const icons = archived(delivery.checks.shortcutIcons.result);
  assert.equal(icons.run, evidence);
  assert(!JSON.stringify(icons).includes('installer-stage'));
  assert.equal(icons.applied.changed.length, 1);
  assert(!existsSync(stage));
  assert(existsSync(delivery.checks.shortcutIcons.result));
  assert(existsSync(join(delivery.checks.installSmoke.evidence, 'desktop-acceptance.json')));
  assert.equal(readFileSync(join(evidence, 'desktop/shot.png'), 'utf8'), 'image');
  assert.equal(readFileSync(old, 'utf8'), 'old');
  assert.equal(readFileSync(delivery.installer, 'utf8'), 'new');
});

test('reject failed checks, modified installer or missing rollback input', t => {
  const { receipt, installer, old, stage, archive } = setup(t);
  receipt.validation = 'pending';
  assert.throws(archive);
  receipt.validation = 'passed';
  writeFileSync(installer, 'tampered');
  assert.throws(archive);
  writeFileSync(installer, 'new');
  writeFileSync(old, 'changed');
  assert.throws(archive);
  assert(existsSync(stage));
});

test('never clean a redirected or replaced stage', t => {
  const { stage, output, archive } = setup(t);
  symlinkSync(output, join(stage, 'escape'), 'junction');
  assert.throws(archive, /Link/);
  renameSync(stage, stage + '-saved');
  mkdirSync(stage);
  assert.throws(archive);
  assert(existsSync(output) && existsSync(stage));
});

test('a failed retry invalidates a successful smoke check even for the same installer', t => {
  const { root, receipt, stage, archive } = setup(t);
  const smoke = receipt.checks.installSmoke;
  verifySmoke(root, receipt, smoke);
  beginSmoke(root, receipt);
  assert.throws(() => verifySmoke(root, receipt, smoke), /Stale installer/);
  assert.throws(archive, /Stale installer/);
  assert(existsSync(stage));
});

test('reject a desktop report copied into the current attempt', t => {
  const { receipt, archive } = setup(t);
  const file = join(receipt.checks.installSmoke.evidence, 'desktop-acceptance.json');
  write(file, { ...JSON.parse(readFileSync(file)), runId: 'previous' });
  assert.throws(archive, /Stale desktop/);
});

test('refuse a retained archive redirected back into staging', t => {
  const { receipt, stage, archive } = setup(t);
  const original = receipt.checks.installSmoke.evidence;
  const { evidence, finish } = archive();
  const desktop = join(evidence, 'desktop');
  renameSync(desktop, desktop + '-saved');
  symlinkSync(original, desktop, 'junction');
  assert.throws(finish, /Link/);
  assert(existsSync(stage));
});
