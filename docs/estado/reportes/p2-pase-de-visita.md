# p2 · Modo pase de visita

Cubre la Pieza 1 (V1–V4) de `docs/propuestas/pase-de-visita-modo-pendientes-y-secciones.md`, con
la maqueta `docs/maquetas/pase-de-visita-y-modo-pendientes.html` y las decisiones del 3 dic
(`docs/decisiones/2026-12-03-cierre-de-piso.md`: pase personal, camino A de §2.10).

Rama `p2-pase-de-visita`, fusionada con `origin/foundation` 434da98. Trae:

- a1: «¿Para un residente?» y «Prioritario» en «Agregar pendiente», `useLlevarAlPendiente` y
  `?pendiente=` en el censo.
- v2 de valoraciones: 0460–0466, demo corrida 8.
- s1: secciones plegadas del Resumen de piso.
- d1: arreglo de la demo.

Fusiones:

- **f34e893** (v2):
  - Único choque: `supabase/demo/EJECUTAR`. Queda `corrida=9`.
  - `sembrar.sql` y las listas blancas de `999_guardas_globales.sql` se unieron solas.
  - `src/tipos/bd.ts`: con todas las migraciones aplicadas, el generador da exactamente el
    archivo fusionado.
- **434da98** (s1 y d1): chocaron `HoyEnElPiso.tsx` y `hoy/page.tsx`. Se conservó todo:
  - Las secciones plegadas de s1, tal como están.
  - El botón «Pase» en la barra.
  - «Continuar en la X» a la vista, arriba y fuera de toda sección; el e2e lo comprueba.
  - La línea del jefe dentro de «Cómo va la guardia».
  - La línea plegada de esa sección suma «pase X de N vistos». Las cifras salen de la misma
    función que la línea de adentro (`cifrasPaseGuardia` en `src/lib/dominio/pase/pase.ts`), para
    que coincidan. Se agregó un parámetro opcional `pase` a `resumenGuardia`
    (`src/lib/dominio/hoy/secciones.ts`), con su prueba en `secciones.test.ts`; sin él, la línea
    queda como la dejó s1. Como toda parte de s1, se corta por ancho y queda completa en el
    `title`.
  - Demo 7e más robusta ante el reloj: los vistos de ayer solo van a pacientes ya internados al
    empezar el día de guardia de ayer, a las 08:00 de ese día en la zona de la unidad. Así ninguno
    queda antes del ingreso ni en el futuro, a cualquier hora del CI.

- Migración: 0480 (rango 0480–0489).
- Prueba SQL: `supabase/tests/480_pase_de_visita.sql`, con dos unidades.
- E2E: `e2e/pase-de-visita.spec.ts`, como residente, médico de base y jefe.
- Capturas: `docs/capturas/p2-pase-de-visita/` (390 y 1280).
- **Demo:** cambió la siembra. Bloque 7e, «vistos del pase». `supabase/demo/EJECUTAR` pasa a
  **`corrida=9`**. v2 ya la había subido a 8; 9 cubre ambas.
- No toca `CicloPendiente.tsx`, `EmbudoProgramar`, el embudo de valoración, la entrega, el impreso
  ni SQL 0460–0479.
- No construye la hoja de asignar: usa la que ya existe por `piso.resolver` y deja el enganche.

## 1. Qué cambia en pantalla

### Pase de visita (`/hoy/pase`)

**Una tarjeta por paciente.** En el teléfono:

- Se recorre como una galería: deslizando (scroll-snap nativo), con ‹ › o con los puntos de la tira.
- Arriba: «1 de 38 · faltan 12 de ver».
- La tarjeta cabe en 390 × 844 sin desplazar (lo comprueba el e2e).
- Con `prefers-reduced-motion` no hay deslizamiento animado ni entrada de la ficha.
- El pase cubre la barra de pestañas; «Salir» vuelve a Resumen de piso.

**Orden.** Por cama; los que esperan cama (Urg./Esp.) y los sin cama van al final.

**Filtros:**

