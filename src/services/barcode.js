// Liest EAN-13-Barcodes (ISBN) aus einem Bild. Nimmt die eingebaute Erkennung des Browsers
// (Chrome auf Android), sonst die eigene. Kein Bildschirm-Code.
// Global: Barcode. Benutzt: Isbn
'use strict';
const Barcode = (() => {
  // Breiten der vier Striche je Ziffer, Satz L. Satz G ist die Umkehrung, R hat dieselben Breiten wie L.
  const L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map((p) => [...p].map(Number));
  const G = L.map((p) => [...p].reverse());
  // Die erste Ziffer steckt in der Folge von L und G der linken Hälfte.
  const FIRST = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

  // Kanten einer Bildzeile auf Bruchteile eines Pixels genau. Beginnt mit hell.
  function edges(line) {
    const n = line.length, size = 16, blocks = Math.ceil(n / size);
    const low = new Float32Array(blocks), high = new Float32Array(blocks);
    for (let b = 0; b < blocks; b++) {
      low[b] = 255;
      for (let i = b * size; i < Math.min(n, (b + 1) * size); i++) { low[b] = Math.min(low[b], line[i]); high[b] = Math.max(high[b], line[i]); }
    }
    const threshold = new Float32Array(blocks); // Schwelle aus der Umgebung, damit Schatten nicht stören
    for (let b = 0; b < blocks; b++) {
      let min = 255, max = 0;
      for (let k = Math.max(0, b - 2); k <= Math.min(blocks - 1, b + 2); k++) { min = Math.min(min, low[k]); max = Math.max(max, high[k]); }
      threshold[b] = max - min < 30 ? -1 : (min + max) / 2;
    }
    const result = [];
    let dark = false;
    for (let i = 0; i < n; i++) {
      const t = threshold[i >> 4];
      const now = line[i] < t;
      if (now === dark) continue;
      const before = i ? line[i - 1] : 255;
      const share = before === line[i] ? 0 : (before - t) / (before - line[i]);
      result.push(i - 1 + Math.min(1, Math.max(0, share)));
      dark = now;
    }
    return result;
  }

  function digit(widths, at, sets) {
    const total = widths[at] + widths[at + 1] + widths[at + 2] + widths[at + 3];
    let best = null, second = Infinity;
    for (const [name, set] of sets) {
      for (let d = 0; d < 10; d++) {
        let error = 0;
        for (let k = 0; k < 4; k++) error += Math.abs(widths[at + k] / total * 7 - set[d][k]);
        if (!best || error < best.error) { second = best ? best.error : second; best = { d, name, error }; } else if (error < second) second = error;
      }
    }
    return best.error < 1.5 && second - best.error > 0.15 ? { ...best, total } : null;
  }

  function fromWidths(w) {
    // 3 Striche Rand, 6 × 4 Striche, 5 Striche Mitte, 6 × 4 Striche, 3 Striche Rand
    for (let s = 0; s + 59 <= w.length; s += 2) {
      const unit = (w[s] + w[s + 1] + w[s + 2]) / 3;
      if ([0, 1, 2].some((k) => Math.abs(w[s + k] - unit) > unit * 0.6)) continue;
      let text = '', kinds = '', ok = true;
      for (let k = 0; k < 6 && ok; k++) {
        const found = digit(w, s + 3 + k * 4, [['L', L], ['G', G]]);
        ok = found && Math.abs(found.total / 7 - unit) < unit * 0.6;
        if (ok) { text += found.d; kinds += found.name; }
      }
      const first = FIRST.indexOf(kinds);
      if (!ok || first < 0) continue;
      for (let k = 0; k < 6 && ok; k++) {
        const found = digit(w, s + 32 + k * 4, [['R', L]]);
        ok = found && Math.abs(found.total / 7 - unit) < unit * 0.6;
        if (ok) text += found.d;
      }
      if (ok && Isbn.validEan(first + text)) return first + text;
    }
    return '';
  }

  function fromLine(line) {
    const e = edges(line);
    const widths = e.slice(1).map((x, i) => x - e[i]); // beginnt und endet mit einem dunklen Strich
    return fromWidths(widths) || fromWidths((widths.length % 2 ? widths : widths.slice(0, -1)).reverse());
  }

  // Liest mehrere Zeilen, waagerecht und senkrecht. Zwei gleiche Lesungen müssen sich bestätigen.
  function decode({ data, width, height }) {
    const gray = (x, y) => { const i = (y * width + x) * 4; return data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11; };
    const votes = {};
    const LINES = 24;
    for (const turned of [false, true]) {
      const [length, across] = turned ? [height, width] : [width, height];
      const line = new Float32Array(length);
      for (let k = 0; k < LINES; k++) {
        // von der Mitte nach außen
        const offset = (k % 2 ? 1 : -1) * Math.ceil(k / 2) / LINES;
        const at = Math.min(across - 2, Math.max(1, Math.round(across * (0.5 + offset * 0.95))));
        // Drei Nachbarzeilen gemittelt: weniger Rauschen
        for (let i = 0; i < length; i++) line[i] = (turned ? gray(at - 1, i) + gray(at, i) + gray(at + 1, i) : gray(i, at - 1) + gray(i, at) + gray(i, at + 1)) / 3;
        const code = fromLine(line);
        if (code && (votes[code] = (votes[code] || 0) + 1) >= 2) return code;
      }
    }
    return '';
  }

  let native;
  async function detector() {
    if (native === undefined) {
      try {
        native = 'BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('ean_13') ? new BarcodeDetector({ formats: ['ean_13'] }) : null;
      } catch { native = null; }
    }
    return native;
  }

  function picture(source, limit) {
    const w = source.videoWidth || source.naturalWidth || source.width, h = source.videoHeight || source.naturalHeight || source.height;
    const scale = Math.min(1, limit / Math.max(w, h));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * scale), height: Math.round(h * scale) });
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  }

  // source: Video, Bild oder Canvas. Ergebnis: 13 Ziffern oder ''.
  async function read(source, { photo = false } = {}) {
    const tool = await detector();
    if (tool) {
      try {
        const code = (await tool.detect(source)).map((c) => c.rawValue).find(Isbn.validEan);
        if (code || !photo) return code || '';
      } catch { native = null; } // Dienst fehlt auf diesem Gerät
    }
    // Fotos sind oft viel größer als der Barcode darin: mehrere Größen versuchen.
    for (const limit of photo ? [1600, 900, 3000] : [1280]) {
      const code = decode(picture(source, limit));
      if (code) return code;
    }
    return '';
  }

  return { read, decode, L, G, FIRST };
})();
