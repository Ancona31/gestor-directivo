# Material de osteosíntesis: plan técnico de construcción

> Las secciones 1–10 cuentan cómo se construyó hasta el 11-dic; donde difieran, mandan la §11 (rutas,
> capas y renglones de los sistemas) y la §12 (el pedido, el proveedor y el material usado).

Especificación: `docs/especificacion/material-de-osteosintesis.md` (manda). Origen:
`docs/especificacion/origen/material-de-osteosintesis.md`. Maqueta aprobada:
`docs/maquetas/material-configuracion.html`. Rama: `material` (parte de `origin/quirofano`; traerla
seguido). Construye la sesión «Argus · Material»; Quirófano construye el pedido y la página del
proveedor.

## 0. Acuerdos con Quirófano (11-dic)

- **Migraciones de Material: 1265–1290** (definitivas, tras la 1264 de `develop`; ver §11)**.** 0850–1019 son de Quirófano; 0822+ de Acceso.
- Orden de entrada a staging: Acceso → Quirófano → Material. No subir `material` a `develop` antes
  que Quirófano (camino a decidir con Ángel: Quirófano integra `material`, o Material sube después).
- No tocar `public.solicitudes_material` ni nada de Quirófano. Sus columnas de referencia hacia
  nuestro catálogo van sin llave foránea; las llaves se agregan aquí, en nuestro rango, cuando
  existan sus tablas.
- Nombres ya tomados (no usar): `solicitudes_material`, `solicitud_material_opciones`,
  `solicitud_material_respuestas`, enums `estado_material` y `origen_material`,
  `app.estado_material_de`, `app.solicitudes_del_proveedor`, `fn_marcar_material`, `cat_cie9`,
  `app.material_solicitado_de`, `app.material_solicitado_cierra`, `proveedores_miembros`.
- Contrato que Quirófano espera: buscar claves en lenguaje del médico; listar sistemas (sugeridos
  por operación) con sus piezas y juegos; resolver proveedor por clave y fecha de cirugía; y qué
  llamar para regresar pedidos a «Solicitado» al cambiar de contrato.

## 1. Convenciones del repo que hay que cumplir

- Migración: encabezado `-- 1265 · Título.`, `Origen:`, viñetas del modelo y del contrato de cada
  función, párrafo «Varias unidades». Modelo de tabla multiunidad: `0641_programar_sin_protocolo.sql`.
- Tabla por servicio: `id uuid pk default gen_random_uuid()`, `unidad_id`, `servicio_id` not null,
  `foreign key (servicio_id, unidad_id) references public.servicios (id, unidad_id)`; el padre
  expone `unique (id, servicio_id)` y el hijo lo referencia compuesto; personas con
  `(persona, servicio_id) → public.personal (id, servicio_id)`; `version`, `creado_en`,
  `actualizado_en`, `creado_por`; disparador `tocar` (`app.tocar_fila`); únicos con `servicio_id`.
- Seguridad: `enable` + `force row level security`; `revoke all … from public, anon, authenticated,
  service_role`; `grant select … to authenticated`; política de lectura con
  `servicio_id = (select app.servicio_id()) and unidad_id = (select app.unidad_id())` y el ámbito;
  `call auditoria.activar('public.t', '{version}')`. Sin insert, update ni delete directos: todo
  por `app.fn_*` `security definer` con `set search_path = pg_catalog, public, pg_temp`, primera
  línea con la jefatura de la sesión, filtros por su servicio y unidad, errores 42501 / 22023 /
  P0001, `p_version` para choques, y `revoke`/`grant execute` explícitos al final.
- Lo que se retira usa `activo` o `anulado_en`; nunca delete.
- Búsqueda: `app.sin_acentos`, `app.normalizar_busqueda`, `app.texto_de_busqueda(base, sinonimos[])`,
  índices `gin (busqueda)` y `gin (busqueda_texto gin_trgm_ops)` (modelo: `cat_diagnosticos`, 0007).
- Fechas: `app.hoy_del_servicio(servicio)`; nada de `'America/Merida'`.
- Guardas (`supabase/tests/999_guardas_globales.sql`): 8 auditoría, 12 lista blanca de funciones
  concedidas, 13 funciones usadas en checks, 17/18/19 para tablas globales, 21 escritura directa.
  Clasificar cada tabla en `supabase/demo/vaciar-pacientes.sql` y `scripts/probar-vaciar.sh`.
  `scripts/pruebas/funciones-concedidas.test.mjs` exige que toda `app.fn_*` concedida se llame
  desde `src/` (o se justifique).
- Prueba SQL: `supabase/tests/1265_material_catalogo.sql` (modelo: `818_acceso_proveedores.sql`):
  dos unidades; jefe, suplente, médico de base, residente, proveedor y jefe de la otra unidad;
  privilegios, lecturas y cada función con ids ajenos → 42501 o 0 filas; `rollback`. La 818 exige
  que el proveedor vea 0 filas de toda tabla de `public`.
- Tipos: `src/tipos/bd.ts` se edita a mano con el formato exacto del generador (sin Docker aquí);
  CI lo verifica.
- App: `src/app/(personal)/jefatura/material/{page.tsx, datos.ts, acciones.ts, …}` con
  `MarcoJefatura`, `Suspense` + `jefeDeLaPeticion()`, lecturas por `cliente.from`/`rpc`, acciones
  `"use server"` que validan, llaman al rpc, traducen códigos, hacen `refresh()` y devuelven
  `Resultado<T>`. Registrar el destino en `DESTINOS_CONFIGURACION` (`src/lib/navegacion/bloques.ts`)
  y la fila en `jefatura/configuracion/page.tsx`. Componentes de `@/componentes/ui` (Lista,
  FilaLista, PantallaEmpujada, Inspector, Hoja, BarraBusqueda, ControlSegmentado, Interruptor,
  Campo, Notificacion, Burbuja…). Modelos: `jefatura/plantilla/Plantilla.tsx`, `accesos/Accesos.tsx`.
  Leer antes las guías de `node_modules/next/dist/docs/` (server-actions, forms, data-security).
  Prohibido `"use cache"`, `cacheTag`, `unstable_cache`, `revalidateTag`.
- Verificación: `npm run lint`, `tipos`, `pruebas`, `build`, `verificar` y
  `BD_LOCAL=material npm run bd:todo` (Postgres 16 local en `localhost:5432`, usuario y contraseña
  `postgres`).

## 2. Etapas y migraciones

| Etapa | Migraciones | Contenido |
|---|---|---|
| 1. Catálogo de claves | 1265–1267 | Catálogo nacional global, datos, capa por servicio, búsqueda, pantalla |
| 2. Proveedores y contratos a mano | 1268–1270 | Empresas, contratos, extensiones, grupos, claves contratadas, exclusividad |
| 3. Sistemas de osteosíntesis | 1271–1275 | Juegos, sistemas, sugeridos, vistas previas |
| 4. Subir Excel y cotejo | 1276–1279 | Importación, cotejo, decisiones, aplicar, deshacer, registro |
| 5. Proveedor solo y cambio de contrato | 1280–1282 | Resolver proveedor, pedidos que cambian, llaves hacia Quirófano |
| B. Pedido, proveedor (base) y material usado | 1283–1288 | Ver §12 |

## 3. Etapa 1: catálogo de claves

**1265 · tablas.**

