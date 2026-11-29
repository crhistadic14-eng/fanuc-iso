/**
 * Fanuc ISO — Motor de Auditoria Cruzada Físico-Lógica (cross_check.js)
 *
 * Cruza o relatório estático do programa ISO (analyzer.js) com o estado físico real lido/inserido da máquina:
 *  1. Tabela TOOL OFFSET (Suporte nativo para Fanuc Offset Memory C [4 col], Memory B [2 col] e Memory A [1 col])
 *  2. Tabela WORK COORDINATES (00 EXT, G54..G59, G54.1 P1..P300 — grelha de caixas ou linhas)
 *  3. Quadrante MODAL + Posição do Cursor de Execução (validação rigorosa de arranque e Mid-Program Restart)
 */

(function (global) {
  'use strict';

  /**
   * 1. PARSER MULTI-ARQUITETURA DA TABELA TOOL OFFSET FANUC (Memória A, B e C)
   * Aceita texto extraído por OCR do ecrã OFFSET ou linhas inseridas manualmente:
   *  - Memória C (5 números):  014   142.850   0.000   8.000  -0.015
   *  - Memória B (3 ou 6 núm): 014   142.850   0.000
   *  - Memória A (2 ou 4 núm): 014   142.850
   */
  function parseOffsetTableText(rawText) {
    const rowsMap = new Map();
    let detectedMemory = null;

    if (!rawText || !rawText.trim()) {
      return { memoryType: null, rows: [], rowsMap };
    }

    const lines = rawText.split(/\r?\n/);
    const numRegex = /[+-]?(?:\d+\.\d*|\.\d+|\d+)/g;

    lines.forEach((rawLine) => {
      const upper = rawLine.toUpperCase().trim();
      if (!upper) return;
      // Ignorar linhas de cabeçalho puras sem dados
      if (/^(OFFSET|TOOL|GEOM|WEAR|NO\.|INDICE|COMPRIMENTO|RAIO)/.test(upper) && !/\d+[.,]\d+/.test(upper)) {
        return;
      }

      // Normalizar ruído OCR comum: vírgulas decimais, espaços após ponto e letra 'O' junto a dígitos/sinais
      const normalized = upper
        .replace(/(\d),(\d)/g, '$1.$2')
        .replace(/([+-]?[0-9O]+)\.\s+([0-9O]+)/g, '$1.$2')
        .replace(/(?<=[0-9.+-])O|O(?=[0-9.])/g, '0');
      const matches = normalized.match(numRegex);
      if (!matches || matches.length < 2) return;

      const tokens = matches.map((m) => ({
        raw: m,
        val: Number(m),
        isIntIndex: !m.includes('.') && !m.startsWith('-') && Number(m) >= 1 && Number(m) <= 999
      }));

      // Caso 1: Offset Memory C -> [NO, GEOM_H, WEAR_H, GEOM_D, WEAR_D] (exatamente 5 valores)
      if (tokens.length === 5 && tokens[0].isIntIndex) {
        const no = Math.trunc(tokens[0].val);
        const geomH = tokens[1].val;
        const wearH = tokens[2].val;
        const geomD = tokens[3].val;
        const wearD = tokens[4].val;
        detectedMemory = detectedMemory || 'C';
        rowsMap.set(no, {
          no,
          memoryType: 'C',
          geomH,
          wearH,
          totalH: round4(geomH + wearH),
          geomD,
          wearD,
          totalD: round4(geomD + wearD)
        });
        return;
      }

      // Caso 2: Offset Memory B em grelha dupla lado a lado -> [NO1, G1, W1, NO2, G2, W2] (6 valores)
      if (tokens.length === 6 && tokens[0].isIntIndex && tokens[3].isIntIndex) {
        detectedMemory = detectedMemory || 'B';
        [0, 3].forEach(( idx ) => {
          const no = Math.trunc(tokens[idx].val);
          const geom = tokens[idx + 1].val;
          const wear = tokens[idx + 2].val;
          rowsMap.set(no, {
            no,
            memoryType: 'B',
            geomH: geom,
            wearH: wear,
            totalH: round4(geom + wear),
            geomD: geom,
            wearD: wear,
            totalD: round4(geom + wear)
          });
        });
        return;
      }

      // Caso 3: Offset Memory B simples -> [NO, GEOMETRY, WEAR] (3 valores)
      if (tokens.length === 3 && tokens[0].isIntIndex) {
        const no = Math.trunc(tokens[0].val);
        const geom = tokens[1].val;
        const wear = tokens[2].val;
        detectedMemory = detectedMemory || 'B';
        rowsMap.set(no, {
          no,
          memoryType: 'B',
          geomH: geom,
          wearH: wear,
          totalH: round4(geom + wear),
          geomD: geom,
          wearD: wear,
          totalD: round4(geom + wear)
        });
        return;
      }

      // Caso 4: Offset Memory A dupla -> [NO1, DATA1, NO2, DATA2] (4 valores)
      if (tokens.length === 4 && tokens[0].isIntIndex && tokens[2].isIntIndex) {
        detectedMemory = detectedMemory || 'A';
        [0, 2].forEach((idx) => {
          const no = Math.trunc(tokens[idx].val);
          const data = tokens[idx + 1].val;
          rowsMap.set(no, {
            no,
            memoryType: 'A',
            geomH: data,
            wearH: 0,
            totalH: round4(data),
            geomD: data,
            wearD: 0,
            totalD: round4(data)
          });
        });
        return;
      }

      // Caso 5: Offset Memory A simples -> [NO, DATA] (2 valores)
      if (tokens.length === 2 && tokens[0].isIntIndex) {
        const no = Math.trunc(tokens[0].val);
        const data = tokens[1].val;
        detectedMemory = detectedMemory || 'A';
        rowsMap.set(no, {
          no,
          memoryType: 'A',
          geomH: data,
          wearH: 0,
          totalH: round4(data),
          geomD: data,
          wearD: 0,
          totalD: round4(data)
        });
      }
    });

    const rows = Array.from(rowsMap.values()).sort((a, b) => a.no - b.no);
    return { memoryType: detectedMemory, rows, rowsMap };
  }

  /**
   * 2. PARSER DO ECRÃ WORK COORDINATES FANUC (00 EXT, G54..G59, G54.1 P1..P300)
   * Suporta tanto o formato sequencial de caixas (00 EXT \n X 0.000 \n Y 0.000 \n Z 0.000)
   * como o formato tabular numa única linha (G54 150.240 -80.100 -312.500).
   */
  function parseWorkTableText(rawText) {
    const originsMap = new Map();
    if (!rawText || !rawText.trim()) {
      return { origins: [], originsMap };
    }

    function ensureOrigin(name) {
      if (!originsMap.has(name)) {
        originsMap.set(name, { name, X: null, Y: null, Z: null, A: null, B: null, C: null });
      }
      return originsMap.get(name);
    }

    let currentOrigin = null;
    const lines = rawText.split(/\r?\n/);

    lines.forEach((rawLine) => {
      const line = rawLine
        .toUpperCase()
        .replace(/(\d),(\d)/g, '$1.$2')
        .replace(/([0-9O])\.\s+([0-9O])/g, '$1.$2')
        .replace(/\b0?([1-6])\s+6(5[4-9])\b/g, '0$1 G$2')
        .replace(/(?<=[0-9.+-])O|O(?=[0-9.])/g, '0')
        .trim();
      if (!line) return;

      // Detetar identificador de origem na linha: EXT, G54.1 P.., P01 isolado em caixa, ou G54..G59
      let matchedHeader = null;
      const extMatch = line.match(/\b(?:00\s+)?EXT\b/);
      const g541Match =
        line.match(/\bG54\.1\s*P(\d{1,3})\b/) ||
        line.match(/\bP(\d{1,3})\b(?=.*X)/) ||
        line.match(/^(?:\d{1,3}\s+)?P0*(\d{1,3})$/);
      const g5xMatch = line.match(/\bG(5[4-9])\b/);

      if (extMatch) matchedHeader = 'EXT';
      else if (g541Match) matchedHeader = `G54.1 P${parseInt(g541Match[1], 10)}`;
      else if (g5xMatch) matchedHeader = `G${g5xMatch[1]}`;

      if (matchedHeader) {
        currentOrigin = matchedHeader;
        const obj = ensureOrigin(currentOrigin);

        // Verificar se a própria linha já contém valores tabulares (ex: "G54  150.240  90.110  -312.800" ou "G54 X150. Y90. Z-312.")
        let remainder = line
          .replace(/\b0*[0-6]\s+(?=EXT|G5)/, '')
          .replace(/\bEXT\b/, '')
          .replace(/\bG54\.1\s*P\d{1,3}\b/, '')
          .replace(/\bG5[4-9]\b/, '')
          .trim();

        const explicitAxisMatches = [...remainder.matchAll(/\b([XYZABC])\s*([+-]?(?:\d+\.\d*|\.\d+|\d+))/g)];
        if (explicitAxisMatches.length > 0) {
          explicitAxisMatches.forEach((m) => {
            obj[m[1]] = Number(m[2]);
          });
          return;
        }

        const bareNums = remainder.match(/[+-]?(?:\d+\.\d*|\.\d+|\d+)/g);
        if (bareNums && bareNums.length >= 3) {
          obj.X = Number(bareNums[0]);
          obj.Y = Number(bareNums[1]);
          obj.Z = Number(bareNums[2]);
          if (bareNums.length >= 4) obj.A = Number(bareNums[3]);
          return;
        }
        return;
      }

      // Linhas de eixo dentro de uma caixa ativa (ex: "X   -125.000" ou "Z -210.450")
      if (currentOrigin) {
        const obj = ensureOrigin(currentOrigin);
        const axisMatches = [...line.matchAll(/\b([XYZABC])\s*([+-]?(?:\d+\.\d*|\.\d+|\d+))/g)];
        axisMatches.forEach((m) => {
          obj[m[1]] = Number(m[2]);
        });
      }
    });

    const origins = Array.from(originsMap.values());
    return { origins, originsMap };
  }

  /**
   * 3. PARSER DO ESTADO MODAL REAL DA MÁQUINA (a partir de objeto vision.js ou texto editável)
   */
  function parseMachineModalInput(input) {
    if (!input) return null;

    const gTable = (global.FanucAnalyzer && global.FanucAnalyzer.FANUC_GCODE_TABLE) || {};
    const state = {
      T: null,
      H: null,
      D: null,
      S: null,
      F: null,
      M: null,
      rotAngle: null,
      groups: {} // group '01'..'22' -> canonical G code (ex: 'G01', 'G49', 'G54')
    };

    function registerG(rawGStr) {
      const clean = rawGStr.toUpperCase().replace(/^G/, '').replace(/^0+(?=\d)/, '');
      const key = clean === '' ? '0' : clean;
      const info = gTable[key];
      if (info && info.group !== '00') {
        state.groups[info.group] = info.canonical;
      }
    }

    if (typeof input === 'object' && !Array.isArray(input)) {
      if (input.T !== null && input.T !== undefined) state.T = Number(input.T);
      if (input.H !== null && input.H !== undefined) state.H = Number(input.H);
      if (input.D !== null && input.D !== undefined) state.D = Number(input.D);
      if (input.S !== null && input.S !== undefined) state.S = Number(input.S);
      if (input.F !== null && input.F !== undefined) state.F = Number(input.F);
      if (input.M !== null && input.M !== undefined) state.M = Number(input.M);
      if (input.rotAngle !== null && input.rotAngle !== undefined) state.rotAngle = Number(input.rotAngle);
      if (Array.isArray(input.gCodes)) {
        input.gCodes.forEach(registerG);
      }
      return state;
    }

    const text = String(input).toUpperCase().replace(/(\d)\.\s+(\d)/g, '$1.$2');
    // Extrair G54.1 P.. primeiro se existir
    const g541 = text.match(/\bG54\.1\s*P(\d{1,3})\b/);
    if (g541) {
      state.groups['14'] = `G54.1 P${parseInt(g541[1], 10)}`;
    }

    const wordRegex = /\b([GTHDSFM])\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))/g;
    let m;
    while ((m = wordRegex.exec(text)) !== null) {
      const ltr = m[1];
      const valStr = m[2];
      const num = Number(valStr);
      if (ltr === 'G') {
        if (valStr === '54.1' && g541) continue;
        registerG(valStr);
      } else if (ltr === 'T') state.T = Math.trunc(num);
      else if (ltr === 'H') state.H = Math.trunc(num);
      else if (ltr === 'D') state.D = Math.trunc(num);
      else if (ltr === 'S') state.S = num;
      else if (ltr === 'F') state.F = num;
      else if (ltr === 'M') state.M = Math.trunc(num);
    }

    const hasAny = state.T !== null || state.H !== null || state.D !== null || Object.keys(state.groups).length > 0;
    return hasAny ? state : null;
  }

  /**
   * 4. MOTOR PRINCIPAL DE AUDITORIA CRUZADA FÍSICO-LÓGICA (Programa × OFFSET × WORK × MODAL/Cursor)
   */
  function runCrossVerification(analysisReport, machineData = {}) {
    const findings = []; // { severity: 'error'|'warning'|'info', code, category: 'OFFSET'|'WORK'|'MODAL', title, detail, fix }

    if (!analysisReport) {
      return { status: 'idle', findings, counts: { errors: 0, warnings: 0, infos: 0 } };
    }

    const offsetParsed = machineData.offsetParsed || parseOffsetTableText(machineData.offsetText || '');
    const workParsed = machineData.workParsed || parseWorkTableText(machineData.workText || '');
    const modalState = machineData.modalParsed
      ? (machineData.modalParsed.groups ? machineData.modalParsed : parseMachineModalInput(machineData.modalParsed))
      : parseMachineModalInput(machineData.modalText || '');
    const cursorLine = machineData.cursorLineNumber ? Number(machineData.cursorLineNumber) : 1;

    function addFinding(severity, code, category, title, detail, fix) {
      findings.push({ severity, code, category, title: `[${code}] ${title}`, detail, fix });
    }

    // =========================================================================
    // A. AUDITORIA CRUZADA: PROGRAMA × TABELA TOOL OFFSET (Memória A / B / C)
    // =========================================================================
    if (offsetParsed.rows.length > 0) {
      // Calibrar distribuição de sinal/escala de GEOM H para detetar outliers grosseiros (ex: sinal trocado)
      const nonZeroLengths = offsetParsed.rows.map((r) => r.geomH).filter((v) => Math.abs(v) > 5);
      const allPositive = nonZeroLengths.length >= 2 && nonZeroLengths.every((v) => v > 0);
      const allNegative = nonZeroLengths.length >= 2 && nonZeroLengths.every((v) => v < 0);

      analysisReport.tools.forEach((t) => {
        // 1) Validar cada corretor de comprimento H invocado pela ferramenta
        t.hOffsets.forEach((hNum) => {
          if (hNum <= 0) return;
          const row = offsetParsed.rowsMap.get(hNum);
          if (!row) {
            addFinding(
              'warning',
              'OFFSET-H-UNSEEN',
              'OFFSET',
              `Corretor H${hNum} (${t.label}) não consta nos registos OFFSET carregados`,
              `O programa invoca G43 H${hNum}, mas a linha #${hNum} não estava visível na captura da tabela OFFSET.`,
              `Fotografa a página da tabela OFFSET que contém o registo #${hNum} ou adiciona a linha manualmente.`
            );
            return;
          }

          if (Math.abs(row.totalH) < 0.0005) {
            addFinding(
              'error',
              'OFFSET-H-ZERO',
              'OFFSET',
              `COLISÃO GARANTIDA: Corretor H${hNum} (${t.label}) está a ZERO (0.000 mm) na máquina!`,
              `O programa ativa G43 H${hNum}, mas na tabela OFFSET da máquina o registo #${hNum} tem comprimento total 0.000 mm (ferramenta não medida!).`,
              `Mede o comprimento da ferramenta ${t.label} no presetter/sonda e grava em GEOM H#${hNum}.`
            );
          } else {
            if (Math.abs(row.wearH) > 2.0) {
              addFinding(
                'error',
                'OFFSET-WEAR-LARGE',
                'OFFSET',
                `Desgaste WEAR H${hNum} anormalmente elevado (${row.wearH > 0 ? '+' : ''}${row.wearH.toFixed(3)} mm)!`,
                `WEAR H#${hNum} tem ${row.wearH.toFixed(3)} mm (> 2.0 mm). Erro clássico de introduzir o comprimento em WEAR em vez de GEOM, ou premir INPUT em vez de +INPUT!`,
                `Verifica imediatamente GEOM H#${hNum} (${row.geomH.toFixed(3)} mm) e WEAR H#${hNum} na máquina.`
              );
            } else if (Math.abs(row.wearH) >= 0.0005) {
              addFinding(
                'warning',
                'OFFSET-WEAR-H',
                'OFFSET',
                `Desgaste residual ativo em WEAR H${hNum} (${row.wearH > 0 ? '+' : ''}${row.wearH.toFixed(3)} mm)!`,
                `Registo #${hNum}: GEOM H = ${row.geomH.toFixed(3)} mm + WEAR H = ${row.wearH.toFixed(3)} mm -> Comprimento efetivo = ${row.totalH.toFixed(3)} mm.`,
                `Se acabaste de montar/medir uma fresa nova em ${t.label}, limpa obrigatoriamente WEAR H#${hNum} para 0.000!`
              );
            } else {
              addFinding(
                'info',
                'OFFSET-H-OK',
                'OFFSET',
                `Corretor H${hNum} (${t.label}) verificado: ${row.totalH.toFixed(3)} mm (WEAR = 0.000)`,
                `Registo #${hNum} presente na tabela OFFSET (${offsetParsed.memoryType ? 'Memória ' + offsetParsed.memoryType : 'Fanuc'}) com valor coerente.`,
                `Confirmar apenas visualmente no arranque com DIST TO GO.`
              );
            }

            // Verificar inversão de sinal face às restantes ferramentas se esta linha não entrou no consenso unânime
            if (nonZeroLengths.length >= 3) {
              const others = offsetParsed.rows.filter((r) => r.no !== hNum && Math.abs(r.geomH) > 5).map((r) => r.geomH);
              if (others.length >= 2 && others.every((v) => v > 20) && row.geomH < 5) {
                addFinding(
                  'error',
                  'OFFSET-H-SIGN',
                  'OFFSET',
                  `Anomalia dimensional grave em GEOM H${hNum} (${row.geomH.toFixed(3)} mm)!`,
                  `Todas as outras ferramentas medidas na tabela são positivas (> +20 mm), mas H#${hNum} tem ${row.geomH.toFixed(3)} mm (sinal trocado ou medição incorreta!).`,
                  `Repete a medição de comprimento da ferramenta ${t.label} na linha #${hNum}.`
                );
              } else if (others.length >= 2 && others.every((v) => v < -20) && row.geomH > -5) {
                addFinding(
                  'error',
                  'OFFSET-H-SIGN',
                  'OFFSET',
                  `Anomalia dimensional grave em GEOM H${hNum} (${row.geomH.toFixed(3)} mm)!`,
                  `As restantes ferramentas têm referencial negativo (< -20 mm), mas H#${hNum} tem ${row.geomH.toFixed(3)} mm!`,
                  `Repete a medição de comprimento da ferramenta ${t.label} na linha #${hNum}.`
                );
              }
            }
          }
        });

        // 2) Validar cada corretor de raio D quando G41/G42 é usado pela ferramenta
        if (t.usesRadiusComp) {
          t.dOffsets.forEach((dNum) => {
            if (dNum <= 0) return;
            const row = offsetParsed.rowsMap.get(dNum);
            if (!row) {
              addFinding(
                'warning',
                'OFFSET-D-UNSEEN',
                'OFFSET',
                `Corretor de raio D${dNum} (${t.compModes.join('/')}) não visível na tabela OFFSET carregada`,
                `A ferramenta ${t.label} utiliza compensação de raio ${t.compModes.join('/')} D${dNum}, mas a linha #${dNum} não consta nos dados lidos.`,
                `Confere o registo D#${dNum} na tabela OFFSET.`
              );
              return;
            }

            if (row.memoryType === 'C' && Math.abs(row.wearD) > 1.0) {
              addFinding(
                'error',
                'OFFSET-WEAR-LARGE',
                'OFFSET',
                `Desgaste radial WEAR D${dNum} excessivo (${row.wearD > 0 ? '+' : ''}${row.wearD.toFixed(3)} mm)!`,
                `WEAR D#${dNum} excede 1.000 mm (Raio efetivo = ${row.totalD.toFixed(3)} mm). Provável erro de digitação ou troca entre diâmetro e desgaste.`,
                `Confere GEOM D#${dNum} e WEAR D#${dNum} antes de correr ${t.compModes.join('/')}.`
              );
            } else if (row.memoryType === 'C' && Math.abs(row.wearD) >= 0.0005) {
              addFinding(
                'warning',
                'OFFSET-WEAR-D',
                'OFFSET',
                `Desgaste radial ativo em WEAR D${dNum} (${row.wearD > 0 ? '+' : ''}${row.wearD.toFixed(3)} mm)!`,
                `Raio efetivo na máquina = GEOM D (${row.geomD.toFixed(3)}) + WEAR D (${row.wearD.toFixed(3)}) = ${row.totalD.toFixed(3)} mm.`,
                `Se a fresa ${t.label} é nova, anula WEAR D#${dNum} = 0.000 antes do primeiro passe de controlo.`
              );
            }

            // Cruzamento matemático exato com o diâmetro CAM (ex: "(DIA= 16.0)" -> R_nom = 8.000 mm)
            if (t.parsedDiameter !== null && t.parsedDiameter > 0) {
              const rNom = t.parsedDiameter / 2;
              const rMach = row.totalD;
              const isCenterComp = Math.abs(rMach) <= 0.45;
              const isProfileComp = Math.abs(rMach - rNom) <= 0.45;

              if (!isCenterComp && !isProfileComp) {
                addFinding(
                  'error',
                  'OFFSET-D-CAM-MISMATCH',
                  'OFFSET',
                  `INCOMPATIBILIDADE RADIAL CRÍTICA em D${dNum}: Máquina tem ${rMach.toFixed(3)} mm para fresa Ø${t.parsedDiameter.toFixed(2)} mm (R=${rNom.toFixed(3)} mm)!`,
                  `Com ${t.compModes.join('/')} ativo, o valor em D#${dNum} (${rMach.toFixed(3)} mm) não corresponde nem a percurso CAM pelo centro (~0.000 mm) nem a compensação pelo raio nominal (~${rNom.toFixed(3)} mm)! Ficou provável raio de outra ferramenta na tabela!`,
                  `Corrige GEOM D#${dNum} para 0.000 (se CAM compensa pelo centro) ou ${rNom.toFixed(3)} (se CAM programa perfil nominal).`
                );
              } else {
                addFinding(
                  'info',
                  'OFFSET-D-REGIME',
                  'OFFSET',
                  `D${dNum} (${rMach.toFixed(3)} mm) coerente — Modo: ${isCenterComp ? 'Percurso CAM pelo Centro (D≈0)' : 'Percurso pelo Perfil Nominal (D≈Raio)'}`,
                  `Ferramenta CAM Ø${t.parsedDiameter.toFixed(2)} mm (R=${rNom.toFixed(3)} mm) validada face ao registo D#${dNum}.`,
                  `Confirma apenas na folha CAM que o pós-processador trabalha neste modo.`
                );
              }
            }
          });
        }
      });

      // Detetar comprimentos GEOM H exatamente duplicados entre ferramentas distintas do programa
      const usedHList = [];
      analysisReport.tools.forEach((t) => {
        t.hOffsets.forEach((hNum) => {
          const r = offsetParsed.rowsMap.get(hNum);
          if (r && Math.abs(r.geomH) > 1) usedHList.push({ label: t.label, hNum, geomH: r.geomH });
        });
      });
      for (let i = 0; i < usedHList.length; i++) {
        for (let j = i + 1; j < usedHList.length; j++) {
          if (usedHList[i].hNum !== usedHList[j].hNum && Math.abs(usedHList[i].geomH - usedHList[j].geomH) < 0.0005) {
            addFinding(
              'warning',
              'OFFSET-DUP-H',
              'OFFSET',
              `Comprimentos idênticos ao milésimo entre H${usedHList[i].hNum} (${usedHList[i].label}) e H${usedHList[j].hNum} (${usedHList[j].label}): ${usedHList[i].geomH.toFixed(3)} mm!`,
              `Duas ferramentas distintas do programa apresentam exatamente o mesmo GEOM H (${usedHList[i].geomH.toFixed(3)} mm).`,
              `Confirma que ambas foram efetivamente medidas e que o valor não foi copiado por engano.`
            );
          }
        }
      }

      void allPositive;
      void allNegative;
    }

    // =========================================================================
    // B. AUDITORIA CRUZADA: PROGRAMA × ECRÃ WORK COORDINATES (00 EXT + G54..G59)
    // =========================================================================
    if (workParsed.origins.length > 0) {
      const extObj = workParsed.originsMap.get('EXT');
      let extX = 0, extY = 0, extZ = 0;

      if (extObj) {
        extX = extObj.X || 0;
        extY = extObj.Y || 0;
        extZ = extObj.Z || 0;
        if (Math.abs(extX) > 0.0005 || Math.abs(extY) > 0.0005 || Math.abs(extZ) > 0.0005) {
          addFinding(
            'warning',
            'WORK-EXT-NONZERO',
            'WORK',
            `Deslocamento global "00 EXT" NÃO ESTÁ A ZERO (X${extX.toFixed(3)} Y${extY.toFixed(3)} Z${extZ.toFixed(3)})!`,
            `Qualquer valor em 00 EXT soma-se automaticamente a todas as origens G54–G59! Um Z residual em EXT é causa frequente de colisão ao mudar de peça.`,
            `Se este deslocamento global não for intencional, limpa 00 EXT para X0.000 Y0.000 Z0.000.`
          );
        } else {
          addFinding(
            'info',
            'WORK-EXT-OK',
            'WORK',
            `Registo global "00 EXT" confirmado a zero (X0.000 Y0.000 Z0.000)`,
            `Nenhum deslocamento oculto ativo sobre as origens de peça.`,
            `Sem ação necessária.`
          );
        }
      }

      analysisReport.workOffsets.forEach((wcsName) => {
        if (!wcsName || wcsName.includes('Modal')) return;
        const wObj = workParsed.originsMap.get(wcsName);
        if (!wObj) {
          addFinding(
            'warning',
            'WORK-WCS-UNSEEN',
            'WORK',
            `Origem exigida pelo programa (${wcsName}) não visível na tabela WORK carregada`,
            `O programa utiliza ${wcsName}, mas esse registo não consta na captura atual da página WORK.`,
            `Fotografa a página WORK onde aparece ${wcsName} ou insere os respetivos valores.`
          );
          return;
        }

        const wx = wObj.X !== null ? wObj.X : 0;
        const wy = wObj.Y !== null ? wObj.Y : 0;
        const wz = wObj.Z !== null ? wObj.Z : 0;

        if (Math.abs(wx) < 0.0005 && Math.abs(wy) < 0.0005 && Math.abs(wz) < 0.0005) {
          addFinding(
            'error',
            'WORK-WCS-ZERO',
            'WORK',
            `ORIGEM NÃO MEDIDA: ${wcsName} está integralmente a ZERO (X0.000 Y0.000 Z0.000) na máquina!`,
            `O programa chama ${wcsName}, mas todos os eixos X, Y e Z desse registo estão a zero (origem peça coincide com o zero máquina!).`,
            `Faz o zero peça (X, Y e Z) e grava especificamente no registo ${wcsName} antes de arrancar.`
          );
        } else if (Math.abs(wz) < 0.0005 && Math.abs(extZ) < 0.0005) {
          addFinding(
            'warning',
            'WORK-Z-ZERO',
            'WORK',
            `Cota Z da origem ${wcsName} está exatamente a 0.000 mm!`,
            `X (${wx.toFixed(3)}) / Y (${wy.toFixed(3)}) estão preenchidos, mas Z = 0.000 mm. Verifica se te esqueceste de fazer o zero em Z!`,
            `Confirma o Z0 da origem ${wcsName} no painel WORK.`
          );
        } else {
          const effX = round4(wx + extX), effY = round4(wy + extY), effZ = round4(wz + extZ);
          addFinding(
            'info',
            'WORK-WCS-OK',
            'WORK',
            `Origem ${wcsName} verificada: X${effX.toFixed(3)} · Y${effY.toFixed(3)} · Z${effZ.toFixed(3)}`,
            extZ !== 0 || extX !== 0 || extY !== 0
              ? `Inclui soma com 00 EXT (${wcsName} base: X${wx.toFixed(3)} Y${wy.toFixed(3)} Z${wz.toFixed(3)}).`
              : `Coordenadas de origem ${wcsName} preenchidas na tabela WORK.`,
            `Confirma o ponto físico de referência (centro vs canto, topo vs base) com a folha CAM.`
          );
        }
      });
    }

    // =========================================================================
    // C. AUDITORIA DE RECOMEÇO / ESTADO ATIVO: PROGRAMA (Linha Cursor) × MODAL MÁQUINA
    // =========================================================================
    if (modalState && analysisReport.lineAnnotations.length > 0) {
      const clampedLine = Math.max(1, Math.min(analysisReport.lineAnnotations.length, cursorLine));
      const curAnn = analysisReport.lineAnnotations[clampedLine - 1];
      const priorSnap = clampedLine >= 2 ? analysisReport.lineAnnotations[clampedLine - 2].modalSnapshot : null;

      // Extrair o que o próprio bloco do cursor comanda explicitamente (ex: se o próprio bloco do cursor for T14 M6 ou G43 H14!)
      const curWords = (curAnn && curAnn.lexed && curAnn.lexed.words) ? curAnn.lexed.words : [];
      const curHasM6 = curWords.some((w) => w.letter === 'M' && Math.trunc(w.numVal) === 6);
      const curHasG43 = curWords.some((w) => w.letter === 'G' && (Math.trunc(w.numVal) === 43 || Math.trunc(w.numVal) === 44));
      const curHasH = curWords.some((w) => w.letter === 'H');
      const curHasWcs = curWords.some((w) => w.letter === 'G' && Math.trunc(w.numVal) >= 54 && Math.trunc(w.numVal) <= 59);
      const curHasG90G91 = curWords.some((w) => w.letter === 'G' && (w.numVal === 90 || w.numVal === 91));
      const curHasSpindleStart = curWords.some((w) => w.letter === 'M' && (Math.trunc(w.numVal) === 3 || Math.trunc(w.numVal) === 4));
      const curHasG69 = curWords.some((w) => w.letter === 'G' && Math.trunc(w.numVal) === 69);

      // 1) Se arrancar no início (Linha 1..2): verificar estados modais perigosos deixados ativos na máquina (ex: G68 ou G51)!
      if (!priorSnap || clampedLine <= 2) {
        const progCancelsG69 = analysisReport.lineAnnotations.slice(0, 6).some(
          (a) => a.lexed && a.lexed.words && a.lexed.words.some((w) => w.letter === 'G' && Math.trunc(w.numVal) === 69)
        );
        if (modalState.groups['16'] && modalState.groups['16'] !== 'G69' && !progCancelsG69) {
          addFinding(
            'error',
            'MODAL-G68-ACTIVE',
            'MODAL',
            `Rotação de coordenadas (${modalState.groups['16']}) ativa na máquina e o cabeçalho não cancela com G69!`,
            `O painel MODAL da máquina tem ${modalState.groups['16']} ativo${modalState.rotAngle !== null ? ' (' + modalState.rotAngle + '°)' : ''}, e o início do programa não inclui G69! Todo o percurso vai correr rodado!`,
            `Executa G69 em MDI ou adiciona G69 à linha de segurança do cabeçalho.`
          );
        }
        if (modalState.groups['11'] === 'G51') {
          addFinding(
            'error',
            'MODAL-G51-ACTIVE',
            'MODAL',
            `Fator de escala (G51) ativo no painel MODAL da máquina!`,
            `A máquina encontra-se com G51 ativo antes do arranque.`,
            `Cancela com G50 em MDI antes de iniciar.`
          );
        }
      }

      // 2) Se o cursor está posicionado após blocos iniciais (Recomeço / Cursor deslocado, como N16 na Foto 2!):
      if (priorSnap && clampedLine > 1) {
        let midConflicts = 0;

        // 2a) Ferramenta no spindle (T_prog vs T_modal)
        if (priorSnap.ToolSpindle !== '—' && !curHasM6 && modalState.T !== null) {
          const expectedT = parseInt(priorSnap.ToolSpindle.replace('T', ''), 10);
          if (!isNaN(expectedT) && modalState.T !== expectedT) {
            midConflicts++;
            addFinding(
              'error',
              'RESTART-TOOL-MISMATCH',
              'MODAL',
              `CONFLITO CRÍTICO DE FERRAMENTA NO CURSOR (Linha ${clampedLine}): Programa exige T${expectedT}, mas a máquina tem T${modalState.T} ativa!`,
              `O cursor amarelo/selecionado está no bloco "${curAnn.rawLine.trim()}" (após a chamada T${expectedT} M6), mas o quadrante MODAL da máquina indica T${modalState.T}! Se carregares em Cycle Start daqui, saltas a troca de ferramenta e vais bater/maquinar com T${modalState.T}!`,
              `Recua o cursor para a linha da troca "T${expectedT} M6" (ou executa T${expectedT} M6 antes de arrancar).`
            );
          }
        }

        // 2b) Compensação de altura G43/G43.4 cancelada (G49/G49.1 na máquina quando o programa já tinha ativado G43!)
        const priorHasLengthComp = priorSnap.G08 && priorSnap.G08.startsWith('G4') && priorSnap.G08 !== 'G49' && priorSnap.G08 !== 'G49.1';
        const machineIsG49 = modalState.groups['08'] === 'G49' || modalState.groups['08'] === 'G49.1';
        if (priorHasLengthComp && !curHasG43 && machineIsG49) {
          midConflicts++;
          addFinding(
            'error',
            'RESTART-G49-ACTIVE',
            'MODAL',
            `COLISÃO EM RECOMEÇO (Linha ${clampedLine}): Programa exige ${priorSnap.G08} ativo, mas a máquina está em ${modalState.groups['08']}!`,
            `No bloco ${clampedLine} a compensação de altura já deveria estar ativa (${priorSnap.G08} ${priorSnap.H}), mas o controlador está em ${modalState.groups['08']} (compensação anulada, típico após carregar em RESET)!`,
            `Nunca arranques abaixo da linha do G43 com G49 ativo no MODAL! Recua o cursor para o cabeçalho da ferramenta.`
          );
        }

        // 2c) Registo H ativo diferente na máquina
        if (priorSnap.H !== '—' && !curHasH && modalState.H !== null) {
          const expectedH = parseInt(priorSnap.H.replace('H', ''), 10);
          if (!isNaN(expectedH) && modalState.H !== expectedH) {
            midConflicts++;
            addFinding(
              'error',
              'RESTART-H-MISMATCH',
              'MODAL',
              `Corretor H incorreto no MODAL para recomeço na Linha ${clampedLine}: esperado H${expectedH}, ativo H${modalState.H}!`,
              `O estado modal da máquina tem H${modalState.H}, enquanto o programa no bloco ${clampedLine} requer H${expectedH} ativo.`,
              `Recua o cursor até à linha "G43 H${expectedH}" antes de arrancar.`
            );
          }
        }

        // 2d) Origem de peça G54..G59 divergente
        if (priorSnap.G14 && !priorSnap.G14.includes('Modal') && !curHasWcs && modalState.groups['14']) {
          if (modalState.groups['14'] !== priorSnap.G14) {
            midConflicts++;
            addFinding(
              'error',
              'RESTART-WCS-MISMATCH',
              'MODAL',
              `Origem incorreta no MODAL (Linha ${clampedLine}): Programa exige ${priorSnap.G14}, máquina está em ${modalState.groups['14']}!`,
              `Arrancar na linha ${clampedLine} sem passar pelo bloco ${priorSnap.G14} fará a máquina trabalhar referenciada à origem errada (${modalState.groups['14']})!`,
              `Ativa ${priorSnap.G14} ou recua o cursor para o início da operação.`
            );
          }
        }

        // 2e) G90 vs G91 divergente
        if (priorSnap.G03 !== '—' && !curHasG90G91 && modalState.groups['03'] && modalState.groups['03'] !== priorSnap.G03) {
          midConflicts++;
          addFinding(
            'error',
            'RESTART-G90-MISMATCH',
            'MODAL',
            `Modo ${modalState.groups['03']} ativo na máquina quando o bloco ${clampedLine} espera ${priorSnap.G03}!`,
            `Divergência entre coordenadas absolutas (G90) e incrementais (G91) no ponto de arranque.`,
            `Comanda ${priorSnap.G03} antes de retomar.`
          );
        }

        // 2f) Spindle desligado antes de bloco de corte
        const machineSpindleStopped = (modalState.M === 5 || modalState.M === 0 || modalState.S === 0);
        if ((priorSnap.Spindle === 'M03' || priorSnap.Spindle === 'M04') && !curHasSpindleStart && machineSpindleStopped) {
          // Verificar se o bloco do cursor ou seguintes movem sem ligar M03
          const curHasMove = curWords.some((w) => 'XYZ'.includes(w.letter));
          if (curHasMove) {
            midConflicts++;
            addFinding(
              'error',
              'RESTART-SPINDLE-OFF',
              'MODAL',
              `Spindle PARADO no MODAL ao retomar movimento na Linha ${clampedLine}!`,
              `O programa já tinha ligado ${priorSnap.Spindle} ${priorSnap.S}, mas na máquina a árvore está parada (S=${modalState.S || 0}, M=${modalState.M !== null ? modalState.M : '5'}).`,
              `Recua até à linha "${priorSnap.S} ${priorSnap.Spindle}" antes de carregar em Cycle Start.`
            );
          }
        }

        // 2g) Rotação G68/G69 divergente
        if (priorSnap.G16 && !curHasG69 && modalState.groups['16'] && modalState.groups['16'] !== priorSnap.G16) {
          midConflicts++;
          addFinding(
            'error',
            'RESTART-G68-MISMATCH',
            'MODAL',
            `Divergência de rotação no MODAL: Programa espera ${priorSnap.G16}, máquina está em ${modalState.groups['16']}!`,
            `Estado de rotação do sistema de coordenadas incompatível no ponto do cursor.`,
            `Sincroniza ${priorSnap.G16} antes de arrancar.`
          );
        }

        // 2h) Plano G17/G18/G19 divergente
        const curHasPlane = curWords.some((w) => w.letter === 'G' && [17, 18, 19].includes(Math.trunc(w.numVal)));
        if (priorSnap.G02 && !curHasPlane && modalState.groups['02'] && modalState.groups['02'] !== priorSnap.G02) {
          midConflicts++;
          addFinding(
            'error',
            'RESTART-PLANE-MISMATCH',
            'MODAL',
            `Plano de trabalho divergente no MODAL (Linha ${clampedLine}): Programa espera ${priorSnap.G02}, máquina está em ${modalState.groups['02']}!`,
            `Retomar arcos ou compensação de raio com o plano errado (${modalState.groups['02']}) provoca trajetória incorreta ou Alarme PS0021.`,
            `Ativa ${priorSnap.G02} antes de arrancar.`
          );
        }

        // 2i) Modo de avanço G94 vs G95 divergente
        const curHasFeedMode = curWords.some((w) => w.letter === 'G' && [93, 94, 95].includes(Math.trunc(w.numVal)));
        if (priorSnap.G05 && !curHasFeedMode && modalState.groups['05'] && modalState.groups['05'] !== priorSnap.G05) {
          midConflicts++;
          addFinding(
            'error',
            'RESTART-FEEDMODE-MISMATCH',
            'MODAL',
            `Modo de avanço divergente no MODAL (Linha ${clampedLine}): Programa espera ${priorSnap.G05}, máquina está em ${modalState.groups['05']}!`,
            `Incompatibilidade entre avanço por minuto (G94) e avanço por rotação (G95) no ponto de recomeço!`,
            `Comanda ${priorSnap.G05} antes de iniciar.`
          );
        }

        // 2j) Compensação de raio G41/G42 e registo D no recomeço
        const curHasCutterComp = curWords.some((w) => w.letter === 'G' && [40, 41, 42].includes(Math.trunc(w.numVal)));
        if (priorSnap.G07 && priorSnap.G07 !== 'G40' && !curHasCutterComp && modalState.groups['07'] === 'G40') {
          midConflicts++;
          addFinding(
            'error',
            'RESTART-NRC-INACTIVE',
            'MODAL',
            `Recomeço a meio de perfil compensado (Linha ${clampedLine}): Programa exige ${priorSnap.G07} ${priorSnap.D}, mas máquina está em G40!`,
            `Arrancar diretamente dentro de um contorno sem passar pelo bloco linear de entrada ${priorSnap.G07} sobre-corta a peça pelo raio da fresa!`,
            `Recua sempre o cursor para antes do bloco de aproximação linear ${priorSnap.G07}.`
          );
        }

        if (midConflicts === 0) {
          addFinding(
            'info',
            'RESTART-MODAL-OK',
            'MODAL',
            `Estado MODAL da máquina coerente com o cursor na Linha ${clampedLine}`,
            `Ferramenta (${modalState.T !== null ? 'T' + modalState.T : '—'}), origem (${modalState.groups['14'] || '—'}) e grupos modais compatíveis com o ponto de execução.`,
            `Manter Single Block e velocidade rápida reduzida na aproximação.`
          );
        }
      }
    }

    const errors = findings.filter((f) => f.severity === 'error').length;
    const warnings = findings.filter((f) => f.severity === 'warning').length;
    const infos = findings.filter((f) => f.severity === 'info').length;

    let status = 'ok';
    if (errors > 0) status = 'danger';
    else if (warnings > 0) status = 'warning';
    else if (infos === 0) status = 'idle';

    return {
      status,
      cursorLine,
      offsetParsed,
      workParsed,
      modalState,
      findings,
      counts: { errors, warnings, infos }
    };
  }

  function round4(n) {
    return Math.round(n * 10000) / 10000;
  }

  global.FanucCrossCheck = {
    parseOffsetTableText,
    parseWorkTableText,
    parseMachineModalInput,
    runCrossVerification
  };
})(typeof window !== 'undefined' ? window : globalThis);
