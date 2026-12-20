/* =====================================================================
   CENA — o palco: fundo escalado, conversão de cliques para percentagem,
   e camadas onde vivem as personagens e os avisos.
   ===================================================================== */

import { el } from "./util.js";

export function criarCena(root) {
  const palco = el("div", "palco");
  const camadaFundo = el("div", "camada-fundo");
  const camadaChao = el("div", "camada-chao");      // alvos de clique no chão
  const camadaObjetos = el("div", "camada-objetos"); // mesas, arca (decorativo)
  const camadaEntidades = el("div", "camada-entidades"); // personagens
  const camadaAvisos = el("div", "camada-avisos");  // +10, queimada!, etc.

  palco.append(camadaFundo, camadaChao, camadaObjetos, camadaEntidades, camadaAvisos);
  root.appendChild(palco);

  let rect = null;
  let obstaculos = [];

  /** Define os obstáculos (retângulos em % do palco). */
  function definirObstaculos(lista) { obstaculos = lista.slice(); }
  function adicionarObstaculos(lista) { obstaculos = obstaculos.concat(lista); }

  /** Diz se um ponto (pés de uma personagem) pode estar nessa posição. */
  function podeEstar(x, y, raio = 1.3) {
    if (x < 1.5 || x > 98.5) return false;
    if (y < 4 || y > 98) return false;
    for (const o of obstaculos) {
      if (x > o.x1 - raio && x < o.x2 + raio && y > o.y1 && y < o.y2 + raio * 0.5) return false;
    }
    return true;
  }

  function medir() {
    rect = palco.getBoundingClientRect();
  }

  /** Converte um evento de ponteiro em coordenadas % do palco. */
  function paraPercentagem(ev) {
    if (!rect) medir();
    const p = ev.touches ? ev.touches[0] : ev;
    return {
      x: ((p.clientX - rect.left) / rect.width) * 100,
      y: ((p.clientY - rect.top) / rect.height) * 100
    };
  }

  /** Regista clique no chão (todo o palco menos o que estiver por cima com
      a classe .nao-andar). */
  function aoClicarChao(cb) {
    palco.addEventListener("pointerdown", (ev) => {
      if (ev.target.closest(".nao-andar, .hotspot")) return;  // botões, hotspots, HUD
      cb(paraPercentagem(ev));
    });
  }

  /** Cria um ponto interactivo invisível (hotspot) sobre a cena. */
  function hotspot(zona, classe, cb, rotulo) {
    const h = el("button", "hotspot " + (classe || ""));
    h.style.left = zona.x1 + "%";
    h.style.top = zona.y1 + "%";
    h.style.width = (zona.x2 - zona.x1) + "%";
    h.style.height = (zona.y2 - zona.y1) + "%";
    h.type = "button";
    h.setAttribute("aria-label", rotulo || classe || "zona");
    if (rotulo) h.title = rotulo;
    h.addEventListener("click", cb);
    camadaChao.appendChild(h);
    return h;
  }

  /** Ordena as personagens pela profundidade (quem está mais abaixo fica à frente). */
  function ordenarProfundidade() {
    const nos = camadaEntidades.children;
    for (const n of nos) {
      const y = parseFloat(n.style.top) || 0;
      // fica sempre abaixo dos painéis (z-index >= 40)
      n.style.zIndex = String(4 + Math.round(y * 0.2));
    }
  }

  /** Escreve um aviso flutuante (ex.: +10, "Queimada!"). */
  function aviso(x, y, texto, tipo) {
    const a = el("div", "aviso " + (tipo || ""), texto);
    a.style.left = x + "%";
    a.style.top = y + "%";
    camadaAvisos.appendChild(a);
    setTimeout(() => a.remove(), 1400);
  }

  window.addEventListener("resize", medir);
  window.addEventListener("scroll", medir, { passive: true });
  setTimeout(medir, 0);

  return {
    palco, camadaFundo, camadaObjetos, camadaEntidades, camadaAvisos,
    medir, paraPercentagem, aoClicarChao, hotspot, aviso, ordenarProfundidade,
    definirObstaculos, adicionarObstaculos, podeEstar
  };
}
