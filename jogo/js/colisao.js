/* =====================================================================
   COLISÃO — obstáculos do café, procura de caminho e movimento.
   Módulo puro (sem DOM), testável em Node.  Coordenadas em % do palco.

   A fonte de verdade é o mapa desenhado pelo autor (colliders.png), que o
   script tools/gerar_colisao.py transforma em js/mapa_colisao.js
   (grelha de bits: 1 = livre, 0 = collider).  Os retângulos ficam apenas
   como recurso caso o mapa não seja carregado.
   ===================================================================== */

const GRELHA = 1;          // células da grelha de procura de caminho (%)
const RAIO = 1.3;

function decodificarBase64(b64) {
  if (typeof atob === "function") {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  // Node
  return new Uint8Array(Buffer.from(b64, "base64"));
}

/** Cria o sistema de colisão a partir da lista de obstáculos (recurso). */
export function criarColisao(obstaculos = [], opcoes = {}) {
  const raio = opcoes.raio ?? RAIO;
  const lista = obstaculos.slice();

  let grelha = null;      // { w, h, bits: Uint8Array }
  let mapa = null;        // grelha de procura de caminho (cache)

  /** Carrega o mapa de bits vindo de js/mapa_colisao.js. */
  function carregarGrelha({ w, h, dados }) {
    const bytes = decodificarBase64(dados);
    const bits = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      bits[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
    }
    grelha = { w, h, bits };
    mapa = null;   // invalida a procura de caminho
  }

  /** Pode uma personagem (pés em x,y) estar nesta posição? */
  function podeEstar(x, y) {
    if (x < 0.5 || x > 99.5) return false;
    if (y < 0.5 || y > 99.5) return false;

    if (grelha) {
      const i = Math.min(grelha.w - 1, Math.max(0, Math.floor((x / 100) * grelha.w)));
      const j = Math.min(grelha.h - 1, Math.max(0, Math.floor((y / 100) * grelha.h)));
      return grelha.bits[j * grelha.w + i] === 1;
    }

    for (const o of lista) {
      if (x > o.x1 - raio && x < o.x2 + raio &&
          y > o.y1 && y < o.y2 + raio * 0.5) {
        return false;
      }
    }
    return true;
  }

  /** Move pos para alvo, desviando-se (eixo a eixo).
      Devolve true só quando o alvo foi REALMENTE alcançado (ou quando não há
      qualquer progresso possível durante vários frames — para não encravar). */
  function mover(pos, alvo, vel, dt) {
    const dx = alvo.x - pos.x;
    const dy = alvo.y - pos.y;
    const d = Math.hypot(dx, dy);
    const passo = vel * dt;

    if ((d <= passo || d < 0.5) && linhaLivre(pos, alvo)) {
      if (podeEstar(alvo.x, alvo.y)) {
        pos.x = alvo.x;
        pos.y = alvo.y;
        pos._preso = 0;
        return true;
      }
      // alvo dentro de mobiliário: não é alcançável, mas também não vale a pena
      // insistir — encosta ao ponto livre mais próximo e considera concluído
      const livre = pontoLivrePerto(alvo.x, alvo.y, d + 2);
      if (livre && podeEstar(livre.x, livre.y)) { pos.x = livre.x; pos.y = livre.y; }
      pos._preso = 0;
      return true;
    }

    // passo em sub-trechos para não atravessar obstáculos (tunneling)
    const trechos = Math.max(1, Math.ceil(passo / 0.4));
    const inc = passo / trechos;
    const antes = { x: pos.x, y: pos.y };
    for (let i = 0; i < trechos; i++) {
      const nx = pos.x + (dx / d) * inc;
      const ny = pos.y + (dy / d) * inc;
      if (podeEstar(nx, ny)) { pos.x = nx; pos.y = ny; continue; }
      if (podeEstar(nx, pos.y)) { pos.x = nx; continue; }
      if (podeEstar(pos.x, ny)) { pos.y = ny; continue; }
      break;
    }

    const andou = Math.hypot(pos.x - antes.x, pos.y - antes.y) > 1e-6;
    if (andou) { pos._preso = 0; return false; }

    // não se mexeu: conta frames encravados e desiste passado um pouco
    pos._preso = (pos._preso || 0) + 1;
    return pos._preso > 20;
  }

  /** Ponto livre mais próximo de (x,y), procurando em anéis. */
  function pontoLivrePerto(x, y, alcance = 6) {
    if (podeEstar(x, y)) return { x, y };
    for (let r = 0.5; r <= alcance; r += 0.5) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const nx = x + Math.cos(ang) * r;
        const ny = y + Math.sin(ang) * r;
        if (podeEstar(nx, ny)) return { x: nx, y: ny };
      }
    }
    return null;
  }

  /** Ponto livre E alcançável (na sala principal) mais próximo de (x,y). */
  function pontoAlcancavel(x, y, alcance = 10) {
    if (!mapa) construirMapa();
    const p = calcularPrincipal();
    const i0 = Math.floor(x / GRELHA);
    const j0 = Math.floor(y / GRELHA);
    if (dentro(i0, j0) && p[idx(i0, j0)] && podeEstar(x, y)) return { x, y };
    for (let r = 0.5; r <= alcance; r += 0.5) {
      for (let a = 0; a < 20; a++) {
        const ang = (a / 20) * Math.PI * 2;
        const nx = x + Math.cos(ang) * r;
        const ny = y + Math.sin(ang) * r * 0.8;
        const i = Math.floor(nx / GRELHA);
        const j = Math.floor(ny / GRELHA);
        if (dentro(i, j) && p[idx(i, j)] && podeEstar(nx, ny)) return { x: nx, y: ny };
      }
    }
    const [i, j] = celulaPrincipalPertoDe(x, y);
    return { x: (i + 0.5) * GRELHA, y: (j + 0.5) * GRELHA };
  }

  /** Linha reta livre entre dois pontos? */
  function linhaLivre(a, b) {
    const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.8));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (!podeEstar(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false;
    }
    return true;
  }

  /* -------- procura de caminho em grelha (BFS) -------- */
  const cols = Math.ceil(100 / GRELHA);
  const lins = Math.ceil(100 / GRELHA);
  let principal = null;     // 1 nas células da maior região livre ligada

  function construirMapa() {
    mapa = new Uint8Array(cols * lins);
    for (let j = 0; j < lins; j++) {
      for (let i = 0; i < cols; i++) {
        mapa[j * cols + i] = podeEstar((i + 0.5) * GRELHA, (j + 0.5) * GRELHA) ? 1 : 0;
      }
    }
    principal = null;
  }

  /** Marca a maior região livre (a sala): bolhas soltas ficam de fora, para
      ninguém ser enviado para um ponto livre mas inalcançável. */
  function calcularPrincipal() {
    if (principal) return principal;
    principal = new Uint8Array(cols * lins);
    const visto = new Uint8Array(cols * lins);
    let melhor = null;
    for (let k = 0; k < mapa.length; k++) {
      if (!mapa[k] || visto[k]) continue;
      const pilha = [k];
      visto[k] = 1;
      const grupo = [];
      while (pilha.length) {
        const atual = pilha.pop();
        grupo.push(atual);
        const i = atual % cols;
        const j = Math.floor(atual / cols);
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = i + di, nj = j + dj;
          if (!dentro(ni, nj)) continue;
          const nk = idx(ni, nj);
          if (visto[nk] || !mapa[nk]) continue;
          visto[nk] = 1;
          pilha.push(nk);
        }
      }
      if (!melhor || grupo.length > melhor.length) melhor = grupo;
    }
    if (melhor) for (const k of melhor) principal[k] = 1;
    return principal;
  }

  /** Célula da sala principal mais próxima de (x,y). */
  function celulaPrincipalPertoDe(x, y) {
    const p = calcularPrincipal();
    const i0 = Math.min(cols - 1, Math.max(0, Math.floor(x / GRELHA)));
    const j0 = Math.min(lins - 1, Math.max(0, Math.floor(y / GRELHA)));
    if (p[idx(i0, j0)]) return [i0, j0];
    for (let r = 1; r < Math.max(cols, lins); r++) {
      let melhor = null;
      let melhorD = Infinity;
      for (let j = Math.max(0, j0 - r); j <= Math.min(lins - 1, j0 + r); j++) {
        for (let i = Math.max(0, i0 - r); i <= Math.min(cols - 1, i0 + r); i++) {
          if (!p[idx(i, j)]) continue;
          const d = (i - i0) ** 2 + (j - j0) ** 2;
          if (d < melhorD) { melhorD = d; melhor = [i, j]; }
        }
      }
      if (melhor) return melhor;
    }
    return [i0, j0];
  }

  const idx = (i, j) => j * cols + i;
  const dentro = (i, j) => i >= 0 && i < cols && j >= 0 && j < lins;

  function celulaLivrePertoDe(x, y) {
    const i = Math.floor(x / GRELHA);
    const j = Math.floor(y / GRELHA);
    if (dentro(i, j) && mapa[idx(i, j)]) return [i, j];
    for (let r = 1; r < 12; r++) {
      for (let dj = -r; dj <= r; dj++) {
        for (let di = -r; di <= r; di++) {
          const ni = i + di, nj = j + dj;
          if (dentro(ni, nj) && mapa[idx(ni, nj)]) return [ni, nj];
        }
      }
    }
    return null;
  }

  /** Caminho (lista de pontos) de um ponto a outro. */
  function caminho(pos, alvo) {
    if (!mapa) construirMapa();

    // o destino tem de ser alcançável: se cair dentro de mobiliário, encosta
    const destino = podeEstar(alvo.x, alvo.y)
      ? alvo
      : (pontoLivrePerto(alvo.x, alvo.y, 8) || alvo);

    if (linhaLivre(pos, destino)) return [destino];

    const inicio = celulaPrincipalPertoDe(pos.x, pos.y);
    if (!inicio) return [destino];
    let fim = celulaPrincipalPertoDe(destino.x, destino.y);
    const alcancavel = podeEstar(destino.x, destino.y) &&
      Math.abs((fim[0] + 0.5) * GRELHA - destino.x) < 2 &&
      Math.abs((fim[1] + 0.5) * GRELHA - destino.y) < 2;

    const anterior = new Int32Array(cols * lins).fill(-1);
    const visto = new Uint8Array(cols * lins);
    const fila = [[inicio[0], inicio[1]]];
    const s = idx(inicio[0], inicio[1]);
    let t = fim ? idx(fim[0], fim[1]) : -1;
    visto[s] = 1;

    const vizinhos = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    let encontrado = t === -1 ? false : (t === s);
    for (let cabeca = 0; cabeca < fila.length && !encontrado; cabeca++) {
      const [i, j] = fila[cabeca];
      for (const [di, dj] of vizinhos) {
        const ni = i + di, nj = j + dj;
        if (!dentro(ni, nj)) continue;
        const k = idx(ni, nj);
        if (visto[k] || !mapa[k]) continue;
        // não cortar esquinas: numa diagonal, os dois lados têm de estar livres
        if (di !== 0 && dj !== 0) {
          if (!mapa[idx(i + di, j)] || !mapa[idx(i, j + dj)]) continue;
        }
        visto[k] = 1;
        anterior[k] = idx(i, j);
        if (k === t) { encontrado = true; break; }
        fila.push([ni, nj]);
      }
    }

    if (!encontrado) {
      // destino inalcançável (ex.: bolha livre do outro lado de uma parede):
      // vai até à célula ALCANÇÁVEL mais próxima do destino
      let melhorK = -1;
      let melhorD = Infinity;
      for (let k = 0; k < visto.length; k++) {
        if (!visto[k]) continue;
        const i = k % cols;
        const j = Math.floor(k / cols);
        const dx = (i + 0.5) * GRELHA - destino.x;
        const dy = (j + 0.5) * GRELHA - destino.y;
        const d = dx * dx + dy * dy;
        if (d < melhorD) { melhorD = d; melhorK = k; }
      }
      if (melhorK < 0) return [destino];
      t = melhorK;
    }

    const bruto = [];
    for (let k = t; k !== -1; k = anterior[k]) {
      bruto.push({ x: (k % cols + 0.5) * GRELHA, y: (Math.floor(k / cols) + 0.5) * GRELHA });
      if (k === s) break;
    }
    bruto.reverse();

    const pontos = [];
    let actual = { x: pos.x, y: pos.y };
    let i = 0;
    while (i < bruto.length) {
      let melhor = i;
      for (let j = bruto.length - 1; j > i; j--) {
        if (linhaLivre(actual, bruto[j])) { melhor = j; break; }
      }
      actual = bruto[melhor];
      // só entra na fila quem está em zona livre
      if (podeEstar(actual.x, actual.y)) pontos.push(actual);
      i = melhor + 1;
    }
    if (podeEstar(destino.x, destino.y) && encontrado && alcancavel) pontos.push(destino);
    return pontos.length ? pontos : [destino];
  }

  return {
    obstaculos: lista,
    raio,
    carregarGrelha,
    temGrelha: () => !!grelha,
    podeEstar,
    pontoLivrePerto,
    pontoAlcancavel,
    mover,
    caminho,
    linhaLivre
  };
}

/** Constrói a lista de obstáculos a partir do CONFIG (recurso sem mapa). */
export function obstaculosDoConfig(CONFIG) {
  const lista = (CONFIG.obstaculos || []).slice();
  for (const m of CONFIG.mesasBar) {
    lista.push({ x1: m.x - 4.2, y1: m.y - 3.2, x2: m.x + 4.2, y2: m.y + 3.0, nome: "mesa" + m.n });
  }
  lista.push({ x1: 56, y1: 52, x2: 78, y2: 65, nome: "sueca" });
  return lista;
}
