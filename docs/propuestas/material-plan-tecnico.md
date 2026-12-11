# Material de osteosíntesis: plan técnico de construcción

Especificación: `docs/especificacion/material-de-osteosintesis.md` (manda). Origen:
`docs/especificacion/origen/material-de-osteosintesis.md`. Maqueta aprobada:
`docs/maquetas/material-configuracion.html`. Rama: `material` (parte de `origin/quirofano`; traerla
seguido). Construye la sesión «Argus · Material»; Quirófano construye el pedido y la página del
proveedor.

## 0. Acuerdos con Quirófano (11-dic)

- **Migraciones de Material: 1020–1069.** 0850–1019 son de Quirófano; 0822+ de Acceso.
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

- Migración: encabezado `-- 1020 · Título.`, `Origen:`, viñetas del modelo y del contrato de cada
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
- Prueba SQL: `supabase/tests/1020_material_catalogo.sql` (modelo: `818_acceso_proveedores.sql`):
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
| 1. Catálogo de claves | 1020–1022 | Catálogo nacional global, datos, capa por servicio, búsqueda, pantalla |
| 2. Proveedores y contratos a mano | 1025–1029 | Empresas, contratos, extensiones, grupos, claves contratadas, exclusividad |
| 3. Sistemas de osteosíntesis | 1030–1034 | Juegos, sistemas, sugeridos, vistas previas |
| 4. Subir Excel y cotejo | 1040–1044 | Importación, cotejo, decisiones, aplicar, deshacer, registro |
| 5. Proveedor solo y cambio de contrato | 1050–1054 | Resolver proveedor, pedidos que cambian, llaves hacia Quirófano |
| 6. Listo para devengo | 1060+ | Con Administrativo |

## 3. Etapa 1: catálogo de claves

**1020 · tablas.**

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

**1021 · datos.** `insert … on conflict (clave) do update` con las 548 claves, generado de
`docs/referencias/catalogo-nacional/catalogo-ortopedia.csv` y `nombres-cortos.csv` por un guion en
`scripts/material/generar-catalogo.mjs` (queda en el repo para futuras ediciones del catálogo; su
salida es la migración).

**1022 · funciones.**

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

**Hecho cuando:** bd:todo en verde con la prueba 1020 (dos unidades); lint, tipos, pruebas, build
y verificar en verde; la pantalla recorrida con Playwright en escritorio y teléfono.

## 4. Etapa 1: hecha (11-dic)

Migraciones 1020–1022, prueba `supabase/tests/1020_material_catalogo.sql`, pantalla
`/jefatura/material` y `/jefatura/material/claves`. Diferencias con el plan: sin columna `nota`;
`oculta` sin control en pantalla; columna `categoria` (14 categorías); 5 claves 537; búsqueda con
texto normalizado guardado en vez de índices GIN; quitar una equivalencia cambia el veredicto a
`distinta`. Sin verificar aquí: recorrido con sesión real de jefe (no hay Supabase Auth local) y
`tipos:bd:verificar` (CI).

Contrato: `app.buscar_claves_material(p_texto, p_categoria, p_limite)`, `app.clave_material(p_clave)`,
`app.categorias_claves_material()`, `app.fn_editar_clave_material(...)`,
`app.fn_marcar_equivalencia(...)`; ayudantes `app.lector_de_material()` y
`app.exigir_jefatura_de_material()`.

## 5. Etapa 3 (va antes que la 2): sistemas de osteosíntesis — migraciones 1030–1034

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

**Datos de fábrica.** Los 140 sistemas y 12 juegos de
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

**Hecho cuando:** bd:todo en verde con `supabase/tests/1030_material_sistemas.sql` (dos unidades;
que sembrar en A no toca B; médico y residente leen activos y no editan; proveedor 0 filas y 42501;
choque de versión; nada se borra); lint, tipos, pruebas, build y verificar en verde; pantalla
recorrida en escritorio y teléfono, claro y oscuro.

## 6. Etapa 3: hecha (11-dic)

Migraciones 1030 (tablas), 1031 (siembra generada por `scripts/material/generar-sistemas.mjs`) y
1032 (funciones); prueba `supabase/tests/1030_material_sistemas.sql`; pantalla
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
