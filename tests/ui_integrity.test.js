'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function runUiIntegritySuite(registerTest) {
  registerTest('UI 1: Todos os getElementById(...) em src/app.js existem em index.html', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const appJs = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');

    const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    const appIds = [...appJs.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]);

    assert(appIds.length >= 45, `Poucos IDs encontrados (${appIds.length})`);
    appIds.forEach((id) => {
      assert(htmlIds.has(id), `Elemento #${id} referenciado em src/app.js NÃO existe em index.html!`);
    });
  });

  registerTest('UI 2: Todos os recursos referenciados em index.html, manifest.json e sw.js existem nas novas pastas', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
    const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

    const localRefs = [...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map((m) => m[1]);
    assert(localRefs.length >= 6);
    localRefs.forEach((rel) => {
      assert(fs.existsSync(path.join(ROOT, rel)), `Ficheiro referenciado em index.html não encontrado: ${rel}`);
    });

    manifest.icons.forEach((ic) => {
      const cleanRel = ic.src.replace(/^\.\//, '');
      assert(fs.existsSync(path.join(ROOT, cleanRel)), `Ícone em falta no manifest.json: ${ic.src}`);
    });

    const swAssets = [...swJs.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
    assert(swAssets.length >= 8);
    swAssets.forEach((rel) => {
      assert(fs.existsSync(path.join(ROOT, rel)), `Recurso Service Worker em falta: ${rel}`);
    });
  });

  registerTest('UI 3: Estética minimalista — zero emojis em index.html, css/styles.css e src/app.js', () => {
    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
    // Permitir apenas o caractere técnico '✓' (\u2713) na checkbox minimalista
    ['index.html', 'css/styles.css', 'src/app.js'].forEach((rel) => {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\u2713/g, '');
      assert(!emojiRegex.test(content), `Encontrado emoji proibido em ${rel}!`);
    });
  });

  registerTest('UI 4: Exemplos integrados em src/app.js validam conforme esperado', () => {
    const appJs = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
    const cleanMatch = appJs.match(/const SAMPLE_CLEAN_CAM = `([\s\S]*?)`;/);
    const errMatch = appJs.match(/const SAMPLE_WITH_ERRORS = `([\s\S]*?)`;/);
    assert(cleanMatch && errMatch);

    const cleanRep = global.FanucAnalyzer.analyzeFanucCode(cleanMatch[1]);
    assert.strictEqual(cleanRep.counts.errors, 0, 'SAMPLE_CLEAN_CAM deve ter 0 erros');
    assert.strictEqual(cleanRep.counts.warnings, 0, 'SAMPLE_CLEAN_CAM deve ter 0 avisos');
    assert.strictEqual(cleanRep.tools.length, 3);

    const errRep = global.FanucAnalyzer.analyzeFanucCode(errMatch[1]);
    assert(errRep.counts.errors >= 5, 'SAMPLE_WITH_ERRORS deve demonstrar múltiplos alarmes críticos');
  });

  registerTest('UI 5: Execução interativa completa de src/app.js (Mapa XY/XZ, Filtros, Calculadoras e Auditoria) sem exceções', () => {
    const vm = require('vm');
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const allIds = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);

    function makeMockCtx() {
      return {
        clearRect() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
        stroke() {}, fill() {}, arc() {}, save() {}, restore() {}, setLineDash() {},
        fillText() {}, drawImage() {}, putImageData() {},
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
      };
    }

    const elements = new Map();
    function makeEl(id = '', tag = 'DIV') {
      const listeners = {};
      const classes = new Set();
      const el = {
        id,
        tagName: tag,
        value: id === 'paramEnforceTHD' ? '1' : (id === 'paramDpiMode' ? '0' : (id === 'paramArcTol' ? '0.020' : '')),
        checked: true,
        innerHTML: '',
        textContent: '',
        width: 720,
        height: 300,
        style: {},
        dataset: {},
        options: [{ value: 'G54' }, { value: 'G55' }],
        classList: {
          add: (...c) => c.forEach((x) => classes.add(x)),
          remove: (...c) => c.forEach((x) => classes.delete(x)),
          toggle: (c, force) => (force === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (force ? classes.add(c) : classes.delete(c))),
          contains: (c) => classes.has(c)
        },
        addEventListener: (ev, fn) => {
          listeners[ev] = listeners[ev] || [];
          listeners[ev].push(fn);
        },
        trigger: (ev) => (listeners[ev] || []).forEach((fn) => fn({ target: el })),
        click: () => el.trigger('click'),
        focus() {},
        scrollIntoView() {},
        appendChild(opt) { el.options.push(opt); },
        getContext: () => makeMockCtx(),
        querySelectorAll: () => []
      };
      return el;
    }

    allIds.forEach((id) => elements.set(id, makeEl(id)));
    // Preencher defaults numéricos das calculadoras
    elements.get('millDiamInput').value = '10';
    elements.get('millVcInput').value = '180';
    elements.get('millTeethInput').value = '4';
    elements.get('millFzInput').value = '0.06';
    elements.get('millProfileRInput').value = '5';
    elements.get('millAeInput').value = '0.20';
    elements.get('tapRpmInput').value = '400';

    const planeBtns = [makeEl('', 'BUTTON'), makeEl('', 'BUTTON')];
    planeBtns[0].dataset.planeView = 'XY';
    planeBtns[1].dataset.planeView = 'XZ';
    elements.get('toolpathPlaneGroup').querySelectorAll = () => planeBtns;

    const filterBtns = ['all', 'error', 'warning'].map((f) => {
      const b = makeEl('', 'BUTTON');
      b.dataset.issueFilter = f;
      return b;
    });
    elements.get('issueFilterGroup').querySelectorAll = () => filterBtns;

    const sandbox = {
      window: null,
      document: {
        getElementById: (id) => elements.get(id) || makeEl(id),
        querySelectorAll: () => [],
        querySelector: () => null,
        createElement: (tag) => makeEl('', tag.toUpperCase())
      },
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      navigator: {},
      alert: () => {},
      FanucVision: global.FanucVision,
      FanucAnalyzer: global.FanucAnalyzer,
      FanucCrossCheck: global.FanucCrossCheck,
      console
    };
    sandbox.window = sandbox;
    sandbox.window.scrollTo = () => {};
    sandbox.window.addEventListener = () => {};

    const appCode = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
    vm.runInNewContext(appCode, sandbox, { filename: 'src/app.js' });

    // 1. Verificar que ambas as calculadoras renderizaram no arranque
    assert(elements.get('millCalcResult').innerHTML.includes('Crista teórica'), 'Calculadora CAM não renderizou!');
    assert(elements.get('tapCalcResult').innerHTML.includes('M29'), 'Calculadora G84 não renderizou!');

    // 2. Clicar em Exemplo CAM Molde -> deve renderizar percurso XY, ferramentas e tempo estimado
    elements.get('btnSampleClean').click();
    assert(elements.get('diagCounts').innerHTML.includes('Tempo est.'), 'Faltou Tempo est. no banner!');
    assert(elements.get('toolpathStatsBar').innerHTML.includes('Curso Corte'), 'Mapa de percurso não atualizou estatísticas!');

    // 3. Alternar vista para Perfil XZ
    planeBtns[1].click();
    assert(elements.get('toolpathStatsBar').innerHTML.includes('Z mín -28.500 mm'));

    // 4. Clicar em Exemplo com Alarmes e filtrar por Alarmes / Avisos
    elements.get('btnSampleErrors').click();
    assert(elements.get('issuesList').innerHTML.includes('PS0007'));
    filterBtns[1].click(); // Apenas alarmes
    filterBtns[2].click(); // Apenas avisos
    filterBtns[0].click(); // Todas

    // 5. Simular Conflito Máquina (Auditoria Cruzada completa)
    elements.get('btnLoadSampleAudit').click();
    assert(elements.get('panelCrossFindingsList').innerHTML.includes('OFFSET-H-ZERO'));
    assert(elements.get('panelCrossFindingsList').innerHTML.includes('RESTART-TOOL-MISMATCH'));
  });
}

module.exports = { runUiIntegritySuite };