- `public.claves_material_nacional` (global, solo lectura, cargada por migración; mismo criterio
  que `cat_diagnosticos`: las claves son las mismas para todos y no llevan datos de pacientes):
  `clave text primary key` con check `^\d{3}\.\d{3}\.\d{4}$` (hay seis claves 537 de artroscopia),
  `seccion`, `subgrupo`, `descripcion`, `descripcion_completa`, `unidad_medida`, `pagina`,
  `nombre_corto` (de fábrica), `otros_nombres text[]`, `region`, `tipo`, `tornilleria`,
  `por_revisar boolean`, `edicion date` (30-dic-2025), `excluida_en date`. Política de lectura:
  sesión con servicio y ámbito jefe, personal o quirófano. Exenciones con motivo en guardas 8, 17,
  18 y 19.
- `public.claves_material` (capa por servicio, solo las claves que jefatura tocó): `clave` →
  nacional, `nombre_corto` propio, `otros_nombres text[]` propios, `oculta boolean`, `nota`;
  único `(servicio_id, clave)`. La lee jefe, personal y quirófano; la escribe solo jefatura por
  función.
- `public.claves_equivalentes`: par ordenado (`clave_a < clave_b`), `veredicto` (`misma` |
  `distinta`), único `(servicio_id, clave_a, clave_b)`.

**1266 · datos.** `insert … on conflict (clave) do update` con las 548 claves, generado de
`docs/referencias/catalogo-nacional/catalogo-ortopedia.csv` y `nombres-cortos.csv` por un guion en
`scripts/material/generar-catalogo.mjs` (queda en el repo para futuras ediciones del catálogo; su
salida es la migración).

**1267 · funciones.**

- `app.buscar_claves_material(p_texto text, p_categoria text default null, p_limite int default 30)`
  → clave, nombre_corto efectivo, descripcion, seccion, region, tipo, otros nombres. Para jefe,
  personal y quirófano; sin precios. Búsqueda por texto normalizado (nombre corto, otros nombres,
  descripción, clave con o sin puntos), trigramas para errores de dedo. **Es parte del contrato
  para Quirófano.**
- `app.categorias_claves_material()` → categoría y conteo.
- `app.fn_editar_clave_material(p_clave, p_nombre_corto, p_otros_nombres, p_oculta, p_version)`
  → solo jefatura.
- `app.fn_marcar_equivalencia(p_clave_a, p_clave_b, p_veredicto)` → solo jefatura.
- Ayudante `app.exigir_jefatura_de_material() → public.personal` (jefe o suplente vigente del
  servicio de la sesión; si no, 42501).

**Pantalla** `/jefatura/material`: inicio con tres entradas (las de etapas 2 y 3 aparecen como
«Próximamente» hasta construirse, sin enlace roto); `/jefatura/material/claves` con buscador,
categorías con conteo y ficha de clave (nombre corto editable, nombre oficial plegado, otros
nombres como chips, equivalentes). Igual a la maqueta en escritorio y teléfono, claro y oscuro.

**Hecho cuando:** bd:todo en verde con la prueba 1265 (dos unidades); lint, tipos, pruebas, build
y verificar en verde; la pantalla recorrida con Playwright en escritorio y teléfono.

## 4. Etapa 1: hecha (11-dic)

Migraciones 1265–1267, prueba `supabase/tests/1265_material_catalogo.sql`, pantalla
`/jefatura/material` y `/jefatura/material/claves`. Diferencias con el plan: sin columna `nota`;
`oculta` sin control en pantalla; columna `categoria` (14 categorías); 5 claves 537; búsqueda con
texto normalizado guardado en vez de índices GIN; quitar una equivalencia cambia el veredicto a
`distinta`. Sin verificar aquí: recorrido con sesión real de jefe (no hay Supabase Auth local) y
`tipos:bd:verificar` (CI).

Contrato: `app.buscar_claves_material(p_texto, p_categoria, p_limite)`, `app.clave_material(p_clave)`,
`app.categorias_claves_material()`, `app.fn_editar_clave_material(...)`,
`app.fn_marcar_equivalencia(...)`; ayudantes `app.lector_de_material()` y
`app.exigir_jefatura_de_material()`.

## 5. Etapa 3 (va antes que la 2): sistemas de osteosíntesis — migraciones 1271–1275

Va primero porque Ángel pidió (11-dic) que los sistemas se puedan pedir y programar **aunque no
haya contrato**, y es lo que Quirófano necesita para su formulario.

**Tablas (por servicio).**

- `juegos_material`: `nombre` (único por servicio, normalizado), `activo`. `juego_claves`:
  `juego_id`, `clave` → nacional; único `(juego_id, clave)`.
- `sistemas_material`: `nombre` (único por servicio, normalizado; ≤ 40), `region`, `para` (para
  qué se usa), `origen` (`sugerido` | `propio`), `por_revisar`, `activo`, texto de búsqueda.
- `sistema_renglones`: `sistema_id`, `tipo` (`pieza` | `juego`), `clave` o `juego_id` (exactamente
  uno), `principal boolean`, `complemento boolean` (opcional: apagado de inicio en el pedido),
  `orden`, `nota`; sin repetidos dentro del sistema. Sin cantidades, medidas ni proveedor.
- Lectura: jefe, personal y quirófano (los inactivos, solo jefatura). Escritura: solo jefatura, por
  función. Proveedor y colegiada: nada.

**Datos de fábrica.** Los 141 sistemas y 12 juegos de
`docs/referencias/catalogo-nacional/sistemas-sugeridos.csv` y `juegos-completos.csv` se siembran
**activos** en cada servicio: guion `scripts/material/generar-sistemas.mjs` → migración de datos con
`app.sembrar_sistemas_material(p_servicio)` (idempotente, no pisa lo que jefatura ya cambió), bucle
para los servicios existentes y enganche para los nuevos (patrón 0096 / 0808).

**Funciones.**

- `app.sistemas_material(p_texto text default null, p_region text default null)` → id, nombre,
  region, para, origen, por_revisar, activo, piezas (conteo), juegos (conteo). Contrato Quirófano.
- `app.sistema_material(p_id uuid)` → cabecera + `renglones jsonb` ordenados: pieza
  `{tipo, clave, nombre_corto, principal, complemento, nota}` o juego
  `{tipo, juego_id, nombre, claves:[{clave, nombre_corto}], complemento}`. Contrato Quirófano.
- `app.regiones_sistemas_material()` → región y conteo. `app.juegos_material()` → juegos con sus
  claves.
- Jefatura: `app.fn_guardar_sistema_material(p_id uuid, p_nombre, p_region, p_para, p_renglones
  jsonb, p_version)` (crea si `p_id` es nulo; reemplaza renglones marcando los quitados, sin
  borrar), `app.fn_activar_sistema_material(p_id, p_activo, p_version)`,
  `app.fn_guardar_juego_material(p_id, p_nombre, p_claves text[], p_version)`.
- Reglas: nombre único por servicio (22023 con mensaje llano); al menos un renglón principal; un
  juego no puede quedar vacío; claves existentes en el catálogo.

**Pantalla** `/jefatura/material/sistemas` (maqueta: sección «Sistemas de osteosíntesis»): lista con
buscador y filtro por región, cada fila con su región y «por revisar» si aplica; **Nuevo sistema** →
«¿De dónde tomamos las piezas?»: «Del catálogo» (buscador de claves de la etapa 1) y «De un grupo
del contrato» visible pero «Próximamente» hasta la etapa 2 → editor con interruptores por renglón,
marcar principal o complemento, «Agregar pieza», «Agregar juego», nombre, región y «para qué se
usa» → Guardar. Editar = el mismo editor. «Desactivar» en vez de «Descartar» (los sugeridos ya
están activos). Juegos completos: ver «qué incluye», crear y editar. Vista previa rellenable «Así
lo verá el médico» (¿Cuántas vas a ocupar? y complemento vacíos, con sugerencias; complementos
apagados) y «Así lo verá el proveedor». La línea «Este año lo trae…» queda para la etapa 2: por
ahora «Sin contrato cargado». En el inicio, la entrada «Sistemas de osteosíntesis» se activa con su
conteo real.

