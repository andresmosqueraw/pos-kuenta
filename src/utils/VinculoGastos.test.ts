import { describe, expect, it } from 'vitest';
import { empleadoDeConcepto, nombreEnTurno, proveedorDeGasto } from './VinculoGastos';

const proveedores = [
  { nombre: 'Fama' },
  { nombre: 'Coca-Cola' },
  { nombre: 'Salsamentaria García' },
  { nombre: 'Megafruver' },
  { nombre: 'Megafruver Gedeón' },
];

describe('nombreEnTurno', () => {
  it('saca el nombre de un turno de la libreta', () => {
    expect(nombreEnTurno('T. Adriana')).toBe('Adriana');
    expect(nombreEnTurno('Turno Patricia')).toBe('Patricia');
    expect(nombreEnTurno('T-Alex')).toBe('Alex');
  });

  it('no inventa nombre en los pagos generales', () => {
    expect(nombreEnTurno('T. Empleados')).toBeNull();
    expect(nombreEnTurno('Turnos')).toBeNull();
    expect(nombreEnTurno('T. Empleadas')).toBeNull();
    expect(nombreEnTurno('Turnos martes')).toBeNull();
    expect(nombreEnTurno('Tomate')).toBeNull();
  });
});

describe('empleadoDeConcepto', () => {
  const empleados = [{ nombre: 'Adriana Nieto' }, { nombre: 'Alex Pérez' }, { nombre: 'Ana López' }, { nombre: 'Ana Ruiz' }];

  it('encuentra al empleado por su primer nombre', () => {
    expect(empleadoDeConcepto('T. Adriana', empleados)?.nombre).toBe('Adriana Nieto');
    expect(empleadoDeConcepto('T. Alex', empleados)?.nombre).toBe('Alex Pérez');
  });

  it('no adivina si hay dos con el mismo nombre', () => {
    expect(empleadoDeConcepto('T. Ana', empleados)).toBeNull();
  });
});

describe('proveedorDeGasto', () => {
  it('reconoce el proveedor por el concepto de la libreta', () => {
    expect(proveedorDeGasto({ proveedor: null, concepto: 'Fama' }, proveedores)?.nombre).toBe('Fama');
    expect(proveedorDeGasto({ proveedor: null, concepto: 'coca cola' }, proveedores)?.nombre).toBe('Coca-Cola');
    expect(proveedorDeGasto({ proveedor: null, concepto: 'Salsamentaria' }, proveedores)?.nombre).toBe('Salsamentaria García');
  });

  it('prefiere el nombre exacto y no adivina entre varios', () => {
    expect(proveedorDeGasto({ proveedor: null, concepto: 'Megafruver' }, proveedores)?.nombre).toBe('Megafruver');
    expect(proveedorDeGasto({ proveedor: null, concepto: 'Pollo' }, proveedores)).toBeNull();
  });

  it('usa el proveedor anotado si lo hay', () => {
    expect(proveedorDeGasto({ proveedor: 'FAMA', concepto: 'Carne' }, proveedores)?.nombre).toBe('Fama');
  });
});
