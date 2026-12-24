import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync,
  readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';

const read = file => {
  assert(lstatSync(file).isFile(), 'Expected a regular receipt: ' + file);
  return JSON.parse(readFileSync(file, 'utf8'));
};
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const id = dir => {
  const stat = lstatSync(dir, { bigint: true });
  assert(stat.isDirectory() && stat.ino && realpathSync.native(dir) === dir, 'Redirected directory: ' + dir);
  return [stat.dev, stat.ino, stat.birthtimeNs].join('-');
};

function checkTree(dir) {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, item.name);
    assert(!item.isSymbolicLink(), 'Link in installer stage: ' + file);
    if (item.isDirectory()) checkTree(file);
    else assert(item.isFile(), 'Unexpected stage entry: ' + file);
  }
}

export function createStage(root, version) {
  assert(/^[0-9][0-9A-Za-z.+-]*$/.test(version));
  const base = join(root, 'tmp/installer-stage');
  const releases = join(root, 'artifacts/installers');
  for (const dir of [base, releases]) {
    mkdirSync(dir, { recursive: true });
    id(dir);
  }
  const output = join(releases, version);
  mkdirSync(output); // Never replace a previous release, even on a retry.
  const stage = mkdtempSync(join(base, version + '-'));
  const owner = { stage: id(stage), output: id(output) };
  writeFileSync(join(stage, 'owner.json'), JSON.stringify(owner), { flag: 'wx' });
  return { output, stage, target: join(stage, 'target'), owner };
}

function validate(root, receipt) {
  const { stage, version, installer, owner } = receipt;
  assert(/^[0-9][0-9A-Za-z.+-]*$/.test(version));
  assert.equal(dirname(stage), join(root, 'tmp/installer-stage'));
  assert(basename(stage).startsWith(version + '-') && basename(stage).length === version.length + 7);
  assert.equal(receipt.target, join(stage, 'target'));
  assert.equal(installer, join(root, 'artifacts/installers', version, 'pomodoro-tauri-' + version + '-windows-x64-setup.exe'));
  assert.deepEqual(owner, { stage: id(stage), output: id(dirname(installer)) });
  assert.deepEqual(read(join(stage, 'owner.json')), owner);
  assert.deepEqual(read(join(root, 'tmp/installer-current.json')).owner, owner);
  assert.equal(hash(installer), receipt.sha256);
  assert.equal(hash(receipt.acceptedProgram), receipt.programSha256);
}

// A failed retry must invalidate the previous success, even for the same bytes.
export function beginSmoke(root, receipt) {
  validate(root, receipt);
  const runId = randomUUID();
  const marker = join(receipt.stage, 'smoke-attempt.json');
  const pending = marker + '.' + runId;
  writeFileSync(pending, JSON.stringify({ runId, owner: receipt.owner }), { flag: 'wx' });
  renameSync(pending, marker);
  const base = join(receipt.stage, 'install-smoke');
  mkdirSync(base, { recursive: true });
  id(base);
  const run = join(base, runId);
  mkdirSync(run);
  return { runId, run };
}

export function verifySmoke(root, receipt, smoke) {
  validate(root, receipt);
  const { stage, owner, version, sha256, programSha256 } = receipt;
  const { runId } = smoke;
  assert.match(runId, /^[a-f0-9-]{36}$/);
  assert.deepEqual(read(join(stage, 'smoke-attempt.json')), { runId, owner }, 'Stale installer smoke attempt');
  assert.equal(smoke.passed, true);
  assert.equal(smoke.version, version);
  assert.equal(smoke.sha256, sha256);
  assert.equal(smoke.programSha256, programSha256);
  const desktop = join(stage, 'install-smoke', runId, 'desktop');
  assert.equal(smoke.evidence, desktop);
  id(desktop);
  assert.deepEqual(read(join(desktop, 'desktop-attempt.json')), { runId, sha256: programSha256 });
  const report = read(join(desktop, 'desktop-acceptance.json'));
  assert.equal(report.runId, runId, 'Stale desktop receipt');
  assert.equal(report.sha256, programSha256);
  assert.equal(report.result, 'passed');
  assert.deepEqual(report.pageErrors, []);
}

