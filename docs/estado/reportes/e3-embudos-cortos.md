# E3 · Embudos cortos, barra «Sigue» y «Sigue igual» de un toque

Rama local `e3-embudos-cortos`, desde `origin/foundation` (c55e530). Sin push ni PR. Fuente de
verdad: `docs/decisiones/2026-12-02-entrevista-mesa-de-mejora.md`, puntos **6–9 y 21**; síntesis de
la mesa (`docs/propuestas/mesa/00-sintesis.md`, paquetes 1 y 2, choques C6–C8), recorrido de Piso
(`02-piso.md`) y barra «Sigue» de la pendientera (`03-pendientera.md` §2.5). Migración nueva:
**0340** (rango 0340–0349). Solo datos ficticios. Nada de Quirófano, entrega de guardia ni tabla
del censo; «Hoy en el piso» solo se tocó en la lista «Sin actualizar hoy» (ver «Coordinación»).

## Toques, antes → después (teléfono 390 px, residente, desde la ficha abierta)

«Antes» es la medición real del recorrido de la mesa (`02-piso.md`, tabla de flujos, Playwright
sobre 7c764a3; el mismo camino seguía igual en c55e530: las pruebas de `salidas.spec.ts` y
`fuera-de-la-unidad.spec.ts` lo afirmaban). «Después» lo cuenta la prueba nueva
`e2e/embudos-cortos.spec.ts` con `expect(toques).toBe(n)`, y verifica que no aparezca «Revisa y
confirma» ni «Listo».

| Flujo | Antes | Después | Qué se quitó |
|---|---|---|---|
| Egresar a un listo para alta (por sus medios, sin pendientes) | 4 (Egresar, medio, «Egresar · Alta», Listo) | **2** (Egresar, medio) | revisión y «Listo» |
| Salir de la unidad (unidad escrita) | 8 + teclear (Más, Sale de la unidad, Continuar, motivo, hora, cama, «Registrar salida», Listo) | **5** + teclear (Sale de la unidad, Continuar, motivo, hora, cama) | «Más», revisión y «Listo» |
| Salir de la unidad (unidad de la lista del jefe) | 8 | **5** (Sale de la unidad, unidad, motivo, hora, cama) | ídem |
| Actualizar hoy (sigue igual) | 3 (Actualizar hoy, Sigue igual, Listo) | **2** | «Listo» |
| «Sigue igual» desde «Sin actualizar hoy» | 3–4 por paciente (abrir, Actualizar hoy, Sigue igual, Listo) | **1** | todo menos el toque |
| Palomear un pendiente en la ficha | 1 | 1 (+ la barra ofrece el siguiente en 1) | — |
| Ingresar | 19 | 19 (sin cambio, decisión 6) | — |

La meta de la mesa era 4→2, 8→6 y 3→2; la salida quedó en 5 porque «Sale de la unidad» ya está a
la vista (punto 2) y no hace falta abrir «Más».

## Por punto

### 1 · Embudos cortos sin «Revisa y confirma» ni «Listo»

- `EmbudoPasos` gana `sinRevision(a)`: en cuanto **todo lo necesario está contestado**, la última
  respuesta guarda. Si se llegó al final saltándose algo, va a lo que falta. Mientras dura, la
  barra de avance dice «Se guarda al terminar, sin revisión», y un campo de texto que cierra el
  embudo lleva en su botón la acción («Registrar salida», «Egresar · Alta»).
- **Salir de la unidad** (`EmbudosFuera.tsx`): `sinRevision` siempre.
- **Egreso** (`egresoSinRevision`, `flujo-salidas.ts`): solo si el paciente está **listo para
  alta** (o en **alta demorada**) y el tipo sigue siendo el precargado «Alta». Defunción, traslado,
  alta voluntaria y cualquier egreso de un paciente que no estaba listo (en evolución, prealta)
  **conservan «Revisa y confirma»**. Sin resumen no había dónde corregir la hora, así que
  «¿Cómo se va?» trae el enlace **«Egresó antes: cambiar la hora»** (la hora real se sigue
  guardando con su marca de «registrado después»).
