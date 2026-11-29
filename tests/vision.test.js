'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
require(path.join(ROOT, 'src/vision.js'));
require(path.join(ROOT, 'src/analyzer.js'));
require(path.join(ROOT, 'src/cross_check.js'));

const { FANUC_ROM_PROTOS, preprocessFanucPhoto, recognizeOffsetScreen, recognizeWorkScreen, recognizeModalScreen } = global.FanucVision;
const { analyzeFanucCode } = global.FanucAnalyzer;
const { parseOffsetTableText, parseWorkTableText, runCrossVerification } = global.FanucCrossCheck;
const { renderFullProgAndModalScreen, renderOffsetScreen, renderWorkTwoColScreen } = require('./helpers/lcd_simulator');

function runVisionSuite(registerTest) {
  registerTest('Vision 1: Ecrã completo PROG + MODAL com skew (-1.1°), vinheta, ruído, nºs verdes e cursor amarelo', () => {
    const img = renderFullProgAndModalScreen(FANUC_ROM_PROTOS, {
      programNumber: 'O2450',
      cursorRowIndex: 4, // N15 T14 M6 ; -> linha 6 contando O2450!
      lines: [
        'N11 G90 G00 G21 G80 G40 G17 G49 ;',
        'N12 G54 ;',
        'N13 G05.1 Q0 ;',
        'N14 T14 M6 ;',
        'N15 S3200 M03 ;',
        'N16 G00 G90 G43 H14 X0. Y0. Z25. ;',
        'N17 G01 Z-5.5 F850. ;'
      ],
      modal: {
        T: 2,
        D: 2,
        H: 2,
        S: 0,
        M: 5,
        F: 1200,
        gRow1: ['00', '17', '40', '55'],
        gRow2: ['80', '49', '90', '98']
      },
      optics: { skewDeg: -1.1, vignette: 0.09, noiseAmp: 5 }
    });

    const res = preprocessFanucPhoto(img, { autoCrop: true, highContrast: true });
    assert.strictEqual(res.headerProgNumber, 'O2450');
    assert.strictEqual(res.cursorLineNumber, 6, `Cursor esperado na linha 6, obtido ${res.cursorLineNumber}`);
    assert(res.recognizedText.includes('N14 T14 M6 ;'), `Texto reconhecido incorreto:\n${res.recognizedText}`);
    assert(res.recognizedText.includes('N16 G00 G90 G43 H14 X0. Y0. Z25. ;'), `Falha na linha G43:\n${res.recognizedText}`);
    assert(!/^\d\s+N11/m.test(res.recognizedText), 'Números verdes de sequência não foram filtrados!');

    assert(res.extractedModal, 'Quadrante MODAL não extraído!');
    assert.strictEqual(res.extractedModal.T, 2);
    assert.strictEqual(res.extractedModal.H, 2);
    assert(res.extractedModal.gCodes.includes('G55'));
    assert(res.extractedModal.gCodes.includes('G49'));

    // Cruzar imediatamente foto extraída com auditoria de recomeço (Cursor em N15 S3200 M03 com T2 ativa na máquina em vez de T14!)
    const staticRep = analyzeFanucCode(res.recognizedText);
    assert.strictEqual(staticRep.counts.errors, 0, `Erros estáticos falsos: ${JSON.stringify(staticRep.issues)}`);
    const cross = runCrossVerification(staticRep, {
      cursorLineNumber: res.cursorLineNumber,
      modalParsed: res.extractedModal
    });
    assert(cross.findings.some((f) => f.code === 'RESTART-TOOL-MISMATCH'), 'Deveria detetar T2 na máquina vs T14 exigida no cursor!');
    assert(cross.findings.some((f) => f.code === 'RESTART-WCS-MISMATCH'), 'Deveria detetar G55 na máquina vs G54 do programa!');
  });

  registerTest('Vision 2: Leitura ótica de tabela TOOL OFFSET (Memória C) com célula selecionada a amarelo e ruído', () => {
    const offsetImg = renderOffsetScreen(FANUC_ROM_PROTOS, [
      { no: '001', geomH: '142.850', wearH: '-0.120', geomD: '8.000', wearD: '0.000' },
      { no: '014', geomH: '168.400', wearH: '0.000', geomD: '8.000', wearD: '-0.015', highlight: true },
      { no: '024', geomH: '0.000', wearH: '0.000', geomD: '5.000', wearD: '0.000' }
    ], { skewDeg: 0.8, vignette: 0.07, noiseAmp: 4 });

    const ocrRes = recognizeOffsetScreen(offsetImg);
    const parsed = parseOffsetTableText(ocrRes.text);

    assert.strictEqual(parsed.memoryType, 'C', `Esperava Memória C, obteve ${parsed.memoryType} em:\n${ocrRes.text}`);
    assert.strictEqual(parsed.rows.length, 3);
    const r14 = parsed.rowsMap.get(14);
    assert(r14, 'Registo #014 não lido!');
    assert(Math.abs(r14.geomH - 168.4) < 0.001);
    assert(Math.abs(r14.wearD - (-0.015)) < 0.001);
    assert(Math.abs(r14.totalD - 7.985) < 0.001);
  });

  registerTest('Vision 3: Leitura ótica de ecrã WORK em grelha dupla de 2 colunas (00 EXT, G54, G55, G56)', () => {
    const workImg = renderWorkTwoColScreen(FANUC_ROM_PROTOS, [
      { title: '00 EXT', X: '0.000', Y: '0.000', Z: '-0.500' },
      { title: '01 G54', X: '-215.400', Y: '92.150', Z: '-348.200' },
      { title: '02 G55', X: '110.000', Y: '-45.000', Z: '-312.000' },
      { title: '03 G56', X: '0.000', Y: '0.000', Z: '0.000' }
    ], { skewDeg: -0.7, vignette: 0.06, noiseAmp: 3 });

    const ocrWork = recognizeWorkScreen(workImg);
    assert.strictEqual(ocrWork.layout, '2-col-boxes', `Layout incorreto: ${ocrWork.layout}\n${ocrWork.text}`);

    const parsedWork = parseWorkTableText(ocrWork.text);
    const ext = parsedWork.originsMap.get('EXT');
    const g54 = parsedWork.originsMap.get('G54');
    const g55 = parsedWork.originsMap.get('G55');
    const g56 = parsedWork.originsMap.get('G56');

    assert(ext && Math.abs(ext.Z - (-0.5)) < 0.001, `EXT incorreto: ${JSON.stringify(ext)}`);
    assert(g54 && Math.abs(g54.X - (-215.4)) < 0.001 && Math.abs(g54.Z - (-348.2)) < 0.001, `G54 incorreto: ${JSON.stringify(g54)}`);
    assert(g55 && Math.abs(g55.X - 110.0) < 0.001 && Math.abs(g55.Y - (-45.0)) < 0.001, `G55 incorreto: ${JSON.stringify(g55)}`);
    assert(g56 && g56.X === 0 && g56.Y === 0 && g56.Z === 0, `G56 incorreto: ${JSON.stringify(g56)}`);
  });

  registerTest('Vision 4: Leitura ótica de página alargada WORK G54.1 (caixas 01 P01 .. 04 P04)', () => {
    const workExtImg = renderWorkTwoColScreen(FANUC_ROM_PROTOS, [
      { title: '01 P01', X: '-120.500', Y: '40.250', Z: '-290.000' },
      { title: '02 P02', X: '85.000', Y: '40.250', Z: '-290.000' },
      { title: '03 P03', X: '-120.500', Y: '-95.000', Z: '-290.000' },
      { title: '04 P04', X: '0.000', Y: '0.000', Z: '0.000' }
    ], { skewDeg: 0.5, noiseAmp: 3 });

    const ocrWork = recognizeWorkScreen(workExtImg);
    assert.strictEqual(ocrWork.layout, '2-col-boxes');
    const parsedWork = parseWorkTableText(ocrWork.text);
    const p1 = parsedWork.originsMap.get('G54.1 P1');
    const p3 = parsedWork.originsMap.get('G54.1 P3');
    assert(p1 && Math.abs(p1.X - (-120.5)) < 0.001, `G54.1 P1 falhou: ${JSON.stringify(p1)}`);
    assert(p3 && Math.abs(p3.Y - (-95.0)) < 0.001, `G54.1 P3 falhou: ${JSON.stringify(p3)}`);
  });

  registerTest('Vision 5: Reconhecimento de quadrante MODAL 5-eixos (G43.4 TCPC + G68.2)', () => {
    const img5ax = renderFullProgAndModalScreen(FANUC_ROM_PROTOS, {
      programNumber: 'O3100',
      lines: ['N10 G43.4 H2 Z50. ;'],
      modal: {
        T: 2, D: 0, H: 2, S: 10000, M: 3, F: 3000,
        gRow1: ['01', '17', '40', '54'],
        gRow2: ['80', '43.4', '90', '68.2']
      }
    });
    const mod = recognizeModalScreen(img5ax);
    assert(mod, 'Falhou leitura MODAL 5 eixos');
    assert.strictEqual(mod.T, 2);
    assert.strictEqual(mod.S, 10000);
    assert(mod.gCodes.includes('G43.4'), `G43.4 em falta em ${JSON.stringify(mod.gCodes)}`);
    assert(mod.gCodes.includes('G68.2'), `G68.2 em falta em ${JSON.stringify(mod.gCodes)}`);
  });
}

module.exports = { runVisionSuite };