**Hecho cuando:** bd:todo en verde con `supabase/tests/1271_material_sistemas.sql` (dos unidades;
que sembrar en A no toca B; médico y residente leen activos y no editan; proveedor 0 filas y 42501;
choque de versión; nada se borra); lint, tipos, pruebas, build y verificar en verde; pantalla
recorrida en escritorio y teléfono, claro y oscuro.

## 6. Etapa 3: hecha (11-dic)

Migraciones 1271 (tablas), 1272 (siembra generada por `scripts/material/generar-sistemas.mjs`) y
1273 (funciones); prueba `supabase/tests/1271_material_sistemas.sql`; pantalla
`/jefatura/material/sistemas` y la entrada del inicio con su conteo. Diferencias con el plan:

- `sistemas_material` lleva `de_fabrica` (nombre de siembra, llave de la siembra: renombrar o
  desactivar no se pisa) y `cie9_prefijos text[]` (acordado con Quirófano, sin llave a ningún
  catálogo). Nombre único con `app.nombre_material_comparable` (sin acentos, mayúsculas ni signos;
  no quita palabras: «con estabilizador» ≠ «sin estabilizador»).
- Lo quitado (renglones, claves de un juego) queda `activo = false`; volver a ponerlo reactiva la
  misma fila. Guardar un sugerido apaga `por_revisar`.
- `app.fn_guardar_sistema_material` recibe también `p_cie9_prefijos text[]` (antes de
  `p_version`) y devuelve el id; un id de otro servicio es 42501.
- Las claves ocultas por el servicio no aparecen en los renglones para médicos y quirófano.
- Los juegos no se desactivan desde la pantalla (la columna `activo` queda lista).
- Cada servicio nuevo siembra unas 800 filas (con su auditoría); la corrida de `bd:todo` tarda más.

Contrato (Quirófano):

- `app.sistemas_material(p_texto text default null, p_region text default null)` → `id uuid,
  nombre text, region text, para text, origen text, por_revisar boolean, activo boolean, piezas
  integer, juegos integer, cie9_prefijos text[], version integer`.
- `app.sistema_material(p_id uuid)` → `id, nombre, region, para, origen, por_revisar, activo,
  cie9_prefijos text[], version integer, renglones jsonb`; renglones en orden, pieza
  `{tipo:"pieza", clave, nombre_corto, tipo_clave, principal, complemento, nota, excluida}` o juego
  `{tipo:"juego", juego_id, nombre, claves:[{clave, nombre_corto}], principal, complemento, nota}`.
- `app.regiones_sistemas_material()`, `app.juegos_material()`.

## 7. Etapa 2: hecha (11-dic) — proveedores y contratos a mano

Migraciones 1268 (tablas) y 1269 (funciones); prueba `supabase/tests/1268_material_contratos.sql`
(dos unidades); pantalla `/jefatura/material/proveedores`, la entrada del inicio con su conteo y lo
que faltaba en Sistemas («De un grupo del contrato» y «Este año lo trae…»). No siembra nada por
servicio. Lógica pura en `src/lib/material/contratos.ts`.

**Modelo.** `empresas_proveedoras` · `contratos_material` (número único por servicio, año, vigencia
desde–hasta incluidas, partida opcional, montos mínimo y máximo opcionales) ·
`contrato_extensiones` (desde, dinero autorizado sin IVA, nota; anular = `activo` false) ·
`contrato_grupos` (grupo **de un contrato**, nombre único dentro del contrato) · `contrato_claves`
(clave del catálogo nacional en un contrato y uno de sus grupos; `precio_unitario` sin IVA, nulo =
sin precio; `cantidad_maxima`, `marca`, `fabricante`, `registro_sanitario` para la etapa 4). Todas
con unidad y servicio, RLS forzado **solo para la jefatura** (hay precios), auditadas, sin delete.

**Exclusividad.** Restricción de exclusión (gist) en la base: dos claves activas iguales, o dos
grupos activos con el mismo nombre comparable, no se traslapan en el periodo dentro del servicio
(aunque sean de la misma empresa: el precio de una clave en una fecha es uno solo). Cada fila
guarda su periodo nominal `[vigente_desde, vigente_hasta)` y su `pasa_en` (desde cuándo lo trae
otro); los escribe `app.recalcular_vigencias_contrato`. Las funciones revisan antes y responden
22023 con hint `exclusividad` y mensaje llano. «Pasarlo a este proveedor» corta al otro desde el
inicio del contrato nuevo (si el otro empieza el mismo día o después, queda fuera).

**Extensión.** Se revisa con el periodo nominal; la extensión no ocupa. Un contrato vencido cuya
empresa no ha empezado otro sigue «en extensión» y conserva cada clave mientras nadie más la tome
después (`app.contratos_de_claves_en`). Anotar extensiones no cambia la vigencia.

**Diferencias con el plan y la maqueta.**

- Los grupos son del contrato (como dice la especificación §10), no un catálogo del servicio. «Agregar
  grupos a mano» ofrece los grupos que ya existen en algún contrato (uno por nombre, el del más
  reciente) y **«Crear un grupo»** (nombre y claves del catálogo): sin Excel (etapa 4) no hay otra
  forma de que nazca el primero. En el grupo, **«Agregar clave»** (llega sin precio).
- En «Agregar grupos a mano» de un contrato que ya existe, los grupos que ya tiene se ven
  prendidos y fijos; quitar uno es «Quitar grupo» en su pantalla.
- Editar datos del contrato (lápiz) y los montos van en una hoja; «Quitar» una extensión anotada por
  error. Sin desactivar proveedor ni contrato desde la pantalla (las columnas `activo` quedan).
- «Subir su Excel» se ve, deshabilitado («Próximamente», etapa 4). El aviso «N pedidos abiertos
  cambian» de la maqueta no se muestra (pedidos: etapa 5).
- Personas con acceso: lectura de `proveedores_miembros` cuya `referencia_externa` = id de
  `empresas_proveedoras`, **sin llave** y sin tocar esa tabla (coordinar con Acceso/Quirófano que
  esa referencia sea la empresa). Solo nombre y «De baja», sin «último acceso».
- «Este año lo trae…»: lectura solo de jefatura (`app.claves_contratadas_material`,
  `app.reparto_sistemas_material`); la que resuelve proveedor para el pedido es de la etapa 5.

**Contrato** (todo `security definer`, solo jefe o suplente vigente; 42501 si no o si el id es de
otro servicio; 40001 hint `conflicto_version`):

- `app.empresas_proveedoras()` → `id, nombre, contacto, telefono, correo, activo, version,
  contratos, contrato_id, numero, anio, estado, extension_desde, grupos, claves`.
- `app.empresa_proveedora(p_id)` → `id, nombre, contacto, telefono, correo, activo, version,
  contratos jsonb, personas jsonb`.
- `app.grupo_contrato_material(p_id)` → `id, nombre, pasa_en, version, contrato_id,
  contrato_numero, contrato_anio, contrato_version, empresa_id, empresa, otros_grupos, claves`.
- `app.grupos_material_disponibles(p_desde, p_hasta, p_contrato)` → `nombre, claves, de_empresa,
  en_contrato, duenos`.
- `app.claves_contratadas_material(p_fecha date default null)` → `clave, contrato_clave_id,
  contrato_id, numero, anio, empresa_id, empresa, en_extension, precio_unitario` (quién trae cada
  clave en esa fecha; base para la etapa 5 y para Administrativo).
