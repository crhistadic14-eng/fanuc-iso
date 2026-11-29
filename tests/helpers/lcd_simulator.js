'use strict';

/**
 * Simulador Píxel-a-Píxel de Ecrãs LCD Fanuc 0i-MF / 31i-MB (RGBA)
 * Renderiza glifos reais da ROM 10×14 Fanuc com barra azul PROG/OFFSET/WORK,
 * números de sequência verdes, cursor amarelo, etiquetas azuis, inclinação ótica (skew),
 * vinheta de retroiluminação LCD e ruído de sensor de câmara.
 */

function createLcdBuffer(width, height, bgRgb = [194, 196, 198]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    data[p] = bgRgb[0];
    data[p + 1] = bgRgb[1];
    data[p + 2] = bgRgb[2];
    data[p + 3] = 255;
  }
  return { width, height, data };
}

function fillRect(buf, x0, y0, w, h, rgb) {
  const xStart = Math.max(0, Math.round(x0));
  const yStart = Math.max(0, Math.round(y0));
  const xEnd = Math.min(buf.width, Math.round(x0 + w));
  const yEnd = Math.min(buf.height, Math.round(y0 + h));
  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const p = (y * buf.width + x) * 4;
      buf.data[p] = rgb[0];
      buf.data[p + 1] = rgb[1];
      buf.data[p + 2] = rgb[2];
    }
  }
}

function drawRomChar(buf, protos, ch, dstX, dstY, scaleX, scaleY, fgRgb) {
  if (ch === ' ') return;
  const cellW = Math.round(10 * scaleX);
  const cellH = Math.round(14 * scaleY);

  // Caracteres especiais geométricos não guardados em FANUC_ROM_PROTOS ('.', '-', '+', ';', '=')
  if (ch === '.') {
    fillRect(buf, dstX + cellW * 0.35, dstY + cellH * 0.76, Math.max(2, cellW * 0.28), Math.max(2, cellH * 0.20), fgRgb);
    return;
  }
  if (ch === '-') {
    fillRect(buf, dstX + cellW * 0.15, dstY + cellH * 0.45, Math.max(4, cellW * 0.70), Math.max(2, cellH * 0.14), fgRgb);
    return;
  }
  if (ch === '+') {
    fillRect(buf, dstX + cellW * 0.15, dstY + cellH * 0.45, Math.max(4, cellW * 0.70), Math.max(2, cellH * 0.14), fgRgb);
    fillRect(buf, dstX + cellW * 0.43, dstY + cellH * 0.24, Math.max(2, cellW * 0.16), Math.max(4, cellH * 0.54), fgRgb);
    return;
  }
  if (ch === ';') {
    fillRect(buf, dstX + cellW * 0.36, dstY + cellH * 0.28, Math.max(2, cellW * 0.24), Math.max(2, cellH * 0.18), fgRgb);
    fillRect(buf, dstX + cellW * 0.36, dstY + cellH * 0.65, Math.max(2, cellW * 0.24), Math.max(3, cellH * 0.24), fgRgb);
    return;
  }
  if (ch === '=') {
    fillRect(buf, dstX + cellW * 0.14, dstY + cellH * 0.32, Math.max(5, cellW * 0.72), Math.max(2, cellH * 0.13), fgRgb);
    fillRect(buf, dstX + cellW * 0.14, dstY + cellH * 0.60, Math.max(5, cellW * 0.72), Math.max(2, cellH * 0.13), fgRgb);
    return;
  }

  const proto = protos[ch];
  if (!proto) return;

  for (let py = 0; py < cellH; py++) {
    const gy = Math.min(13, Math.floor((py * 14) / cellH));
    const yy = Math.round(dstY + py);
    if (yy < 0 || yy >= buf.height) continue;

    for (let px = 0; px < cellW; px++) {
      const gx = Math.min(9, Math.floor((px * 10) / cellW));
      const weight = proto[gy * 10 + gx] / 100;
      if (weight <= 0.08) continue;

      const xx = Math.round(dstX + px);
      if (xx < 0 || xx >= buf.width) continue;

      const idx = (yy * buf.width + xx) * 4;
      for (let c = 0; c < 3; c++) {
        buf.data[idx + c] = Math.round(buf.data[idx + c] * (1 - weight) + fgRgb[c] * weight);
      }
    }
  }
}

function drawRomText(buf, protos, text, x, y, scaleX, scaleY, fgRgb, stepCols = 13) {
  const pitch = Math.round(stepCols * scaleX);
  for (let i = 0; i < text.length; i++) {
    drawRomChar(buf, protos, text[i], x + i * pitch, y, scaleX, scaleY, fgRgb);
  }
}

