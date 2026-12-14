import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

test('game boots in Chromium and handles hostile saved text safely', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url));
  const server = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(4173, '127.0.0.1', resolve));

  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
    });
    const page = await browser.newPage();
    const pageErrors = [];
    const dialogs = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('dialog', async dialog => {
      dialogs.push(dialog.message());
      await dialog.dismiss();
    });
    await page.addInitScript(() => {
      localStorage.setItem('lc3d', JSON.stringify({
        cash: 'NaN',
        hp: 999,
        spouse: '<img src=x onerror=alert(1)>',
        kids: [{ n: '<svg onload=alert(2)>', a: 2 }],
        inv: JSON.parse('{"__proto__":{"polluted":true},"Phone":2}')
      }));
    });
    await page.goto('http://127.0.0.1:4173', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() =>
      document.querySelector('#hud')?.textContent.includes('Life City 3D') &&
      document.querySelectorAll('canvas').length >= 3,
      null,
      { timeout: 45000 }
    );
    await page.waitForTimeout(1000);

    const chat = page.locator('#ci');
    await chat.fill('Hello <img src=x onerror=alert(9)> city');
    await chat.press('Enter');
    await page.waitForFunction(() => document.querySelector('#feed')?.textContent.includes('You: Hello <img src=x onerror=alert(9)> city'));
    assert.equal(await page.locator('#feed img, #feed script').count(), 0, 'chat text must render as text, not markup');
    assert.match(await page.locator('#feed').innerText(), /Activity & Chat/);
    await chat.fill('m');
    await chat.press('m');
    assert.equal(await page.locator('#fm').evaluate(el => getComputedStyle(el).display), 'none', 'game shortcuts must not fire while typing in chat');

    assert.equal(await page.locator('#err').count(), 0, 'game should not display a runtime error');
    assert.equal(await page.locator('#hud img, #hud svg, #hud script').count(), 0, 'saved text must not create active markup');
    assert.equal(await page.evaluate(() => ({}).polluted), undefined, 'saved data must not pollute Object.prototype');
    assert.deepEqual(dialogs, [], 'hostile saved text must not execute script dialogs');
    assert.deepEqual(pageErrors, [], 'browser should report no uncaught JavaScript errors');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