- `app.reparto_sistemas_material(p_fecha)` → `sistema_id, empresas jsonb, sin_contrato`.
- Escrituras: `fn_agregar_contrato_material(p_empresa, p_proveedor jsonb, p_contrato jsonb,
  p_grupos jsonb) → (empresa_id, contrato_id)`, `fn_guardar_empresa_proveedora(p_id, p_nombre,
  p_contacto, p_telefono, p_correo, p_version) → integer`, `fn_guardar_contrato_material(p_id,
  p_numero, p_anio, p_desde, p_hasta, p_partida, p_monto_minimo, p_monto_maximo, p_version) →
  integer`, `fn_agregar_grupos_contrato(p_contrato, p_grupos, p_version) → integer`,
  `fn_quitar_grupo_contrato(p_grupo, p_version)`, `fn_mover_clave_contrato(p_fila, p_grupo,
  p_version)`, `fn_poner_precio_contrato(p_fila, p_precio, p_version)`,
  `fn_anotar_extension_contrato(p_contrato, p_desde, p_monto, p_nota) → uuid`,
  `fn_anular_extension_contrato(p_id, p_version)`.
- Internas (sin conceder): `app.contratos_de_claves_en(p_servicio, p_fecha)`,
  `app.estado_contrato_material(contrato, fecha)`, `app.recalcular_vigencias_contrato`,
  `app.choques_contrato_material`, `app.poner_grupos_contrato_material`.

Sin verificar aquí: recorrido con sesión real de jefe (no hay Supabase Auth local; se recorrió con
una página temporal que llamaba las mismas funciones en la base local) y `tipos:bd:verificar` (CI).

## 8. Etapa 5: hecha (11-dic) — resolver proveedor y aviso de cambio de proveedor

Migraciones 1280 (resolver) y 1281 (aviso); prueba `supabase/tests/1280_material_resolver_proveedor.sql`
(dos unidades). Solo base de datos: no toca la app ni `proveedores/` (etapa 4), ni nada de Quirófano.

**Resolver (1280).** Todo interno: sin EXECUTE para `authenticated`, `anon` ni `service_role` (igual
que `app.contratos_de_claves_en`); Quirófano lo llama desde sus funciones `security definer`, que
sacan el servicio de la sesión y lo pasan en `p_servicio`. Todo filtra por `p_servicio`; nulo → 22023.
Sin precios.

- `app.proveedores_de_claves(p_servicio uuid, p_claves text[], p_fecha date)` → `clave text,
  empresa_id uuid, empresa text, contrato_id uuid, en_extension boolean`. Una fila por clave pedida,
  en el orden de su primera aparición, canónica (`0607251642` = `060.725.1642`) y sin repetir; lo
  que no tiene forma de clave sale tal cual (sin espacios) y sin proveedor; nulos y vacíos no salen.
  `p_fecha` = fecha de la cirugía; nula = `app.hoy_del_servicio(p_servicio)`. Nadie la trae →
  `empresa_id`, `empresa`, `contrato_id` nulos y `en_extension` false (se pide igual: «Sin
  proveedor»). La regla es `app.contratos_de_claves_en` (etapa 2), sin copiarla: periodo nominal,
  «Pasarlo a este proveedor» y extensión.
- Equivalentes: **no cuentan solas** (§2 y §8: cada clave conserva su clave y su precio; si ya no
  está contratada, se *ofrece* su equivalente). Para ofrecerla:
  `app.equivalentes_contratadas(p_servicio, p_claves text[], p_fecha)` → `clave, equivalente,
  empresa_id, empresa, contrato_id, en_extension`: de las pedidas que nadie trae esa fecha, sus
  equivalentes («misma») que sí trae alguien.
- `app.claves_de_juego(p_servicio uuid, p_juego uuid)` → `clave text`: claves activas del juego en
  su orden, sin las que el servicio ocultó (como las ve el médico); 0 filas si el juego no es del
  servicio. Un renglón «juego» se resuelve con
  `app.proveedores_de_claves(s, array(select clave from app.claves_de_juego(s, j)), fecha)`.
- `proveedores_miembros.referencia_externa` ya es `uuid` (0819) y `app.empresa_proveedora` la compara
  contra `empresas_proveedoras.id` filtrando por el servicio en los dos lados: no hay conversión de
  texto que pueda fallar; no se cambió nada.

**Aviso (1281).** `public.material_cambios_proveedor`: `id, unidad_id, servicio_id, claves text[]`
(canónicas, ordenadas), `vigente_desde date`, `vigente_hasta date` (exclusivo; nulo = sin fin; columna
agregada al acuerdo para acotar el periodo), `empresa_anterior uuid` y `empresa_nueva uuid` (nula =
nadie), `motivo text` (las escrituras que lo causaron, en llano: «Contrato nuevo, grupo agregado,
clave agregada», «Pasado a otro proveedor…», «Cambio de vigencia», «Clave quitada, grupo
quitado»…), `creado_en`, `creado_por` (quien escribió). Llaves compuestas a servicios, empresas y
personal. RLS activo y forzado: lectura solo jefatura del servicio; nadie escribe directo (ni
`service_role`). Exenta de auditoría como bitácora de solo inserción (guarda 8): la escribe solo el
disparador y las tablas de contrato que lo causan ya están auditadas.

- **De raíz.** Disparador `reparto_antes` (BEFORE por fila) en `contratos_material`,
  `contrato_grupos`, `contrato_claves` y `contrato_extensiones`: en la primera escritura de la
  transacción para un servicio toma un candado por servicio (`pg_advisory_xact_lock`) y una foto de
  «quién trae qué» (`app.reparto_claves_material`: por clave, tramos con la empresa, evaluando
  `app.contratos_de_claves_en` en cada fecha donde puede cambiar). Disparador de restricción
  `avisar_cambio_proveedor` (diferido al confirmar): vuelve a tomar el reparto, compara
  (`app.cambios_de_reparto_material`) e inserta **una fila por (vigente_desde, vigente_hasta,
  empresa_anterior, empresa_nueva)** con sus claves. Así lo emite cualquier escritura de esas tablas,
  incluida la carga por Excel de la etapa 4, sin tocar nada.
- Emite: alta de contrato (también un contrato nuevo **sin claves** que corta la extensión de su
  empresa), «Pasarlo a este proveedor», agregar o quitar grupo, agregar clave, cambio de vigencia
  que cambia quién trae algo. **No emite** si al confirmar nada cambió: precio, anotar o anular
  extensión (no cambian quién trae nada: la extensión sale de las fechas), mover clave entre grupos
  del mismo contrato, editar número o partida, una vigencia que no cambia quién trae, quitar y volver
  a poner en la misma transacción, una escritura que falla. Un contrato nuevo de la misma empresa no
  es cambio.
- En pruebas de una sola transacción: `set constraints avisar_cambio_proveedor immediate` dispara lo
  pendiente (y `… deferred` lo regresa). Con `set constraints all immediate` (casi todas las pruebas)
  sale al final de cada sentencia, pasos intermedios incluidos.

**Para Quirófano.** Colgar el AFTER INSERT en `material_cambios_proveedor`: pedidos abiertos del
`servicio_id` con alguna de `claves` (piezas o claves de sus juegos) y fecha de cirugía nula o dentro
de `[vigente_desde, vigente_hasta)`; volver a resolver con `app.proveedores_de_claves` y regresar a
«Solicitado» solo si el proveedor guardado es otro. Sin fecha: §8 dice que pasan al nuevo; sugerencia,
resolver con `greatest(hoy, vigente_desde)`. `empresa_nueva` nula = queda sin proveedor (la confirma
jefatura a mano, §6) y se ofrece la equivalente (`app.equivalentes_contratadas`). El disparador corre
al confirmar la transacción de la jefatura, con su sesión.

