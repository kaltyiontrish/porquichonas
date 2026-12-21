/* =====================================================================
   JOGO — junta tudo: cena, empregado, clientes, HUD e a mesa de Sueca.
   ===================================================================== */

import { CONFIG } from "./config.js";
import { criarCena } from "./cena.js";
import { criarEmpregado } from "./empregado.js";
import { criarGestorClientes } from "./clientes.js";
import { criarHud } from "./hud.js";
import { criarSueca } from "./sueca.js";
import { criarMesa } from "./mesa.mjs";
import { criarColisao, obstaculosDoConfig } from "./colisao.js";
import { MAPA_COLISAO } from "./mapa_colisao.js";
import { criarAvisoCafe } from "./aviso_cafe.js";

/* ------------------------------------------------------------------ */
const agora = () => performance.now() / 1000;
const raiz = document.getElementById("jogo");

const cena = criarCena(raiz);

// colisão: mapa desenhado pelo autor (colliders.png) + recurso em retângulos
const colisao = criarColisao(obstaculosDoConfig(CONFIG));
colisao.carregarGrelha(MAPA_COLISAO);

// encosta os pontos de interesse às zonas livres do mapa
const PONTOS = MAPA_COLISAO.pontos || {};
if (PONTOS.arca) CONFIG.zonas.arca.ponto = { ...PONTOS.arca };
// a âncora gerada é já o PONTO DE PÉ junto à mesa (não o centro da mesa):
// por isso não se soma nenhum offset em lado nenhum.
if (PONTOS.sueca) CONFIG.zonas.sueca.ponto = { ...PONTOS.sueca };
if (PONTOS.entrada_topo && PONTOS.entrada_baixo) {
  CONFIG.entradas = [{ ...PONTOS.entrada_topo }, { ...PONTOS.entrada_baixo }];
}
const hud = criarHud(raiz, CONFIG.pontos, CONFIG.mini);
// o HUD vive DENTRO do palco: assim escala com o cenário (cqh) e não com o ecrã
const palcoEl = document.querySelector(".palco");
if (palcoEl && hud.elemento) {
  palcoEl.appendChild(hud.elemento);
  hud.elemento.style.zIndex = "22";
}
const avisoCafe = criarAvisoCafe(raiz);
const vito = criarEmpregado(cena, CONFIG.empregado, CONFIG.mini, agora, colisao);
if (PONTOS.inicio) { vito.x = PONTOS.inicio.x; vito.y = PONTOS.inicio.y; }

const estado = {
  pontos: 0,
  desastres: 0,
  terminou: false,
  intencao: null,       // "arca" | "cliente" | "mesa" | null
  alvoCliente: null,
  ultimaCompraArca: 0,
  aCarregar: false
};

/* marca da zona das minis: aparece quando as mãos estão vazias */
const marcaArca = document.createElement("div");
marcaArca.className = "marca-arca";
marcaArca.innerHTML = '<span class="marca-arca__nome">Minis</span>' +
                      '<span class="marca-arca__seta">▼</span>';
marcaArca.style.left = (CONFIG.zonas.arca.x1 + 6) + "%";
marcaArca.style.top = (CONFIG.zonas.arca.y1 + 1) + "%";
marcaArca.hidden = true;
cena.camadaObjetos.appendChild(marcaArca);

/* ---------------------------- SUEÇA ------------------------------- */
const sueca = criarSueca({ dealer: 2 });
const LUGARES = CONFIG.lugaresSueca;           // [vito, n9, n10, s10]
const VITO = 0;                                // índice do lugar do jogador

const mesaSueca = {
  maosVisiveis: [null, null, null, null],      // última carta de cada lugar
  vazasVisiveis: [],
  tuaVez: false,
  prazo: 0,                                    // instante limite da tua jogada
  aJogarBots: false,
  painelAberto: false
};

