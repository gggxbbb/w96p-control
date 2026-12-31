import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { chromium } from 'playwright';

const source = process.argv[2];
if (!source || resolve(source) === resolve('dist')) {
  throw new Error('请提供上一次生产构建的目录，例如 pnpm test:upgrade previous.local');
}
for (const dir of [source, 'dist']) {
  await access(resolve(dir, 'index.html'));
  await access(resolve(dir, 'sw.js'));
}

const launch = (dir, port) => preview({
  configFile: false, build: { outDir: resolve(dir) },
  preview: { host: '127.0.0.1', strictPort: true, port, open: false },
});
let server = await launch(source, 0);
const port = server.httpServer.address().port;
const url = 'http://127.0.0.1:' + port;
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ locale: 'zh-CN', baseURL: url });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
page.setDefaultTimeout(8000);
const link = name => page.getByRole('link', { name, exact: true });
const button = name => page.getByRole('button', { name, exact: true });
const buildTime = () => page.locator('.row').filter({ hasText: '构建时间' }).locator('span').innerText();
try {
  await page.goto('/settings');
  await page.evaluate(() => navigator.serviceWorker.ready.then(reg => !!reg.active));
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const before = await buildTime();
  await page.getByLabel('轮询间隔').selectOption('2000');
  await link('自然风').click();
  await button('文本').click();
  await page.getByRole('textbox').fill('10 35 70 100');
  await link('设置').click();
  await button('检查更新').waitFor();
  await server.close();
  server = await launch('dist', port);
  await button('检查更新').click();
  const apply = button('更新并重新加载');
  await apply.waitFor();
  assert(await apply.isDisabled());
  assert.equal(await buildTime(), before);
  await link('查看草稿').click();
  assert.equal(await page.getByRole('textbox').inputValue(), '10 35 70 100');
  page.once('dialog', dialog => dialog.accept());
  await button('舍弃草稿').click();
  await page.getByRole('link', { name: /^设置/ }).click();
  await apply.waitFor();
  assert(await apply.isEnabled());
  await Promise.all([page.waitForEvent('load'), apply.click()]);
  await page.getByText('离线资源已就绪').waitFor();
  const after = await buildTime();
  assert.notEqual(before, after);
  assert.equal(await page.getByLabel('轮询间隔').inputValue(), '2000');
  await context.setOffline(true);
  await page.reload();
  assert.equal(await buildTime(), after);
  const offline = await page.evaluate(async () => {
    const icon = document.querySelector('link[rel="icon"]').href;
    const response = await fetch(icon);
    const entries = await Promise.all((await caches.keys()).map(async name => (await caches.open(name)).keys()));
    return {
      icon: new URL(icon).pathname,
      mime: response.headers.get('content-type'),
      paths: entries.flat().map(request => new URL(request.url).pathname),
    };
  });
  assert.equal(offline.icon, '/icon.svg');
  assert.match(offline.mime, /^image\/svg\+xml/);
  assert(offline.paths.includes(offline.icon));
  assert(!offline.paths.includes('/favicon.svg'));
  assert.equal(new Set(offline.paths).size, offline.paths.length);
  await link('自然风').click();
  assert.equal(await page.getByRole('textbox').inputValue().then(v => v.trim().split(/\s+/).length), 128);
  assert.deepEqual(errors, []);
  console.log({ before, after, cached: offline.paths.length, icon: offline.icon, poll: 2000 });
} catch (error) {
  console.log(errors, await page.locator('body').innerText());
  throw error;
} finally {
  await browser.close();
  await server.close();
}