**Pendiente.** El aviso visible para la jefatura («N claves cambian de proveedor» al aplicar) no se
hizo: va en la pantalla de proveedores (carpeta de la etapa 4) o en el «Aplicar» del Excel; la tabla
ya la puede leer la jefatura. El conteo de pedidos es de Quirófano. Rendimiento: cada escritura de
contrato calcula el reparto del servicio dos veces (una evaluación por fecha de corte); con decenas de
contratos por año es inmediato, a revisar si se acumulan muchos años.

## 9. Etapa 4: hecha (11-dic) — subir el Excel del contrato y cotejarlo

Migraciones 1276 (tablas), 1277 (cotejo) y 1278 (aplicar, deshacer y lecturas); prueba
`supabase/tests/1276_material_excel.sql` (dos unidades). Pantalla: «Subir su Excel» activo en cada
contrato de la ficha y en el alta («¿Qué trae este contrato?» guarda proveedor y contrato y sigue
con la carga); embudo Archivo → Columnas → Cotejo → Listo; «Discrepancias resueltas» en el
contrato. Lógica pura: `src/lib/material/excel.ts` (lector), `cotejo.ts` (filas, cajas,
decisiones, resaltado con la misma regla de la base) y `sheetjs.ts` (libro de SheetJS → tablas).

**El archivo no sale del navegador.** SheetJS CE 0.20.3 se carga solo al elegir archivo, desde
`cdn.sheetjs.com` con versión fija y huella de integridad (sha384, `crossorigin`); el proyecto no
tiene política de seguridad de contenido, así que no hubo que tocar ninguna. A la base viajan solo
los renglones que la jefatura confirma con «Así está bien» (hasta 1000 renglones y ~900 KB: el
límite de 1 MB de las acciones). Lector tolerante: escoge la hoja (las ocultas al final), detecta
la fila de encabezados (también de dos filas: «CLAVE» sobre «GRUPO · GENÉRICO · ESPECÍFICO»),
llena las celdas combinadas, arma la clave de tres columnas o de una reponiendo ceros, distingue
precio unitario de monto y de monto con IVA, salta títulos dentro de la tabla y se detiene en los
totales. Si no reconoce clave o descripción, la jefatura señala hoja, fila y columnas.

**Cotejo (en la base, determinista).** Fichas del texto (`app.fichas_material`): sin acentos,
plural a singular, «3,5» → «3.5», sin palabras vacías. Tipos: `otra` (el texto no
coincide, hay un número que el catálogo no trae u otra clave corresponde igual, casi igual o mejor;
regla completa en la migración 1398), `noesta` (aviso «parece error de un
dígito» si una clave del catálogo difiere en uno o en dos vecinos cambiados), `precio` (más de 3
veces o menos de un tercio del contrato anterior más reciente del servicio), `grupo` y `clave`
(ya los trae otro proveedor en esas fechas: «Pasarlo a este proveedor» / «Dejarlo donde está», con
la misma exclusividad de la etapa 2) y `repetida`. Sugerencia: la clave que mejor
corresponde, primero la de un dígito; `empate` si no hay una segura.

**Aplicar** vuelve a cotejar en la base, exige todo decidido (22023, hint `faltan_decisiones`) y
es todo o nada: grupos y claves por `app.poner_grupos_contrato_material` (etapa 2), precio y lo
opcional por clave, rastro de cada renglón y de cada decisión. Clave de idempotencia única por
servicio: el doble envío devuelve la misma carga (`repetido`). **Deshacer** deja este contrato y
los de otros proveedores que se cortaron como estaban (lo que nació se apaga, nada se borra);
si algo de lo tocado cambió después, 40001 y no hace nada.

**Diferencias con la especificación y la maqueta (conservadoras, por confirmar con Ángel).**

- Sin borrador en la base: el cotejo no escribe nada y las decisiones viven en la pantalla hasta
  «Aplicar» (la especificación no pide borrador). Cerrar la pantalla las pierde.
- «La clave no está en el catálogo» no ofrece «Excepción» (la maqueta sí): una clave fuera del
  catálogo no puede entrar al contrato («no existe la pieza sin clave»). Queda «Es otra clave» o
  «Dejar fuera».
- Tipo nuevo «Clave repetida con otro precio» (una clave lleva un precio por contrato): solo
  «Dejar fuera»; se queda el primer renglón. Con el mismo precio se junta sola.
- Umbral de «la descripción es de otra pieza»: 0.75 más la regla de medidas (la maqueta usaba
  0.5; con 0.5 la placa tercio de tubo pasaba por DCP 3.5).
- «Quién y cuándo» de cada decisión es quien aplica y el momento de aplicar.
- «De otra especialidad» no se distingue de «versión anterior» (el catálogo cargado es solo de
  ortopedia): el aviso dice las dos.
- No se leen los montos por hospital de la otra hoja (se anotan a mano en el contrato); de los
  renglones solo se toma «cantidad máxima» si el encabezado lo dice; región anatómica, en el
  renglón guardado (los grupos no tienen región).
- «Pedidos abiertos que cambian de proveedor» del «Listo»: etapa 5. «Listo» muestra los sistemas
  que usan esas claves y cuántas piezas suyas quedan sin contrato.
- El acomodo recordado es el de la última carga aplicada de la empresa (letras de columna).
- `SubirExcel` acepta `acciones` opcionales (un doble para el recorrido); por omisión, las reales.

**Contrato** (todo `security definer`, solo jefe o suplente vigente; 42501 si no o si el id es de
otro servicio):

- Tablas: `importaciones_contrato` (contrato, empresa, `idempotencia` única con el servicio,
  archivo, hoja, fila de encabezados, `acomodo` jsonb, conteos, `estado` aplicada|deshecha,
  `antes`/`despues` para deshacer), `importacion_renglones` (fila, clave como venía y canónica,
  descripción, grupo, región, precio, opcionales, `cotejo`, `resultado`, `clave_aplicada`,
  `contrato_clave_id`), `contrato_discrepancias` (tipo, fila, clave, grupo, descripción del
  contrato y del catálogo, precio y referencia, `decision`, `clave_corregida`, `nota`,
  `decidido_por`, `decidido_en`). RLS forzado solo para la jefatura, auditadas, sin delete.
- `app.cotejo_excel_material(p_contrato uuid, p_renglones jsonb, p_decisiones jsonb default '{}')`
  → `id, tipo, fila, grupo, region, clave_excel, clave, descripcion, precio, catalogo, parecido,
  sugerencia, referencia, dueno, filas, decision, clave_final, pendiente, fuera` (no escribe).
- `app.fn_aplicar_excel_material(p_contrato, p_version, p_idempotencia uuid, p_archivo jsonb,
  p_renglones jsonb, p_decisiones jsonb)` → `importacion_id, contrato_version, repetido`.
- `app.fn_deshacer_excel_material(p_importacion uuid, p_version integer)` → versión del contrato.
- `app.carga_excel_material(p_id)` → resumen y `sistemas jsonb` [{id, nombre, origen,
  sin_contrato}]; `app.cargas_excel_material(p_empresa)` → cargas con `decisiones jsonb`;
  `app.acomodo_excel_material(p_empresa)` → jsonb.
- Internas: `app.ficha_material`, `app.fichas_material`, `app.parecido_material`,
  `app.medidas_faltantes_material`, `app.un_digito_material`, `app.cotejar_excel_material`,
  `app.elementos_cotejo_excel`.

Sin verificar aquí: sesión real de jefe (no hay Supabase Auth local; se recorrió con una página
temporal que llamaba las mismas funciones en una base local), `tipos:bd:verificar` (CI), un `.xls`
viejo y un Excel real de contrato (solo se probó con uno ficticio generado con la forma descrita).

## 10. Cierre de pendientes (12-dic)

