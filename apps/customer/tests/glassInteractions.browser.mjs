import assert from 'node:assert/strict';

// Run against the isolated local Vite development fixture, never a hosted build.
export async function verifyChrome(page, base, capture = async () => {}) {
  assert.equal(new URL(base).hostname, '127.0.0.1');
  const wait = ms => page.waitForTimeout(ms);
  const focused = locator => locator.evaluate(node => document.activeElement === node);
  const dock = page.getByTestId('mobile-bottom-nav');
  const trigger = dock.getByRole('button', { name: /search/i });
  const sheet = page.getByRole('dialog', { name: 'Search VIDEYA catalog' });
  const region = page.getByRole('region', { name: /Predictive/ });
  const q = page.locator('header input:visible').first();
  const modal = page.locator('.vd-quick-panel');
  const enter = async (path = '/') => {
    await page.goto(base + path + '?preview=qa', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1');
    await wait(500);
  };

  await page.setViewportSize({ width: 320, height: 568 });
  await trigger.tap();
  await sheet.waitFor();
  assert.ok(await focused(sheet.locator('input')));
  await sheet.locator('input').fill('coat');
  await sheet.getByLabel('Clear mobile sheet search').tap();
  assert.ok(await focused(sheet.locator('input')));
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });
  assert.ok(await focused(trigger));
  await page.getByLabel('Open navigation menu').tap();
  const menu = page.getByRole('dialog', { name: 'Secondary navigation menu' });
  await menu.waitFor();
  await wait(350);
  assert.equal(Math.round((await menu.boundingBox()).height), 568);
  await capture('menu');
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  await page.getByLabel('Toggle search').tap();
  await q.fill('blazer');
  await region.waitFor();
  await q.press('Escape');
  assert.ok(await focused(page.getByLabel('Toggle search')));
  await page.setViewportSize({ width: 844, height: 320 });
  await trigger.tap();
  await sheet.waitFor();
  await wait(400);
  assert.ok((await sheet.getByLabel('Close search').boundingBox()).y >= 0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForFunction(() => document.body.style.overflow !== 'hidden');
  console.log('menu, search, focus and rotation passed');

  await q.click();
  await q.fill('blazer');
  const product = region.locator('a[href^="/products/"]').first();
  await product.waitFor();
  const path = await product.getAttribute('href');
  await q.press('ArrowDown');
  assert.ok(await region.evaluate(node => node.contains(document.activeElement)));
  await page.keyboard.press('ArrowUp');
  assert.ok(await focused(q));
  await q.press('Escape');
  await region.waitFor({ state: 'hidden' });
  await q.click();
  await product.waitFor();
  await capture('suggestions');
  await product.press('Enter');
  await page.waitForURL(url => url.pathname === path);
  const summary = page.locator('.vd-spec summary').first();
  await summary.waitFor();
  for (const method of ['press', 'click', 'tap']) {
    const was = await summary.evaluate(el => el.parentElement.open);
    if (method === 'press') await summary.press('Space');
    else await summary[method]();
    assert.notEqual(await summary.evaluate(el => el.parentElement.open), was);
  }
  await capture('accordion');
  console.log('dropdown, product navigation and accordion passed');

  await enter('/collections/all');
  const sort = page.locator('select[data-glass-sort]:visible').first();
  await sort.waitFor();
  const original = await sort.inputValue();
  await sort.press('ArrowDown');
  await sort.press('Enter');
  await page.waitForFunction(value => document.querySelector('select[data-glass-sort]').value !== value, original);
  await enter();
  const quick = page.locator('#ready-catalog [aria-label^="Quick view"]:visible').first();
  await quick.waitFor();
  await quick.press('Enter');
  await modal.waitFor();
  await modal.locator('[data-action="add"]').click();
  await modal.getByRole('alert').waitFor();
  await modal.getByLabel(/View angle 2/).click();
  assert.equal(await modal.getByLabel(/View angle 2/).getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  assert.ok(await focused(quick));
  await page.setViewportSize({ width: 390, height: 844 });
  await quick.tap();
  await modal.waitFor();
  await modal.getByRole('button', { name: 'M', exact: true }).tap();
  await wait(400);
  assert.ok((await modal.boundingBox()).height <= 844);
  await modal.locator('img').first().evaluate(img => img.decode());
  await capture('quick-mobile');
  await modal.getByLabel('Close quick view').tap();
  await modal.waitFor({ state: 'hidden' });
  console.log('sort, Quick View validation, images, focus and touch passed');

  // Mount a disposable instance of the real feedback component, without invoking auth or checkout.
  await page.evaluate(async () => {
    const dependency = name => import(performance.getEntriesByType('resource')
      .find(e => e.name.includes('/deps/' + name + '.js?')).name);
    const React = (await dependency('react')).default;
    const { createRoot } = (await dependency('react-dom_client')).default;
    const { Confirmations, useConfirmation } = await import('/src/components/common/Feedback.tsx');
    function Sample() {
      const announce = useConfirmation();
      React.useEffect(() => { announce('Interaction check'); }, [announce]);
      return null;
    }
    const root = createRoot(document.body.appendChild(document.createElement('div')));
    root.render(React.createElement(Confirmations, null, React.createElement(Sample)));
  });
  const toast = page.locator('.store-note');
  await toast.waitFor();
  for (let i = 0; i < 6; i++) {
    const box = await toast.boundingBox();
    assert.ok(Math.abs(box.x + box.width / 2 - 195) < 2);
    await wait(50);
  }
  await capture('notice');
  await toast.waitFor({ state: 'detached' });
  console.log('toast centering and expiry passed');
}
