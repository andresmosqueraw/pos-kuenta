import { describe, expect, it } from 'vitest';
import { adivinarCategoria } from './CategoriaGasto';

describe('adivinarCategoria', () => {
  it('reconoce pagos a trabajadores de la libreta', () => {
    for (const c of ['T. Angie', 'Turnos', 'Turnos empleados', 'Angie turno', 'T-Ana', 'Pago Antonio', 'Empleados']) {
      expect(adivinarCategoria(c)).toBe('nomina');
    }
  });

  it('no confunde tallas de bolsa con turnos', () => {
    expect(adivinarCategoria('T 19')).toBe('proveedor');
  });

  it('separa gaseosa de aseo', () => {
    expect(adivinarCategoria('Gaseosas')).toBe('proveedor');
    expect(adivinarCategoria('Aseo')).toBe('aseo');
  });

  it('reconoce arriendo, servicios, transporte y arreglos', () => {
    expect(adivinarCategoria('Arriendo')).toBe('arriendo');
    expect(adivinarCategoria('ETB')).toBe('servicios');
    expect(adivinarCategoria('Gasolina carro')).toBe('transporte');
    expect(adivinarCategoria('Arreglo nevera')).toBe('mantenimiento');
  });

  it('lo demás es compra a proveedor', () => {
    expect(adivinarCategoria('Pollo')).toBe('proveedor');
    expect(adivinarCategoria('Fama')).toBe('proveedor');
  });
});
