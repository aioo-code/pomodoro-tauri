import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync,
  readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';

const read = file => JSON.parse(readFileSync(file, 'utf8'));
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

// Called only after uninstall, desktop, update and previous-version checks have all passed.
export function archiveChecks(root, receipt, oldExe, previousHash) {
  validate(root, receipt);
  const { stage, checks, installer } = receipt;
  const { installSmoke, shortcutIcons } = checks;
  assert.equal(receipt.validation, 'passed');
  assert(installSmoke.passed && installSmoke.sha256 === receipt.sha256 && installSmoke.version === receipt.version);
  assert(shortcutIcons.passed && read(shortcutIcons.result).passed);
  assert.equal(hash(oldExe), previousHash);
  for (const file of [oldExe, receipt.acceptedProgram]) {
    assert(!realpathSync.native(file).startsWith(stage + sep), 'Rollback input inside installer stage');
  }
  checkTree(stage);
  const desktop = installSmoke.evidence;
  assert(resolve(desktop).startsWith(stage + sep) && resolve(shortcutIcons.result).startsWith(stage + sep));
  assert.equal(read(join(desktop, 'desktop-acceptance.json')).result, 'passed');
  const evidence = mkdtempSync(join(dirname(installer), 'acceptance-'));
  const gui = join(evidence, 'desktop');
  mkdirSync(gui);
  const copies = [];
  function save(file, dest) {
    assert(lstatSync(file).isFile());
    copyFileSync(file, dest, constants.COPYFILE_EXCL);
    copies.push([dest, hash(file)]);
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
    assert.equal(hash(oldExe), previousHash);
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
    assert(report.passed && report.run === evidence && report.sha256 === receipt.sha256);
    assert.equal(read(join(root, 'artifacts/installer-latest.json')).sha256, receipt.sha256);
    checkTree(stage);
    writeFileSync(join(root, 'tmp/installer-current.json'), JSON.stringify(delivery, null, 2));
    assert.deepEqual(read(join(root, 'tmp/installer-current.json')), delivery);
    assert.equal(id(stage), receipt.owner.stage);
    rmSync(stage, { recursive: true, maxRetries: 4, retryDelay: 200 });
    assert(!existsSync(stage), 'Installer stage remains');
  } };
}
