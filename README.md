# Fanuc ISO — Verificador Estático 0i-MF / 31i-MB

Aplicação Web Progressiva (PWA) offline para verificação estática de código ISO G-Code e leitura ótica matricial de ecrãs `PROG` em centros de maquinação **Fanuc Série 0i-MF / 31i-MB**.

## Capacidades Técnicas

- **Leitor Matricial Nativo da Fonte ROM Fanuc (`vision.js`):**
  - Deteção e recorte automático da janela `PROG` e leitura do número de programa (`Oxxxx`) na barra superior.
  - Filtragem cromática de números de sequência verdes, limiar adaptativo local por imagem integral e classificador matricial `10×14` offline.
- **Verificador Estático ISO Estrito (`analyzer.js`):**
  - Análise léxica caractere a caractere (`PS0003`, `PS0004`, `PS0007`, `PS0009`, `PS0010`, `PS0011`).
  - Máquina de estados completa para os Grupos Modais oficiais Fanuc (`00` a `22`) com inspeção bloco a bloco.
  - Validação trigonométrica exata de arcos `G02`/`G03` (`PS0020`–`PS0022` face ao Parâmetro `3410`), retorno à referência `G28`/`G30` (`G90` vs `G91`), `G53`, AI Contour Control (`G05.1 Q1`/`Q0` — `PS5110`), compensações `G43`/`G41`/`G42` (`PS0034`–`PS0037`) e sincronismo de roscagem rígida (`M29` / `G84`).
- **Modo Offline (PWA):**
  - Instalável no ecrã principal em Android e iOS para utilização em chão de fábrica sem necessidade de ligação à rede.
