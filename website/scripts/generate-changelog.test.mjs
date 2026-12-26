import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';

test('changelog discovery stops at component roots', async (t) => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'changelog-'));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  const scripts = path.join(root, 'website/scripts');
  await fs.mkdir(scripts, {recursive: true});
  for (const file of ['generate-changelog.mjs', 'lib.mjs']) {
    await fs.copyFile(new URL(file, import.meta.url), path.join(scripts, file));
  }
  for (const source of [
    'CHANGELOG.md', 'CHANGELOG_zh.md',
    'src/tool/CHANGELOG.md', 'src/tool/target/debug/CHANGELOG.md',
    'distribution/cli/CHANGELOG.md', 'distribution/cli/CHANGELOG_zh.md',
    'src/other/README.md',
  ]) {
    const file = path.join(root, source);
    await fs.mkdir(path.dirname(file), {recursive: true});
    await fs.writeFile(file, source);
  }

  // Filtering after a recursive walk produces the same JSON, so track reads too.
  const readdir = t.mock.method(fs, 'readdir');
  syncBuiltinESMExports();
  try {
    await import(pathToFileURL(path.join(scripts, 'generate-changelog.mjs')));
  } finally {
    readdir.mock.restore();
    syncBuiltinESMExports();
  }
  for (const {arguments: [dir, options]} of readdir.mock.calls) {
    const relative = path.relative(root, dir);
    assert.ok(!options?.recursive, relative);
    assert.ok(relative.split(path.sep).length <= 2, relative);
  }

  async function sources(locale) {
    const file = path.join(root, 'website/.generated/data', `changelog-${locale}.json`);
    const entries = JSON.parse(await fs.readFile(file, 'utf8'));
    return entries.map(({source, language}) => [source, language]);
  }
  assert.deepEqual(await sources('en'), [
    ['CHANGELOG.md', 'en'],
    ['distribution/cli/CHANGELOG.md', 'en'],
    ['src/tool/CHANGELOG.md', 'en'],
  ]);
  assert.deepEqual(await sources('zh'), [
    ['CHANGELOG_zh.md', 'zh'],
    ['distribution/cli/CHANGELOG_zh.md', 'zh'],
    ['src/tool/CHANGELOG.md', 'en'],
  ]);
});
