/** Quita tildes y pasa a minúsculas para comparar textos en la búsqueda. */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
