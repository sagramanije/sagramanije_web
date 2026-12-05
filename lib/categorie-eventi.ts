export const CATEGORIE_EVENTO = ["Sagra", "Evento", "Mercatini", "Altro"] as const;

export function categoriaStandard(categoria: string | null) {
  const valore = categoria?.trim().toLowerCase();
  return CATEGORIE_EVENTO.find((opzione) => opzione.toLowerCase() === valore);
}

export function formatCategoria(categoria: string): string {
  return categoria.trim().replace(/^./u, (iniziale) => iniziale.toUpperCase());
}