- «Todo el piso».
- «Mis pacientes»: solo aparece si la persona tiene alguno.
- «Faltan de ver»: se congela al elegirlo, para que la tarjeta no desaparezca bajo el dedo al marcarla.
- El médico de base abre en «Mis pacientes».
- El filtro y el paciente quedan en la URL (`?paciente=&filtro=`).

**Contenido de la tarjeta:**

- Cama: roja si está grave, naranja si espera cama.
- Nombre, edad · sexo · día · tratante.
- Estado y chips de Grave y Espera.
- Diagnóstico y plan.
- Franja «Le falta» con el siguiente paso.
- Cinco laboratorios con su toma («Hoy 06:40»); en rojo los que están fuera de rango.
- Pendientes ordenados y con tope, más «y N más · abrir ficha».
- «Lo último»: los dos hechos más recientes, con quién.
- Si alguien más ya lo vio: «Lo vio X a las 08:12».

**Acciones de un toque:**

- **«Visto ›»**: deja «Visto en pase de visita por… a tal hora» y pasa al siguiente.
  - Sin aviso flotante: el punto de la tira se pone verde, la cuenta baja, un mensaje `aria-live` lo
    anuncia y la tarjeta muestra «Visto · Deshacer» durante 10 minutos.
  - Es idempotente: con doble toque u otro aparato devuelve el mismo.
- **«Sigue igual» / «Cambió algo»**: solo residentes y jefe, cuando el paciente está «Sin actualizar
  hoy».
- **Renglón de pendiente**: se completa desde el renglón (Imprimir, Capturar, Recabar, Contestar,
  Corregir o Hecho), con el mismo `piso.resolver` del censo. El médico de base y el jefe ven
  «Asignar», que abre la hoja de asignar existente.
- **«＋ Pendiente»**: es el mismo diálogo «Agregar pendiente» de la Ficha (a1). El jefe tiene
  «¿Para un residente?» y «Prioritario»; el médico de base, «pedido».

**Retomar:**

- Pastilla «Pase de visita · 303 · Volver ✕» al salir al censo o a la ficha. Vive en
  `sessionStorage` y caduca a las 3 h.
- En Resumen de piso, tarjeta «Pase de visita · sin terminar · Vas en la 303 · 1 de 4 · Continuar en
  la 303». Sale de los vistos de hoy, así que desaparece al día siguiente.
- Al terminar, tarjeta de fin: «Faltan N de ver», para ir a la primera que falta.

**Computadora (≥ 768 px):**

- Lista de camas a la izquierda (punto verde si ya se vio, número de pendientes) y tarjeta grande a la
  derecha.
- Leyenda de atajos: ↑↓ ←→ cambian de paciente · V visto · P pendiente · I sigue igual · Enter abre
  el primer pendiente · Esc sale.
- La ficha se abre en el inspector y la tarjeta le deja sitio.

### Entradas

- Resumen de piso: botón «Pase» en la barra («Pase de visita» desde 1536 px; a 1280 el nombre
  completo sacaba de la pantalla «Entrega de guardia»).
- Resumen de piso: tarjeta «Continuar en la X».
- Barra lateral y menú: destino «Pase de visita» (estetoscopio, morado, sin atajo de teclado).
- Ficha del censo: ícono de estetoscopio, que abre el pase en esa cama.
- Para el jefe, en «Cómo va la guardia»: «Pase de hoy: X de N vistos · M pendientes nuevos». Si ayer
  hubo pase, se añade «No se vieron ayer en pase: 312, 318, Urg.». Son solo cifras de conjunto, sin
  nombres (§2.11.1).
- Registro de la ficha: «Visto en pase de visita · Por X».

## 2. Modelo de datos (0480)

`public.pase_vistos`: un renglón por visto, con estas columnas:

- `unidad_id` y `servicio_id`, obligatorios, con llaves compuestas a servicios, estancias y personal;
- `estancia_id` y `persona_id`;
- `fecha`: día de guardia, con corte a las 07:00 en la zona de la unidad
  (`app.zona_horaria_servicio`);
- `visto_en`;
- `pendientes_abiertos` al marcar: mide el palomeo sin preguntar;
- `aparato`;
- `clave_idempotencia`, única por servicio;
- `anulado_en` y `anulado_por`.

Reglas:

