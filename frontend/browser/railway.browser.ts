import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';

const player = { uuid: 'sample', name: '旅客' };
const names = ['北站', '西站', '东站', '南站'];
const features = names.map((name, i) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [i * 160, i * 80] },
  properties: { id: name, type: 'station', name, world: 'world1', lineIds: ['L'], systemIds: ['S'] },
}));
const legs = names.slice(1).map((end, i) => ({
  stations: [names[i], end],
  nodeIds: [names[i], end],
  lineIdSequence: ['L'],
  stationSteps: [{ stationName: names[i] }, { stationName: end }],
  estimatedFare: 1,
  distance: 1,
  segments: [],
}));

async function setup(page: Page, config = {}) {
  const errors: string[] = [];
  const orders: unknown[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const data: Record<string, unknown> = {
    config,
    meta: { online: true },
    stations: { aliases: { 南站: 'South', 东站: 'East Interchange', 西站: 'West Interchange' }, groups: {} },
    systems: [{ id: 'S', name: '铁路' }],
    lines: [{ id: 'L', name: '一号线', color: '#1c85ed', systemId: 'S', stations: names }],
    geojson: {
      type: 'FeatureCollection',
      features: [
        ...features,
        ...legs.map((leg, i) => ({
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [features[i].geometry.coordinates, features[i + 1].geometry.coordinates],
          },
          properties: {
            id: String(i),
            lineId: 'L',
            world: 'world1',
            from: leg.nodeIds[0],
            to: leg.nodeIds[1],
            distance: 1,
          },
        })),
        { ...features[0], properties: { ...features[0].properties, id: 'other', world: 'world2' } },
      ],
    },
    'auth/me': player,
    'me/profile': { player, systems: [], permissions: ['station.alias', 'station.group'], pluginOnline: true },
    'me/station-aliases/': {
      stations: names,
      aliases: { 南站: 'South', 北站: 'North', 旧城中央换乘总站: 'OldTownCentralInterchangeStation' },
    },
    'me/station-groups/': {
      stations: names,
      groups: { 南北: ['南站', '北站'], 东西城际铁路换乘枢纽: ['东站', '西站', '旧城中央换乘总站'] },
    },
    'me/overview': {
      stats: {
        rideCount: 1,
        totalKm: 1,
        ticketSpent: 1,
        cardChargeAmount: 0,
        cardRideSpent: 0,
        ticketCount: 1,
        cardChargeCount: 0,
        cardRideCount: 0,
        visitedStations: 2,
        topStations: [],
        favoriteLines: [],
        dailyRides: [{ day: 1700000000000, value: 1 }],
      },
      systems: [],
    },
    'route/query': [
      {
        ...legs[0],
        kind: 'through',
        journey: { legs, transferStations: ['西站', '东站'] },
        estimatedFare: 3,
        distance: 3,
      },
    ],
  };
  await page.routeWebSocket('**/realtime', (ws) => ws.send(JSON.stringify({ type: 'snapshot', data: [] })));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'rail.test') return route.abort();
    if (url.pathname.startsWith('/api/v1/')) {
      const key = url.pathname.slice(8);
      if (key === 'purchase') {
        orders.push(route.request().postDataJSON());
        return route.fulfill({
          json: orders.length === 1 ? { success: true, price: 1 } : { success: false, reason: 'insufficient-funds' },
        });
      }
      return route.fulfill({ json: data[key] ?? {} });
    }
    const file = url.pathname.startsWith('/assets/') || url.pathname === '/favicon.png' ? url.pathname.slice(1) : 'index.html';
    return route.fulfill({ path: resolve(process.env.RAIL_DIST ?? 'dist', file) });
  });
  return { errors, orders };
}

async function capture(page: Page, name: string) {
  await page.screenshot({ animations: 'disabled', path: test.info().outputPath(name + '.png') });
}