/**
 * Simula imperfeições óticas reais de fotografia de chão de fábrica:
 *  - Inclinação angular da câmara (skewDeg)
 *  - Gradiente de iluminação LCD (vignette)
 *  - Ruído determinístico de sensor (noiseAmp)
 */
function applyCameraOptics(buf, opts = {}) {
  const skewDeg = opts.skewDeg || 0;
  const noiseAmp = opts.noiseAmp !== undefined ? opts.noiseAmp : 4;
  const vignette = opts.vignette !== undefined ? opts.vignette : 0.08;

  const { width: w, height: h, data: src } = buf;
  const out = new Uint8ClampedArray(w * h * 4);
  const rad = (skewDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = w * 0.5;
  const cy = h * 0.5;

  let seed = 133742;
  function nextRand() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 4294967296) * 2 - 1;
  }

  for (let y = 0; y < h; y++) {
    const dy = (y - cy) / cy;
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / cx;
      const sx = Math.round(cx + (x - cx) * cos + (y - cy) * sin);
      const sy = Math.round(cy - (x - cx) * sin + (y - cy) * cos);

      const dIdx = (y * w + x) * 4;
      if (sx < 0 || sx >= w || sy < 0 || sy >= h) {
        out[dIdx] = 35; out[dIdx + 1] = 35; out[dIdx + 2] = 38; out[dIdx + 3] = 255;
        continue;
      }

      const sIdx = (sy * w + sx) * 4;
      const vigFactor = 1 - vignette * (dx * dx + dy * dy);
      const n = nextRand() * noiseAmp;

      for (let c = 0; c < 3; c++) {
        out[dIdx + c] = Math.max(0, Math.min(255, Math.round(src[sIdx + c] * vigFactor + n)));
      }
      out[dIdx + 3] = 255;
    }
  }

  return { width: w, height: h, data: out };
}

/**
 * 1. Renderiza um ecrã completo Fanuc PROG + Quadrante MODAL + Barra Azul Oxxxx + Cursor Amarelo
 */
function renderFullProgAndModalScreen(protos, cfg) {
  const W = 960, H = 720;
  const buf = createLcdBuffer(W, H, [196, 198, 200]);

  // Moldura escura exterior e barra inferior de softkeys (para testar auto-recorte!)
  fillRect(buf, 0, H - 48, W, 48, [45, 48, 52]);

  // Divisória vertical superior entre S/F (esquerda) e quadrante MODAL (direita: x = 532..940, y = 10..226)
  fillRect(buf, 530, 8, 3, 222, [80, 85, 95]);

  if (cfg.modal) {
    const mx = 550;
    const blue = [0, 52, 185];
    const blk = [18, 20, 22];
    // Linha 1: T
    drawRomChar(buf, protos, 'T', mx, 18, 1.3, 1.3, blue);
    drawRomText(buf, protos, String(cfg.modal.T), mx + 36, 18, 1.3, 1.3, blk, 12);
    // Linha 2: D e H
    drawRomChar(buf, protos, 'D', mx, 48, 1.3, 1.3, blue);
    drawRomText(buf, protos, String(cfg.modal.D), mx + 32, 48, 1.3, 1.3, blk, 12);
    drawRomChar(buf, protos, 'H', mx + 170, 48, 1.3, 1.3, blue);
    drawRomText(buf, protos, String(cfg.modal.H), mx + 202, 48, 1.3, 1.3, blk, 12);
    // Linha 3: S e M
    drawRomChar(buf, protos, 'S', mx, 78, 1.3, 1.3, blue);
    drawRomText(buf, protos, String(cfg.modal.S), mx + 32, 78, 1.3, 1.3, blk, 12);
    drawRomChar(buf, protos, 'M', mx + 170, 78, 1.3, 1.3, blue);
    drawRomText(buf, protos, String(cfg.modal.M), mx + 202, 78, 1.3, 1.3, blk, 12);
    // Linha 4: F
    drawRomChar(buf, protos, 'F', mx, 108, 1.3, 1.3, blue);
    drawRomText(buf, protos, String(cfg.modal.F), mx + 32, 108, 1.3, 1.3, blk, 12);
    // Linhas 5 e 6: Matriz G
    if (cfg.modal.gRow1) {
      cfg.modal.gRow1.forEach((g, idx) => {
        drawRomChar(buf, protos, 'G', mx + idx * 92, 144, 1.25, 1.25, blue);
        drawRomText(buf, protos, g, mx + idx * 92 + 22, 144, 1.25, 1.25, blk, 12);
      });
    }
    if (cfg.modal.gRow2) {
      cfg.modal.gRow2.forEach((g, idx) => {
        drawRomChar(buf, protos, 'G', mx + idx * 92, 176, 1.25, 1.25, blue);
        drawRomText(buf, protos, g, mx + idx * 92 + 22, 176, 1.25, 1.25, blk, 12);
      });
    }
  }

  // Barra Azul PROG (y = 240..272, x = 20..940)
  fillRect(buf, 20, 240, 920, 32, [0, 42, 205]);
  if (cfg.programNumber) {
    drawRomText(buf, protos, cfg.programNumber, 36, 246, 1.45, 1.45, [250, 252, 255], 13);
  }
  drawRomText(buf, protos, 'PROG', 240, 246, 1.45, 1.45, [250, 252, 255], 13);

  // Linhas de código PROG com números verdes à esquerda e cursor amarelo opcional
  const lines = cfg.lines || [];
  const startY = 290;
  const rowStep = 36;
  lines.forEach((ln, idx) => {
    const ry = startY + idx * rowStep;
    // Número de sequência verde na margem esquerda (x = 34)
    drawRomText(buf, protos, String(idx + 1), 34, ry, 1.35, 1.4, [0, 168, 45], 12);

    // Cursor amarelo na linha selecionada
    if (cfg.cursorRowIndex === idx) {
      fillRect(buf, 108, ry - 4, 720, 28, [255, 228, 0]);
    }
    drawRomText(buf, protos, ln, 114, ry, 1.45, 1.45, [16, 18, 20], 13);
  });

  return applyCameraOptics(buf, cfg.optics || {});
}

