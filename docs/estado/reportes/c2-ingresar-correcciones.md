# C2 · Ingresar: correcciones de la ronda del 2 de diciembre

Rama `c2-ingresar-correcciones` (desde `origin/foundation` 2d68183). Sin push. Fuente de verdad:
`docs/decisiones/2026-12-02-ronda-de-correcciones-piso.md`, puntos **15, 20, 21, 22, 23, 24 y 25**.
Migración nueva: **0300** (rango reservado 0300–0309). Supabase propio para todo (proyecto
`gd-c2ingresar`, API 57521, base 57522, carpeta propia del scratchpad); base de pruebas SQL
`BD_LOCAL=c2_ingresar`; app de las e2e en `E2E_PUERTO=3572`.

## Por punto

### 20 · Fecha de laboratorios sin el límite de un mes

- **Causa.** Tres sitios con el mismo tope de 30 días antes del ingreso: el cliente (`problemaBateria`,
  `problemaLaboratorio` y el `min` del selector de día en `CapturaBateria`) y la base
  (`app.censo_validar_toma`, 0154, que usan la batería, `fn_capturar_laboratorios` y
  `fn_completar_ingreso`; y `app.lab_personalizado_validar`, 0078, para los personalizados).
  Un laboratorio de consulta externa de tres meses daba «La fecha de toma no corresponde a este
  internamiento».
- **Cambio.** Queda «no en el futuro» (5 min de margen, igual) y un tope amplio de **730 días (dos
  años) antes del ingreso** para atrapar un año mal tecleado, con el mensaje «La fecha de toma es de
  hace más de dos años: revísala». Una sola constante en la app (`DIAS_MAXIMOS_TOMA`,
  `src/lib/dominio/censo/laboratorios.ts`) y la misma cifra en SQL (migración
  `0300_toma_de_laboratorio_hasta_dos_anios.sql`: mismo cuerpo y firma, solo el tope; `create or
  replace` conserva grants y revokes). Aplica a toda captura de laboratorio (ingreso, completar
  protocolo, ficha), no solo al embudo: es la misma regla.
- **Pruebas.** Vitest: `bateria.test.ts` y `laboratorios.test.ts` (3 meses y casi 2 años pasan; más
  de 2 años no). SQL: `077` y `145` ajustadas (800 días, mensaje nuevo) y `300_ingreso_correcciones.sql`
  (batería de 92 y 700 días, personalizado de 100 días; 731 días y futuro rechazados). E2E:
  `ingreso-correcciones.spec.ts` captura en el ingreso una batería de hace 92 días y comprueba que
  se guardó con esa fecha y que el selector permite hasta dos años.
- **Ojo (no se cambió):** la **vigencia** de los laboratorios para el protocolo (0155, la configura
  la jefatura; 30 días de fábrica) sigue igual. Un laboratorio de 3 meses se captura y queda en el
  historial, pero el semáforo lo cuenta vencido y «Pedir laboratorios prequirúrgicos» sigue abierto
  (se ve en la captura 05). Ver «Requiere decisión».

### 21 · «Se creará un pendiente: radiografía de la lesión» aunque ya la tenga

- **Causa real (las dos mitades).** En `flujo-ingreso.ts`, `pendientesPrevistos` y `estadoPrevisto`
  añadían `rx_lesion` **siempre** («ninguna radiografía se da por hecha», decisión del 30-nov), y
  `planDeIngreso` nunca mandaba `rx_lesion` en `p_protocolo`, aunque la base ya lo aceptaba como
  «ya la tenía» (0138). Así que el resumen lo anunciaba y además la base sí lo creaba abierto.
- **Cambio.** Marcar «Radiografía» de la lesión en el paso de estudios es marcarla: el resumen y el
  estado previsto ya no la cuentan y el plan manda `rx_lesion` junto con `ecg`/`rx_torax`. La base
  la deja **resuelta** («Ya lo tenía al ingresar»), no borrada. «Ninguno todavía» ahora dice
  «Radiografía de la lesión, ECG y tele de tórax quedan pendientes».