Migraciones nuevas, cada una junto a su tema, sin editar las aplicadas: 1270 (desactivar desde la
pantalla), 1274 (prefijos CIE-9 de fábrica, generada), 1275 (desactivar un juego), 1279 (un Excel
no entra a un contrato desactivado) y 1282 (aviso visible de cambio de proveedor). Prueba
`supabase/tests/1282_material_cierre.sql` (dos unidades; la vecina no ve ni toca nada).

**Aviso de cambio de proveedor (1282).** `app.cambios_proveedor_material(p_contrato uuid default
null)` → `vigente_desde, vigente_hasta, empresa_anterior, anterior, empresa_nueva, nueva, claves
jsonb [{clave, nombre_corto}], motivo, creado_en, quien`; solo jefatura (42501). Con contrato: lo
que causó su última escritura (los avisos y el `actualizado_en` del contrato comparten la hora de la
transacción). Sin contrato: lo que la pantalla avisa, NETO por clave y fecha (de quién la traía
antes del primer cambio a quién la trae hoy en esa fecha; ida y vuelta no sale), de los cambios que
siguen valiendo y empiezan hoy o después o se hicieron en los últimos 30 días.
`material_cambios_proveedor.orden` (identidad) desempata los de una misma transacción. Pantalla:
«N claves cambian de proveedor desde <fecha>» plegado por día en la lista de proveedores; al tocar,
de quién a quién, hasta cuándo, las claves (6 a la vista) y el motivo. El mismo aviso en el «Listo»
del Excel, tras «Pasarlo a este proveedor» (alta o agregar grupos), al desactivar o reactivar un
contrato y al quitar o volver a poner una clave. Sin contar pedidos (Quirófano).

**Excel → aviso.** Probado: aplicar un Excel que se lleva un grupo y una clave de otro proveedor
emite UNA fila (Ortomédica → Traumasur desde el inicio del contrato nuevo, las tres claves, motivo
«Pasado a otro proveedor, grupo agregado, clave agregada»); deshacer la carga, la contraria («Clave
quitada, grupo quitado, grupo recuperado, clave recuperada»). El disparador de 1281 ya lo hacía bien;
no hubo que arreglar nada de raíz. Lo único que faltaba era leerlo neto (ida y vuelta).

**Desactivar desde la pantalla (1270, 1275).** Nada se borra; todo con versión optimista y solo
jefatura.

- `app.fn_activar_empresa_proveedora(p_id uuid, p_activo boolean, p_version integer) → integer`. No
  con un contrato vigente, en extensión **o próximo** (22023, hint `contrato_vivo`; conservador: el
  próximo también trae claves). Desactivado: no recibe contratos nuevos (disparador
  `contrato_desactivado`), no se reactivan sus contratos; va al final de la lista.
- `app.fn_activar_contrato_material(p_id uuid, p_activo boolean, p_version integer) → integer`.
  Columna nueva `contratos_material.desactivado_en`: desde HOY (`app.hoy_del_servicio`) no trae nada,
  ni en extensión; lo de antes se queda (precios y cirugías anteriores). Antes de empezar = nunca
  trajo nada y no corta la extensión de otro contrato de la empresa. Estado nuevo `desactivado`.
  Reactivar: si nadie tomó mientras sus claves o grupos (22023 `exclusividad`) y su proveedor está
  activo. Un contrato desactivado no se cambia (datos, grupos, claves, Excel: 22023).
- `app.fn_quitar_clave_contrato(p_fila uuid, p_version integer) → integer` y
  `app.fn_reponer_clave_contrato(p_fila uuid, p_version integer) → integer` (versión del contrato).
  Quitar = `pasa_en = hoy` (la columna de «Pasarlo a este proveedor»; si no ha empezado, `activo =
  false`); la pantalla lo distingue (`quitada` en `app.grupo_contrato_material`: nadie la trae desde
  ese día). Volver a ponerla: si nadie la trae desde entonces.
- `app.fn_activar_juego_material(p_id uuid, p_activo boolean, p_version integer) → integer`.
  Desactivado: no se ofrece para sistemas nuevos (selector del editor, `app.juegos_material` para no
  jefatura, `fn_guardar_sistema_material` rechaza agregarlo) pero los sistemas que ya lo llevan se
  siguen guardando y el médico lo sigue viendo (antes `app.sistema_material` lo escondía). En
  pantalla: «Lo usan N sistemas: lo siguen llevando».
- Cambian (misma firma): `estado_contrato_material`, `contratos_de_claves_en` (la extensión termina
  en el corte de la fila: `pasa_en` o `desactivado_en`), `recalcular_vigencias_contrato`,
  `contrato_para_cambiar`, `empresas_proveedoras`, `empresa_proveedora` (`desactivado_en`),
  `grupo_contrato_material` (`quitada`), `reparto_claves_material` (corta también en `pasa_en` y
  `desactivado_en`), `material_reparto_antes` (motivos «contrato desactivado/reactivado» y el que
  deja la función que escribe en `app.material_accion`: «clave quitada», «clave vuelta a poner»),
  `sistema_material`, `fn_guardar_sistema_material`; los disparadores de `contratos_material` miran
  también `desactivado_en`.
- Confirmación: hoja con la lista de lo que pasa (como Ajustes) y un solo botón; si algo lo impide,
  lo dice y no hay botón. Quitar una clave: menú «…» de la fila (mover a otro grupo / quitar / volver
  a ponerla).

**Prefijos CIE-9 (1274).** `docs/referencias/catalogo-nacional/sistemas-cie9.csv` (141 sistemas, 20
con `revisar=sí`) → `scripts/material/generar-cie9.mjs` (`--verificar`) → 1274:
`app.cie9_de_fabrica(p_sistema text) → text[]`, `app.sembrar_cie9_material(p_servicio uuid) →
integer` (internas). Los sistemas sugeridos de cada servicio existente reciben prefijos SOLO si los
tienen vacíos (por `de_fabrica`); los servicios nuevos nacen con ellos por un disparador BEFORE
INSERT en `sistemas_material` (versión 1; sin siembra, por el interruptor de pruebas, no hay filas).
La 1272 no se tocó; la prueba 1271 ahora espera los prefijos en el sugerido que revisa.

Sin verificar aquí: sesión real de jefe (no hay Supabase Auth local; se recorrió con una página
temporal que montaba los componentes reales con datos ficticios) y `tipos:bd:verificar` (CI).

## 11. Etapa A: configuración como la maqueta del 22-dic (rama `material-a`, 23-dic)

**Numeración.** Mismas migraciones, mismo orden; números definitivos al entrar a `develop`: 1020→1265, 1021→1266, 1022→1267, 1025→1268,
1026→1269, 1027→1270, 1030→1271, 1031→1272, 1032→1273, 1033→1274, 1034→1275, 1040→1276, 1041→1277,
1042→1278, 1043→1279, 1050→1280, 1051→1281, 1052→1282 (y sus pruebas). Sin aplicar en ningún
ambiente: lo nuevo se corrigió en su propio archivo.

**Rutas.** `/configuracion/material` y sus secciones `/proveedores`, `/claves`, `/sistemas`
(`GRUPOS_MATERIAL` en `src/lib/navegacion/configuracion.ts`). `/jefatura/material…` redirige.

**Capas.** Consultas y validación en `src/lib/datos/material/` (`lecturas`, `claves`, `sistemas`,
`contratos`, `excel`): `(cliente, datos planos) → Salida`. Las acciones solo pasan por `conJefe`.

**Renglones de un sistema.** `sistema_renglones`: `principal` y `complemento` se sustituyen por
`opcional`; se agrega `medida` (hasta 20 letras) y `medida_comparable` (generada,
`app.medida_material_comparable`); único `(sistema_id, clave, medida_comparable)`.