- Un solo visto vigente por servicio, estancia, persona y día.
- RLS activo y forzado. Solo se lee lo del propio servicio; se escribe únicamente por las funciones.
- El disparador `inmutable` impide borrar y solo permite anular, una vez.

Funciones (todas obtienen el servicio de la sesión en su primera línea):

- `app.fn_pase_visto(estancia, aparato, clave)`: busca la estancia dentro del servicio con
  `app.censo_tomar_estancia`.
- `app.fn_pase_anular_visto(visto)`: el «Deshacer». Lo puede usar quien lo marcó o el jefe, el mismo
  día y dentro de 10 minutos. Es idempotente.
- `app.pase_de_visita()`: una sola lectura con:
  - fecha, zona y quién mira;
  - los vistos de hoy del servicio;
  - `mi_inicio`;
  - `agregados`;
  - los conteos del servicio;
  - los dos últimos hechos por paciente;
  - `ayer_sin_ver` y `hubo_pase_ayer`.
- `app.pase_de_visita_en(p_ahora)`: la misma lectura con la hora fija, para las pruebas. No se
  concede a la app.
- `app.pase_vistos_de(estancia)`: los vistos de un paciente, para el Registro.

Sin delete, sin tareas programadas y sin `'America/Merida'`. `src/tipos/bd.ts` se regeneró con
`npm run tipos:bd`.

App:

- `src/lib/dominio/pase/pase.ts`: orden, filtros, tope de pendientes, acción de cada renglón, franja,
  labs, «Lo último» y punto de retorno. Lo prueban 18 pruebas en `pase.test.ts`.
- `src/lib/datos/pase.ts`: acceso a datos.
- `src/app/(personal)/hoy/pase/`: página, acciones, tarjeta, acceso, pastilla y retorno.

Cambios en archivos compartidos, mínimos:

- `HoyEnElPiso.tsx`: una prop `pase` con tres huecos (acceso, continuar y guardia). Queda localizado
  para que s1 lo envuelva.
- `hoy/page.tsx`: una lectura más, en paralelo.
- `layout.tsx`: la pastilla.
- `PanelFicha.tsx`: el ícono.
- `bloques.ts`: el destino.
- `censo/lectura.ts`: los vistos en el Registro.

## 3. Verificación (sobre el árbol fusionado con 434da98)

| Comando | Resultado |
|---|---|
| `npm run lint` | ✓ sin hallazgos |
| `npm run tipos` | ✓ |
| `npm run pruebas` | ✓ 106 archivos, 1155 pruebas |
| `npm run build` | ✓ |
| `npm run formato:verificar` | ✓ |
| `BASE_REF=origin/develop npm run verificar` | ✓ migraciones en orden, frontera, secretos, aislamiento |
| `BD_LOCAL=p2_pase npm run bd:todo` | ✓ 97 de 97 |
| `scripts/probar-demo.sh` | ✓ siembra, resiembra idempotente, sin fechas futuras ni anteriores al ingreso, guardas 999, prueba 230, corrida nueva y retiro |
| `BD_RELOJ_ACCION=demo scripts/bd-reloj.sh` (las cinco horas del CI) | ✓ 2026-12-03 07:02, 07:47 y 00:10; 2026-12-31 23:50; 2027-01-01 07:02 |
| `scripts/bd-reloj.sh` (suite a las tres horas del CI) | ✓ 00:10 y 2026-12-31 23:50 en paralelo. 07:05 falló la primera vez porque el puerto de su Postgres desechable estaba ocupado (no arrancó). Repetida en otro puerto: ✓ 97 de 97 |
| `supabase db reset` en la pila propia + `tipos:bd:verificar` | ✓ `src/tipos/bd.ts` al día |
| `e2e/pase-de-visita.spec.ts` (Chromium) | ✓ 4 de 4 |
| E2E completo, Chromium, `--trace off` | ✓ 355 pasan, 126 omitidas (las de WebKit), 0 fallan (28.9 min) |

Lo que cubre el e2e del pase:

