# Fanuc ISO V5 — Verificador Estático, Simulador Cinemático & Auditoria Físico-Lógica (0i-MF / 31i-MB)

Aplicação Web Progressiva (PWA) 100% offline para verificação estática rigorosa de código ISO G-Code, simulação geométrica/cinemática e auditoria cruzada ótica (`PROG` × `MODAL` × `TOOL OFFSET` × `WORK`) em centros de maquinação **Fanuc Série 0i-MF / 31i-MB**.

## Estrutura do Projeto

```text
fanuc-iso/
├── assets/
│   └── icon.svg                   # Ícone vetorial da PWA
├── css/
│   └── styles.css                 # Design system minimalista Obsidian / JetBrains Mono
├── scripts/
│   └── dev_server.js              # Servidor HTTP local seguro para PC e rede Wi-Fi
├── src/
│   ├── vision.js                  # Motor ótico matricial ROM 10×14 (PROG, MODAL, OFFSET, WORK)
│   ├── analyzer.js                # Lexer estrito, 22 grupos modais, cinemática 3D e arcos exatos
│   ├── cross_check.js             # Motor de auditoria físico-lógica (Programa × Máquina)
│   └── app.js                     # Controlador UI, projeção vetorial XY/XZ e calculadoras CAM
├── tests/
│   ├── helpers/lcd_simulator.js   # Simulador píxel-a-píxel de ecrãs LCD Fanuc com ótica de câmara
│   ├── vision.test.js             # Testes óticos em ecrãs PROG, OFFSET, WORK 2-col e MODAL 5 eixos
│   ├── analyzer.test.js           # Testes léxicos, trigonométricos, HSM, 3+2/5ax, Renishaw e ciclos
│   ├── cross_check.test.js        # Testes Memórias A/B/C, WORK EXT/G54.1 e recomeço seguro
│   ├── ui_integrity.test.js       # Integridade estrutural DOM, Service Worker e manifesto
│   └── run_all.js                 # Executor unificado da bateria de engenharia
├── index.html                     # Entrada principal da aplicação
├── manifest.json                  # Manifesto de instalação PWA
├── sw.js                          # Service Worker offline-first (cache v9)
└── package.json                   # Scripts npm start e npm test (zero dependências externas)
```

## Capacidades Técnicas

- **Leitor Matricial Nativo da Fonte ROM Fanuc (`src/vision.js`):**
  - Deteção adaptativa de luminância do ecrã, correção local de inclinação ótica (`±3°`) na barra `Oxxxx`, filtragem de números de sequência verdes e deteção da linha do cursor amarelo.
  - Extração simultânea do quadrante `MODAL` (incluindo códigos 5 eixos `G43.4`/`G68.2`) e leitores óticos para `TOOL OFFSET` (Memória A, B e C) e `WORK` (`00 EXT`, `G54`–`G59`, `G54.1 P1..P300`).
- **Verificador Estático & Cinemático ISO (`src/analyzer.js`):**
  - Análise léxica caractere a caractere (`PS0003`..`PS0115`), semântica real de sobrescrita de registo Fanuc (`DUP-ADDR`) e conflitos `M`.
  - Validação completa de **AICC-II** (`G05.1 Q1 R1..R10` — `PS5110`), **3+2 Plano Inclinado** (`G68.2` / `G53.1`), **5 Eixos TCPC** (`G43.4` / `G49.1`), **Sonda Renishaw Inspection Plus** (`G65 P9832`..`P9833`), subprogramas `M98`/`M99` e `G10 L2`/`L20`.
  - Cálculo cinemático 3D exato de distância de corte/rápido (incluindo perímetros de arcos/hélices e picagens `G83`/`G73`) e estimativa de tempo de ciclo por ferramenta.
- **Projeção Vetorial 2D (`Plano XY` / `Perfil XZ`) & Calculadoras CAM (`src/app.js`):**
  - Visualização imediata do referencial `(0,0)` da origem face à envolvente real do percurso, destaque do bloco selecionado/erro e posição do cursor.
  - Calculadoras integradas de regime de corte (`Vc -> S`, `fz -> F`), altura teórica de crista residual (*scallop* em µm) e sincronismo de roscagem rígida `M29 / G84`.
- **Auditoria Físico-Lógica (`src/cross_check.js`):**
  - Validação cruzada de comprimentos `H` a zero ou duplicados, desgastes `WEAR` excessivos (`INPUT` vs `+INPUT`), raio `D` vs diâmetro CAM, `00 EXT` não nulo e conflitos modais no ponto de recomeço.

## Execução Local e Testes

```bash
npm test    # Executa toda a bateria de 20 suites técnicas (Vision, ISO, CrossCheck e UI)
npm start   # Inicia o servidor local em http://localhost:8080
```
