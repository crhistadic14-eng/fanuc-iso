/**
 * Guardião Fanuc CNC — Verificador Técnico Estático ISO Fanuc (Série 0i-MF / 31i-MB) — V3
 *
 * Princípios de Engenharia:
 *  1. Lexer estrito caractere a caractere (NÃO ignora tokens inválidos, duplos pontos, letras sem valor ou parênteses abertos).
 *  2. Tabela oficial de Grupos Modais Fanuc Fresagem (Grupos 00 a 16) e alarmes reais Fanuc (PS0003..PS5110).
 *  3. Geometria analítica exata em G90/G91, arcos G02/G03 (erro radial ΔR Parâm. 3410), G28/G30 intermédio, G53, G05.1 Q1/Q0, G68/G69.
 *  4. Distinção rigorosa entre Programa Completo (início conhecido) e Excerto Parcial (não inventa erros sobre estado modal anterior).
 */

(function (global) {
  'use strict';

  // Tabela técnica ISO 261 / DIN 13 (Roscas métricas grossas e finas)
  const METRIC_THREADS = [
    { name: 'M2', pitch: 0.4, drill: 1.6 },
    { name: 'M2.5', pitch: 0.45, drill: 2.05 },
    { name: 'M3', pitch: 0.5, drill: 2.5 },
    { name: 'M3.5', pitch: 0.6, drill: 2.9 },
    { name: 'M4', pitch: 0.7, drill: 3.3 },
    { name: 'M5', pitch: 0.8, drill: 4.2 },
    { name: 'M6', pitch: 1.0, drill: 5.0 },
    { name: 'M6x0.75', pitch: 0.75, drill: 5.2 },
    { name: 'M8', pitch: 1.25, drill: 6.8 },
    { name: 'M8x1.0', pitch: 1.0, drill: 7.0 },
    { name: 'M10', pitch: 1.5, drill: 8.5 },
    { name: 'M10x1.25', pitch: 1.25, drill: 8.8 },
    { name: 'M10x1.0', pitch: 1.0, drill: 9.0 },
    { name: 'M12', pitch: 1.75, drill: 10.2 },
    { name: 'M12x1.5', pitch: 1.5, drill: 10.5 },
    { name: 'M12x1.25', pitch: 1.25, drill: 10.8 },
    { name: 'M14', pitch: 2.0, drill: 12.0 },
    { name: 'M14x1.5', pitch: 1.5, drill: 12.5 },
    { name: 'M16', pitch: 2.0, drill: 14.0 },
    { name: 'M16x1.5', pitch: 1.5, drill: 14.5 },
    { name: 'M18', pitch: 2.5, drill: 15.5 },
    { name: 'M20', pitch: 2.5, drill: 17.5 },
    { name: 'M20x1.5', pitch: 1.5, drill: 18.5 },
    { name: 'M24', pitch: 3.0, drill: 21.0 }
  ];

  /**
   * Tabela Oficial de Códigos G — Fanuc Série 0i-MD / 0i-MF / 31i-Model B (Sistema G-Code A — Fresagem)
   * group: '00' (one-shot) ou '01'..'22' (modal)
   */
  const FANUC_GCODE_TABLE = {
    '0':    { group: '01', canonical: 'G00', desc: 'Posicionamento rápido' },
    '1':    { group: '01', canonical: 'G01', desc: 'Interpolação linear' },
    '2':    { group: '01', canonical: 'G02', desc: 'Interpolação circular horária (CW)' },
    '3':    { group: '01', canonical: 'G03', desc: 'Interpolação circular anti-horária (CCW)' },
    '4':    { group: '00', canonical: 'G04', desc: 'Temporização (Dwell)' },
    '5':    { group: '00', canonical: 'G05', desc: 'Controlo de contorno alta precisão (HPCC)' },
    '5.1':  { group: '00', canonical: 'G05.1', desc: 'AI Contour Control (AICC / Nano Smoothing)' },
    '7.1':  { group: '00', canonical: 'G07.1', desc: 'Interpolação cilíndrica' },
    '8':    { group: '00', canonical: 'G08', desc: 'Controlo antecipado (Look-ahead)' },
    '9':    { group: '00', canonical: 'G09', desc: 'Paragem exata no bloco' },
    '10':   { group: '00', canonical: 'G10', desc: 'Entrada programável de dados/offsets' },
    '11':   { group: '00', canonical: 'G11', desc: 'Cancelamento de entrada de dados G10' },
    '12.1': { group: '21', canonical: 'G12.1', desc: 'Interpolação coordenadas polares ON' },
    '13.1': { group: '21', canonical: 'G13.1', desc: 'Interpolação coordenadas polares OFF' },
    '15':   { group: '17', canonical: 'G15', desc: 'Comando coordenadas polares OFF' },
    '16':   { group: '17', canonical: 'G16', desc: 'Comando coordenadas polares ON' },
    '17':   { group: '02', canonical: 'G17', desc: 'Seleção plano XY' },
    '18':   { group: '02', canonical: 'G18', desc: 'Seleção plano ZX' },
    '19':   { group: '02', canonical: 'G19', desc: 'Seleção plano YZ' },
    '20':   { group: '06', canonical: 'G20', desc: 'Entrada em polegadas (Inch)' },
    '21':   { group: '06', canonical: 'G21', desc: 'Entrada em milímetros (Metric)' },
    '22':   { group: '04', canonical: 'G22', desc: 'Verificação limite curso armazenado ON' },
    '23':   { group: '04', canonical: 'G23', desc: 'Verificação limite curso armazenado OFF' },
    '27':   { group: '00', canonical: 'G27', desc: 'Verificação retorno referência' },
    '28':   { group: '00', canonical: 'G28', desc: 'Retorno ao 1º ponto de referência (Home)' },
    '29':   { group: '00', canonical: 'G29', desc: 'Retorno a partir do ponto de referência' },
    '30':   { group: '00', canonical: 'G30', desc: 'Retorno ao 2º/3º/4º ponto de referência' },
    '31':   { group: '00', canonical: 'G31', desc: 'Função Skip (Sonda de medição)' },
    '40':   { group: '07', canonical: 'G40', desc: 'Cancelamento compensação de raio' },
    '41':   { group: '07', canonical: 'G41', desc: 'Compensação de raio à esquerda' },
    '42':   { group: '07', canonical: 'G42', desc: 'Compensação de raio à direita' },
    '43':   { group: '08', canonical: 'G43', desc: 'Compensação comprimento ferramenta (+)' },
    '43.1': { group: '08', canonical: 'G43.1', desc: 'Compensação comprimento direção ferramenta' },
    '43.4': { group: '08', canonical: 'G43.4', desc: 'Controlo ponto central ferramenta TCP Tipo 1' },
    '43.5': { group: '08', canonical: 'G43.5', desc: 'Controlo ponto central ferramenta TCP Tipo 2' },
    '44':   { group: '08', canonical: 'G44', desc: 'Compensação comprimento ferramenta (-)' },
    '49':   { group: '08', canonical: 'G49', desc: 'Cancelamento compensação comprimento' },
    '49.1': { group: '08', canonical: 'G49.1', desc: 'Cancelamento compensação comprimento TCP' },
    '50':   { group: '11', canonical: 'G50', desc: 'Cancelamento de escala' },
    '51':   { group: '11', canonical: 'G51', desc: 'Escala ON' },
    '50.1': { group: '22', canonical: 'G50.1', desc: 'Cancelamento imagem espelho programável' },
    '51.1': { group: '22', canonical: 'G51.1', desc: 'Imagem espelho programável ON' },
    '52':   { group: '00', canonical: 'G52', desc: 'Sistema de coordenadas local' },
    '53':   { group: '00', canonical: 'G53', desc: 'Seleção sistema coordenadas máquina' },
    '53.1': { group: '00', canonical: 'G53.1', desc: 'Orientação eixo ferramenta' },
    '53.2': { group: '00', canonical: 'G53.2', desc: 'Orientação eixo ferramenta com avanço' },
    '54':   { group: '14', canonical: 'G54', desc: 'Coordenada de peça 1 (G54)' },
    '54.1': { group: '14', canonical: 'G54.1', desc: 'Coordenadas de peça adicionais (P1..P48/P300)' },
    '55':   { group: '14', canonical: 'G55', desc: 'Coordenada de peça 2 (G55)' },
    '56':   { group: '14', canonical: 'G56', desc: 'Coordenada de peça 3 (G56)' },
    '57':   { group: '14', canonical: 'G57', desc: 'Coordenada de peça 4 (G57)' },
    '58':   { group: '14', canonical: 'G58', desc: 'Coordenada de peça 5 (G58)' },
    '59':   { group: '14', canonical: 'G59', desc: 'Coordenada de peça 6 (G59)' },
    '60':   { group: '00', canonical: 'G60', desc: 'Posicionamento direção única' },
    '61':   { group: '15', canonical: 'G61', desc: 'Modo paragem exata' },
    '62':   { group: '15', canonical: 'G62', desc: 'Override automático de canto' },
    '63':   { group: '15', canonical: 'G63', desc: 'Modo roscagem' },
    '64':   { group: '15', canonical: 'G64', desc: 'Modo corte contínuo' },
    '65':   { group: '00', canonical: 'G65', desc: 'Chamada simples Custom Macro B' },
    '66':   { group: '12', canonical: 'G66', desc: 'Chamada modal Custom Macro B' },
    '67':   { group: '12', canonical: 'G67', desc: 'Cancelamento chamada modal Macro' },
    '68':   { group: '16', canonical: 'G68', desc: 'Rotação sistema coordenadas ON' },
    '68.2': { group: '16', canonical: 'G68.2', desc: 'Plano de trabalho inclinado (3+2 eixos)' },
    '68.3': { group: '16', canonical: 'G68.3', desc: 'Plano inclinado por direção ferramenta' },
    '68.4': { group: '16', canonical: 'G68.4', desc: 'Plano de trabalho inclinado incremental' },
    '69':   { group: '16', canonical: 'G69', desc: 'Cancelamento rotação coordenadas' },
    '73':   { group: '09', canonical: 'G73', desc: 'Ciclo furação picagem rápida (quebra-apara)' },
    '74':   { group: '09', canonical: 'G74', desc: 'Ciclo roscagem esquerda' },
    '76':   { group: '09', canonical: 'G76', desc: 'Ciclo mandrilagem fina com orientação' },
    '80':   { group: '09', canonical: 'G80', desc: 'Cancelamento de ciclo fixo' },
    '81':   { group: '09', canonical: 'G81', desc: 'Ciclo furação simples / centrar' },
    '82':   { group: '09', canonical: 'G82', desc: 'Ciclo furação com temporização no fundo' },
    '83':   { group: '09', canonical: 'G83', desc: 'Ciclo furação profunda com descarga (Peck)' },
    '84':   { group: '09', canonical: 'G84', desc: 'Ciclo roscagem direita com macho' },
    '85':   { group: '09', canonical: 'G85', desc: 'Ciclo mandrilagem / alargador saída em avanço' },
    '86':   { group: '09', canonical: 'G86', desc: 'Ciclo mandrilagem com paragem spindle' },
    '87':   { group: '09', canonical: 'G87', desc: 'Ciclo mandrilagem traseira (Back boring)' },
    '88':   { group: '09', canonical: 'G88', desc: 'Ciclo mandrilagem retorno manual' },
    '89':   { group: '09', canonical: 'G89', desc: 'Ciclo mandrilagem com temporização e saída em F' },
    '90':   { group: '03', canonical: 'G90', desc: 'Programação absoluta' },
    '91':   { group: '03', canonical: 'G91', desc: 'Programação incremental' },
    '92':   { group: '00', canonical: 'G92', desc: 'Definição sistema coordenadas / clamp S' },
    '92.1': { group: '00', canonical: 'G92.1', desc: 'Predefinição sistema coordenadas peça' },
    '93':   { group: '05', canonical: 'G93', desc: 'Avanço inverso do tempo' },
    '94':   { group: '05', canonical: 'G94', desc: 'Avanço por minuto (mm/min)' },
    '95':   { group: '05', canonical: 'G95', desc: 'Avanço por rotação (mm/rot)' },
    '98':   { group: '10', canonical: 'G98', desc: 'Retorno ciclo fixo ao plano inicial Z' },
    '99':   { group: '10', canonical: 'G99', desc: 'Retorno ciclo fixo ao plano R' }
  };

  const VALID_ADDRESSES = new Set([
    'O', 'N', 'G', 'M', 'T', 'H', 'D', 'S', 'F',
    'X', 'Y', 'Z', 'U', 'V', 'W', 'A', 'B', 'C',
    'I', 'J', 'K', 'R', 'Q', 'P', 'L', '/'
  ]);

  // Endereços onde a Fanuc PROÍBE ponto decimal -> Alarme PS0007 (Illegal use of decimal point)
  const INTEGER_ONLY_ADDRESSES = new Set(['O', 'N', 'T', 'H', 'D', 'M', 'S', 'L']);

  // Endereços dimensionais sujeitos à unidade mínima 0.001 mm quando Parâmetro 3401#0 (DPI) = 0
  const METRIC_DOT_ADDRESSES = new Set(['X', 'Y', 'Z', 'U', 'V', 'W', 'A', 'B', 'C', 'I', 'J', 'K', 'R']);

  const CANNED_CYCLE_SET = new Set(['73', '74', '76', '81', '82', '83', '84', '85', '86', '87', '88', '89']);
  const VALID_GCODE_OCR_STRS = new Set(Object.keys(FANUC_GCODE_TABLE).concat(['00', '01', '02', '03', '04', '05', '05.1', '07.1', '08', '09']));

  /**
   * Normalização estrita apenas para leitura OCR de fonte bitmap Fanuc
   */
  function normalizeFanucDigits(str) {
    return str
      .replace(/[oOQ]/g, '0')
      .replace(/[iIlL|!]/g, '1')
      .replace(/[zZ]/g, '2')
      .replace(/[dD]/g, '4')
      .replace(/[sS]/g, '5')
      .replace(/[b]/g, '6')
      .replace(/[?]/g, '7')
      .replace(/[B]/g, '8');
  }

  /**
   * Reconstrutor de OCR Fanuc (usado EXCLUSIVAMENTE quando o texto vem de fotografia OCR)
   */
  function cleanOcrGcode(rawText) {
    if (!rawText) return { cleaned: '', corrections: [] };

    const corrections = [];
    const rawLines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

    const uiExactNoise = /^(PROGRAM|PROG.*|MEM|EDIT|MDI|HND|JOG|RMT|DNC|STOP|RESET|ALM|SRCH|COPY|CUT|DELETE|KEYPST|PASTE|FEED.*|MM\/MIN|ACTUAL.*|POS|ABSOLUTE|RELATIVE|DIST TO GO)$/i;
    const softkeyBarRegex = /\b(SRCH|COPY|KEYPST|PASTE|DELETE|MM\/MIN)\b/i;

    const stage1Lines = [];
    rawLines.forEach((line, idx) => {
      const progHeaderMatch = line.match(/^[O0](\d{4,5})\s+PROG/i);
      if (progHeaderMatch) {
        stage1Lines.push(`O${progHeaderMatch[1]}`);
        return;
      }
      if (uiExactNoise.test(line) || softkeyBarRegex.test(line)) {
        corrections.push({ line: idx + 1, desc: `Removido texto da moldura do ecrã: "${line}"` });
        return;
      }
      stage1Lines.push(line);
    });

    const mergedLines = [];
    for (let i = 0; i < stage1Lines.length; i++) {
      let line = stage1Lines[i];
      line = line.replace(/\s+[;,:•».\-]+\s*$/, '').replace(/[;»•]+$/g, '').trim();

      const nextLine = i + 1 < stage1Lines.length ? stage1Lines[i + 1] : '';
      const nextClosesComment = nextLine.includes(')') && !nextLine.includes('(');

      if (nextClosesComment && !line.includes('(')) {
        const fixedOpen = line.replace(/^([NHMW][0-9OIlid?]+\s+)(?:t:|C\b|c\b|<|\{|\[)\s*/i, '$1( ');
        if (fixedOpen !== line) {
          corrections.push({ line: i + 1, desc: 'Parêntese "(" reconstruído em comentário multi-linha' });
          line = fixedOpen;
        }
      }

      if (line.includes('(') && !line.includes(')') && nextClosesComment) {
        const cleanNext = nextLine.replace(/\s+[;,:•».\-]+\s*$/, '').replace(/[;»•]+$/g, '').trim();
        line = `${line} ${cleanNext}`;
        i++;
      }

      if (!line.includes('(')) {
        if (/\bC\s*(ORIGENS|DIA\s*=|DIR\s*=|ESTIMATED|FRESA|BROCA|MACHO|DESB|ACAB)/i.test(line)) {
          line = line.replace(/\bC\s*(ORIGENS|DIA\s*=|DIR\s*=|ESTIMATED|FRESA|BROCA|MACHO|DESB|ACAB)/i, '($1');
          if (!line.includes(')')) line = line.replace(/[:»•.\-]+$/, '') + ')';
          corrections.push({ line: i + 1, desc: 'Delimitadores de comentário (...) reconstruídos' });
        } else if (line.includes(')') && /\bC[A-Z]{3,}/i.test(line)) {
          line = line.replace(/\bC([A-Z]{3,})/i, '($1');
          corrections.push({ line: i + 1, desc: 'Parêntese "(" reconstruído antes de comentário' });
        }
      }

      mergedLines.push(line);
    }

    const cleanedLines = [];
    mergedLines.forEach((rawLine, idx) => {
      const lineNo = idx + 1;
      let line = rawLine.replace(/^\d{1,3}\s+(?=[NHMW][0-9OIlid?]+\b)/i, '');

      const comments = [];
      let codePart = line.replace(/\([^)]*\)/g, (match) => {
        const fixedComment = match.replace(/\bDIR\s*=/gi, 'DIA=');
        comments.push(fixedComment.toUpperCase());
        return `__CMT_${comments.length - 1}__`;
      });

      const dotJoined = codePart.replace(/([0-9OIlidSs])\.\s+(\d+)(?=\s|$)/gi, '$1.$2');
      if (dotJoined !== codePart) {
        corrections.push({ line: lineNo, desc: 'Espaço interno após ponto decimal unido (ex: G05. 1 -> G05.1)' });
        codePart = dotJoined;
      }

      const commaFixed = codePart.replace(/([A-Z][-+]?[0-9OIlidSs]+),(\d*)/gi, '$1.$2');
      if (commaFixed !== codePart) {
        corrections.push({ line: lineNo, desc: 'Vírgula OCR convertida em ponto decimal (.)' });
        codePart = commaFixed;
      }

      codePart = codePart.replace(/\b([NGMTHDSXYRF])\s+([0-9OIlid?]+(?:\.\d*)?)(?=\s|$)/gi, '$1$2');

      const rawTokens = codePart.trim().split(/\s+/).filter(Boolean);
      const fixedTokens = rawTokens.map((tok, tIdx) => {
        if (tok.startsWith('__CMT_')) return tok;

        let t = tok.replace(/^[^A-Za-z0-9\-+./]+|[^A-Za-z0-9.?]+$/g, '');
        if (!t) return '';

        if (/^[O0]\d{4,5}$/i.test(t) && tIdx === 0 && rawTokens.length === 1) {
          return 'O' + t.slice(1);
        }

        if (tIdx === 0 && rawTokens.length > 1 && /^[NHMW][0-9OIlid?]{1,5}$/i.test(t)) {
          const lead = t[0].toUpperCase();
          const digits = normalizeFanucDigits(t.slice(1));
          if (lead === 'N' || lead === 'H' || lead === 'W') {
            const rebuilt = 'N' + digits;
            if (rebuilt !== t.toUpperCase()) {
              corrections.push({ line: lineNo, desc: `Endereço de bloco "${t}" -> "${rebuilt}"` });
            }
            return rebuilt;
          }
        }

        if (/^[vV][-+]?[0-9OIlid?.]+$/.test(t)) {
          const digits = normalizeFanucDigits(t.slice(1));
          const rebuilt = 'Y' + digits;
          corrections.push({ line: lineNo, desc: `Endereço "${t}" -> "${rebuilt}"` });
          return rebuilt;
        }

        if (/^[0-9]/.test(t)) {
          const firstDigit = t[0];
          const restNorm = normalizeFanucDigits(t.slice(1));
          const nextTok = rawTokens[tIdx + 1] || '';

          if (firstDigit === '2' && (restNorm.includes('.') || restNorm.startsWith('-'))) {
            const rebuilt = 'Z' + restNorm;
            corrections.push({ line: lineNo, desc: `Glifo Fanuc "${t}" -> "${rebuilt}"` });
            return rebuilt;
          }
          if ((firstDigit === '1' || firstDigit === '7') && /^\d{1,2}$/.test(restNorm)) {
            const isAloneInBlock = (tIdx === 1 && rawTokens.length === 2 && /^[NHMW]/i.test(rawTokens[0])) || rawTokens.length === 1;
            const isBeforeM6 = /^M0*6$/i.test(nextTok);
            if (isAloneInBlock || isBeforeM6) {
              const rebuilt = 'T' + restNorm;
              corrections.push({ line: lineNo, desc: `Glifo Fanuc "${t}" -> "${rebuilt}"` });
              return rebuilt;
            }
          }
          if (firstDigit === '5' && /^\d{3,5}$/.test(restNorm) && !restNorm.includes('.')) {
            const rebuilt = 'S' + restNorm;
            corrections.push({ line: lineNo, desc: `Glifo Fanuc "${t}" -> "${rebuilt}"` });
            return rebuilt;
          }
          if (firstDigit === '6' && VALID_GCODE_OCR_STRS.has(restNorm)) {
            const rebuilt = 'G' + restNorm;
            corrections.push({ line: lineNo, desc: `Glifo Fanuc "${t}" -> "${rebuilt}"` });
            return rebuilt;
          }
        }

        const addrMatch = t.match(/^([A-Za-z])([-+]?[A-Za-z0-9?.]+)$/);
        if (addrMatch) {
          const letter = addrMatch[1].toUpperCase();
          if (letter === 'O' && tIdx === 0) {
            return 'O' + normalizeFanucDigits(addrMatch[2]);
          }
          if ('NGMTHDSXYZRIJKFQP'.includes(letter)) {
            const normVal = normalizeFanucDigits(addrMatch[2]);
            if (/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(normVal)) {
              const rebuilt = letter + normVal;
              if (rebuilt !== t) {
                corrections.push({ line: lineNo, desc: `"${t}" -> "${rebuilt}"` });
              }
              return rebuilt;
            }
          }
        }

        return t.toUpperCase();
      }).filter(Boolean);

      let finalLine = fixedTokens.join(' ');
      finalLine = finalLine.replace(/__CMT_(\d+)__/g, (_, i) => comments[Number(i)]);
      if (finalLine.trim()) cleanedLines.push(finalLine.trim());
    });

    return {
      cleaned: cleanedLines.join('\n'),
      corrections
    };
  }

  /**
   * LEXER ESTRITO ISO FANUC (Caractere a caractere — NÃO ignora sintaxe ilegal!)
   * Deteta:
   *  - Comentários não fechados '(' ou órfãos ')' / aninhados '((' -> Erro Formato Fanuc PS0003
   *  - Endereços sem número (ex: "G", "X-") -> PS0004 / PS0009
   *  - Números sem letra de endereço (ex: "215." escrito manualmente) -> PS0009
   *  - Duplo ponto decimal (ex: "X10.5.2") -> PS0007
   *  - Expressões Custom Macro B (#, [...], IF, WHILE, GOTO, DO, END) tratadas separadamente sem falsos positivos
   */
  function lexFanucBlock(rawLine) {
    const lexErrors = [];
    const comments = [];
    const words = [];

    // Verificar delimitadores de fita '%'
    const trimmedFull = rawLine.trim();
    if (trimmedFull === '%') {
      return { raw: rawLine, isTapeDelimiter: true, isEmpty: false, blockSkip: false, hasMacro: false, comments, words, lexErrors };
    }

    // 1. Extrair comentários validando balanceamento estrito de '(' e ')'
    let codeChars = '';
    let depth = 0;
    let currentComment = '';

    for (let i = 0; i < rawLine.length; i++) {
      const ch = rawLine[i];
      if (ch === ';' && depth === 0) {
        // ';' (EOB Fanuc) termina o bloco ativo; tudo depois na mesma linha é ignorado pelo controlo
        break;
      }
      if (ch === '(') {
        if (depth > 0) {
          lexErrors.push({
            code: 'PS0003',
            title: 'Parênteses de comentário aninhados "((" inválidos',
            detail: `O formato ISO Fanuc não permite abrir "(" dentro de um comentário já aberto (coluna ${i + 1}).`,
            fix: 'Remove o parêntese "(" duplicado dentro do comentário.'
          });
        }
        depth++;
      } else if (ch === ')') {
        if (depth === 0) {
          lexErrors.push({
            code: 'PS0003',
            title: 'Parêntese de fecho ")" sem abertura "(" correspondente!',
            detail: `Encontrado ")" órfão na coluna ${i + 1}. Tudo antes dele foi lido como código CNC ativo pela máquina!`,
            fix: 'Coloca o parêntese "(" no início do comentário.'
          });
        } else {
          depth--;
          if (depth === 0) {
            comments.push(currentComment.trim());
            currentComment = '';
            codeChars += ' ';
          }
        }
      } else if (depth > 0) {
        currentComment += ch;
      } else {
        codeChars += ch;
      }
    }

    if (depth > 0) {
      lexErrors.push({
        code: 'PS0003',
        title: 'Comentário "(" aberto e não fechado com ")" antes do fim do bloco (EOB)!',
        detail: 'Na Fanuc, um parêntese "(" sem ")" até ao fim do bloco provoca erro de formato na leitura.',
        fix: 'Fecha o comentário com ")" antes do fim da linha.'
      });
    }

    const cleanUpper = codeChars.trim().toUpperCase();
    if (!cleanUpper && comments.length === 0 && lexErrors.length === 0) {
      return { raw: rawLine, isTapeDelimiter: false, isEmpty: true, blockSkip: false, hasMacro: false, comments, words, lexErrors };
    }

    // Detetar Custom Macro B (variáveis #, atribuições =, saltos IF/WHILE/GOTO/DO/END/SIN/COS/SQRT)
    const hasMacro = /[#\[\]=]|\b(IF|THEN|GOTO|WHILE|DO\d*|END\d*|SIN|COS|TAN|ATAN|SQRT|ABS|ROUND|FIX|FUP|LN|EXP)\b/.test(cleanUpper);
    if (hasMacro) {
      // Em blocos Macro, extrair apenas palavras ISO simples fora de [...] para manter tracking modal básico sem falsos erros léxicos
      const strippedBrackets = cleanUpper.replace(/\[[^\]]*\]/g, '0');
      const simpleRegex = /\b([GMTN])(\d+(?:\.\d+)?)\b/g;
      let m;
      while ((m = simpleRegex.exec(strippedBrackets)) !== null) {
        words.push({
          letter: m[1],
          rawVal: m[2],
          numVal: Number(m[2]),
          hasDot: m[2].includes('.'),
          rawWord: m[0]
        });
      }
      return { raw: rawLine, isTapeDelimiter: false, isEmpty: false, blockSkip: cleanUpper.startsWith('/'), hasMacro: true, comments, words, lexErrors };
    }

    // 2. Verificar Optional Block Skip ('/' ou '/1'../'9' no início do bloco)
    let pos = 0;
    let blockSkip = false;
    const len = cleanUpper.length;

    while (pos < len && /\s/.test(cleanUpper[pos])) pos++;
    if (pos < len && cleanUpper[pos] === '/') {
      blockSkip = true;
      pos++;
      if (pos < len && /[1-9]/.test(cleanUpper[pos])) pos++;
    }

    // 3. Scanner léxico estrito palavra a palavra
    while (pos < len) {
      while (pos < len && /\s/.test(cleanUpper[pos])) pos++;
      if (pos >= len) break;

      const ch = cleanUpper[pos];

      // Se começar por número, sinal ou ponto sem letra de endereço antes -> Alarme Fanuc PS0009!
      if (/[0-9\-+.]/.test(ch)) {
        let badStart = pos;
        while (pos < len && !/\s/.test(cleanUpper[pos]) && !/[A-Z]/.test(cleanUpper[pos])) pos++;
        const orphanNum = cleanUpper.slice(badStart, pos);
        lexErrors.push({
          code: 'PS0009',
          title: `Valor numérico "${orphanNum}" sem letra de endereço CNC!`,
          detail: `Em código ISO Fanuc, nenhum número pode existir sem letra de endereço (X, Y, Z, F, S, G...). Gera Alarme PS0009 (Illegal Address Input).`,
          fix: orphanNum.startsWith('2')
            ? `Verifica se querias escrever "Z${orphanNum.slice(1)}" (falta a letra de eixo).`
            : `Adiciona a letra do endereço correspondente antes de "${orphanNum}".`
        });
        continue;
      }

      if (/[A-Z]/.test(ch)) {
        const letter = ch;
        pos++;
        while (pos < len && cleanUpper[pos] === ' ') {
          // Na Fanuc, espaços entre letra e número são ignorados pelo leitor de fita, exceto se vier outra letra logo a seguir
          pos++;
        }

        let numStart = pos;
        if (pos < len && (cleanUpper[pos] === '+' || cleanUpper[pos] === '-')) pos++;

        let digitCount = 0;
        let dotCount = 0;
        while (pos < len) {
          const c = cleanUpper[pos];
          if (c >= '0' && c <= '9') {
            digitCount++;
            pos++;
          } else if (c === '.') {
            dotCount++;
            pos++;
          } else {
            break;
          }
        }

        const rawVal = cleanUpper.slice(numStart, pos);
        const isMacroCallLine = /\bG0*6[56]\b/.test(cleanUpper);

        if (!VALID_ADDRESSES.has(letter) && !(letter === 'E' && isMacroCallLine)) {
          lexErrors.push({
            code: 'PS0009',
            title: `Endereço "${letter}${rawVal}" inválido em fresagem Fanuc ISO!`,
            detail: `A letra "${letter}" não é um endereço standard reconhecido pelo controlador (Alarme PS0009).`,
            fix: `Verifica se houve erro de digitação no endereço "${letter}${rawVal}".`
          });
          continue;
        }

        if (digitCount === 0) {
          lexErrors.push({
            code: 'PS0004',
            title: `Endereço "${letter}${rawVal}" sem valor numérico!`,
            detail: `A letra "${letter}" foi escrita sem dígitos válidos a seguir (Alarme Fanuc PS0004 / PS0009).`,
            fix: `Completa o valor numérico de "${letter}" ou remove a letra solta.`
          });
          continue;
        }

        if (dotCount > 1) {
          lexErrors.push({
            code: 'PS0007',
            title: `Múltiplos pontos decimais em "${letter}${rawVal}" (Alarme PS0007)!`,
            detail: `A palavra "${letter}${rawVal}" contém ${dotCount} pontos decimais. O controlador Fanuc bloqueia imediatamente com PS0007.`,
            fix: `Corrige o formato numérico de "${letter}${rawVal}".`
          });
          continue;
        }

        const numVal = Number(rawVal);
        words.push({
          letter,
          rawVal,
          numVal,
          hasDot: dotCount === 1,
          rawWord: `${letter}${rawVal}`
        });
        continue;
      }

      // Qualquer outro símbolo inesperado fora de comentário (ex: @, $, *, ,, :)
      lexErrors.push({
        code: 'PS0009',
        title: `Caractere ilegal "${ch}" fora de comentário!`,
        detail: ch === ','
          ? `Encontrada vírgula "," no código ativo. Na Fanuc o separador decimal é exclusivamente o ponto "." (Alarme PS0009).`
          : `O símbolo "${ch}" não é válido fora de comentários (...) em programação ISO Fanuc.`,
        fix: ch === ',' ? 'Substitui a vírgula "," por ponto decimal ".".' : `Remove o símbolo "${ch}".`
      });
      pos++;
    }

    return {
      raw: rawLine,
      isTapeDelimiter: false,
      isEmpty: false,
      blockSkip,
      hasMacro: false,
      comments,
      words,
      lexErrors
    };
  }

  /**
   * Formata chave canónica para pesquisa na FANUC_GCODE_TABLE (ex: G00 -> '0', G05.1 -> '5.1', G54.1 -> '54.1')
   */
  function normalizeGKey(gWord) {
    if (gWord.hasDot) {
      const parts = gWord.rawVal.replace(/^\+/, '').split('.');
      const intPart = String(parseInt(parts[0] || '0', 10));
      const decPart = parts[1] || '';
      return decPart === '' ? `${intPart}.` : `${intPart}.${decPart}`;
    }
    return String(parseInt(gWord.rawVal, 10));
  }

  /**
   * MOTOR TÉCNICO PRINCIPAL DE VERIFICAÇÃO ESTÁTICA FANUC
   */
  function analyzeFanucCode(codeText, options = {}) {
    const settings = Object.assign({
      enforceTMatchesHD: true,    // Regra de oficina T = H = D
      calculatorDecimal: false,   // Parâm. 3401#0 DPI: false = Standard Fanuc (Z15 -> 0.015mm), true = Calculadora (Z15 -> 15mm)
      arcToleranceMm: 0.020,      // Parâm. 3410: Tolerância radial de arco G02/G03 (mm)
      m29RequiredForG84: false    // Se Parâm. 5200#0 G84=1, M29 não é obrigatório; mantemos informativo se ausente
    }, options);

    // Pré-unir apenas comentários multi-linha legítimos que abrem numa linha e fecham na imediata seguinte
    const rawInputLines = (codeText || '').split(/\r?\n/);
    const lines = [];
    for (let i = 0; i < rawInputLines.length; i++) {
      let cur = rawInputLines[i];
      if (cur.lastIndexOf('(') > cur.lastIndexOf(')')) {
        // Unir comentário multi-linha preservando o alinhamento exato 1-para-1 do número de linhas!
        if (i + 1 < rawInputLines.length && rawInputLines[i + 1].includes(')') && !rawInputLines[i + 1].includes('(')) {
          cur = cur + ' ' + rawInputLines[i + 1].trim();
          lines.push(cur);
          lines.push('');
          i++;
          continue;
        } else if (
          i + 2 < rawInputLines.length &&
          !rawInputLines[i + 1].includes('(') && !rawInputLines[i + 1].includes(')') &&
          rawInputLines[i + 2].includes(')') && !rawInputLines[i + 2].includes('(')
        ) {
          cur = cur + ' ' + rawInputLines[i + 1].trim() + ' ' + rawInputLines[i + 2].trim();
          lines.push(cur);
          lines.push('');
          lines.push('');
          i += 2;
          continue;
        }
      }
      lines.push(cur);
    }

    // Determinar tecnicamente se o código analisado é um Programa Completo, um Subprograma (M99) ou um Excerto Intermédio!
    const codeNoComments = lines.map((l) => l.replace(/\([^)]*\)/g, '').replace(/;.*$/, '')).join('\n');
    const hasProgramStart = /(?:^|\n)\s*(?:%|O\d+|\bG49\b|\bG21\b|\bG20\b)/i.test(codeNoComments);
    const sawAnyM6 = /\bM0*6\b(?!.*G0*6[56])/i.test(codeNoComments) && lines.some((l) => {
      const noCmt = l.replace(/\([^)]*\)/g, '').replace(/;.*$/, '');
      return /\bM0*6\b/i.test(noCmt) && !/\bG0*6[56]\b/i.test(noCmt);
    });
    const sawM30OrM02 = lines.some((l) => {
      const noCmt = l.replace(/\([^)]*\)/g, '').replace(/;.*$/, '');
      return /\bM0*(?:2|30)\b/i.test(noCmt) && !/\bG0*6[56]\b/i.test(noCmt);
    });
    const sawM99 = lines.some((l) => {
      const noCmt = l.replace(/\([^)]*\)/g, '').replace(/;.*$/, '');
      return /\bM0*99\b/i.test(noCmt) && !/\bG0*6[56]\b/i.test(noCmt);
    });
    const isStandaloneSubprogram = sawM99 && !sawM30OrM02 && !sawAnyM6;
    const isPartialExcerpt = !hasProgramStart && !sawAnyM6;
    let inheritsModalContext = isPartialExcerpt || isStandaloneSubprogram;

    const issues = [];
    const lineAnnotations = [];
    const workOffsetsUsed = new Set();
    const toolsMap = new Map();
    const subprogCallerSnapshots = new Map(); // subprogram number -> cloned modal state at M98 call site
    let afterMainProgramEnd = false;

    function isLengthCancelled(g08) {
      return g08 === 'G49' || g08 === 'G49.1';
    }

    // Estado Modal Completo Fanuc (fiel ao painel MODAL do controlador)
    const modal = {
      group01_motion: inheritsModalContext ? null : 'G00',   // G00, G01, G02, G03
      group02_plane: 'G17',                                  // G17, G18, G19
      group03_absInc: inheritsModalContext ? null : 'G90',   // G90, G91
      group05_feed: 'G94',                                   // G93, G94, G95
      group06_units: 'G21',                                  // G20, G21
      group07_cutterComp: 'G40',                             // G40, G41, G42
      group08_lengthComp: inheritsModalContext ? null : 'G49', // G43, G44, G49, G43.4, G49.1
      group09_canned: 'G80',                                 // G80, G73..G89
      group10_return: 'G98',                                 // G98, G99
      group11_scaling: 'G50',                                // G50, G51
      group12_macroModal: 'G67',                             // G66, G67
      group14_wcs: null,                                     // G54..G59, G54.1 P..
      group15_cutMode: 'G64',                                // G61..G64
      group16_rotation: 'G69',                               // G68, G68.2, G69

      aiccActive: false,          // G05.1 Q1 ou G05 P10000 ativo
      probeActive: false,         // G65 P9832 (Sonda Renishaw ON)
      g52Active: false,           // Deslocamento local G52 não nulo ativo
      spindleState: inheritsModalContext ? null : 'M05', // M03, M04, M05
      coolantState: 'M09',
      rigidTapM29: false,
      m29Rpm: null,

      spindleTool: null,          // Ferramenta fisicamente no spindle (após M06)
      preStagedTool: null,        // Ferramenta pré-indexada no magazine (Txx sem M06)
      activeH: null,
      activeD: null,
      activeS: null,
      activeF: null,

      // Coordenadas rastreadas exatamente (null = desconhecida, NUNCA inventar 0!)
      posX: null,
      posY: null,
      posZ: null,
      justDidG91RefReturn: false  // Deteta esquecimento de G90 após G91 G28 Z0.
    };

    let programNumber = null;
    let programComment = null;
    let pendingToolComment = null;
    let warnedMissingWcs = false;
    let warnedMissingG43 = false;

    const segments = [];
    const MAX_STORED_SEGMENTS = 25000;
    let totalRapidMm = 0;
    let totalCutMm = 0;
    let totalEstimatedSec = 0;
    let toolChangeCount = 0;

    // Parâmetros ativos do ciclo fixo atual (para calcular tempo/furos em blocos modais subsequentes!)
    const activeCycleParams = {
      r: null,
      z: null,
      q: null,
      pMs: 0
    };

    function getOrCreateTool(tNum) {
      const key = tNum !== null && tNum !== undefined ? tNum : 0;
      if (!toolsMap.has(key)) {
        toolsMap.set(key, {
          toolNumber: key,
          label: key > 0 ? `T${key}` : 'Operação Atual (Sem T/M6 no excerto)',
          description: '',
          parsedDiameter: null,
          parsedCornerRadius: null,
          precalledNext: null,
          hOffsets: new Set(),
          dOffsets: new Set(),
          workOffsets: new Set(),
          usesRadiusComp: false,
          compModes: new Set(),
          cyclesUsed: new Set(),
          tappingDetails: [],
          maxS: 0,
          minF: Infinity,
          maxF: 0,
          minX: Infinity,
          maxX: -Infinity,
          minY: Infinity,
          maxY: -Infinity,
          minZ: Infinity,
          maxZ: -Infinity,
          minCuttingZ: Infinity, // Distingue Z de corte (G01/G02/G03/Ciclo) de Z de posicionamento rápido G00!
          rapidDistMm: 0,
          cutDistMm: 0,
          estimatedSeconds: 0,
          holeCount: 0,
          firstLine: null,
          hasLengthComp: false
        });
      }
      return toolsMap.get(key);
    }

    function pushIssue(lineIssues, severity, alarmCode, lineNum, rawCode, title, detail, fix) {
      const fullTitle = alarmCode ? `[${alarmCode}] ${title}` : title;
      const obj = { severity, alarmCode, line: lineNum, rawCode, title: fullTitle, detail, fix };
      issues.push(obj);
      lineIssues.push(obj);
    }

    lines.forEach((rawLine, index) => {
      const lineNum = index + 1;
      const lexed = lexFanucBlock(rawLine);
      const lineIssues = [];

      // Registar imediatamente erros léxicos estritos (PS0003, PS0004, PS0007, PS0009)
      lexed.lexErrors.forEach((le) => {
        pushIssue(lineIssues, 'error', le.code, lineNum, rawLine, le.title, le.detail, le.fix);
      });

      if (lexed.isEmpty || lexed.isTapeDelimiter) {
        lineAnnotations.push({ lineNum, rawLine, lexed, issues: lineIssues, modalSnapshot: snapshotModal(modal) });
        return;
      }

      // Extrair metadados de comentários (ex: "( DIA= 16.0 RC= 0.0)" do PowerMill/CAM)
      lexed.comments.forEach((cmt) => {
        if (/\b(DIA|DIAM|FRESA|BROCA|MACHO|ALARG|RC|R\s*=)/i.test(cmt)) {
          pendingToolComment = cmt;
        }
      });

      if (lexed.hasMacro) {
        // Atualizar apenas G/M básicos visíveis no bloco Macro e prosseguir sem inventar alarmes em expressões paramétricas
        lexed.words.forEach((w) => {
          if (w.letter === 'G') {
            const info = FANUC_GCODE_TABLE[normalizeGKey(w)];
            if (info && info.group === '03') modal.group03_absInc = info.canonical;
            if (info && info.group === '01') modal.group01_motion = info.canonical;
          }
        });
        lineAnnotations.push({ lineNum, rawLine, lexed, issues: lineIssues, modalSnapshot: snapshotModal(modal) });
        return;
      }

      const words = lexed.words;
      const byLetter = (ltr) => words.filter((w) => w.letter === ltr);
      const lastByLetter = (ltr) => {
        for (let idx = words.length - 1; idx >= 0; idx--) {
          if (words[idx].letter === ltr) return words[idx];
        }
        return undefined;
      };

      const oWord = lastByLetter('O');
      if (oWord && !programNumber) {
        programNumber = 'O' + String(Math.trunc(oWord.numVal)).padStart(4, '0');
        if (lexed.comments.length > 0) programComment = lexed.comments[0];
      } else if (oWord && afterMainProgramEnd) {
        const subNum = Math.trunc(oWord.numVal);
        const callerSnap = subprogCallerSnapshots.get(subNum);
        if (callerSnap) {
          Object.assign(modal, callerSnap);
          inheritsModalContext = false;
        } else {
          inheritsModalContext = true;
          modal.group08_lengthComp = null;
          modal.spindleState = null;
          modal.group01_motion = null;
          modal.group03_absInc = null;
        }
        warnedMissingWcs = false;
        warnedMissingG43 = false;
      } else if (!programComment && index < 4 && lexed.comments.length > 0 && words.every((w) => w.letter === 'N')) {
        programComment = lexed.comments[0];
      }

      const gWords = byLetter('G');
      const mWords = byLetter('M');
      const tWords = byLetter('T');
      const hWords = byLetter('H');
      const dWords = byLetter('D');
      const pWord = lastByLetter('P');
      const qWord = lastByLetter('Q');
      const rWord = lastByLetter('R');
      const sWord = lastByLetter('S');
      const fWord = lastByLetter('F');
      const xWord = lastByLetter('X');
      const yWord = lastByLetter('Y');
      const zWord = lastByLetter('Z');
      const iWord = lastByLetter('I');
      const jWord = lastByLetter('J');
      const kWord = lastByLetter('K');

      // Verificar endereços duplicados no mesmo bloco (ex: "G01 X50. X-50." onde a Fanuc sobrescreve com o último!)
      const addrCounts = new Map();
      words.forEach((w) => {
        if (w.letter === 'G' || w.letter === 'M' || w.letter === 'N') return;
        addrCounts.set(w.letter, (addrCounts.get(w.letter) || 0) + 1);
      });
      addrCounts.forEach((cnt, ltr) => {
        if (cnt > 1) {
          const allSame = byLetter(ltr);
          const lastW = allSame[allSame.length - 1];
          pushIssue(
            lineIssues,
            'warning',
            'DUP-ADDR',
            lineNum,
            rawLine,
            `Endereço "${ltr}" repetido ${cnt} vezes no mesmo bloco (${allSame.map((w) => w.rawWord).join(' ')})!`,
            `Na Fanuc, escrever múltiplos endereços "${ltr}" na mesma linha faz o controlador sobrescrever os anteriores e executar apenas "${lastW.rawWord}"!`,
            `Remove o endereço duplicado e mantém apenas a coordenada/valor pretendido.`
          );
        }
      });

      // =========================================================================
      // 1. VALIDAÇÃO DE CÓDIGOS G E CONFLITOS DE GRUPOS MODAIS (PS0010)
      // =========================================================================
      const groupsSeenInBlock = new Map();
      const gEntries = [];

      gWords.forEach((gw) => {
        const gKey = normalizeGKey(gw);
        const gInfo = FANUC_GCODE_TABLE[gKey];
        if (!gInfo) {
          pushIssue(
            lineIssues,
            'error',
            'PS0010',
            lineNum,
            rawLine,
            `Código "${gw.rawWord}" inexistente ou inválido em fresagem Fanuc!`,
            `O código "${gw.rawWord}" não pertence à tabela ISO Fanuc Série 0i-MF/31i-MB e gera Alarme PS0010 (Improper G-Code).`,
            `Verifica se houve erro de digitação (ex: G00, G01, G43, G54, G05.1, G54.1).`
          );
          return;
        }
        gEntries.push({ word: gw, key: gKey, info: gInfo });

        if (gInfo.group !== '00') {
          if (groupsSeenInBlock.has(gInfo.group)) {
            const prevG = groupsSeenInBlock.get(gInfo.group);
            if (prevG !== gInfo.canonical) {
              pushIssue(
                lineIssues,
                'warning',
                'MODAL',
                lineNum,
                rawLine,
                `Conflito do mesmo Grupo Modal ${gInfo.group} no mesmo bloco (${prevG} e ${gInfo.canonical})!`,
                `Foram programados dois códigos contraditórios do Grupo ${gInfo.group} na mesma linha. Na Fanuc apenas o último (${gInfo.canonical}) tem efeito, anulando ${prevG}.`,
                `Mantém apenas o código pretendido (${prevG} ou ${gInfo.canonical}) no bloco.`
              );
            }
          }
          groupsSeenInBlock.set(gInfo.group, gInfo.canonical);
        }
      });

      const hasOneShot = (canon) => gEntries.some((e) => e.info.canonical === canon);
      const isG04 = hasOneShot('G04');
      const isG05_1 = hasOneShot('G05.1');
      const isG05 = hasOneShot('G05');
      const isG10 = hasOneShot('G10');
      const isG28 = hasOneShot('G28');
      const isG30 = hasOneShot('G30');
      const isG31 = hasOneShot('G31');
      const isG52 = hasOneShot('G52');
      const isG53 = hasOneShot('G53');
      const isG65 = hasOneShot('G65');
      const isG92 = hasOneShot('G92');
      const isMacroCall = isG65 || groupsSeenInBlock.get('12') === 'G66';
      const lWord = lastByLetter('L');
      const isG10Param = isG10 && lWord && (Math.trunc(lWord.numVal) === 50 || Math.trunc(lWord.numVal) === 52);
      const effectiveCanned = groupsSeenInBlock.get('09') || (groupsSeenInBlock.has('01') ? 'G80' : modal.group09_canned);

      // Conflito crítico Grupo 01 (G00..G03) + Grupo 09 (Ciclo Fixo G73..G89) no mesmo bloco!
      if (groupsSeenInBlock.has('01') && groupsSeenInBlock.has('09') && groupsSeenInBlock.get('09') !== 'G80') {
        pushIssue(
          lineIssues,
          'error',
          'MODAL-01/09',
          lineNum,
          rawLine,
          `Conflito entre movimento ${groupsSeenInBlock.get('01')} (Grupo 01) e ciclo fixo ${groupsSeenInBlock.get('09')} (Grupo 09)!`,
          `Na Fanuc, comandar ${groupsSeenInBlock.get('01')} no mesmo bloco de ${groupsSeenInBlock.get('09')} pode cancelar imediatamente o ciclo fixo conforme a ordem de leitura no bloco.`,
          `Remove ${groupsSeenInBlock.get('01')} da linha do ciclo fixo ${groupsSeenInBlock.get('09')}.`
        );
      }

      // =========================================================================
      // 2. VALIDAÇÃO DE PONTO DECIMAL ILEGAL (PS0007) E OMISSÃO DE PONTO (IS-B)
      // =========================================================================
      words.forEach((w) => {
        // 2a) Endereços inteiros estritos que geram Alarme PS0007 se tiverem '.'
        // Nota: Em G65/G66, as letras T, H, D, M, S são argumentos locais (#20,#11,#7,#13,#19) e ACEITAM decimais (ex: D40.0 H0.2)!
        const isStrictIntAddr = isMacroCall
          ? (w.letter === 'O' || w.letter === 'N' || w.letter === 'L')
          : INTEGER_ONLY_ADDRESSES.has(w.letter);

        if (isStrictIntAddr && w.hasDot) {
          pushIssue(
            lineIssues,
            'error',
            'PS0007',
            lineNum,
            rawLine,
            `Ponto decimal proibido no endereço "${w.rawWord}"!`,
            `Na Fanuc, os endereços O, N, T, H, D, M, S e L exigem números inteiros. "${w.rawWord}" dispara imediatamente Alarme PS0007 (Illegal use of decimal point).`,
            `Remove o ponto decimal: "${w.letter}${Math.trunc(w.numVal)}".`
          );
        }

        // Endereço P: proíbe SEMPRE ponto decimal (G04 P, G54.1 P, M98 P, G65/G66 P, G10 P, G82/G88/G89/G76 P, G05 P)
        if (w.letter === 'P' && w.hasDot) {
          pushIssue(
            lineIssues,
            'error',
            'PS0007',
            lineNum,
            rawLine,
            `Ponto decimal proibido em "${w.rawWord}"!`,
            `Em G04 (temporização em ms), G54.1 P1..P48, G65/G66, G10, ciclos fixos e M98, o endereço P exige número inteiro (Alarme Fanuc PS0007).`,
            isG04
              ? `Usa inteiro em milissegundos (ex: G04 P${Math.round(w.numVal * 1000)}) ou usa endereço X com ponto em segundos (G04 X${w.rawVal}).`
              : `Escreve P como inteiro: "P${Math.trunc(w.numVal)}".`
          );
        }

        // Endereços Q e R em G05.1 Q1 R1..R10: inteiros estritos sem ponto decimal!
        if ((w.letter === 'Q' || w.letter === 'R') && isG05_1 && w.hasDot) {
          pushIssue(
            lineIssues,
            'error',
            'PS0007',
            lineNum,
            rawLine,
            `Ponto decimal inválido em "G05.1 ${w.rawWord}"!`,
            `No controlo AICC (G05.1), Q0/Q1 e o nível de precisão R1..R10 são inteiros sem ponto decimal (Alarme PS0007).`,
            `Altera para "${w.letter}${Math.trunc(w.numVal)}".`
          );
        }

        // Endereço K em Ciclos Fixos (G73..G89): K é contador inteiro de repetições (proíbe ponto decimal PS0007!)
        if (w.letter === 'K' && effectiveCanned !== 'G80' && !isMacroCall && w.hasDot) {
          pushIssue(
            lineIssues,
            'error',
            'PS0007',
            lineNum,
            rawLine,
            `Ponto decimal proibido no contador de repetições "${w.rawWord}" em ${effectiveCanned}!`,
            `Nos ciclos fixos Fanuc (G73–G89), o endereço K define o número inteiro de repetições do furo (ex: K0 ou K4) e gera Alarme PS0007 se tiver ponto decimal.`,
            `Escreve K como número inteiro: "K${Math.trunc(w.numVal)}".`
          );
        }

        // 2b) Omissão de ponto decimal em coordenadas / cotas (Parâm. 3401#0 DPI = 0 standard Fanuc)
        if (!settings.calculatorDecimal && !isG10Param) {
          const isAiccPrecisionR = isG05_1 && w.letter === 'R';
          const isCannedRepeatK = effectiveCanned !== 'G80' && !isMacroCall && w.letter === 'K';

          if (METRIC_DOT_ADDRESSES.has(w.letter) && !isAiccPrecisionR && !isCannedRepeatK && !w.hasDot && w.numVal !== 0) {
            // Exceção G04 X1000 (1000 ms), mas avisar do valor interpretado
            if (isG04 && w.letter === 'X') {
              pushIssue(
                lineIssues,
                'info',
                'G04-MS',
                lineNum,
                rawLine,
                `Temporização G04 ${w.rawWord} sem ponto = ${(w.numVal / 1000).toFixed(3)} segundos`,
                `Em G04, X sem ponto é interpretado em milésimos de segundo (${(w.numVal / 1000).toFixed(3)} s). Para maior clareza usa G04 P${Math.trunc(w.numVal)} ou G04 X com ponto.`,
                `Confirma se o tempo pretendido é ${(w.numVal / 1000).toFixed(3)} s.`
              );
            } else {
              const interpretedMm = (w.numVal * 0.001).toFixed(3);
              const unitStr = modal.group06_units === 'G20' ? 'in' : 'mm';
              const isAngleR = gEntries.some((e) => e.info.canonical === 'G68') && w.letter === 'R';
              pushIssue(
                lineIssues,
                'error',
                'DPI-0.001',
                lineNum,
                rawLine,
                `Coordenada/parâmetro "${w.rawWord}" sem ponto decimal!`,
                isAngleR
                  ? `Em G68 (rotação de coordenadas), "${w.rawWord}" sem ponto é lido como ${interpretedMm}° em vez de ${w.numVal}°!`
                  : `Com Parâm. 3401#0 (DPI)=0 (padrão Fanuc), "${w.rawWord}" é lido em incrementos mínimos como ${w.letter}${interpretedMm} ${unitStr} (e NÃO ${w.numVal} ${unitStr})!`,
                `Escreve "${w.rawWord}." com ponto decimal explícito.`
              );
            }
          }

          // Q sem ponto num ciclo de picagem G73 / G83 / G76 -> Q3 vale 0.003 mm!
          if (w.letter === 'Q' && !isG05_1 && !isG05 && !isMacroCall && (effectiveCanned === 'G83' || effectiveCanned === 'G73' || effectiveCanned === 'G76')) {
            if (!w.hasDot && w.numVal !== 0) {
              pushIssue(
                lineIssues,
                'error',
                'DPI-0.001',
                lineNum,
                rawLine,
                `Incremento de picagem "${w.rawWord}" sem ponto decimal em ${effectiveCanned}!`,
                `Na Fanuc, "${w.rawWord}" em ${effectiveCanned} vale ${(w.numVal * 0.001).toFixed(3)} mm por picagem (vai executar milhares de micro-picagens de milésimos e queimar a ferramenta)!`,
                `Escreve "${w.rawWord}." com ponto decimal (ex: Q3. para 3.0 mm).`
              );
            }
          }
        }
      });

      // Avanço F em G95 (mm/rot) sem ponto decimal
      const blockFeedMode = groupsSeenInBlock.get('05') || modal.group05_feed;
      if (!settings.calculatorDecimal && fWord && blockFeedMode === 'G95' && !fWord.hasDot && fWord.numVal !== 0) {
        pushIssue(
          lineIssues,
          'error',
          'G95-F',
          lineNum,
          rawLine,
          `Avanço "${fWord.rawWord}" sem ponto decimal em modo G95 (mm/rot)!`,
          `Em avanço por rotação (G95), "${fWord.rawWord}" sem ponto não representa ${fWord.numVal} mm/rot (em IS-B corresponde a milésimos).`,
          `Programa o passo/avanço em G95 sempre com ponto decimal (ex: F0.15 ou F1.25).`
        );
      }

      // =========================================================================
      // 3. CONTROLO AICC / HPCC (G05.1 / G05), G04, G10, G52 E MACRO / SONDA (G65/G66)
      // =========================================================================
      if (isG04) {
        const uDwell = lastByLetter('U');
        const dwellWord = pWord || xWord || uDwell;
        if (!dwellWord) {
          pushIssue(
            lineIssues,
            'error',
            'PS0009',
            lineNum,
            rawLine,
            `Temporização G04 sem tempo P ou X especificado!`,
            `O comando G04 requer o tempo de pausa em P (milissegundos inteiros, ex: G04 P500) ou X (segundos com ponto, ex: G04 X0.5).`,
            `Adiciona P ou X ao bloco G04.`
          );
        } else if (dwellWord.numVal < 0) {
          pushIssue(
            lineIssues,
            'error',
            'PS0009',
            lineNum,
            rawLine,
            `Tempo negativo inválido em G04 (${dwellWord.rawWord})!`,
            `O tempo de pausa em G04 não pode ser negativo.`,
            `Usa um valor positivo em G04.`
          );
        } else {
          const dwellSec = (pWord || (!dwellWord.hasDot)) ? (dwellWord.numVal / 1000) : dwellWord.numVal;
          totalEstimatedSec += dwellSec;
          if (modal.spindleTool !== null) getOrCreateTool(modal.spindleTool).estimatedSeconds += dwellSec;
        }
      }

      if (isG05_1) {
        if (!qWord || (qWord.numVal !== 0 && qWord.numVal !== 1)) {
          pushIssue(
            lineIssues,
            'error',
            'PS5110',
            lineNum,
            rawLine,
            `Comando G05.1 sem argumento Q0 ou Q1 válido!`,
            `O modo AI Contour Control exige "G05.1 Q1" para ativar ou "G05.1 Q0" para cancelar.`,
            `Especifica G05.1 Q1 (opcionalmente R1..R10) ou G05.1 Q0 num bloco isolado.`
          );
        } else {
          const qInt = Math.trunc(qWord.numVal);
          if (qInt === 1 && rWord && (rWord.numVal < 1 || rWord.numVal > 10)) {
            pushIssue(
              lineIssues,
              'error',
              'PS5110',
              lineNum,
              rawLine,
              `Nível de precisão "${rWord.rawWord}" inválido em G05.1 Q1 (gama permitida: R1..R10)!`,
              `Na Fanuc 0i-MF/31i-MB, o nível de precisão AICC-II / Nano Smoothing aceita apenas inteiros de R1 a R10.`,
              `Escolhe um nível entre R1 e R10 (ex: G05.1 Q1 R5).`
            );
          }
          const otherWords = words.filter(
            (w) => w.letter !== 'N' && w.letter !== 'G' && w.letter !== 'Q' && !(qInt === 1 && w.letter === 'R')
          );
          if (otherWords.length > 0 || gEntries.length > 1) {
            pushIssue(
              lineIssues,
              'error',
              'PS5110',
              lineNum,
              rawLine,
              `G05.1 Q${qInt} não deve partilhar o bloco com outros comandos!`,
              `Na Fanuc (0i-MF/31i-MB), G05.1 Q1 e G05.1 Q0 devem ser comandados num bloco próprio isolado para evitar Alarme PS5110.`,
              `Coloca "G05.1 Q${qInt}${qInt === 1 && rWord ? ' R' + Math.trunc(rWord.numVal) : ''}" numa linha separada.`
            );
          }
          modal.aiccActive = (qInt === 1);
        }
      }

      if (isG05 && pWord) {
        const pInt = Math.trunc(pWord.numVal);
        if (pInt === 10000) modal.aiccActive = true;
        else if (pInt === 0) modal.aiccActive = false;
      }

      if (isG10) {
        if (!lWord) {
          pushIssue(
            lineIssues,
            'error',
            'PS0009',
            lineNum,
            rawLine,
            `Comando G10 sem endereço L de seleção de tabela!`,
            `G10 exige L2 (origens G54–G59), L20 (origens G54.1), L10/L11 (altura H) ou L12/L13 (raio D).`,
            `Especifica o registo L correspondente (ex: G10 L2 P1 X... Y... Z...).`
          );
        } else {
          const lInt = Math.trunc(lWord.numVal);
          const validL = new Set([2, 10, 11, 12, 13, 20, 50, 52]);
          if (!validL.has(lInt)) {
            pushIssue(
              lineIssues,
              'warning',
              'G10-L',
              lineNum,
              rawLine,
              `Registo "L${lInt}" incomum em G10!`,
              `Em fresagem Fanuc standard usam-se L2 (G54–G59), L20 (G54.1), L10/L11 (H) e L12/L13 (D).`,
              `Confirma o formato G10 no manual da máquina.`
            );
          }
          if (lInt === 2 && pWord) {
            const pInt = Math.trunc(pWord.numVal);
            if (pInt >= 1 && pInt <= 6) workOffsetsUsed.add(`G${53 + pInt}`);
          } else if (lInt === 20 && pWord) {
            const pInt = Math.trunc(pWord.numVal);
            if (pInt >= 1 && pInt <= 300) workOffsetsUsed.add(`G54.1 P${pInt}`);
          }
        }
      }

      if (isG52 && (xWord || yWord || zWord)) {
        const hasNonZeroShift = [xWord, yWord, zWord].some((w) => w && Math.abs(w.numVal) > 1e-6);
        const allSpecifiedZero = [xWord, yWord, zWord].filter(Boolean).every((w) => Math.abs(w.numVal) <= 1e-6);
        if (hasNonZeroShift) modal.g52Active = true;
        else if (allSpecifiedZero) modal.g52Active = false;
      }

      if (isMacroCall) {
        if (!pWord) {
          pushIssue(
            lineIssues,
            'error',
            'PS0115',
            lineNum,
            rawLine,
            `Chamada de Macro (${isG65 ? 'G65' : 'G66'}) sem número de programa P especificado!`,
            `O comando ${isG65 ? 'G65' : 'G66'} exige o endereço P indicando o número da macro a invocar (ex: G65 P9810 ...).`,
            `Adiciona o endereço P com o número da macro.`
          );
        } else {
          const macroP = Math.trunc(pWord.numVal);
          // Ciclos industriais de sonda Renishaw Inspection Plus (P9810, P9811, P9812, P9814, P9821..P9823, P9832, P9833)
          if (macroP === 9832) {
            if (modal.spindleState === 'M03' || modal.spindleState === 'M04') {
              pushIssue(
                lineIssues,
                'error',
                'PROBE-SPIN-CRASH',
                lineNum,
                rawLine,
                `DESTRUIÇÃO DA SONDA: Ativação G65 P9832 com o spindle em rotação (${modal.spindleState})!`,
                `A sonda de medição nunca pode rodar em M03/M04!`,
                `Pára imediatamente o spindle (M05) e remove qualquer comando M03/M04 na operação da sonda.`
              );
            }
            modal.probeActive = true;
          } else if (macroP === 9833) {
            modal.probeActive = false;
          } else if (macroP === 9810) {
            // Movimento protegido Renishaw G65 P9810 X.. Y.. Z.. F..
            if (!inheritsModalContext && isLengthCancelled(modal.group08_lengthComp) && (zWord || xWord || yWord) && !warnedMissingG43) {
              pushIssue(
                lineIssues,
                'error',
                'G49-CRASH',
                lineNum,
                rawLine,
                `Movimento protegido da sonda (G65 P9810) com compensação de altura CANCELADA (${modal.group08_lengthComp})!`,
                `A sonda vai deslocar-se sem descontar o seu comprimento H${modal.spindleTool || '?'} -> colisão direta!`,
                `Ativa "G43 H${modal.spindleTool || 1} Z..." antes de G65 P9810.`
              );
              warnedMissingG43 = true;
            }
            if (!inheritsModalContext && !modal.probeActive) {
              pushIssue(
                lineIssues,
                'warning',
                'PROBE-NO-P9832',
                lineNum,
                rawLine,
                `Movimento protegido G65 P9810 chamado sem ligar previamente a sonda (G65 P9832)!`,
                `Se o sinal ótico/rádio da sonda estiver desligado, o movimento protegido não deteta deflexão do apalpador!`,
                `Adiciona "G65 P9832" antes de iniciar o posicionamento P9810.`
              );
            }
            if (fWord && fWord.numVal > 0) modal.activeF = fWord.numVal;
            if (!inheritsModalContext && (!modal.activeF || modal.activeF <= 0)) {
              pushIssue(
                lineIssues,
                'error',
                'PS0011',
                lineNum,
                rawLine,
                `Movimento protegido Renishaw (G65 P9810) sem avanço F definido!`,
                `Na primeira chamada G65 P9810 é obrigatório especificar o avanço F (ex: F3000.).`,
                `Adiciona F ao bloco G65 P9810.`
              );
            }
            if (modal.group03_absInc === 'G90' || modal.group03_absInc === null) {
              if (xWord) modal.posX = xWord.numVal;
              if (yWord) modal.posY = yWord.numVal;
              if (zWord) modal.posZ = zWord.numVal;
            }
          } else if ([9811, 9812, 9814, 9815, 9816, 9821, 9822, 9823].includes(macroP)) {
            if (modal.spindleState === 'M03' || modal.spindleState === 'M04') {
              pushIssue(
                lineIssues,
                'error',
                'PROBE-SPIN-CRASH',
                lineNum,
                rawLine,
                `Ciclo de medição Renishaw P${macroP} com o spindle a rodar (${modal.spindleState})!`,
                `Executar palpagem com rotação destrói o estilete/sonda imediatamente.`,
                `Remove M03/M04 na ferramenta da sonda.`
              );
            }
            if (!inheritsModalContext && !modal.probeActive) {
              pushIssue(
                lineIssues,
                'warning',
                'PROBE-NO-P9832',
                lineNum,
                rawLine,
                `Ciclo de medição Renishaw (G65 P${macroP}) sem ativação prévia G65 P9832!`,
                `Falta ligar o transmissor da sonda com G65 P9832 antes de medir.`,
                `Adiciona "G65 P9832" após o posicionamento seguro em Z.`
              );
            }
          }
        }
      }

      // =========================================================================
      // 4. TROCA DE FERRAMENTA (M06), SUBPROGRAMAS (M98) E MAGAZINE (T)
      //    (Ignorado em G65/G66 onde T e M são argumentos locais #20 e #13!)
      // =========================================================================
      const hasM6 = !isMacroCall && mWords.some((mw) => Math.trunc(mw.numVal) === 6);
      const hasM29 = !isMacroCall && mWords.some((mw) => Math.trunc(mw.numVal) === 29);
      const hasM98 = !isMacroCall && mWords.some((mw) => Math.trunc(mw.numVal) === 98);
      const hasM30OrM2 = !isMacroCall && mWords.some((mw) => Math.trunc(mw.numVal) === 30 || Math.trunc(mw.numVal) === 2);

      if (!isMacroCall && tWords.length > 0) {
        const lastT = Math.trunc(tWords[tWords.length - 1].numVal);
        modal.preStagedTool = lastT;
        if (!sawAnyM6) {
          modal.spindleTool = lastT;
        } else if (!hasM6 && modal.spindleTool !== null && lastT !== modal.spindleTool) {
          const activeToolObj = getOrCreateTool(modal.spindleTool);
          activeToolObj.precalledNext = lastT;
        }
      }

      if (hasM98) {
        if (!pWord) {
          pushIssue(
            lineIssues,
            'error',
            'PS0076',
            lineNum,
            rawLine,
            `Chamada de subprograma M98 sem endereço P (Alarme PS0076)!`,
            `O comando M98 exige o número do subprograma no endereço P (ex: M98 P1000 ou M98 P1000 L4).`,
            `Adiciona P com o número do subprograma.`
          );
        } else {
          const rawP = Math.trunc(pWord.numVal);
          const snapCopy = Object.assign({}, modal);
          subprogCallerSnapshots.set(rawP, snapCopy);
          if (rawP > 9999) {
            subprogCallerSnapshots.set(rawP % 10000, snapCopy);
          }
        }
      }

      if (hasM6) {
        // Verificar estados proibidos ou perigosos durante M06
        if (modal.aiccActive) {
          pushIssue(
            lineIssues,
            'error',
            'PS5110',
            lineNum,
            rawLine,
            `Troca de ferramenta M06 com AI Contour Control (G05.1 Q1 / G05) ainda ativo!`,
            `Executar M06 sem cancelar previamente G05.1 Q1 gera Alarme Fanuc PS5110 (Improper G-code in AICC mode).`,
            `Adiciona "G05.1 Q0" antes da retração e troca de ferramenta.`
          );
          modal.aiccActive = false;
        }
        if (modal.probeActive) {
          pushIssue(
            lineIssues,
            'warning',
            'PROBE-OPEN-P9833',
            lineNum,
            rawLine,
            `Troca de ferramenta M06 sem desligar a sonda de medição (falta G65 P9833)!`,
            `A sonda foi ligada com G65 P9832 e vai ser guardada no magazine ainda ligada.`,
            `Adiciona "G65 P9833" antes de retrair e trocar de ferramenta.`
          );
          modal.probeActive = false;
        }
        if (modal.group07_cutterComp !== 'G40' && groupsSeenInBlock.get('07') !== 'G40') {
          pushIssue(
            lineIssues,
            'error',
            'PS0035',
            lineNum,
            rawLine,
            `Troca de ferramenta M06 com compensação de raio ${modal.group07_cutterComp} ativa!`,
            `A compensação de raio da ferramenta anterior não foi cancelada com G40 antes do M06.`,
            `Cancela com G40 num movimento linear antes de subir e trocar.`
          );
          modal.group07_cutterComp = 'G40';
        }
        if (modal.group09_canned !== 'G80' && groupsSeenInBlock.get('09') !== 'G80') {
          pushIssue(
            lineIssues,
            'warning',
            'G80-M06',
            lineNum,
            rawLine,
            `Troca M06 sem cancelar ciclo fixo anterior (${modal.group09_canned}) com G80!`,
            `Falta G80 explícito entre o último ciclo de furação/roscagem e a troca de ferramenta.`,
            `Adiciona G80 após o último furo.`
          );
          modal.group09_canned = 'G80';
        }
        if (modal.group16_rotation !== 'G69' && groupsSeenInBlock.get('16') !== 'G69') {
          pushIssue(
            lineIssues,
            'warning',
            'G68-M06',
            lineNum,
            rawLine,
            `Troca de ferramenta M06 com rotação de coordenadas (${modal.group16_rotation}) ainda ativa!`,
            `A rotação de coordenadas ${modal.group16_rotation} permanece ativa para a próxima ferramenta se não for cancelada com G69!`,
            `Confirma se é intencional ou cancela com G69 antes de M06.`
          );
        }
        if (modal.group11_scaling === 'G51' && groupsSeenInBlock.get('11') !== 'G50') {
          pushIssue(
            lineIssues,
            'warning',
            'G51-M06',
            lineNum,
            rawLine,
            `Troca M06 com fator de escala (G51) ainda ativo!`,
            `Escala G51 não foi cancelada com G50 antes da troca de ferramenta.`,
            `Adiciona G50 antes de M06.`
          );
        }
        if (modal.g52Active) {
          pushIssue(
            lineIssues,
            'warning',
            'G52-M06',
            lineNum,
            rawLine,
            `Troca M06 com deslocamento de sistema local (G52) ainda ativo!`,
            `O offset local G52 não foi anulado com "G52 X0. Y0. Z0." e vai deslocar a origem da próxima ferramenta!`,
            `Cancela com "G52 X0. Y0. Z0." antes da troca M06.`
          );
        }
        if (modal.group02_plane !== 'G17' && groupsSeenInBlock.get('02') !== 'G17') {
          pushIssue(
            lineIssues,
            'warning',
            'G17-M06',
            lineNum,
            rawLine,
            `Troca M06 com plano ${modal.group02_plane} ativo (não reposto para G17)!`,
            `A operação anterior deixou ${modal.group02_plane} selecionado; a próxima ferramenta herdará esse plano se não declarar G17.`,
            `Repõe G17 antes ou logo após a troca de ferramenta.`
          );
        }
        if (modal.group05_feed === 'G95' && groupsSeenInBlock.get('05') !== 'G94') {
          pushIssue(
            lineIssues,
            'warning',
            'G95-M06',
            lineNum,
            rawLine,
            `Troca M06 com modo de avanço por rotação (G95) ainda ativo!`,
            `Ficou G95 ativo (ex: de roscagem anterior). Se a próxima ferramenta programar F1500. assumindo G94 (mm/min), a máquina disparará a 1500 mm/rotação!`,
            `Repõe explicitamente "G94" após G84/G74 ou no cabeçalho da ferramenta seguinte.`
          );
        }

        if (modal.preStagedTool !== null) {
          modal.spindleTool = modal.preStagedTool;
        } else {
          pushIssue(
            lineIssues,
            'error',
            'T-M06',
            lineNum,
            rawLine,
            `Comando M06 sem ferramenta T selecionada!`,
            `Foi executado M06 sem endereço T na mesma linha nem pré-chamado anteriormente.`,
            `Indica o número da ferramenta (ex: T1 M06).`
          );
        }

        // Após M06, exigir nova compensação de altura e rotação
        toolChangeCount++;
        totalEstimatedSec += 5.5; // Tempo médio ATC chip-to-chip
        inheritsModalContext = false;
        modal.group08_lengthComp = 'G49';
        modal.activeH = null;
        modal.activeD = null;
        modal.spindleState = 'M05';
        modal.rigidTapM29 = false;
        modal.m29Rpm = null;
        modal.posZ = null;
        warnedMissingG43 = false;

        const tObj = getOrCreateTool(modal.spindleTool);
        if (!tObj.firstLine) tObj.firstLine = lineNum;
        const cmtToUse = lexed.comments.length > 0 ? lexed.comments.join(' | ') : pendingToolComment;
        if (cmtToUse && !tObj.description) {
          tObj.description = cmtToUse;
          parseCamToolComment(cmtToUse, tObj);
        }
        pendingToolComment = null;
      }

      // =========================================================================
      // 5. TRANSIÇÕES DE GRUPOS MODAIS E VALIDAÇÕES ESPECÍFICAS DE GRUPO
      // =========================================================================
      const prevCutterComp = modal.group07_cutterComp;
      const prevLengthComp = modal.group08_lengthComp;
      const prevCanned = modal.group09_canned;
      const prevAbsInc = modal.group03_absInc;

      let activatedCutterCompThisBlock = null;
      let cancelledCutterCompThisBlock = false;
      let activatedLengthCompThisBlock = false;
      let triggeredCannedThisBlock = false;

      // Cancelamento implícito perigoso: comandar G00..G03 enquanto ciclo fixo G73..G89 estava ativo sem G80!
      if (groupsSeenInBlock.has('01') && prevCanned !== 'G80' && !groupsSeenInBlock.has('09')) {
        pushIssue(
          lineIssues,
          'warning',
          'G80-IMPL',
          lineNum,
          rawLine,
          `Movimento ${groupsSeenInBlock.get('01')} comandado enquanto o ciclo ${prevCanned} estava ativo (sem G80 explícito)!`,
          `Na Fanuc (conforme Parâm. 5101), comandar Grupo 01 cancela ${prevCanned}, mas omitir G80 é má prática e pode deixar M29/modos de ciclo pendentes.`,
          `Coloca uma linha explícita "G80" imediatamente após o último furo antes de ${groupsSeenInBlock.get('01')}.`
        );
        modal.group09_canned = 'G80';
        modal.rigidTapM29 = false;
      }

      gEntries.forEach(({ key, info }) => {
        switch (info.group) {
          case '01':
            modal.group01_motion = info.canonical;
            break;
          case '02':
            if (prevCutterComp !== 'G40' && groupsSeenInBlock.get('07') !== 'G40' && info.canonical !== modal.group02_plane) {
              pushIssue(
                lineIssues,
                'error',
                'PS0037',
                lineNum,
                rawLine,
                `Mudança de plano para ${info.canonical} com compensação de raio ${prevCutterComp} ativa!`,
                `A Fanuc bloqueia com Alarme PS0037 (Cannot change plane in NRC) se mudares o plano G17/G18/G19 sem desligar G40 antes.`,
                `Cancela a compensação de raio com G40 antes de mudar para ${info.canonical}.`
              );
            }
            modal.group02_plane = info.canonical;
            break;
          case '03':
            modal.group03_absInc = info.canonical;
            if (info.canonical === 'G90') modal.justDidG91RefReturn = false;
            break;
          case '05':
            modal.group05_feed = info.canonical;
            break;
          case '06':
            modal.group06_units = info.canonical;
            if (info.canonical === 'G20') {
              pushIssue(
                lineIssues,
                'error',
                'G20-INCH',
                lineNum,
                rawLine,
                `Modo em POLEGADAS (G20) ativado!`,
                `G20 converte todas as cotas para polegadas (1 pol = 25.4 mm -> Z15. passa a 381 mm!). Em maquinação métrica em Portugal deve ser sempre G21.`,
                `Substitui G20 por G21 (milímetros).`
              );
            }
            break;
          case '07':
            if (info.canonical === 'G41' || info.canonical === 'G42') {
              activatedCutterCompThisBlock = info.canonical;
            } else if (info.canonical === 'G40' && prevCutterComp !== 'G40') {
              cancelledCutterCompThisBlock = true;
            }
            modal.group07_cutterComp = info.canonical;
            break;
          case '08':
            if (info.canonical === 'G43' || info.canonical === 'G44' || info.canonical === 'G43.4' || info.canonical === 'G43.5') {
              activatedLengthCompThisBlock = true;
            } else if (isLengthCancelled(info.canonical)) {
              modal.activeH = null;
            }
            modal.group08_lengthComp = info.canonical;
            break;
          case '09':
            if (info.canonical === 'G80') {
              modal.rigidTapM29 = false;
              modal.m29Rpm = null;
            } else {
              triggeredCannedThisBlock = true;
              if (modal.aiccActive) {
                pushIssue(
                  lineIssues,
                  'error',
                  'PS5110',
                  lineNum,
                  rawLine,
                  `Ciclo fixo ${info.canonical} chamado com G05.1 Q1 (AICC) ainda ativo!`,
                  `Ciclos fixos G73–G89 não são permitidos dentro do modo AI Contour Control (Alarme Fanuc PS5110).`,
                  `Desliga "G05.1 Q0" antes de iniciar ciclos de furação/roscagem.`
                );
              }
              if (modal.group07_cutterComp !== 'G40') {
                pushIssue(
                  lineIssues,
                  'error',
                  'PS0035',
                  lineNum,
                  rawLine,
                  `Ciclo fixo ${info.canonical} comandado com compensação de raio ${modal.group07_cutterComp} ativa!`,
                  `Não é permitido executar ciclos fixos de furação/roscagem com G41/G42 ligado.`,
                  `Cancela com G40 antes do ciclo ${info.canonical}.`
                );
              }
            }
            modal.group09_canned = info.canonical;
            break;
          case '10':
            modal.group10_return = info.canonical;
            break;
          case '11':
            modal.group11_scaling = info.canonical;
            break;
          case '12':
            modal.group12_macroModal = info.canonical;
            break;
          case '14':
            if (key === '54.1') {
              const pVal = pWord ? Math.trunc(pWord.numVal) : null;
              if (pVal === null || pVal < 1 || pVal > 300) {
                pushIssue(
                  lineIssues,
                  'error',
                  'PS0030',
                  lineNum,
                  rawLine,
                  `G54.1 sem número de origem P válido (P1..P48)!`,
                  `O comando G54.1 exige o endereço P indicando qual origem alargada ativar (ex: G54.1 P1).`,
                  `Adiciona P1..P48 ao bloco G54.1.`
                );
                modal.group14_wcs = 'G54.1 P?';
              } else {
                modal.group14_wcs = `G54.1 P${pVal}`;
                workOffsetsUsed.add(modal.group14_wcs);
              }
            } else {
              modal.group14_wcs = info.canonical;
              workOffsetsUsed.add(info.canonical);
            }
            break;
          case '15':
            modal.group15_cutMode = info.canonical;
            break;
          case '16':
            modal.group16_rotation = info.canonical;
            if (info.canonical === 'G68' && !rWord) {
              pushIssue(
                lineIssues,
                'error',
                'G68-R',
                lineNum,
                rawLine,
                `Rotação de coordenadas G68 sem ângulo R especificado!`,
                `O comando G68 requer o ângulo de rotação no endereço R (em graus, com ponto decimal, ex: R13.1).`,
                `Indica o ângulo R (ex: G68 X0. Y0. R13.1).`
              );
            }
            break;
          default:
            break;
        }
      });

      // =========================================================================
      // 6. ATUALIZAÇÃO DE S, F, M, H, D E VALIDAÇÕES DE COMPENSAÇÃO
      //    (Em G65/G66, S/F/M/H/D são argumentos locais de Macro e não alteram estado CNC!)
      // =========================================================================
      if (!isMacroCall && sWord && !isG92) {
        modal.activeS = sWord.numVal;
      }
      if (!isMacroCall && fWord && !isG04) {
        modal.activeF = fWord.numVal;
      }

      if (hasM29) {
        if (modal.aiccActive) {
          pushIssue(
            lineIssues,
            'error',
            'PS5110',
            lineNum,
            rawLine,
            `Roscagem rígida M29 comandada com G05.1 Q1 ativo!`,
            `Não é permitido ativar M29 dentro do modo AICC G05.1 Q1 (Alarme PS5110).`,
            `Desliga G05.1 Q0 antes de M29.`
          );
        }
        modal.rigidTapM29 = true;
        modal.m29Rpm = sWord ? sWord.numVal : modal.activeS;
        if (!modal.m29Rpm || modal.m29Rpm <= 0) {
          pushIssue(
            lineIssues,
            'error',
            'PS0200',
            lineNum,
            rawLine,
            `Comando M29 (Roscagem Rígida) sem rotação S válida (Alarme PS0200)!`,
            `Na Fanuc, "M29 S..." exige que a velocidade de rotação S seja especificada para sincronizar o servo do spindle com o eixo Z.`,
            `Escreve "M29 S400" antes do bloco G84.`
          );
        }
      }

      if (!isMacroCall) {
        if (mWords.length > 1) {
          const mInts = mWords.map((mw) => Math.trunc(mw.numVal));
          const hasSpindleConflict = (mInts.includes(3) && mInts.includes(4)) || ((mInts.includes(3) || mInts.includes(4)) && mInts.includes(5));
          const hasCoolantConflict = (mInts.includes(7) || mInts.includes(8)) && mInts.includes(9);
          if (hasSpindleConflict || hasCoolantConflict) {
            pushIssue(
              lineIssues,
              'error',
              'CONFLICT-M',
              lineNum,
              rawLine,
              `Códigos M contraditórios no mesmo bloco (${mWords.map((m) => m.rawWord).join(' ')})!`,
              `Foram comandadas funções M opostas de rotação ou refrigeração na mesma linha.`,
              `Separa os comandos M em blocos distintos e mantém apenas o estado pretendido.`
            );
          }
        }

        mWords.forEach((mw) => {
          const mInt = Math.trunc(mw.numVal);
          if (mInt === 3 || mInt === 4) {
            modal.spindleState = mInt === 3 ? 'M03' : 'M04';
            if (modal.probeActive) {
              pushIssue(
                lineIssues,
                'error',
                'PROBE-SPIN-CRASH',
                lineNum,
                rawLine,
                `DESTRUIÇÃO DA SONDA: Comando ${modal.spindleState} com sonda de medição ativa (G65 P9832)!`,
                `Ligar rotação da árvore com a sonda ativa destrói o apalpador!`,
                `Remove imediatamente ${modal.spindleState} da operação de medição.`
              );
            }
          } else if (mInt === 5 || mInt === 19 || mInt === 0) {
            modal.spindleState = 'M05';
          } else if (mInt === 7 || mInt === 8) {
            modal.coolantState = `M0${mInt}`;
          } else if (mInt === 9) {
            modal.coolantState = 'M09';
          }
        });
      }

      if (hasM30OrM2) {
        if (modal.aiccActive) {
          pushIssue(
            lineIssues,
            'warning',
            'G05.1-END',
            lineNum,
            rawLine,
            `Fim de programa (M30/M02) com G05.1 Q1 ainda ativo!`,
            `É recomendável desligar explicitamente G05.1 Q0 antes de M30.`,
            `Adiciona "G05.1 Q0" antes de M30.`
          );
        }
        if (modal.probeActive) {
          pushIssue(
            lineIssues,
            'warning',
            'PROBE-OPEN-P9833',
            lineNum,
            rawLine,
            `Fim de programa (M30/M02) com sonda de medição ainda ligada (falta G65 P9833)!`,
            `A sonda ficou ativa desde G65 P9832, consumindo bateria e mantendo o canal ótico aberto.`,
            `Adiciona "G65 P9833" antes de terminar o programa.`
          );
          modal.probeActive = false;
        }
        if (modal.g52Active) {
          pushIssue(
            lineIssues,
            'warning',
            'G52-END',
            lineNum,
            rawLine,
            `Fim de programa com sistema de coordenadas local G52 ativo!`,
            `Anula sempre o deslocamento local com "G52 X0. Y0. Z0." antes de M30.`,
            `Adiciona "G52 X0. Y0. Z0." antes de M30.`
          );
        }
        if (modal.group07_cutterComp !== 'G40') {
          pushIssue(
            lineIssues,
            'warning',
            'G40-END',
            lineNum,
            rawLine,
            `Fim de programa com compensação de raio ${modal.group07_cutterComp} ativa!`,
            `Falta cancelar com G40 antes de terminar o programa.`,
            `Adiciona G40 antes da subida final.`
          );
        }
        if (modal.group16_rotation !== 'G69') {
          pushIssue(
            lineIssues,
            'warning',
            'G69-END',
            lineNum,
            rawLine,
            `Fim de programa com rotação de coordenadas ${modal.group16_rotation} ativa!`,
            `Cancela sempre G68/G68.2 com G69 antes de M30 para não afetar operações seguintes.`,
            `Adiciona G69 antes de M30.`
          );
        }
        afterMainProgramEnd = true;
      }

      // Validação técnica de H e G43/G44 (apenas fora de argumentos G65/G66!)
      if (!isMacroCall && hWords.length > 0) {
        const newH = Math.trunc(hWords[hWords.length - 1].numVal);
        if (!activatedLengthCompThisBlock && isLengthCancelled(modal.group08_lengthComp)) {
          pushIssue(
            lineIssues,
            'error',
            'G43-MISS',
            lineNum,
            rawLine,
            `Endereço "H${newH}" programado sem G43 ativo (Grupo 08 está em ${modal.group08_lengthComp})!`,
            `Escrever H${newH} sem comandar G43 não ativa a compensação de comprimento na Fanuc — a ferramenta move sem descontar a altura!`,
            `Adiciona G43 ao bloco: "G43 H${newH} Z...".`
          );
        } else if (!activatedLengthCompThisBlock && modal.activeH !== null && newH !== modal.activeH) {
          pushIssue(
            lineIssues,
            'warning',
            'H-MODAL',
            lineNum,
            rawLine,
            `Alteração de H${modal.activeH} para H${newH} sem repetir G43 no bloco!`,
            `Conforme a configuração do Parâmetro Fanuc 5001, mudar o número H sem repetir G43 pode não atualizar imediatamente o vetor de compensação.`,
            `Repete explicitamente "G43 H${newH}" ao alterar de corretor.`
          );
        }
        modal.activeH = newH;
      }

      if (activatedLengthCompThisBlock) {
        if (modal.activeH === null) {
          pushIssue(
            lineIssues,
            'error',
            'H-NONE',
            lineNum,
            rawLine,
            `${modal.group08_lengthComp} ativado sem endereço H especificado!`,
            `Sem endereço H, o controlador assume H00 (compensação = 0.000 mm) -> colisão direta em Z!`,
            `Especifica o corretor correspondente: "${modal.group08_lengthComp} H${modal.spindleTool || 1} Z...".`
          );
        } else if (modal.activeH === 0) {
          pushIssue(
            lineIssues,
            'error',
            'H00-ZERO',
            lineNum,
            rawLine,
            `Corretor H00 comandado em ${modal.group08_lengthComp} (offset nulo = 0.000 mm)!`,
            `Na Fanuc, o registo H00 tem permanentemente valor zero, anulando na prática a compensação de comprimento da ferramenta!`,
            `Usa "H${modal.spindleTool || 1}".`
          );
        } else if (settings.enforceTMatchesHD && modal.spindleTool !== null && modal.activeH !== modal.spindleTool) {
          pushIssue(
            lineIssues,
            'error',
            'T-H-MISMATCH',
            lineNum,
            rawLine,
            `Divergência crítica T ≠ H: Ferramenta T${modal.spindleTool} no spindle com ${modal.group08_lengthComp} H${modal.activeH}!`,
            `A ferramenta ativa no spindle é T${modal.spindleTool}${modal.preStagedTool && modal.preStagedTool !== modal.spindleTool ? ` (T${modal.preStagedTool} está apenas pré-chamada no magazine)` : ''}, mas o bloco chama H${modal.activeH}! Se mediste T${modal.spindleTool} na linha #${modal.spindleTool} da tabela OFFSET, ler H${modal.activeH} aplica o comprimento de outra ferramenta!`,
            `Corrige para "${modal.group08_lengthComp} H${modal.spindleTool}".`
          );
        }
      }

      // Validação técnica de D e G41/G42 (Alarmes PS0034..PS0038)
      if (!isMacroCall && dWords.length > 0) {
        modal.activeD = Math.trunc(dWords[dWords.length - 1].numVal);
      }

      if (activatedCutterCompThisBlock || cancelledCutterCompThisBlock) {
        if (modal.group01_motion === 'G02' || modal.group01_motion === 'G03') {
          pushIssue(
            lineIssues,
            'error',
            'PS0034',
            lineNum,
            rawLine,
            `${activatedCutterCompThisBlock || 'G40'} comandado em interpolação circular (${modal.group01_motion})!`,
            `Na Fanuc, ativar (${activatedCutterCompThisBlock || 'G41/G42'}) ou cancelar (G40) compensação de raio num bloco circular G02/G03 dispara imediatamente Alarme PS0034 (No Circ. Startup/Cancel).`,
            `Executa a entrada ${activatedCutterCompThisBlock || 'G41/G42'} e a saída G40 sempre num segmento linear G01 ou G00.`
          );
        } else if (cancelledCutterCompThisBlock && zWord && !xWord && !yWord && modal.group02_plane === 'G17') {
          pushIssue(
            lineIssues,
            'warning',
            'G40-Z-ONLY',
            lineNum,
            rawLine,
            `Cancelamento G40 executado durante subida apenas em Z (${zWord.rawWord}) sem afastamento X/Y!`,
            `Comandar G40 num movimento exclusivo em Z não desfaz imediatamente o desvio radial X/Y da fresa contra a parede maquinada.`,
            `Desliga G40 num movimento linear G01/G00 de afastamento em X/Y antes ou depois de subir.`
          );
        }
      }

      if (activatedCutterCompThisBlock) {
        if (modal.activeD === null) {
          pushIssue(
            lineIssues,
            'error',
            'D-NONE',
            lineNum,
            rawLine,
            `${activatedCutterCompThisBlock} ativado sem endereço D especificado!`,
            `Sem endereço D, a compensação usa D00 (0.000 mm).`,
            `Adiciona "D${modal.spindleTool || 1}" ao bloco ${activatedCutterCompThisBlock}.`
          );
        } else if (modal.activeD === 0) {
          pushIssue(
            lineIssues,
            'warning',
            'D00-ZERO',
            lineNum,
            rawLine,
            `${activatedCutterCompThisBlock} com D00 (compensação zero)!`,
            `D00 aplica raio/desgaste nulo (0.000 mm).`,
            `Substitui por "D${modal.spindleTool || 1}".`
          );
        } else if (settings.enforceTMatchesHD && modal.spindleTool !== null && modal.activeD !== modal.spindleTool) {
          pushIssue(
            lineIssues,
            'error',
            'T-D-MISMATCH',
            lineNum,
            rawLine,
            `Divergência T ≠ D: Ferramenta T${modal.spindleTool} com ${activatedCutterCompThisBlock} D${modal.activeD}!`,
            `A ferramenta ativa é T${modal.spindleTool}, mas a compensação de raio chama o registo D${modal.activeD}!`,
            `Corrige para "D${modal.spindleTool}".`
          );
        }

        const hasPlaneStartupMove =
          (modal.group02_plane === 'G17' && (xWord || yWord)) ||
          (modal.group02_plane === 'G18' && (xWord || zWord)) ||
          (modal.group02_plane === 'G19' && (yWord || zWord));
        if (!hasPlaneStartupMove) {
          pushIssue(
            lineIssues,
            'warning',
            'NRC-LEADIN',
            lineNum,
            rawLine,
            `${activatedCutterCompThisBlock} ativado sem deslocamento de entrada no plano ${modal.group02_plane}!`,
            `Ativar ${activatedCutterCompThisBlock} num bloco parado não estabelece o vetor perpendicular de compensação até ao próximo movimento.`,
            `Ativa ${activatedCutterCompThisBlock} D${modal.spindleTool || 1} durante o movimento linear G01 de aproximação ao perfil.`
          );
        }
      }

      // =========================================================================
      // 7. VALIDAÇÃO DE G28 / G30 (PONTO INTERMÉDIO EM G90!) E G53
      // =========================================================================
      const hasAxisWords = Boolean(xWord || yWord || zWord);

      if (isG28 || isG30) {
        const cmdName = isG28 ? 'G28' : 'G30';
        if (modal.aiccActive) {
          pushIssue(
            lineIssues,
            'error',
            'PS5110',
            lineNum,
            rawLine,
            `${cmdName} comandado com G05.1 Q1 (AICC) ainda ativo!`,
            `Retorno ao ponto de referência não é permitido com G05.1 Q1 ativo (Alarme PS5110).`,
            `Adiciona "G05.1 Q0" antes de ${cmdName}.`
          );
        }
        if (modal.group07_cutterComp !== 'G40') {
          pushIssue(
            lineIssues,
            'error',
            'PS0035',
            lineNum,
            rawLine,
            `${cmdName} executado com compensação de raio ${modal.group07_cutterComp} ligada!`,
            `Cancela sempre G41/G42 com G40 antes de comandar ${cmdName}.`,
            `Adiciona G40 antes de ${cmdName}.`
          );
        }

        // COLISÃO CLÁSSICA FANUC: G90 G28 Z0. !
        if (modal.group03_absInc === 'G90' && zWord && zWord.numVal <= 5) {
          pushIssue(
            lineIssues,
            'error',
            'G28-G90-CRASH',
            lineNum,
            rawLine,
            `PERIGO DE COLISÃO: "${cmdName} ${zWord.rawWord}" executado em modo ABSOLUTO (G90)!`,
            `Na Fanuc, ${cmdName} passa PRIMEIRO pelo ponto intermédio programado no sistema atual! Em G90, "${cmdName} ${zWord.rawWord}" faz a ferramenta mergulhar em rápido até Z=${zWord.numVal} da peça (${modal.group14_wcs || 'origem ativa'}) antes de subir ao zero máquina!`,
            `Altera obrigatoriamente para incremental: "G91 ${cmdName} Z0." (e repõe G90 no bloco seguinte!) ou usa "G53 G90 Z0.".`
          );
        } else if (modal.group03_absInc === 'G90' && zWord && modal.posZ !== null && zWord.numVal < modal.posZ) {
          pushIssue(
            lineIssues,
            'warning',
            'G28-G90-DROP',
            lineNum,
            rawLine,
            `"${cmdName} ${zWord.rawWord}" em G90 faz a ferramenta DESCER primeiro de Z=${modal.posZ} para Z=${zWord.numVal} antes de subir ao Home!`,
            `Em G90, ${cmdName} atravessa primeiro a cota intermédia absoluta Z=${zWord.numVal} antes do zero máquina.`,
            `Usa "G91 ${cmdName} Z0." seguido de "G90" para subir diretamente.`
          );
        } else if (modal.group03_absInc === 'G90' && (xWord || yWord)) {
          pushIssue(
            lineIssues,
            'warning',
            'G28-G90-XY',
            lineNum,
            rawLine,
            `"${cmdName}" em modo G90 (absoluto) vai passar primeiro por ${xWord ? xWord.rawWord : ''} ${yWord ? yWord.rawWord : ''} da peça!`,
            `Em G90, ${cmdName} desloca-se primeiro para a coordenada absoluta da peça antes de ir ao Home máquina.`,
            `Para ir direto ao zero máquina a partir da posição atual usa "G91 ${cmdName} X0. Y0." seguido de "G90".`
          );
        }

        if (modal.group03_absInc === 'G91') {
          modal.justDidG91RefReturn = true;
        }
        if (zWord) modal.posZ = null;
        if (xWord) modal.posX = null;
        if (yWord) modal.posY = null;
      }

      if (isG53) {
        if (modal.aiccActive) {
          pushIssue(
            lineIssues,
            'error',
            'PS5110',
            lineNum,
            rawLine,
            `G53 (Coordenada Máquina) comandado com G05.1 Q1 ativo!`,
            `Cancela G05.1 Q0 antes de posicionar em coordenada máquina G53.`,
            `Adiciona "G05.1 Q0" antes de G53.`
          );
        }
        if (modal.group03_absInc === 'G91') {
          pushIssue(
            lineIssues,
            'error',
            'G53-G91',
            lineNum,
            rawLine,
            `G53 comandado em modo INCREMENTAL (G91) — o controlador Fanuc IGNORA o G53!`,
            `Especificação Fanuc: G53 só é efetivo em modo absoluto (G90). Em G91, o comando G53 é completamente ignorado pela máquina!`,
            `Escreve sempre "G90 G53 G00 Z0.".`
          );
        }
        if (modal.group07_cutterComp !== 'G40') {
          pushIssue(
            lineIssues,
            'error',
            'PS0035',
            lineNum,
            rawLine,
            `G53 comandado com compensação de raio ${modal.group07_cutterComp} ativa!`,
            `Cancela G40 antes de usar G53.`,
            `Adiciona G40 antes de G53.`
          );
        }
        if (zWord) modal.posZ = null;
        if (xWord) modal.posX = null;
        if (yWord) modal.posY = null;
      }

      // Verificar esquecimento clássico de repor G90 após "G91 G28 Z0."!
      if (!isG28 && !isG30 && hasAxisWords && modal.justDidG91RefReturn && modal.group03_absInc === 'G91' && !groupsSeenInBlock.has('03')) {
        pushIssue(
          lineIssues,
          'error',
          'G91-LEFTOVER',
          lineNum,
          rawLine,
          `Posicionamento executado ainda em G91 (incremental) após retorno G28/G30!`,
          `Ficou G91 ativo do bloco G28/G30 anterior e não foi reposto G90 antes deste movimento! A máquina vai somar estas cotas incrementalmente a partir do zero máquina!`,
          `Adiciona "G90" no início deste bloco de posicionamento.`
        );
        modal.justDidG91RefReturn = false;
      }

      // =========================================================================
      // 8. VALIDAÇÃO DE MOVIMENTOS DE TRABALHO, ARCOS G02/G03 (PS0020) E CICLOS
      // =========================================================================
      const currentToolObj = modal.spindleTool !== null
        ? getOrCreateTool(modal.spindleTool)
        : ((hasAxisWords || triggeredCannedThisBlock) ? getOrCreateTool(0) : null);

      if (currentToolObj) {
        if (!currentToolObj.firstLine) currentToolObj.firstLine = lineNum;
        if (modal.activeH !== null && modal.group08_lengthComp && !isLengthCancelled(modal.group08_lengthComp)) {
          currentToolObj.hOffsets.add(modal.activeH);
          currentToolObj.hasLengthComp = true;
        }
        if (modal.activeD !== null && modal.group07_cutterComp !== 'G40') {
          currentToolObj.dOffsets.add(modal.activeD);
        }
        if (modal.group07_cutterComp !== 'G40') {
          currentToolObj.usesRadiusComp = true;
          currentToolObj.compModes.add(modal.group07_cutterComp);
        }
        if (modal.group14_wcs) currentToolObj.workOffsets.add(modal.group14_wcs);
        if (modal.activeS !== null && modal.activeS > currentToolObj.maxS) currentToolObj.maxS = modal.activeS;
        if (!isMacroCall && fWord && !isG04 && fWord.numVal > 0) {
          if (fWord.numVal < currentToolObj.minF) currentToolObj.minF = fWord.numVal;
          if (fWord.numVal > currentToolObj.maxF) currentToolObj.maxF = fWord.numVal;
        }
      }

      const NON_WORK_MOVE_GCODES = new Set(['G68', 'G68.2', 'G68.3', 'G68.4', 'G53.1', 'G53.2', 'G51', 'G51.1', 'G50.1']);
      const isNormalWorkMove =
        !isMacroCall &&
        (hasAxisWords || iWord || jWord || (kWord && modal.group09_canned === 'G80' && !groupsSeenInBlock.has('09'))) &&
        !isG28 && !isG30 && !isG53 && !isG52 && !isG92 && !isG04 && !isG10 &&
        !gEntries.some((e) => NON_WORK_MOVE_GCODES.has(e.info.canonical));

      if (isG31 && (modal.spindleState === 'M03' || modal.spindleState === 'M04')) {
        pushIssue(
          lineIssues,
          'error',
          'PROBE-SPIN-CRASH',
          lineNum,
          rawLine,
          `DESTRUIÇÃO DA SONDA: Movimento G31 (Skip) com spindle em rotação (${modal.spindleState})!`,
          `A função de apalpagem G31 nunca pode ser executada com rotação ativa.`,
          `Desliga o spindle (M05) antes de usar G31.`
        );
      }

      if (isNormalWorkMove) {
        // Verificar G54..G59 (apenas se NÃO for excerto ou subprograma onde G54 estava antes!)
        if (!modal.group14_wcs && !inheritsModalContext && !warnedMissingWcs) {
          pushIssue(
            lineIssues,
            'warning',
            'WCS-MODAL',
            lineNum,
            rawLine,
            `Posicionamento sem origem de peça (G54–G59 / G54.1) declarada no programa!`,
            `O programa move eixos de trabalho sem definir explicitamente a origem (vai herdar qualquer G54..G59 que tenha ficado ativo anteriormente no controlador).`,
            `Declara explicitamente a origem de trabalho (ex: G54) no cabeçalho.`
          );
          warnedMissingWcs = true;
        }

        // Verificar compensação de comprimento G43 em movimentos Z ou de corte (quando G49/G49.1 está ativo!)
        const isCuttingMove = (modal.group01_motion === 'G01' || modal.group01_motion === 'G02' || modal.group01_motion === 'G03') && modal.group09_canned === 'G80' && !isG31;
        if (isLengthCancelled(modal.group08_lengthComp) && (zWord || isCuttingMove || modal.group09_canned !== 'G80') && !warnedMissingG43) {
          pushIssue(
            lineIssues,
            'error',
            'G49-CRASH',
            lineNum,
            rawLine,
            `Movimento em Z / Maquinação com compensação de altura CANCELADA (${modal.group08_lengthComp})!`,
            `A ferramenta T${modal.spindleTool || '?'} está a descer ou maquinar sem G43 H${modal.spindleTool || '?'} ativo! O nariz da árvore vai tentar ir à coordenada da ponta da fresa -> colisão severa!`,
            `Ativa "G43 H${modal.spindleTool || 1} Z..." antes de aproximar à peça.`
          );
          warnedMissingG43 = true;
        }

        // Calcular coordenadas de destino exatas do bloco (G90 vs G91)
        const startX = modal.posX;
        const startY = modal.posY;
        const startZ = modal.posZ;

        let targetX = startX;
        let targetY = startY;
        let targetZ = startZ;

        if (modal.group03_absInc === 'G90' || modal.group03_absInc === null) {
          if (xWord) targetX = xWord.numVal;
          if (yWord) targetY = yWord.numVal;
          if (zWord) targetZ = zWord.numVal;
        } else if (modal.group03_absInc === 'G91') {
          if (xWord && startX !== null) targetX = startX + xWord.numVal;
          if (yWord && startY !== null) targetY = startY + yWord.numVal;
          if (zWord && startZ !== null) targetZ = startZ + zWord.numVal;
        }

        // G00 rápido em Z negativo ou Z0
        if (modal.group01_motion === 'G00' && modal.group09_canned === 'G80' && zWord && targetZ !== null) {
          if (targetZ < 0) {
            pushIssue(
              lineIssues,
              'warning',
              'G00-ZNEG',
              lineNum,
              rawLine,
              `Posicionamento RÁPIDO (G00) para cota Z negativa (Z = ${targetZ.toFixed(3)} mm)!`,
              `Deslocamento em G00 abaixo de Z0. Se Z0 estiver na face superior do bloco/molde e não houver cavidade aberta, ocorrerá embate em velocidade rápida.`,
              `Confirma se a zona já está desbastada ou aproxima até Z2. em G00 e desce em G01.`
            );
          } else if (targetZ === 0 && (startZ === null || startZ > 0)) {
            pushIssue(
              lineIssues,
              'warning',
              'G00-Z0',
              lineNum,
              rawLine,
              `Descida RÁPIDA (G00) diretamente até Z0.000!`,
              `Qualquer sobremetal bruto na face (+0.2 mm) provoca impacto em rápido.`,
              `Trava o G00 em Z2. ou Z5. e aproxima a Z0. em G01.`
            );
          }
        }

        // Retração rápida Z com G41/G42 ainda ativo
        if (modal.group01_motion === 'G00' && zWord && targetZ !== null && startZ !== null && targetZ > startZ + 5 && modal.group07_cutterComp !== 'G40') {
          pushIssue(
            lineIssues,
            'warning',
            'G40-RETRACT',
            lineNum,
            rawLine,
            `Subida rápida em Z (${zWord.rawWord}) com compensação de raio ${modal.group07_cutterComp} ainda ligada!`,
            `Retrair e reposicionar sem cancelar G40 mantém o vetor de raio pendente no próximo posicionamento XY.`,
            `Desliga com G40 num movimento G01 de saída antes de subir em G00.`
          );
        }

        // Validações de corte G01 / G02 / G03 (Spindle, Avanço F e Geometria de Arco PS0020)
        if (isCuttingMove) {
          if (modal.spindleState === 'M05') {
            pushIssue(
              lineIssues,
              'error',
              'SPINDLE-STOP',
              lineNum,
              rawLine,
              `Interpolação de corte ${modal.group01_motion} com o SPINDLE PARADO (${modal.spindleState})!`,
              `Não foi comandado M03 nem M04 desde o início da operação/troca M06 -> quebra imediata da fresa!`,
              `Comanda rotação (ex: S1500 M03) antes de entrar em ${modal.group01_motion}.`
            );
          } else if (!inheritsModalContext && (modal.activeS === null || modal.activeS <= 0)) {
            pushIssue(
              lineIssues,
              'error',
              'S-ZERO',
              lineNum,
              rawLine,
              `Corte ${modal.group01_motion} sem velocidade de rotação S > 0 definida!`,
              `O spindle foi ligado mas S é 0 ou não foi especificado.`,
              `Define S positivo (ex: S2000 M03).`
            );
          }

          if (!inheritsModalContext && (modal.activeF === null || modal.activeF <= 0)) {
            pushIssue(
              lineIssues,
              'error',
              'PS0011',
              lineNum,
              rawLine,
              `Interpolação ${modal.group01_motion} sem velocidade de avanço F comandada (Alarme PS0011)!`,
              `Na Fanuc, executar G01/G02/G03 sem avanço F ativo dispara Alarme PS0011 (Feedrate not commanded).`,
              `Adiciona endereço F positivo (ex: F800.).`
            );
          } else if (modal.group05_feed === 'G95' && modal.activeF !== null && modal.activeF > 25) {
            pushIssue(
              lineIssues,
              'error',
              'G95-FEED-RUNAWAY',
              lineNum,
              rawLine,
              `PERIGO EXTREMO: Avanço F${modal.activeF} mm/rot em modo G95 (avanço por rotação)!`,
              `O modo G95 está ativo, pelo que F${modal.activeF} ordena avançar ${modal.activeF} mm por CADA rotação da árvore (disparo violento dos eixos)!`,
              `Adiciona "G94" (avanço em mm/min) antes deste bloco de fresagem.`
            );
          } else if (modal.group05_feed === 'G94' && modal.activeF !== null && modal.activeF > 30000) {
            pushIssue(
              lineIssues,
              'warning',
              'F-EXTREME',
              lineNum,
              rawLine,
              `Avanço de corte invulgarmente elevado (F${modal.activeF} mm/min)!`,
              `O avanço programado excede 30.000 mm/min em corte ${modal.group01_motion}. Confirma se houve um dígito zero a mais.`,
              `Verifica o valor de F.`
            );
          }

          if ((modal.spindleState === 'M03' || modal.spindleState === 'M04') && modal.activeS !== null && modal.activeS > 0 && modal.activeS < 25) {
            pushIssue(
              lineIssues,
              'warning',
              'S-TOO-LOW',
              lineNum,
              rawLine,
              `Velocidade de rotação muito baixa (S${modal.activeS} RPM) durante corte!`,
              `A árvore está ligada apenas a ${modal.activeS} RPM (possível omissão de zeros em S${modal.activeS * 100}).`,
              `Confirma a rotação S pretendida.`
            );
          }

          // VALIDAÇÃO TRIGONOMÉTRICA EXATA DE ARCOS G02 / G03 (Alarmes PS0020, PS0021, PS0022)
          let arcGeo = null;
          if (modal.group01_motion === 'G02' || modal.group01_motion === 'G03') {
            arcGeo = validateCircularArc({
              plane: modal.group02_plane,
              motion: modal.group01_motion,
              absInc: modal.group03_absInc,
              startX, startY, startZ,
              targetX, targetY, targetZ,
              xWord, yWord, zWord,
              iWord, jWord, kWord, rWord,
              tol: settings.arcToleranceMm,
              lineNum, rawLine, lineIssues, pushIssue
            });
          }

          // Acumular cinemática exata de corte (G01 linear 3D ou G02/G03 arco/hélice exato)
          const dx = (startX !== null && targetX !== null) ? (targetX - startX) : 0;
          const dy = (startY !== null && targetY !== null) ? (targetY - startY) : 0;
          const dz = (startZ !== null && targetZ !== null) ? (targetZ - startZ) : 0;

          let moveDistMm = Math.hypot(dx, dy, dz);
          if (arcGeo && arcGeo.arcLength2D > 0) {
            const perpDelta = modal.group02_plane === 'G17' ? dz : (modal.group02_plane === 'G18' ? dy : dx);
            moveDistMm = Math.hypot(arcGeo.arcLength2D, perpDelta);
          }

          if (moveDistMm > 1e-6) {
            totalCutMm += moveDistMm;
            if (currentToolObj) currentToolObj.cutDistMm += moveDistMm;

            let effFeedMmMin = modal.activeF || 0;
            if (modal.group05_feed === 'G95' && modal.activeF && modal.activeS) {
              effFeedMmMin = modal.activeF * modal.activeS;
            }
            let segSec = 0;
            if (modal.group05_feed === 'G93' && modal.activeF > 0) {
              segSec = 60 / modal.activeF;
            } else if (effFeedMmMin > 0) {
              segSec = (moveDistMm / effFeedMmMin) * 60 + (modal.aiccActive ? 0.003 : 0.012);
            }
            totalEstimatedSec += segSec;
            if (currentToolObj) currentToolObj.estimatedSeconds += segSec;
          }

          if (segments.length < MAX_STORED_SEGMENTS && (startX !== null || startY !== null || startZ !== null)) {
            segments.push({
              line: lineNum,
              tool: modal.spindleTool || 0,
              type: modal.group01_motion,
              plane: modal.group02_plane,
              x0: startX !== null ? startX : (targetX || 0),
              y0: startY !== null ? startY : (targetY || 0),
              z0: startZ !== null ? startZ : (targetZ || 0),
              x1: targetX !== null ? targetX : (startX || 0),
              y1: targetY !== null ? targetY : (startY || 0),
              z1: targetZ !== null ? targetZ : (startZ || 0),
              arc: arcGeo || null
            });
          }

          // Registar Z mínimo real de CORTE separadamente do Z de posicionamento!
          if (targetZ !== null && currentToolObj && targetZ < currentToolObj.minCuttingZ) {
            currentToolObj.minCuttingZ = targetZ;
          }
        } else if (modal.group01_motion === 'G00' && modal.group09_canned === 'G80') {
          // Acumular cinemática de posicionamento rápido G00
          const dx = (startX !== null && targetX !== null) ? (targetX - startX) : 0;
          const dy = (startY !== null && targetY !== null) ? (targetY - startY) : 0;
          const dz = (startZ !== null && targetZ !== null) ? (targetZ - startZ) : 0;
          const rapidMm = Math.hypot(dx, dy, dz);
          if (rapidMm > 1e-6) {
            totalRapidMm += rapidMm;
            const rapidSec = Math.max(Math.hypot(dx, dy) / 24000, Math.abs(dz) / 18000) * 60 + 0.035;
            totalEstimatedSec += rapidSec;
            if (currentToolObj) {
              currentToolObj.rapidDistMm += rapidMm;
              currentToolObj.estimatedSeconds += rapidSec;
            }
          }
          if (segments.length < MAX_STORED_SEGMENTS && (startX !== null || targetX !== null || targetZ !== null)) {
            segments.push({
              line: lineNum,
              tool: modal.spindleTool || 0,
              type: 'G00',
              plane: modal.group02_plane,
              x0: startX !== null ? startX : (targetX || 0),
              y0: startY !== null ? startY : (targetY || 0),
              z0: startZ !== null ? startZ : (targetZ || 0),
              x1: targetX !== null ? targetX : (startX || 0),
              y1: targetY !== null ? targetY : (startY || 0),
              z1: targetZ !== null ? targetZ : (startZ || 0),
              arc: null
            });
          }
        }

        // Atualizar posição atual rastreada e limites da ferramenta
        modal.posX = targetX;
        modal.posY = targetY;
        modal.posZ = targetZ;

        if (currentToolObj) {
          if (targetX !== null) {
            if (targetX < currentToolObj.minX) currentToolObj.minX = targetX;
            if (targetX > currentToolObj.maxX) currentToolObj.maxX = targetX;
          }
          if (targetY !== null) {
            if (targetY < currentToolObj.minY) currentToolObj.minY = targetY;
            if (targetY > currentToolObj.maxY) currentToolObj.maxY = targetY;
          }
          if (targetZ !== null) {
            if (targetZ < currentToolObj.minZ) currentToolObj.minZ = targetZ;
            if (targetZ > currentToolObj.maxZ) currentToolObj.maxZ = targetZ;
          }
        }
      }

      // =========================================================================
      // 9. VALIDAÇÃO TÉCNICA DE CICLOS FIXOS (G73, G74, G76, G81..G89)
      // =========================================================================
      if (triggeredCannedThisBlock && modal.group09_canned !== 'G80') {
        const cyc = modal.group09_canned;
        if (currentToolObj) currentToolObj.cyclesUsed.add(cyc);

        if (!zWord || !rWord) {
          pushIssue(
            lineIssues,
            'error',
            'CYC-ZR',
            lineNum,
            rawLine,
            `Definição do ciclo fixo ${cyc} incompleta (falta Z ou plano R)!`,
            `Na chamada inicial de ${cyc} é obrigatório especificar a cota final Z e o plano de aproximação R.`,
            `Completa com Z e R (ex: G98 ${cyc} Z-20. R2. F...).`
          );
        } else {
          if (modal.group03_absInc === 'G90' && zWord.numVal >= rWord.numVal) {
            pushIssue(
              lineIssues,
              'error',
              'CYC-Z-GT-R',
              lineNum,
              rawLine,
              `Ciclo ${cyc} em G90 com cota final Z (${zWord.numVal}) superior ou igual ao plano R (${rWord.numVal})!`,
              `Em modo absoluto G90, a profundidade final Z tem de ser inferior ao plano de aproximação R.`,
              `Corrige o sinal/valor de Z (ex: Z-18. R2.).`
            );
          } else if (modal.group03_absInc === 'G91' && zWord.numVal >= 0) {
            pushIssue(
              lineIssues,
              'error',
              'CYC-G91-Z',
              lineNum,
              rawLine,
              `Ciclo ${cyc} em G91 (incremental) com Z positivo ou zero (${zWord.rawWord})!`,
              `Em G91, Z num ciclo fixo é a distância incremental desde o plano R até ao fundo do furo — tem de ser negativa!`,
              `Define a distância incremental Z negativa (ex: Z-15.).`
            );
          }

          if (modal.group03_absInc === 'G90' && currentToolObj && zWord.numVal < currentToolObj.minCuttingZ) {
            currentToolObj.minCuttingZ = zWord.numVal;
          }
          if (modal.group10_return === 'G99' && rWord.numVal < 0) {
            pushIssue(
              lineIssues,
              'warning',
              'G99-R-NEG',
              lineNum,
              rawLine,
              `Ciclo ${cyc} em G99 com plano de retorno R negativo (R = ${rWord.numVal} mm)!`,
              `Com G99 ativo, a ferramenta retrai apenas até R=${rWord.numVal} mm (abaixo de Z0!) antes de se deslocar em X/Y para o próximo furo.`,
              `Confirma que não existem paredes entre furos ou altera para G98.`
            );
          }
          activeCycleParams.r = rWord.numVal;
          activeCycleParams.z = zWord.numVal;
          activeCycleParams.q = qWord ? qWord.numVal : null;
          activeCycleParams.pMs = pWord ? pWord.numVal : 0;
        }

        if (cyc === 'G83' || cyc === 'G73') {
          if (!qWord || qWord.numVal <= 0) {
            pushIssue(
              lineIssues,
              'error',
              'CYC-Q',
              lineNum,
              rawLine,
              `Ciclo de picagem ${cyc} sem incremento Q > 0 válido!`,
              `${cyc} requer o incremento positivo Q por picagem (em mm, com ponto decimal).`,
              `Adiciona Q positivo com ponto (ex: Q3.).`
            );
          }
        }

        if (cyc === 'G76' && !qWord) {
          pushIssue(
            lineIssues,
            'error',
            'G76-Q',
            lineNum,
            rawLine,
            `Ciclo de mandrilagem fina G76 sem deslocamento lateral Q no fundo!`,
            `G76 exige o valor de afastamento radial Q (ou I/J) após orientação do spindle para retrair sem riscar o furo.`,
            `Adiciona o afastamento Q (ex: Q0.2).`
          );
        }

        // Validação técnica rigorosa de Roscagem com Macho (G84 direita / G74 esquerda)
        if (cyc === 'G84' || cyc === 'G74') {
          if (cyc === 'G84' && modal.spindleState === 'M04') {
            pushIssue(
              lineIssues,
              'error',
              'G84-M04',
              lineNum,
              rawLine,
              `Conflito de sentido: Ciclo de rosca DIREITA (G84) com spindle em rotação ESQUERDA (M04)!`,
              `G84 é roscagem direita (M03); para roscagem esquerda usa-se G74. Isto destrói o macho na entrada!`,
              `Usa M03/M29 para G84 ou muda o ciclo para G74 se o macho for esquerdo.`
            );
          }

          const effS = modal.rigidTapM29 && modal.m29Rpm ? modal.m29Rpm : modal.activeS;
          if (!effS || effS <= 0 || !modal.activeF || modal.activeF <= 0) {
            pushIssue(
              lineIssues,
              'error',
              'PS0200',
              lineNum,
              rawLine,
              `Ciclo de roscagem ${cyc} sem S ou avanço F válidos!`,
              `Roscagem exige sincronismo exato entre velocidade de rotação S e avanço F.`,
              `Define S e F = S × Passo.`
            );
          } else {
            if (modal.rigidTapM29 && sWord && modal.m29Rpm && sWord.numVal !== modal.m29Rpm) {
              pushIssue(
                lineIssues,
                'error',
                'M29-S-DIFF',
                lineNum,
                rawLine,
                `Rotação S no bloco ${cyc} (S${sWord.numVal}) difere do S comandado em M29 (S${modal.m29Rpm})!`,
                `Mudar S entre M29 e ${cyc} dessincroniza o cálculo do passo F/S!`,
                `Mantém exatamente a mesma rotação S em M29 S${modal.m29Rpm}.`
              );
            }

            const rawPitch = modal.group05_feed === 'G95' ? modal.activeF : (modal.activeF / effS);
            const roundedPitch = Math.round(rawPitch * 10000) / 10000;
            const matchedThread = METRIC_THREADS.find((t) => Math.abs(t.pitch - roundedPitch) <= 0.005);

            // Verificar erro acumulado de passo ao longo da profundidade Z (ex: F arredondado!)
            if (matchedThread && zWord && rWord && Math.abs(matchedThread.pitch - rawPitch) > 0.0005) {
              const strokeMm = Math.abs(rWord.numVal - zWord.numVal);
              const turns = strokeMm / matchedThread.pitch;
              const axialLeadErrorMm = Math.abs(rawPitch - matchedThread.pitch) * turns;
              if (axialLeadErrorMm > 0.025) {
                pushIssue(
                  lineIssues,
                  'error',
                  'TAP-LEAD-ERR',
                  lineNum,
                  rawLine,
                  `Erro axial acumulado de sincronismo (${axialLeadErrorMm.toFixed(3)} mm) em ${cyc}!`,
                  `Com S${effS} e F${modal.activeF}, o passo real é ${rawPitch.toFixed(4)} mm/rot (vs ${matchedThread.pitch} mm). Em ${strokeMm.toFixed(1)} mm de curso (${turns.toFixed(1)} voltas), o macho força axialmente ${axialLeadErrorMm.toFixed(3)} mm!`,
                  `Escolhe um RPM múltiplo inteiro (ex: S400 -> F${(400 * matchedThread.pitch).toFixed(2).replace(/\.00$/, '.')}) ou usa G95 F${matchedThread.pitch}.`
                );
              }
            }

            if (currentToolObj) {
              currentToolObj.tappingDetails.push({
                cycle: cyc,
                s: effS,
                f: modal.activeF,
                feedMode: modal.group05_feed,
                rigidTap: modal.rigidTapM29,
                pitch: roundedPitch,
                matchedThread: matchedThread ? `${matchedThread.name} (Passo ${matchedThread.pitch} mm | Pré-furo Ø${matchedThread.drill} mm)` : null
              });
            }

            if (!matchedThread) {
              if (modal.group05_feed === 'G94' && rawPitch < 0.25 && modal.activeF > 0 && modal.activeF <= 6.0 && effS >= 50) {
                const neededF = (effS * modal.activeF).toFixed(3).replace(/\.?0+$/, '.');
                pushIssue(
                  lineIssues,
                  'error',
                  'G84-G94-TRAP',
                  lineNum,
                  rawLine,
                  `ERRO CRÍTICO EM ${cyc}: Programado passo F${modal.activeF} (mm/rot) mas a máquina está em G94 (mm/min)!`,
                  `Com G94 ativo e S${effS}, "F${modal.activeF}" avança apenas ${modal.activeF} mm/min (${roundedPitch} mm/rot), esmagando o furo e partindo o macho!`,
                  `Ativa "G95" antes do ciclo (e repõe G94 no fim) OU multiplica F = S × Passo -> "F${neededF}".`
                );
              } else {
                pushIssue(
                  lineIssues,
                  'warning',
                  'TAP-PITCH',
                  lineNum,
                  rawLine,
                  `Passo calculado em ${cyc} (${roundedPitch} mm/rot) não corresponde a nenhum passo métrico ISO standard!`,
                  `Relação ${modal.group05_feed === 'G95' ? `F = ${modal.activeF}` : `F${modal.activeF} / S${effS}`} = ${roundedPitch} mm/rot. Confirma se é rosca especial/polegada (BSP/NPT/UNC) ou erro de cálculo F = S × Passo!`,
                  `Verifica o passo gravado na haste do macho e recalcula F = S × Passo.`
                );
              }
            } else if (currentToolObj && currentToolObj.description) {
              const explicitPitchMatch = currentToolObj.description.match(/M\d+(?:\.\d+)?\s*[X*]\s*(\d+[.,]\d+)/i);
              if (explicitPitchMatch) {
                const expectedPitch = parseFloat(explicitPitchMatch[1].replace(',', '.'));
                if (!isNaN(expectedPitch) && Math.abs(expectedPitch - roundedPitch) > 0.01) {
                  pushIssue(
                    lineIssues,
                    'error',
                    'TAP-MISMATCH',
                    lineNum,
                    rawLine,
                    `Passo programado em ${cyc} (${roundedPitch} mm) diverge do macho indicado no comentário (${expectedPitch} mm)!`,
                    `Comentário da ferramenta: "${currentToolObj.description}" (passo ${expectedPitch} mm), mas F${modal.activeF} / S${effS} = ${roundedPitch} mm/rot! Quebra imediata do macho!`,
                    `Corrige o avanço para F${(effS * expectedPitch).toFixed(3).replace(/\.?0+$/, '.')} (ou confirma a ferramenta).`
                  );
                }
              }
            }
          }
        } else {
          // Outros ciclos fixos (G73, G81, G82, G83, G85..G89) exigem rotação e avanço F
          if (modal.spindleState === 'M05') {
            pushIssue(
              lineIssues,
              'error',
              'SPINDLE-STOP',
              lineNum,
              rawLine,
              `Ciclo fixo ${cyc} comandado com o SPINDLE PARADO (${modal.spindleState})!`,
              `A ferramenta vai avançar em Z contra o material sem rotação!`,
              `Comanda rotação (ex: S1800 M03) antes do bloco ${cyc}.`
            );
          }
          if (!inheritsModalContext && (!modal.activeF || modal.activeF <= 0)) {
            pushIssue(
              lineIssues,
              'error',
              'PS0011',
              lineNum,
              rawLine,
              `Ciclo fixo ${cyc} sem avanço F comandado (Alarme PS0011)!`,
              `Falta especificar o avanço de furação F.`,
              `Adiciona F positivo ao bloco ${cyc}.`
            );
          }
        }
      }

      // Acumular cinemática física e marcadores de furos para chamadas iniciais e modais de Ciclos Fixos (G73..G89)
      if (!isMacroCall && modal.group09_canned !== 'G80' && (triggeredCannedThisBlock || (isNormalWorkMove && (xWord || yWord)))) {
        const repeatK = kWord ? Math.trunc(kWord.numVal) : 1;
        if (repeatK > 0 && activeCycleParams.r !== null && activeCycleParams.z !== null) {
          const cyc = modal.group09_canned;
          const stroke = modal.group03_absInc === 'G91'
            ? Math.abs(activeCycleParams.z)
            : Math.abs(activeCycleParams.r - activeCycleParams.z);
          const effS = (modal.rigidTapM29 && modal.m29Rpm) ? modal.m29Rpm : (modal.activeS || 1000);
          const effFeed = modal.group05_feed === 'G95' ? ((modal.activeF || 0) * effS) : (modal.activeF || 0);

          let perHoleCutMm = stroke;
          let perHoleRapidMm = stroke;
          let perHoleSec = effFeed > 0 ? (stroke / effFeed) * 60 : 0.5;

          if (cyc === 'G83' && activeCycleParams.q && activeCycleParams.q > 0) {
            const nPecks = Math.max(1, Math.ceil(stroke / activeCycleParams.q));
            // Em G83, cada picagem retrai até R e re-aproxima em rápido até (prof - d)
            const avgDepth = stroke * 0.5;
            perHoleRapidMm = nPecks * avgDepth * 2;
            perHoleSec += (perHoleRapidMm / 18000) * 60 + nPecks * 0.08;
          } else if (cyc === 'G73' && activeCycleParams.q && activeCycleParams.q > 0) {
            const nPecks = Math.max(1, Math.ceil(stroke / activeCycleParams.q));
            perHoleRapidMm = stroke + nPecks * 2;
            perHoleSec += (perHoleRapidMm / 18000) * 60 + nPecks * 0.04;
          } else if (cyc === 'G84' || cyc === 'G74') {
            perHoleCutMm = stroke * 2; // Entrada e saída sincronizadas!
            perHoleRapidMm = 4;
            perHoleSec = (effFeed > 0 ? ((stroke * 2) / effFeed) * 60 : 1.0) + 0.35; // +0.35s inversão spindle no fundo
          } else {
            perHoleSec += (stroke / 18000) * 60 + 0.08;
          }

          if (activeCycleParams.pMs > 0 && (cyc === 'G82' || cyc === 'G88' || cyc === 'G89' || cyc === 'G76')) {
            perHoleSec += activeCycleParams.pMs / 1000;
          }

          const totCycCut = perHoleCutMm * repeatK;
          const totCycRapid = perHoleRapidMm * repeatK;
          const totCycSec = perHoleSec * repeatK;

          totalCutMm += totCycCut;
          totalRapidMm += totCycRapid;
          totalEstimatedSec += totCycSec;

          if (currentToolObj) {
            currentToolObj.cutDistMm += totCycCut;
            currentToolObj.rapidDistMm += totCycRapid;
            currentToolObj.estimatedSeconds += totCycSec;
            currentToolObj.holeCount += repeatK;
          }

          if (segments.length < MAX_STORED_SEGMENTS && modal.posX !== null && modal.posY !== null) {
            const zBottom = modal.group03_absInc === 'G91'
              ? ((activeCycleParams.r || 0) + activeCycleParams.z)
              : activeCycleParams.z;
            segments.push({
              line: lineNum,
              tool: modal.spindleTool || 0,
              type: 'HOLE',
              cycle: cyc,
              plane: modal.group02_plane,
              x0: modal.posX,
              y0: modal.posY,
              z0: activeCycleParams.r,
              x1: modal.posX,
              y1: modal.posY,
              z1: zBottom,
              arc: null
            });
          }
        }
      }

      lineAnnotations.push({
        lineNum,
        rawLine,
        lexed,
        issues: lineIssues,
        modalSnapshot: snapshotModal(modal)
      });
    });

    // Formatar ferramentas com dados estritamente factuais (sem inventar suposições!)
    const tools = Array.from(toolsMap.values()).map((t) => ({
      toolNumber: t.toolNumber,
      label: t.label,
      description: t.description,
      parsedDiameter: t.parsedDiameter,
      parsedCornerRadius: t.parsedCornerRadius,
      precalledNext: t.precalledNext,
      hOffsets: Array.from(t.hOffsets),
      dOffsets: Array.from(t.dOffsets),
      workOffsets: Array.from(t.workOffsets),
      usesRadiusComp: t.usesRadiusComp,
      compModes: Array.from(t.compModes),
      cyclesUsed: Array.from(t.cyclesUsed),
      tappingDetails: t.tappingDetails,
      maxS: t.maxS,
      minF: t.minF === Infinity ? null : t.minF,
      maxF: t.maxF === 0 ? null : t.maxF,
      minX: t.minX === Infinity ? null : t.minX,
      maxX: t.maxX === -Infinity ? null : t.maxX,
      minY: t.minY === Infinity ? null : t.minY,
      maxY: t.maxY === -Infinity ? null : t.maxY,
      minZ: t.minZ === Infinity ? null : t.minZ,
      maxZ: t.maxZ === -Infinity ? null : t.maxZ,
      minCuttingZ: t.minCuttingZ === Infinity ? null : t.minCuttingZ,
      rapidDistMm: Math.round(t.rapidDistMm * 100) / 100,
      cutDistMm: Math.round(t.cutDistMm * 100) / 100,
      estimatedSeconds: Math.round(t.estimatedSeconds * 10) / 10,
      holeCount: t.holeCount,
      firstLine: t.firstLine,
      hasLengthComp: t.hasLengthComp
    }));

    const errorCount = issues.filter((i) => i.severity === 'error').length;
    const warningCount = issues.filter((i) => i.severity === 'warning').length;
    const infoCount = issues.filter((i) => i.severity === 'info').length;

    let status = 'ok';
    if (errorCount > 0) status = 'danger';
    else if (warningCount > 0) status = 'warning';

    return {
      status,
      isPartialExcerpt,
      isStandaloneSubprogram,
      programNumber,
      programComment,
      totalLines: lines.length,
      workOffsets: Array.from(workOffsetsUsed),
      finalModal: snapshotModal(modal),
      kinematics: {
        rapidDistMm: Math.round(totalRapidMm * 100) / 100,
        cutDistMm: Math.round(totalCutMm * 100) / 100,
        estimatedSeconds: Math.round(totalEstimatedSec * 10) / 10,
        toolChanges: toolChangeCount
      },
      segments,
      tools,
      issues,
      counts: { errors: errorCount, warnings: warningCount, infos: infoCount },
      lineAnnotations
    };
  }

  /**
   * Validação trigonométrica exata de interpolação circular G02 / G03 (Alarmes PS0020, PS0021, PS0022)
   */
  function validateCircularArc(ctx) {
    const {
      plane, motion, absInc,
      startX, startY, startZ,
      targetX, targetY, targetZ,
      iWord, jWord, kWord, rWord,
      tol, lineNum, rawLine, lineIssues, pushIssue
    } = ctx;

    const hasIJK = Boolean(iWord || jWord || kWord);
    if (!rWord && !hasIJK) {
      pushIssue(
        lineIssues,
        'error',
        'PS0022',
        lineNum,
        rawLine,
        `Arco circular ${motion} sem raio R nem vetores de centro I/J/K (Alarme PS0022)!`,
        `A interpolação circular exige o raio R ou as distâncias incrementais ao centro (I, J, K conforme o plano ${plane}).`,
        `Especifica R ou os vetores do centro do arco.`
      );
      return;
    }

    if (rWord && hasIJK) {
      pushIssue(
        lineIssues,
        'warning',
        'ARC-R-IJK',
        lineNum,
        rawLine,
        `Endereço R e vetores I/J/K programados simultaneamente no mesmo bloco ${motion}!`,
        `Na Fanuc, quando R e I/J/K estão no mesmo bloco, o endereço R prevalece e I/J/K são completamente ignorados.`,
        `Usa apenas R ou apenas I/J/K no bloco.`
      );
    }

    // Verificar coerência de vetores I/J/K com o plano ativo (PS0021)
    if (plane === 'G17' && kWord && !iWord && !jWord && !rWord) {
      pushIssue(
        lineIssues,
        'error',
        'PS0021',
        lineNum,
        rawLine,
        `Vetor K usado isoladamente num arco no plano XY (G17)!`,
        `No plano G17 (XY), o centro do arco é definido por I (eixo X) e J (eixo Y).`,
        `Muda o plano para G18/G19 ou corrige os vetores para I e J.`
      );
      return;
    }
    if (plane === 'G18' && jWord && !iWord && !kWord && !rWord) {
      pushIssue(
        lineIssues,
        'error',
        'PS0021',
        lineNum,
        rawLine,
        `Vetor J usado isoladamente num arco no plano ZX (G18)!`,
        `No plano G18 (ZX), o centro do arco é definido por I (eixo X) e K (eixo Z).`,
        `Usa I e K no plano G18 ou muda para G17.`
      );
      return;
    }
    if (plane === 'G19' && iWord && !jWord && !kWord && !rWord) {
      pushIssue(
        lineIssues,
        'error',
        'PS0021',
        lineNum,
        rawLine,
        `Vetor I usado isoladamente num arco no plano YZ (G19)!`,
        `No plano G19 (YZ), o centro do arco é definido por J (eixo Y) e K (eixo Z).`,
        `Usa J e K no plano G19 ou muda para G17.`
      );
      return;
    }

    // Cálculo geométrico exato quando a posição inicial e final no plano ativo são conhecidas
    let sA = null, sB = null, eA = null, eB = null, vA = 0, vB = 0;
    if (plane === 'G17') {
      sA = startX; sB = startY; eA = targetX; eB = targetY;
      vA = iWord ? iWord.numVal : 0; vB = jWord ? jWord.numVal : 0;
    } else if (plane === 'G18') {
      sA = startX; sB = startZ; eA = targetX; eB = targetZ;
      vA = iWord ? iWord.numVal : 0; vB = kWord ? kWord.numVal : 0;
    } else if (plane === 'G19') {
      sA = startY; sB = startZ; eA = targetY; eB = targetZ;
      vA = jWord ? jWord.numVal : 0; vB = kWord ? kWord.numVal : 0;
    }

    if (sA === null || sB === null || eA === null || eB === null || absInc === null) return null;

    const chord = Math.hypot(eA - sA, eB - sB);
    // No referencial (A, B): em G17 (X,Y) e G19 (Y,Z), G02 é sentido horário (CW); em G18 onde mapeamos (X,Z) em vez de (Z,X), G03 é CW!
    const cwInAB = plane === 'G18' ? (motion === 'G03') : (motion === 'G02');

    if (rWord) {
      const rVal = rWord.numVal;
      const rAbs = Math.abs(rVal);
      if (rVal < 0) {
        pushIssue(
          lineIssues,
          'warning',
          'ARC-R-NEG',
          lineNum,
          rawLine,
          `Raio negativo (${rWord.rawWord}) em ${motion} seleciona arco MAIOR (> 180°)!`,
          `Na Fanuc, programar R negativo ordena percorrer o caminho longo (> 180°). Confirma se era intencional ou erro de sinal.`,
          `Usa R positivo (${rAbs}.) se pretenderes o arco menor (≤ 180°).`
        );
      }
      if (rAbs === 0) {
        pushIssue(
          lineIssues,
          'error',
          'PS0022',
          lineNum,
          rawLine,
          `Raio nulo (R0) em interpolação circular ${motion}!`,
          `Um arco circular não pode ter raio zero.`,
          `Corrige o valor de R.`
        );
        return null;
      } else if (chord < 1e-6) {
        pushIssue(
          lineIssues,
          'error',
          'ARC-360-R',
          lineNum,
          rawLine,
          `Círculo completo (360°) programado com endereço R — NÃO executa circunferência na Fanuc!`,
          `O ponto inicial e final coincidem (corda = 0.000 mm) usando R${rWord.rawVal}. Na Fanuc, um círculo completo com R equivale a um arco de 0° (não corta o círculo)!`,
          `Para cortar 360° na Fanuc usa vetores de centro I/J (ou divide em 2 meios-arcos de 180° com R).`
        );
        return null;
      } else if (chord > 2 * rAbs + Math.max(0.005, tol)) {
        pushIssue(
          lineIssues,
          'error',
          'PS0020',
          lineNum,
          rawLine,
          `Arco ${motion} geometricamente impossível (Alarme PS0020): Corda = ${chord.toFixed(3)} mm > Diâmetro 2R = ${(2 * rAbs).toFixed(3)} mm!`,
          `A distância entre o ponto inicial e final (${chord.toFixed(3)} mm) é maior que o diâmetro máximo do arco 2×|R| (${(2 * rAbs).toFixed(3)} mm).`,
          `Corrige as coordenadas de fim do arco ou o valor do raio R.`
        );
        return null;
      }

      // Centro analítico exato a partir da corda e R
      const midA = (sA + eA) * 0.5;
      const midB = (sB + eB) * 0.5;
      const hSq = Math.max(0, rAbs * rAbs - (chord * chord) * 0.25);
      const hDist = Math.sqrt(hSq);
      const uA = (eA - sA) / chord;
      const uB = (eB - sB) / chord;
      // Normal à esquerda (-uB, uA); para CW e arco <= 180° (R > 0), centro fica à direita (+uB, -uA)
      const sign = (cwInAB ? 1 : -1) * (rVal >= 0 ? 1 : -1);
      const centerA = midA + sign * hDist * uB;
      const centerB = midB - sign * hDist * uA;
      const halfAngle = Math.asin(Math.min(1, (chord * 0.5) / rAbs));
      const sweepAbs = rVal >= 0 ? (2 * halfAngle) : (2 * Math.PI - 2 * halfAngle);

      return {
        centerA,
        centerB,
        radius: rAbs,
        cwInAB,
        startAngle: Math.atan2(sB - centerB, sA - centerA),
        sweepAngle: cwInAB ? -sweepAbs : sweepAbs,
        arcLength2D: rAbs * sweepAbs
      };
    } else if (hasIJK) {
      const rStart = Math.hypot(vA, vB);
      const centerA = sA + vA;
      const centerB = sB + vB;
      const rEnd = Math.hypot(eA - centerA, eB - centerB);
      const deltaR = Math.abs(rStart - rEnd);

      if (rStart < 1e-6) {
        pushIssue(
          lineIssues,
          'error',
          'PS0022',
          lineNum,
          rawLine,
          `Vetores de centro nulos (R_inicial = 0.000 mm) em ${motion}!`,
          `A distância do ponto inicial ao centro do arco é zero.`,
          `Verifica os sinais e valores de I/J/K.`
        );
        return null;
      } else if (deltaR > tol) {
        pushIssue(
          lineIssues,
          'error',
          'PS0020',
          lineNum,
          rawLine,
          `Erro de raio no arco ${motion} excede tolerância Fanuc (ΔR = ${deltaR.toFixed(3)} mm > ${tol.toFixed(3)} mm)!`,
          `Raio inicial = ${rStart.toFixed(4)} mm; Raio final = ${rEnd.toFixed(4)} mm (diferença ΔR = ${deltaR.toFixed(4)} mm). O controlador pára com Alarme PS0020 (Over Tolerance of Radius, Parâm. 3410).`,
          `Recalcula o ponto final ou os vetores incrementais I/J/K em relação ao ponto inicial.`
        );
        return null;
      }

      const ang0 = Math.atan2(sB - centerB, sA - centerA);
      const ang1 = Math.atan2(eB - centerB, eA - centerA);
      let sweepAbs;
      if (chord < 1e-6) {
        sweepAbs = 2 * Math.PI; // Circunferência completa 360°!
      } else if (cwInAB) {
        sweepAbs = ang0 - ang1;
        if (sweepAbs <= 1e-9) sweepAbs += 2 * Math.PI;
      } else {
        sweepAbs = ang1 - ang0;
        if (sweepAbs <= 1e-9) sweepAbs += 2 * Math.PI;
      }

      return {
        centerA,
        centerB,
        radius: rStart,
        cwInAB,
        startAngle: ang0,
        sweepAngle: cwInAB ? -sweepAbs : sweepAbs,
        arcLength2D: rStart * sweepAbs
      };
    }
    return null;
  }

  /**
   * Extrai diâmetro e raio de canto reais de comentários CAM (ex: "DIA= 16.0 RC= 0.0" ou "FRESA D10 R0.5")
   */
  function parseCamToolComment(cmt, toolObj) {
    const diaMatch = cmt.match(/\b(?:DIA|DIAM)\s*=\s*(\d+(?:[.,]\d+)?)/i) || cmt.match(/\b[DØ]\s*(\d+(?:[.,]\d+)?)\b/i);
    if (diaMatch) {
      const d = parseFloat(diaMatch[1].replace(',', '.'));
      if (!isNaN(d) && d > 0) toolObj.parsedDiameter = d;
    }
    const rcMatch = cmt.match(/\b(?:RC|R)\s*=\s*(\d+(?:[.,]\d+)?)/i);
    if (rcMatch) {
      const rc = parseFloat(rcMatch[1].replace(',', '.'));
      if (!isNaN(rc) && rc >= 0) toolObj.parsedCornerRadius = rc;
    }
  }

  function snapshotModal(m) {
    return {
      G01: m.group01_motion || '—',
      G02: m.group02_plane,
      G03: m.group03_absInc || '—',
      G05: m.group05_feed,
      G06: m.group06_units,
      G07: m.group07_cutterComp,
      G08: m.group08_lengthComp || '—',
      G09: m.group09_canned,
      G10: m.group10_return,
      G11: m.group11_scaling,
      G14: m.group14_wcs || 'Modal Anterior',
      G16: m.group16_rotation,
      AICC: m.aiccActive ? 'G05.1 Q1 (ON)' : 'OFF',
      Spindle: m.spindleState || '—',
      Coolant: m.coolantState,
      ToolSpindle: m.spindleTool !== null ? `T${m.spindleTool}` : '—',
      ToolNext: m.preStagedTool !== null && m.preStagedTool !== m.spindleTool ? `T${m.preStagedTool}` : '—',
      H: m.activeH !== null ? `H${modalVal(m.activeH)}` : '—',
      D: m.activeD !== null ? `D${modalVal(m.activeD)}` : '—',
      S: m.activeS !== null ? `S${m.activeS}` : '—',
      F: m.activeF !== null ? `F${m.activeF}` : '—',
      X: m.posX,
      Y: m.posY,
      Z: m.posZ
    };
  }

  function modalVal(v) {
    return v;
  }

  global.FanucAnalyzer = {
    METRIC_THREADS,
    FANUC_GCODE_TABLE,
    cleanOcrGcode,
    lexFanucBlock,
    analyzeFanucCode
  };
})(typeof window !== 'undefined' ? window : globalThis);