test('顶栏切换客流热力、按世界刷新并恢复普通地图', async ({ page }) => {
  const { errors } = await setup(page);
  const requests: string[] = [];
  await page.route('**/api/v1/lines', route => route.fulfill({ json: ['L', 'H'].map(id => ({
    id, name: id === 'H' ? '热门线' : '一号线', color: '#1c85ed', systemId: 'S', stations: names,
  })) }));
  await page.route('**/api/v1/geojson', async route => {
    // Use the same ordered public features as the heat response below.
    await route.fulfill({ headers: { 'X-Geo-Version': 'snapshot' }, json: {
      type: 'FeatureCollection', features: [
        ...features,
        ...legs.map((leg, i) => ({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: [features[i].geometry.coordinates, features[i+1].geometry.coordinates] },
          properties: { id: String(i), lineId: i === 2 ? 'H' : 'L', from: leg.nodeIds[0], to: leg.nodeIds[1], world: 'world1', layer: 0 },
        })),
        { ...features[0], properties: { ...features[0].properties, world: 'world2' } },
      ],
    } });
  });
  await page.route('**/api/v1/heatmap?*', async route => {
    const world = new URL(route.request().url()).searchParams.get('world');
    requests.push(world!);
    if (requests.length === 1) return route.fulfill({status: 503});
    const hot = world === 'world1';
    await route.fulfill({ json: { world, geoVersion: 'snapshot', days: hot ? 0 : 7, start: 0,
      end: Date.now(), rides: 113, max: hot ? 113 : 0,
      segments: hot ? [5, 20, 113].map((count, i) => ({ features: [features.length + i], count })) : [] } });
  });
  await page.goto('http://rail.test/');
  const toggle = page.getByRole('switch', {name: '热力图'});
  await expect(toggle).not.toBeChecked();
  expect(requests).toHaveLength(0);
  await toggle.click();
  await page.getByRole('button', {name: '重试'}).click();
  await expect(page.getByLabel('客流热力图例')).toContainText('全部历史');
  const ticks = page.locator('.heat-tick span');
  await expect(ticks).toHaveText(['5', '20', '113 人次']);
  // The fixture's middle segment crosses the map center; the next one lies southeast.
  const canvas = page.locator('.maplibregl-canvas');
  const box = (await canvas.boundingBox())!;
  const center = { x: box.width / 2, y: box.height / 2 };
  const popup = page.locator('.maplibregl-popup');
  await expect(async () => {
    await canvas.click({ position: center });
    await expect(popup).toContainText('区段合计：20 人次', { timeout: 500 });
  }).toPass({ timeout: 8000 });
  await canvas.click({ position: { x: center.x + 320, y: center.y + 160 } });
  await expect(popup).toContainText('区段合计：113 人次');
  await canvas.click({ position: { x: center.x, y: center.y - 100 } });
  await expect(popup).toHaveCount(0);
  const ramp = page.locator('.heat-ramp').first();
  const initialRamp = await ramp.evaluate(el => getComputedStyle(el).backgroundImage);
  // Auto may resolve to light already; explicitly switch through light to dark.
  await page.locator('.theme-toggle').click();
  await page.locator('.theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-map-theme', 'dark');
  await expect(ramp).toHaveCSS('background-image', /255, 225, 212/);
  await page.locator('.theme-toggle').click();
  await expect(ramp).toHaveCSS('background-image', initialRamp);
  await page.locator('.sidebar-right-toggle').click();
  await page.locator('.group-toggle').click();
  await page.getByLabel('热门线', {exact:true}).uncheck();
  await expect(ticks).toHaveText(['5', '20 人次']);
  await page.getByLabel('一号线', {exact:true}).uncheck();
  await expect(page.getByText('当前显示的线路无客流记录')).toBeVisible();
  await expect(ticks).toHaveCount(0);
  await page.locator('.sidebar-right').getByRole('switch').click();
  await expect(ticks).toHaveText(['5', '20', '113 人次']);
  await page.getByLabel('世界', {exact:true}).selectOption('world2');
  await expect(page.getByText('当前世界无可映射区段')).toBeVisible();
  await expect(page.getByLabel('客流热力图例')).toContainText('近 7 天');
  await toggle.click();
  await expect(page.getByLabel('客流热力图例')).toHaveCount(0);
  expect(requests).toEqual(['world1', 'world1', 'world2']);
  expect(errors).toEqual([]);
});

