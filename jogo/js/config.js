/* =====================================================================
   CONFIG — todos os números e coordenadas do jogo num só sítio.
   Coordenadas em percentagem (0-100) da imagem de fundo.
   ===================================================================== */

export const CONFIG = {

  // ---- zonas interactivas / pontos de interesse -------------------------
  zonas: {
    // As arcas das minis estão POR BAIXO DA BANCA INTERIOR (lado do empregado)
    arca:   { x1: 11.8, y1: 65.1, x2: 29, y2: 78.2, ponto: { x: 20.4, y: 71.6 } },
    // Mesas 9 + 10 juntas = mesa de Sueca
    sueca:  { x1: 57, y1: 53, x2: 77, y2: 64, ponto: { x: 66.5, y: 60.5 } }
  },

  // ---- obstáculos (o Vitó e os clientes não atravessam) ------------------
  // rectângulos em %: {x1,y1,x2,y2}
  obstaculos: [
    // balcão em L, com uma ABERTURA de passagem (vão) em x 38-46 / y 74-84
    { x1: 29.5, y1: 19, x2: 46.5, y2: 68, nome: "balcao-vertical" },
    { x1: 0,    y1: 74, x2: 34,   y2: 84, nome: "balcao-horizontal" },
    { x1: 46,   y1: 74, x2: 47.5, y2: 84, nome: "balcao-ponta" },
    { x1: 0,    y1: 0,  x2: 31,   y2: 17, nome: "stock" },      // caixas de minis
    { x1: 66,   y1: 0,  x2: 82,   y2: 16, nome: "tabaco" },     // máquina de tabaco
    { x1: 30,   y1: 0,  x2: 50,   y2: 4,  nome: "parede-topo" }
  ],

  // ---- pontos de entrada/saída de clientes ------------------------------
  entradas: [
    { x: 44, y: 9 },    // porta do WC
    { x: 50, y: 93 }    // entrada da sala (fundo)
  ],

  // ---- mesas de bar (x,y = centro da mesa; sentar = onde fica o cliente) --
  mesasBar: [
    { n: 1, x: 61, y: 29 }, { n: 2, x: 72, y: 29 },
    { n: 3, x: 83, y: 29 }, { n: 4, x: 94, y: 29 },
    { n: 5, x: 61, y: 44 }, { n: 6, x: 72, y: 44 },
    { n: 7, x: 83, y: 44 }, { n: 8, x: 94, y: 44 },
    { n: 11, x: 83, y: 58 }, { n: 12, x: 94, y: 58 },
    { n: 13, x: 61, y: 73 }, { n: 14, x: 72, y: 73 },
    { n: 15, x: 83, y: 73 }, { n: 16, x: 94, y: 73 },
    { n: 17, x: 62, y: 90 }, { n: 18, x: 74, y: 90 }
  ],

  // ---- mesa de Sueca: 4 lugares (equipas cruzadas) ----------------------
  // equivalência com a vista ampliada (assets/mesa.jpg)
  // x,y = posição na VISTA DA MESA (assets/mesa.jpg)
  // chao = posição na SALA (assets/fundo.jpg), à volta das mesas 9 e 10
  lugaresSueca: [
    { lugar: "vito", nome: "Vitó",     equipa: 0, x: 32, y: 82, chao: { x: 62, y: 62 } },
    { lugar: "n9",   nome: "Coragem",  equipa: 1, x: 30, y: 15, chao: { x: 63, y: 57 }, pedeMinis: false },
    { lugar: "n10",  nome: "Carlos",   equipa: 0, x: 66, y: 15, chao: { x: 72, y: 57 } },
    { lugar: "s10",  nome: "Pac",      equipa: 1, x: 66, y: 84, chao: { x: 71, y: 62.5 } }
  ],


  // ---- personagens (assets/personagens/cliente-N.png) -------------------
  // 3 sentados na Sueca + os restantes como clientes de bar
  suecaNPCs: { n9: 9, n10: 1, s10: 7 },
  clientesNPCs: [2, 3, 4, 5, 6, 8],

  // ---- personagem principal -------------------------------------------
  empregado: {
    maxMinis: 6,
    velocidade: 34,          // % do fundo por segundo
    intervaloFrame: 105,     // ms por frame de caminhada
    cooldownArca: 320,       // ms entre minis carregadas
    altura: 13.5             // altura em % do fundo
  },

  // ---- minis e calor ---------------------------------------------------
  mini: {
    // limites (segundos desde que saiu da arca) para cada estado de frescura
    estados: [
      { estado: 1, ate: 8 },     // muito fresca
      { estado: 2, ate: 16 },    // fresca
      { estado: 3, ate: 24 },    // morna
      { estado: 4, ate: 999 }    // quente (recusada)
    ],
  },

  // ---- clientes --------------------------------------------------------
  cliente: {
    altura: 12.5,
    pacienciaInicial: 26,    // segundos
    intervaloChegada: 5.5,   // segundos entre chegadas
    maxSimultaneos: 6,
    tempoServico: 0.7        // segundos parado a servir
  },

  // ---- mesa de Sueca / paciência --------------------------------------
  sueca: {
    atrasoBot: 1100,         // ms que cada bot leva a jogar
    pacienciaJogada: 22,     // segundos que tens para jogar a tua carta
    pausaVaza: 2,            // segundos com as 4 cartas na mesa depois de cada vaza
    pacienciaMesa: 45,       // paciência dos companheiros de mesa (minis)
    intervaloMesa: [22, 34], // segundos entre pedidos deles
    penalizacao: 3           // pontos perdidos por jogada/atraso
  },

  // ---- pontuação -------------------------------------------------------
  pontos: {
    miniServida: 10,
    bonusRapido: 5,          // servida em menos de 5 s
    rapidoAbaixoDe: 5,
    clientePerdido: -15,
    maxDesastres: 3
  }
};
