/* =====================================================================
   SUEÇA — motor de regras (módulo ES puro, sem DOM)
   =====================================================================
   Extraído de jogo/index.html (jogo single-file). As regras e a IA
   heurística (aiChoose) são exactamente as do ficheiro original; o que
   saiu foi o DOM, o agendador (setInterval/setTimeout) e a renderização.

   Princípio: o motor não decide o ritmo. Não há atrasos, animações nem
   callbacks. Cada método faz o seu trabalho e devolve o que aconteceu;
   é quem chama que espera (ou não) entre jogadas.

     original                              aqui
     ----------------------------------    -------------------------------
     playCard() + schedule(1250, resolve)  jogarCarta() -> phase 'trickComplete'
     resolveTrick() + clearTrick()         resolverVaza()
     maybeRunAI() + setTimeout             escolherJogadaIA() + jogarCarta()
     render()                              estado()

   ---------------------------------------------------------------------
   MODELO DE CARTAS (igual ao original)
   Força (forte -> fraca): A, 7, K, J, Q, 6, 5, 4, 3, 2
   Pontos:                 11,10, 4, 3, 2, 0, 0, 0, 0, 0
   Baralho de 40 cartas (sem 8, 9, 10). Total de pontos: 120.
   ---------------------------------------------------------------------
   API PÚBLICA
   -----------
   criarSueca(opcoes) -> motor        (distribui logo a primeira partida)

     opcoes.dealer         0..3, distribuidor inicial (omissão 2 = Norte)
     opcoes.rng            () => [0,1)  (omissão Math.random) — para testes
     opcoes.primeiroJogador 0..3, quem abre a 1.ª vaza (omissão 0 = Sul)

   motor.estado()                   cópia do estado (nunca referências vivas)
   motor.novaPartida({ rodar })     baralha e distribui outra vez
   motor.phase()                    'idle' | 'play' | 'trickComplete' | 'over'
   motor.quemJoga()                 índice 0..3, ou null (vaza a fechar / fim)
   motor.cartasLegais(jogador?)     cartas jogáveis (omissão: quem joga)
   motor.jogarCarta(jogador, carta) carta = objecto do baralho ou id ("SA")
   motor.resolverVaza()             fecha a vaza de 4 cartas e soma os pontos
   motor.escolherJogadaIA(jogador)  carta que a IA jogaria (não joga)

   Ciclo de jogo:
     while (motor.phase() !== 'over') {
       if (motor.phase() === 'trickComplete') { motor.resolverVaza(); continue; }
       const p = motor.quemJoga();
       const carta = p === 0 ? ... : motor.escolherJogadaIA(p);
       motor.jogarCarta(p, carta);
     }

   COMPATIBILIDADE (drop-in de js/sueca_fallback.js)
   ------------------------------------------------
   O projecto já tinha um módulo de recurso com outra superfície, consumida
   por js/jogo.js. Está aqui replicada, para que a troca seja só o import:

     motor.iniciar()          = novaPartida()
     motor.jogar(j, carta)    devolve true/false e fecha a vaza na 4.ª carta
     motor.legal(j)           regra pura (não olha a turnos) — para a UI
     motor.aiEscolher(j)      escolha da IA para o jogador indicado
     motor.mao(j)             cópia da mão
     motor.equipa(j)          teamOf(j)
     motor.estado()           traz também turno, vaza [{j, carta}], maos,
                              trunfo, cartaVirada, viradaJogada, vazas,
                              terminou e ultimaVaza
   ===================================================================== */

/* =====================================================================
   1. MODELO DE CARTAS
   ===================================================================== */

export const SUITS = Object.freeze([
  Object.freeze({ key: "S", glyph: "\u2660", red: false, name: "Espadas" }),
  Object.freeze({ key: "H", glyph: "\u2665", red: true,  name: "Copas" }),
  Object.freeze({ key: "D", glyph: "\u2666", red: true,  name: "Ouros" }),
  Object.freeze({ key: "C", glyph: "\u2663", red: false, name: "Paus" })
]);

