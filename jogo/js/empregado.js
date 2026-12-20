/* =====================================================================
   EMPREGADO — o Vitó: anda pelo café com as minis nas mãos.
   A folha de sprites tem 7 linhas (0 a 6 minis) x 6 frames de caminhada.
   ===================================================================== */

import { clamp } from "./util.js";

/** Estado de frescura (1 muito fresca … 4 quente) a partir da idade. */
export function estadoDaMini(idade, cfgMini) {
  for (const faixa of cfgMini.estados) {
    if (idade < faixa.ate) return faixa.estado;
  }
  return 4;
}

export function criarEmpregado(cena, cfg, cfgMini, agora, colisao) {
  const img = document.createElement("img");
  img.className = "empregado";
  img.src = "assets/empregado/minis_0/1.png";
  img.alt = "Vitó";
  img.draggable = false;
  img.style.height = cfg.altura + "%";
  cena.camadaEntidades.appendChild(img);

  // pré-carrega os 42 frames (7 linhas x 6)
  const frames = [];
  for (let n = 0; n <= cfg.maxMinis; n++) {
    frames[n] = [];
    for (let f = 1; f <= 6; f++) {
      const im = new Image();
      im.src = `assets/empregado/minis_${n}/${f}.png`;
      frames[n].push(im);
    }
  }

  const mim = {
    elemento: img,
    x: 24,
    y: 70,
    alvo: null,
    aAndar: false,
    minis: [],            // [{ t: instante (s) }]
    fila: [],             // pontos do caminho por percorrer
    frame: 1,
    acumulaFrame: 0,

    irPara(x, y) {
      const destino = { x: clamp(x, 1, 99), y: clamp(y, 6, 97) };
      // procura caminho (contorna balcão e mesas) e guarda os pontos
      this.fila = colisao ? colisao.caminho({ x: this.x, y: this.y }, destino) : [destino];
      this.alvo = this.fila.shift() || destino;
      this.aAndar = true;
    },

    parar() {
      this.alvo = null;
      this.aAndar = false;
      this.frame = 1;
      this.desenhar();
    },

    chegou() {
      return !this.alvo;
    },

    /** Carrega mais um mini. false = mãos cheias. */
    darMini() {
      if (this.minis.length >= cfg.maxMinis) return false;
      this.minis.push({ t: agora() });
      return true;
    },

    /** Entrega o mini mais antigo (FIFO). */
    servirMini() {
      if (!this.minis.length) return null;
      const mini = this.minis.shift();
      const idade = agora() - mini.t;
      return { idade, estado: estadoDaMini(idade, cfgMini) };
    },

    limparMao() {
      const n = this.minis.length;
      this.minis = [];
      this.desenhar();
      return n;
    },

    /** [{idade, estado}] para o HUD das mãos. */
    maoAgora() {
      return this.minis.map((m) => {
        const idade = agora() - m.t;
        return { idade, estado: estadoDaMini(idade, cfgMini) };
      });
    },

    atualizar(dt) {
      if (this.alvo) {
        const chegou = colisao
          ? colisao.mover(this, this.alvo, cfg.velocidade, dt)
          : true;
        if (chegou) {
          if (this.fila && this.fila.length) {
            this.alvo = this.fila.shift();
          } else {
            this.alvo = null;
            this.aAndar = false;
            this.frame = 1;
          }
        }
        if (this.alvo) {
          this.acumulaFrame += dt * 1000;
          if (this.acumulaFrame >= cfg.intervaloFrame) {
            this.acumulaFrame = 0;
            this.frame = (this.frame % 6) + 1;
          }
        }
      }
      this.desenhar();
    },

    desenhar() {
      const linha = Math.min(this.minis.length, cfg.maxMinis);
      const src = `assets/empregado/minis_${linha}/${this.frame}.png`;
      if (img.getAttribute("src") !== src) img.src = src;
      img.style.left = this.x + "%";
      img.style.top = this.y + "%";
      const maisVelho = this.minis[0];
      const quente = maisVelho
        ? estadoDaMini(agora() - maisVelho.t, cfgMini) === 4
        : false;
      img.classList.toggle("minis-quentes", quente);
      img.classList.toggle("a-andar", this.aAndar);
    }
  };

  return mim;
}