- **Actualizar hoy** ya guardaba al tocar; ahora tampoco tiene pantalla final.
- Al guardar, el embudo **regresa a donde estaba** y deja la barra «Sigue» con **«Deshacer»**. Si
  el embudo se abrió por su dirección (o tras un desbloqueo), regresa a la ficha en el censo en vez
  de salir de la app.

«Deshacer» revierte de verdad en la base, con rastro:

| Embudo | Mecanismo | Rastro |
|---|---|---|
| Salir de la unidad | `fn_deshacer_salida_unidad` (ya existía, 0191): cierra la salida como «deshecho»; 10 min y solo quien la registró o el jefe | la salida queda con `cierre = deshecho` + auditoría |
| Egreso | `fn_deshacer_egreso` (ya existía, 0215): hasta el corte de las 07:00 cualquiera; después solo el jefe con motivo. Reabre lo que cerró el egreso | `estancia_egresos_deshechos` + auditoría |
| Actualizar hoy (sigue igual, mejoró, empeoró) | **nuevo** `fn_anular_actualizacion` (0340): la fila no se borra; queda `anulada_en` y `anulada_por` | auditoría de `pendiente_actualizaciones` |
| Actualizar hoy (ya puede irse) | regresar el estado (como antes) | auditoría de `estancias` |

**Decisión sobre el «Deshacer» del egreso:** sí se puede deshacer con seguridad en la base
(`fn_deshacer_egreso` ya existe, deja evidencia inmutable y reabre los pendientes que cerró el
egreso), así que el egreso de un listo para alta **no conserva confirmación**. Fuera de la barra,
el egreso se sigue deshaciendo como siempre (Egresos de hoy, hasta el corte). Si la cama ya la
ocupó otro paciente, la base lo deja en espera de cama (regla de siempre).

### 2 · Acciones de la ficha a la mano

Bajo el botón azul de «qué sigue» (que sigue siendo el único relleno) hay una fila compacta de
secundarias en gris: **Agregar pendiente · Sale de la unidad · Egresar** (`AccionesFicha`,
`Ficha.tsx`). Salen de «Más». «Egresar» no se repite cuando ya es el botón azul; «Sale de la
unidad» solo aparece con cama propia y en la unidad. Prueba: las tres a la vista en la primera
ventana a 390 px y un solo elemento `bg-acento-solido` en la ficha.

### 3 · «Sigue igual» de un toque

En la lista «Sin actualizar hoy» cada renglón trae **«Sigue igual»** (`SigueIgual.tsx`) en lugar
del enlace «Actualizar» (lo demás —mejoró, empeoró, ya puede irse— sigue en «Actualizar hoy» de
su ficha: tocar el renglón la abre). Se marca al instante; la base guarda quién y cuándo; la barra
ofrece «Deshacer». Si alguien ya lo actualizó hoy, no se duplica («Ya estaba actualizado hoy»).

**Medición sin captura extra:** `pendiente_actualizaciones.origen` = `embudo` o `un_toque`, y
`app.uso_actualizaciones(desde, hasta)` (solo el jefe, solo su servicio, hasta 92 días) devuelve por
día de guardia y persona: total vigente, cuántas «sigue igual», cuántas de un toque, cuántas
deshechas y el **máximo de un toque en dos minutos** (cinco o más = palomear de corrido, choque C7).
No tiene pantalla todavía: queda lista para la tarjeta «¿Se está usando?» (paquete 8).

### 4 · Barra «Sigue»

`BarraSigue.tsx` + `barra-sigue.ts`, montada en `(personal)/layout.tsx` para que sobreviva al
regreso desde un embudo. Abajo, al pulgar, sobre la barra de pestañas cuando se ve (nunca encima);
dentro del diálogo abierto si lo hay. Muestra qué se hizo, **«Deshacer»** y **UN** botón:

