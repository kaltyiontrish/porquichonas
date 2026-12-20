/* Utilitários pequenos: tempo, matemática, aleatoriedade. */

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const aleatorio = (a, b) => a + Math.random() * (b - a);

export const escolher = (lista) => lista[Math.floor(Math.random() * lista.length)];

/** Move (x,y) em direção a (tx,ty) a `vel` %/s. Devolve true quando chega. */
export function moverPara(pos, alvo, vel, dt) {
  const dx = alvo.x - pos.x;
  const dy = alvo.y - pos.y;
  const d = Math.hypot(dx, dy);
  const passo = vel * dt;
  if (d <= passo || d < 0.35) {
    pos.x = alvo.x;
    pos.y = alvo.y;
    return true;
  }
  pos.x += (dx / d) * passo;
  pos.y += (dy / d) * passo;
  return false;
}

/** Cria um elemento com classe e (opcionalmente) conteúdo. */
export function el(tag, classe, html) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (html != null) e.innerHTML = html;
  return e;
}