// strength 0 = mais forte (só se compara dentro do mesmo naipe)
export const RANKS = Object.freeze([
  Object.freeze({ r: "A", points: 11, strength: 0 }),
  Object.freeze({ r: "7", points: 10, strength: 1 }),
  Object.freeze({ r: "K", points: 4,  strength: 2 }),
  Object.freeze({ r: "J", points: 3,  strength: 3 }),
  Object.freeze({ r: "Q", points: 2,  strength: 4 }),
  Object.freeze({ r: "6", points: 0,  strength: 5 }),
  Object.freeze({ r: "5", points: 0,  strength: 6 }),
  Object.freeze({ r: "4", points: 0,  strength: 7 }),
  Object.freeze({ r: "3", points: 0,  strength: 8 }),
  Object.freeze({ r: "2", points: 0,  strength: 9 })
]);

export const SEAT_NAMES = Object.freeze(["Sul", "Oeste", "Norte", "Este"]);
export const TEAM_NAMES = Object.freeze(["Nós (Sul/Norte)", "Eles (Este/Oeste)"]);
export const PONTOS_TOTAIS = 120;

// 0 = Sul/Norte, 1 = Oeste/Este
export function teamOf(player) { return player % 2; }
export function partnerOf(player) { return (player + 2) % 4; }
export function nextPlayer(player) { return (player + 1) % 4; } // sentido horário na mesa

export function suitName(key) {
  for (let i = 0; i < SUITS.length; i++) { if (SUITS[i].key === key) { return SUITS[i].name; } }
  return "";
}
export function suitGlyph(key) {
  for (let i = 0; i < SUITS.length; i++) { if (SUITS[i].key === key) { return SUITS[i].glyph; } }
  return "";
}

function makeDeck() {
  const deck = [];
  SUITS.forEach(function (suit) {
    RANKS.forEach(function (rank) {
      // cartas congeladas: o consumidor não pode corromper o estado por acidente
      deck.push(Object.freeze({
        suit: suit.key,
        glyph: suit.glyph,
        red: suit.red,
        rank: rank.r,
        points: rank.points,
        strength: rank.strength,
        id: suit.key + rank.r
      }));
    });
  });
  return deck;
}

// Fisher-Yates com gerador injectável (nos testes usa-se um LCG semeado).
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
  }
  return arr;
}

/* =====================================================================
   2. MOTOR
   ===================================================================== */