1. el siguiente paso de la ficha a la vista (`siguientePaso`, sin ofrecer lo que se acaba de hacer
   mientras llegan los datos nuevos; tras palomear, la ficha lo recalcula al instante con lo que
   queda), p. ej. «Sigue: Actualizar hoy», «Sigue: Radiografía de control», «Sigue: Egresar»;
2. si no, lo ya sabido (tras marcar la salida como alta: «Sigue: Egresar»);
3. si no, **«Volver a Hoy»** (fuera de Hoy).

Se va sola a los 10 s (la pendientera pide no menos) o con ✕; sin rebote, con «reducir
movimiento» solo aparece. Sustituye la pantalla «Hecho · Listo» de **todos** los embudos de
salida (salida del operado, egreso, alta demorada, estado, grave, cama, traslado, otro servicio,
regresa, programar, salir y regresar de la unidad; «Volvió a otra cama» pasa a ser texto en la
barra) y el aviso de arriba al palomear un pendiente **en la ficha** (con «Foto» si aplica). Las
listas de Hoy conservan su aviso (son de otro escritor). La entrega de guardia no se tocó (su
pantalla final es «el único final verdadero del día»).

### 5 · Ingreso: «Ir al resumen» visible

Mismo lugar y función; ahora es un botón secundario claro (cápsula tintada de 36 px con área de 44)
en `EmbudoGuiado`. Sin «Pregunta N de M» (solo la barra). No se quitó ninguna pregunta.

### 6 · TAC o RM de la lesión cierran «Radiografía de la lesión»

`tieneImagenDeLesion` (radiografía, TAC o RM) en los tres sitios: lo que anuncia el resumen
(`pendientesPrevistos`), el estado previsto y lo que se manda a la base (`p_protocolo` con
`rx_lesion`). La función SQL (`fn_completar_ingreso`) ya cerraba `rx_lesion` como «Ya lo tenía al
ingresar» con lo que mande la app: **no se cambió** (los estudios de imagen se siguen guardando
cada uno con su nombre). Pruebas: unitaria que compara, para siete combinaciones, lo que anuncia el
resumen contra lo que se envía y el estado previsto; e2e que ingresa con solo TAC y comprueba que
la base no deja `rx_lesion` abierto. La ayuda del paso lo dice: «Radiografía, TAC o RM cuentan como
imagen de la lesión».

### 7 · Final del ingreso con una sola salida

`Aterrizaje.tsx`: **«Completar protocolo · faltan N»** (N = pendientes del protocolo que quedaron)
si le falta; **«Listo»** si no. «Ingresar otro paciente» e «Ir al censo» como texto; «Deshacer»
(anular) igual que antes.

## Base de datos (0340)

`supabase/migrations/0340_actualizacion_un_toque_y_deshacer.sql`:

- `pendiente_actualizaciones` + `origen`, `anulada_en`, `anulada_por` (llave compuesta a
  `personal (id, servicio_id)`). El disparador `inmutable` pasa a `app.actualizacion_solo_anular`:
  delete prohibido; update solo para anular una vez (ninguna otra columna cambia). Sin grants
  nuevos: `authenticated` solo lee.
- `app.fn_actualizacion_diaria` + `p_origen` (`embudo` por omisión). Con `un_toque`: solo «sigue
  igual» y sin duplicar si ya hay una vigente hoy. La clave de idempotencia se busca dentro del
  servicio de la sesión. El día de guardia sale de `app.fecha_local(now() − 7 h, zona de la unidad
  del servicio)` (sin `America/Merida` ni `fecha_bitacora` nuevos).
- `app.fn_anular_actualizacion` (servicio de la sesión en su primera línea; quien la registró o el
  jefe; la de hoy y dentro de 10 min; solo sigue igual/mejoró/empeoró; idempotente).
