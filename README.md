# Fanuc ISO — Verificador Estático & Auditoria Cruzada (0i-MF / 31i-MB)

Aplicação Web Progressiva (PWA) 100% offline para verificação estática rigorosa de código ISO G-Code e auditoria cruzada ótica (`PROG` × `MODAL` × `TOOL OFFSET` × `WORK`) em centros de maquinação **Fanuc Série 0i-MF / 31i-MB**.

## Capacidades Técnicas

- **Leitor Matricial Nativo da Fonte ROM Fanuc (`vision.js`):**
  - Deteção e recorte automático da janela `PROG`, leitura do número de programa (`Oxxxx`) e deteção exata da linha do cursor amarelo de execução.
  - Extração simultânea do quadrante `MODAL` ativo e leitores dedicados para os ecrãs `TOOL OFFSET` (Memória A, B e C) e `WORK` (`00 EXT`, `G54`–`G59`, `G54.1 P1..P300`).
- **Verificador Estático ISO Industrial (`analyzer.js`):**
  - Análise léxica caractere a caractere (`PS0003`, `PS0004`, `PS0007`, `PS0009`, `PS0010`, `PS0011`, `PS0076`, `PS0115`).
  - Máquina de estados para os Grupos Modais oficiais Fanuc (`00` a `22`), incluindo **AICC-II / Nano Smoothing** (`G05.1 Q1 R1..R10` — `PS5110`), **3+2 Plano Inclinado** (`G68.2` / `G53.1`), **5 Eixos Simultâneos TCPC** (`G43.4` / `G49.1`), **Sonda Renishaw Inspection Plus** (`G65 P9832` / `P9810` / `P9811` / `P9814` / `P9833`), subprogramas `M98`/`M99` e `G10 L2`/`L20`.
  - Geometria trigonométrica exata de arcos `G02`/`G03` nos planos `G17`/`G18`/`G19` (`PS0020`–`PS0022`), `G28`/`G30` intermédio, `G53`, compensações `G43`/`G41`/`G42` (`PS0034`–`PS0037`) e sincronismo de roscagem rígida (`M29` / `G84`, armadilhas `G94` vs `G95`).
- **Auditoria Cruzada Físico-Lógica (`cross_check.js`):**
  - Cruza automaticamente o programa ISO com a tabela `TOOL OFFSET` (comprimentos `H` a zero, desgastes `WEAR` residuais, raio `D` vs diâmetro CAM), `WORK` (`00 EXT` não nulo, origens a zero) e `MODAL` na linha do cursor (prevenção de colisões em recomeço a meio do programa).
- **Modo Offline (PWA):**
  - Instalável no ecrã principal em Android e iOS para utilização em chão de fábrica sem necessidade de ligação à rede.
