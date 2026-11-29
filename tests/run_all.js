'use strict';

const { runVisionSuite } = require('./vision.test');
const { runAnalyzerSuite } = require('./analyzer.test');
const { runCrossCheckSuite } = require('./cross_check.test');
const { runUiIntegritySuite } = require('./ui_integrity.test');

const tests = [];
function registerTest(name, fn) {
  tests.push({ name, fn });
}

runVisionSuite(registerTest);
runAnalyzerSuite(registerTest);
runCrossCheckSuite(registerTest);
runUiIntegritySuite(registerTest);

console.log('========================================================================');
console.log(' FANUC ISO V5 — BATERIA COMPLETA DE ENGENHARIA (VISION · ISO · CROSS · UI)');
console.log('========================================================================');

let passed = 0;
let failed = 0;
const tStart = performance.now();

for (const t of tests) {
  const t0 = performance.now();
  try {
    t.fn();
    const dt = (performance.now() - t0).toFixed(1);
    passed++;
    console.log(`  [PASS] ${t.name} (${dt} ms)`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${t.name}`);
    console.error(`         -> ${err && err.stack ? err.stack.split('\n').slice(0, 3).join('\n            ') : err}`);
  }
}

const totalMs = (performance.now() - tStart).toFixed(1);
console.log('------------------------------------------------------------------------');
console.log(` Resultado: ${passed}/${tests.length} aprovados · ${failed} falhados · Tempo total: ${totalMs} ms`);
console.log('========================================================================');

if (failed > 0) {
  process.exit(1);
}