export function criarSueca(opcoes) {
  opcoes = opcoes || {};
  const rng = (typeof opcoes.rng === "function") ? opcoes.rng : Math.random;
  const primeiroJogador = (opcoes.primeiroJogador == null) ? 0 : (opcoes.primeiroJogador % 4);

  const S = {
    hands: [[], [], [], []],
    trick: [],            // [{ p: jogador, card: carta }]
    trumpSuit: null,
    trumpCard: null,      // carta virada (pertence ao distribuidor)
    trumpPlayed: false,   // a carta virada já saiu da mesa
    dealer: (opcoes.dealer == null) ? 2 : (opcoes.dealer % 4),
    leader: primeiroJogador,
    turn: primeiroJogador,
    points: [0, 0],
    vazas: 0,             // vazas fechadas (compat: estado().vazas)
    lastTrick: null,      // { winner, team, points, cards }
    over: false,
    winner: null,         // equipa vencedora, null se empate
    bandeira: false,      // alguém fez os 120
    started: false
  };

  /* -------------------------------------------------------------------
     3. DISTRIBUIÇÃO
     ------------------------------------------------------------------- */
  function novaPartida(opts) {
    opts = opts || {};
    if (opts.rodar) { S.dealer = nextPlayer(S.dealer); }

    const deck = shuffle(makeDeck(), rng);

    S.hands = [[], [], [], []];
    S.trick = [];
    S.points = [0, 0];
    S.vazas = 0;
    S.trumpSuit = null;
    S.trumpCard = null;
    S.trumpPlayed = false;
    S.lastTrick = null;
    S.over = false;
    S.winner = null;
    S.bandeira = false;
    S.started = true;

    // Rodadas de 4 cartas, começando à esquerda do distribuidor e
    // terminando nele — a última carta é a que fica virada (trunfo).
    const order = [
      nextPlayer(S.dealer),
      nextPlayer(nextPlayer(S.dealer)),
      nextPlayer(nextPlayer(nextPlayer(S.dealer))),
      S.dealer
    ];

    for (let round = 0; round < 10; round++) {
      for (let k = 0; k < 4; k++) {
        const p = order[k];
        const card = deck.pop();
        S.hands[p].push(card);
        // última carta entregue = ao distribuidor, virada para cima
        if (round === 9 && k === 3) {
          S.trumpCard = card;
          S.trumpSuit = card.suit;
        }
      }
    }

    S.leader = primeiroJogador;
    S.turn = primeiroJogador;
    return estado();
  }

  /* -------------------------------------------------------------------
     4. REGRAS
     ------------------------------------------------------------------- */

  // Regra pura: se há naipe puxado e o jogador tem desse naipe, é obrigado.
  // Não olha a turnos — serve de consulta para a interface.
  function cartasLegaisRegra(jogador) {
    const hand = S.hands[jogador] || [];
    if (!S.trick.length) { return hand.slice(); }
    const led = S.trick[0].card.suit;
    const follow = hand.filter(function (c) { return c.suit === led; });
    return (follow.length ? follow : hand.slice());
  }

  // Versão estrita: só devolve cartas quando é mesmo a vez deste jogador.
  function cartasLegais(jogador) {
    if (jogador == null) { jogador = S.turn; }
    if (!S.started || S.over || jogador !== S.turn || S.trick.length === 4) { return []; }
    return cartasLegaisRegra(jogador);
  }

  // A carta "a" bate a carta "b" nesta vaza?
  // Mesmo naipe: ganha a mais forte. Naipe diferente: só o trunfo ganha.
  // (O original passava também o naipe puxado, mas nunca o usava: a
  //  comparação é sempre contra a melhor carta já jogada.)
  function beats(a, b) {
    if (a.suit === b.suit) { return a.strength < b.strength; }
    if (a.suit === S.trumpSuit && b.suit !== S.trumpSuit) { return true; }
    return false;
  }

  // Quem está a ganhar a vaza neste momento
  function currentWinner() {
    let best = S.trick[0];
    for (let i = 1; i < S.trick.length; i++) {
      if (beats(S.trick[i].card, best.card)) { best = S.trick[i]; }
    }
    return best;
  }

  function trickPoints() {
    return S.trick.reduce(function (sum, t) { return sum + t.card.points; }, 0);
  }

  /* -------------------------------------------------------------------
     5. JOGAR UMA CARTA
     ------------------------------------------------------------------- */

  // Aceita um objecto do baralho ou um id ("SA"). A resolução por id evita
  // que uma carta clonada pelo consumidor deixe de ser reconhecida.
  function normalizarCarta(valor, hand) {
    if (!valor) { return null; }
    if (typeof valor === "string") {
      for (let i = 0; i < hand.length; i++) { if (hand[i].id === valor) { return hand[i]; } }
      return null;
    }
    if (typeof valor === "object" && typeof valor.id === "string") {
      for (let i = 0; i < hand.length; i++) { if (hand[i].id === valor.id) { return hand[i]; } }
      return null;
    }
    return null;
  }

  function jogarCarta(jogador, cartaEntrada) {
    if (S.over) { return { ok: false, erro: "jogo-terminado" }; }
    if (!S.started) { return { ok: false, erro: "jogo-nao-iniciado" }; }
    if (S.trick.length === 4) { return { ok: false, erro: "vaza-completa" }; }
    if (jogador !== S.turn) { return { ok: false, erro: "nao-e-a-vez", turn: S.turn }; }

    const hand = S.hands[jogador];
    const carta = normalizarCarta(cartaEntrada, hand);
    if (!carta) { return { ok: false, erro: "carta-desconhecida" }; }

    const legal = cartasLegais(jogador);
    if (legal.indexOf(carta) === -1) { return { ok: false, erro: "carta-ilegal" }; }

    // retirar da mão
    hand.splice(hand.indexOf(carta), 1);
    S.trick.push({ p: jogador, card: carta });

    // a carta virada deixa de estar "na mesa" assim que é jogada
    if (carta === S.trumpCard) { S.trumpPlayed = true; }

    const vazaCompleta = S.trick.length === 4;
    if (!vazaCompleta) { S.turn = nextPlayer(jogador); }

    return {
      ok: true,
      player: jogador,
      card: carta,
      trickComplete: vazaCompleta,
      nextTurn: vazaCompleta ? null : S.turn,
      legalForNext: vazaCompleta ? [] : cartasLegais(S.turn)
    };
  }

  /* -------------------------------------------------------------------
     6. FECHAR A VAZA
     No original isto eram dois passos com timers (resolveTrick + clearTrick);
     aqui é atómico e devolve tudo o que a interface precisa de animar.
     ------------------------------------------------------------------- */
  function resolverVaza() {
    if (S.over) { return { ok: false, erro: "jogo-terminado" }; }
    if (S.trick.length !== 4) { return { ok: false, erro: "vaza-incompleta", cards: S.trick.length }; }

    const winner = currentWinner();
    const pts = trickPoints();
    const team = teamOf(winner.p);

    S.points[team] += pts;
    S.vazas++;
    S.lastTrick = {
      winner: winner.p,
      team: team,
      points: pts,
      cards: S.trick.slice()
    };

    S.trick = [];
    const empty = S.hands.every(function (h) { return h.length === 0; });

    S.leader = winner.p;
    S.turn = winner.p;

    if (empty) {
      S.over = true;
      const us = S.points[0], them = S.points[1];
      S.winner = (us > them) ? 0 : (them > us) ? 1 : null; // null = empate
      S.bandeira = (us === PONTOS_TOTAIS || them === PONTOS_TOTAIS);
    }

    return {
      ok: true,
      winner: winner.p,
      team: team,
      points: pts,
      trick: {
        winner: S.lastTrick.winner,
        team: S.lastTrick.team,
        points: S.lastTrick.points,
        cards: S.lastTrick.cards.map(function (t) { return { p: t.p, card: t.card }; })
      },
      over: S.over,
      winnerTeam: S.over ? S.winner : null,
      bandeira: S.over ? S.bandeira : false
    };
  }

  /* -------------------------------------------------------------------
     7. INTELIGÊNCIA ARTIFICIAL
     Estratégia simples (transcrita sem alterações do original):
     assistir sempre ao naipe, dar pontos ao parceiro, ganhar com a carta
     mais barata e cortar só quando compensa.
     ------------------------------------------------------------------- */
  function byPoints(a, b) { return a.points - b.points; }
  function lowest(pool) { return pool.slice().sort(byPoints)[0]; }
  function highest(pool) { return pool.slice().sort(byPoints)[pool.length - 1]; }
  function weakestInSuit(pool, suit) {
    // carta mais fraca (menor força) do naipe indicado
    return pool.filter(function (c) { return c.suit === suit; })
               .sort(function (a, b) { return b.strength - a.strength; })[0];
  }

  function aiChoose(player) {
    const legal = cartasLegaisRegra(player);
    const trump = S.trumpSuit;
    const partner = partnerOf(player);

    /* ---------- LIDERAR A VAZA ---------- */
    if (!S.trick.length) {
      const nonTrump = legal.filter(function (c) { return c.suit !== trump; });

      // 1) Ás de um naipe lateral é uma abertura segura
      const ace = nonTrump.filter(function (c) { return c.rank === "A"; })[0];
      if (ace) { return ace; }

      // 2) Sete de naipe lateral (10 pontos) também vale a pena
      const seven = nonTrump.filter(function (c) { return c.rank === "7"; })[0];
      if (seven) { return seven; }

      // 3) senão, sair com carta baixa do naipe onde tenho menos cartas
      const pool = nonTrump.length ? nonTrump : legal;
      const bySuit = {};
      pool.forEach(function (c) { (bySuit[c.suit] = bySuit[c.suit] || []).push(c); });
      const shortest = Object.keys(bySuit)
        .sort(function (a, b) { return bySuit[a].length - bySuit[b].length; })[0];
      return weakestInSuit(bySuit[shortest], shortest) || lowest(pool);
    }

    /* ---------- RESPONDER À VAZA ---------- */
    const led = S.trick[0].card.suit;
    const winner = currentWinner();
    const partnerWins = winner.p === partner;
    const pts = trickPoints();

    // 1) PARCEIRO ESTÁ A GANHAR → dar pontos sem o passar à frente
    if (partnerWins) {
      const safe = legal.filter(function (c) { return !beats(c, winner.card); });
      if (safe.length) {
        // dar a carta de mais pontos que não ultrapasse o parceiro
        return highest(safe);
      }
      // só tenho cartas que passam o parceiro: jogar a mais fraca
      return lowest(legal);
    }

    // 2) ADVERSÁRIO ESTÁ A GANHAR → tentar ganhar o mais barato possível
    const winners = legal.filter(function (c) { return beats(c, winner.card); });
    if (winners.length) {
      const nonTrumpWinners = winners.filter(function (c) { return c.suit !== trump; });
      if (nonTrumpWinners.length) {
        // ganhar com a carta mais barata dentro do naipe puxado
        return lowest(nonTrumpWinners);
      }
      // só consigo cortar com trunfo: cortar se a vaza valer a pena
      if (pts >= 5 || S.hands[player].length <= 3) {
        return lowest(winners);
      }
    }

    // 3) NÃO CONSIGO GANHAR → largar a carta de menos valor, evitando trunfos
    const junk = legal.filter(function (c) { return c.suit !== trump; });
    const discard = junk.length ? junk : legal;
    return lowest(discard);
  }

  // Devolve a carta que a IA jogaria; NÃO a joga (quem chama decide quando).
  function escolherJogadaIA(jogador) {
    if (jogador == null) { jogador = S.turn; }
    if (S.over || !S.started || S.trick.length === 4 || jogador !== S.turn) { return null; }
    if (!S.hands[jogador] || !S.hands[jogador].length) { return null; }
    const carta = aiChoose(jogador);
    return carta || null;
  }

  /* -------------------------------------------------------------------
     8. LEITURA DO ESTADO
     Devolve sempre cópias — o consumidor pode guardar/animar à vontade.
     ------------------------------------------------------------------- */
  function phase() {
    if (!S.started) { return "idle"; }
    if (S.over) { return "over"; }
    if (S.trick.length === 4) { return "trickComplete"; }
    return "play";
  }

  function quemJoga() {
    const f = phase();
    if (f === "over" || f === "trickComplete" || f === "idle") { return null; }
    return S.turn;
  }

  function estado() {
    const f = phase();
    const trick = S.trick.map(function (t) { return { p: t.p, card: t.card }; });
    const maos = [S.hands[0].slice(), S.hands[1].slice(), S.hands[2].slice(), S.hands[3].slice()];
    const ultima = S.lastTrick ? {
      winner: S.lastTrick.winner,
      team: S.lastTrick.team,
      points: S.lastTrick.points,
      cards: S.lastTrick.cards.map(function (t) { return { p: t.p, card: t.card }; })
    } : null;

    return {
      /* ---------------- API principal ---------------- */
      phase: f,
      started: S.started,
      turn: (f === "play") ? S.turn : null,
      leader: S.leader,
      dealer: S.dealer,
      hands: maos,
      handCounts: [S.hands[0].length, S.hands[1].length, S.hands[2].length, S.hands[3].length],
      trick: trick,
      ledSuit: S.trick.length ? S.trick[0].card.suit : null,
      currentWinner: S.trick.length ? currentWinner().p : null,
      trickPoints: trickPoints(),
      trumpSuit: S.trumpSuit,
      trumpCard: S.trumpCard,
      trumpPlayed: S.trumpPlayed,
      points: [S.points[0], S.points[1]],
      pointsTotal: S.points[0] + S.points[1],
      lastTrick: ultima,
      over: S.over,
      winner: S.over ? S.winner : null,     // equipa vencedora | null (empate)
      bandeira: S.over ? S.bandeira : false,
      legal: cartasLegais(S.turn),         // [] fora da fase 'play'

      /* ------------- compatibilidade com sueca_fallback.js -------------
         Mesmos nomes e formas que o módulo de recurso já usava em
         js/jogo.js, para que trocar o import não obrigue a mexer no jogo. */
      turno: S.turn,                       // sempre numérico (turn fica null sem jogada)
      maos: maos.map(function (m) { return m.slice(); }),
      vaza: trick.map(function (t) { return { j: t.p, carta: t.card }; }),
      trunfo: S.trumpSuit,
      cartaVirada: S.trumpCard,
      viradaJogada: S.trumpPlayed,
      pontos: [S.points[0], S.points[1]],
      vazas: S.vazas,
      terminou: S.over,
      ultimaVaza: ultima ? {
        vencedor: ultima.winner,
        pontos: ultima.points,
        cartas: ultima.cards.map(function (t) { return { j: t.p, carta: t.card }; })
      } : null
    };
  }

  /* -------------------------------------------------------------------
     9. CAMADA DE COMPATIBILIDADE (sueca_fallback.js)
     js/jogo.js já consome esta superfície: jogar() devolve booleano e
     fecha a vaza sozinho, legal() é só consulta de regra e o estado traz
     os nomes portugueses (turno, vaza, maos, ...). Assim o import de
     jogo.js passa de "./sueca_fallback.js" para "./sueca.js" sem mais
     alterações.
     ------------------------------------------------------------------- */

  // Igual ao fallback: devolve true/false e resolve a vaza na 4.ª carta.
  function jogar(jogador, carta) {
    const r = jogarCarta(jogador, carta);
    if (!r.ok) { return false; }
    if (r.trickComplete) { resolverVaza(); }
    return true;
  }

  // Igual ao fallback: escolhe para o jogador indicado, sem exigir que
  // seja a vez dele (o original também não exigia).
  function aiEscolher(jogador) {
    if (jogador == null) { jogador = S.turn; }
    if (S.over || !S.started || S.trick.length === 4) { return null; }
    if (!S.hands[jogador] || !S.hands[jogador].length) { return null; }
    return aiChoose(jogador) || null;
  }

  // Distribui já a primeira partida (o original também arranca sozinho).
  novaPartida();

  return {
    /* ---------------- API principal ---------------- */
    estado: estado,
    fase: phase,
    phase: phase,
    novaPartida: novaPartida,
    quemJoga: quemJoga,
    cartasLegais: cartasLegais,
    jogarCarta: jogarCarta,
    resolverVaza: resolverVaza,
    escolherJogadaIA: escolherJogadaIA,

    /* ------ compatibilidade drop-in com js/sueca_fallback.js ------ */
    iniciar: novaPartida,
    jogar: jogar,
    legal: cartasLegaisRegra,
    aiEscolher: aiEscolher,
    equipa: teamOf,
    mao: function (jogador) { return S.hands[jogador].slice(); }
  };
}

