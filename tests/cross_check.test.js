'use strict';

const assert = require('assert');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
require(path.join(ROOT, 'src/analyzer.js'));
require(path.join(ROOT, 'src/cross_check.js'));

const { analyzeFanucCode } = global.FanucAnalyzer;
const { parseOffsetTableText, parseWorkTableText, runCrossVerification } = global.FanucCrossCheck;

function runCrossCheckSuite(registerTest) {
  registerTest('CrossCheck 1: Parsers resilientes a ruído OCR (vírgulas, O->0, 01 654->G54) e Memórias A, B e C', () => {
    const memC = parseOffsetTableText('O14   142,85O   -O.15O   8.OOO   O.OOO');
    assert.strictEqual(memC.memoryType, 'C');
    const r14 = memC.rowsMap.get(14);
    assert(r14 && Math.abs(r14.geomH - 142.85) < 0.001 && Math.abs(r14.wearH - (-0.15)) < 0.001);

    const memBDual = parseOffsetTableText('001  120.500  0.000   002  145.200  -0.020');
    assert.strictEqual(memBDual.memoryType, 'B');
    assert.strictEqual(memBDual.rows.length, 2);

    const memADual = parseOffsetTableText('001  120.500   002  145.200');
    assert.strictEqual(memADual.memoryType, 'A');
    assert.strictEqual(memADual.rows.length, 2);

    const wrk = parseWorkTableText('00 EXT\nX O.OOO\nY O.OOO\nZ -1,25O\n01 654\nX -15O.4OO\nY 8O.2OO\nZ -31O.OOO');
    assert(wrk.originsMap.get('EXT') && Math.abs(wrk.originsMap.get('EXT').Z - (-1.25)) < 0.001);
    assert(wrk.originsMap.get('G54') && Math.abs(wrk.originsMap.get('G54').X - (-150.4)) < 0.001);
  });

  registerTest('CrossCheck 2: Deteção de WEAR excessivo (INPUT vs +INPUT), GEOM H duplicado, H=0 e D vs Raio CAM', () => {
    const prog = analyzeFanucCode([
      'O5001',
      '(DIA= 16.0 RC= 0.0)',
      'T1 M06',
      'G00 G90 G54 G43 H1 X0. Y0. Z50. S3500 M03',
      'G01 G41 D1 X10. Y0. F1000.',
      'G01 G40 X0. Y0.',
      'G91 G28 Z0.',
      'G90',
      'T2 M06',
      'G00 G90 G54 G43 H2 X0. Y0. Z50. S3000 M03',
      'G91 G28 Z0.',
      'G90',
      'T3 M06',
      'G00 G90 G54 G43 H3 X0. Y0. Z50. S3000 M03',
      'M30'
    ].join('\n'));

    const cross = runCrossVerification(prog, {
      offsetText: [
        '001  145.125   5.200   5.000   0.000', // WEAR H > 2.0mm + D1=5.0mm para fresa Ø16 (R=8)!
        '002  145.125   0.000   6.000   0.000', // GEOM H idêntico ao #001 (145.125)!
        '003    0.000   0.000   4.000   0.000'  // H3 = 0.000!
      ].join('\n'),
      workText: '00 EXT X0. Y0. Z-0.5\nG54 X0. Y0. Z0.'
    });

    const codes = cross.findings.map((f) => f.code);
    assert(codes.includes('OFFSET-WEAR-LARGE'), 'Faltou OFFSET-WEAR-LARGE');
    assert(codes.includes('OFFSET-D-CAM-MISMATCH'), 'Faltou OFFSET-D-CAM-MISMATCH');
    assert(codes.includes('OFFSET-DUP-H'), 'Faltou OFFSET-DUP-H');
    assert(codes.includes('OFFSET-H-ZERO'), 'Faltou OFFSET-H-ZERO');
    assert(codes.includes('WORK-EXT-NONZERO'), 'Faltou WORK-EXT-NONZERO');
    assert(codes.includes('WORK-WCS-ZERO'), 'Faltou WORK-WCS-ZERO');
  });

  registerTest('CrossCheck 3: Recomeço a meio do programa (Plano G17/G18, G94/G95, G41/G40, G43/G49, Ferramenta e Spindle)', () => {
    const prog = analyzeFanucCode([
      'O5002',
      'G90 G21 G17 G40 G49 G80 G69',
      'T10 M06',
      'G00 G90 G54 X-20. Y0. S4000 M03',
      'G43 H10 Z30.',
      'G95',
      'G18',
      'G01 G41 D10 X0. Z0. F0.15',
      'G03 X20. Z0. I10. K0.',
      'G01 G40 X30. Z10.',
      'G17 G94',
      'M30'
    ].join('\n'));

    // Simular cursor posicionado na linha 9 (G03 no plano G18, em G95, com G41 ativo e T10!) enquanto máquina após RESET está em T1, G49, G17, G94, G40, M5!
    const cross = runCrossVerification(prog, {
      cursorLineNumber: 9,
      modalText: 'T1 H0 D0 S0 M5 F1000 G01 G17 G90 G94 G40 G49 G54 G80 G69'
    });

    const codes = cross.findings.map((f) => f.code);
    assert(codes.includes('RESTART-TOOL-MISMATCH'), 'Faltou RESTART-TOOL-MISMATCH');
    assert(codes.includes('RESTART-G49-ACTIVE'), 'Faltou RESTART-G49-ACTIVE');
    assert(codes.includes('RESTART-PLANE-MISMATCH'), 'Faltou RESTART-PLANE-MISMATCH');
    assert(codes.includes('RESTART-FEEDMODE-MISMATCH'), 'Faltou RESTART-FEEDMODE-MISMATCH');
    assert(codes.includes('RESTART-NRC-INACTIVE'), 'Faltou RESTART-NRC-INACTIVE');
    assert(codes.includes('RESTART-SPINDLE-OFF'), 'Faltou RESTART-SPINDLE-OFF');
  });
}

module.exports = { runCrossCheckSuite };
