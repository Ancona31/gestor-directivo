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
