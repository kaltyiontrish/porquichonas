/* =====================================================================
   AVISO DE CAFÉ — quando o jogador está na mesa de Sueca, os clientes do
   bar continuam a chegar. Este aviso aparece por cima do painel para não
   ser preciso adivinhar que há gente à espera. Com a mesa aberta fica
   compacto (só o número) para não tapar as cartas da mão.
   ===================================================================== */

import { el } from "./util.js";

export function criarAvisoCafe(root) {
  const caixa = el("div", "alerta-cafe");
  caixa.hidden = true;
  root.appendChild(caixa);

  let compacto = false;

  return {
    elemento: caixa,

    /** espera = clientes de bar à espera; total = minis em mão */
    atualizar(visivel, espera, minis, modoCompacto) {
      if (modoCompacto !== undefined) compacto = !!modoCompacto;
      caixa.classList.toggle("compacto", compacto);

      if (!visivel || espera === 0) {
        if (!caixa.hidden) caixa.hidden = true;
        return;
      }

      let html;
      if (compacto) {
        html = `⚠ ${espera}`;
        caixa.title = `${espera} cliente${espera === 1 ? "" : "s"} à espera no café — ` +
          (minis > 0 ? "sai e serve" : "sai e vai buscar minis");
        caixa.setAttribute("aria-label", caixa.title);
      } else {
        const texto = espera === 1
          ? "1 cliente à espera no café"
          : `${espera} clientes à espera no café`;
        const dica = minis > 0 ? "sai e serve" : "sai e vai buscar minis";
        html = `⚠ ${texto} — ${dica}`;
        caixa.removeAttribute("aria-label");
        caixa.removeAttribute("title");
      }
      if (caixa.innerHTML !== html) caixa.innerHTML = html;
      if (caixa.hidden) caixa.hidden = false;
    }
  };
}
