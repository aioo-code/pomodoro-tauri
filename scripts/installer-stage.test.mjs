import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { archiveChecks, createStage } from './installer-stage.mjs';

const digest = text => createHash('sha256').update(text).digest('hex');
const write = (file, data) => writeFileSync(file, JSON.stringify(data));

function setup(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'installer-check-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const version = '0.0.1';
  const { stage, target, output, owner } = createStage(root, version);
  const desktop = join(stage, 'desktop');
  const result = join(stage, 'icons.json');
  mkdirSync(desktop);
  write(join(desktop, 'desktop-acceptance.json'), { result: 'passed' });
  writeFileSync(join(desktop, 'shot.png'), 'image');
  write(result, { passed: true });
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
      installSmoke: { passed: true, version, sha256, evidence: desktop },
    } };
  write(join(root, 'tmp/installer-current.json'), receipt);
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
  write(join(output, 'acceptance.json'), { passed: true, run: evidence, sha256: receipt.sha256 });
  write(join(root, 'artifacts/installer-latest.json'), delivery);
  finish();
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