- `app.sistema_material(p_id)` (misma firma): pieza `{tipo, clave, nombre_corto, medida, opcional,
  tipo_clave, descripcion, nota, excluida}`; juego `{tipo, juego_id, nombre, claves, opcional, nota}`.
- `app.fn_guardar_sistema_material(…)` (misma firma): `p_renglones` con `{tipo, clave, medida,
  opcional, nota}` o `{tipo, juego_id, opcional, nota}`. 22023 si nada viene puesto, si se repite
  clave y medida, o si un juego trae medida.
- `app.grupos_material_disponibles`: cada clave trae además `descripcion`.

**Para la etapa B.** `guardarComoSistema(cliente, {nombre, region, para?, renglones})` en
`src/lib/datos/material/sistemas.ts`; quien no es jefatura recibe 42501 de la base. El nombre con su
medida: `nombreDeRenglon`.

**Rangos del catálogo.** `src/lib/material/rangos.ts`: `rangoDeLongitud`, `rangoDeDiametro`,
`rangoDeOrificios` y `avisoDeMedida`, a partir de la descripción de la clave (servirán en el cierre).

## 12. Etapa B: el pedido, la base del proveedor y el material usado (rama `material-b`, 23-dic)

`solicitudes_material` no cambia: el pedido del panel cuelga de ella en
`solicitud_material_pedidos`, `_opciones`, `_renglones` y `_claves`. `fn_pedir_material_simple`, el
vale de Piso, `estado_material_de` y la regla de «sin contestar» (0642) siguen igual.

**Quirófano ya está conectado (etapa C, abajo).** En Piso y Acceso no hay ningún componente: lo conecta
Piso.

### Funciones (esquema `app`; el servicio sale de la sesión)

| Función | Qué hace |
|---|---|
| `fn_pedir_material(p_cirugia, p_estancia, p_opciones, p_observaciones, p_version, p_clave)` | Pide o cambia. Una de las dos primeras. `p_opciones`: 1 a 3 de `{sistema_id, renglones: [{tipo:'pieza', clave, medida, cantidad, complemento} \| {tipo:'juego', juego_id}]}`. Devuelve `{solicitud_id, version, estado, nombre, folio, conservadas, repetido}`. Con pedido previo, `p_version` es obligatoria. La opción que no cambia conserva su respuesta. |
| `pedido_material(p_cirugia, p_estancia)` | El pedido completo con su estado. Empresa solo a jefatura; precios, a nadie. |
| `estados_material(p_cirugias[], p_estancias[])` | Estado de muchas de una vez: `(cirugia_id, estancia_id, estado, opcion, nombre, sin_confirmar)`. Para listas y programación. |
| `vale_material(p_cirugia, p_estancia)` | Datos del vale. |
| `fn_marcar_vale_impreso(p_cirugia, p_estancia)` (1291) | El vale salió a imprimir: `impreso_en` e `impreso_por` del pedido, y «, impreso» en la nota del pendiente de Piso. |
| `fn_material_no_requiere(p_estancia)` (1292) | «No requiere», aunque antes se haya contestado «Sí»; quita su pendiente. Solo sin pedido. |
| `fn_marcar_opcion_material(p_opcion, p_estado, p_version)` | Jefatura, a mano: `confirmada`, `sin_existencia` o `pendiente` (quita la marca). |
| `fn_marcar_material(…)` | La de siempre, misma firma; con pedido del panel mueve sus opciones. |
| `pedidos_que_cambian(p_accion, p_datos)` | Jefatura. Aplica en seco (`excel`, `contrato` o `grupos`) y dice qué pedidos cambian. No guarda nada. |
| `solicitudes_del_proveedor(p_desde, p_hasta)` · `proximos_por_programar()` · `concentrado_material_proveedor(p_hasta)` | Solo la sesión del proveedor: lo de su empresa, sin precios ni otras empresas. |
| `dia_del_proveedor()` (1289) | Hoy, hasta dónde ve y la zona de su hospital. |
| `fn_responder_material(p_solicitud, p_fecha, p_tengo[], p_no_tengo[], p_nota)` | El proveedor contesta clave por clave. No se admite el día de la cirugía ni si el día ya cambió. |
| `material_usado_de(p_cirugia)` · `fn_guardar_material_usado(p_cirugia, p_datos, p_version, p_clave)` | Lo usado. `p_datos`: `{opcion_id, no_se_uso, renglones: [{clave, medida, medidas: [{valor, cantidad}], cantidad}]}`. Contrato, empresa y precio se congelan en `material_usado_costos` (solo jefatura). |
| `material_usado_pendiente()` | A quién le falta y qué, exactamente. |

Estados: `falta_pedir`, `solicitado`, `confirmado`, `sin_existencia`, `no_requiere` y `sin_contestar`.
`sin_confirmar`: es para hoy y nadie alcanzó a confirmar.

**Cambios.** Otro día, o un contrato que cambia el proveedor de sus claves: lo confirmado vuelve a
«Solicitado» solo. Otra hora, turno o sala: sigue confirmado y queda el aviso. Lo hacen disparadores
al terminar la operación, venga de donde venga; Quirófano no llama nada.

### Cómo se conecta cada pieza

Componentes en `@/componentes/material`; acciones y fuentes ya hechas en `src/app/(personal)/_material/`;
lecturas en `@/lib/datos/material/{pedido,usado}` (`(cliente, datos) → Salida`).

| Pieza | Conexión |
|---|---|
| Tarjeta + panel + vale en una ficha que se abre en el navegador | `<MaterialDeFicha destino paciente … marca soloLectura estanciaId />` (`_material/MaterialDeFicha`): la lee sola; con `estanciaId` ofrece «No requiere» mientras no haya pedido. |
| Tarjeta + panel + vale en una ficha | `<MaterialDe destino={{cirugiaId} \| {estanciaId}} pedido paciente operacion diagnostico cie9 alCambiar alNoRequerir />` (`_material/MaterialDe`). El `pedido` lo lee la página con `leerPedido(cliente, destino)`. |
| Solo el panel (consulta externa, urgencias: la cirugía aún no existe) | `<PanelPedirMaterial fuentes={fuentesDePedir(esJefe)} borrador alGuardar alGuardado textoGuardar />`. `alGuardar` no manda nada y `alGuardado(borrador)` lo entrega; al crear la cirugía, `pedirMaterial({cirugiaId}, cargaDePedido(borrador), version, clave)`, con la versión que dé `leerPedido` si ya hay pedido. |
| Insignia | `<InsigniaMaterial estado opcion nombre />`; en bloques chicos, `<MarcaMaterial … />`. Datos: `leerEstados(cliente, {cirugias, estancias})`, una sola consulta por lista. |
| Requisito de la mesa | `<RequisitoMaterial estado opcion nombre>` dentro de la lista de requisitos (`<ul>`); a la derecha, sus hijos. |
| Material usado en el cierre | `<CapturaMaterialUsado vista valor alCambiar piezas={buscarPiezasUsadas} />`, controlado: `borradorDeUsado(vista)` para empezar y `cargaDeUsado(b)` para guardar con `guardarMaterialUsado` tras cerrar. No detiene el cierre. |
| Material usado, después | `<HojaMaterialUsado abierto alCerrar vista fuentes={fuentesDeUsado(cirugiaId)} alGuardado />` |
| Pendiente «Material usado» | `leerFaltaMaterialUsado(cliente)` y `<InsigniaFaltaUsado />` |
| Vale | `<ValeDeMaterial ruta={rutaDelVale(destino)} paciente disparador alImprimir />`; `alImprimir` llama a `marcarValeImpreso(destino)`. El PDF: `GET /api/material/vale?cirugia=` o `?estancia=` |

Al vaciar pacientes se vacían también estas tablas.

