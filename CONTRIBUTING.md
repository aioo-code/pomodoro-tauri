# Contributing

Use Windows and the prerequisites in the [README](README.md). Run `npm ci`, `npm run check`, and `npm test` before opening a pull request. For changes to desktop behavior, record the Windows version, display scale, and the steps you verified.

Describe the intended behavior and include screenshots for visible changes. Use test settings and sample data. Keep local paths, settings, logs, and generated binaries out of changes.

### Installer checks

Run one installer acceptance flow at a time per checkout. Build with `node scripts/build-installer.mjs` from an accepted delivery and a fresh version. Read `stage` from `tmp/installer-current.json` and extract the setup payload into its `extracted` subdirectory. Run `node scripts/installer-install-smoke.mjs` before `node scripts/installer-acceptance.mjs`. Keep the previous accepted installer receipt and executable outside staging.

After acceptance, look in `artifacts/installers/<version>/acceptance.json` for the archived reports. Only the current verified stage is removed. If verification fails, keep the printed staging directory for diagnosis. Each new smoke run invalidates earlier results, including retries on identical installers. Keep legacy receipts for rollback only. They cannot authorize a new acceptance or stage removal. The archived desktop report points to the verified program that survives uninstall.

Keep provenance and license text with any vendored source, fonts, or other assets you add. Original contributions are made under the [project MIT license](LICENSE).
