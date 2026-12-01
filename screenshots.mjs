import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLAYWRIGHT_PATH = '/home/hatch/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs';
const CHROME_EXEC = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = 8081;

const here = fileURLToPath(new URL('.', import.meta.url));
const shots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));
const screenshotsDir = join(here, 'screenshots');
mkdirSync(screenshotsDir, { recursive: true });

async function waitForServer(url, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

async function main() {
  const { chromium } = await import(PLAYWRIGHT_PATH);

  const server = spawn('node', ['serve.ts', '--port', String(PORT)], {
    cwd: here,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let browser;
  try {
    await waitForServer(`http://127.0.0.1:${PORT}/`);

    const launchOptions = {
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    };
    if (existsSync(CHROME_EXEC)) {
      launchOptions.executablePath = CHROME_EXEC;
    }

    browser = await chromium.launch(launchOptions);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });

    const pageErrors = [];
    const consoleErrors = [];
    const networkFailures = [];

    for (const shot of shots) {
      const page = await context.newPage();
      page.on('pageerror', (err) => {
        console.error(`[pageerror ${shot.name}]`, err);
        pageErrors.push(`${shot.name}: ${err.message}`);
      });
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          console.error(`[console.error ${shot.name}]`, msg.text());
          consoleErrors.push(`${shot.name}: ${msg.text()}`);
        }
      });
      page.on('request', (req) => {
        const u = req.url();
        if (!u.startsWith(`http://127.0.0.1:${PORT}/`) && !u.startsWith(`http://localhost:${PORT}/`) && !u.startsWith('data:')) {
          networkFailures.push(`${shot.name}: external request ${u}`);
        }
      });

      const url = `http://127.0.0.1:${PORT}/${shot.query}`;
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForFunction(() => window.shotReady === true, null, { timeout: 10000 });
      await page.waitForTimeout(80);

      const outPath = join(screenshotsDir, shot.name);
      await page.screenshot({ path: outPath, type: 'jpeg', quality: 80 });

      const size = statSync(outPath).size;
      console.log(`Captured ${shot.name} -> ${size} bytes`);
      if (size > 262144) {
        throw new Error(`${shot.name} exceeds 256 KiB cap (${size} bytes)`);
      }

      await page.close();
    }

    // Also verify live interactive title screen loads cleanly without errors
    const livePage = await context.newPage();
    livePage.on('pageerror', (err) => pageErrors.push(`live: ${err.message}`));
    livePage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`live: ${msg.text()}`);
    });
    await livePage.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load' });
    await livePage.waitForTimeout(200);
    await livePage.keyboard.press('Space');
    await livePage.waitForTimeout(200);
    await livePage.close();

    if (pageErrors.length || consoleErrors.length || networkFailures.length) {
      throw new Error(
        `Browser verification errors:\npageErrors=${JSON.stringify(pageErrors)}\nconsoleErrors=${JSON.stringify(consoleErrors)}\nnetwork=${JSON.stringify(networkFailures)}`,
      );
    }

    console.log('All screenshots captured cleanly with zero errors.');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