/* Os jogadores da Sueca já estão desenhados no fundo do café; os que pedem
   minis são criados em arrancar() como clientes fixos invisíveis. */

/* ---------------------------- CLIENTES ---------------------------- */
const eventosClientes = {
  aoServir(c, esperou, estadoMini) {
    let ganho = CONFIG.pontos.miniServida;
    if (esperou < CONFIG.pontos.rapidoAbaixoDe) ganho += CONFIG.pontos.bonusRapido;
    somarPontos(ganho);
    cena.aviso(c.x, c.y - 12, "+" + ganho, "bom");
  },
  aoRecusarMini(c) {
    cena.aviso(c.x, c.y - 12, "Está quente!", "mau");
  },
  aoPerderSueca(c) {
    somarPontos(-CONFIG.sueca.penalizacao);
    cena.aviso(c.x, c.y - 12, "Impaciente!", "mau");
    hud.sueca("impacientes…", false);
  },
  aoPerderCliente(c) {
    estado.desastres++;
    somarPontos(CONFIG.pontos.clientePerdido);
    hud.desastres(estado.desastres);
    cena.aviso(c.x, c.y - 12, "Foi-se embora!", "mau");
    if (estado.desastres >= CONFIG.pontos.maxDesastres) terminarTurno("desastres");
  }
};

const clientes = criarGestorClientes(cena, CONFIG.cliente, CONFIG, eventosClientes, agora, colisao);

/* ---------------------------- PONTOS ------------------------------ */
function somarPontos(n) {
  estado.pontos += n;
  hud.pontos(estado.pontos);
}

/* ---------------------------- ACÇÕES ------------------------------ */

// andar para qualquer ponto do chão — ou servir o cliente que estiver perto
cena.aoClicarChao((p) => {
  const alvo = clientes.clienteEm(p.x, p.y);
  if (alvo) { tentarServir(alvo); return; }
  estado.intencao = null;
  estado.alvoCliente = null;
  vito.irPara(p.x, p.y);
});

/** Ir servir um cliente (ou avisar que não há minis). */
function tentarServir(c) {
  if (!c || c.estado === "a_sair" || c.estado === "a_furioso") return;
  if (!vito.minis.length) {
    cena.aviso(c.x, c.y - 12, "Sem minis!", "info");
    return;
  }
  estado.intencao = "cliente";
  estado.alvoCliente = c;
  vito.irPara(c.x, c.y + 2);
}

// arca das minis (debaixo da banca interior)
const hotspotArca = cena.hotspot(CONFIG.zonas.arca, "arca", () => pedirMini(), "Carregar minis (arca)");

/* ---------------------- TECLADO (acessibilidade) --------------------
   O jogo é point-and-click, mas também se joga sem rato:
   setas/WASD andam, e a tecla de servir actua no cliente mais próximo. */
const PASSO_TECLA = 4;
window.addEventListener("keydown", (ev) => {
  if (ev.target && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/i.test(ev.target.tagName)) return;
  const k = ev.key.toLowerCase();
  let dx = 0;
  let dy = 0;
  if (k === "arrowup" || k === "w") dy = -PASSO_TECLA;
  else if (k === "arrowdown" || k === "s") dy = PASSO_TECLA;
  else if (k === "arrowleft" || k === "a") dx = -PASSO_TECLA;
  else if (k === "arrowright" || k === "d") dx = PASSO_TECLA;
  else if (k === "e" || k === "enter" || k === " ") {
    const perto = clientes.clienteEm(vito.x, vito.y + 1, 12, 16);
    if (perto) {
      ev.preventDefault();
      tentarServir(perto);
    }
    return;
  } else if (k === "m") {
    ev.preventDefault();
    pedirMini();
    return;
  } else {
    return;
  }
  ev.preventDefault();
  estado.intencao = null;
  estado.alvoCliente = null;
  vito.irPara(vito.x + dx, vito.y + dy);
});