- **Los demás estudios.** ECG y tele ya coincidían; se agregó una prueba que compara, para todos
  los estudios marcados, lo que anuncia el resumen contra lo que se manda. TAC y RM no sustituyen a
  la radiografía (decisión mía, ver abajo). De paso apareció el mismo tipo de defecto en la **Hb
  posquirúrgica**: si se dejaba sin contestar (Ir al resumen), el resumen anunciaba el pendiente pero
  no se creaba; ahora se crea en los dos casos (ver 25).
- **Pruebas.** Vitest (`flujo-ingreso.test.ts`, describe «ronda de correcciones del 2-dic»): con
  `rx` marcada ni previsto ni pendiente, `protocolo` = `["rx_lesion"]`; tabla de todos los estudios;
  el estado con TSH normal y Rx marcada pasa a verde. SQL `300`: `p_protocolo => ['rx_lesion']`
  la cierra como resuelta, el resto del protocolo sigue y la vecina no puede cerrarla. E2E: urgencias
  con Rx y ECG marcados → el resumen no menciona la radiografía de la lesión y la base no la tiene
  abierta (sí la tele).

### 22 · Paso de la cama: escribirla y las disponibles primero

- **Cambio.** Orden nuevo: «Escríbela» (campo), «O elige una libre · N» (cuadrícula), camas
  apartadas, y al final «¿No hay cama?». La ayuda sin catálogo dice «Escríbela. Si no hay cama, al
  final: se queda en urgencias.». El campo no se enfoca solo (el teclado taparía las libres).
- **Prueba.** E2E (`ingreso-correcciones` y `espera-cama`): posición vertical campo < libre <
  sin cama. Captura `01-cama-390.png`.

### 23 · Un solo botón «Sin cama, se queda en urgencias»

- **Cambio (solo interfaz; el modelo `esperas_de_cama` no se toca).** Las tres opciones («Sin cama ·
  espera en Urgencias», «· llegó antes», «· no se sabe cuándo llegó») son ahora **un botón**. Al
  tocarlo, un paso nuevo del flujo (`llegada`, solo si `cama = "espera"`; depende de `cama` al
  corregir desde el resumen) pregunta **«¿Desde qué hora está en urgencias?»**:
  - **«Acaba de llegar»** (un toque, cuenta desde ahora; igual que antes la llegada «ahora»);
  - **«Poner la hora»** → campo de hora (nunca futura; antes de medianoche = ayer) y «Continuar».
  - Dentro de «Poner la hora», un enlace discreto **«No se sabe la hora: contar desde el ingreso,
    aproximada»**: es la `llegada_aproximada` que el modelo ya distingue (0195). El modelo no admite
    «hora escrita + aproximada» (la base lo rechaza), así que la marca de aproximada es esa opción.
  - «Dónde espera, si no es URG (opcional)» pasó a este paso (solo importa sin cama).
  De ahí arranca el contador (la espera abierta por el ingreso, con su `desde`).
- **Toques.** Sin cama cuesta 2 toques en vez de 1 (botón + «Acaba de llegar»): es lo que pidió
  Ángel (que pregunte la hora). Con cama no cambia nada.
- **Pruebas.** Vitest: `llegada` aparece justo después de `cama` solo sin cama. E2E: `espera-cama`
  reescrita (acaba de llegar con ubicación; poner la hora hace 3 h; no se sabe → aproximada desde el
  ingreso) y las demás e2e del ingreso que pasaban por «Sin cama» usan los dos toques. Captura
  `02-sin-cama-hora-390.png`.

### 24 · Cirugía mayor Sí/No explicada

- **Cambio.** Debajo de cada opción: «Sí» → «Cirugía grande que probablemente requiera internamiento
  para seguimiento»; «No» → «Cirugía pequeña que egresa pronto». La etiqueta «Sugerido» (regla por
  procedimiento o diagnóstico) se conserva.
- **Prueba.** E2E (`ingreso-correcciones`, posquirúrgico) mira los dos textos. Captura
  `03-cirugia-mayor-390.png`.

### 25 · Hb posquirúrgica al revés

- **Causa del bloqueo.** El paso abría directo la captura de la batería (fecha + Hb) y su botón
  principal validaba fecha y valor; «Pedir Hb» era el botón secundario. Para quien no tenía el dato
  se sentía bloqueado.
