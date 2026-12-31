import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview, runnerImport } from 'vite';

const capture = process.argv.includes('--screenshots');
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 0, open: false },
});
const baseURL = 'http://127.0.0.1:' + server.httpServer.address().port;
const browser = await chromium.launch({ channel: 'chrome', downloadsPath: 'refactor.local/downloads' });
const errors = [];
const layoutErrors = [];

async function checkLayout(page, name) {
  await page.evaluate(() => document.fonts.ready);
  const issues = await page.evaluate(() => {
    const overflows = [...document.querySelectorAll('main section, main .metric, nav, .row, .panel-head')]
      .filter(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
      .map(el => [el.className, el.textContent.slice(0, 32), el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight]);
    if (document.documentElement.scrollWidth > innerWidth + 1) overflows.push(['页面超宽']);
    if (document.querySelector('main h1')?.textContent === '页面加载失败') overflows.push(['页面加载失败']);
    return overflows;
  });
  if (issues.length) layoutErrors.push([name, issues]);
  if (capture) await page.screenshot({ path: 'refactor.local/' + name + '.png', animations: 'disabled' });
}

async function checkRecords(page) {
  const { module: { newDevice, exportRecord, readExport } } = await runnerImport('./src/battery/records.ts', { configFile: false });
  const button = name => page.getByRole('button', { name, exact: true });
  const serial = '123456';
  const data = newDevice(21500);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button('从文件添加设备记录').click()]);
  await chooser.setFiles({
    name: 'W96P-' + serial + '.json', mimeType: 'application/json', buffer: Buffer.from(exportRecord(serial, data)),
  });
  const efficiency = page.getByLabel('充电效率');
  assert.equal(await efficiency.inputValue(), String(data.chargeEfficiency));
  await efficiency.fill('0.87');
  await button('保存').click();
  await page.getByRole('status').filter({ hasText: '已保存充电效率' }).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), button('导出').click()]);
  assert.equal(download.suggestedFilename(), 'W96P-' + serial + '.json');
  const stream = await download.createReadStream();
  const exported = readExport(Buffer.concat(await stream.toArray()).toString('utf8'));
  await download.delete();
  assert.deepEqual(exported, { serial, data: { ...data, chargeEfficiency: 0.87 } });
  page.once('dialog', dialog => dialog.accept());
  await button('重置').click();
  await button('恢复').waitFor();
  assert.equal(await efficiency.count(), 0);
  page.once('dialog', dialog => dialog.accept());
  await button('恢复').click();
  await page.getByRole('status').filter({ hasText: '已恢复备份' }).waitFor();
  await page.reload();
  assert.equal(await efficiency.inputValue(), '0.87');
  await checkLayout(page, 'desktop-records');
}

async function editLayout(page) {
  const tile = page.locator('.metric').filter({ has: page.getByText('档位', { exact: true }) });
  const position = () => tile.evaluate(node => {
    const box = node.getBoundingClientRect();
    const grid = node.parentElement.getBoundingClientRect();
    return [box.x - grid.x, box.y - grid.y, box.width, box.height];
  });
  const drag = async (handle, dx, dy) => {
    await handle.scrollIntoViewIfNeeded();
    const box = await handle.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 12 });
    await page.mouse.up();
  };
  const initial = await position();
  await drag(tile, initial[2] + 12, 0);
  const moved = await position();
  assert(moved[0] > initial[0], '拖动指标后横坐标应增大');
  await drag(tile.locator('.react-resizable-handle'), -90, 0);
  const resized = await position();
  assert(resized[2] < moved[2], '调整大小后卡片宽度应减小');
  await page.reload();
  await tile.waitFor();
  assert.deepEqual(await position(), resized, '刷新后保留调整过的布局');
}

async function open(context, path) {
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (['error', 'warning'].includes(message.type())) errors.push(message.text());
  });
  await page.goto(path);
  return page;
}

