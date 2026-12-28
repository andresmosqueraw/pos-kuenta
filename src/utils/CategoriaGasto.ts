/** Tipo de gasto: en qué se fue la plata. Igual que el check de gasto.categoria en la base de datos. */
export const CATEGORIAS_GASTO = [
  { valor: 'proveedor', nombre: 'Proveedor (insumos)', ayuda: 'comida, bebidas y mercancía para vender: pollo, Fama, plaza, Coca-Cola' },
  { valor: 'nomina', nombre: 'Nómina', ayuda: 'pagos a trabajadores: turnos, «T. Angie», sueldos, adelantos' },
  { valor: 'arriendo', nombre: 'Arriendo', ayuda: 'arriendo del local' },
  { valor: 'servicios', nombre: 'Servicios', ayuda: 'luz, agua, gas, internet, teléfono' },
  { valor: 'aseo', nombre: 'Aseo y desechables', ayuda: 'aseo, desechables, servilletas, vasos, lavandería, fumigación' },
  { valor: 'mantenimiento', nombre: 'Mantenimiento y utensilios', ayuda: 'arreglos, ferretería, ollas y utensilios' },
  { valor: 'transporte', nombre: 'Transporte', ayuda: 'moto, gasolina, taxi, domicilios' },
  { valor: 'personal', nombre: 'Gastos personales', ayuda: 'gastos del dueño que no son del negocio' },
  { valor: 'otro', nombre: 'Otros', ayuda: 'lo que no encaje en lo anterior' },
] as const;

export type CategoriaGasto = (typeof CATEGORIAS_GASTO)[number]['valor'];

const VALORES = new Set<string>(CATEGORIAS_GASTO.map(c => c.valor));

export function esCategoria(valor: unknown): valor is CategoriaGasto {
  return typeof valor === 'string' && VALORES.has(valor);
}

export function nombreCategoria(valor: string | null | undefined): string {
  return CATEGORIAS_GASTO.find(c => c.valor === valor)?.nombre ?? 'Sin tipo';
}

// Reglas por palabras, para cuando la IA no dice el tipo (y para los gastos viejos)
const REGLAS: [CategoriaGasto, RegExp][] = [
  ['nomina', /^(t\.|t-|t\s+[a-záéíóúñ]{3,}|turnos?\b|tornos\b|emplead|n[oó]mina|sueldo|salario|quincena|adelanto|prima\b|pago\s)|\bturnos?\b/i],
  ['arriendo', /arriendo|alquiler/i],
  ['servicios', /^(etb|gas|luz|agua|internet|energ[ií]a|emcali|claro|movistar|tigo)\b|servicios?\s*p[uú]blic/i],
  ['aseo', /\baseo|desechable|vasos?\b|servillet|pitillo|aluminio|trapos|esponja|gratas?\b|bolsas?\b|pl[aá]stic|fumiga|canecas?\b|lavander|jab[oó]n|cloro/i],
  ['mantenimiento', /arreglo|refrigeraci|ferreter|plancha|ollas|cargador|adaptador|materiales|sastrer|coladores|saleros|delantales|tazas|cubiertos|loza|licuadora/i],
  ['transporte', /moto|gasolina|taxi|uber|cicla|bicicleta|carro|viajes?\b|pasajes?|domicili/i],
  ['personal', /personal/i],
  ['otro', /ahorro|navidad|droguer|papeler|resma|flores|vivero|impuesto/i],
];

/** Adivina el tipo por el concepto. Lo que no encaja se toma como compra a proveedor. */
export function adivinarCategoria(concepto: string): CategoriaGasto {
  const texto = concepto.trim();
  return REGLAS.find(([, re]) => re.test(texto))?.[0] ?? 'proveedor';
}
