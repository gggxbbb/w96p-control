import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [target, directory = 'packages.local'] = process.argv.slice(2);
assert.ok(target === 'sdk' || target === 'cli');
const manifest = path => JSON.parse(readFileSync(resolve(path, 'package.json'), 'utf8'));
const source = manifest('packages/' + target);
const cwd = resolve(directory, target);
const root = resolve(cwd, 'node_modules', source.name);
const installed = manifest(root);
assert.equal(installed.name, source.name);
assert.equal(installed.version, source.version);
if (process.env.RELEASE_VERSION !== undefined) assert.equal(installed.version, process.env.RELEASE_VERSION);

// 同一版本可以多次在本地打包，核对安装目录中的文件和本次构建产物。
const built = resolve('packages', target, 'dist');
const unpacked = resolve(root, 'dist');
const files = readdirSync(built, { recursive: true, withFileTypes: true }).filter(file => file.isFile());
for (const file of files) {
  const path = resolve(file.parentPath, file.name);
  const installedPath = resolve(unpacked, relative(built, path));
  assert.ok(readFileSync(path).equals(readFileSync(installedPath)), installedPath + ' 与构建产物不一致');
}

if (target === 'sdk') {
  const entry = execFileSync(process.execPath, [
    '--input-type=module', '-e', 'console.log(import.meta.resolve("@gggxbbb/w96p-ble-sdk"))',
  ], { cwd, encoding: 'utf8' }).trim();
  assert.equal(realpathSync(fileURLToPath(entry)), realpathSync(resolve(root, 'dist/index.js')));
  const sdk = await import(entry);
  assert.equal(sdk.getFeatures('1.8').has('bleSn'), true);
  assert.equal(sdk.CURVE_LENGTH, 128);
  assert.deepEqual(new sdk.DeviceSession().snapshot, {});
  assert.equal(installed.exports['.'].types, installed.types);
  execFileSync(process.execPath, [
    resolve('node_modules/typescript/bin/tsc'), '--ignoreConfig', '--strict', '--noEmit',
    '--target', 'es2024', '--module', 'nodenext', resolve(root, installed.types),
  ], { cwd, stdio: 'inherit' });
} else {
  assert.ok(existsSync(resolve(cwd, 'node_modules/.bin/w96p-cli')));
  assert.ok(!installed.dependencies['@gggxbbb/w96p-ble-sdk']);
  execFileSync(process.execPath, [
    resolve('node_modules/vitest/vitest.mjs'), 'run', 'src/mcp/server.test.ts',
  ], {
    cwd: 'packages/cli', stdio: 'inherit',
    env: { ...process.env, W96P_CLI_BIN: resolve(root, installed.bin['w96p-cli']) },
  });
}
console.log(installed.name + '@' + installed.version + ' 安装验证通过');