/**
 * 2. Renderiza ecrã TOOL OFFSET (Memória C: NO, GEOM H, WEAR H, GEOM D, WEAR D)
 */
function renderOffsetScreen(protos, rows, optics = {}) {
  const W = 920, H = 560;
  const buf = createLcdBuffer(W, H, [196, 198, 200]);
  fillRect(buf, 0, H - 44, W, 44, [42, 44, 48]);

  // Barra Azul OFFSET
  fillRect(buf, 18, 24, W - 36, 32, [0, 42, 205]);
  drawRomText(buf, protos, 'TOOL OFFSET', 36, 30, 1.45, 1.45, [250, 252, 255], 13);

  rows.forEach((r, idx) => {
    const ry = 82 + idx * 42;
    if (r.highlight) {
      fillRect(buf, 130, ry - 4, 155, 28, [255, 228, 0]);
    }
    drawRomText(buf, protos, r.no, 36, ry, 1.45, 1.45, [0, 52, 185], 13);
    drawRomText(buf, protos, r.geomH, 145, ry, 1.45, 1.45, [16, 18, 20], 13);
    drawRomText(buf, protos, r.wearH, 330, ry, 1.45, 1.45, [16, 18, 20], 13);
    drawRomText(buf, protos, r.geomD, 505, ry, 1.45, 1.45, [16, 18, 20], 13);
    drawRomText(buf, protos, r.wearD, 680, ry, 1.45, 1.45, [16, 18, 20], 13);
  });

  return applyCameraOptics(buf, optics);
}

/**
 * 3. Renderiza ecrã WORK COORDINATES em grelha dupla de 2 colunas (Esquerda: topL, botL | Direita: topR, botR)
 */
function renderWorkTwoColScreen(protos, boxes, optics = {}) {
  const W = 920, H = 580;
  const buf = createLcdBuffer(W, H, [196, 198, 200]);
  fillRect(buf, 0, H - 44, W, 44, [42, 44, 48]);

  // Barra Azul WORK
  fillRect(buf, 18, 24, W - 36, 32, [0, 42, 205]);
  drawRomText(buf, protos, 'WORK', 36, 30, 1.45, 1.45, [250, 252, 255], 13);

  const positions = [
    { x: 40, y: 78 },
    { x: 40, y: 295 },
    { x: 485, y: 78 },
    { x: 485, y: 295 }
  ];

  boxes.slice(0, 4).forEach((box, bIdx) => {
    const pos = positions[bIdx];
    drawRomText(buf, protos, box.title, pos.x, pos.y, 1.45, 1.45, [0, 52, 185], 13);
    ['X', 'Y', 'Z'].forEach((ax, aIdx) => {
      const ay = pos.y + 42 + aIdx * 38;
      drawRomChar(buf, protos, ax, pos.x + 14, ay, 1.45, 1.45, [0, 52, 185]);
      drawRomText(buf, protos, box[ax], pos.x + 115, ay, 1.45, 1.45, [16, 18, 20], 13);
    });
  });

  return applyCameraOptics(buf, optics);
}

module.exports = {
  createLcdBuffer,
  renderFullProgAndModalScreen,
  renderOffsetScreen,
  renderWorkTwoColScreen
};