### Etapa D: la página del proveedor (rama `material-d`, 23-dic)

- **1289:** `dia_del_proveedor()`, y `contestada` en cada clave de `solicitudes_del_proveedor` (para que
  «No la tengo» también venga puesto al reconfirmar). Prueba: `supabase/tests/1289_*` y la 1283.
- **Pantalla:** `src/app/(personal)/proveedor/`. Lectura y respuesta en `@/lib/datos/material/proveedor`;
  marcas, días y textos en `@/lib/material/proveedor` (puro). Los avisos de Acceso (equipo nuevo, código
  de PIN) siguen igual, en `AvisosDeAcceso`. Se pone al día al volver a la app, sin sondeo: un sondeo
  contaría como uso y la sesión no se bloquearía sola.
- **Ligar cuenta y empresa:** `ligarPersona` (`@/lib/datos/material/contratos`) llama a
  `app.fn_cambiar_datos_proveedor` de Acceso con la sola `referencia`; nada de Acceso cambió. Antes
  comprueba que la empresa sea del servicio. Si después, en Accesos, se cambia a la persona a una empresa
  escrita de otra forma, la liga se pierde y hay que ponerla otra vez.
- **Límite conocido:** si el médico cambia una opción ya contestada, esa opción es nueva para la base y
  sale «Por confirmar» sin sus marcas anteriores.

### Etapa C: conectado en Quirófano (rama `material-c`, 23-dic)

**1290** (única migración): `fn_cerrar_cirugia` ya no exige palomear el material (se quita ese candado con
`pg_get_functiondef`; lo demás, igual) y `material_usado_falta` también cuenta lo pedido solo en texto. Lo
cerrado con la lista de antes no se vuelve pendiente. Prueba: 1288 (§2 bis) y 940.

| Dónde | Qué quedó |
|---|---|
| Mi servicio, listas y bloques | `leerMiServicioSemana` y `leerColaMiServicio` pegan `materialPedido` con UN `leerEstados` cada una (la franja «En la colegiada» necesita además su `cirugia_id`). `marcaMaterial` en los bloques, `InsigniaMaterial` en la cola. |
| Mi servicio, cola | `MaterialEnCola`: «Elegir material» (el panel directo), «No requiere», «Ver material». Va siempre en el mismo lugar del renglón para que «Material guardado» no se cierre al refrescar. |
| Mi servicio, ficha | `MaterialFichaMs`: `MaterialDeFicha`, o `MaterialUsadoDe` si ya se operó. Piden y cambian jefe y suplente; los demás ven e imprimen el vale. |
| Mi servicio, pendiente | `leerFaltaMaterialUsado` en `leerAvisosMs`: pastilla «Falta material usado» y campana del teléfono, para todos. |
| Mesa | `MaterialEnRequisitos` dentro de `RequisitosCirugia`, solo en las del servicio de quien mira. Con `pedir`, la jefatura pide ahí lo que falte. Las de otro servicio, como siempre. |
| Solicitud externa | `PanelPedirMaterial` sin guardar. Al enviar, `p_material.texto` lleva el nombre de la opción 1 y luego `pedirMaterialDeSolicitud` lo cambia por el pedido completo. Si falla, la cirugía ya está en la cola con ese nombre y se reintenta con lo elegido (misma clave). |
| Cierre | `CapturaMaterialUsado`; se guarda después de cerrar. Si falla, `MaterialTrasCerrar` lo reintenta sin volver a escribir. `MaterialUsadoDe` en el cierre recién hecho y en su página. |

**Anular el cierre (1262):** `material_usado` no se toca. Sin cierre no hay pendiente; al volver a cerrar,
lo anotado viene puesto, y si nadie lo cambia no se guarda otra vez.

`guardarMaterialUsado` no refresca la página (se perderían las fotos por subir del resultado): quien lo usa
lee lo suyo. `fn_pedir_material_simple` y `fn_marcar_material` siguen, con su capa en
`src/lib/datos/quirofano/programar.ts`, pero ninguna pantalla de Quirófano las llama ya.

**Sin conectar:** «Mis solicitudes» no muestra el pedido (la maqueta no lo trae). E2E:
`quirofano-material.spec.ts`.

### Urgencias (rama `material-u`, 23-dic; sin migración)

- **Formulario:** `PanelPedirMaterial` en lugar del texto, como en la solicitud externa. `fn_solicitar_urgencia`
  recibe el nombre de la opción 1 y luego `completarPedido(cirugiaId, carga, clave)` lo cambia por el pedido
  completo (es lo mismo que usa `pedirMaterialDeSolicitud`). Si falla, la urgencia ya está registrada y se
  pide otra vez con lo elegido y la misma clave.
- **Impresión:** «Imprimir solicitud» queda junto a «Imprimir paquete de urgencia». El paquete no
  cambia de hojas. En una urgencia sin cama, el vale dice «Urgencias» y no «C. ext.».
- **«Urgencias de la guardia»:** `leerUrgenciasDeLaGuardia` pega `materialPedido` con UN `leerEstadosPorId`
  para las dos listas; `InsigniaMaterial` y `MaterialEnCola puede="urgencia"`: mientras no haya pedido (o solo
  esté escrito) lo pide cualquiera del servicio; ya pedido, lo cambia solo la jefatura.

### Para conectar en Piso (rama `material-p`, 23-dic; 1291 y 1292)

Las funciones de Piso no cambian: `fn_pedir_material` deja el rastro que ya leen. Prueba:
`supabase/tests/1291_material_y_piso.sql`.

- **Pendientes:** pedir cierra todos los de material abiertos de la estancia, también el reabierto con
  «Deshacer» y el que espera «Confirmar que llegó». Si no había ninguno, lo crea ya cerrado: así
  `material_solicitado_de` contesta que sí.
- **Folio e impresión:** la nota de cierre dice «Material solicitado · vale M-000005» y, al imprimirlo,
  «…, impreso». La solicitud de Piso sigue `sin_imprimir`: `impresa` exige una hoja de `formatos_emitidos`,
  con otro folio y otro formato que el papel que se entregó.
- **Folio:** `folioDeVale` y `app.material_folio` ponen el prefijo «M-»; el número guardado no cambia.
- **Vale viejo de Piso:** el panel recibe siempre el pedido y dice «Se había pedido escrito: …».
- **Sugeridos:** sin CIE-9 (o si ningún sistema lo lleva), `sugeridosPorDiagnostico` compara el diagnóstico
  con la región y el «para» de cada sistema.
- **Guardar y luego imprimir** (todas las pantallas): «Guardar material» → «Material guardado», con «Imprimir
  solicitud» y «Listo». La propiedad `modo` ya no cambia nada: se puede quitar.
- **Al guardar:** `alCambiar(pedido)` en `MaterialDe` (ya releído); en `PanelConVale`, `alPedir({solicitudId,
  version, folio, estado})` con el panel todavía abierto y `alCerrar()` cuando la persona termina. La base ya
  cerró el pendiente: el panel no puede vivir dentro de algo que desaparezca con él.
- **Quién cambia (1293):** `pedido.puedeCambiar` y `pedido.motivoNoCambia` (`cerrado`, `sin_nombre`,
  `con_fecha`, `externa`, `urgencia`; textos en `TEXTO_NO_CAMBIA`). La tarjeta quita sola el botón y dice por
  qué. `fn_pedir_material` lo exige: P0001 con pista `solo_jefatura`. Toma la estancia y su cirugía viva antes
  de mirar la fecha, como quien programa. Pruebas: `supabase/tests/1293_*` y `concurrencia_material.sh`.
- **Con fecha y sin pedido:** el primero lo hace cualquiera del servicio; desde ahí, solo la jefatura.