1. **390, residente:**
   - tarjeta 1 de 4 sin desplazar, con «y 1 más», tres «Imprimir» y «Sigue igual»;
   - «Visto ›» queda en la base (aparato `telefono`, 4 pendientes abiertos) y avanza;
   - «Hecho» en una curación;
   - labs en rojo;
   - «＋ Pendiente» con texto libre;
   - Censo → pastilla → Volver;
   - Salir → «Continuar en la 302»;
   - tarjeta de fin.
2. **390, médico de base:** abre en «Mis pacientes», ve «Asignar», no ve «Sigue igual» y marca el
   visto.
3. **1280, jefe:**
   - entra desde la barra lateral;
   - Enter abre la hoja de asignar;
   - V marca y avanza; ↑ regresa; «Deshacer» anula;
   - P abre el diálogo con «Prioritario»;
   - Esc vuelve a Resumen, con la línea «Pase de hoy: 1 de 4 vistos»;
   - vuelve a entrar desde la barra lateral.
4. **Ficha:** la ficha del censo ofrece el pase desde esa cama.

## 4. Enganches

| Enganche | Dónde | Estado |
|---|---|---|
| «Quién tiene la pelota» | `pelotaDe()` en `src/lib/dominio/pase/pase.ts`; la franja ya tiene su lugar | Devuelve `null`. La función pura la construye v3; al llegar, `pelotaDe` la llama |
| Hoja de asignar | El renglón «Asignar» y Enter llaman a `piso.resolver(...)`, que abre la `HojaAsignar` existente para el jefe y el médico de base | No construí hoja nueva |
| Origen «nació en el pase» | `agregados` y `agregados_servicio` cuentan, como aproximación, los pendientes **manuales** creados desde el primer visto de quien mira (o desde el inicio del día de guardia). Comentario ENGANCHE en `PaseDeVisita.tsx` junto a `AgregarPendiente` | Cuando el pendiente tenga columna de origen, se cambia la cuenta en `pase_de_visita_en` |
| Orden del motor M1 | `ordenarPendientes()`: prioritario → protocolo → más antiguo | Se reemplaza por el orden del motor cuando exista |
| Línea V4 en la entrega | «No se vieron ayer en pase» debería ir en la entrega de guardia, que es de v2 | Por ahora está en «Cómo va la guardia» del jefe. El dato ya sale de `pase_de_visita().ayer_sin_ver` |

## 5. Decisiones tomadas

- **Pase personal (camino A).** Cada quien marca sus vistos y la tarjeta dice quién más lo vio.
- **Visto sin aviso flotante.** El aviso tapaba la tarjeta siguiente; la confirmación es el punto
  verde, la cuenta, el `aria-live` y el «Deshacer» dentro de la tarjeta.
- **Tope adaptable de pendientes:**
  - 3, o 2 con recomendaciones, o 1 cuando está la franja «Sin actualizar hoy»;
  - +1 en pantallas de 760 px o más de alto y +1 en las de 830 px o más;
  - 6 en la computadora;
  - el resto, en «y N más».
- **Cinco laboratorios fijos:** Hb, TP, plaquetas, glucosa y TSH.
- **Pastilla de retorno en `sessionStorage`.** Es comodidad por pestaña, no dato. Caduca a las 3 h.
- **«Mis pacientes»** solo aparece cuando hay alguno.
- **El teléfono cubre la barra de pestañas.** El pase es un modo; la ficha se abre encima, dentro del
  propio pase.

## 6. Preguntas para Ángel

1. Leucocitos y creatinina no existen en el catálogo de laboratorios, así que los cinco son Hb, TP,
   plaquetas, glucosa y TSH. ¿Se agregan esos dos al catálogo, o estos cinco bastan?
2. ¿El médico de base también debe tener «Sigue igual»? Hoy solo lo tienen residentes y jefe, como
   en la propuesta.
3. Palomeo: ya se guarda cuántos pendientes abiertos tenía el paciente al marcar. ¿Quieres un
   indicador con eso (solo de conjunto), o basta con tenerlo guardado?

## 7. Limpieza

- Pila propia de Supabase (`p2-pase`, puertos 5582x) apagada.
- `supabase/config.toml` restaurado.
- `.env.local` borrado.
- Bases `p2_pase` y `p2_pase_demo` borradas.
- Capturas ajenas que regeneró el e2e completo restauradas.
