-- Tipo de gasto (nómina, proveedor, arriendo…). Lo propone la IA al importar y se puede corregir.
alter table public.gasto add column if not exists categoria text;
alter table public.gasto drop constraint if exists gasto_categoria_check;
alter table public.gasto add constraint gasto_categoria_check check (
  categoria is null or categoria in ('proveedor', 'nomina', 'arriendo', 'servicios', 'aseo', 'mantenimiento', 'transporte', 'personal', 'otro')
);

-- Gastos que ya estaban: mismas reglas por palabras que src/utils/CategoriaGasto.ts
update public.gasto set categoria = case
  when origen = 'nomina' then 'nomina'
  when concepto ~* '^(t\.|t-|t\s+[a-záéíóúñ]{3,}|turnos?\M|tornos\M|emplead|n[oó]mina|sueldo|salario|quincena|adelanto|prima\M|pago\s)|\mturnos?\M' then 'nomina'
  when concepto ~* 'arriendo|alquiler' then 'arriendo'
  when concepto ~* '^(etb|gas|luz|agua|internet|energ[ií]a|emcali|claro|movistar|tigo)\M|servicios?\s*p[uú]blic' then 'servicios'
  when concepto ~* '\maseo|desechable|vasos?\M|servillet|pitillo|aluminio|trapos|esponja|gratas?\M|bolsas?\M|pl[aá]stic|fumiga|canecas?\M|lavander|jab[oó]n|cloro' then 'aseo'
  when concepto ~* 'arreglo|refrigeraci|ferreter|plancha|ollas|cargador|adaptador|materiales|sastrer|coladores|saleros|delantales|tazas|cubiertos|loza|licuadora' then 'mantenimiento'
  when concepto ~* 'moto|gasolina|taxi|uber|cicla|bicicleta|carro|viajes?\M|pasajes?|domicili' then 'transporte'
  when concepto ~* 'personal' then 'personal'
  when concepto ~* 'ahorro|navidad|droguer|papeler|resma|flores|vivero|impuesto' then 'otro'
  else 'proveedor'
end
where categoria is null;

-- Guardar la importación con el tipo de cada gasto
create or replace function public.guardar_importacion_gastos(p_restaurante_id bigint, p_tipo text, p_archivo text, p_paginas integer, p_dias jsonb)
 returns jsonb
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_importacion bigint;
  v_dia jsonb;
  v_fecha date;
  v_gasto jsonb;
  v_cierre jsonb;
  v_num integer := 0;
  v_dias integer := 0;
  v_total numeric;
  v_renglones integer;
  v_reemplazados integer := 0;
  v_categoria text;
begin
  if not public.tiene_acceso_restaurante(p_restaurante_id) then
    raise exception 'sin acceso al local';
  end if;
  if p_tipo not in ('libreta', 'factura') then
    raise exception 'tipo de documento no válido';
  end if;

  insert into importacion_gastos (restaurante_id, tipo, archivo, paginas)
  values (p_restaurante_id, p_tipo, left(coalesce(p_archivo, 'documento'), 200), greatest(coalesce(p_paginas, 1), 1))
  returning id into v_importacion;

  for v_dia in select * from jsonb_array_elements(coalesce(p_dias, '[]'::jsonb)) loop
    v_fecha := (v_dia ->> 'dia')::date;
    v_dias := v_dias + 1;

    if p_tipo = 'libreta' then
      delete from gasto where restaurante_id = p_restaurante_id and dia = v_fecha and origen = 'libreta';
    else
      select coalesce(sum((g ->> 'monto')::numeric), 0), count(*)
        into v_total, v_renglones
        from jsonb_array_elements(coalesce(v_dia -> 'gastos', '[]'::jsonb)) g
       where length(trim(coalesce(g ->> 'concepto', ''))) > 0 and (g ->> 'monto') is not null;
      with repetidas as (
        select importacion_id
          from gasto
         where restaurante_id = p_restaurante_id and dia = v_fecha and origen = 'factura' and importacion_id is not null
         group by importacion_id
        having sum(monto) = v_total and count(*) = v_renglones
      ), borrados as (
        delete from gasto
         where restaurante_id = p_restaurante_id and dia = v_fecha and origen = 'factura'
           and importacion_id in (select importacion_id from repetidas)
        returning 1
      )
      select v_reemplazados + count(*) into v_reemplazados from borrados;
    end if;

    for v_gasto in select * from jsonb_array_elements(coalesce(v_dia -> 'gastos', '[]'::jsonb)) loop
      if length(trim(coalesce(v_gasto ->> 'concepto', ''))) > 0 and (v_gasto ->> 'monto') is not null then
        v_categoria := nullif(v_gasto ->> 'categoria', '');
        if v_categoria not in ('proveedor', 'nomina', 'arriendo', 'servicios', 'aseo', 'mantenimiento', 'transporte', 'personal', 'otro') then
          v_categoria := null;
        end if;
        insert into gasto (restaurante_id, dia, concepto, monto, cantidad, proveedor, origen, importacion_id, categoria)
        values (
          p_restaurante_id,
          v_fecha,
          trim(v_gasto ->> 'concepto'),
          (v_gasto ->> 'monto')::numeric,
          nullif(v_gasto ->> 'cantidad', '')::numeric,
          nullif(trim(coalesce(v_gasto ->> 'proveedor', '')), ''),
          p_tipo,
          v_importacion,
          v_categoria
        );
        v_num := v_num + 1;
      end if;
    end loop;

    v_cierre := v_dia -> 'cierre';
    if p_tipo = 'libreta' and v_cierre is not null and jsonb_typeof(v_cierre) = 'object' then
      insert into cierre_libreta (
        restaurante_id, dia, gastos_anotados, efectivo, nequi, qr, daviplata, venta_total,
        desayunos, postres, personal, notas, importacion_id, actualizado_en
      ) values (
        p_restaurante_id, v_fecha,
        nullif(v_cierre ->> 'gastos_anotados', '')::numeric,
        nullif(v_cierre ->> 'efectivo', '')::numeric,
        nullif(v_cierre ->> 'nequi', '')::numeric,
        nullif(v_cierre ->> 'qr', '')::numeric,
        nullif(v_cierre ->> 'daviplata', '')::numeric,
        nullif(v_cierre ->> 'venta_total', '')::numeric,
        nullif(v_cierre ->> 'desayunos', '')::numeric,
        nullif(v_cierre ->> 'postres', '')::numeric,
        coalesce(v_cierre -> 'personal', '[]'::jsonb),
        nullif(trim(coalesce(v_cierre ->> 'notas', '')), ''),
        v_importacion, now()
      )
      on conflict (restaurante_id, dia) do update set
        gastos_anotados = excluded.gastos_anotados,
        efectivo = excluded.efectivo,
        nequi = excluded.nequi,
        qr = excluded.qr,
        daviplata = excluded.daviplata,
        venta_total = excluded.venta_total,
        desayunos = excluded.desayunos,
        postres = excluded.postres,
        personal = excluded.personal,
        notas = excluded.notas,
        importacion_id = excluded.importacion_id,
        actualizado_en = now();
    end if;
  end loop;

  return jsonb_build_object('importacion_id', v_importacion, 'gastos', v_num, 'dias', v_dias, 'reemplazados', v_reemplazados);
end;
$function$;
