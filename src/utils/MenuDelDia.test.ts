import { describe, expect, it } from 'vitest';
import { menusParaMostrar, negocioDelLocal, seccionesConPlatos } from './MenuDelDia';

describe('negocioDelLocal', () => {
  it('reconoce Ana y Anita y deja fuera los demás locales', () => {
    expect(negocioDelLocal('Ana Gourmet')).toBe('ana');
    expect(negocioDelLocal('Anita Gourmet')).toBe('anita');
    expect(negocioDelLocal('  anita gourmet ')).toBe('anita');
    expect(negocioDelLocal('Rica Arepa')).toBeNull();
    expect(negocioDelLocal('Anastasia')).toBeNull();
    expect(negocioDelLocal(null)).toBeNull();
  });
});

describe('seccionesConPlatos', () => {
  it('omite secciones vacías y pone el precio del churrasquito', () => {
    const s = seccionesConPlatos({ entradas: ['Fruta'], proteinas: ['Pollo dorado', 'Churrasquito'], principios: [], churrasquito: 30000 });

    expect(s).toEqual([
      { titulo: 'Entradas', platos: ['Fruta'] },
      { titulo: 'Proteínas', platos: ['Pollo dorado', 'Churrasquito ($30 mil)'] },
    ]);
  });
});

describe('menusParaMostrar', () => {
  const base = { nombre: '', fecha: '2027-01-02', fecha_texto: '', confirmado: false, mensaje: '', imagenes: [] };

  it('Anita en fin de semana: primero el ejecutivo y luego el casero', () => {
    const m = menusParaMostrar({ ...base, negocio: 'anita', menu: { precio_menu: 18000, entradas: ['Fruta'], ejecutivo: { precio_menu: 21000, entradas: ['Fruta'] } } });

    expect(m.map(x => [x.titulo, x.precio])).toEqual([['Menú ejecutivo', 21000], ['Menú casero', 18000]]);
  });

  it('Ana: un solo menú ejecutivo', () => {
    const m = menusParaMostrar({ ...base, negocio: 'ana', menu: { precio_menu: 21000, jugos: ['Mora'] } });

    expect(m.map(x => x.titulo)).toEqual(['Menú ejecutivo']);
  });
});