- **Cambio.** El paso abre en **«Qué se pide»**: casillas Biometría hemática (**marcada de
  entrada**), Química sanguínea, Electrolitos, Tiempos de coagulación y «Otro» (abre un campo de
  texto). El botón principal **«Pedir Hb posquirúrgica»** siempre avanza (nunca bloquea). Lo discreto,
  **«Ya tiene resultados»** (enlace a la derecha del encabezado, siempre a la vista), abre la captura
  de la Hb de siempre; desde ahí «Mejor pedirla» regresa a la lista.
- **Qué queda registrado.** Un pendiente `hb_posquirurgica` con la **descripción** de lo pedido
  («biometría hemática, química sanguínea y Ferritina») y `datos.pedido` (lista), creado por
  `app.fn_crear_pendiente` (quién y cuándo los pone la base). Antes era la bandera
  `p_pedir_hb_posquirurgica` sin detalle; ya no se manda. Se crea **antes** de la salida y después de
  la marca de cirugía mayor. Sin contestar el paso (Ir al resumen) se pide la biometría hemática sola,
  y el resumen lo anuncia igual (antes lo anunciaba y no lo creaba).
- **Cómo se lee.** `textoPendiente` (dominio) muestra «Hb posquirúrgica: biometría hemática, …»
  cuando trae descripción; sin descripción, como siempre. El resumen: «Se pedirá: Biometría
  hemática, Química sanguínea, Ferritina».
- **No se construyó** la hoja imprimible de solicitud (en espera de las plantillas).
- **Pruebas.** Vitest: orden y texto de lo pedido, «otro», lista vacía (pendiente simple), sin
  contestar, sin sugerencia, y que con valor capturado no queda pendiente. SQL `300`: el pendiente
  guarda descripción, `datos.pedido`, `creado_en` y `creado_por`; el reintento no duplica; la vecina
  no lo ve ni lo crea. E2E: `ingreso-correcciones` (BH marcada, + química y «Ferritina» → la
  descripción en la base), `ingreso.spec` (camino corto: «biometría hemática», 9 toques como antes),
  `labs-bateria` (el camino «Ya tiene resultados» guarda la batería posquirúrgica). Captura
  `04-hb-posqx-390.png`.

### 15 · «Agregar pendiente» en la ficha

- **Causa.** Sí existía, pero como el último renglón de la lista «Pendientes · N», debajo de todo el
  protocolo prequirúrgico: en un paciente recién ingresado quedaba fuera de pantalla y no se veía.
- **Cambio.** Un botón **«+ Agregar pendiente»** a la vista en la pestaña Resumen, justo debajo del
  botón del siguiente paso; un toque abre el **mismo** diálogo de siempre (`AgregarPendiente`: texto
  libre o uno rápido). El renglón del final de la lista se quitó para no tener dos iguales.
- **Prueba.** E2E (`ingreso-correcciones`): en la ficha del paciente recién ingresado hay un solo
  botón «Agregar pendiente», está en pantalla al abrirla y abre el diálogo. `censo-pantallas-2`
  (que ya lo usaba desde la ficha) sigue pasando. Captura `05-ficha-agregar-pendiente-390.png`.

## Decisiones tomadas (sin preguntar, por regla de la tarea)

1. **Tope de antigüedad: 730 días** antes del ingreso, para toda captura de laboratorio (no solo el
   ingreso): es la misma regla en la base y separarla por pantalla no tenía sentido.
2. **Solo la radiografía cierra «Radiografía de la lesión».** TAC o RM marcadas no la cierran (el
   pendiente dice radiografía). Esto deja sin efecto, para lo marcado en el embudo, la regla del 30-nov
   «ninguna radiografía se da por hecha»: marcarla en el embudo es marcarla.
3. **«Aproximada»** se ofrece como enlace discreto dentro de «Poner la hora» («No se sabe la hora:
   contar desde el ingreso»), porque el modelo distingue «aproximada» = sin hora conocida, no una hora
   escrita dudosa.
4. **Lista de «Pedir Hb» visible de entrada** en el paso (no tras un toque extra): el caso común
   (solo BH) es un toque, como pide la regla de menor número de toques. «Otro» guarda su texto tal
   cual (mayúsculas incluidas) y los del catálogo van en minúscula dentro de la descripción.
5. **Sin «Después» en la Hb**: no hace falta, «Pedir Hb posquirúrgica» siempre avanza y saltar el
   paso con «Ir al resumen» pide la BH sola.