function pedirMini() {
  const p = CONFIG.zonas.arca.ponto;
  const longe = Math.hypot(vito.x - p.x, vito.y - p.y) > 4.5;
  if (longe || !vito.chegou()) {
    estado.intencao = "arca";
    vito.irPara(p.x, p.y);
    return;
  }
  carregarMini();
}

function carregarMini() {
  const t = agora();
  if (t - estado.ultimaCompraArca < CONFIG.empregado.cooldownArca / 1000) return;
  if (vito.minis.length >= CONFIG.empregado.maxMinis) {
    cena.aviso(vito.x, vito.y - 14, "Mãos cheias", "info");
    return;
  }
  estado.ultimaCompraArca = t;
  vito.darMini();
}

// clique/toque contínuo na arca
hotspotArca.addEventListener("pointerdown", () => {
  estado.aCarregar = true;
});
window.addEventListener("pointerup", () => { estado.aCarregar = false; });

// mesa de Sueca
/* a mesa de Sueca não tem hotspot: clicar na mesa é andar até lá.
   Para jogar usa-se o botão "Sentar", que fica debaixo da cadeira do Vitó. */

// clientes: o clique é tratado em cena.aoClicarChao (por proximidade),
// que é uma área de toque muito mais generosa do que o sprite.

// largar minis
hud.aoLargar(() => {
  const n = vito.limparMao();
  if (estado.intencao === "cliente") {   // já não vou servir ninguém
    estado.intencao = null;
    estado.alvoCliente = null;
    vito.parar();
  }
  if (n) cena.aviso(vito.x, vito.y - 14, "Largadas", "info");
});

/* --------------------------- SUEÇA: TURNOS ------------------------- */

function estadoSueca() { return sueca.estado(); }

function actualizarSueca() {
  const s = estadoSueca();
  const nomeDaVez = LUGARES[s.turno];

  if (s.terminou) {
    hud.sueca("terminou", false);
    return;
  }

  if (s.turno === VITO) {
    if (!mesaSueca.tuaVez) {
      mesaSueca.tuaVez = true;
      mesaSueca.prazo = agora() + CONFIG.sueca.pacienciaJogada;
      hud.sueca("a tua vez!", true);
      cena.aviso(CONFIG.zonas.sueca.ponto.x, CONFIG.zonas.sueca.ponto.y - 8, "A tua vez!", "aviso");
      // se o jogador estiver na mesa, abre logo o painel
      if (proximoDaMesa()) abrirMesa();
    } else if (!mesaSueca.painelAberto) {
      // está a servir no café: o relógio corre (o anel mostra-o a descer) mas
      // NÃO penaliza — a penalização só acontece à mesa, com as cartas à vista.
      if (agora() > mesaSueca.prazo) mesaSueca.prazo = agora();
    } else if (agora() > mesaSueca.prazo) {
      // paciência esgotada: penalização e jogo automático
      somarPontos(-CONFIG.sueca.penalizacao);
      cena.aviso(CONFIG.zonas.sueca.ponto.x, CONFIG.zonas.sueca.ponto.y - 8, "Demoraste!", "mau");

      let jogou = sueca.jogar(VITO, sueca.aiEscolher(VITO));
      if (!jogou) {
        const legais = sueca.legal(VITO);
        if (legais.length) jogou = sueca.jogar(VITO, legais[0]);
      }

      if (jogou) {
        mesaSueca.tuaVez = false;
        hud.sueca("jogada automática", false);
      } else {
        // não conseguiu jogar (mão vazia / motor não deixa): não encrava aqui
        mesaSueca.prazo = agora() + 3;
        hud.sueca("a tua vez! (rever)", true);
      }
    }
  } else {
    hud.sueca(nomeDaVez.nome + " joga…", false);
    mesaSueca.tuaVez = false;
    // pausa de análise: ninguém joga enquanto a vaza anterior está na mesa
    if (agora() < (mesaSueca.esperaVaza || 0)) return;
    if (!mesaSueca.aJogarBots) {
      mesaSueca.aJogarBots = true;
      setTimeout(() => {
        mesaSueca.aJogarBots = false;
        if (estado.terminou) return;
        // a vaza anterior ainda está na mesa: espera que a pausa termine
        if (agora() < (mesaSueca.esperaVaza || 0)) return;
        const st = estadoSueca();
        if (st.terminou || st.turno === VITO) return;

        let jogou = sueca.jogar(st.turno, sueca.aiEscolher(st.turno));
        if (!jogou) {
          const legais = sueca.legal(st.turno);
          if (legais.length) jogou = sueca.jogar(st.turno, legais[0]);
        }
        if (jogou) {
          mesaSueca.falhasBot = 0;
        } else {
          // não encrava em ciclo infinito: tenta mais algumas vezes e desiste
          mesaSueca.falhasBot = (mesaSueca.falhasBot || 0) + 1;
          if (mesaSueca.falhasBot < 5) mesaSueca.aJogarBots = true;
        }
      }, CONFIG.sueca.atrasoBot);
    }
  }
}