try {
  const context = await browser.newContext({
    baseURL, locale: 'zh-CN', viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce',
  });
  const page = await open(context, '/');
  const link = name => page.getByRole('link', { name, exact: true });
  const button = name => page.getByRole('button', { name, exact: true });
  const go = async (name, heading) => {
    await link(name).click();
    await page.getByRole('heading', { name: heading, exact: true }).first().waitFor();
  };
  await button('连接设备').waitFor();
  assert.equal(await button('连接设备').count(), 1);
  assert.equal(await page.locator('nav a').count(), 4);
  await checkLayout(page, 'desktop-home');
  await go('自然风', '风速曲线');
  await checkLayout(page, 'desktop-wind');
  await button('安静').click();
  await button('文本').click();
  const text = page.getByRole('textbox');
  const quiet = await text.inputValue();
  assert.equal(quiet.trim().split(/\s+/).length, 128);
  await text.fill('23 47 81');
  await page.getByText('需要 128 个风速值', { exact: false }).waitFor();
  await go('设置', '偏好设置');
  await checkLayout(page, 'desktop-settings');
  await button('深色').click();
  await page.locator('html[data-theme=dark]').waitFor();
  await checkLayout(page, 'desktop-dark');
  await go('蓝牙诊断', '操作统计');
  await checkLayout(page, 'desktop-debug');
  await go('电源', '查看设备电源状态');
  await checkLayout(page, 'desktop-power');
  await go('电池学习记录', '暂无设备记录');
  await checkRecords(page);
  await go('自然风', '风速曲线');
  assert.equal(await text.inputValue(), '23 47 81');
  await text.fill(quiet);
  await button('画布').click();
  const canvas = page.locator('canvas');
  const box = await canvas.boundingBox();
  assert(box);
  await page.mouse.move(box.x + 3, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 4, box.y + box.height - 5, { steps: 8 });
  await page.mouse.up();
  await button('文本').click();
  const values = (await text.inputValue()).split(/\s+/).map(Number);
  assert.equal(values.length, 128);
  assert(values[5] > 85 && values[123] < 12);
  await button('画布').click();
  await page.locator('summary').getByText('信号发生器').or(page.getByText('信号发生器', { exact: true })).first().click();
  await page.getByRole('switch', { name: '启用包络' }).click();
  await button('载入编辑器').click();
  await button('文本').click();
  const generated = await text.inputValue();
  assert(generated.split(' ').every(v => Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 100));
  await button('画布').click();
  await checkLayout(page, 'desktop-generator');
  await go('设置', '偏好设置');
  await button('浅色').click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active);
  const resources = await page.evaluate(async () => {
    const items = await Promise.all((await caches.keys()).map(async name => (await caches.open(name)).keys()));
    return items.flat().map(request => new URL(request.url).pathname);
  });
  assert(resources.includes('/index.html'));
  assert.equal(new Set(resources).size, resources.length);
  assert.equal(resources.filter(path => path.endsWith('.png')).length, 4);
  assert(!resources.some(path => path.endsWith('.woff2')));
  console.log('Chrome 离线缓存资源', resources.length);
  await context.setOffline(true);
  await page.goto('/nature-wind');
  await button('文本').click();
  assert.equal(await text.inputValue(), generated);
  await button('画布').click();
  for (const [path, destination, label] of [
    ['/easy', '/', '连接你的风扇'], ['/fan', '/?view=more', '连接你的风扇'],
    ['/dashboard', '/?view=monitor', '编辑监控'], ['/history', '/?view=monitor', '编辑监控'],
  ]) {
    await page.goto(path);
    await page.getByText(label, { exact: true }).waitFor();
    assert.equal(page.url(), baseURL + destination);
  }
  await page.locator('.metric').first().waitFor();
  await checkLayout(page, 'desktop-monitor');
  await button('编辑监控').click();
  await page.getByRole('checkbox', { name: '电机电流', exact: true }).check();
  await button('电机电流切换为仪表').click();
  await button('完成编辑').click();
  await page.reload();
  await button('编辑监控').click();
  await button('电机电流切换为数字').waitFor();
  assert.equal(await page.locator('.metric').count(), 7);
  await checkLayout(page, 'desktop-edit');
  await editLayout(page);
  for (const [width, height] of [[375, 812], [320, 640]]) {
    await page.setViewportSize({ width, height });
    await go('控制', '连接你的风扇');
    await checkLayout(page, width + '-home');
    await go('自然风', '风速曲线');
    await page.getByText('信号发生器', { exact: true }).click();
    await checkLayout(page, width + '-wind');
    await go('设置', '偏好设置');
    await checkLayout(page, width + '-settings');
    await go('固件信息', '当前设备');
    assert(await button('暂不可用').isDisabled());
    await go('电源', '查看设备电源状态');
    await checkLayout(page, width + '-power');
    await go('电池学习记录', '记录管理');
    await checkLayout(page, width + '-records');
    await go('返回电源', '查看设备电源状态');
    await go('电源寄存器', '寄存器读数');
    await checkLayout(page, width + '-registers');
    await page.goto('/?view=monitor');
    await button('编辑监控').click();
    await page.locator('.metric').first().waitFor();
    const edges = await page.locator('.react-grid-layout').evaluate(grid => [
      grid.getBoundingClientRect().right, grid.children[1].getBoundingClientRect().right,
    ]);
    assert.equal(edges[0], edges[1], '两列指标应填满可用宽度');
    await checkLayout(page, width + '-monitor');
  }
  console.log('离线重开、草稿、波形、旧地址、监控偏好和移动导航检查完成');
  assert.deepEqual(layoutErrors, []);
  assert.deepEqual(errors, []);
} finally {
  console.log({ errors, layoutErrors });
  await browser.close();
  await server.close();
}
