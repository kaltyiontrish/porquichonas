/* =====================================================================
   CLIENTES — entram, sentam-se, pedem uma mini e perdem a paciência.
   ===================================================================== */

import { escolher, moverPara, aleatorio } from "./util.js";

export function criarGestorClientes(cena, cfg, config, eventos, agora, colisao) {
  const lista = [];
  let proximoId = 1;
  let proximaSChegada = 4;      // segundos até ao primeiro cliente

  /** Ponto livre mais próximo de (x,y) — para o cliente não ficar dentro da mesa. */
  function pontoLivre(x, y) {
    if (!colisao) return { x, y };
    if (typeof colisao.pontoAlcancavel === "function") {
      return colisao.pontoAlcancavel(x, y, 7);
    }
    if (colisao.podeEstar(x, y)) return { x, y };
    for (let r = 0.6; r <= 7; r += 0.6) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const nx = x + Math.cos(ang) * r;
        const ny = y + Math.sin(ang) * r * 0.7;
        if (colisao.podeEstar(nx, ny)) return { x: nx, y: ny };
      }
    }
    return { x, y };
  }

  /** Caminho (contorna mesas e balcão) até um ponto. */
  function caminhoAte(de, para) {
    if (!colisao) return [para];
    return colisao.caminho({ x: de.x, y: de.y }, para);
  }

  function mesaOcupada(n) {
    return lista.some((c) => c.mesa && c.mesa.n === n &&
      c.estado !== "a_sair" && c.estado !== "a_furioso");
  }

  function mesaAhLivre() {
    const livres = config.mesasBar.filter((m) => !mesaOcupada(m.n));
    return livres.length ? escolher(livres) : null;
  }

  function criarCliente() {
    const mesa = mesaAhLivre();
    if (!mesa) return null;

    const entrada = escolher(config.entradas);
    const sprite = escolher(config.clientesNPCs);
    const lugar = pontoLivre(mesa.x, mesa.y + 3.8);

    const el = document.createElement("div");
    el.className = "cliente";
    el.innerHTML = `
      <div class="balao" hidden><img alt="mini"></div>
      <svg class="anel-paciencia anel-paciencia--cliente" viewBox="0 0 64 64" aria-hidden="true">
        <circle class="anel-paciencia__fundo" cx="32" cy="32" r="26"></circle>
        <circle class="anel-paciencia__valor" cx="32" cy="32" r="26"></circle>
      </svg>
      <span class="toque"></span>
      <img class="corpo" src="assets/personagens/cliente-${sprite}.png" alt="Cliente" draggable="false">
    `;
    el.style.height = cfg.altura + "%";
    el.querySelector(".balao img").src = "assets/mini_ico.png";
    cena.camadaEntidades.appendChild(el);

    const c = {
      id: proximoId++,
      elemento: el,
      sprite,
      mesa,
      x: entrada.x,
      y: entrada.y,
      alvo: null,
      fila: caminhoAte(entrada, lugar),
      estado: "a_entrar",
      paciencia: cfg.pacienciaInicial,
      pacienciaMax: cfg.pacienciaInicial,
      pedidoEm: 0,
      servidoEm: 0,
      saida: null,
      _barra: el.querySelector(".anel-paciencia__valor"),
      _balao: el.querySelector(".balao"),
      _corpo: el.querySelector(".corpo")
    };
    lista.push(c);
    return c;
  }

  function sair(c, furioso) {
    c.estado = furioso ? "a_furioso" : "a_sair";
    c._balao.hidden = true;
    c._corpo.classList.toggle("furioso", furioso);
    const entrada = escolher(config.entradas);
    c.saida = { x: entrada.x, y: entrada.y };
    c.fila = caminhoAte({ x: c.x, y: c.y }, entrada);
    c.alvo = null;
  }

  const api = {
    lista,

    /** Chamado a cada frame. */
    atualizar(dt) {
      proximaSChegada -= dt;
      if (proximaSChegada <= 0) {
        // só os clientes de bar contam para o limite (os da Sueca estão fixos)
        const activos = lista.filter((c) => !c.fixo &&
          c.estado !== "a_sair" && c.estado !== "a_furioso").length;
        const max = cfg.maxSimultaneos;
        if (activos < max) criarCliente();
        proximaSChegada = aleatorio(cfg.intervaloChegada * 0.75, cfg.intervaloChegada * 1.35);
      }

      for (let i = lista.length - 1; i >= 0; i--) {
        const c = lista[i];

        // segue o caminho (waypoints), como o Vitó
        if (!c.alvo && c.fila && c.fila.length) c.alvo = c.fila.shift();

        if (c.alvo) {
          const chegou = colisao
            ? colisao.mover(c, c.alvo, 26, dt)
            : moverPara(c, c.alvo, 26, dt);
          if (chegou) {
            if (c.fila && c.fila.length) {
              c.alvo = c.fila.shift();
            } else {
              c.alvo = null;
              if (c.estado === "a_entrar") {
                c.estado = "a_pedir";
                c.pedidoEm = agora();
                c._balao.hidden = false;
                c._corpo.classList.add("sentado");
              } else if (c.estado === "a_sair" || c.estado === "a_furioso") {
                c.elemento.remove();
                lista.splice(i, 1);
                continue;
              }
            }
          }
        } else if (c.estado === "a_pedir") {
          c.paciencia -= dt;
          if (c.paciencia <= 0) {
            c.paciencia = 0;
            if (c.fixo) {
              eventos.aoPerderSueca ? eventos.aoPerderSueca(c) : eventos.aoPerderCliente(c);
              c.paciencia = c.pacienciaMax * 0.5;
              c.pedidoEm = agora();
            } else {
              eventos.aoPerderCliente(c);
              sair(c, true);
            }
          }
        } else if (c.fixo && c.estado === "a_esperar") {
          if (agora() >= c.voltaAPedir) {
            c.estado = "a_pedir";
            c.pedidoEm = agora();
            c.paciencia = c.pacienciaMax;
            c._balao.hidden = false;
          }
        } else if (c.estado === "a_ser_servido") {
          if (agora() - c.servidoEm > cfg.tempoServico) {
            c._corpo.classList.add("satisfeito");
            sair(c, false);
          }
        }

        api.desenharCliente(c);
      }
    },

    desenharCliente(c) {
      const pct = Math.max(0, Math.min(1, c.paciencia / c.pacienciaMax));
      const anel = c._barra;                       // circle do anel radial
      if (anel) {
        if (!anel.dataset.circ) {
          anel.dataset.circ = String(2 * Math.PI * 26);
          anel.style.strokeDasharray = anel.dataset.circ;
        }
        const circ = Number(anel.dataset.circ);
        anel.style.strokeDashoffset = String(circ * (1 - pct));
        anel.style.stroke = pct > 0.5 ? "#5fd97a" : pct > 0.25 ? "#f0c419" : "#e8503a";
      }
      c.elemento.style.left = c.x + "%";
      c.elemento.style.top = c.y + "%";
      c.elemento.classList.toggle("a-pedir", c.estado === "a_pedir");
      // o anel de paciência só faz sentido enquanto espera pela mini
      c.elemento.classList.toggle("sem-anel", c.estado !== "a_pedir");
    },

    /** Cria um cliente FIXO (jogadores da mesa de Sueca): não anda, pede
        minis com regularidade e a paciência volta a encher depois de servido. */
    criarFixo({ x, y, sprite, nome, paciencia, intervaloPedido, invisivel }) {
      const el = document.createElement("div");
      el.className = "cliente fixo" + (invisivel ? " sem-sprite" : "");
      el.innerHTML = `
      <div class="balao" hidden><img alt="mini"></div>
      <svg class="anel-paciencia anel-paciencia--cliente" viewBox="0 0 64 64" aria-hidden="true">
        <circle class="anel-paciencia__fundo" cx="32" cy="32" r="26"></circle>
        <circle class="anel-paciencia__valor" cx="32" cy="32" r="26"></circle>
      </svg>
        <span class="toque"></span>
        <img class="corpo" src="assets/personagens/cliente-${sprite}.png" alt="${nome}" draggable="false">
      `;
      el.style.height = (invisivel ? 8 : cfg.altura) + "%";
      if (invisivel) el.style.width = "12%";
      el.querySelector(".balao img").src = "assets/mini_ico.png";
      el.title = nome;
      cena.camadaEntidades.appendChild(el);

      const max = paciencia || cfg.pacienciaInicial;
      const c = {
        id: proximoId++, elemento: el, sprite, nome, fixo: true,
        mesa: null, x, y, alvo: null, estado: "a_pedir",
        paciencia: max, pacienciaMax: max, pedidoEm: agora(), servidoEm: 0,
        _barra: el.querySelector(".anel-paciencia__valor"),
        _balao: el.querySelector(".balao"),
        _corpo: el.querySelector(".corpo"),
        intervaloPedido: intervaloPedido || [9, 16]
      };
      c._balao.hidden = false;
      lista.push(c);
      api.desenharCliente(c);
      return c;
    },

    /** Cliente mais próximo de um ponto (para o clique com o dedo). */
    clienteEm(x, y, raioX = 9, raioY = 13) {
      let melhor = null;
      let melhorD = Infinity;
      for (const c of lista) {
        if (c.estado === "a_sair" || c.estado === "a_furioso") continue;
        if (c.estado === "a_entrar") continue;
        if (c.estado !== "a_pedir") continue;
        const dx = Math.abs(c.x - x) / raioX;
        const dy = Math.abs(c.y - y) / raioY;
        const d = Math.hypot(dx, dy);
        if (d <= 1 && d < melhorD) {
          melhorD = d;
          melhor = c;
        }
      }
      return melhor;
    },

    /** Entregar uma mini a um cliente. Devolve o resultado.
        Só aceita clientes que estejam efetivamente a pedir (a_pedir): evita
        pontos duplicados e "ressuscitar" clientes já furiosos. */
    servir(c, mini) {
      if (!c || c.estado !== "a_pedir") {
        return { ok: false, motivo: "nao-esta-a-pedir" };
      }
      const esperou = agora() - c.pedidoEm;
      if (mini.estado === 4) {
        // recusada: perde paciência mas o cliente fica
        c.paciencia = Math.max(0.1, c.paciencia - c.pacienciaMax * 0.4);
        c._corpo.classList.add("recusou");
        setTimeout(() => c._corpo.classList.remove("recusou"), 600);
        eventos.aoRecusarMini(c);
        return { ok: false, motivo: "quente" };
      }
      c.servidoEm = agora();
      c._balao.hidden = true;
      if (c.fixo) {
        c.estado = "a_esperar";
        const [minI, maxI] = c.intervaloPedido || [9, 16];
        c.voltaAPedir = agora() + aleatorio(minI, maxI);
        c._corpo.classList.add("satisfeito");
        setTimeout(() => c._corpo.classList.remove("satisfeito"), 900);
      } else {
        c.estado = "a_ser_servido";
      }
      eventos.aoServir(c, esperou, mini.estado);
      return { ok: true, esperou, estado: mini.estado };
    },

    limpar() {
      lista.forEach((c) => c.elemento.remove());
      lista.length = 0;
    },

    /** Horas de jogo — usado no fim do turno. */
    activos() {
      return lista.filter((c) => c.estado === "a_pedir" || c.estado === "a_entrar").length;
    }
  };

  return api;
}
