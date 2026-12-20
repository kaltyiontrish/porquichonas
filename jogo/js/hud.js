/* =====================================================================
   HUD — pontos, desastres, mãos (minis + calor), estado da Sueca e avisos.
   ===================================================================== */

export function criarHud(root, config, cfgMini) {
  const limiteCalor = (cfgMini && cfgMini.estados && cfgMini.estados[2]) ? cfgMini.estados[2].ate : 24;
  const barra = document.createElement("div");
  barra.className = "hud";
  barra.innerHTML = `
    <img class="hud-logo" src="assets/logo.png" alt="Porquichonas" draggable="false">
    <div class="hud-bloco hud-pontos">
      <span class="rotulo">Pontos</span><strong id="hud-pontos">0</strong>
    </div>
    <div class="hud-bloco hud-desastres" id="hud-desastres" title="Clientes perdidos"></div>
    <div class="hud-bloco hud-maos">
      <span class="rotulo">Mãos</span>
      <div class="maos" id="hud-maos"></div>
    </div>
    <div class="hud-bloco hud-sueca" id="hud-sueca">
      <span class="rotulo">Sueca</span><span id="hud-sueca-txt">—</span>
    </div>
    <button class="hud-btn" id="hud-largar" type="button" title="Largar minis (ficam quentes)">Largar</button>
  `;
  root.appendChild(barra);

  const $pontos = barra.querySelector("#hud-pontos");
  const $desastres = barra.querySelector("#hud-desastres");
  const $maos = barra.querySelector("#hud-maos");
  const $sueca = barra.querySelector("#hud-sueca-txt");
  const $suecaBloco = barra.querySelector("#hud-sueca");
  const $largar = barra.querySelector("#hud-largar");

  const api = {
    elemento: barra,

    pontos(valor) {
      $pontos.textContent = valor;
      $pontos.classList.remove("pulso");
      void $pontos.offsetWidth;
      $pontos.classList.add("pulso");
    },

    desastres(n) {
      $desastres.innerHTML = "";
      for (let i = 0; i < config.maxDesastres; i++) {
        const d = document.createElement("span");
        d.className = "desastre" + (i < n ? " usado" : "");
        d.textContent = "🍺";
        $desastres.appendChild(d);
      }
    },

    /** mao = [{idade, estado}] */
    maos(mao) {
      $maos.innerHTML = "";
      for (const m of mao) {
        const d = document.createElement("div");
        d.className = "mini estado-" + m.estado;
        d.innerHTML = `<img src="assets/mini_ico.png" alt="mini ${m.estado}">
                       <span class="calor"><i style="width:${Math.min(100, (m.idade / limiteCalor) * 100)}%"></i></span>`;
        $maos.appendChild(d);
      }
      if (!mao.length) $maos.innerHTML = '<span class="vazio">vazias</span>';
      $largar.disabled = !mao.length;
    },

    sueca(texto, destaque) {
      $sueca.textContent = texto;
      $suecaBloco.classList.toggle("tua-vez", !!destaque);
    },

    aoLargar(cb) {
      $largar.addEventListener("click", cb);
    }
  };

  api.desastres(0);
  api.maos([]);
  return api;
}
