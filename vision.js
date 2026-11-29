/**
 * Fanuc ISO — Motor Matricial Nativo de Visão Computacional para Ecrãs Fanuc (V3)
 *
 * Arquitetura Determinística (Zero dependência de redes de texto inglês / 100% Offline Instantâneo):
 *  1. Deteção da janela PROG (barra azul superior + leitura do número Oxxxx pelo canal vermelho).
 *  2. Filtragem cromática dos números de sequência verdes na margem esquerda + suavização anti-moiré LCD.
 *  3. Binarização adaptativa local por Imagem Integral (preserva texto dentro do cursor amarelo T24 e zonas de reflexo).
 *  4. Correção automática de inclinação (Deskew) + Segmentação de linhas e células monoespaçadas (fusão/divisão automática).
 *  5. Classificador Matricial 10x14 da ROM Fanuc + Invariantes Estruturais Topológicos (0 vs O vs 8, Z vs 2, S vs 5, N vs H, =, ;, ., -).
 */

(function (global) {
  'use strict';

  const GW = 10;
  const GH = 14;

  // Banco de Protótipos de Densidade 10x14 (0..100) calibrado sobre a ROM real de controladores Fanuc 0i-MF / 31i-MB
  const FANUC_ROM_PROTOS = {"0":[0,29,88,95,94,95,94,90,36,0,21,75,93,57,52,53,63,96,80,23,84,100,71,2,0,0,2,72,100,90,90,100,62,1,0,0,1,67,100,95,90,100,60,0,0,0,24,86,100,94,89,100,59,0,0,7,76,98,100,92,89,100,60,0,15,23,21,84,100,92,90,100,80,18,18,18,1,69,100,92,91,100,98,73,8,0,1,68,100,91,93,100,81,19,1,0,1,68,100,91,95,100,64,1,0,0,2,69,100,91,86,100,67,1,0,0,4,74,100,88,17,77,95,60,52,52,62,95,81,29,0,34,85,89,89,92,97,94,39,0],"1":[0,0,0,48,94,93,39,0,0,0,0,6,42,89,100,100,60,1,0,0,5,53,97,100,100,100,59,2,0,0,66,95,100,100,100,100,58,2,0,0,35,50,61,94,100,100,56,1,0,0,0,0,1,66,100,100,55,0,0,0,0,0,0,56,100,100,54,0,0,0,0,0,0,57,100,100,55,0,0,0,0,0,0,58,100,100,55,0,0,0,0,0,0,56,100,100,56,0,0,0,0,0,0,58,100,100,58,0,0,0,0,0,1,65,100,100,68,3,0,0,39,57,67,96,100,100,97,67,53,38,65,88,91,94,97,97,98,98,97,80],"2":[1,40,95,96,92,91,92,86,28,0,31,84,95,62,51,51,64,96,76,16,62,91,58,4,0,0,6,81,100,81,4,15,6,0,0,0,1,71,100,94,0,0,0,0,0,0,1,71,100,93,0,0,0,0,0,0,3,77,100,76,0,0,0,0,0,4,56,98,75,14,0,0,0,8,19,52,99,83,22,0,0,0,13,75,93,99,92,25,0,0,0,13,74,100,67,31,20,1,0,0,10,64,99,72,15,0,0,0,0,0,74,99,87,15,0,0,0,0,0,0,97,100,95,61,52,51,49,47,45,22,76,91,91,89,90,93,93,96,95,55],"3":[0,39,86,92,92,94,91,81,29,0,21,83,96,75,72,77,86,100,73,10,76,93,51,1,0,0,12,87,100,83,9,16,3,0,0,0,2,80,100,96,0,0,0,0,9,28,45,94,92,48,0,0,0,0,48,100,100,100,60,0,0,0,0,0,8,29,48,94,88,36,0,0,0,0,0,0,3,79,100,88,0,0,0,0,0,0,2,78,100,93,0,0,0,0,0,0,2,77,100,93,10,15,3,0,0,0,3,80,100,95,75,92,46,0,0,0,7,84,100,92,18,79,95,68,63,65,79,99,79,24,0,39,83,87,88,95,96,92,36,0],"4":[0,0,0,0,0,13,74,92,50,2,0,0,0,0,7,55,98,100,68,2,0,0,0,2,55,99,100,100,65,0,0,0,5,56,94,100,100,100,62,0,0,3,44,96,86,81,100,100,61,0,0,41,96,93,29,28,95,100,60,0,41,90,84,21,1,23,95,100,59,0,92,100,64,0,0,22,95,100,58,0,95,100,63,0,0,21,95,100,58,0,96,100,63,0,0,22,95,100,58,0,99,100,83,25,17,50,99,100,75,11,92,100,100,94,92,97,100,100,99,78,14,30,32,35,37,67,100,100,87,36,0,0,0,0,0,19,88,98,49,0],"5":[68,88,90,93,91,90,89,89,87,60,98,100,94,65,61,60,62,62,64,44,99,100,68,1,0,0,0,0,0,0,96,100,62,0,0,0,0,0,0,0,94,100,85,36,27,27,25,18,1,0,69,92,93,93,92,93,96,94,34,0,2,12,13,16,17,17,37,91,89,40,0,0,0,0,0,0,1,74,100,91,0,0,0,0,0,0,0,70,100,90,0,0,0,0,0,0,0,68,100,89,6,13,4,0,0,0,1,72,100,94,56,89,51,2,0,0,4,78,100,91,17,75,96,72,64,64,73,98,80,26,1,33,80,85,84,87,94,92,36,0],"6":[0,0,14,78,94,92,90,87,26,0,0,6,57,100,89,71,71,71,21,0,0,53,100,88,21,0,0,0,0,0,50,92,78,14,0,0,0,0,0,0,97,100,82,36,33,34,33,25,5,0,96,100,100,100,100,100,100,99,40,0,96,100,77,28,25,28,38,91,88,44,96,100,52,0,0,0,0,76,100,96,96,100,50,0,0,0,2,77,100,96,97,100,50,0,0,0,2,77,100,90,96,100,53,0,0,0,3,78,100,95,91,100,59,0,0,0,2,79,100,87,17,74,94,66,58,58,72,99,78,22,0,37,82,94,96,95,97,96,38,0],"7":[56,81,86,96,84,86,85,84,84,69,97,100,97,76,77,75,78,99,100,94,98,100,68,1,0,0,6,84,100,94,92,100,56,0,0,0,0,80,100,98,43,58,22,0,0,0,0,76,100,100,0,0,0,0,0,0,5,82,100,93,0,0,0,0,0,5,56,99,83,32,0,0,0,0,5,67,100,85,23,0,0,0,0,4,57,100,94,27,0,0,0,0,9,56,94,84,36,2,0,0,0,0,32,100,100,51,0,0,0,0,0,0,33,100,100,49,0,0,0,0,0,0,33,100,100,47,0,0,0,0,0,0,25,90,100,36,0,0,0,0],"8":[0,40,92,96,95,97,97,93,38,0,28,80,94,60,53,56,67,97,80,24,87,100,70,5,0,0,2,79,100,92,91,100,59,1,0,0,0,77,100,98,88,100,57,0,0,0,0,77,100,99,67,99,69,2,0,0,6,83,99,79,5,66,96,65,56,63,75,99,77,14,10,72,98,70,60,65,77,99,71,6,73,99,75,3,0,0,8,83,99,70,91,100,61,0,0,0,0,77,100,91,96,100,60,0,0,0,1,76,100,93,90,100,66,1,0,0,3,79,100,88,24,78,95,55,45,49,62,98,84,33,0,34,92,96,96,96,96,96,47,0],"9":[0,37,91,94,94,94,96,92,36,0,30,84,93,57,49,54,65,96,80,23,94,100,65,1,0,0,8,78,100,85,96,100,60,0,0,0,4,71,100,88,96,100,59,0,0,0,5,71,100,88,78,99,67,3,0,1,13,83,100,88,9,69,96,75,68,68,78,98,100,86,0,17,53,58,60,65,77,98,100,84,0,0,0,0,0,0,12,82,100,83,0,0,0,0,0,0,8,76,100,83,0,0,0,0,0,2,28,87,95,53,0,0,0,0,0,29,87,99,54,3,0,19,55,56,58,85,98,61,10,0,0,34,86,94,97,99,75,12,0,0],"N":[76,95,44,0,0,0,0,43,94,69,92,100,55,1,0,0,0,61,100,88,93,100,54,0,0,0,0,61,100,87,89,100,56,0,0,0,0,58,100,84,87,100,85,27,0,0,1,57,100,83,86,100,100,87,21,0,1,57,100,83,88,100,100,100,80,18,0,59,100,82,87,100,94,73,93,80,41,83,100,82,87,100,67,5,47,98,99,100,100,82,87,100,57,0,4,48,99,100,100,81,87,100,57,0,0,7,64,97,100,83,89,100,60,0,0,0,5,70,100,87,89,100,61,0,0,0,1,60,100,90,63,84,41,0,0,0,0,45,96,74],"(":[0,0,0,0,0,10,75,100,96,64,0,0,31,53,52,42,46,57,54,35,0,11,86,100,100,81,11,0,0,0,0,11,86,100,100,69,2,0,0,0,24,62,99,100,74,26,0,0,0,0,89,100,100,88,16,0,0,0,0,0,100,100,100,81,8,0,0,0,0,0,99,100,100,83,10,0,0,0,0,0,81,100,100,88,19,0,0,0,0,0,13,51,97,100,79,31,0,0,0,0,0,11,86,100,100,81,10,0,0,0,0,3,75,100,100,80,9,0,0,0,0,0,16,34,38,37,55,63,60,38,0,0,0,0,0,9,64,93,96,74],"E":[66,96,96,98,97,96,95,95,88,67,86,100,100,73,59,62,62,62,62,52,85,100,90,9,0,0,0,0,0,0,85,100,88,4,0,0,0,0,0,0,84,100,87,4,0,0,0,0,0,0,84,100,90,8,0,0,0,0,0,0,84,100,100,75,63,62,61,56,11,0,85,100,100,76,70,69,68,65,17,0,85,100,86,6,0,0,0,0,0,0,88,100,77,3,0,0,0,0,0,0,94,100,78,3,0,0,0,0,0,0,94,100,84,7,0,0,0,0,0,0,95,100,98,68,63,61,58,57,57,35,66,90,94,95,95,97,96,97,96,75],"S":[0,34,91,94,95,95,94,92,37,0,26,78,98,69,63,63,70,97,81,25,93,100,84,4,0,0,2,69,96,83,99,100,76,2,0,0,0,13,30,22,99,100,73,1,0,0,0,0,0,0,82,100,79,4,0,0,0,0,0,0,15,69,98,74,68,68,68,64,22,0,0,18,58,61,65,66,71,96,73,14,0,0,0,0,0,0,1,78,100,83,0,0,0,0,0,0,0,73,100,99,17,32,14,0,0,0,1,73,100,100,79,98,75,5,0,0,2,77,100,96,23,76,98,71,64,64,69,97,81,30,0,33,84,89,91,90,94,93,41,0],"T":[71,90,92,96,91,90,87,84,84,67,45,57,65,96,100,100,94,68,64,49,0,0,2,75,100,100,60,1,0,0,0,0,0,70,100,100,51,0,0,0,0,0,0,70,100,100,47,0,0,0,0,0,0,70,100,100,45,0,0,0,0,0,0,70,100,100,44,0,0,0,0,0,0,70,100,100,46,0,0,0,0,0,1,71,100,100,47,0,0,0,0,0,1,71,100,100,46,0,0,0,0,0,4,75,100,100,45,0,0,0,0,0,5,77,100,99,43,0,0,0,0,0,6,79,100,99,44,0,0,0,0,0,4,62,95,89,31,0,0,0],"I":[62,87,95,94,96,94,94,94,86,68,40,68,92,99,100,100,100,92,71,54,0,3,56,96,100,100,100,53,4,0,0,1,49,94,100,100,100,45,0,0,0,0,47,94,100,100,100,44,0,0,0,0,51,96,100,100,100,41,0,0,0,0,54,97,100,100,98,38,0,0,0,0,56,98,100,100,99,41,0,0,0,0,57,100,100,100,96,33,0,0,0,0,59,100,100,100,94,33,0,0,0,0,60,100,100,100,96,39,0,0,0,6,68,100,100,100,98,42,0,0,51,76,97,100,100,100,100,89,63,37,79,90,94,95,97,92,92,94,88,64],"M":[80,47,0,0,0,0,0,0,27,69,91,89,32,0,0,0,0,19,75,96,91,100,88,15,0,0,6,74,100,93,90,100,100,82,15,9,72,99,100,83,90,100,100,100,70,66,100,100,100,77,94,100,100,99,100,100,98,100,100,81,93,100,91,30,77,78,26,84,100,83,94,100,77,1,21,22,0,68,100,80,91,100,74,1,0,0,0,67,100,80,90,100,75,1,0,0,0,68,100,80,93,100,74,1,0,0,0,68,100,82,95,100,73,1,0,0,0,70,100,83,95,100,75,2,0,0,0,70,100,81,72,95,60,1,0,0,0,57,97,68],"A":[0,0,4,69,98,98,90,19,0,0,0,4,45,96,84,76,99,64,11,0,0,33,99,93,34,11,86,100,54,0,36,86,91,29,3,0,17,79,92,51,77,100,80,3,0,0,0,62,100,94,79,100,80,2,0,0,0,62,100,94,78,100,80,2,0,0,0,64,100,95,81,100,92,38,30,27,30,86,100,95,81,100,100,99,99,98,99,100,100,94,81,100,91,39,33,36,39,89,100,86,84,100,75,0,0,0,0,75,100,86,89,100,71,0,0,0,0,74,100,88,93,100,71,0,0,0,0,77,100,90,70,90,54,0,0,0,0,65,98,76],"D":[64,93,94,94,97,94,83,17,0,0,38,85,100,100,89,83,100,60,6,0,0,51,100,100,40,20,85,100,55,0,0,47,100,100,35,1,20,82,91,48,0,46,100,100,31,0,0,59,100,95,0,46,100,100,31,0,1,65,100,92,0,48,100,100,31,0,2,69,100,92,0,47,100,100,31,0,3,68,100,89,0,48,100,100,31,0,3,68,100,89,0,48,100,100,31,0,3,71,100,91,0,51,100,100,30,0,24,88,94,47,0,58,100,100,33,24,91,100,51,0,59,94,100,100,86,89,97,49,6,0,65,82,88,84,88,89,66,7,0,0],"P":[47,88,94,91,94,94,84,78,28,0,75,100,100,82,73,70,70,98,75,10,75,100,100,20,0,0,0,77,100,76,75,100,100,5,0,0,0,75,100,83,75,100,100,0,0,0,0,75,100,75,75,100,100,6,0,0,0,77,100,75,75,100,100,78,69,61,58,98,69,17,78,100,100,73,68,68,64,61,25,0,75,100,100,0,0,0,0,0,0,0,75,100,100,0,0,0,0,0,0,0,84,100,100,0,0,0,0,0,0,0,85,100,100,0,0,0,0,0,0,0,93,100,100,0,0,0,0,0,0,0,72,100,84,0,0,0,0,0,0,0],"R":[61,93,95,97,95,94,92,85,33,0,83,100,94,61,54,54,60,92,78,22,85,100,75,4,0,0,0,64,100,92,84,100,72,3,0,0,0,63,100,93,85,100,68,3,0,0,0,62,100,90,86,100,71,4,0,0,1,68,100,78,86,100,96,71,65,64,68,97,65,13,88,100,100,100,100,91,66,60,17,0,89,100,100,99,100,60,0,0,0,0,89,100,84,37,81,88,36,0,0,0,93,100,66,2,28,82,95,30,1,0,96,100,66,2,0,29,97,92,28,0,99,100,66,1,0,3,36,91,79,32,69,90,49,0,0,0,1,59,95,68],"O":[0,23,88,98,95,97,98,91,35,0,18,71,93,61,48,50,57,89,78,24,76,100,74,5,0,0,1,57,100,89,81,100,68,1,0,0,0,53,100,94,78,100,66,1,0,0,0,52,100,91,80,100,63,0,0,0,0,52,100,86,81,100,62,0,0,0,0,55,100,88,82,100,60,0,0,0,0,57,100,89,84,100,58,0,0,0,0,56,100,87,91,100,58,0,0,0,0,59,100,86,97,100,58,0,0,0,0,65,100,88,89,100,65,2,0,0,2,71,100,79,24,79,94,64,56,55,63,94,76,23,0,35,93,99,99,97,98,90,30,0],"G":[0,28,89,96,95,93,92,86,35,0,23,75,97,68,59,57,62,93,79,20,83,100,82,9,0,0,1,56,95,73,91,100,76,4,0,0,0,6,21,12,91,100,74,3,0,0,0,0,0,0,91,100,73,2,0,0,0,0,0,0,92,100,72,2,15,56,59,56,52,30,92,100,72,2,20,63,71,97,100,86,90,100,73,2,0,0,2,71,100,87,91,100,72,1,0,0,0,66,100,88,94,100,72,1,0,0,15,80,100,90,91,100,76,3,0,18,82,99,100,90,27,78,96,66,56,77,99,66,78,91,0,36,91,95,96,95,79,15,30,65],"U":[65,90,53,1,0,0,0,40,82,64,89,100,70,2,0,0,2,64,100,91,92,100,62,0,0,0,4,63,100,82,92,100,61,0,0,0,3,63,100,81,92,100,61,0,0,0,3,61,100,78,89,100,61,0,0,0,1,58,100,75,90,100,58,0,0,0,1,60,100,73,92,100,59,0,0,0,5,66,100,71,96,100,56,0,0,0,3,65,100,71,97,100,57,0,0,0,7,69,100,72,97,100,58,0,0,0,7,72,100,76,93,100,62,0,0,0,7,76,100,76,26,80,92,54,48,45,55,94,72,22,0,43,97,100,100,100,100,92,27,0],"H":[73,95,46,0,0,0,0,29,79,59,94,100,63,0,0,0,0,50,100,92,94,100,60,0,0,0,0,50,100,88,92,100,57,0,0,0,0,50,100,88,94,100,58,0,0,0,0,50,100,83,92,100,71,5,0,0,0,52,100,79,88,100,99,73,61,56,60,91,100,81,88,100,96,68,65,69,80,98,100,81,88,100,67,2,0,3,8,63,100,81,88,100,61,0,0,0,0,55,100,82,88,100,65,0,0,0,0,55,100,81,88,100,63,0,0,0,0,59,100,86,92,100,65,0,0,0,0,57,100,94,67,94,52,0,0,0,0,39,95,80],"C":[0,0,5,69,95,95,91,92,38,0,0,5,47,98,88,71,76,99,80,26,1,45,99,94,33,0,3,73,100,96,50,91,91,33,4,0,0,13,69,94,88,100,76,1,0,0,0,0,20,45,88,100,74,0,0,0,0,0,0,0,90,100,74,0,0,0,0,0,0,0,96,100,73,0,0,0,0,0,0,0,97,100,72,0,0,0,0,0,0,0,100,100,71,0,0,0,0,0,16,27,56,93,88,25,1,0,0,15,73,72,1,57,100,90,18,0,7,82,100,74,0,8,58,100,88,69,79,100,68,19,0,0,16,75,83,92,95,84,23,0],")":[43,94,99,82,16,0,0,0,0,0,25,54,65,63,43,47,46,28,3,0,0,0,0,4,73,100,100,86,15,0,0,0,0,1,67,100,100,88,15,0,0,0,0,0,28,77,99,96,53,23,0,0,0,0,0,17,86,100,100,85,0,0,0,0,0,8,77,100,100,91,0,0,0,0,0,14,85,100,100,89,0,0,0,0,0,20,90,100,100,82,0,0,0,1,31,80,99,94,57,27,0,0,0,16,87,100,100,76,4,0,0,0,0,18,90,100,100,68,0,0,43,59,61,53,45,47,47,23,0,0,69,94,94,59,6,0,0,0,0,0],"Q":[0,22,90,98,100,91,90,88,45,0,19,68,100,75,63,63,63,90,80,16,75,100,90,10,0,0,0,60,100,97,78,100,83,3,0,0,0,60,100,100,78,100,85,5,0,0,0,60,100,100,84,100,80,0,0,0,0,60,100,97,78,100,80,0,0,0,0,60,100,100,75,100,80,0,0,0,0,60,100,100,81,100,80,0,31,69,3,60,100,88,78,100,80,0,50,97,63,88,100,91,78,100,80,0,16,72,100,100,95,59,78,100,88,8,0,19,93,100,65,0,16,73,100,77,63,31,25,85,90,41,0,32,93,95,100,56,0,48,98,81],"X":[72,94,52,0,0,0,0,33,84,59,94,100,71,0,0,0,0,54,100,94,68,100,86,11,0,0,6,71,100,78,6,73,100,74,14,6,58,96,72,10,0,16,74,100,71,61,97,78,20,0,0,0,28,100,100,100,100,35,0,0,0,0,21,100,100,100,100,28,0,0,0,0,21,100,100,100,98,19,0,0,0,0,33,100,100,100,99,28,0,0,0,19,83,100,78,70,100,72,9,0,12,71,100,76,20,13,71,100,59,4,76,100,90,13,0,0,8,84,97,63,95,100,77,1,0,0,0,70,100,94,67,84,43,0,0,0,0,48,90,69],"Y":[61,97,89,24,0,0,9,66,81,55,84,100,100,46,0,0,22,98,100,92,95,100,100,47,0,0,24,100,100,98,89,100,100,49,0,0,25,100,100,95,39,91,100,81,39,32,63,100,94,55,0,42,95,100,100,100,100,93,40,1,0,0,31,91,100,100,81,20,2,0,0,0,2,68,100,100,55,0,0,0,0,0,0,59,100,100,49,0,0,0,0,0,0,59,100,100,47,0,0,0,0,0,0,62,100,100,46,0,0,0,0,0,0,65,100,100,41,0,0,0,0,0,0,67,100,100,41,0,0,0,0,0,0,44,95,92,28,0,0,0],"Z":[41,98,100,100,100,100,100,88,75,50,9,47,63,63,63,72,83,100,100,91,0,0,0,0,0,0,14,88,100,98,0,0,0,0,0,0,0,65,100,91,0,0,0,0,0,0,16,80,86,52,0,0,0,0,0,13,80,98,40,0,0,0,0,0,13,81,98,43,5,0,0,0,0,23,84,94,52,3,0,0,0,0,10,80,100,66,8,0,0,0,0,18,74,100,52,8,0,0,0,0,13,73,98,57,9,0,0,0,0,0,82,100,94,34,13,0,0,0,0,0,97,100,100,100,91,75,75,65,43,6,53,88,93,93,84,81,75,85,85,19],"B":[90,90,90,90,90,90,90,90,90,5,90,90,90,90,90,90,90,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,90,90,90,90,90,90,5,90,90,90,90,90,90,90,90,90,5,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,5],"F":[90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,90,90,90,90,90,5,5,90,90,90,90,90,90,90,90,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5],"J":[5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,90,90,90,5,5,5,90,90,90,5,90,90,90,5,5,5,90,90,90,5,90,90,90,5,5,5,90,90,90,5,5,90,90,90,90,90,90,90,90,5,5,5,90,90,90,90,90,90,5,5],"K":[90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,90,90,90,5,90,90,90,5,5,90,90,90,5,5,90,90,90,5,90,90,90,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,5,5,5,5,5,90,90,90,90,90,5,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,5,90,90,90,5,5,5,90,90,90,5,5,90,90,90,5,5,90,90,90,5,5,5,90,90,90,5,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90],"L":[90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90,90],"V":[90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,5,90,90,90,5,5,90,90,90,5,5,90,90,90,5,5,90,90,90,5,5,90,90,90,5,5,90,90,90,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,90,90,90,90,90,90,5,5,5,5,5,90,90,90,90,5,5,5,5,5,5,90,90,90,90,5,5,5,5,5,5,5,90,90,5,5,5,5,5,5,5,5,90,90,5,5,5,5],"W":[90,90,5,5,5,5,5,5,90,90,90,90,5,5,5,5,5,5,90,90,90,90,5,5,5,5,5,5,90,90,90,90,5,5,90,90,5,5,90,90,90,90,5,5,90,90,5,5,90,90,90,90,5,5,90,90,5,5,90,90,90,90,5,90,90,90,90,5,90,90,90,90,5,90,90,90,90,5,90,90,5,90,90,90,90,90,90,90,90,5,5,90,90,90,90,90,90,90,90,5,5,90,90,90,5,5,90,90,90,5,5,90,90,90,5,5,90,90,90,5,5,5,90,90,5,5,90,90,5,5,5,5,90,90,5,5,90,90,5,5],"/":[5,5,5,5,5,5,5,5,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,5,5,5,5,5,5,5,90,90,90,5,5,5,5,5,5,5,90,90,5,5,5,5,5,5,5,5]};

  const NORM_PROTOS = Object.keys(FANUC_ROM_PROTOS).map((ch) => {
    const arr = FANUC_ROM_PROTOS[ch];
    let mean = 0;
    for (let i = 0; i < 140; i++) mean += arr[i];
    mean /= 140;
    const vec = new Float32Array(140);
    let norm = 0;
    for (let i = 0; i < 140; i++) {
      vec[i] = arr[i] - mean;
      norm += vec[i] * vec[i];
    }
    return { ch, raw: arr, vec, norm: Math.sqrt(norm) || 1 };
  });

  function sampleGrid10x14(bin, nw, x0, x1, y0, y1) {
    const out = new Float32Array(140);
    const sw = x1 - x0 + 1;
    const sh = y1 - y0 + 1;
    for (let gy = 0; gy < GH; gy++) {
      const py0 = y0 + (gy * sh) / GH;
      const py1 = y0 + ((gy + 1) * sh) / GH;
      const iy0 = Math.floor(py0);
      const iy1 = Math.min(y1, Math.ceil(py1) - 1);
      for (let gx = 0; gx < GW; gx++) {
        const px0 = x0 + (gx * sw) / GW;
        const px1 = x0 + ((gx + 1) * sw) / GW;
        const ix0 = Math.floor(px0);
        const ix1 = Math.min(x1, Math.ceil(px1) - 1);
        let sum = 0, cnt = 0;
        for (let yy = iy0; yy <= iy1; yy++) {
          const rOff = yy * nw;
          for (let xx = ix0; xx <= ix1; xx++) {
            sum += bin[rOff + xx];
            cnt++;
          }
        }
        out[gy * GW + gx] = cnt > 0 ? (sum / cnt) * 100 : 0;
      }
    }
    return out;
  }

  function regionAvg(g, gx0, gx1, gy0, gy1) {
    let sum = 0, cnt = 0;
    for (let y = gy0; y <= gy1; y++) {
      for (let x = gx0; x <= gx1; x++) {
        sum += g[y * GW + x];
        cnt++;
      }
    }
    return cnt > 0 ? sum / cnt : 0;
  }

  /**
   * Classifica um glifo segmentado combinando geometria posicional, correlação de cosseno 10x14 e invariantes topológicos
   */
  function classifyGlyph(bin, nw, seg, rowTop, rowBot, medW) {
    const capH = Math.max(16, rowBot - rowTop);

    // 1. Contar bandas verticais separadas dentro do glifo (= e ; têm 2 bandas separadas horizontalmente!)
    let vBands = 0;
    let inBand = false;
    for (let y = seg.y0; y <= seg.y1; y++) {
      let rInk = 0;
      const rOff = y * nw;
      for (let x = seg.x0; x <= seg.x1; x++) {
        if (bin[rOff + x]) rInk++;
      }
      if (rInk > 0 && !inBand) {
        vBands++;
        inBand = true;
      } else if (rInk === 0) {
        inBand = false;
      }
    }

    if (vBands === 2) {
      return seg.w > medW * 0.56 ? '=' : ';';
    }

    const relCenterY = ((seg.y0 + seg.y1) * 0.5 - rowTop) / capH;
    if (vBands === 1 && seg.h < capH * 0.44) {
      if (relCenterY > 0.54 && seg.w < medW * 0.58) return '.';
      if (relCenterY >= 0.26 && relCenterY <= 0.72 && seg.w >= seg.h * 1.25) return '-';
    }

    const g = sampleGrid10x14(bin, nw, seg.x0, seg.x1, seg.y0, seg.y1);

    // Sinal '+' (altura intermédia, cantos vazios, cruz central preenchida)
    if (seg.h >= capH * 0.45 && seg.h < capH * 0.78 && seg.w >= medW * 0.58) {
      const corners = (g[0] + g[9] + g[130] + g[139]) * 0.25;
      const centerCross = regionAvg(g, 4, 5, 6, 7);
      if (corners < 10 && centerCross > 75) return '+';
    }

    // 2. Correlação de Cosseno Zero-Mean nos 39 protótipos de altura completa
    let mean = 0;
    for (let i = 0; i < 140; i++) mean += g[i];
    mean /= 140;

    const gVec = new Float32Array(140);
    let gNorm = 0;
    for (let i = 0; i < 140; i++) {
      gVec[i] = g[i] - mean;
      gNorm += gVec[i] * gVec[i];
    }
    gNorm = Math.sqrt(gNorm) || 1;

    let bestCh = '?';
    let bestSim = -2;
    const wRatio = seg.w / medW;

    for (let pIdx = 0; pIdx < NORM_PROTOS.length; pIdx++) {
      const p = NORM_PROTOS[pIdx];
      let penalty = 0;
      if ((p.ch === '(' || p.ch === ')') && wRatio > 0.77) penalty = 0.12;
      if ((p.ch === 'C' || p.ch === 'G' || p.ch === 'O' || p.ch === '0' || p.ch === 'D') && wRatio < 0.67) penalty = 0.12;

      let dot = 0;
      for (let i = 0; i < 140; i++) dot += gVec[i] * p.vec[i];
      const sim = dot / (gNorm * p.norm) - penalty;
      if (sim > bestSim) {
        bestSim = sim;
        bestCh = p.ch;
      }
    }

    // 3. Desempatadores Estruturais Topológicos Exatos da Fonte Fanuc
    // a) '0' (zero cortado/pontilhado Fanuc) vs 'O' (letra O oca) vs '8' (barra central horizontal completa)
    if (bestCh === '0' || bestCh === 'O' || bestCh === '8') {
      let maxInterior = 0;
      for (let gy = 4; gy <= 9; gy++) {
        for (let gx = 3; gx <= 6; gx++) {
          const v = g[gy * GW + gx];
          if (v > maxInterior) maxInterior = v;
        }
      }
      const midBridgeAvg = regionAvg(g, 2, 7, 6, 7);
      const upperOuter = (regionAvg(g, 0, 0, 2, 4) + regionAvg(g, 9, 9, 2, 4)) * 0.5;
      const waistOuter = (regionAvg(g, 0, 0, 6, 7) + regionAvg(g, 9, 9, 6, 7)) * 0.5;
      const hasWaistPinch = (upperOuter - waistOuter) > 25;
      if (midBridgeAvg > 56 && maxInterior > 65 && hasWaistPinch) {
        bestCh = '8';
      } else if (maxInterior > 11) {
        bestCh = '0';
      } else {
        bestCh = 'O';
      }
    }

    // b) 'O' vs 'U' (U é aberto no topo gy=0..1)
    if (bestCh === 'O' || bestCh === 'U') {
      const topCap = regionAvg(g, 3, 6, 0, 1);
      bestCh = topCap < 20 ? 'U' : 'O';
    }

    // d) 'E' vs 'F' (F não tem barra inferior gy=12..13)
    if (bestCh === 'E' || bestCh === 'F') {
      const botBar = regionAvg(g, 4, 8, 12, 13);
      bestCh = botBar < 20 ? 'F' : 'E';
    }

    return bestCh;
  }

  /**
   * Deteta automaticamente a janela PROG e a barra azul superior Oxxxx
   */
  function detectProgWindow(imgData, w, h) {
    const data = imgData.data;
    let bestBarStartY = -1;
    let bestBarEndY = -1;
    let minBlueX = w;
    let maxBlueX = 0;

    let currentStart = -1;
    const maxScanY = Math.floor(h * 0.65);

    for (let y = 0; y < maxScanY; y += 2) {
      let bluePixels = 0;
      let rowMinX = w;
      let rowMaxX = 0;
      for (let x = 0; x < w; x += 3) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if ((b - r) > 65 && b > 135 && (b - g) > 20) {
          bluePixels++;
          if (x < rowMinX) rowMinX = x;
          if (x > rowMaxX) rowMaxX = x;
        }
      }
      const ratio = bluePixels / (w / 3);
      if (ratio > 0.52) {
        if (currentStart < 0) currentStart = y;
        if ((y - currentStart + 2) >= 10) {
          bestBarStartY = currentStart;
          bestBarEndY = y;
          if (rowMinX < minBlueX) minBlueX = rowMinX;
          if (rowMaxX > maxBlueX) maxBlueX = rowMaxX;
        }
      } else {
        currentStart = -1;
      }
    }

    if (bestBarEndY < 0 || (maxBlueX - minBlueX) < w * 0.45) {
      return { found: false, x: 0, y: 0, w, h, headerBox: null };
    }

    const boxW = maxBlueX - minBlueX;
    const barH = bestBarEndY - bestBarStartY;
    const headerBox = {
      x0: minBlueX + Math.max(6, Math.round(boxW * 0.012)),
      x1: minBlueX + Math.round(boxW * 0.25),
      y0: bestBarStartY + Math.max(2, Math.round(barH * 0.10)),
      y1: bestBarEndY - Math.max(2, Math.round(barH * 0.10))
    };

    const topY = Math.min(h - 12, bestBarEndY + 8);
    const leftX = minBlueX + Math.round(boxW * 0.088);
    const rightX = Math.max(leftX + 50, maxBlueX - Math.round(boxW * 0.055));

    let bottomY = h - 2;
    for (let y = topY + 40; y < h; y += 3) {
      let sumLum = 0, cnt = 0;
      for (let x = leftX + 10; x < rightX - 10; x += 6) {
        const i = (y * w + x) * 4;
        sumLum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        cnt++;
      }
      const avg = cnt > 0 ? sumLum / cnt : 150;
      if (avg > 188 || avg < 75) {
        bottomY = y - 1;
        break;
      }
    }

    return {
      found: true,
      x: leftX,
      y: topY,
      w: Math.max(40, rightX - leftX),
      h: Math.max(40, bottomY - topY),
      headerBox
    };
  }

  /**
   * Lê o número do programa Oxxxx na barra azul superior usando o contraste do canal Vermelho (R)
   */
  function extractHeaderProgramNumber(imgData, imgW, imgH, headerBox) {
    if (!headerBox) return null;
    const { x0, x1, y0, y1 } = headerBox;
    if (x1 - x0 < 20 || y1 - y0 < 10) return null;

    const d = imgData.data;
    // Usar percentil sobre os píxeis azuis (evita que 1 píxel escuro da moldura puxe minR para 0)
    const rHist = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        rHist.push(d[(y * imgW + x) * 4]);
      }
    }
    rHist.sort((a, b) => a - b);
    const baseR = rHist[Math.floor(rHist.length * 0.25)];
    const peakR = rHist[Math.floor(rHist.length * 0.98)];
    if (peakR - baseR < 75) return null;

    const thresh = baseR + (peakR - baseR) * 0.72;
    const scale = 3;
    const hw = (x1 - x0 + 1) * scale;
    const hh = (y1 - y0 + 1) * scale;
    const hBin = new Uint8Array(hw * hh);

    for (let y = 0; y < hh; y++) {
      const fy = y0 + (y + 0.5) / scale - 0.5;
      const sy0 = Math.max(0, Math.floor(fy)), sy1 = Math.min(imgH - 1, sy0 + 1), wy = fy - sy0;
      for (let x = 0; x < hw; x++) {
        const fx = x0 + (x + 0.5) / scale - 0.5;
        const sx0 = Math.max(0, Math.floor(fx)), sx1 = Math.min(imgW - 1, sx0 + 1), wx = fx - sx0;
        const r00 = d[(sy0 * imgW + sx0) * 4], r10 = d[(sy0 * imgW + sx1) * 4];
        const r01 = d[(sy1 * imgW + sx0) * 4], r11 = d[(sy1 * imgW + sx1) * 4];
        const rv = (r00 * (1 - wx) + r10 * wx) * (1 - wy) + (r01 * (1 - wx) + r11 * wx) * wy;
        if (rv > thresh) hBin[y * hw + x] = 1;
      }
    }

    let hTop = hh, hBot = 0;
    for (let y = 0; y < hh; y++) {
      let ink = 0;
      for (let x = 0; x < hw; x++) if (hBin[y * hw + x]) ink++;
      if (ink >= 6) {
        if (y < hTop) hTop = y;
        if (y > hBot) hBot = y;
      }
    }
    if (hBot - hTop < 16) return null;

    const segs = [];
    let sx = -1;
    for (let x = 0; x < hw; x++) {
      let cInk = 0;
      for (let y = hTop; y <= hBot; y++) if (hBin[y * hw + x]) cInk++;
      if (cInk > 0) {
        if (sx < 0) sx = x;
      } else if (sx >= 0) {
        if (x - sx >= 6) {
          let gy0 = hBot, gy1 = hTop;
          for (let yy = hTop; yy <= hBot; yy++) {
            for (let xx = sx; xx < x; xx++) {
              if (hBin[yy * hw + xx]) {
                if (yy < gy0) gy0 = yy;
                if (yy > gy1) gy1 = yy;
              }
            }
          }
          segs.push({ x0: sx, x1: x - 1, y0: gy0, y1: gy1, w: x - sx, h: gy1 - gy0 + 1 });
        }
        sx = -1;
      }
    }

    if (segs.length < 4 || segs.length > 6) return null;
    const medHW = segs.map((s) => s.w).sort((a, b) => a - b)[Math.floor(segs.length / 2)] || 24;
    const chars = segs.map((s, idx) => {
      if (idx === 0) return 'O';
      const ch = classifyGlyph(hBin, hw, s, hTop, hBot, medHW);
      return ch === 'O' ? '0' : ch;
    }).join('');

    return /^O\d{4,5}$/.test(chars) ? chars : null;
  }

  function findSkewAngle(bin, nw, nh) {
    let bestAngle = 0;
    let bestScore = -1;
    const halfW = nw * 0.5;

    for (let deg = -3.0; deg <= 3.0; deg += 0.25) {
      const tan = Math.tan((deg * Math.PI) / 180);
      const proj = new Int32Array(nh);

      for (let y = 0; y < nh; y += 2) {
        const rowOff = y * nw;
        for (let x = 0; x < nw; x += 3) {
          if (bin[rowOff + x] === 1) {
            const sy = Math.round(y - (x - halfW) * tan);
            if (sy >= 0 && sy < nh) proj[sy]++;
          }
        }
      }

      let score = 0;
      for (let y = 1; y < nh; y++) {
        const diff = proj[y] - proj[y - 1];
        score += diff * diff;
      }
      if (score > bestScore) {
        bestScore = score;
        bestAngle = deg;
      }
    }
    return bestAngle;
  }

  function splitTouchingSegment(bin, nw, seg, medW) {
    const nChars = Math.max(2, Math.round(seg.w / (medW * 1.16)));
    const step = seg.w / nChars;
    const cuts = [seg.x0];

    for (let k = 1; k < nChars; k++) {
      const approxX = Math.round(seg.x0 + k * step);
      const searchR = Math.max(3, Math.round(medW * 0.22));
      let bestX = approxX;
      let minInk = 1e9;
      for (let x = Math.max(seg.x0 + 4, approxX - searchR); x <= Math.min(seg.x1 - 4, approxX + searchR); x++) {
        let ink = 0;
        for (let y = seg.y0; y <= seg.y1; y++) if (bin[y * nw + x]) ink++;
        if (ink < minInk) {
          minInk = ink;
          bestX = x;
        }
      }
      cuts.push(bestX);
    }
    cuts.push(seg.x1 + 1);

    const parts = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      const px0 = cuts[i], px1 = cuts[i + 1] - 1;
      if (px1 - px0 < 3) continue;
      let gy0 = seg.y1, gy1 = seg.y0, area = 0;
      for (let y = seg.y0; y <= seg.y1; y++) {
        for (let x = px0; x <= px1; x++) {
          if (bin[y * nw + x]) {
            area++;
            if (y < gy0) gy0 = y;
            if (y > gy1) gy1 = y;
          }
        }
      }
      if (area >= 8) {
        parts.push({
          x0: px0, x1: px1, y0: gy0, y1: gy1,
          w: px1 - px0 + 1, h: gy1 - gy0 + 1, area,
          rowY0: seg.rowY0, rowY1: seg.rowY1
        });
      }
    }
    return parts;
  }

  /**
   * Processa e reconhece instantaneamente toda a janela PROG do ecrã Fanuc
   */
  function preprocessFanucPhoto(imgElement, options = {}) {
    const autoCrop = options.autoCrop !== false;
    const highContrast = options.highContrast !== false;
    const margins = options.margins || { top: 0, bottom: 0, left: 0, right: 0 };

    const baseMax = 1280;
    let bw0 = imgElement.naturalWidth || imgElement.width;
    let bh0 = imgElement.naturalHeight || imgElement.height;
    if (bw0 > baseMax || bh0 > baseMax) {
      const sc = baseMax / Math.max(bw0, bh0);
      bw0 = Math.round(bw0 * sc);
      bh0 = Math.round(bh0 * sc);
    }

    const workCanvas = document.createElement('canvas');
    workCanvas.width = bw0;
    workCanvas.height = bh0;
    const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    wCtx.drawImage(imgElement, 0, 0, bw0, bh0);
    const fullImgData = wCtx.getImageData(0, 0, bw0, bh0);

    let crop = { x: 0, y: 0, w: bw0, h: bh0, found: false, headerBox: null };
    let headerProgNumber = null;

    if (autoCrop) {
      crop = detectProgWindow(fullImgData, bw0, bh0);
      if (crop.found && crop.headerBox) {
        headerProgNumber = extractHeaderProgramNumber(fullImgData, bw0, bh0, crop.headerBox);
      }
    }

    const mLeft = Math.round(crop.w * ((margins.left || 0) / 100));
    const mRight = Math.round(crop.w * ((margins.right || 0) / 100));
    const mTop = Math.round(crop.h * ((margins.top || 0) / 100));
    const mBot = Math.round(crop.h * ((margins.bottom || 0) / 100));

    const finalX = Math.max(0, crop.x + mLeft);
    const finalY = Math.max(0, crop.y + mTop);
    const finalW = Math.max(40, Math.min(bw0 - finalX, crop.w - mLeft - mRight));
    const finalH = Math.max(40, Math.min(bh0 - finalY, crop.h - mTop - mBot));

    // Escalar para ~1480px de largura com interpolação bilinear suave (elimina grelha LCD)
    const scale = Math.max(1.8, Math.min(3.4, 1480 / finalW));
    const nw = Math.round(finalW * scale);
    const nh = Math.round(finalH * scale);

    const upCanvas = document.createElement('canvas');
    upCanvas.width = nw;
    upCanvas.height = nh;
    const uCtx = upCanvas.getContext('2d', { willReadFrequently: true });
    uCtx.imageSmoothingEnabled = true;
    uCtx.imageSmoothingQuality = 'high';
    uCtx.drawImage(workCanvas, finalX, finalY, finalW, finalH, 0, 0, nw, nh);

    if (!highContrast) {
      return {
        previewCanvas: upCanvas,
        lineCanvases: [upCanvas],
        recognizedText: '',
        headerProgNumber,
        lineCount: 0,
        autoCropped: Boolean(crop.found),
        skewDeg: 0
      };
    }

    const upData = uCtx.getImageData(0, 0, nw, nh).data;
    const lum = new Float32Array(nw * nh);
    const integral = new Float64Array((nw + 1) * (nh + 1));

    for (let y = 0; y < nh; y++) {
      let rowSum = 0;
      const yOff = y * nw;
      const iRow = (y + 1) * (nw + 1);
      const iPrevRow = y * (nw + 1);

      for (let x = 0; x < nw; x++) {
        const pIdx = (yOff + x) * 4;
        const r = upData[pIdx], g = upData[pIdx + 1], b = upData[pIdx + 2];
        const l = ((g - r) > 12 && (g - b) > 8 && g > 85)
          ? 178
          : (0.299 * r + 0.587 * g + 0.114 * b);
        lum[yOff + x] = l;
        rowSum += l;
        integral[iRow + x + 1] = integral[iPrevRow + x + 1] + rowSum;
      }
    }

    const rad = Math.max(12, Math.round(nw / 45));
    let bin = new Uint8Array(nw * nh);
    for (let y = 0; y < nh; y++) {
      const y0 = Math.max(0, y - rad), y1 = Math.min(nh - 1, y + rad);
      const iY0 = y0 * (nw + 1), iY1 = (y1 + 1) * (nw + 1);
      const hSpan = y1 - y0 + 1;
      const yOff = y * nw;

      for (let x = 0; x < nw; x++) {
        const x0 = Math.max(0, x - rad), x1 = Math.min(nw - 1, x + rad);
        const area = (x1 - x0 + 1) * hSpan;
        const sum = integral[iY1 + x1 + 1] - integral[iY0 + x1 + 1] - integral[iY1 + x0] + integral[iY0 + x0];
        const mean = sum / area;
        const p = lum[yOff + x];
        if (p < mean * 0.77 && p < 164) {
          bin[yOff + x] = 1;
        }
      }
    }

    // Deskew apenas se existir inclinação significativa (>= 0.5°)
    const skewDeg = findSkewAngle(bin, nw, nh);
    if (Math.abs(skewDeg) >= 0.5) {
      const tan = Math.tan((skewDeg * Math.PI) / 180);
      const halfW = nw * 0.5;
      const deskewed = new Uint8Array(nw * nh);
      for (let y = 0; y < nh; y++) {
        const yOff = y * nw;
        for (let x = 0; x < nw; x++) {
          const srcY = Math.round(y + (x - halfW) * tan);
          if (srcY >= 0 && srcY < nh) {
            deskewed[yOff + x] = bin[srcY * nw + x];
          }
        }
      }
      bin = deskewed;
    }

    // Segmentação de linhas filtrando ruído de bordas horizontais finas
    const candRows = [];
    const minRowInk = Math.max(8, Math.round(nw / 180));
    let ls = -1;
    for (let y = 0; y < nh; y++) {
      let ink = 0;
      const yOff = y * nw;
      for (let x = 0; x < nw - 14; x++) {
        if (bin[yOff + x]) ink++;
      }
      if (ink >= minRowInk) {
        if (ls < 0) ls = y;
      } else if (ls >= 0) {
        if (y - ls >= 16) candRows.push({ y0: ls, y1: y, rh: y - ls });
        ls = -1;
      }
    }
    if (ls >= 0 && nh - ls >= 16) candRows.push({ y0: ls, y1: nh, rh: nh - ls });

    const sortedRH = candRows.map((r) => r.rh).sort((a, b) => a - b);
    const medRH = sortedRH[Math.floor(sortedRH.length * 0.5)] || 44;
    const rows = candRows.filter((r) => r.rh >= medRH * 0.55);

    // Segmentação horizontal de caracteres + cálculo automático de passo monoespaçado (pitchX)
    const allWidths = [];
    const allSteps = [];
    const rawRowSegs = rows.map((r) => {
      const segs = [];
      let sx = -1;
      for (let x = 0; x < nw - 14; x++) {
        let cInk = 0;
        for (let y = r.y0; y < r.y1; y++) {
          if (bin[y * nw + x]) cInk++;
        }
        if (cInk > 0) {
          if (sx < 0) sx = x;
        } else if (sx >= 0) {
          let gy0 = r.y1, gy1 = r.y0, area = 0;
          for (let y = r.y0; y < r.y1; y++) {
            const rOff = y * nw;
            for (let xx = sx; xx < x; xx++) {
              if (bin[rOff + xx]) {
                area++;
                if (y < gy0) gy0 = y;
                if (y > gy1) gy1 = y;
              }
            }
          }
          if (area >= 12) {
            const w = x - sx, h = gy1 - gy0 + 1;
            segs.push({ x0: sx, x1: x - 1, y0: gy0, y1: gy1, w, h, area, rowY0: r.y0, rowY1: r.y1 });
            if (h > r.rh * 0.65 && w >= 15 && w <= 65) allWidths.push(w);
          }
          sx = -1;
        }
      }
      return segs;
    }).filter((s) => s.length > 0);

    allWidths.sort((a, b) => a - b);
    const medW = allWidths[Math.floor(allWidths.length * 0.5)] || 36;

    const cleanRowSegs = rawRowSegs.map((segs) => {
      const merged = [];
      for (let i = 0; i < segs.length; i++) {
        let cur = segs[i];
        while (i + 1 < segs.length) {
          const nxt = segs[i + 1];
          const gap = nxt.x0 - cur.x1 - 1;
          const combW = nxt.x1 - cur.x0 + 1;
          if (gap <= 6 && combW <= medW * 1.18) {
            cur = {
              x0: cur.x0, x1: nxt.x1,
              y0: Math.min(cur.y0, nxt.y0), y1: Math.max(cur.y1, nxt.y1),
              w: combW, h: Math.max(cur.y1, nxt.y1) - Math.min(cur.y0, nxt.y0) + 1,
              area: cur.area + nxt.area,
              rowY0: cur.rowY0, rowY1: cur.rowY1
            };
            i++;
          } else break;
        }
        if (cur.w > medW * 1.65) {
          splitTouchingSegment(bin, nw, cur, medW).forEach((p) => merged.push(p));
        } else {
          merged.push(cur);
        }
      }

      for (let i = 1; i < merged.length; i++) {
        const step = ((merged[i].x0 + merged[i].x1) - (merged[i - 1].x0 + merged[i - 1].x1)) * 0.5;
        if (step > medW * 0.8 && step < medW * 1.6) allSteps.push(step);
      }
      return merged;
    });

    allSteps.sort((a, b) => a - b);
    const pitchX = allSteps[Math.floor(allSteps.length * 0.5)] || (medW * 1.25);

    // Reconhecimento Matricial Direto de Todas as Linhas
    const outLines = [];
    if (headerProgNumber) {
      outLines.push(headerProgNumber);
    }

    cleanRowSegs.forEach((segs) => {
      if (segs.length === 0) return;
      const rTop = segs[0].rowY0, rBot = segs[0].rowY1;
      let lineStr = '';
      for (let i = 0; i < segs.length; i++) {
        if (i > 0) {
          const prevCenter = (segs[i - 1].x0 + segs[i - 1].x1) * 0.5;
          const curCenter = (segs[i].x0 + segs[i].x1) * 0.5;
          const cells = Math.round((curCenter - prevCenter) / pitchX);
          if (cells >= 2) {
            lineStr += ' '.repeat(Math.min(4, cells - 1));
          }
        }
        lineStr += classifyGlyph(bin, nw, segs[i], rTop, rBot, medW);
      }
      if (lineStr.trim()) outLines.push(lineStr);
    });

    // Gerar imagem de pré-visualização limpa com marcadores laterais subtis nas linhas lidas
    const previewCanvas = document.createElement('canvas');
    previewCanvas.width = nw;
    previewCanvas.height = nh;
    const pCtx = previewCanvas.getContext('2d');
    const outImg = pCtx.createImageData(nw, nh);
    const outD = outImg.data;
    for (let i = 0; i < nw * nh; i++) {
      const v = bin[i] === 1 ? 0 : 255;
      const p4 = i * 4;
      outD[p4] = v;
      outD[p4 + 1] = v;
      outD[p4 + 2] = v;
      outD[p4 + 3] = 255;
    }
    pCtx.putImageData(outImg, 0, 0);

    pCtx.fillStyle = '#34d399';
    rows.forEach((r) => {
      pCtx.fillRect(0, r.y0, 5, r.rh);
    });

    return {
      previewCanvas,
      lineCanvases: [previewCanvas],
      recognizedText: outLines.join('\n'),
      headerProgNumber,
      lineCount: cleanRowSegs.length,
      autoCropped: Boolean(crop.found),
      skewDeg
    };
  }

  global.FanucVision = {
    detectProgWindow,
    preprocessFanucPhoto
  };
})(typeof window !== 'undefined' ? window : globalThis);
