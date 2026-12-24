// Imagen por defecto de cada producto: su foto propia (por id) o, si no tiene, según su nombre

import { PRODUCTOS_CON_FOTO } from './FotosProductos';

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim();
}

// ---------------------------------------------------------------------
// Imagen por defecto de cada producto (cuando el local no ha subido foto)
//
// Primero una foto de /public si de verdad muestra el producto; si no hay
// una foto que corresponda, una ilustración con el emoji del producto en
// vez de una foto equivocada. Las reglas van de la más específica a la más
// general y gana la primera que coincide con el nombre (sin tildes).
// ---------------------------------------------------------------------

type Fondo = 'comida' | 'bebida' | 'dulce' | 'ropa' | 'otro';

type ReglaImagen = { patron: RegExp; foto?: string; emoji?: string; fondo?: Fondo };

const FONDOS: Record<Fondo, [string, string]> = {
  comida: ['#fde7c8', '#f7c68f'],
  bebida: ['#d6ecfa', '#a9d2f0'],
  dulce: ['#fbdbe6', '#f3b3c9'],
  ropa: ['#e4e1f5', '#c3bce8'],
  otro: ['#e7e5e4', '#cfcbc8'],
};

const REGLAS_IMAGEN: ReglaImagen[] = [
  // Ropa (boutique)
  { patron: /chaqueta/, emoji: '🧥', fondo: 'ropa' },
  { patron: /vestido|falda|enterizo/, emoji: '👗', fondo: 'ropa' },
  { patron: /pantalon|jean|short/, emoji: '👖', fondo: 'ropa' },
  { patron: /blusa|camiseta|body/, emoji: '👚', fondo: 'ropa' },

  // Empaques y servicios
  { patron: /icopor|desechable/, emoji: '🥡', fondo: 'otro' },
  { patron: /microondas/, emoji: '♨️', fondo: 'otro' },

  // Almuerzos (fotos propias)
  { patron: /plato ejecutivo sin sopa para llevar|plato ejecutivo para llevar/, foto: '/products/plato-ejecutivo-sin-sopa-para-llevar.png' },
  { patron: /plato ejecutivo sin sopa/, foto: '/products/plato-ejecutivo-sin-sopa.png' },
  { patron: /plato ejecutivo/, foto: '/products/plato-ejecutivo.png' },
  { patron: /plato casero sin sopa para llevar|plato casero para llevar/, foto: '/products/plato-casero-sin-sopa-para-llevar.png' },
  { patron: /plato casero sin sopa/, foto: '/products/plato-casero-sin-sopa.png' },
  { patron: /plato casero/, foto: '/products/plato-casero.png' },

  // Bebidas
  { patron: /cerveza|poker|club colombia|^andina/, emoji: '🍺', fondo: 'bebida' },
  { patron: /coca.?cola/, foto: '/products-old/refreshing-cola.png' },
  { patron: /postobon|h2o|gaseosa/, emoji: '🥤', fondo: 'bebida' },
  { patron: /mr\.? tea|te frio/, foto: '/products-old/iced-tea.png' },
  { patron: /jugo hit/, emoji: '🧃', fondo: 'bebida' },
  { patron: /jugo naranja|jugo adicional/, foto: '/products-old/glass-of-orange-juice.png' },
  { patron: /jugo.*en leche/, emoji: '🥛', fondo: 'bebida' },
  { patron: /jugo/, emoji: '🧃', fondo: 'bebida' },
  { patron: /limonada/, emoji: '🍋', fondo: 'bebida' },
  { patron: /milo frio/, emoji: '🥛', fondo: 'bebida' },
  { patron: /aromatica/, emoji: '🍵', fondo: 'bebida' },
  { patron: /milo|^chocolate/, emoji: '☕', fondo: 'bebida' },
  { patron: /cafe con leche/, foto: '/products-old/latte-coffee.png' },
  { patron: /tinto|cafe/, emoji: '☕', fondo: 'bebida' },
  { patron: /^agua|botella de agua/, foto: '/products-old/bottled-water.png' },

  // Desayunos
  { patron: /changua/, emoji: '🥣', fondo: 'comida' },
  { patron: /caldo/, foto: '/products-old/caldo.png' },
  { patron: /sopa/, foto: '/products-old/sopa.png' },
  { patron: /desayuno completo/, foto: '/products-old/desayuno.png' },
  { patron: /calentado|mini paisa/, emoji: '🍛', fondo: 'comida' },
  { patron: /chorizo|salchicha/, emoji: '🌭', fondo: 'comida' },
  { patron: /huevo cocinado|huevos en agua/, emoji: '🥚', fondo: 'comida' },
  { patron: /^huevos? con arepa/, foto: '/products-old/huevos.png' },
  { patron: /arepa/, emoji: '🫓', fondo: 'comida' },
  { patron: /monona/, emoji: '🍳', fondo: 'comida' },
  { patron: /huevo/, foto: '/products-old/huevos.png' },
  { patron: /arroz con leche/, emoji: '🍮', fondo: 'dulce' },
  { patron: /arroz/, foto: '/products-old/arroz.png' },
  { patron: /\bpan\b/, emoji: '🍞', fondo: 'comida' },

  // Especiales y carnes
  { patron: /churras|lomo/, foto: '/products/plato-especial.png' },
  { patron: /maduro|patacon|tajada|tostada|banano/, emoji: '🍌', fondo: 'comida' },
  { patron: /mojarra|trucha|pescado/, emoji: '🐟', fondo: 'comida' },
  { patron: /pechuga|pollo/, emoji: '🍗', fondo: 'comida' },
  { patron: /bistek|carne asada|sobrebarriga/, emoji: '🥩', fondo: 'comida' },
  { patron: /costilla|bofe|proteina/, emoji: '🍖', fondo: 'comida' },
  { patron: /chuzo/, emoji: '🍢', fondo: 'comida' },

  // Fritos, plátano y acompañamientos
  { patron: /empanada/, emoji: '🥟', fondo: 'comida' },
  { patron: /papas? a la francesa/, foto: '/products-old/crispy-french-fries.png' },
  { patron: /papa/, emoji: '🥔', fondo: 'comida' },
  { patron: /yuca/, emoji: '🍠', fondo: 'comida' },
  { patron: /choclo|mazorca/, emoji: '🌽', fondo: 'comida' },
  { patron: /jamon/, emoji: '🥓', fondo: 'comida' },
  { patron: /queso/, emoji: '🧀', fondo: 'comida' },
  { patron: /ensalada/, emoji: '🥗', fondo: 'comida' },

  // Postres y frutas
  { patron: /gelatina/, emoji: '🍧', fondo: 'dulce' },
  { patron: /torta/, foto: '/products-old/chocolate-cake-slice.png' },
  { patron: /fruta/, foto: '/products/fruta.png' },
];

const IMAGEN_GENERICA = { emoji: '🍽️', fondo: 'otro' as Fondo };

/** Ilustración (SVG en data URL) con el emoji del producto sobre un fondo suave. */
function ilustracion(emoji: string, fondo: Fondo): string {
  const [c1, c2] = FONDOS[fondo];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>`
    + `<rect width="200" height="200" fill="url(#g)"/>`
    + `<text x="100" y="104" font-size="104" text-anchor="middle" dominant-baseline="middle" `
    + `font-family="'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif">${emoji}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Imagen por defecto del producto según su nombre: una foto que corresponda
 * o, si no hay, la ilustración con su emoji.
 */
export function asignarImagenAProducto(nombreProducto: string, productoId?: number): string {
  if (productoId !== undefined && PRODUCTOS_CON_FOTO.has(productoId)) {
    return `/products/fotos/p${productoId}.webp`;
  }
  const n = norm(nombreProducto);
  const regla = REGLAS_IMAGEN.find(r => r.patron.test(n));
  if (regla?.foto) {
    return regla.foto;
  }
  return ilustracion(regla?.emoji ?? IMAGEN_GENERICA.emoji, regla?.fondo ?? IMAGEN_GENERICA.fondo);
}
