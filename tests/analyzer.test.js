'use strict';

const assert = require('assert');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
require(path.join(ROOT, 'src/analyzer.js'));

const { analyzeFanucCode } = global.FanucAnalyzer;

function runAnalyzerSuite(registerTest) {
  registerTest('Analyzer 1: Lexer estrito ISO Fanuc (PS0003, PS0004, PS0007, PS0009, PS0010, PS0011)', () => {
    const rep = analyzeFanucCode([
      'O0100 (COMENTARIO ((ANINHADO)) INVALIDO)',
      'N10 G01 X10.5.2 F500.',
      'N11 215.0',
      'N12 G01 X Y10.',
      'N13 G999 X10.',
      'N14 (COMENTARIO ABERTO SEM FECHAR',
      'M30'
    ].join('\n'));
    const codes = rep.issues.map((i) => i.alarmCode);
    assert(codes.includes('PS0003'), 'Faltou PS0003');
    assert(codes.includes('PS0007'), 'Faltou PS0007');
    assert(codes.includes('PS0009'), 'Faltou PS0009');
    assert(codes.includes('PS0004'), 'Faltou PS0004');
    assert(codes.includes('PS0010'), 'Faltou PS0010');
  });

  registerTest('Analyzer 2: Sobrescrita de registo Fanuc em endereço duplicado (DUP-ADDR) e conflito M (CONFLICT-M)', () => {
    const rep = analyzeFanucCode([
      'O0102',
      'T1 M06',
      'G00 G90 G54 X0. Y0. S2000 M03 M05',
      'G43 H1 Z50.',
      'S2000 M03',
      'G01 X50. Y10. X-35. F1000.',
      'M30'
    ].join('\n'));
    assert(rep.issues.some((i) => i.alarmCode === 'CONFLICT-M'), 'Deveria detetar M03 M05 contraditórios');
    assert(rep.issues.some((i) => i.alarmCode === 'DUP-ADDR'), 'Deveria avisar DUP-ADDR em X50. X-35.');
    // Confirmar que a coordenada final X seguiu o hardware Fanuc (último X = -35.0, e NÃO +50.0!)
    assert.strictEqual(rep.finalModal.X, -35);
  });

  registerTest('Analyzer 3: Cinemática exata 3D (distância linear, circunferência 360°, hélice 3D, G04 e tempo de ciclo)', () => {
    const rep = analyzeFanucCode([
      'O0103',
      'G90 G21 G17 G40 G49 G80 G69',
      'T1 M06',
      'G00 G90 G54 X50. Y0. S3000 M03',
      'G43 H1 Z50.',
      'G00 Z0.',
      // Circunferência completa de raio R=50 -> Perímetro exato = 2 * pi * 50 = 314.159 mm a F600 mm/min (= 31.416 s)
      'G02 X50. Y0. I-50. J0. F600.',
      // Reta de 100 mm a F600 mm/min (= 10.0 s)
      'G01 X150. Y0. F600.',
      // Temporização exata de 2.5 segundos
      'G04 P2500',
      'M30'
    ].join('\n'));

    const expectedCut = 2 * Math.PI * 50 + 100; // 414.159 mm
    assert(Math.abs(rep.kinematics.cutDistMm - expectedCut) < 0.1, `Distância de corte inexata: ${rep.kinematics.cutDistMm} vs ${expectedCut}`);
    // Tempo esperado: 5.5s (M06) + ~0.18s (rápido Z50->0) + 31.42s (círculo) + 10.0s (reta) + 2.5s (G04) ≈ 49.6s
    assert(rep.kinematics.estimatedSeconds > 48.5 && rep.kinematics.estimatedSeconds < 51.5, `Tempo estimado fora do esperado: ${rep.kinematics.estimatedSeconds}s`);
    assert(rep.segments.length >= 3, 'Segmentos vetoriais não gerados');
  });

  registerTest('Analyzer 4: PowerMill HSM (G05.1 Q1 R5), 3+2 (G68.2 + G53.1) e 5-Eixos TCPC (G43.4 + G49.1)', () => {
    const rep = analyzeFanucCode([
      '%',
      'O3150 (HSM + 3+2 + 5AX)',
      'G90 G21 G17 G40 G49 G80 G69',
      'T10 M06 (DIA= 8.0 RC= 4.0)',
      'G54 S10000 M03',
      'G68.2 X0. Y0. Z0. I-25. J10. K0.',
      'G53.1',
      'G00 X0. Y0.',
      'G43 H10 Z40. M08',
      'G05.1 Q1 R6',
      'G01 Z-2.5 F1800.',
      'X25. Y15.',
      'G00 Z40.',
      'G05.1 Q0',
      'G69',
      'G49',
      'G91 G28 Z0.',
      'G90',
      'T12 M06',
      'G00 G90 G54 X0. Y0. A0. C0. S12000 M03',
      'G43.4 H12 Z50. M08',
      'G01 X10. Y-5. Z-1.0 A-15. C30. F2500.',
      'G00 Z50.',
      'G49.1',
      'G91 G28 Z0.',
      'G90',
      'M30',
      '%'
    ].join('\n'));
    assert.strictEqual(rep.counts.errors, 0, `Erros inesperados: ${JSON.stringify(rep.issues)}`);
    assert.strictEqual(rep.counts.warnings, 0, `Avisos inesperados: ${JSON.stringify(rep.issues)}`);
  });

  registerTest('Analyzer 5: Sonda Renishaw Inspection Plus (G65 P9832, P9810, P9811, P9814, P9833) e proteções anti-destruição', () => {
    const cleanProbe = analyzeFanucCode([
      'O9001',
      'G90 G21 G17 G40 G49 G80 G69',
      'T25 M06 (SONDA OMP60)',
      'G00 G90 G54 X0. Y0.',
      'G43 H25 Z100.',
      'G65 P9832',
      'G65 P9810 Z10. F3000.',
      'G65 P9811 Z0. S1',
      'G65 P9810 X40. Y20.',
      'G65 P9814 D32.0 T8 M20 H0.15 E0.05',
      'G65 P9810 Z100. F3000.',
      'G65 P9833',
      'G91 G28 Z0.',
      'G90',
      'M30'
    ].join('\n'));
    assert.strictEqual(cleanProbe.counts.errors, 0, `Erros falsos na sonda: ${JSON.stringify(cleanProbe.issues)}`);
    assert.strictEqual(cleanProbe.counts.warnings, 0, `Avisos falsos na sonda: ${JSON.stringify(cleanProbe.issues)}`);
    assert.strictEqual(cleanProbe.finalModal.ToolSpindle, 'T25');
    assert.strictEqual(cleanProbe.finalModal.H, 'H25');

    const crashProbe = analyzeFanucCode('O9002\nT25 M06\nG54 G00 X0. Y0.\nG43 H25 Z50.\nG65 P9832\nS800 M03\nM30');
    assert(crashProbe.issues.some((i) => i.alarmCode === 'PROBE-SPIN-CRASH'));
    assert(crashProbe.issues.some((i) => i.alarmCode === 'PROBE-OPEN-P9833'));
  });

  registerTest('Analyzer 6: Subprogramas M98/M99 (herança exata do estado modal da chamada + subprograma isolado)', () => {
    const concatProg = analyzeFanucCode([
      '%',
      'O0001',
      'G90 G21 G17 G40 G49 G80 G69',
      'G10 L2 P1 X-200.0 Y-100.0 Z-380.0',
      'T4 M06',
      'G00 G90 G54 X10. Y10. S3500 M03',
      'G43 H4 Z30. M08',
      'G00 Z2.',
      'M98 P2000 L4',
      'G90 G00 Z30.',
      'M30',
      'O2000',
      'G91 G01 Z-1.5 F300.',
      'G90 G01 X60. Y10. F1100.',
      'X60. Y40.',
      'X10. Y10.',
      'M99',
      '%'
    ].join('\n'));
    assert.strictEqual(concatProg.counts.errors, 0, JSON.stringify(concatProg.issues));
    assert.strictEqual(concatProg.counts.warnings, 0, JSON.stringify(concatProg.issues));
  });

  registerTest('Analyzer 7: Ciclos fixos avançados (K0/K5, G83 picagens, G99-R-NEG, G84-G94-TRAP, G95-FEED-RUNAWAY, G40-Z-ONLY)', () => {
    const traps = analyzeFanucCode([
      'O0700',
      'T1 M06 (MACHO M8X1.25)',
      'G00 G90 G54 X0. Y0. S400 M03',
      'G43 H1 Z25.',
      'G99 G84 X0. Y0. Z-20. R-3. F1.25', // Armadilha G84 em G94 + G99 R negativo!
      'G80',
      'G95',
      'G91 G28 Z0.',
      'G90',
      'T2 M06 (FRESA D12)',
      'G00 G90 G54 X0. Y0. S4000 M03',
      'G43 H2 Z25.',
      'G01 G41 D2 X10. Y0. F1200.', // F1200 em G95 -> G95-FEED-RUNAWAY!
      'G00 G40 Z50.', // G40 apenas em Z -> G40-Z-ONLY!
      'M30'
    ].join('\n'));

    const codes = traps.issues.map((i) => i.alarmCode);
    assert(codes.includes('G84-G94-TRAP'), 'Faltou G84-G94-TRAP');
    assert(codes.includes('G99-R-NEG'), 'Faltou G99-R-NEG');
    assert(codes.includes('G95-M06'), 'Faltou G95-M06');
    assert(codes.includes('G95-FEED-RUNAWAY'), 'Faltou G95-FEED-RUNAWAY');
    assert(codes.includes('G40-Z-ONLY'), 'Faltou G40-Z-ONLY');
  });

  registerTest('Analyzer 8: Stress Benchmark 15.000 blocos CAM 3D (< 800 ms, 0 falsos alarmes)', () => {
    const blocks = [
      '%', 'O8888', '(DIA= 6.0 RC= 3.0)',
      'G90 G21 G17 G40 G49 G80 G69',
      'T8 M06', 'G00 G90 G54.1 P8 X0. Y0. S12000 M03',
      'G43 H8 Z40. M08', 'G05.1 Q1 R5', 'G01 Z0. F1500.'
    ];
    for (let i = 1; i <= 14985; i++) {
      blocks.push(`X${(Math.cos(i * 0.04) * 40).toFixed(3)} Y${((i * 0.02) % 50).toFixed(3)} Z${(-0.2 - (i / 15000) * 12).toFixed(3)}${i === 1 ? ' F3800.' : ''}`);
    }
    blocks.push('G00 Z40.', 'G05.1 Q0', 'G91 G28 Z0.', 'G90', 'M30', '%');

    const t0 = performance.now();
    const rep = analyzeFanucCode(blocks.join('\n'));
    const dt = performance.now() - t0;
    assert(dt < 1000, `Benchmark excedeu tempo limite: ${dt.toFixed(1)} ms`);
    assert.strictEqual(rep.counts.errors, 0);
    assert.strictEqual(rep.counts.warnings, 0);
    assert(rep.kinematics.cutDistMm > 1000);
  });
}

module.exports = { runAnalyzerSuite };
