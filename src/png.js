import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Screenshots a local SVG or HTML file at twice its size, so small text stays sharp when zoomed.
// Returns false when no Chrome is installed.
export async function savePng(sourcePath, pngPath, width, height) {
  if (!existsSync(chrome)) return false;
  await promisify(execFile)(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--window-size=${width},${height}`,
    '--force-device-scale-factor=2', `--screenshot=${resolve(pngPath)}`, pathToFileURL(resolve(sourcePath)).href], { timeout: 60_000 });
  return existsSync(pngPath);
}