export default criarSueca;

/* =====================================================================
   NOTAS DE PORTE
   =====================================================================
   Regras e IA: transcrição directa. Não foram "melhoradas".

   Diferenças (todas mecânicas, nenhuma de regras):

   1) currentWinner() no original era um for com "best" e return no fim;
      aqui é idêntico (mesma ordem de comparação, mesmo vencedor). A regra
      continua a ser: a primeira carta da vaza é a referência e só é
      batida por força no mesmo naipe ou por trunfo.

   2) beats(a, b, ledSuit): o terceiro parâmetro do original nunca era
      usado (o naipe puxado está sempre em trick[0]). Foi removido para
      não sugerir uma dependência que não existe. A decisão é a mesma.

   3) normalizarCarta(): o original comparava cartas por identidade de
      objecto. Como a API é pública, aceita também o id ("SA"), para que
      uma carta clonada pelo consumidor não seja rejeitada. Não altera
      nenhuma regra: a carta devolvida é sempre a da mão.

   4) S.busy + setInterval/setTimeout + schedule(): removidos. O bloqueio
      durante a animação passou a ser implícito na fase ('trickComplete')
      e o consumidor chama resolverVaza() quando quiser.

   5) startGame() do original fazia render()/setStatus() e mexia no DOM;
      aqui novaPartida() devolve o estado e mais nada.

   6) O distribuidor já não roda em startGame(); passa a ser
      novaPartida({ rodar: true }), decidido por quem chama.

   7) Acrescentada a camada de compatibilidade com js/sueca_fallback.js
      (iniciar/jogar/legal/aiEscolher/mao/equipa e as chaves portuguesas
      do estado). Não é regra nova: é a mesma superfície que js/jogo.js
      já consumia, para o trocar sem tocar no jogo.

   BUGS ENCONTRADOS: nenhum erro de regras (ver relatório do teste). As
   duas fragilidades reais estavam na fronteira com o consumidor e foram
   tratadas: comparação de cartas por identidade (ponto 3) e o
   acoplamento a timers (ponto 4).
   ===================================================================== */