function proximoDaMesa(raio) {
  const p = CONFIG.zonas.sueca.ponto;
  const r = raio || 4;
  return Math.hypot(vito.x - p.x, vito.y - p.y) < r;
}

/* botão "Sentar" — fica na cadeira do Vitó, à mesa 9+10 */
const lugarVito = CONFIG.lugaresSueca.find((l) => l.lugar === "vito") || { chao: { x: 61, y: 62.5 } };
const btnSentar = document.createElement("button");
btnSentar.type = "button";
btnSentar.className = "btn-sentar";
btnSentar.textContent = "Sentar";
btnSentar.style.left = lugarVito.chao.x + "%";
btnSentar.style.top = (lugarVito.chao.y + 5.5) + "%";   // debaixo da cadeira
btnSentar.hidden = true;
// camada de avisos = por cima das personagens (a entidades tapava o botão)
cena.camadaAvisos.appendChild(btnSentar);

btnSentar.addEventListener("click", (ev) => {
  ev.stopPropagation();
  if (proximoDaMesa(6)) {
    abrirMesa(true);
  } else {
    vito.irPara(CONFIG.zonas.sueca.ponto.x, CONFIG.zonas.sueca.ponto.y);
    estado.intencao = "sentar";
  }
});

/* ---------------------- PAINEL DA MESA (zoom) --------------------- */
/* O desenho da mesa vive em js/mesa.js (módulo independente). Aqui só se
   alimenta o estado do motor e tratam-se as jogadas. */
const painel = document.getElementById("mesa-painel");

/* ---- anel de paciência sobre o lugar do Vitó ----
   Substitui as duas barras que esperavam em cima dos companheiros de mesa:
   um único anel mostra o tempo de quem está mais impaciente. */