- `app.hoy_en_el_piso` y `app.censo_filas`: lo anulado no cuenta. Se cambió **solo** esa condición
  sobre la definición vigente (mismo método que 0151) y la migración falla si la definición ya no
  es la esperada.
- `app.uso_actualizaciones` (medición, solo el jefe).
- Lista blanca de `999_guardas_globales.sql` actualizada; `src/tipos/bd.ts` regenerado con la CLI
  3.4.0 contra el stack propio (comparado otra vez al final: idéntico).
- Prueba `supabase/tests/340_actualizacion_un_toque.sql` con **dos unidades**: un toque, sin
  duplicar, deshacer (anulada, no borrada, en la auditoría), vuelve a la lista y al censo, deshacer
  la última deja la anterior, nadie cambia ni borra nada más, otro residente no deshace la ajena, el
  jefe sí, «ya puede irse» no se anula aquí, medición, el residente no la ve, la vecina no ve ni toca
  nada (ni su jefe ve el uso), sin sesión nada.

## Coordinación con otros escritores

- **Hoy en el piso** (`HoyEnElPiso.tsx`, lo rehace otro escritor): solo 8 líneas en la lista
  «Sin actualizar hoy» (campo `sigueIgual` y el botón `BotonSigueIgual`, que vive en
  `_piso/SigueIgual.tsx`). Al rehacer la lista, basta poner `<BotonSigueIgual>` en ese renglón.
- **`app.hoy_en_el_piso`**: 0340 agrega `u.anulada_en is null` a su búsqueda de actualizaciones.
  Si otra migración la redefine completa, debe conservar esa condición (si la redefine **antes**
  de 0340 con otro texto, 0340 falla a propósito al aplicar).
- **Barra «Sigue»** (pieza compartida del paquete 1): `mostrarSigue(...)` y `registrarPaso(...)` en
  `_piso/barra-sigue.ts` son la API para los demás embudos (ficha, entrega, formatos).

## Decisiones (sin preguntar)

1. **Egreso sin confirmación** para listo para alta y alta demorada (esta última también está lista
   para irse; espera ambulancia o trámite). Prealta no entra: aún no está para irse.
2. **La barra sustituye la pantalla final de todos los embudos de salida**, no solo de los tres
   cortos: la regla es «una sola salida» (C6) y tener dos patrones de final confundiría. Los que
   conservan la revisión la conservan; solo cambia el final.
3. **El botón de la barra puede coincidir con el azul de la ficha** (es la misma acción, al
   alcance del pulgar, 10 s). No se agregó una segunda acción distinta.
4. **«Sigue igual» reemplaza a «Actualizar» en el renglón** de la lista (dos cápsulas no cabían a
   390 px sin cortar el nombre); «Actualizar hoy» completo queda a un toque más, en la ficha.
5. **Deshacer la actualización: 10 minutos**, como la salida de la unidad (la barra dura 10 s; el
   margen cubre la red lenta y el jefe).
6. **Medición como función, sin pantalla**: se mide desde ya; la tarjeta llega con el paquete 8.
7. «Sale de la unidad» conserva su nombre (el embudo se llama así y las pruebas lo usan).

## Verificación

