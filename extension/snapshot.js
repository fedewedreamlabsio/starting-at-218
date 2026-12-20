// The same local drawing is used for preview, copy and download. No remote
// fonts, user avatars, profile history or other session posts enter the image.
const Snapshot = (() => {
  const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  function paint(canvas, p, demo) {
    canvas.width = 1200;
    canvas.height = 1000;
    const c = canvas.getContext('2d');
    const creator = p.flag === 'creator',
      accent = creator ? '#81dfb5' : '#f2bf75',
      muted = '#b2b2b7';
    const value = creator ? p.views : p.rate,
      ref = creator ? p.median : p.reference;
    const unit = creator ? '' : '/h';
    function text(t, x, y, size, weight = 500, color = '#f4f4f5', max = 1080) {
      c.font = weight + ' ' + size + 'px -apple-system, system-ui, sans-serif';
      c.fillStyle = color;
      c.fillText(t, x, y, max);
    }
    function box(x, y, w, h, r, color) {
      c.fillStyle = color;
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      c.fill();
    }
    const bg = c.createLinearGradient(0, 0, 1200, 950);
    bg.addColorStop(0, '#0b0b0c');
    bg.addColorStop(1, '#151517');
    box(0, 0, 1200, 1000, 0, bg);
    // Fine contours around the mark are decorative, never a made-up trend line.
    c.save();
    c.translate(1062, 130);
    c.rotate(-0.63);
    for (let i = 0; i < 21; i++) {
      c.strokeStyle = 'rgba(198,198,200,' + (0.065 + i * 0.004) + ')';
      c.lineWidth = 1.6;
      c.beginPath();
      c.ellipse(0, 0, 125 + i * 22, 55 + i * 11, i * 0.022, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
    const wing = [["M7 29.5C26 30 42 23 56 10C52 26 37 36 23 37C16 37 11 35 7 29.5Z","#ffffff"],["M13.5 41Q34 42 51 29C46 40 39 45 31 47C24 48.5 18 47 13.5 41Z","#d4d6db"],["M22 51Q35 52 45 43C40 54 30 58 22 51Z","#a5a9b2"]]; // generated wing
    c.save();
    c.translate(60, 59);
    c.scale(1.02, 1.02);
    for (const [curve, color] of wing) {
      c.fillStyle = color;
      c.fill(new Path2D(curve));
    }
    c.restore();
    text('Breakouts', 130, 112, 39, 560);
    text(demo ? 'SAMPLE DATA' : 'FOR YOU   /   X', 885, 109, 25, 650, muted);
    text(creator ? 'CREATOR BREAKOUT' : 'HIGH PACE', 64, 210, 29, 680, accent);
    const n = BreakoutsModel.multiple(BreakoutsModel.strength(p));
    text(n.toLocaleString('en') + '×', 53, 375, 180, 560, accent, 710);
    text(creator ? 'usual views' : p.isList ? 'list pace' : 'feed pace', 805, 363, 49, 480, muted, 330);
    function line(y, label, v, color) {
      text(label, 67, y, 31, 570, '#d7d7db', 292);
      box(384, y - 24, 527, 24, 12, '#ffffff17');
      box(384, y - 24, Math.max(3, (527 * v) / Math.max(value, ref)), 24, 12, color);
      text(compact.format(v) + unit, 945, y, 32, 570, color, 195);
    }
    line(468, 'This post', value, accent);
    line(533, creator ? 'Creator median' : p.isList ? 'List median' : 'Feed median', ref, muted);
    box(47, 594, 1106, 295, 36, '#202023');
    text('@' + p.handle, 88, 664, 39, 580, '#f4f4f5', 560);
    const meta =
      compact.format(p.views) +
      ' views' +
      (p.replies == null
        ? ''
        : '   ·   ' + compact.format(p.replies) + (p.replies === 1 ? ' reply' : ' replies'));
    c.textAlign = 'right';
    text(meta, 1106, 661, 31, 480, muted, 440);
    c.textAlign = 'left';
    c.font = '440 39px -apple-system,system-ui,sans-serif';
    const chars = Array.from(p.text || 'Post on X');
    for (let i = 0; i < 3 && chars.length; i++) {
      let row = '';
      while (chars.length && c.measureText(row + chars[0]).width < 1008) row += chars.shift();
      if (chars.length && i < 2 && row.lastIndexOf(' ') > row.length * 0.6) {
        const index = row.lastIndexOf(' ');
        chars.unshift(...Array.from(row.slice(index + 1)));
        row = row.slice(0, index);
      }
      if (i === 2 && chars.length) row = row.trimEnd() + '…';
      text(row, 88, 733 + i * 53, 39, 440, '#e4e4e7', 1012);
    }
    const at = new Date(p.measuredAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    text(
      'Based on ' + (creator ? p.count + ' other creator posts' : p.peerCount + (p.isList ? ' other list posts' : ' other feed posts')),
      66,
      950,
      25,
      500,
      muted,
      620
    );
    c.textAlign = 'right';
    text(at, 1132, 950, 25, 520, muted, 400);
  }
  function png(canvas) {
    return new Promise((ok, fail) =>
      canvas.toBlob((blob) => (blob ? ok(blob) : fail(Error('No PNG'))), 'image/png')
    );
  }
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  return { paint, png, download };
})();