// Called only after uninstall, desktop, update and previous-version checks have all passed.
export function archiveChecks(root, receipt, oldExe, previousHash) {
  validate(root, receipt);
  const { stage, checks, installer } = receipt;
  const { installSmoke, shortcutIcons } = checks;
  assert.equal(receipt.validation, 'passed');
  verifySmoke(root, receipt, installSmoke);
  assert.equal(shortcutIcons.passed, true);
  assert.equal(hash(oldExe), previousHash);
  for (const file of [oldExe, receipt.acceptedProgram]) {
    assert(!realpathSync.native(file).startsWith(stage + sep), 'Rollback input inside installer stage');
  }
  checkTree(stage);
  const desktop = installSmoke.evidence;
  assert(resolve(desktop).startsWith(stage + sep) && resolve(shortcutIcons.result).startsWith(stage + sep));
  const iconReport = read(shortcutIcons.result);
  assert.equal(iconReport.passed, true);
  assert.equal(iconReport.version, receipt.version);
  assert.equal(iconReport.programSha256, receipt.programSha256);
  assert.equal(iconReport.run, dirname(shortcutIcons.result));
  const evidence = mkdtempSync(join(dirname(installer), 'acceptance-'));
  const gui = join(evidence, 'desktop');
  mkdirSync(gui);
  const evidenceId = id(evidence);
  const copies = [];
  function save(file, dest) {
    assert(lstatSync(file).isFile());
    if (/\.json$/i.test(file)) {
      const report = read(file);
      if (basename(file) === 'desktop-acceptance.json') {
        // The installed copy was uninstalled. Point to the identical retained binary.
        report.exe = receipt.acceptedProgram;
        report.testedInstalledCopy = true;
      }
      if (file === shortcutIcons.result) {
        report.run = evidence;
        // Keep the recorded command arguments, but mark historical paths as fixture data.
        for (const field of ['applied', 'again', 'skipped']) {
          if (report[field]) report[field] = JSON.parse(JSON.stringify(report[field], (_, value) =>
            typeof value === 'string' ? value.replaceAll(iconReport.run, '<fixture>') : value));
        }
      }
      const text = JSON.stringify(report, null, 2);
      assert(!text.toLowerCase().includes(basename(stage).toLowerCase()), 'Archived report references staging');
      writeFileSync(dest, text, { flag: 'wx' });
      assert.deepEqual(read(dest), report);
    } else {
      copyFileSync(file, dest, constants.COPYFILE_EXCL);
      assert.equal(hash(dest), hash(file));
    }
    copies.push([dest, hash(dest)]);
  }
  for (const name of readdirSync(desktop)) {
    if (/\.(png|json|txt)$/i.test(name) && name !== 'ui-preferences.json') {
      save(join(desktop, name), join(gui, name));
    }
  }
  const icons = join(evidence, 'shortcut-icons.json');
  save(shortcutIcons.result, icons);
  const verify = () => {
    validate(root, receipt);
    assert.deepEqual(read(join(stage, 'smoke-attempt.json')), { runId: installSmoke.runId, owner: receipt.owner });
    assert.equal(hash(oldExe), previousHash);
    assert.equal(id(evidence), evidenceId);
    checkTree(dirname(installer));
    for (const [dest, digest] of copies) assert.equal(hash(dest), digest);
  };
  verify();
  installSmoke.evidence = gui;
  shortcutIcons.result = icons;
  const { stage: _stage, target: _target, owner: _owner, ...delivery } = receipt;
  return { delivery, evidence, finish() {
    const output = dirname(installer);
    verify();
    assert.deepEqual(read(join(output, 'installer.json')), delivery);
    assert.deepEqual(read(join(output, 'install-smoke.json')), installSmoke);
    const report = read(join(output, 'acceptance.json'));
    assert.equal(report.passed, true);
    assert.equal(report.run, evidence);
    assert.equal(report.sha256, receipt.sha256);
    assert.equal(report.version, receipt.version);
    for (const [key, value] of Object.entries(checks)) assert.deepEqual(report[key], value);
    const latest = read(join(root, 'artifacts/installer-latest.json'));
    for (const key of ['version', 'installer', 'sha256', 'bytes', 'validation']) {
      assert.deepEqual(latest[key], receipt[key]);
    }
    checkTree(stage);
    writeFileSync(join(root, 'tmp/installer-current.json'), JSON.stringify(delivery, null, 2));
    assert.deepEqual(read(join(root, 'tmp/installer-current.json')), delivery);
    assert.equal(id(stage), receipt.owner.stage);
    rmSync(stage, { recursive: true, maxRetries: 4, retryDelay: 200 });
    assert(!existsSync(stage), 'Installer stage remains');
  } };
}
