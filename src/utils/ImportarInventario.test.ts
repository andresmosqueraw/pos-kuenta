import { describe, expect, it } from 'vitest';
import { emparejarInventario, leerFilasInventario } from './ImportarInventario';

const plantilla = [
  ['Nombre del producto o servicio*', 'sku', 'Unidad de medida', 'Descripcion (opcional)', 'precio de venta antes de impuestos', 'Saldo inicial - stock', 'Costo total del saldo inicial'],
  ['Pantalones Dicxus', null, 'Unidad', null, 110000, 150, 16500000],
  ['Conjunto de jeans y chaketa', null, 'Unidad', null, 185000, 21, 2000000],
  ['Gorra nueva', null, 'Unidad', null, 30000, 5, null],
  [null, null, null, null, null, null, null],
];

describe('importar inventario', () => {
  it('lee la plantilla con saldo inicial y costo total', () => {
    const { filas, avisos } = leerFilasInventario([plantilla]);

    expect(filas).toHaveLength(3);
    expect(filas[0]).toMatchObject({ nombre: 'Pantalones Dicxus', stock: 150, precio: 110000, costo: null });
    expect(filas[1]?.costo).toBeCloseTo(95238.1, 1);
    expect(avisos[0]).toMatch(/igual al precio/);
  });

  it('lee un Excel simple con números en texto', () => {
    const { filas } = leerFilasInventario([[['Producto', 'Cantidad', 'Costo'], ['Coca-Cola', '1.200', '$ 2.500']]]);

    expect(filas[0]).toMatchObject({ nombre: 'Coca-Cola', stock: 1200, costo: 2500, precio: null });
  });

  it('empareja por nombre, tolera errores pequeños y marca los nuevos', () => {
    const { filas } = leerFilasInventario([plantilla]);
    const r = emparejarInventario(filas, [
      { productoId: 1, nombre: 'Pantalones  Dicxus', stock: null },
      { productoId: 2, nombre: 'Conjunto de jeans y chaqueta', stock: 3 },
    ]);

    expect(r.map(f => [f.productoId, f.coincidencia])).toEqual([[1, 'exacta'], [2, 'parecida'], [null, 'nuevo']]);
    expect(r[1]?.stockActual).toBe(3);
  });

  it('avisa si no encuentra las columnas', () => {
    expect(leerFilasInventario([[['a', 'b'], ['x', 1]]]).avisos[0]).toMatch(/No encontré/);
  });
});