test('地图布局、图层和折叠', async ({ page }) => {
  const { errors } = await setup(page);
  await page.goto('http://rail.test/');
  await page.locator('.topbar select').waitFor();
  await page.locator('.topbar-trains-btn').click();
  for (const width of [1440, 1024, 861, 860, 641, 640, 390, 320, 844]) {
    await page.setViewportSize({ width, height: width === 844 ? 390 : 800 });
    const panel = await page.locator('.sidebar-left').boundingBox();
    if (width <= 640) {
      expect(panel!.width).toBe(width);
      expect(panel!.height).toBeCloseTo((800 - 42) / 2);
      await expect(page.locator('.map-search-toggle')).toHaveCSS('width', '36px');
      await expect(page.locator('.sidebar-right-toggle')).toHaveCSS('height', '36px');
      await expect(page.locator('.avatar-btn')).toHaveCSS('width', '30px');
      await expect(page.locator('.maplibregl-ctrl-zoom-in')).toHaveCSS('height', '36px');
    } else {
      expect(panel!.width).toBeLessThan(width / 2 + 28);
      await expect(page.locator('.topbar')).toHaveCSS('height', '48px');
    }
    expect(await page.locator('.topbar').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
    if ([390, 1440, 320].includes(width)) await capture(page, 'panel-' + width);
  }
  await page.locator('.sidebar-collapse-btn').click();
  await expect(page.locator('.sidebar-left')).toHaveClass(/collapsed/);
  await page.locator('.sidebar-right-toggle').click();
  await page.locator('.group-toggle').click();
  await page.locator('.line-row input').uncheck();
  await page.locator('.sidebar-right .icon-btn').click();
  await page.locator('.theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-map-theme', 'light');
  expect(errors).toEqual([]);
});

test('别名搜索与联程逐段购买', async ({ page }) => {
  const { errors, orders } = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://rail.test/');
  await page.locator('.topbar select').waitFor();
  await page.locator('.map-search-toggle').click();
  await page.locator('.map-search input').fill('South');
  await page.getByRole('option', { name: /南站/ }).click();
  await page.getByRole('button', { name: '路线', exact: true }).click();
  await page.locator('.station-search input').first().fill('北站');
  await page.locator('.station-suggest li').first().click();
  await page.locator('.route-card').waitFor();
  await capture(page, 'route');
  await page.getByRole('button', { name: '购票', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('第 2 段购票失败');
  expect(orders).toEqual(
    legs.slice(0, 2).map(({ nodeIds, lineIdSequence }, i) => ({ nodeIds, lineIdSequence, throughContinuation: i > 0 })),
  );
  expect(errors).toEqual([]);
});

test('手机车站管理卡片紧凑排列，长名称不溢出', async ({ page }) => {
  const { errors } = await setup(page);
  for (const [path, selector, shortName] of [
    ['station-groups', '.c-group-grid .c-card', '南北'],
    ['station-aliases', '.c-station-aliases tbody tr', 'South'],
  ]) {
    await page.goto('http://rail.test/me/' + path);
    const cards = page.locator(selector);
    await expect(cards.locator('.warn')).toBeVisible();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 680 });
      const short = cards.filter({ hasText: shortName });
      expect((await short.boundingBox())!.height).toBeLessThan(85);
      expect((await short.getByRole('button', { name: '编辑' }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await cards.evaluateAll((items) => items.every((item) =>
        item.scrollWidth <= item.clientWidth && item.getBoundingClientRect().right <= window.innerWidth
      ))).toBe(true);
      await capture(page, path + '-' + width);
    }
  }
  expect(errors).toEqual([]);
});

test('个人中心移动编辑、取消和统计图', async ({ page }) => {
  const { errors } = await setup(page);
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto('http://rail.test/me/station-aliases');
  await page.getByRole('button', { name: '新增别名' }).click();
  await page.getByRole('dialog').waitFor();
  await capture(page, 'edit');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('alert')).toContainText('请选择车站');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('http://rail.test/me');
  await page.locator('.c-chart svg').waitFor();
  await page.locator('.c-chart').scrollIntoViewIfNeeded();
  await capture(page, 'chart');
  expect(errors).toEqual([]);
});

test('窄屏多世界下登录与测试登录可用', async ({ page }) => {
  await setup(page);
  await page.route('**/config', (route) => route.fulfill({ json: { testAuthEnabled: true } }));
  await page.route('**/auth/me', (route) => route.fulfill({ status: 401 }));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('http://rail.test/');
  await page.locator('.topbar select').waitFor();
  await expect(page.locator('.login-actions button')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.login-actions a')).toBeInViewport({ ratio: 1 });
  await capture(page, 'login');
});

test.describe('触控设备', () => {
  test.use({ hasTouch: true, colorScheme: 'dark', viewport: { width: 390, height: 844 } });
  test('手机横杠支持双向拖动和轻点', async ({ page }) => {
    const { errors } = await setup(page);
    await page.goto('http://rail.test/');
    await expect(page.locator('.topbar select')).toHaveCSS('font-size', '12px');
    await page.locator('.topbar-trains-btn').tap();
    const handle = page.locator('.sidebar-collapse-btn');
    await expect(handle.locator('svg')).toBeHidden();
    const expandedY = (await handle.boundingBox())!.y;
    for (const distance of [120, -120]) {
      await handle.hover();
      const box = (await handle.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + distance, { steps: 8 });
      // use-gesture 的 filterTaps 会扣除 3px 轻点阈值。
      await expect.poll(async () => (await handle.boundingBox())!.y - box.y).toBeCloseTo(distance - Math.sign(distance) * 3, 0);
      await page.mouse.up();
      await expect(handle).toHaveAttribute('aria-expanded', String(distance < 0));
      const target = distance > 0 ? page.viewportSize()!.height - box.height : expandedY;
      await expect.poll(async () => (await handle.boundingBox())!.y).toBeCloseTo(target, 0);
    }
    await handle.tap();
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
    expect(errors).toEqual([]);
  });

  test('深色模式下开合抽屉和切换系统显示', async ({ page }) => {
    const { errors } = await setup(page);
    await page.goto('http://rail.test/');
    await page.locator('.topbar select').waitFor();
    await expect(page.locator('html')).toHaveAttribute('data-map-theme', 'dark');
    await page.locator('.topbar-trains-btn').tap();
    await page.locator('.sidebar-collapse-btn').tap();
    await page.locator('.sidebar-right-toggle').tap();
    const toggle = page.getByRole('switch', { name: '铁路线路显示' });
    await toggle.tap();
    await expect(toggle).not.toBeChecked();
    await page.locator('.group-toggle').tap();
    await expect(page.locator('.line-row input')).not.toBeChecked();
    await expect(page.locator('.topbar')).toHaveCSS('height', '42px');
    await expect.poll(() => page.locator('.brand img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const panel = page.locator('.sidebar-right .panel');
      expect((await panel.boundingBox())!.width).toBeLessThanOrEqual(200);
      expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
      await capture(page, 'dark-' + width);
    }
    expect(errors).toEqual([]);
  });
});

test('底抽屉线路图顺时针旋转并沿用站距配置，切回侧栏后恢复竖排', async ({ page }) => {
  const { errors } = await setup(page, { routeDiagram: { minStationGapPx: 32, maxStationGapPx: 60 } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://rail.test/');
  await page.locator('.map-search-toggle').click();
  await page.locator('.map-search input').fill('一号线');
  await page.getByRole('option', { name: /一号线/ }).click();
  const frame = page.locator('.route-diagram-frame');
  await expect(frame).toBeVisible();
  await frame.scrollIntoViewIfNeeded();
  const dots = page.locator('.route-diagram-dot-svg');
  const first = await dots.first().boundingBox();
  const second = await dots.nth(1).boundingBox();
  expect(first!.x - second!.x).toBeCloseTo(32);
  expect(first!.y).toBeCloseTo(second!.y);
  const label = page.locator('.route-diagram-station-text').first();
  const matrix = await label.evaluate((el) => {
    const { a, b } = (el as SVGTextElement).getScreenCTM()!;
    return { a, b };
  });
  expect(matrix.a).toBeCloseTo(Math.cos(Math.PI / 6));
  expect(matrix.b).toBeCloseTo(-0.5);
  await expect(label).toHaveCSS('text-anchor', 'start');
  const bilingual = page.locator('.route-diagram-station-text').nth(1).locator('tspan');
  await expect(bilingual.first()).toHaveCSS('font-size', '9px');
  await expect(bilingual.last()).toHaveCSS('font-size', '6.5px');
  const ys = await bilingual.evaluateAll((lines) => lines.map((line) => Number(line.getAttribute('y'))));
  expect(ys[1] - ys[0]).toBeCloseTo(7.75);
  await capture(page, 'drawer-line');
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(frame).toHaveCount(0);
  await expect(label).toHaveCSS('transform', 'none');
  expect((await dots.nth(1).boundingBox())!.y - (await dots.first().boundingBox())!.y).toBeCloseTo(60);
  expect(errors).toEqual([]);
});