6. Se quitó el renglón «Agregar pendiente» del final de la lista de la ficha (queda el botón de arriba).

## Archivos

- Interfaz: `src/componentes/censo/ingreso/EmbudoIngreso.tsx` (cama, llegada, mayor, Hb, estudios,
  resumen), `src/app/(personal)/_piso/Ficha.tsx` (botón), `src/componentes/censo/bateria/CapturaBateria.tsx`
  (mínimo del día).
- Lógica: `src/componentes/censo/ingreso/flujo-ingreso.ts` (paso `llegada`, `PEDIDO_HB_POSQX`,
  `pedidoHbPosqx`, `textoPedidoHbPosqx`, `pideHbPosqx`, Rx de la lesión en previsto/estado/plan),
  `src/app/(personal)/censo/ingresar/acciones.ts` (datos del pendiente),
  `src/lib/dominio/censo/{laboratorios,bateria,etiquetas}.ts`.
- SQL: `supabase/migrations/0300_toma_de_laboratorio_hasta_dos_anios.sql`,
  `supabase/tests/300_ingreso_correcciones.sql` (dos unidades), ajustes en `077` y `145`.
- E2E: nueva `e2e/ingreso-correcciones.spec.ts`; ajustadas `espera-cama`, `ingreso`,
  `ingreso-estados`, `labs-bateria`, `vigencia-listos`, `capturas-ingreso`, `capturas-ingreso-2`.
- Capturas (390 px): `docs/capturas/c2-ingresar-correcciones/`.

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 79 archivos, **836 pruebas pasan** |
| `npm run verificar` | migraciones en orden (solo el aviso de huecos de siempre), frontera, secretos y aislamiento ✓ (sin `America/Merida` nuevos ni caché) |
| `BASE_REF=origin/foundation npm run formato:verificar` | ✓ |
| `npm run build` | ✓ |
| `BD_LOCAL=c2_ingresar npm run bd:todo` (Postgres del stack propio, puerto 57522) | 72 ✓ y **1 ✗: `017_tareas_programadas`**, solo por el entorno: el Postgres de la imagen de Supabase trae `pg_cron`, que solo se instala en la base `postgres`, no en `c2_ingresar`. No lo toca este trabajo |
| `supabase db reset` del stack propio + `npm run supabase:probar` (todas las pruebas SQL sobre la base `postgres`, con pg_cron) | **73 de 73 ✓**, incluidas `017`, `077`, `145` y la nueva `300` |
| E2E (`--trace off`, 390 px): `ingreso-correcciones`, `ingreso`, `ingreso-estados`, `espera-cama`, `labs-bateria`, `ingreso-ronda2`, `complemento-dx`, `censo-pantallas-2`, `historial-pendientes`, `ficha-lecturas`, `opciones-un-toque`, `medicion-embudo`, `vigencia-listos` | **52 pasan, 9 omitidas** (las de capturas, que van con su variable) |

`capturas-ingreso`, `capturas-ingreso-2` y `fuera-cama` no se corrieron (las dos primeras solo
generan capturas viejas; solo se les ajustaron los toques de sin cama y «Ya tiene resultados»; el
paso de regreso de `fuera-cama` es otro embudo y no cambió).

Capturas revisadas a 390 px: `01-cama-390.png`, `02-sin-cama-hora-390.png`,
`03-cirugia-mayor-390.png`, `04-hb-posqx-390.png`, `05-ficha-agregar-pendiente-390.png`. En la primera
versión de la Hb el enlace «Ya tiene resultados» quedaba bajo el pie con «Otro» abierto; se movió al
encabezado de la lista para que siempre se vea.

## Requiere decisión

1. **Laboratorios viejos y vigencia.** Con el punto 20, un laboratorio de consulta externa de 3
   meses se captura, pero la vigencia del protocolo (30 días de fábrica, la configura la jefatura)
   lo da por vencido y «Pedir laboratorios» sigue abierto. ¿Es lo que quiere Ángel (se capturan para
   el historial y se piden nuevos), o los de consulta externa deberían contar para el protocolo?
2. **TAC/RM y la radiografía de la lesión:** ¿un TAC o RM de la lesión marcado al ingresar debe
   cerrar también ese pendiente? Hoy no.
