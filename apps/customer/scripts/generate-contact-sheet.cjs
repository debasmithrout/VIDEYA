const fs = require('fs');
const path = require('path');

function getJpegDimensions(buffer) {
  let i = 0;
  if (buffer[0] !== 0xFF || buffer[1] !== 0xD8) return null;
  i += 2;
  while (i < buffer.length) {
    if (buffer[i] !== 0xFF) { i++; continue; }
    const marker = buffer[i + 1];
    if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) {
      const height = buffer.readUInt16BE(i + 5);
      const width = buffer.readUInt16BE(i + 7);
      return { width, height };
    }
    const len = buffer.readUInt16BE(i + 2);
    i += 2 + len;
  }
  return null;
}

const dir = path.resolve('apps/customer/public/images');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.jpg') && f !== 'test.jpg').sort();

const items = files.map(f => {
  const full = path.join(dir, f);
  const buf = fs.readFileSync(full);
  const stat = fs.statSync(full);
  const dims = getJpegDimensions(buf) || { width: 0, height: 0 };
  return {
    name: f,
    size: (stat.size / 1024).toFixed(1) + ' KB',
    dims: dims.width + 'x' + dims.height,
  };
});

const cardsHtml = items.map(it => `
  <div class="card">
    <img src="/images/${it.name}" alt="${it.name}">
    <div class="meta">
      <div class="fname">${it.name}</div>
      <div class="dim">${it.dims} &bull; ${it.size}</div>
    </div>
  </div>
`).join('\n');

const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>VIDEYA Phase 4 — Photography Contact Sheet (52 Assets)</title>
  <style>
    * { box-sizing: border-box; }
    body { background: #070B14; color: #F8F7F4; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 40px; }
    header { margin-bottom: 28px; border-bottom: 1px solid #1E293B; padding-bottom: 20px; }
    h1 { font-size: 28px; font-weight: 700; margin: 0 0 6px 0; letter-spacing: 2px; text-transform: uppercase; }
    p.sub { font-size: 13px; color: #8F9EBA; margin: 0; font-family: monospace; }
    .grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 16px; }
    .card { background: #0E1524; border: 1px solid #1E293B; border-radius: 6px; overflow: hidden; display: flex; flex-direction: column; }
    .card img { width: 100%; aspect-ratio: 4/5; object-fit: cover; background: #050811; display: block; }
    .meta { padding: 10px 12px; font-family: monospace; font-size: 11px; background: #090D18; border-top: 1px solid #1A2333; }
    .fname { color: #60A5FA; font-weight: 600; word-break: break-all; margin-bottom: 3px; font-size: 11px; }
    .dim { color: #94A3B8; font-size: 10px; }
  </style>
</head>
<body>
  <header>
    <h1>VIDEYA ARCHIVE // PHASE 4 PHOTOGRAPHY CONTACT SHEET</h1>
    <p class="sub">52 High-Resolution Curated Studio Photography Assets &bull; Location: apps/customer/public/images/ &bull; Target: VIDEYA Drop 04</p>
  </header>
  <main class="grid">
    ${cardsHtml}
  </main>
</body>
</html>`;

fs.writeFileSync('apps/customer/public/contact-sheet.html', html, 'utf8');
console.log(`Generated contact-sheet.html with ${items.length} assets.`);
