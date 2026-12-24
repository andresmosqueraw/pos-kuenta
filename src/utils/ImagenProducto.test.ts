import { describe, expect, it } from 'vitest';
import { asignarImagenAProducto } from './ImagenProducto';

const emojiDe = (nombre: string) => {
  const img = asignarImagenAProducto(nombre);
  return img.startsWith('data:') ? decodeURIComponent(img).match(/>([^<]+)<\/text>/)?.[1] : img;
};

describe('asignarImagenAProducto', () => {
  it('usa la foto cuando corresponde', () => {
    expect(emojiDe('Plato ejecutivo sin sopa para llevar')).toBe('/products/plato-ejecutivo-sin-sopa-para-llevar.png');
    expect(emojiDe('Churrasquito para llevar')).toBe('/products/plato-especial.png');
    expect(emojiDe('Coca-Cola 400 cc')).toBe('/products-old/refreshing-cola.png');
    expect(emojiDe('Huevos con arepa')).toBe('/products-old/huevos.png');
  });

  it('usa el emoji del producto en vez de una foto equivocada', () => {
    expect(emojiDe('Pan')).toBe('🍞');
    expect(emojiDe('Empanadas')).toBe('🥟');
    expect(emojiDe('Arepa con huevo')).toBe('🫓');
    expect(emojiDe('Tostada con pollo')).toBe('🍌');
    expect(emojiDe('Mojarra especial')).toBe('🐟');
    expect(emojiDe('Aromática')).toBe('🍵');
    expect(emojiDe('Cerveza Poker')).toBe('🍺');
  });

  it('usa íconos de ropa en la boutique', () => {
    expect(emojiDe('Pantalones Dicxus')).toBe('👖');
    expect(emojiDe('Mochos Jeans')).toBe('👖');
    expect(emojiDe('Conjunto de jeans y chaqueta')).toBe('🧥');
    expect(emojiDe('Vestidos Jeans')).toBe('👗');
    expect(emojiDe('Enterizo largo')).toBe('👗');
    expect(emojiDe('Bodys')).toBe('👚');
    expect(emojiDe('Blusa corta manga larga')).toBe('👚');
  });

  it('usa la foto propia del producto cuando la tiene', () => {
    expect(asignarImagenAProducto('Arepa con doble queso y jamón', 79)).toBe('/products/fotos/p79.webp');
    expect(asignarImagenAProducto('Pan', 999_999)).toMatch(/^data:image\/svg/);
  });

  it('tiene una imagen genérica para nombres desconocidos', () => {
    expect(emojiDe('Producto nuevo raro')).toBe('🍽️');
  });
});
