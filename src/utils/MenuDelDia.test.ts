import { describe, expect, it } from 'vitest';
import { negocioDelLocal } from './MenuDelDia';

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
