/*!
 * mesa.js — Painel da mesa de Sueca (vista ampliada das mesas 9+10)
 * ------------------------------------------------------------------
 * Módulo de DOM independente. NÃO tem regras de Sueca: só desenha o
 * estado que recebe e avisa quando o utilizador clica numa carta.
 *
 * API pública:
 *   criarMesa(raiz, opcoes) -> { atualizar(estado), destruir() }
 *
 * Exemplo mínimo:
 *   const mesa = criarMesa(document.querySelector('#mesa'), {
 *     aoJogarCarta(carta) { motor.jogar(carta); },
 *     aoFechar()          { painel.classList.remove('aberto'); }
 *   });
 *   mesa.atualizar(estado);
 *
 * Ver docs/MESA.md para o contrato completo do estado.
 * Sem dependências, sem imagens externas, sem rede.
 */
(function (global) {
  'use strict';

  /* ============================================================
     Constantes do baralho e da geometria da mesa
     ============================================================ */

  /** Naipes: símbolo + nome em pt-PT + cor da tinta. */
  const NAIPES = {
    S: { nome: 'Espadas', simbolo: '\u2660', cor: 'preto' },
    H: { nome: 'Copas',   simbolo: '\u2665', cor: 'vermelho' },
    D: { nome: 'Ouros',   simbolo: '\u2666', cor: 'vermelho' },
    C: { nome: 'Paus',    simbolo: '\u2663', cor: 'preto' }
  };

  /** Nomes por extenso das cartas (baralho de 40, sem 8/9/10). */
  const RANKS = {
    A: '\u00c1s', K: 'Rei', J: 'Valete', Q: 'Dama',
    7: 'Sete', 6: 'Seis', 5: 'Cinco', 4: 'Quatro', 3: 'Tr\u00eas', 2: 'Dois'
  };

  /**
   * Lugares (índices fixos, no sentido dos ponteiros do relógio):
   *   0 = baixo-esquerda (TU)   1 = cima-esquerda
   *   3 = baixo-direita         2 = cima-direita
   * Parceiros: 0+2 e 1+3 (em diagonal), como na Sueca.
   *
   * `placa` e `carta` são percentagens do painel, medidas sobre
   * assets/mesa.jpg (1400x1050). As cadeiras de origem estão em
   * (30,15) (66,15) (32,82) (66,84); o lugar vazio é o do Vitó (32,82).
   */
  const LUGARES = [
    { nome: 'Sudoeste', placa: [32, 82], carta: [31, 61], rotacao: 0   },
    { nome: 'Noroeste', placa: [30, 15], carta: [32, 37], rotacao: 180 },
    { nome: 'Nordeste', placa: [66, 15], carta: [69, 37], rotacao: 180 },
    { nome: 'Sudeste',  placa: [66, 84], carta: [67, 59], rotacao: 0   }
  ];

  const TOTAL_LUGARES = LUGARES.length;
  const LUGAR_DA_MAO = 0; // o teu lugar

  /* ============================================================
     Utilitários
     ============================================================ */

  function criar(tag, classe, texto) {
    const no = document.createElement(tag);
    if (classe) no.className = classe;
    if (texto !== undefined && texto !== null) no.textContent = texto;
    return no;
  }

  function tem(obj, chave) {
    return Object.prototype.hasOwnProperty.call(obj, chave);
  }

  function naipeValido(suit) {
    return typeof suit === 'string' && tem(NAIPES, suit);
  }

  function rankValido(rank) {
    return typeof rank === 'string' && tem(RANKS, rank);
  }

  function cartaValida(carta) {
    return !!carta && typeof carta === 'object' &&
      naipeValido(carta.suit) && rankValido(carta.rank);
  }

  /** "7 de Copas" — usado nos aria-label. */
  function nomeCarta(carta) {
    return RANKS[carta.rank] + ' de ' + NAIPES[carta.suit].nome;
  }

  /** Iniciais para o avatar (até 2 letras). */
  function iniciais(nome) {
    const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return '?';
    const primeira = partes[0].charAt(0);
    const ultima = partes.length > 1 ? partes[partes.length - 1].charAt(0) : '';
    return (primeira + ultima).toUpperCase();
  }

  function numeroOu(valor, alternativa) {
    return typeof valor === 'number' && isFinite(valor) ? valor : alternativa;
  }

  /* ============================================================
     Estado normalizado (tudo o que o desenho precisa)
     ============================================================ */

  function estadoVazio() {
    return {
      jogadores: [],
      trick: [],
      ultima: null,
      trunfo: null,
      pontos: [0, 0],
      turno: null,
      tuaVez: false,
      mao: [],
      podeJogar: null
    };
  }

  /**
   * Aceita qualquer coisa parecida com o contrato e devolve um estado
   * seguro: listas cortadas a 4, cartas inválidas descartadas, etc.
   */
  function normalizar(bruto) {
    const e = estadoVazio();
    if (!bruto || typeof bruto !== 'object') return e;

    if (Array.isArray(bruto.jogadores)) {
      e.jogadores = bruto.jogadores.slice(0, TOTAL_LUGARES).map(function (j) {
        if (!j || typeof j !== 'object') return null;
        return {
          nome: typeof j.nome === 'string' ? j.nome : String(j.nome == null ? '' : j.nome),
          equipa: j.equipa,
          sentado: j.sentado !== false // por omissão considera-se sentado
        };
      });
    }

    if (Array.isArray(bruto.trick)) {
      e.trick = bruto.trick.filter(function (t) {
        const lugar = t ? Number(t.lugar) : NaN;
        return !!t && typeof t === 'object' &&
          Number.isInteger(lugar) && lugar >= 0 && lugar < TOTAL_LUGARES &&
          cartaValida(t.carta);
      }).map(function (t) {
        return { lugar: Number(t.lugar), carta: t.carta };
      });
    }

    if (Array.isArray(bruto.ultima)) {
      const cartas = bruto.ultima.filter(function (t) {
        const lugar = t ? Number(t.lugar) : NaN;
        return !!t && typeof t === 'object' &&
          Number.isInteger(lugar) && lugar >= 0 && lugar < TOTAL_LUGARES &&
          cartaValida(t.carta);
      }).map(function (t) {
        return { lugar: Number(t.lugar), carta: t.carta };
      });
      if (cartas.length) e.ultima = cartas;
    }

    if (bruto.trunfo && naipeValido(bruto.trunfo.suit) && rankValido(bruto.trunfo.rank)) {
      e.trunfo = { suit: bruto.trunfo.suit, rank: bruto.trunfo.rank };
    }

    if (Array.isArray(bruto.pontos) && bruto.pontos.length >= 2) {
      e.pontos = [numeroOu(bruto.pontos[0], 0), numeroOu(bruto.pontos[1], 0)];
    }

    e.turno = Number.isInteger(Number(bruto.turno)) && bruto.turno !== null && bruto.turno !== '' &&
      Number(bruto.turno) >= 0 && Number(bruto.turno) < TOTAL_LUGARES
      ? Number(bruto.turno) : null;

    e.tuaVez = bruto.tuaVez === true;

    if (Array.isArray(bruto.mao)) {
      e.mao = bruto.mao.filter(cartaValida);
    }

    e.podeJogar = typeof bruto.podeJogar === 'function' ? bruto.podeJogar : null;

    return e;
  }

  /**
   * Equipas: aceita `equipa` numérica (0/1) ou uma etiqueta de texto
   * ("Nós", "Eles"...). Devolve os nomes por ordem de aparecimento e o
   * índice de equipa de cada lugar (usado para casar com `pontos`).
   */
  function equipasDe(jogadores) {
    const indicePorChave = new Map();
    const nomes = [];
    const porJogador = [];

    jogadores.forEach(function (jogador, i) {
      const equipa = jogador ? jogador.equipa : undefined;
      let chave = null;
      let nome = null;

      if (equipa === 0 || equipa === 1) {
        chave = 'n:' + equipa;
        nome = equipa === 0 ? 'Nós' : 'Eles';
      } else if (typeof equipa === 'string' && equipa.trim()) {
        chave = 's:' + equipa.trim();
        nome = equipa.trim();
      }

      if (chave === null) {
        porJogador[i] = null;
        return;
      }
      if (!indicePorChave.has(chave)) {
        indicePorChave.set(chave, nomes.length);
        nomes.push(nome);
      }
      porJogador[i] = { indice: indicePorChave.get(chave), nome: nome };
    });

    return { nomes: nomes, porJogador: porJogador };
  }

  /* ============================================================
     Peças de DOM reutilizadas
     ============================================================ */

  /** Carta virada para cima (face). */
  function criarCartaFace(carta) {
    const naipe = NAIPES[carta.suit];
    const caixa = criar('span', 'carta carta--face');
    caixa.dataset.naipe = carta.suit;
    caixa.dataset.cor = naipe.cor;
    caixa.setAttribute('aria-hidden', 'true');

    const cantoSup = criar('span', 'carta__canto carta__canto--sup');
    cantoSup.append(criar('b', null, carta.rank), criar('i', null, naipe.simbolo));

    const centro = criar('span', 'carta__centro',
      (carta.rank === 'A' || carta.rank === 'K' || carta.rank === 'J' || carta.rank === 'Q')
        ? carta.rank
        : naipe.simbolo);

    const cantoInf = criar('span', 'carta__canto carta__canto--inf');
    cantoInf.append(criar('b', null, carta.rank), criar('i', null, naipe.simbolo));

    caixa.append(cantoSup, centro, cantoInf);
    return caixa;
  }

  /** Carta virada para baixo (verso). */
  function criarCartaVerso() {
    const caixa = criar('span', 'carta carta--verso');
    caixa.setAttribute('aria-hidden', 'true');
    return caixa;
  }

  /* ============================================================
     API
     ============================================================ */

  /**
   * @param {HTMLElement} raiz  elemento que vai receber o painel
   * @param {object} [opcoes]
   * @param {(carta:object)=>void} [opcoes.aoJogarCarta] clique numa carta jogável
   * @param {()=>void} [opcoes.aoFechar] botão fechar / tecla Escape
   * @param {boolean} [opcoes.cartasOrientadas=true] rodar as cartas dos lugares de cima
   */
  function criarMesa(raiz, opcoes) {
    if (!raiz || raiz.nodeType !== 1) {
      throw new TypeError('criarMesa(raiz, opcoes): \u00e9 preciso um elemento do DOM como raiz.');
    }
    const opc = opcoes || {};

    let destruido = false;
    let estado = estadoVazio();
    let estadoAnterior = estadoVazio();
    let assinaturaMao = null;
    let bloqueadoAte = 0;
    const chaveCartaNaMesa = ['', '', '', ''];

    /* ---------- estrutura ---------- */

    const painel = criar('div', 'mesa');
    painel.setAttribute('role', 'region');
    painel.setAttribute('aria-label', 'Mesa de Sueca');
    painel.setAttribute('tabindex', '-1');
    if (opc.cartasOrientadas === false) painel.classList.add('mesa--cartas-direitas');

    // -- placar das duas equipas
    const equipas = [0, 1].map(function (indice) {
      const caixa = criar('div', 'equipa');
      caixa.dataset.equipa = String(indice);
      const marca = criar('span', 'equipa__marca');
      marca.setAttribute('aria-hidden', 'true');
      const texto = criar('span', 'equipa__texto');
      const nome = criar('span', 'equipa__nome', (indice === 0 ? 'Nós' : 'Eles'));
      const pontos = criar('span', 'equipa__pontos', '0');
      texto.append(nome, pontos);
      caixa.append(marca, texto);
      painel.append(caixa);
      return { raiz: caixa, nome: nome, pontos: pontos };
    });

    // -- trunfo (centro da mesa)
    const trunfo = criar('div', 'trunfo');
    trunfo.setAttribute('aria-label', 'Trunfo');
    const trunfoPilha = criar('div', 'trunfo__pilha');
    const trunfoVerso = criarCartaVerso();
    trunfoVerso.classList.add('trunfo__verso');
    const trunfoNaipe = criar('span', 'trunfo__naipe', '?');
    trunfoNaipe.setAttribute('aria-hidden', 'true');
    trunfoPilha.append(trunfoVerso, trunfoNaipe);
    const trunfoLegenda = criar('span', 'trunfo__legenda');
    const trunfoRotulo = criar('span', 'trunfo__rotulo', 'TRUNFO');
    const trunfoNome = criar('span', 'trunfo__naipe-nome');
    trunfoLegenda.append(trunfoRotulo, trunfoNome);
    trunfo.append(trunfoPilha, trunfoLegenda);
    painel.append(trunfo);

    // -- faixa "A TUA VEZ"
    const faixa = criar('div', 'mesa__faixa');
    faixa.hidden = true;
    faixa.append(
      criar('strong', 'mesa__faixa-titulo', 'A TUA VEZ'),
      criar('span', 'mesa__faixa-sub', 'joga uma carta')
    );
    painel.append(faixa);

    // -- quatro lugares (placa por cima da cadeira)
    const lugares = LUGARES.map(function (geo, indice) {
      const lugar = criar('div', 'lugar');
      lugar.dataset.lugar = String(indice);
      lugar.style.left = geo.placa[0] + '%';
      lugar.style.top = geo.placa[1] + '%';

      const placa = criar('div', 'lugar__placa');
      const avatar = criar('span', 'lugar__avatar', '?');
      avatar.setAttribute('aria-hidden', 'true');

      const bloco = criar('span', 'lugar__texto');
      const nome = criar('span', 'lugar__nome', 'Lugar livre');
      const equipa = criar('span', 'lugar__equipa', '');
      equipa.hidden = true;          // 'Nós'/'Eles' só na pontuação, no topo
      bloco.append(nome, equipa);

      placa.append(avatar, bloco);
      const estado = criar('span', 'lugar__estado', 'de p\u00e9');
      estado.hidden = true;
      placa.append(estado);
      if (indice === LUGAR_DA_MAO) placa.append(criar('span', 'lugar__eu', 'tu'));

      lugar.append(placa);
      painel.append(lugar);

      return { raiz: lugar, placa: placa, avatar: avatar, nome: nome, equipa: equipa, estado: estado, geo: geo };
    });

    // -- cartas jogadas sobre a mesa (uma por lugar)
    const slots = LUGARES.map(function (geo, indice) {
      const slot = criar('div', 'cartaMesa');
      slot.dataset.lugar = String(indice);
      slot.style.left = geo.carta[0] + '%';
      slot.style.top = geo.carta[1] + '%';
      slot.setAttribute('role', 'img');
      slot.hidden = true;
      painel.append(slot);
      return slot;
    });

    // -- a tua mão (leque no canto inferior esquerdo)
    const zonaMao = criar('div', 'maoZona');
    const rotuloMao = criar('span', 'mao__etiqueta', 'A tua m\u00e3o');
    const mao = criar('div', 'mao');
    mao.setAttribute('role', 'group');
    mao.setAttribute('aria-label', 'A tua m\u00e3o');
    const maoVazia = criar('span', 'mao__vazia', 'Sem cartas na m\u00e3o');
    zonaMao.append(rotuloMao, mao, maoVazia);
    painel.append(zonaMao);

    /* -- dica: explica porque é que uma carta foi recusada */
    const dica = criar('div', 'mesa__dica');
    dica.setAttribute('role', 'status');
    dica.hidden = true;
    painel.append(dica);
    let timerDica = 0;
    function mostrarDica(texto) {
      dica.textContent = texto;
      dica.hidden = false;
      clearTimeout(timerDica);
      timerDica = setTimeout(function () { dica.hidden = true; }, 2600);
    }

    // -- fechar
    let botaoFechar = null;
    if (typeof opc.aoFechar === 'function') {
      botaoFechar = criar('button', 'mesa__fechar', 'Sair');
      botaoFechar.type = 'button';
      botaoFechar.setAttribute('aria-label', 'Sair da mesa e voltar ao café');
      botaoFechar.title = 'Sair da mesa e voltar ao café';
      botaoFechar.addEventListener('click', function () {
        if (!destruido) opc.aoFechar();
      });
      painel.append(botaoFechar);
    }

    // -- anúncios para leitores de ecrã
    const vivo = criar('p', 'mesa__vivo');
    vivo.setAttribute('aria-live', 'polite');
    vivo.setAttribute('aria-atomic', 'true');
    painel.append(vivo);

    raiz.append(painel);
    raiz.classList.add('mesa-ativo');

    /* ---------- interação ---------- */

    function podeJogarCarta(carta) {
      if (typeof estado.podeJogar !== 'function') return true;
      try {
        return estado.podeJogar(carta) === true;
      } catch (erro) {
        // a mesa nunca deve partir por causa do motor
        console.error('[mesa] podeJogar() falhou:', erro);
        return true;
      }
    }

    function aoClicarNaMao(evento) {
      const botao = evento.target.closest ? evento.target.closest('.mao__carta') : null;
      if (!botao || !mao.contains(botao)) return;

      const indice = Number(botao.dataset.indice);
      const carta = estado.mao[indice];
      if (!carta) return;

      if (botao.getAttribute('aria-disabled') === 'true') {
        botao.classList.remove('mao__carta--recusada');
        void botao.offsetWidth; // reinicia a animação
        botao.classList.add('mao__carta--recusada');
        // diz POR QUE não pode ser jogada (a regra da Sueca é seguir o naipe)
        const primeira = estado.trick && estado.trick.length ? estado.trick[0].carta : null;
        const naipe = primeira && NAIPES[primeira.suit] ? NAIPES[primeira.suit] : null;
        mostrarDica(naipe
          ? 'Tens de jogar ' + naipe.nome + ' ' + naipe.simbolo + ' ou trunfo'
          : 'Essa carta não pode ser jogada');
        return;
      }

      const agora = Date.now();
      if (agora < bloqueadoAte) return; // evita jogada dupla por duplo-clique
      bloqueadoAte = agora + 350;

      // só marca a carta como jogada depois de o motor confirmar
      let aceite = true;
      if (typeof opc.aoJogarCarta === 'function') {
        try {
          const r = opc.aoJogarCarta(carta);
          if (r === false) aceite = false;
        } catch (erro) {
          aceite = false;
          console.error('[mesa] aoJogarCarta() falhou:', erro);
        }
      }
      if (aceite) botao.classList.add('mao__carta--jogada');
    }

    function aoPremirTecla(evento) {
      if ((evento.key === 'Escape' || evento.key === 'Esc') && typeof opc.aoFechar === 'function') {
        evento.stopPropagation();
        opc.aoFechar();
      }
    }

    mao.addEventListener('click', aoClicarNaMao);
    painel.addEventListener('keydown', aoPremirTecla);

    /* ---------- desenho ---------- */

    function desenharEquipas() {
      equipas.forEach(function (alvo, indice) {
        const nome = estado.equipasNomes[indice];
        const pontos = estado.pontos[indice];
        alvo.nome.textContent = nome || (indice === 0 ? 'Nós' : 'Eles');
        alvo.pontos.textContent = String(numeroOu(pontos, 0));
        alvo.raiz.hidden = !nome;
        alvo.raiz.setAttribute('aria-label', (nome || 'Equipa') + ': ' + numeroOu(pontos, 0) + ' pontos');
        const lider = estado.pontos[0] !== estado.pontos[1] && estado.pontos[indice] === Math.max(estado.pontos[0], estado.pontos[1]);
        alvo.raiz.classList.toggle('equipa--lider', !!nome && lider);
      });
    }

    function desenharLugares() {
      lugares.forEach(function (alvo, indice) {
        const jogador = estado.jogadores[indice];
        const equipa = estado.equipasPorJogador[indice];

        alvo.raiz.classList.toggle('lugar--vazio', !jogador);
        alvo.raiz.classList.toggle('lugar--fora', !!jogador && jogador.sentado === false);
        alvo.raiz.classList.toggle('lugar--turno', estado.turno === indice);
        alvo.raiz.classList.toggle('lugar--eu', indice === LUGAR_DA_MAO);

        const nome = jogador ? (jogador.nome || 'Jogador ' + (indice + 1)) : 'Lugar livre';
        alvo.nome.textContent = nome;
        alvo.avatar.textContent = jogador ? iniciais(nome) : '?';
        // a equipa não aparece junto ao nome (fica só no placar de cima)
        alvo.equipa.textContent = '';
        alvo.equipa.hidden = true;
        alvo.estado.hidden = !(jogador && jogador.sentado === false);
        alvo.raiz.setAttribute('aria-label',
          (indice === LUGAR_DA_MAO ? 'Teu lugar' : 'Lugar ' + alvo.geo.nome) +
          ': ' + nome + (equipa ? ', ' + equipa.nome : '') +
          (jogador && jogador.sentado === false ? ', de p\u00e9' : ''));
      });
    }

    /* A última vaza fica na mesa pelo menos 2 s depois de terminar, para se
       poder analisar o que foi jogado (antes desaparecia no frame seguinte). */
    const ESPERA_VAZA = 2000;
    let vazaPresa = null;
    let timerLimparVaza = 0;

    function desenharCartasNaMesa() {
      const emJogo = estado.trick || [];
      if (emJogo.length) {
        vazaPresa = emJogo.slice();
        if (timerLimparVaza) { clearTimeout(timerLimparVaza); timerLimparVaza = 0; }
      } else if (!vazaPresa && estado.ultima) {
        // a vaza fechou: mostra as 4 cartas completas (a última carta jogada
        // nunca chegava a ser vista porque o motor limpa a vaza no mesmo passo)
        vazaPresa = estado.ultima.slice();
        if (!timerLimparVaza) {
          timerLimparVaza = setTimeout(function () {
            timerLimparVaza = 0;
            vazaPresa = null;
            desenharCartasNaMesa();
          }, ESPERA_VAZA);
        }
      } else if (vazaPresa && !timerLimparVaza) {
        timerLimparVaza = setTimeout(function () {
          timerLimparVaza = 0;
          vazaPresa = null;
          desenharCartasNaMesa();
        }, ESPERA_VAZA);
      }
      const trick = vazaPresa || emJogo;

      const porLugar = new Map();
      trick.forEach(function (jogada) {
        porLugar.set(jogada.lugar, jogada.carta); // a última jogada ganha
      });

      slots.forEach(function (slot, indice) {
        const carta = porLugar.get(indice);
        const chave = carta ? carta.suit + carta.rank : '';

        if (chave === chaveCartaNaMesa[indice]) {
          // sem alterações visuais; mas garante o aria-label (muda com o nome do jogador)
          if (carta) slot.setAttribute('aria-label', nomeCarta(carta) + ', jogada de ' + LUGARES[indice].nome);
          return;
        }
        chaveCartaNaMesa[indice] = chave;
        slot.replaceChildren();

        if (!carta) {
          slot.hidden = true;
          slot.removeAttribute('aria-label');
          return;
        }

        slot.hidden = false;
        slot.append(criarCartaFace(carta));
        slot.setAttribute('aria-label', nomeCarta(carta) + ', jogada de ' + LUGARES[indice].nome);
        slot.classList.remove('cartaMesa--nova');
        void slot.offsetWidth;
        slot.classList.add('cartaMesa--nova');
      });
    }

    function desenharTrunfo() {
      if (estado.trunfo) {
        const naipe = NAIPES[estado.trunfo.suit];
        trunfoNaipe.textContent = naipe.simbolo;
        trunfoNaipe.dataset.cor = naipe.cor;
        trunfoNome.textContent = ' \u00b7 ' + naipe.nome.toUpperCase();
        trunfo.classList.remove('trunfo--vazio');
        trunfo.setAttribute('aria-label',
          'Trunfo: ' + naipe.nome + ' (vira ' + RANKS[estado.trunfo.rank] + ')');
        trunfo.title = 'Vira: ' + RANKS[estado.trunfo.rank];
      } else {
        trunfoNaipe.textContent = '?';
        delete trunfoNaipe.dataset.cor;
        trunfoNome.textContent = '';
        trunfo.classList.add('trunfo--vazio');
        trunfo.setAttribute('aria-label', 'Trunfo ainda por revelar');
        trunfo.removeAttribute('title');
      }
    }

    function desenharMao() {
      const total = estado.mao.length;

      const assinatura = estado.mao.map(function (carta, i) {
        return carta.suit + carta.rank + (estado.jogaveis[i] ? '1' : '0');
      }).join('|');

      maoVazia.hidden = total > 0;
      mao.hidden = total === 0;

      if (assinatura === assinaturaMao) return;
      assinaturaMao = assinatura;

      // guarda o foco para não o perder ao reconstruir o leque
      const antigo = document.activeElement;
      const botaoAntigo = antigo && antigo.closest ? antigo.closest('.mao__carta') : null;
      const indiceFocado = botaoAntigo ? Number(botaoAntigo.dataset.indice) : null;

      mao.replaceChildren();

      const passo = total > 1 ? Math.min(4.2, 30 / (total - 1)) : 0;

      estado.mao.forEach(function (carta, indice) {
        const jogavel = estado.jogaveis[indice];
        const desvio = total > 1 ? (indice - (total - 1) / 2) : 0;
        const angulo = desvio * passo;
        const curva = Math.pow(desvio / Math.max(1, (total - 1) / 2), 2) * 14;

        const botao = criar('button', 'mao__carta');
        botao.type = 'button';
        botao.dataset.indice = String(indice);
        botao.dataset.naipe = carta.suit;
        botao.dataset.rank = carta.rank;
        botao.style.setProperty('--r', angulo.toFixed(2) + 'deg');
        botao.style.setProperty('--y', curva.toFixed(2) + 'px');
        botao.style.zIndex = String(indice + 1);
        botao.setAttribute('aria-label', nomeCarta(carta) + (jogavel ? '' : ' (bloqueada)'));
        botao.setAttribute('aria-disabled', jogavel ? 'false' : 'true');
        botao.title = jogavel
          ? 'Jogar ' + nomeCarta(carta)
          : (estado.tuaVez ? 'N\u00e3o podes jogar esta carta' : 'Espera pela tua vez');
        botao.append(criarCartaFace(carta));
        mao.append(botao);
      });

      if (indiceFocado !== null) {
        const reposicao = mao.querySelector('[data-indice="' + indiceFocado + '"]');
        if (reposicao) reposicao.focus({ preventScroll: true });
      }
    }

    function desenharTuaVez() {
      faixa.hidden = !estado.tuaVez;
      painel.classList.toggle('mesa--tua-vez', estado.tuaVez);
    }

    function anunciar() {
      if (estado.tuaVez && !estadoAnterior.tuaVez) {
        vivo.textContent = '\u00c9 a tua vez. Joga uma carta da tua m\u00e3o.';
      } else if (estado.turno !== null && estado.turno !== estadoAnterior.turno) {
        const jogador = estado.jogadores[estado.turno];
        const nome = jogador && jogador.nome ? jogador.nome : LUGARES[estado.turno].nome;
        vivo.textContent = '\u00c9 a vez de ' + nome + '.';
      }
    }

    function desenhar() {
      // equipas recalculadas a cada desenho (dependem de `jogadores`)
      const equipasAgora = equipasDe(estado.jogadores);
      estado.equipasNomes = equipasAgora.nomes;
      estado.equipasPorJogador = equipasAgora.porJogador;

      // o que é jogável depende de podeJogar() e de ser a tua vez
      estado.jogaveis = estado.mao.map(function (carta) {
        return estado.tuaVez && podeJogarCarta(carta);
      });

      desenharEquipas();
      desenharLugares();
      desenharCartasNaMesa();
      desenharTrunfo();
      desenharTuaVez();
      desenharMao();
      anunciar();

      estadoAnterior = estado;
    }

    /* ---------- API devolvida ---------- */

    function atualizar(novoEstado) {
      if (destruido) return;
      estado = normalizar(novoEstado);
      desenhar();
    }

    function destruir() {
      if (destruido) return;
      destruido = true;
      mao.removeEventListener('click', aoClicarNaMao);
      painel.removeEventListener('keydown', aoPremirTecla);
      painel.remove();
      raiz.classList.remove('mesa-ativo');
    }

    atualizar(estadoVazio()); // mesa vazia, mas já desenhada

    return { atualizar: atualizar, destruir: destruir };
  }

  /* ============================================================
     Exportação (script clássico + módulo)
     ============================================================ */

  global.criarMesa = criarMesa;
  global.MesaSueca = global.MesaSueca || {};
  global.MesaSueca.criarMesa = criarMesa;
  global.MesaSueca.LUGARES = LUGARES;
  global.MesaSueca.NAIPES = NAIPES;
})(typeof globalThis !== 'undefined' ? globalThis : window);
