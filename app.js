/**
 * Fanuc ISO — Interface Técnica V4 (Análise Estática + Auditoria Cruzada MODAL / OFFSET / WORK)
 */

(function () {
  'use strict';

  const SAMPLE_WITH_ERRORS = `O0200 (TESTE TECNICO DE ALARMES FANUC 0I-MF)
N10 G90 G00 G21 G80 G40 G17 G49
N11 G54
N12 G05.1 Q0
N13 ( DIA= 16.0 RC= 0.0)
N14 T14 M6
N15 T24
N16 S1331 M03
N17 G00 G90 G43 H1 X0. Y0. Z15 (ERRO T14!=H1 + Z15 SEM PONTO = 0.015MM!)
N18 G05.1 Q1
N19 G01 Z-10. F1200.
N20 G02 G41 D14 X20. Y20. I15. J0. (PS0034 G41 EM ARCO + PS0020 ERRO RAIO!)
N21 G04 P1.5 (PS0007 PONTO PROIBIDO EM P!)
N22 G90 G28 Z0. (COLISAO G28 EM MODO ABSOLUTO G90 + PS5110 AICC ATIVO!)
N23 M30`;

  const SAMPLE_CLEAN_CAM = `O2045 (CAVIDADE MOLDE - POWERMILL POS FANUC)
N10 G90 G00 G21 G80 G40 G17 G49
N11 G55
N12 G05.1 Q0
N13 ( DIA= 16.0 RC= 0.8)
N14 T1 M06
N15 T5
N16 S3800 M03
N17 G00 G90 G43 H1 X-20. Y0. Z50. M08
N18 G00 Z3.
N19 G05.1 Q1
N20 G01 Z-28.5 F500.
N21 G01 X0. Y0. F1400.
N22 G02 X20. Y20. I20. J0.
N23 G01 X65. Y20.
N24 G05.1 Q0
N25 G00 Z50. M09
N26 G91 G28 Z0.
N27 G90

N28 ( DIA= 6.8 RC= 0.0)
N29 T5 M06
N30 T6
N31 S2200 M03
N32 G00 G90 G55 G43 H5 X15. Y15. Z50. M08
N33 G98 G83 Z-24. R2. Q4. F280.
N34 X55. Y15.
N35 G80
N36 G00 Z50. M09
N37 G91 G28 Z0.
N38 G90

N39 ( MACHO M8X1.25)
N40 T6 M06
N41 G00 G90 G55 G43 H6 X15. Y15. Z50. M08
N42 M29 S400
N43 G98 G84 Z-18. R3. F500.
N44 X55. Y15.
N45 G80
N46 G00 Z100. M09
N47 G91 G28 Z0.
N48 G90
N49 M30`;

  let lastAnalysis = null;
  let lastCrossReport = null;
  let loadedOcrImage = null;
  let currentVisionResult = null;
  let tesseractWorker = null;
  let checkedState = {};

  // Elementos DOM principais
  const navBtns = document.querySelectorAll('.nav-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');
  const headerStatusPill = document.getElementById('headerStatusPill');
  const headerStatusText = document.getElementById('headerStatusText');
  const navBadgeIssues = document.getElementById('navBadgeIssues');

  const gcodeInput = document.getElementById('gcodeInput');
  const cameraInput = document.getElementById('cameraInput');
  const galleryInput = document.getElementById('galleryInput');
  const ncFileInput = document.getElementById('ncFileInput');

  const paramEnforceTHD = document.getElementById('paramEnforceTHD');
  const paramDpiMode = document.getElementById('paramDpiMode');
  const paramArcTol = document.getElementById('paramArcTol');

  const ocrPreviewBox = document.getElementById('ocrPreviewBox');
  const ocrCanvas = document.getElementById('ocrCanvas');
  const chkAutoCrop = document.getElementById('chkAutoCrop');
  const chkHighContrast = document.getElementById('chkHighContrast');
  const chkNormalizeGlyphs = document.getElementById('chkNormalizeGlyphs');
  const visionInfoBadge = document.getElementById('visionInfoBadge');
  const cropTop = document.getElementById('cropTop');
  const cropBottom = document.getElementById('cropBottom');
  const cropLeft = document.getElementById('cropLeft');
  const cropRight = document.getElementById('cropRight');
  const aiKeyBox = document.getElementById('aiKeyBox');
  const geminiKeyInput = document.getElementById('geminiKeyInput');
  const ocrStatusWrap = document.getElementById('ocrStatusWrap');
  const ocrStatusText = document.getElementById('ocrStatusText');
  const ocrProgressFill = document.getElementById('ocrProgressFill');
  const ocrCorrectionsBox = document.getElementById('ocrCorrectionsBox');

  const modalInspectedLabel = document.getElementById('modalInspectedLabel');
  const modalStateGrid = document.getElementById('modalStateGrid');
  const crossDiagCard = document.getElementById('crossDiagCard');
  const crossDiagBadge = document.getElementById('crossDiagBadge');
  const crossDiagList = document.getElementById('crossDiagList');

  // Elementos Auditoria Máquina (Aba Painel)
  const modalPhotoInput = document.getElementById('modalPhotoInput');
  const offsetPhotoInput = document.getElementById('offsetPhotoInput');
  const workPhotoInput = document.getElementById('workPhotoInput');
  const cursorLineInput = document.getElementById('cursorLineInput');
  const cursorBlockPreview = document.getElementById('cursorBlockPreview');
  const machineModalInput = document.getElementById('machineModalInput');
  const offsetTableInput = document.getElementById('offsetTableInput');
  const offsetMemBadge = document.getElementById('offsetMemBadge');
  const offsetParsedTableWrap = document.getElementById('offsetParsedTableWrap');
  const workTableInput = document.getElementById('workTableInput');
  const workParsedTableWrap = document.getElementById('workParsedTableWrap');
  const panelCrossResultsCard = document.getElementById('panelCrossResultsCard');
  const panelCrossSummaryBadge = document.getElementById('panelCrossSummaryBadge');
  const panelCrossFindingsList = document.getElementById('panelCrossFindingsList');

  const chkToolNum = document.getElementById('chkToolNum');
  const chkWorkZero = document.getElementById('chkWorkZero');
  const chkMinZ = document.getElementById('chkMinZ');
  const chkOpType = document.getElementById('chkOpType');
  const checklistItemsContainer = document.getElementById('checklistItemsContainer');
  const checklistScoreBadge = document.getElementById('checklistScoreBadge');
  const checklistProgressFill = document.getElementById('checklistProgressFill');
  const dtgHNum = document.getElementById('dtgHNum');

  const tapThreadSelect = document.getElementById('tapThreadSelect');
  const tapRpmInput = document.getElementById('tapRpmInput');
  const tapCalcResult = document.getElementById('tapCalcResult');

  // 1. NAVEGAÇÃO
  function switchTab(tabName) {
    navBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    tabPanels.forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  navBtns.forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  document.getElementById('btnGoToChecklist').addEventListener('click', () => switchTab('checklist'));

  [paramEnforceTHD, paramDpiMode, paramArcTol].forEach((el) => {
    el.addEventListener('change', () => {
      if (gcodeInput.value.trim()) runFullAnalysis(false);
    });
  });

  // 2. TECLADO RÁPIDO FANUC
  document.querySelectorAll('.key-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      const insertText = btn.dataset.insert;
      const start = gcodeInput.selectionStart || 0;
      const end = gcodeInput.selectionEnd || 0;
      const val = gcodeInput.value;

      if (action === 'backspace') {
        if (start !== end) {
          gcodeInput.value = val.slice(0, start) + val.slice(end);
          gcodeInput.selectionStart = gcodeInput.selectionEnd = start;
        } else if (start > 0) {
          gcodeInput.value = val.slice(0, start - 1) + val.slice(end);
          gcodeInput.selectionStart = gcodeInput.selectionEnd = start - 1;
        }
      } else if (insertText !== undefined) {
        gcodeInput.value = val.slice(0, start) + insertText + val.slice(end);
        gcodeInput.selectionStart = gcodeInput.selectionEnd = start + insertText.length;
      }
      gcodeInput.focus();
      saveDraft();
    });
  });

  document.getElementById('btnClearCode').addEventListener('click', () => {
    gcodeInput.value = '';
    ocrCorrectionsBox.classList.add('hidden');
    saveDraft();
  });

  document.getElementById('btnSampleErrors').addEventListener('click', () => {
    gcodeInput.value = SAMPLE_WITH_ERRORS;
    cursorLineInput.value = '1';
    saveDraft();
    runFullAnalysis(true);
  });

  document.getElementById('btnSampleClean').addEventListener('click', () => {
    gcodeInput.value = SAMPLE_CLEAN_CAM;
    cursorLineInput.value = '1';
    saveDraft();
    runFullAnalysis(true);
  });

  // 3. FICHEIRO NC
  document.getElementById('btnOpenNcFile').addEventListener('click', () => ncFileInput.click());
  ncFileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      gcodeInput.value = String(ev.target.result || '');
      cursorLineInput.value = '1';
      saveDraft();
      runFullAnalysis(true);
    };
    reader.readAsText(file);
    ncFileInput.value = '';
  });

  // 4. CÂMARA PROG + EXTRAÇÃO SIMULTÂNEA DE CURSOR AMARELO E QUADRANTE MODAL
  document.getElementById('btnTakePhoto').addEventListener('click', () => cameraInput.click());
  document.getElementById('btnPickPhoto').addEventListener('click', () => galleryInput.click());

  function loadImageFromFile(file, callback) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => callback(img);
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function handleProgImageSelected(file) {
    loadImageFromFile(file, (img) => {
      loadedOcrImage = img;
      cropTop.value = '0';
      cropBottom.value = '0';
      cropLeft.value = '0';
      cropRight.value = '0';
      ocrPreviewBox.classList.remove('hidden');
      ocrCorrectionsBox.classList.add('hidden');
      ocrStatusWrap.classList.add('hidden');
      renderOcrCanvas();
    });
  }

  cameraInput.addEventListener('change', (e) => {
    handleProgImageSelected(e.target.files && e.target.files[0]);
    cameraInput.value = '';
  });

  galleryInput.addEventListener('change', (e) => {
    handleProgImageSelected(e.target.files && e.target.files[0]);
    galleryInput.value = '';
  });

  [chkAutoCrop, chkHighContrast, cropTop, cropBottom, cropLeft, cropRight].forEach((el) => {
    if (el) el.addEventListener('input', renderOcrCanvas);
    if (el) el.addEventListener('change', renderOcrCanvas);
  });

  document.getElementById('btnCancelOcr').addEventListener('click', () => {
    ocrPreviewBox.classList.add('hidden');
    loadedOcrImage = null;
    currentVisionResult = null;
  });

  function renderOcrCanvas() {
    if (!loadedOcrImage) return;
    currentVisionResult = window.FanucVision.preprocessFanucPhoto(loadedOcrImage, {
      autoCrop: chkAutoCrop.checked,
      highContrast: chkHighContrast.checked,
      margins: {
        top: Number(cropTop.value) || 0,
        bottom: Number(cropBottom.value) || 0,
        left: Number(cropLeft.value) || 0,
        right: Number(cropRight.value) || 0
      }
    });

    const prev = currentVisionResult.previewCanvas;
    ocrCanvas.width = prev.width;
    ocrCanvas.height = prev.height;
    ocrCanvas.getContext('2d').drawImage(prev, 0, 0);

    const parts = [];
    parts.push(currentVisionResult.autoCropped
      ? `Janela PROG recortada${currentVisionResult.headerProgNumber ? ' · ' + currentVisionResult.headerProgNumber : ''}`
      : 'Sem barra PROG visível');
    if (currentVisionResult.lineCount) {
      parts.push(`<strong>${currentVisionResult.lineCount} linhas</strong>`);
    }
    if (currentVisionResult.cursorLineNumber) {
      parts.push(`Cursor L${currentVisionResult.cursorLineNumber}`);
    }
    if (currentVisionResult.extractedModal) {
      parts.push('Quadrante MODAL lido');
    }

    visionInfoBadge.innerHTML = parts.join(' · ');
  }

  async function getConfiguredOcrWorker() {
    if (tesseractWorker) return tesseractWorker;
    const worker = await window.Tesseract.createWorker('eng');
    await worker.setParameters({
      tessedit_pageseg_mode: '6',
      preserve_interword_spaces: '1'
    });
    tesseractWorker = worker;
    return worker;
  }

  document.getElementById('btnRunOcr').addEventListener('click', async () => {
    if (!loadedOcrImage) return;
    if (!currentVisionResult) renderOcrCanvas();

    ocrStatusWrap.classList.remove('hidden');

    if (chkHighContrast.checked && currentVisionResult && currentVisionResult.recognizedText && currentVisionResult.recognizedText.trim().length > 0) {
      ocrProgressFill.style.width = '100%';
      ocrCorrectionsBox.classList.add('hidden');
      gcodeInput.value = currentVisionResult.recognizedText;

      // Sincronizar automaticamente a linha do cursor amarelo e o quadrante MODAL se detetados na foto!
      if (currentVisionResult.cursorLineNumber) {
        cursorLineInput.value = String(currentVisionResult.cursorLineNumber);
      } else {
        cursorLineInput.value = '1';
      }

      if (currentVisionResult.extractedModal && currentVisionResult.extractedModal.formattedText) {
        machineModalInput.value = currentVisionResult.extractedModal.formattedText;
      }

      saveDraft();
      const extraMsg = currentVisionResult.extractedModal ? ' + estado MODAL sincronizado' : '';
      ocrStatusText.textContent = `Código extraído (${currentVisionResult.lineCount} linhas${extraMsg}).`;
      runFullAnalysis(false);
      return;
    }

    if (typeof window.Tesseract === 'undefined') {
      ocrStatusText.textContent = 'Ativa "Filtro Zeros" para usar o leitor matricial nativo Fanuc 100% offline.';
      return;
    }

    ocrProgressFill.style.width = '20%';
    ocrStatusText.textContent = 'A processar OCR genérico...';

    try {
      const worker = await getConfiguredOcrWorker();
      const singleRes = await worker.recognize(ocrCanvas);
      const rawText = (singleRes && singleRes.data && singleRes.data.text) || '';
      applyExtractedText(rawText, 'OCR Genérico');
    } catch (err) {
      ocrStatusText.textContent = 'Erro OCR: ' + (err && err.message ? err.message : 'Verifica o enquadramento.');
    }
  });

  document.getElementById('btnRunAiVision').addEventListener('click', async () => {
    if (!loadedOcrImage) return;
    let apiKey = '';
    try { apiKey = localStorage.getItem('fanuc_gemini_api_key') || ''; } catch (_) {}
    if (!apiKey) {
      aiKeyBox.classList.remove('hidden');
      geminiKeyInput.focus();
      return;
    }
    await runGeminiVisionOcr(apiKey);
  });

  document.getElementById('btnSaveAiKey').addEventListener('click', async () => {
    const key = geminiKeyInput.value.trim();
    if (!key) return;
    try { localStorage.setItem('fanuc_gemini_api_key', key); } catch (_) {}
    aiKeyBox.classList.add('hidden');
    await runGeminiVisionOcr(key);
  });

  async function runGeminiVisionOcr(apiKey) {
    ocrStatusWrap.classList.remove('hidden');
    ocrProgressFill.style.width = '35%';
    ocrStatusText.textContent = 'A transcrever ecrã Fanuc via IA Vision...';

    try {
      const sendCanvas = document.createElement('canvas');
      const maxD = 1280;
      let w = loadedOcrImage.naturalWidth || loadedOcrImage.width;
      let h = loadedOcrImage.naturalHeight || loadedOcrImage.height;
      if (w > maxD || h > maxD) {
        const sc = maxD / Math.max(w, h);
        w = Math.round(w * sc);
        h = Math.round(h * sc);
      }
      sendCanvas.width = w;
      sendCanvas.height = h;
      sendCanvas.getContext('2d').drawImage(loadedOcrImage, 0, 0, w, h);
      const base64Jpeg = sendCanvas.toDataURL('image/jpeg', 0.88).split(',')[1];

      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              {
                text: 'Transcreve EXATAMENTE apenas os blocos de código G ISO visíveis na janela PROG deste controlador CNC Fanuc, sem inventar ou alterar qualquer valor. Se o número do programa (ex: O0200) estiver visível na barra azul PROG, coloca-o na primeira linha. Ignora números de sequência verdes na margem esquerda (1, 2, 3...), ignora painéis superiores (FEED, S, F, MODAL) e botões inferiores (SRCH, COPY, PASTE). Devolve APENAS o texto puro.'
              },
              { inline_data: { mime_type: 'image/jpeg', data: base64Jpeg } }
            ]
          }],
          generationConfig: { temperature: 0 }
        })
      });

      if (!resp.ok) {
        if (resp.status === 400 || resp.status === 403) {
          try { localStorage.removeItem('fanuc_gemini_api_key'); } catch (_) {}
          aiKeyBox.classList.remove('hidden');
          throw new Error('Chave API inválida ou sem permissão.');
        }
        throw new Error(`HTTP ${resp.status}`);
      }

      const data = await resp.json();
      const aiText = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts)
        ? data.candidates[0].content.parts.map((p) => p.text || '').join('\n').replace(/```[a-z]*|```/gi, '').trim()
        : '';

      if (!aiText) throw new Error('Transcrição vazia.');
      applyExtractedText(aiText, 'IA Vision');
    } catch (err) {
      ocrStatusText.textContent = 'Erro IA Vision: ' + (err && err.message ? err.message : 'Sem ligação.');
    }
  }

  function applyExtractedText(rawText, engineLabel) {
    const useNorm = !chkNormalizeGlyphs || chkNormalizeGlyphs.checked;
    const cleanedResult = useNorm
      ? window.FanucAnalyzer.cleanOcrGcode(rawText)
      : { cleaned: rawText.trim(), corrections: [] };

    gcodeInput.value = cleanedResult.cleaned;
    saveDraft();
    ocrProgressFill.style.width = '100%';
    ocrStatusText.textContent = `Transcrição concluída (${engineLabel}).`;

    if (cleanedResult.corrections.length > 0) {
      ocrCorrectionsBox.classList.remove('hidden');
      ocrCorrectionsBox.innerHTML =
        `<strong style="color:var(--text-primary);">Normalizações aplicadas (${cleanedResult.corrections.length}):</strong><br>` +
        cleanedResult.corrections.slice(0, 8).map((c) => `Bloco ${c.line}: ${escapeHtml(c.desc)}`).join('<br>');
    } else {
      ocrCorrectionsBox.classList.add('hidden');
    }

    if (cleanedResult.cleaned.trim()) {
      runFullAnalysis(false);
    }
  }

  // 5. CAPTURA DEDICADA DE ECRÃS MODAL, OFFSET E WORK (ABA PAINEL)
  document.getElementById('btnCaptureModal').addEventListener('click', () => modalPhotoInput.click());
  document.getElementById('btnCaptureOffset').addEventListener('click', () => offsetPhotoInput.click());
  document.getElementById('btnCaptureWork').addEventListener('click', () => workPhotoInput.click());

  modalPhotoInput.addEventListener('change', (e) => {
    loadImageFromFile(e.target.files && e.target.files[0], (img) => {
      const mod = window.FanucVision.recognizeModalScreen(img);
      if (mod && mod.formattedText) {
        machineModalInput.value = mod.formattedText;
        saveDraft();
        runCrossAudit();
      } else {
        alert('Não foi possível isolar valores no painel MODAL. Enquadra apenas o quadrante MODAL sem reflexo.');
      }
    });
    modalPhotoInput.value = '';
  });

  offsetPhotoInput.addEventListener('change', (e) => {
    loadImageFromFile(e.target.files && e.target.files[0], (img) => {
      const res = window.FanucVision.recognizeOffsetScreen(img);
      if (res && res.text.trim()) {
        const prev = offsetTableInput.value.trim();
        offsetTableInput.value = prev ? (prev + '\n' + res.text) : res.text;
        saveDraft();
        runCrossAudit();
      }
    });
    offsetPhotoInput.value = '';
  });

  workPhotoInput.addEventListener('change', (e) => {
    loadImageFromFile(e.target.files && e.target.files[0], (img) => {
      const res = window.FanucVision.recognizeWorkScreen(img);
      if (res && res.text.trim()) {
        const prev = workTableInput.value.trim();
        workTableInput.value = prev ? (prev + '\n' + res.text) : res.text;
        saveDraft();
        runCrossAudit();
      }
    });
    workPhotoInput.value = '';
  });

  document.getElementById('btnClearModalData').addEventListener('click', () => {
    machineModalInput.value = '';
    cursorLineInput.value = '1';
    saveDraft();
    runCrossAudit();
  });

  document.getElementById('btnClearOffsetData').addEventListener('click', () => {
    offsetTableInput.value = '';
    saveDraft();
    runCrossAudit();
  });

  document.getElementById('btnClearWorkData').addEventListener('click', () => {
    workTableInput.value = '';
    saveDraft();
    runCrossAudit();
  });

  document.getElementById('btnRunCrossAudit').addEventListener('click', () => {
    if (!lastAnalysis && gcodeInput.value.trim()) {
      runFullAnalysis(false);
    } else {
      runCrossAudit();
    }
  });

  document.getElementById('btnLoadSampleAudit').addEventListener('click', () => {
    gcodeInput.value = SAMPLE_CLEAN_CAM;
    cursorLineInput.value = '24'; // Linha N33 G83 furação com T5!
    machineModalInput.value = 'T1\nH1 D0\nS0 M5\nF1400\nG00 G17 G40 G54 G80 G49 G90 G98 G69';
    offsetTableInput.value = [
      '001   142.850   -0.350    8.000    0.000',
      '005     0.000    0.000    3.400    0.000',
      '006   118.200    0.000    4.000    0.000'
    ].join('\n');
    workTableInput.value = [
      '00 EXT   X0.000    Y0.000    Z-1.500',
      '01 G54   X120.000  Y80.000   Z-310.000',
      '02 G55   X0.000    Y0.000    Z0.000'
    ].join('\n');
    saveDraft();
    runFullAnalysis(false);
    switchTab('checklist');
  });

  [cursorLineInput, machineModalInput, offsetTableInput, workTableInput].forEach((el) => {
    el.addEventListener('input', () => {
      saveDraft();
      runCrossAudit();
    });
  });

  // 6. EXECUÇÃO DO VERIFICADOR ESTÁTICO + AUDITORIA CRUZADA
  document.getElementById('btnAnalyzeMain').addEventListener('click', () => runFullAnalysis(true));

  function runFullAnalysis(navigateToDiag) {
    const text = gcodeInput.value.trim();
    if (!text) {
      alert('Insere ou fotografa primeiro blocos de código ISO Fanuc.');
      return;
    }

    const report = window.FanucAnalyzer.analyzeFanucCode(text, {
      enforceTMatchesHD: paramEnforceTHD.value === '1',
      calculatorDecimal: paramDpiMode.value === '1',
      arcToleranceMm: Math.max(0.001, parseFloat(paramArcTol.value) || 0.020)
    });
    lastAnalysis = report;

    syncChecklistFromReport(report);
    runCrossAudit();
    renderDiagnostics(report);

    if (navigateToDiag) switchTab('diagnostico');
  }

  function runCrossAudit() {
    updateCursorPreview();
    renderParsedMachineTables();

    if (!lastAnalysis) {
      panelCrossResultsCard.classList.add('hidden');
      crossDiagCard.classList.add('hidden');
      return;
    }

    lastCrossReport = window.FanucCrossCheck.runCrossVerification(lastAnalysis, {
      cursorLineNumber: Number(cursorLineInput.value) || 1,
      modalText: machineModalInput.value,
      offsetText: offsetTableInput.value,
      workText: workTableInput.value
    });

    renderCrossFindingsUI(lastCrossReport);
    updateCombinedBadges();
  }

  function updateCursorPreview() {
    const ln = Math.max(1, parseInt(cursorLineInput.value, 10) || 1);
    if (!lastAnalysis || lastAnalysis.lineAnnotations.length === 0) {
      cursorBlockPreview.textContent = ln === 1 ? 'Início do programa' : `Linha ${ln}`;
      return;
    }
    const clamped = Math.min(lastAnalysis.lineAnnotations.length, ln);
    const ann = lastAnalysis.lineAnnotations[clamped - 1];
    cursorBlockPreview.textContent = `L${clamped}: ${ann ? ann.rawLine.trim() : ''}`;
  }

  function renderParsedMachineTables() {
    const offParsed = window.FanucCrossCheck.parseOffsetTableText(offsetTableInput.value);
    if (offParsed.rows.length > 0) {
      offsetMemBadge.textContent = `Mem ${offParsed.memoryType || 'C'} · ${offParsed.rows.length} reg.`;
      offsetMemBadge.classList.remove('hidden');
      offsetParsedTableWrap.innerHTML = `
        <table class="data-grid-table">
          <thead>
            <tr>
              <th>#</th>
              <th>GEOM H</th>
              <th>WEAR H</th>
              <th>GEOM D</th>
              <th>WEAR D</th>
            </tr>
          </thead>
          <tbody>
            ${offParsed.rows.map((r) => `
              <tr>
                <td>#${String(r.no).padStart(3, '0')}</td>
                <td>${r.geomH.toFixed(3)}</td>
                <td style="color:${Math.abs(r.wearH) >= 0.0005 ? 'var(--warning)' : 'var(--text-secondary)'};">${r.wearH.toFixed(3)}</td>
                <td>${r.memoryType === 'C' ? r.geomD.toFixed(3) : '—'}</td>
                <td style="color:${r.memoryType === 'C' && Math.abs(r.wearD) >= 0.0005 ? 'var(--warning)' : 'var(--text-secondary)'};">${r.memoryType === 'C' ? r.wearD.toFixed(3) : '—'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    } else {
      offsetMemBadge.classList.add('hidden');
      offsetParsedTableWrap.innerHTML = '';
    }

    const wrkParsed = window.FanucCrossCheck.parseWorkTableText(workTableInput.value);
    if (wrkParsed.origins.length > 0) {
      workParsedTableWrap.innerHTML = `
        <table class="data-grid-table">
          <thead>
            <tr>
              <th>Origem</th>
              <th>Eixo X</th>
              <th>Eixo Y</th>
              <th>Eixo Z</th>
            </tr>
          </thead>
          <tbody>
            ${wrkParsed.origins.map((o) => `
              <tr>
                <td><strong>${escapeHtml(o.name)}</strong></td>
                <td>${o.X !== null ? o.X.toFixed(3) : '—'}</td>
                <td>${o.Y !== null ? o.Y.toFixed(3) : '—'}</td>
                <td>${o.Z !== null ? o.Z.toFixed(3) : '—'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    } else {
      workParsedTableWrap.innerHTML = '';
    }
  }

  function formatFindingHtml(f) {
    const badgeClass = f.severity === 'error' ? 'badge-danger' : (f.severity === 'warning' ? 'badge-warning' : 'badge-ok');
    return `
      <div class="issue-item ${f.severity}">
        <div class="issue-top">
          <span class="issue-title">${escapeHtml(f.title)}</span>
          <span class="badge ${badgeClass}">${escapeHtml(f.category)}</span>
        </div>
        <p class="muted-text">${escapeHtml(f.detail)}</p>
        ${f.severity !== 'info' ? `<div class="issue-fix">Ação: ${escapeHtml(f.fix)}</div>` : ''}
      </div>
    `;
  }

  function renderCrossFindingsUI(crossRep) {
    if (!crossRep || crossRep.findings.length === 0) {
      panelCrossResultsCard.classList.add('hidden');
      crossDiagCard.classList.add('hidden');
      return;
    }

    const badgeCls = crossRep.counts.errors > 0
      ? 'badge-danger'
      : (crossRep.counts.warnings > 0 ? 'badge-warning' : 'badge-ok');
    const summaryText = crossRep.counts.errors > 0
      ? `${crossRep.counts.errors} conflito(s)`
      : (crossRep.counts.warnings > 0 ? `${crossRep.counts.warnings} aviso(s)` : 'Validado');

    const html = crossRep.findings.map(formatFindingHtml).join('');

    panelCrossResultsCard.classList.remove('hidden');
    panelCrossSummaryBadge.className = `badge ${badgeCls}`;
    panelCrossSummaryBadge.textContent = summaryText;
    panelCrossFindingsList.innerHTML = html;

    // Mostrar também na aba Análise para visibilidade imediata!
    crossDiagCard.classList.remove('hidden');
    crossDiagBadge.className = `badge ${badgeCls}`;
    crossDiagBadge.textContent = summaryText;
    crossDiagList.innerHTML = html;
  }

  function updateCombinedBadges() {
    if (!lastAnalysis) return;
    const staticErr = lastAnalysis.counts.errors;
    const staticWarn = lastAnalysis.counts.warnings;
    const crossErr = lastCrossReport ? lastCrossReport.counts.errors : 0;
    const crossWarn = lastCrossReport ? lastCrossReport.counts.warnings : 0;

    const totErr = staticErr + crossErr;
    const totWarn = staticWarn + crossWarn;
    const totalAlerts = totErr + totWarn;

    if (totalAlerts > 0) {
      navBadgeIssues.textContent = String(totalAlerts);
      navBadgeIssues.classList.remove('hidden');
      navBadgeIssues.style.background = totErr > 0 ? 'var(--danger)' : 'var(--warning)';
      navBadgeIssues.style.color = '#09090b';
    } else {
      navBadgeIssues.classList.add('hidden');
    }

    headerStatusPill.classList.remove('is-danger', 'is-warning', 'is-ok');
    if (totErr > 0) {
      headerStatusPill.classList.add('is-danger');
      if (headerStatusText) headerStatusText.textContent = `${totErr} erro(s)`;
    } else if (totWarn > 0) {
      headerStatusPill.classList.add('is-warning');
      if (headerStatusText) headerStatusText.textContent = `${totWarn} aviso(s)`;
    } else {
      headerStatusPill.classList.add('is-ok');
      if (headerStatusText) headerStatusText.textContent = 'Validado';
    }
  }

  function renderModalPanel(snap, labelText) {
    if (!snap) return;
    modalInspectedLabel.textContent = labelText;

    const cells = [
      { lbl: 'Grupo 01 (Mov)', val: snap.G01, hi: true },
      { lbl: 'Grupo 02 (Plano)', val: snap.G02 },
      { lbl: 'Grupo 03 (Cota)', val: snap.G03, hi: snap.G03 === 'G91' },
      { lbl: 'Grupo 05 (Avanço)', val: snap.G05 },
      { lbl: 'Grupo 06 (Unid)', val: snap.G06, hi: snap.G06 === 'G20' },
      { lbl: 'Grupo 07 (Raio)', val: snap.G07, hi: snap.G07 !== 'G40' },
      { lbl: 'Grupo 08 (Alt)', val: snap.G08, hi: snap.G08.startsWith('G4') && snap.G08 !== 'G49' && snap.G08 !== 'G49.1' },
      { lbl: 'Grupo 09 (Ciclo)', val: snap.G09, hi: snap.G09 !== 'G80' },
      { lbl: 'Grupo 10 (Ret)', val: snap.G10 },
      { lbl: 'Grupo 14 (Origem)', val: snap.G14, hi: true },
      { lbl: 'Grupo 16 (Rot)', val: snap.G16, hi: snap.G16 !== 'G69' },
      { lbl: 'AICC (G05.1)', val: snap.AICC, hi: snap.AICC.includes('ON') },
      { lbl: 'Spindle / Pré-T', val: `${snap.ToolSpindle} (${snap.ToolNext})`, hi: true },
      { lbl: 'Offsets H / D', val: `${snap.H} / ${snap.D}`, hi: true },
      { lbl: 'Rotação / Fluido', val: `${snap.S} ${snap.Spindle} · ${snap.Coolant}` },
      { lbl: 'Avanço F', val: snap.F },
      { lbl: 'Pos X Rastreada', val: snap.X !== null ? snap.X.toFixed(3) : 'N/D' },
      { lbl: 'Pos Y / Z Rastreada', val: `${snap.Y !== null ? snap.Y.toFixed(3) : 'N/D'} / ${snap.Z !== null ? snap.Z.toFixed(3) : 'N/D'}` }
    ];

    modalStateGrid.innerHTML = cells.map((c) => `
      <div class="modal-cell ${c.hi ? 'highlight' : ''}">
        <span class="m-lbl">${escapeHtml(c.lbl)}</span>
        <span class="m-val">${escapeHtml(c.val)}</span>
      </div>
    `).join('');
  }

  function renderDiagnostics(report) {
    document.getElementById('diagEmptyState').classList.add('hidden');
    document.getElementById('diagResultsWrap').classList.remove('hidden');

    const banner = document.getElementById('diagBanner');
    const titleEl = document.getElementById('diagBannerTitle');
    const subEl = document.getElementById('diagBannerSubtitle');
    const countsEl = document.getElementById('diagCounts');

    const crossErr = lastCrossReport ? lastCrossReport.counts.errors : 0;
    const crossWarn = lastCrossReport ? lastCrossReport.counts.warnings : 0;
    const combinedStatus = (report.counts.errors + crossErr) > 0
      ? 'danger'
      : ((report.counts.warnings + crossWarn) > 0 ? 'warning' : 'ok');

    banner.className = `status-banner ${combinedStatus}`;

    if (combinedStatus === 'danger') {
      titleEl.textContent = `${report.counts.errors + crossErr} Erro(s) / Conflito(s) Crítico(s) Detetado(s)`;
      subEl.textContent = crossErr > 0
        ? `Inclui ${report.counts.errors} erro(s) estáticos ISO e ${crossErr} conflito(s) físicos Máquina × Programa.`
        : 'Violações de sintaxe ISO, alarmes PS ou conflitos diretos de compensação/colisão.';
    } else if (combinedStatus === 'warning') {
      titleEl.textContent = `${report.counts.warnings + crossWarn} Aviso(s) Técnicos para Verificação`;
      subEl.textContent = 'Sintaxe ISO válida, com condições modais, desgastes ou movimentos rápidos a confirmar.';
    } else {
      titleEl.textContent = 'Verificação Concluída Sem Erros';
      subEl.textContent = 'Sintaxe, grupos modais, compensações e registos verificados coerentes.';
    }

    const contextScopeLabel = report.isPartialExcerpt
      ? 'Excerto Intermédio'
      : (report.programNumber ? `${report.programNumber}${report.programComment ? ' · ' + report.programComment : ''}` : 'Início de Operação');
    const zerosLabel = report.workOffsets.length > 0 ? report.workOffsets.join(', ') : 'Modal';

    countsEl.innerHTML = `
      <span class="badge badge-neutral">${escapeHtml(contextScopeLabel)}</span>
      <span class="badge badge-neutral">Origem: ${escapeHtml(zerosLabel)}</span>
      <span class="badge ${report.counts.errors > 0 ? 'badge-danger' : ''}">${report.counts.errors} ISO</span>
      ${crossErr > 0 ? `<span class="badge badge-danger">${crossErr} Máquina</span>` : ''}
      <span class="badge ${(report.counts.warnings + crossWarn) > 0 ? 'badge-warning' : ''}">${report.counts.warnings + crossWarn} Avisos</span>
    `;

    updateCombinedBadges();

    const curLn = Number(cursorLineInput.value) || 1;
    if (curLn > 1 && curLn <= report.lineAnnotations.length) {
      renderModalPanel(report.lineAnnotations[curLn - 1].modalSnapshot, `Cursor · Linha ${curLn}`);
    } else {
      renderModalPanel(report.finalModal, `Fim · Linha ${report.totalLines}`);
    }

    const issuesCard = document.getElementById('issuesCard');
    const issuesList = document.getElementById('issuesList');
    if (report.issues.length === 0) {
      issuesCard.classList.add('hidden');
    } else {
      issuesCard.classList.remove('hidden');
      const maxIssuesShown = 150;
      const visibleIssues = report.issues.slice(0, maxIssuesShown);
      const hiddenIssuesCount = report.issues.length - visibleIssues.length;
      issuesList.innerHTML = visibleIssues.map((iss) => {
        const badgeClass = iss.severity === 'error' ? 'badge-danger' : (iss.severity === 'warning' ? 'badge-warning' : 'badge-neutral');
        const sevLabel = iss.severity === 'error' ? 'ALARME' : (iss.severity === 'warning' ? 'AVISO' : 'NOTA');
        return `
          <div class="issue-item ${iss.severity}">
            <div class="issue-top">
              <span class="issue-title">${escapeHtml(iss.title)}</span>
              <span class="badge ${badgeClass}">L${iss.line} · ${sevLabel}</span>
            </div>
            <div class="issue-code">${escapeHtml(iss.rawCode)}</div>
            <p class="muted-text">${escapeHtml(iss.detail)}</p>
            <div class="issue-fix">Correção: ${escapeHtml(iss.fix)}</div>
          </div>
        `;
      }).join('') + (hiddenIssuesCount > 0
        ? `<div class="issue-item info"><p class="muted-text">Mais ${hiddenIssuesCount} ocorrência(s) adicional(is) omitida(s) da vista para manter fluidez em programas extensos.</p></div>`
        : '');
    }

    const toolsSummaryList = document.getElementById('toolsSummaryList');
    if (report.tools.length === 0) {
      toolsSummaryList.innerHTML = `<p class="muted-text">Nenhuma chamada de ferramenta ou deslocamento registado nos blocos analisados.</p>`;
    } else {
      toolsSummaryList.innerHTML = report.tools.map((t) => {
        const hText = t.hOffsets.length > 0 ? t.hOffsets.map((h) => `H${h}`).join(', ') : 'Sem H ativo';
        const dText = t.usesRadiusComp
          ? (t.dOffsets.length > 0 ? `${t.compModes.join('/')} (${t.dOffsets.map((d) => 'D' + d).join(', ')})` : `${t.compModes.join('/')} (Sem D)`)
          : 'G40';

        const cutZStr = t.minCuttingZ !== null ? `${t.minCuttingZ.toFixed(3)} mm` : 'N/D no excerto';
        const posZStr = t.minZ !== null ? `[${t.minZ.toFixed(3)} .. ${t.maxZ.toFixed(3)} mm]` : 'N/D';
        const xyRange = (t.minX !== null && t.maxX !== null)
          ? `X[${t.minX.toFixed(3)} .. ${t.maxX.toFixed(3)}] · Y[${t.minY !== null ? t.minY.toFixed(3) : 'N/D'} .. ${t.maxY !== null ? t.maxY.toFixed(3) : 'N/D'}]`
          : 'Sem cotas X/Y';

        const geoSpec = t.parsedDiameter !== null
          ? `Ø${t.parsedDiameter.toFixed(2)} mm (R=${(t.parsedDiameter / 2).toFixed(3)} mm)${t.parsedCornerRadius !== null ? ` · RC=${t.parsedCornerRadius.toFixed(2)} mm` : ''}`
          : null;

        const tappingHtml = t.tappingDetails.map((tap) => `
          <div class="tapping-note">
            <strong style="color:var(--text-primary);">Sincronismo ${tap.cycle} (${tap.feedMode}${tap.rigidTap ? ' · M29' : ''}):</strong> Passo = <strong style="color:var(--text-primary);">${tap.pitch} mm/rot</strong> (S${tap.s} · F${tap.f})
            ${tap.matchedThread ? `<br>Norma ISO: <strong style="color:var(--text-primary);">${escapeHtml(tap.matchedThread)}</strong>` : `<br><span style="color:var(--warning);">Passo fora da série métrica ISO standard.</span>`}
          </div>
        `).join('');

        return `
          <div class="tool-card">
            <div class="tool-header">
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <strong style="font-family:var(--font-mono); font-size:0.94rem; color:var(--text-primary);">${escapeHtml(t.label)}</strong>
                ${t.description ? `<span class="muted-text" style="font-size:0.8rem;">${escapeHtml(t.description)}</span>` : ''}
                ${t.precalledNext ? `<span class="badge">Pré-T: T${t.precalledNext}</span>` : ''}
              </div>
              <button type="button" class="btn btn-ghost btn-sm btn-load-tool-check"
                data-tool="${t.toolNumber || 1}"
                data-zero="${escapeHtml(t.workOffsets[0] || 'G54')}"
                data-mincutz="${t.minCuttingZ !== null ? t.minCuttingZ.toFixed(3) : ''}"
                data-comp="${t.usesRadiusComp ? '1' : '0'}"
                data-cycles="${escapeHtml(t.cyclesUsed.join(','))}">
                Conferir Painel →
              </button>
            </div>
            ${geoSpec ? `<div style="margin-bottom:10px; font-size:0.78rem; color:var(--text-secondary);">Geometria CAM: <strong style="color:var(--text-primary); font-family:var(--font-mono);">${escapeHtml(geoSpec)}</strong></div>` : ''}
            <div class="tool-stats-grid">
              <div class="stat-box">
                <span class="stat-label">Comp. Altura</span>
                <span class="stat-val">${escapeHtml(hText)}</span>
              </div>
              <div class="stat-box">
                <span class="stat-label">Comp. Raio</span>
                <span class="stat-val">${escapeHtml(dText)}</span>
              </div>
              <div class="stat-box">
                <span class="stat-label">Z Mín. Corte</span>
                <span class="stat-val" style="color:${t.minCuttingZ !== null && t.minCuttingZ < 0 ? 'var(--danger)' : 'var(--text-primary)'};">${escapeHtml(cutZStr)}</span>
              </div>
              <div class="stat-box">
                <span class="stat-label">Regime S / F</span>
                <span class="stat-val">S${t.maxS || '—'} · F${t.maxF || '—'}</span>
              </div>
            </div>
            <div style="margin-top:8px; font-size:0.75rem; color:var(--text-tertiary); font-family:var(--font-mono);">
              ${escapeHtml(xyRange)} · Z total ${escapeHtml(posZStr)}
            </div>
            ${tappingHtml}
          </div>
        `;
      }).join('');

      document.querySelectorAll('.btn-load-tool-check').forEach((btn) => {
        btn.addEventListener('click', () => {
          chkToolNum.value = btn.dataset.tool || '1';
          setSelectOrAddOption(chkWorkZero, btn.dataset.zero || 'G54');
          chkMinZ.value = btn.dataset.mincutz || '';
          const cyc = btn.dataset.cycles || '';
          if (cyc.includes('G84') || cyc.includes('G74')) chkOpType.value = 'tapping';
          else if (cyc.length > 0) chkOpType.value = 'drilling';
          else if (btn.dataset.comp === '1') chkOpType.value = 'radius_comp';
          else chkOpType.value = 'cam_center';

          checkedState = {};
          renderChecklist();
          switchTab('checklist');
        });
      });
    }

    const codeViewer = document.getElementById('codeViewer');
    const maxPreviewLines = 400;
    const maxDomLines = 500;
    const activeCursorLn = Number(cursorLineInput.value) || 1;
    const rowsToRender = report.lineAnnotations
      .filter((ln, idx) => idx < maxPreviewLines || ln.issues.length > 0 || ln.lineNum === activeCursorLn)
      .slice(0, maxDomLines);

    codeViewer.innerHTML = rowsToRender.map((ln) => {
      const hasErr = ln.issues.some((i) => i.severity === 'error');
      const hasWarn = !hasErr && ln.issues.some((i) => i.severity === 'warning');
      const isCursor = ln.lineNum === activeCursorLn && activeCursorLn > 1;
      const rowCls = [
        hasErr ? 'has-error' : (hasWarn ? 'has-warning' : ''),
        isCursor ? 'cursor-line' : ''
      ].filter(Boolean).join(' ');

      return `
        <div class="code-line ${rowCls}" data-line-idx="${ln.lineNum - 1}">
          <span class="line-num">${ln.lineNum}</span>
          <span class="line-text">${escapeHtml(ln.rawLine)}</span>
        </div>
      `;
    }).join('') + (report.lineAnnotations.length > maxPreviewLines
      ? `<div class="code-line"><span class="line-num">…</span><span class="line-text muted-text">Total de ${report.lineAnnotations.length} blocos verificados.</span></div>`
      : '');

    codeViewer.querySelectorAll('.code-line[data-line-idx]').forEach((rowEl) => {
      rowEl.addEventListener('click', () => {
        codeViewer.querySelectorAll('.selected-line').forEach((el) => el.classList.remove('selected-line'));
        rowEl.classList.add('selected-line');
        const idx = Number(rowEl.dataset.lineIdx);
        const ann = report.lineAnnotations[idx];
        if (ann && ann.modalSnapshot) {
          renderModalPanel(ann.modalSnapshot, `Após Linha ${ann.lineNum}`);
        }
      });
    });
  }

  function setSelectOrAddOption(selectEl, val) {
    if (!val || val.includes('Modal')) return;
    const exists = Array.from(selectEl.options).some((o) => o.value === val);
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = val;
      selectEl.appendChild(opt);
    }
    selectEl.value = val;
  }

  // 7. PROTOCOLO FÍSICO PRÉ-ARRANQUE
  function syncChecklistFromReport(report) {
    if (!report || report.tools.length === 0) return;
    const firstTool = report.tools[0];
    if (firstTool.toolNumber > 0) chkToolNum.value = String(firstTool.toolNumber);
    if (report.workOffsets.length > 0) setSelectOrAddOption(chkWorkZero, report.workOffsets[0]);
    chkMinZ.value = firstTool.minCuttingZ !== null ? firstTool.minCuttingZ.toFixed(3) : '';

    const cyc = firstTool.cyclesUsed.join(',');
    if (cyc.includes('G84') || cyc.includes('G74')) chkOpType.value = 'tapping';
    else if (cyc.length > 0) chkOpType.value = 'drilling';
    else if (firstTool.usesRadiusComp) chkOpType.value = 'radius_comp';
    else chkOpType.value = 'cam_center';

    checkedState = {};
    renderChecklist();
  }

  function buildChecklistItems() {
    const t = Math.max(1, parseInt(chkToolNum.value, 10) || 1);
    const zero = chkWorkZero.value || 'G54';
    const rawMinZ = chkMinZ.value.trim();
    const parsedMinZ = rawMinZ !== '' ? parseFloat(rawMinZ) : NaN;
    const op = chkOpType.value;

    dtgHNum.textContent = String(t);

    const zFactDesc = !isNaN(parsedMinZ)
      ? `Cota Z mínima de corte lida: <strong>Z = ${parsedMinZ.toFixed(3)} mm</strong>. Confere na folha CAM a referência Z0 em <strong>${escapeHtml(zero)}</strong> e se o comprimento livre da ferramenta fora do cone cobre a profundidade total sem interferência.`
      : `Sem cota Z de corte lida nos blocos atuais. Confere na folha CAM a referência Z0 em <strong>${escapeHtml(zero)}</strong> e a profundidade máxima da operação.`;

    const items = [
      {
        id: 'ext_zero',
        title: `1. Ecrã WORK: Deslocamento comum "00 EXT" verificado`,
        desc: `Em <code>OFFSET -> WORK</code>, verifica que <code>00 EXT</code> está a <code>X0.000 Y0.000 Z0.000</code>.`
      },
      {
        id: 'work_zero',
        title: `2. Origem Peça introduzida no registo exato (${escapeHtml(zero)})`,
        desc: `Confirma as coordenadas X, Y e Z gravadas especificamente em <strong>${escapeHtml(zero)}</strong>.`
      },
      {
        id: 'geom_wear_h',
        title: `3. Tabela OFFSET #${t}: Comprimento GEOM H${t} medido e WEAR H${t} conferido`,
        desc: `Confirma que <strong>T${t}</strong> foi medida na linha <strong>#${t} (GEOM H)</strong> e que <strong>WEAR H${t}</strong> não contém desgastes residuais da ferramenta anterior.`
      },
      {
        id: 'depth_clearance',
        title: `4. Folga axial da ferramenta T${t} / cone verificada face à profundidade Z`,
        desc: zFactDesc
      }
    ];

    if (op === 'radius_comp') {
      items.push({
        id: 'radius_d',
        title: `5. Compensação G41/G42: Registo GEOM D${t} e WEAR D${t} coerentes com o CAM`,
        desc: `Verifica se o percurso foi pós-processado pelo <strong>centro da fresa</strong> (<code>GEOM D${t} = 0.000</code>) ou pelo <strong>perfil nominal</strong> (<code>GEOM D${t} = Raio</code>), e anula desgastes antigos em <code>WEAR D${t}</code>.`
      });
    } else if (op === 'tapping') {
      items.push({
        id: 'tapping_check',
        title: `5. Roscagem G84: Diâmetro do pré-furo, cota Z livre e lubrificação verificados`,
        desc: `Confere o diâmetro real do pré-furo com paquímetro/tampão, profundidade útil do furo cego e lubrificação em <strong>T${t}</strong>.`
      });
    } else {
      items.push({
        id: 'tool_phys',
        title: `5. Geometria real da ferramenta física em T${t} coincide com a folha CAM`,
        desc: `Confere diâmetro real, raio de ponta (RC) e estado das arestas da ferramenta montada na posição <strong>T${t}</strong>.`
      });
    }

    items.push({
      id: 'dist_to_go',
      title: `6. Verificação física em Single Block + POS ALL (DIST TO GO) na aproximação Z`,
      desc: `Com rápido reduzido, suspender a descida após ler <code>G43 H${t}</code> e confirmar que a coordenada Z absoluta / <code>DIST TO GO</code> corresponde exatamente à distância física real até à face Z0.`
    });

    return items;
  }

  function renderChecklist() {
    const items = buildChecklistItems();
    const total = items.length;
    const done = items.filter((it) => Boolean(checkedState[it.id])).length;
    const pct = Math.round((done / total) * 100);

    checklistScoreBadge.textContent = `${done} / ${total}`;
    checklistScoreBadge.className = `badge ${done === total ? 'badge-ok' : ''}`;
    checklistProgressFill.style.width = `${pct}%`;

    checklistItemsContainer.innerHTML = items.map((it) => {
      const isChecked = Boolean(checkedState[it.id]);
      return `
        <div class="check-item ${isChecked ? 'checked' : ''}" data-check-id="${it.id}">
          <div class="check-box-ui">✓</div>
          <div class="check-content">
            <h4>${it.title}</h4>
            <p>${it.desc}</p>
          </div>
        </div>
      `;
    }).join('');

    checklistItemsContainer.querySelectorAll('.check-item').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.checkId;
        checkedState[id] = !checkedState[id];
        renderChecklist();
      });
    });
  }

  [chkToolNum, chkWorkZero, chkMinZ, chkOpType].forEach((input) => {
    input.addEventListener('input', renderChecklist);
    input.addEventListener('change', renderChecklist);
  });

  document.getElementById('btnResetChecks').addEventListener('click', () => {
    checkedState = {};
    renderChecklist();
  });

  // 8. CALCULADORA DE SINCRONISMO G84
  function initTapCalculator() {
    const threads = window.FanucAnalyzer.METRIC_THREADS;
    tapThreadSelect.innerHTML = threads.map((t, idx) =>
      `<option value="${idx}" ${t.name === 'M8' ? 'selected' : ''}>${t.name} — Passo ${t.pitch} mm (Pré-furo Ø${t.drill} mm)</option>`
    ).join('');

    function updateTapCalc() {
      const idx = parseInt(tapThreadSelect.value, 10) || 0;
      const th = threads[idx];
      const rpm = Math.max(1, parseFloat(tapRpmInput.value) || 400);
      const exactFeed = rpm * th.pitch;
      const isCleanFeed = Math.abs(exactFeed - Math.round(exactFeed * 1000) / 1000) < 1e-7;
      const feedStr = Number.isInteger(exactFeed) ? `${exactFeed}.` : `${parseFloat(exactFeed.toFixed(4))}`;

      tapCalcResult.innerHTML = `
        <div style="font-size:0.84rem; line-height:1.7; color:var(--text-secondary);">
          <strong style="color:var(--text-primary);">${th.name}</strong> · Passo = <strong style="color:var(--text-primary);">${th.pitch} mm</strong> · Broca pré-furo = <strong style="color:var(--text-primary);">Ø ${th.drill} mm</strong><br>
          G94 (mm/min): <code>M29 S${Math.trunc(rpm)}</code> · <code>G98 G84 Z... R3. F${feedStr}</code> ${isCleanFeed ? '' : '<span style="color:var(--warning);">(ajustar S para F inteiro/exato)</span>'}<br>
          G95 (mm/rot): <code>M29 S${Math.trunc(rpm)}</code> · <code>G98 G84 Z... R3. F${th.pitch}</code>
        </div>
      `;
    }

    tapThreadSelect.addEventListener('change', updateTapCalc);
    tapRpmInput.addEventListener('input', updateTapCalc);
    updateTapCalc();
  }

  function saveDraft() {
    try {
      localStorage.setItem('fanuc_guard_draft', gcodeInput.value);
      localStorage.setItem('fanuc_guard_modal', machineModalInput.value);
      localStorage.setItem('fanuc_guard_offset', offsetTableInput.value);
      localStorage.setItem('fanuc_guard_work', workTableInput.value);
      localStorage.setItem('fanuc_guard_cursor', cursorLineInput.value);
    } catch (_) {}
  }

  function loadDraft() {
    try {
      const saved = localStorage.getItem('fanuc_guard_draft');
      if (saved) gcodeInput.value = saved;
      const sm = localStorage.getItem('fanuc_guard_modal');
      if (sm) machineModalInput.value = sm;
      const so = localStorage.getItem('fanuc_guard_offset');
      if (so) offsetTableInput.value = so;
      const sw = localStorage.getItem('fanuc_guard_work');
      if (sw) workTableInput.value = sw;
      const sc = localStorage.getItem('fanuc_guard_cursor');
      if (sc) cursorLineInput.value = sc;
    } catch (_) {}
  }

  gcodeInput.addEventListener('input', saveDraft);

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  loadDraft();
  renderChecklist();
  renderParsedMachineTables();
  initTapCalculator();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();
