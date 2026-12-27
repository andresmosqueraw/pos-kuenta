import { describe, expect, it } from 'vitest';
import { armarFactura, armarNotaCredito, precioSinImpuesto, validarCliente } from './FacturaElectronica';

const items = [
  { productoId: 7, nombre: 'Almuerzo', cantidad: 2, precioUnitario: 16200 },
  { productoId: null, nombre: 'Jugo', cantidad: 1, precioUnitario: 5400 },
];

describe('factura electrónica', () => {
  it('quita el impuesto incluido en el precio', () => {
    expect(precioSinImpuesto(10800, 8)).toBe(10000);
    expect(precioSinImpuesto(119000, 19)).toBe(100000);
    expect(precioSinImpuesto(5000, 0)).toBe(5000);
  });

  it('factura a consumidor final con impoconsumo', () => {
    const f = armarFactura({ referencia: 'V1', cliente: { tipo: 'consumidor_final' }, items, impuesto: { codigo: '04', tarifa: 8 }, metodoPago: 'efectivo', municipio: '11001' });

    expect(f.customer).toMatchObject({ identification: '222222222222', names: 'Consumidor Final', legal_organization_code: '2' });
    expect(f.items[0]).toMatchObject({ code_reference: 'P7', quantity: '2.00', price: '15000.00', taxes: [{ code: '04', rate: '8.00' }] });
    expect(f.items[1]?.code_reference).toBe('I2');
    expect(f.payment_details[0]).toMatchObject({ payment_method_code: '10', amount: '37800.00' });
    expect(f.send_email).toBe(false);
    expect(f.cash_rounding_amount).toBeUndefined();
  });

  it('manda como redondeo los centavos que se pierden al quitar el impuesto', () => {
    const f = armarFactura({
      referencia: 'V3',
      cliente: { tipo: 'consumidor_final' },
      items: [{ productoId: 1, nombre: 'Plato', cantidad: 2, precioUnitario: 19000 }, { productoId: 2, nombre: 'Icopor', cantidad: 1, precioUnitario: 1000 }],
      impuesto: { codigo: '04', tarifa: 8 },
      metodoPago: 'efectivo',
      municipio: '11001',
    });

    // Validado así en el sandbox de Factus (SETP990050052): total 39.000 con redondeo de 0,01
    expect(f.payment_details[0]?.amount).toBe('39000.00');
    expect(f.cash_rounding_amount).toBe('0.01');
  });

  it('factura a una empresa con NIT y la envía por correo', () => {
    const f = armarFactura({
      referencia: 'V2',
      cliente: { tipo: 'cliente', documento: '31', numero: '900123456', nombre: 'Empresa SAS', correo: 'a@b.co' },
      items,
      impuesto: { codigo: null, tarifa: 0 },
      metodoPago: 'nequi',
      municipio: '11001',
    });

    expect(f.customer).toMatchObject({ legal_organization_code: '1', company: 'Empresa SAS', email: 'a@b.co' });
    expect(f.items[0]).toMatchObject({ price: '16200.00', taxes: [{ code: '01', rate: '0.00' }] });
    expect(f.payment_details[0]?.payment_method_code).toBe('47');
    expect(f.send_email).toBe(true);
  });

  it('factura global con pagos en efectivo y por transferencia', () => {
    const f = armarFactura({
      referencia: 'G1',
      cliente: { tipo: 'consumidor_final' },
      items: [{ productoId: 1, nombre: 'Arepa', cantidad: 2, precioUnitario: 19000 }, { productoId: 2, nombre: 'Gaseosa', cantidad: 1, precioUnitario: 4500 }],
      impuesto: { codigo: '04', tarifa: 8 },
      metodoPago: 'efectivo',
      pagos: [{ metodo: 'efectivo', monto: 30000 }, { metodo: 'nequi', monto: 8000 }, { metodo: 'daviplata', monto: 4500 }],
      municipio: '76001',
      observacion: 'Ventas del día',
    });

    // Validado así en el sandbox de Factus (SETP990050350): un pago por cada medio
    expect(f.payment_details).toEqual([
      { payment_form: '1', payment_method_code: '10', amount: '30000.00' },
      { payment_form: '1', payment_method_code: '47', amount: '12500.00' },
    ]);
    expect(f.observation).toBe('Ventas del día');
  });

  it('nota crédito por el total que calcula la DIAN, sin redondeo', () => {
    const n = armarNotaCredito({
      referencia: 'NC1',
      numeroFactura: 'SETP990050350',
      concepto: '2',
      cliente: { tipo: 'consumidor_final' },
      items: [{ productoId: 1, nombre: 'Arepa', cantidad: 2, precioUnitario: 19000 }],
      impuesto: { codigo: '04', tarifa: 8 },
      metodoPago: 'efectivo',
      municipio: '76001',
      motivo: 'Venta #5 anulada: error al cobrar',
    });

    // Validado en el sandbox (NC3203): Factus pide 37.999,99 para 2 × 19.000 con INC 8 %
    expect(n).toMatchObject({ correction_concept_code: '2', customization_id: '20', bill_number: 'SETP990050350' });
    expect(n.payment_details[0]?.amount).toBe('37999.99');
    expect(n.items[0]).toMatchObject({ price: '17592.59', note: '', taxes: [{ code: '04', rate: '8.00' }] });
    expect('cash_rounding_amount' in n).toBe(false);
  });

  it('valida los datos del cliente', () => {
    expect(validarCliente({ tipo: 'consumidor_final' })).toBeNull();
    expect(validarCliente({ tipo: 'cliente', documento: '13', numero: '1.020.333', nombre: 'Ana' })).toMatch(/sin puntos/);
    expect(validarCliente({ tipo: 'cliente', documento: '13', numero: '1020333', nombre: 'Ana Ruiz', correo: 'x' })).toMatch(/correo/);
    expect(validarCliente({ tipo: 'cliente', documento: '13', numero: '1020333', nombre: 'Ana Ruiz' })).toBeNull();
  });
});