const anel = document.createElement("div");
anel.className = "anel-paciencia";
anel.hidden = true;
anel.style.left = lugarVito.chao.x + "%";
anel.style.top = (lugarVito.chao.y - 1.5) + "%";
anel.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true">
    <circle class="anel-paciencia__fundo" cx="32" cy="32" r="26"></circle>
    <circle class="anel-paciencia__valor" cx="32" cy="32" r="26"></circle>
  </svg><img class="anel-paciencia__icon" src="assets/cartas.png" alt="" draggable="false">`;
cena.camadaObjetos.appendChild(anel);

const anelValor = anel.querySelector(".anel-paciencia__valor");
const ANEL_CIRC = 2 * Math.PI * 26;
anelValor.style.strokeDasharray = ANEL_CIRC;

function actualizarAnel() {
  // o anel é a ESPERA PELO JOGO (o tempo que os companheiros esperam pela tua
  // carta). A espera pelas minis são as barras de paciência de cada um.
  if (!mesaSueca.tuaVez || mesaSueca.painelAberto || estado.terminou) {
    anel.hidden = true;
    return;
  }
  const total = CONFIG.sueca.pacienciaJogada;
  const restante = Math.max(0, mesaSueca.prazo - agora());
  const fracao = Math.max(0, Math.min(1, restante / total));
  anel.hidden = false;
  anelValor.style.strokeDashoffset = ANEL_CIRC * (1 - fracao);
  anelValor.style.stroke =
    fracao > 0.55 ? "#63d17c" : fracao > 0.32 ? "#e6c15a" : fracao > 0.15 ? "#f0a637" : "#e8503a";
  anel.classList.toggle("urgente", fracao <= 0.15);
  anel.title = `É a tua vez — ${Math.ceil(restante)}s`;
}

/* ---- última jogada (últimas 4 cartas) ---- */
const btnUltima = document.createElement("button");
btnUltima.type = "button";
btnUltima.className = "btn-ultima";
btnUltima.textContent = "Última jogada";
const caixaUltima = document.createElement("div");
caixaUltima.className = "ultima-jogada";
// em ecrãs estreitos (telemóvel) começa fechada: aberta tapava as cartas jogadas
const ecraEstreito = window.matchMedia("(max-width: 560px)").matches;
caixaUltima.hidden = ecraEstreito;
if (ecraEstreito) btnUltima.textContent = "Últimas";   // botão compacto no telemóvel
else btnUltima.classList.add("ativa");
/* (o botão e a caixa entram dentro do .mesa depois de ele existir: assim ficam
   sobre o chão da imagem da mesa, nunca fora da imagem de fundo) */

let ultimasVazas = 0;
let ultimaVazaVista = null;

btnUltima.addEventListener("click", (ev) => {
  ev.stopPropagation();
  caixaUltima.hidden = !caixaUltima.hidden;
  btnUltima.classList.toggle("ativa", !caixaUltima.hidden);
  if (!caixaUltima.hidden) desenharUltima();
});

function desenharUltima() {
  if (!ultimaVazaVista) {
    caixaUltima.innerHTML = '<span class="ultima-vazia">Ainda não houve vazas.</span>';
    return;
  }
  const { cartas, vencedor, pontos } = ultimaVazaVista;
  const linhas = cartas.map(({ j, carta }) => {
    const quem = LUGARES[j] ? LUGARES[j].nome : "?";
    const ganhou = j === vencedor ? " ganhou" : "";
    return `<div class="ultima-linha${ganhou}">
      <span class="ultima-quem">${quem}</span>
      <span class="ultima-carta${carta.red ? " vermelha" : ""}"><b>${carta.rank}</b>${carta.glyph}</span>
    </div>`;
  }).join("");
  const nomeVencedor = LUGARES[vencedor] ? LUGARES[vencedor].nome : "?";
  caixaUltima.innerHTML = linhas +
    `<div class="ultima-pe">Vazou ${nomeVencedor} · ${pontos} ponto${pontos === 1 ? "" : "s"}</div>`;
}

desenharUltima();   // a caixa já está visível à entrada: mostra o estado inicial

/* o foco não sai do painel enquanto ele está aberto (leitor de ecrã/teclado) */
painel.addEventListener("keydown", (ev) => {
  if (ev.key !== "Tab" || !mesaSueca.painelAberto) return;
  const focaveis = [...painel.querySelectorAll(
    'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
  )].filter((e) => e.offsetParent !== null);
  if (!focaveis.length) return;
  const primeiro = focaveis[0];
  const ultimo = focaveis[focaveis.length - 1];
  if (ev.shiftKey && document.activeElement === primeiro) {
    ev.preventDefault();
    ultimo.focus();
  } else if (!ev.shiftKey && document.activeElement === ultimo) {
    ev.preventDefault();
    primeiro.focus();
  }
});

/* --------------------- ORDEM DA MÃO (para o painel) -----------------
   Regras pedidas pelo autor:
   - o trunfo fica sempre à direita;
   - os outros naipes alternam cor (vermelho, preto, vermelho, preto…);
   - dentro do naipe, da carta mais forte para a mais fraca. */
const FORCA = { A: 0, "7": 1, K: 2, J: 3, Q: 4, "6": 5, "5": 6, "4": 7, "3": 8, "2": 9 };
const COR_NAIPE = { H: "vermelho", D: "vermelho", S: "preto", C: "preto" };

function ordenarMao(cartas, trunfo) {
  const lista = cartas.slice();
  const semTrunfo = lista.filter((c) => c.suit !== trunfo);
  const trunfos = lista.filter((c) => c.suit === trunfo);

  // naipes presentes (sem trunfo), agrupados por cor
  const reds = [];
  const blacks = [];
  for (const c of semTrunfo) {
    const grupo = COR_NAIPE[c.suit] === "vermelho" ? reds : blacks;
    if (!grupo.includes(c.suit)) grupo.push(c.suit);
  }
  // alterna começando pela cor que tiver mais naipes (para não repetir cor)
  const ordem = [];
  const primeiro = reds.length >= blacks.length ? reds : blacks;
  const segundo = primeiro === reds ? blacks : reds;
  const maxLen = Math.max(primeiro.length, segundo.length);
  for (let i = 0; i < maxLen; i++) {
    if (primeiro[i]) ordem.push(primeiro[i]);
    if (segundo[i]) ordem.push(segundo[i]);
  }

  const peso = (c) => {
    const pos = ordem.indexOf(c.suit);
    return (pos === -1 ? 99 : pos) * 100 + (FORCA[c.rank] ?? 50);
  };
  semTrunfo.sort((a, b) => peso(a) - peso(b));
  trunfos.sort((a, b) => (FORCA[a.rank] ?? 50) - (FORCA[b.rank] ?? 50));

  return semTrunfo.concat(trunfos);   // trunfo à direita
}

const mesaUI = criarMesa(painel, {
  aoJogarCarta(carta) {
    const aceite = sueca.jogar(VITO, carta);
    if (aceite) {
      // fica na mesa: só sai quando o jogador tocar em "voltar ao café"
      mesaSueca.tuaVez = false;
      desenharPainel(true);
    }
    return aceite;
  },
  aoFechar() {
    fecharMesa();
  }
});

/* a caixa da última jogada vive DENTRO da mesa (sobre o chão, lado esquerdo) */
const mesaImagem = painel.querySelector(".mesa");
if (mesaImagem) mesaImagem.append(btnUltima, caixaUltima);

let assinaturaPainel = "";

function abrirMesa(forcar) {
  if (mesaSueca.painelAberto) return;
  if (!mesaSueca.tuaVez && !forcar) return;
  mesaSueca.painelAberto = true;
  painel.classList.add("aberto");
  painel.setAttribute("aria-hidden", "false");
  // sentar dá sempre o tempo completo para pensar (o relógio do café não conta)
  if (mesaSueca.tuaVez) mesaSueca.prazo = agora() + CONFIG.sueca.pacienciaJogada;
  // (o aviso passa a compacto no canto de cima: ver avisoCafe.atualizar)
  desenharPainel(true);
  // acessibilidade: o foco vai para dentro do painel
  const fechar = painel.querySelector(".mesa__fechar");
  if (fechar) fechar.focus({ preventScroll: true });
}

function fecharMesa() {
  mesaSueca.painelAberto = false;
  painel.classList.remove("aberto");
  painel.setAttribute("aria-hidden", "true");
  // devolve o aviso ao formato normal
  btnSentar.focus({ preventScroll: true });
}

function desenharPainel(forcar) {
  const s = estadoSueca();
  const mao = sueca.mao(VITO);
  const legais = sueca.legal(VITO);

  // só redesenha quando o estado muda (evita o "tremor" do hover nas cartas)
  const assinatura = JSON.stringify([
    s.turno, s.vazas, s.pontos, s.trunfo, mesaSueca.tuaVez,
    s.vaza.map((t) => t.j + (t.carta.id || t.carta.suit + t.carta.rank)),
    mao.map((c) => c.id || c.suit + c.rank)
  ]);
  if (!forcar && assinatura === assinaturaPainel) return;
  assinaturaPainel = assinatura;

  const chave = (c) => c.id || c.suit + c.rank;
  const jogaveis = new Set(legais.map(chave));

  mesaUI.atualizar({
    jogadores: LUGARES.map((l) => ({ nome: l.nome, equipa: l.equipa, sentado: true })),
    trick: s.vaza.map((t) => ({ lugar: t.j, carta: t.carta })),
    ultima: s.ultimaVaza
      ? s.ultimaVaza.cartas.map((t) => ({ lugar: t.j, carta: t.carta }))
      : null,
    trunfo: s.cartaVirada ? { suit: s.cartaVirada.suit, rank: s.cartaVirada.rank } : null,
    pontos: s.pontos,
    turno: s.turno,
    tuaVez: mesaSueca.tuaVez,
    mao: ordenarMao(mao, s.trunfo),
    podeJogar: (c) => jogaveis.has(chave(c))
  });
}

/* ---------------------------- TURNO ------------------------------- */

function terminarTurno(motivo) {
  if (estado.terminou) return;
  estado.terminou = true;
  const s = estadoSueca();
  const painelFim = document.getElementById("fim");

  let titulo;
  if (motivo === "desastres") {
    titulo = "Turno perdido — clientes a mais";
  } else if (s.pontos[0] > s.pontos[1]) {
    titulo = "Ganhámos a Sueca! 🎉";
  } else if (s.pontos[0] === s.pontos[1]) {
    titulo = "Empate na Sueca";
  } else {
    titulo = "Perdemos a Sueca…";
  }

  const razao = motivo === "desastres"
    ? `Falhaste por ${estado.desastres} clientes perdidos.`
    : `Sueca terminou: nós ${s.pontos[0]} – ${s.pontos[1]} eles.`;

  painelFim.querySelector("h2").textContent = titulo;
  painelFim.querySelector("#fim-pontos").textContent = estado.pontos + " pontos no café";
  painelFim.querySelector("#fim-detalhe").textContent =
    `${razao} · Clientes perdidos: ${estado.desastres}/${CONFIG.pontos.maxDesastres}`;
  painelFim.classList.add("aberto");
  painelFim.setAttribute("aria-hidden", "false");
  const recomecar = document.getElementById("fim-recomecar");
  if (recomecar) recomecar.focus({ preventScroll: true });
}

document.getElementById("fim-recomecar").addEventListener("click", () => location.reload());

/* ---------------------------- LOOP -------------------------------- */
let ultimo = performance.now();

function loop(ts) {
  const dt = Math.min(0.05, (ts - ultimo) / 1000);
  ultimo = ts;
  try {
    passo(dt);
  } catch (e) {
    window.__erros = window.__erros || [];
    window.__erros.push("LOOP: " + (e && e.message) + " @ " + (e && e.stack ? e.stack.split("\n")[1] : ""));
    console.error(e);
  }
  requestAnimationFrame(loop);
}

function passo(dt) {

  if (!estado.terminou) {
    vito.atualizar(dt);

    // chegou ao destino? executa a intenção
    if (estado.intencao && vito.chegou()) {
      if (estado.intencao === "arca") {
        estado.intencao = null;
        carregarMini();
      } else if (estado.intencao === "sentar") {
        estado.intencao = null;
        abrirMesa(true);
      } else if (estado.intencao === "cliente" && estado.alvoCliente) {
        const c = estado.alvoCliente;
        estado.intencao = null;
        estado.alvoCliente = null;
        // o cliente pode ter perdido a paciência (ou sido servido) no caminho
        if (c.estado !== "a_pedir") {
          cena.aviso(c.x, c.y - 12, "Já não está à espera", "mau");
        } else {
          const mini = vito.servirMini();
          if (mini) clientes.servir(c, mini);
          else cena.aviso(vito.x, vito.y - 14, "Sem minis!", "info");
        }
      }
    }

    // carregar em série enquanto o dedo está na arca
    if (estado.aCarregar && vito.chegou() && proximoDaArca()) carregarMini();

    clientes.atualizar(dt);
    actualizarAnel();
    actualizarSueca();

    if (sueca.estado().terminou && !estado.terminou) terminarTurno("fim");

    cena.ordenarProfundidade();
    hud.maos(vito.maoAgora());

    // aviso de clientes à espera enquanto se está na mesa
    const aEspera = clientes.lista.filter(
      (c) => !c.fixo && c.estado === "a_pedir" && agora() - c.pedidoEm > 2
    ).length;
    avisoCafe.atualizar(mesaSueca.painelAberto, aEspera, vito.minis.length, mesaSueca.painelAberto);

    // botão "Sentar" (na cadeira do Vitó): visível sempre que a mesa está fechada
    const mostraSentar = !mesaSueca.painelAberto && !estado.terminou;
    if (btnSentar.hidden !== !mostraSentar) btnSentar.hidden = !mostraSentar;

    // marca "Minis" na zona de carregar, quando as mãos estão vazias
    const semMinis = vito.minis.length === 0 && !mesaSueca.painelAberto && !estado.terminou;
    if (marcaArca.hidden !== !semMinis) marcaArca.hidden = !semMinis;
    hotspotArca.classList.toggle("destacada", semMinis);

    if (mesaSueca.painelAberto) desenharPainel();

    // guarda a última vaza concluída (para o botão "Última jogada")
    const stSueca = estadoSueca();
    if (stSueca.vazas !== ultimasVazas) {
      ultimasVazas = stSueca.vazas;
      ultimaVazaVista = stSueca.ultimaVaza || ultimaVazaVista;
      // pausa depois da vaza: as 4 cartas ficam na mesa 2 s para se analisar
      mesaSueca.esperaVaza = agora() + CONFIG.sueca.pausaVaza;
      if (!caixaUltima.hidden) desenharUltima();
    }
  }
}

function proximoDaArca() {
  const p = CONFIG.zonas.arca.ponto;
  return Math.hypot(vito.x - p.x, vito.y - p.y) < 6;
}

/* ---------------------------- ARRANQUE ---------------------------- */
// relógios: se o separador estiver oculto o rAF pára, mas o prazo da Sueca
// continua a correr. Ao voltar, devolve-se o tempo perdido (sem penalização).
let escondidoEm = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    escondidoEm = agora();
  } else if (escondidoEm) {
    mesaSueca.prazo += agora() - escondidoEm;
    escondidoEm = 0;
  }
});

function arrancar() {
  cena.camadaFundo.style.backgroundImage = "url(assets/fundo.jpg)";

  // os companheiros de mesa já estão desenhados no fundo e, por decisão do
  // autor, JÁ NÃO PEDEM MINIS: o café é servido aos clientes de bar.
  // A espera deles é o jogo (ver o anel sobre o lugar do Vitó).

  hud.pontos(0);
  hud.desastres(0);
  hud.sueca("à espera", false);
  requestAnimationFrame(loop);
}

// gancho de depuração (usado nos testes automáticos)
window.__jogo = {
  estado, vito, clientes, eventosClientes, somarPontos,
  sueca: () => sueca.estado(),
  intencao: () => ({ intencao: estado.intencao, alvo: estado.alvoCliente && estado.alvoCliente.id,
                     x: vito.x, y: vito.y, minis: vito.minis.length, pontos: estado.pontos })
};

arrancar();
