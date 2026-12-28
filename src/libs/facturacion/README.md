# Facturación electrónica

Todos los locales facturan **directo con la DIAN** ("software propio"). Kuenta arma el XML UBL 2.1, lo firma con el certificado del local y lo envía; se paga solo el certificado. La configuración por local está en **Administrar → Configurar facturación electrónica con la DIAN** (`/dashboard/facturacion`).

**Factus** queda en el código como respaldo, pero la app no lo ofrece. Para usarlo en un local hay que cargar sus credenciales `FACTUS_*` en Vercel y cambiarlo en la base de datos:

```sql
update facturacion_local set proveedor = 'factus' where restaurante_id = <id>;
```

El resto de la app usa solo `emitirFactura`, `emitirNotaCredito` y `estadoFacturacion` de `index.ts`.

## Variables del servidor (Vercel)

| Variable | Para qué |
|---|---|
| `FACTURACION_LLAVE` | Llave que cifra certificados, claves y PIN (AES-256-GCM). Se genera con `openssl rand -base64 32`. **Si se pierde, hay que volver a subir todos los certificados.** |
| `CRON_SECRET` | Protege la tarea diaria `/api/cron/facturacion`, que reintenta pendientes y avisa vencimientos. |
| `RESEND_API_KEY`, `FACTURACION_CORREO_DE` | Opcionales: envían al comprador el ZIP con el AttachedDocument. |
| `SUPABASE_SECRET_KEY` | Clave secreta de Supabase (`sb_secret_…`). El conector lee los secretos con ella; también la usa el webhook de Mercado Pago. |

## Pasos por local (NIT)

1. **Certificado digital** (.p12) a nombre del NIT, de una entidad acreditada por la ONAC.
2. **Portal de habilitación de la DIAN** → Facturación electrónica → registrarse como facturador → modalidad **Software propio**. Se crea el software con un nombre y un PIN; la DIAN da el **Software ID** y el **TestSetId**.
3. En Kuenta, dejar el ambiente en **Pruebas**. Llenar los datos del RUT, el Software ID, el PIN y el TestSetId, y subir el certificado.
4. Cargar dos numeraciones de pruebas:
   - Factura: prefijo `SETP`, del 990000000 al 995000000, resolución `18760000001`, con la clave técnica del set de pruebas.
   - Nota crédito: un prefijo propio, por ejemplo `NC`, desde 1.
5. **Enviar set de pruebas** y luego **Consultar resultado**. Cuando el portal muestre el software como *Habilitado*, tocar **La DIAN ya me habilitó**.
6. En la DIAN, pedir la **resolución de numeración** de producción (formulario 1876) y asociar el prefijo al software. En Kuenta, **Rangos en la DIAN** muestra la resolución y la clave técnica; cargarlas como numeración de **Producción**.
7. Cambiar el ambiente a **Producción**.

## Cómo se evita perder o duplicar facturas

- `reservar_numero_dian` entrega el consecutivo con un `UPDATE … RETURNING` atómico, aunque haya varias cajas al mismo tiempo.
- El XML firmado se guarda en Storage (bucket `documentos-dian`) y en `documento_dian` con estado `pendiente` **antes** de enviarlo.
- Si la DIAN no responde, el documento queda `pendiente`. Se consulta por el CUFE con `GetStatus` y, si la DIAN no lo tiene, se reenvía **el mismo XML**; nunca se genera otro número. Lo reintentan `after()` al emitir, el botón **Reintentar** y el cron diario.
- Una factura `pendiente` cuenta como facturada: no se puede facturar de nuevo ni anular sin nota crédito.
- Un SOAP Fault `s:Client` (certificado o software no reconocido) es un rechazo, no una caída.

## Pendiente

- Documento equivalente POS electrónico (tipo 20). dian-kit lo arma, pero exige su propia habilitación y datos de la caja.
- Contingencia formal de la DIAN (facturas tipo 03 por caída prolongada). Hoy la venta se cobra y la factura queda en cola.
- Asunto y formato del correo al comprador: revisar contra el anexo técnico vigente antes de activarlo.
