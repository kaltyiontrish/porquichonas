/**
 * mesa.mjs — ponte para quem usa módulos ES (o GDD pede "módulos ES").
 *
 * O módulo verdadeiro (mesa.js) é um script clássico, para que o
 * docs/mesa-demo.html abra por file:// sem servidor. Este ficheiro
 * carrega-o e reexporta a API.
 *
 * Uso:
 *   import { criarMesa } from './mesa.mjs';
 *
 * Requer que a página seja servida por HTTP (módulos ES não correm em
 * file:// por causa da política de origem).
 */
import './mesa.js';

const criarMesa = globalThis.criarMesa;

export { criarMesa };
export default criarMesa;