Entorno propio: Supabase `gd-e3emb` (API 59751, base 59752, carpeta `e3emb/sb` del scratchpad),
Postgres 16 desechable (puerto 59742) para `bd:todo` y la demo, app de e2e en `E2E_PUERTO=3757`.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 88 archivos, **901 pruebas, todas pasan** |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (solo el aviso de huecos), frontera, secretos y aislamiento ✓ |
| `npm run formato:verificar` | ✓ |
| `npm run build` | compila |
| `BD_LOCAL=e3_embudos npm run bd:todo` (PG 16 propio) | **76 ✓, 0 ✗** (incluye 340 y 999) |
| `BD_LOCAL=e3_embudos_demo npm run bd:demo:probar` | ✓ siembra, idempotencia, conteos, guardas 999, 230 sobre la demo, corrida nueva y retirar |
| E2E completa, Chromium, `--trace off`, `--workers 3` (dos corridas, 386 pruebas: 105 omitidas por diseño) | 1.ª: **278 pasan, 3 fallan**; 2.ª: **277 pasan, 4 fallan**. Todas las fallas son de tiempo con la máquina saturada (4 núcleos, carga 28–33 por otros escritores) y en pruebas que no tocan esto: `configuracion-correcciones:101`, `ingreso-ronda2:181` (`page.goto` > 30 s), `jefatura:218`, `censo-contraido:290` y `:368`, `egresos-de-hoy:264`. Vueltas a correr solas: **todas pasan** (21/21 de sus archivos; 9/10 con `--repeat-each 2`). La única que reincide, `configuracion-correcciones:101` («‹ Configuración» de la jefatura), también falla **sin** la barra «Sigue» en el marco (experimento: 1 de 6 sin ella, 2 de 6 con ella): es una carrera previa de la prueba (`boundingBox` nulo justo después de `toBeVisible`), no de este cambio |

Pruebas e2e ajustadas al nuevo final (sin «Listo» ni revisión en los embudos cortos):
`salidas`, `egreso-hora`, `fuera-de-la-unidad`, `fuera-cama`, `salidas-bloqueo`,
`censo-cambiar-estado`, `censo-pantallas-2`, `ingreso-ronda2`, `defectos-piso` y el ayudante
`irAlCensoTrasIngresar`. Nueva: `embudos-cortos.spec.ts` (8 pruebas).

## Capturas (390 px)

`docs/capturas/e3-embudos-cortos/` (`CAPTURAS_E3=1 npx playwright test e2e/embudos-cortos.spec.ts`).
Antes: `docs/capturas/mesa-piso/` (390-10, 390-18, 390-19, 390-21, 390-22, 390-25, 390-27, 390-30).

| Archivo | Qué |
|---|---|
| `01-ficha-acciones-390.png` | botón azul y la fila Agregar pendiente · Sale de la unidad · Egresar |
| `02-salida-ultima-pregunta-390.png` | salir de la unidad, última pregunta («Se guarda al terminar, sin revisión») |
| `03-salida-barra-deshacer-390.png` | de regreso en la ficha: barra con «Deshacer» y «Sigue: Actualizar hoy» |
| `04-egreso-una-pregunta-390.png` | egreso de un listo para alta: una pregunta, «Egresó antes: cambiar la hora» |
| `05-egreso-barra-deshacer-390.png` | «Egresado · Alta · cama 303 libre», «Deshacer» y «Volver a Hoy» |
| `06-egreso-deshecho-390.png` | tras «Deshacer»: «Sigue en el censo» |
| `07-actualizar-barra-390.png` | «Actualizado · Sigue igual» con «Deshacer» |
| `08-sin-actualizar-lista-390.png` | lista «Sin actualizar hoy» con «Sigue igual» |
| `09-sigue-igual-barra-390.png` | un toque: renglón marcado y barra con «Deshacer» dentro de la lista |
| `10-ficha-barra-sigue-390.png` | palomear en la ficha: «Resuelto» y «Sigue: Actualizar hoy» |
| `11-ingreso-ir-al-resumen-390.png` | «Ir al resumen» como botón claro, solo barra de avance |
| `12-ingreso-aterrizaje-390.png` | «Completar protocolo · faltan 3»; «Ingresar otro paciente · Ir al censo» en texto |

## Límites

- Solo Chromium (más la prueba de WebKit que ya existía, que pasa con la barra). Modo oscuro sin
  revisar en captura (usa los mismos tokens que el aviso de siempre).
- Los «antes» son los del recorrido de la mesa, no una corrida nueva sobre c55e530.
- La barra no se probó con la lectura de Hoy B del otro escritor (no existe aún en esta base).
