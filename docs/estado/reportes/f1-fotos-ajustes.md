# F1 · Ajustes de fotos, radiografías y antigüedad de pendientes

Rama local `f1-fotos-ajustes`, creada desde `origin/foundation` en 64e9dde. Al final fusioné `foundation` hasta 2125d1b sin conflictos. No hice push.

Migraciones nuevas:

- `0137_rx_lesion_tipo.sql`: solo el valor de enum.
- `0138_rx_lesion_protocolo.sql`
- `0139_rx_control_y_antiguedad.sql`

Decisiones que mandan:

- `docs/decisiones/2026-11-30-cirugias-sin-salida.md`, sección «Radiografía de control».
- `docs/decisiones/2026-11-30-historial-de-pendientes.md`, sección «Radiografías y antigüedad».

## Lo que cambió

### 1. Radiografía de control: «Resultado de la cirugía», siempre a la vista

Es un bloque propio en la ficha, debajo del protocolo prequirúrgico (`_piso/ResultadoCirugia.tsx`).

- **Contenido:** el renglón de la Rx de control, pendiente (un toque la resuelve) o hecha con su fecha. Debajo va «Foto de la radiografía de control» con «Tomar foto» o «Ver».
- **Fuera de las otras listas:** no aparece en «Pendientes · N» y nunca se va a «Otros pendientes completados».
- **Cuándo aparece:** solo cuando existe el pendiente `rx_control`. Antes de la cirugía no se muestra nada. Un renglón apagado sería ruido para quien no se opera, y desde 0139 el pendiente nace solo al operar (punto 6).

### 2. Tercer lugar de la foto, eliminado

La tarjeta de valoraciones ya no ofrece «Tomar foto» ni «Ver foto». Quedan dos lugares:

- el renglón del protocolo y su detalle;
- «Estudios y labs».

### 3. Renglones hechos

- **En la ficha, a 390 y a 1440:** solo «Hecho 30 nov», más «· 1 foto» si la tiene. A 1440 la ficha es un panel de 392 px, así que el nombre tampoco cabía en una línea.
- **En el detalle:** quién lo hizo, cuándo nació y cuándo se cerró (fecha y hora exactas en Mérida), y cuánto tardó.
- **En el historial de «Otros pendientes completados»:** «Hecho 30 nov · tardó 2 h».

### 4. Radiografía de la lesión como renglón del protocolo

- **Tipo nuevo `rx_lesion`** («Radiografía de la lesión»), en el grupo «Rayos X» de Hoy en el piso.
- **Cuándo nace:** al ingresar con protocolo, en las mismas vías y condiciones que labs, ECG y tele (`app.asegurar_pendientes_regla`, `app.protocolo_sugerido`):
  - urgencias: siempre;
  - consulta externa y otro servicio: si se responde que sí;
  - posquirúrgico: no tiene protocolo, así que la que nace sola es la de control (punto 6).
- **Nunca nace hecha.** Al principio la di por hecha cuando el ingreso anotaba «Radiografía» en los estudios de la lesión. Lo quité por la regla nueva: solo cuenta si alguien la marca.
- **Dónde entra:**
  - en el semáforo, como amarillo «Falta radiografía de la lesión»;
  - en el siguiente paso, como «Completar protocolo · faltan N»;
  - en el embudo «Completar protocolo», con la pregunta «¿Ya tiene radiografía de la lesión?» entre ECG y tele (un toque más);
  - en la previsión del ingreso, «Pasa a protocolo», en el conteo «N de M hechos» y en el resumen de salidas;
  - «Sin protocolo» la cancela junto con los demás.
- **Su foto** es un estudio: Rx por omisión, foto completa con «Recortar», ligada al pendiente (`app.pendientes_con_foto`, `fotos_de_pendientes`, `historial_pendientes`).
- **Orden en la ficha:** labs, «¿ya se tomaron?», TSH, ECG, **Rx de la lesión**, tele, VPO, VPA.
- **Estancias activas existentes:** se les crea en la migración **solo a las «recién ingresado» con protocolo, sin cirugía realizada y sin egreso ni invalidación**. Ninguna cambia de estado. A las «listas para programar» y «programadas» no se les agrega nada, porque ya completaron su protocolo con las reglas de antes.
- **Semilla:** `supabase/seed/semilla.sql` marca la Rx de la lesión como «ya la tenía» en los pacientes de protocolo completo.

### 5. Ninguna radiografía se da por hecha

Revisé las reglas:

- Ninguna regla cierra rayos X por la vía de ingreso.
- La tele solo se cierra cuando el usuario responde «Ya está» en el ingreso o en «Completar protocolo». Eso es marcarla, así que se queda igual.
- Agregué una aserción en `138_rx_lesion.sql`: con la vía de urgencias y la radiografía anotada, la tele y la Rx de la lesión siguen abiertas.

### 6. Radiografía de control posquirúrgica automática

- **Antes:** ningún flujo creaba `rx_control`; solo se agregaba a mano.
- **Ahora:** un disparador en `public.cirugias` (`app.rx_control_al_operar`), sobre insert y sobre update de estado o de estancia. Cuando una cirugía queda **realizada** con su estancia activa, nace `rx_control`:
  - con origen de regla y `regla_clave` propia de la cirugía;
  - con `datos.cirugia_id`.
- **Cubre:**
  - el ingreso posquirúrgico, que liga una cirugía ya realizada;
  - la cirugía que pasa a realizada;
  - cualquier operación futura que la marque así.
- **Es idempotente:** una por cirugía. Si ya hay una Rx de control abierta en la estancia, no se duplica.
- **En la migración:** se creó para las cirugías ya realizadas de estancias activas que no tenían ninguna Rx de control.

### 7. Antigüedad de los pendientes

- **`creado_en` ya era fiable** para todos los orígenes: protocolo, «Después» del embudo, a mano, tarea del jefe y los automáticos.
  - Lo pone `default now()` y ninguna operación lo escribe.
  - `app.censo_fila_fija` impide cambiarlo; lo prueba `139_*.sql`.
  - Ojo: deshacer abre un pendiente **nuevo** (0070), así que su antigüedad vuelve a empezar.
- **Formato:** una sola función en el dominio, `src/lib/dominio/censo/antiguedad.ts`.
  - `duracionCorta`: «menos de 1 min», «12 min», «3 h», «2 días».
  - Además `haceCuanto`, `cuantoTardo` y `fechaHoraMerida`.
  - Probada en `antiguedad.test.ts`, incluido el cruce de medianoche en Mérida.
- **Dónde se ve:**
  - **Ficha:** «hace 3 h» en cada pendiente abierto, discreto, sin color.
  - **Detalle:** «Nació» y el cierre, con fecha y hora exactas, y cuánto tardó.
  - **Historial:** cuánto tardó cada uno.
  - **Hoy en el piso:** «hace 3 h» en la línea secundaria de cada renglón, en gris. `app.hoy_en_el_piso` ahora devuelve `creado_en`; su cuerpo es el de 0090 más esa columna.

## Prueba de WebKit-iPhone inestable (recorte-fotos.spec.ts «iPhone…»)

**Evidencia.**

- **CI:** en la corrida 46444268094 (`foundation`, job e2e 141937322400) falló el primer intento a los 10.5 s y pasó en el reintento. El error fue `expect(f).toBeVisible()` con «element(s) not found» en el **primer** `ficha()`, recién entrado con PIN. En la corrida siguiente, 46446346712, pasó a la primera (133 de 133).
- **Local, sin cambios en la prueba:**
  - 8 de 8 pasaron con `--repeat-each=8 --workers=4`;
  - 6 de 6 con `--repeat-each=6 --workers=6`;
  - con `--workers=10` en 4 CPU, las 10 vencieron el tiempo total de 180 s por saturación, no en ese punto.
- **Medición en WebKit/iPhone** de `/censo?paciente=`: commit a ~0.1 s, `load` a ~0.25 s y ficha visible a **~0.55–0.95 s**. Son unos 0.3–0.6 s de hidratación después de `load`.

**Causa.**

- La ficha en el teléfono (hoja empujada, `PantallaEmpujada`) y en escritorio (`Inspector`) se pinta **solo en el cliente**, por un portal al `<body>` después de hidratar. El servidor entrega el censo y la ficha entra después.
- En CI, WebKit corre emulado en un runner de 2 vCPU con 3 trabajadores. Ahí la carga más la hidratación de una página pesada pueden pasar de los 5 s por omisión de `expect`.
- No es una carrera de la interfaz: no hay ningún control que el usuario pudiera tocar y no encontrar. Es una espera corta en la prueba frente a la hidratación. En un iPhone real, la ficha de un enlace directo aparece unos cientos de ms después de cargar.

**Arreglo en la prueba**, sin debilitar la aserción, en `recorte-fotos.spec.ts` y en `historial-pendientes.spec.ts`:

- `waitForLoadState("load")`;
- después, `toBeVisible({ timeout: 20_000 })` sobre la misma ficha.

**Después:** 6 de 6 pasan con `--repeat-each=6 --workers=4`, y la prueba pasó en la suite completa. Como no la pude reproducir aquí, la confirmación definitiva serán las siguientes corridas de CI.

**Causa común con las otras inestables.**

- **`navegacion-bloques.spec.ts:50`:** pulsa un atajo (`Control+1`) en cuanto la URL cambia. El escuchador de teclado de `BarraLateral` se registra en un `useEffect` al montar la página nueva. Si la tecla llega antes de que monte, se pierde.
- **`jefatura.spec.ts` «cada persona tiene su enlace»:** el botón «Cerrar» de la alerta «no está estable» mientras anima bajo carga.

El patrón común es actuar o afirmar justo después de navegar, antes de que el cliente hidrate o termine la animación. En las tres, un CI lento lo vuelve visible. Lo que propongo para todas:

- esperar un indicador de que el cliente ya hidrató antes de pulsar atajos;
- en la app, nada.

No las toqué: están fuera de esta rama.

## Herramientas de sistema que usan las pruebas

- **`pdftoppm`** (poppler-utils): `e2e/apoyo/recorte.ts` renderiza la página de cada PDF.
- **WebKit de Playwright:** la prueba del iPhone y el primer arranque.
- **libfaketime y PostgreSQL 16 de servidor:** `scripts/bd-reloj.sh`.

Las tres ya están en `.github/workflows/ci.yml` (las agregó el orquestador). No agregué herramientas nuevas.

## Verificaciones (resultados exactos)

| Verificación | Resultado |
|---|---|
| `npm run lint` | 0 errores, 0 avisos |
| `npm run tipos` | sin errores |
| `npm run pruebas -- --maxWorkers=3` | 52 archivos, **574 pruebas pasan**. Nuevas: antigüedad; historial con rx_lesion; semáforo con rx_lesion; ingreso sin dar por hecha la radiografía |
| `npm run build` | compila |
| `npm run verificar` | migraciones en orden · frontera · sin secretos |
| `BD_LOCAL=fotos3 npm run bd:todo` | **41 de 41 ✓**, incluidas `138_rx_lesion.sql`, `139_rx_control_y_antiguedad.sql`, 040, 044, 020 y 999 ajustadas |
| `supabase:probar` (mi Supabase, base recién reiniciada) | **0 ✗**. Sobre una base sucia por los e2e fallan 020 y 050, que asumen una base limpia; antes de mis cambios es igual |
| Horas críticas: `scripts/bd-reloj.sh` (07:05, 00:10 y fin de mes 23:50, en paralelo) | **las 3 horas ✓** (123 ✓ en total) |
| `src/tipos/bd.ts` | regenerado con la CLI; idéntico a la base |
| `e2e/historial-pendientes.spec.ts` | **7/7**, incluidas las 4 de capturas y la nueva de radiografías |
| Suite E2E completa (Chromium, con WebKit-iPhone; `--workers=3`) | **133 pasan, 1 falla, 39 omitidas** (7.4 min). La que falla es `salidas.spec.ts` «salida del operado por alta…»: es el efecto **buscado** de la Rx de control automática, porque el operado ahora tiene un pendiente abierto al egresar y el embudo pregunta qué hacer con él (un toque más). Ajusté la prueba («Ya se resolvieron») y `salidas.spec.ts` completo pasa **17/17**. |
| `npm run e2e:primer-arranque` (reinicia mi base; `SUPABASE_WORKDIR` propio) | **6 pasan, 2 omitidas** como siempre |

## Capturas (`docs/capturas/f1-fotos-ajustes/`, revisadas)

En 390 y 1440, claro y oscuro:

- `01-protocolo-parcial-*`: ECG y labs hechos, solo con fecha; Rx de la lesión pendiente con «hace…».
- `02-otros-completados-*`: con «tardó».
- `03-renglon-hecho-agregar-foto-*`: detalle con «Nació», «Quién» y «Agregar foto».
- `04-protocolo-completo-*`
- `05-resultado-cirugia-*`
- `06-hoy-antiguedad-*`: «hace un momento» en gris.

Además:

- `05-resultado-cirugia-pendiente`
- `06-resultado-cirugia-hecha-con-foto`

## Requiere decisión

1. **Resaltar los pendientes muy viejos.** No lo construí, como pediste. Propuesta: a partir de N días (¿3?), la antigüedad en negritas, sin color.
2. **Deshacer reinicia la antigüedad,** porque abre un pendiente nuevo. ¿Debe heredar el nacimiento del que se deshizo?
3. **La Rx de la lesión en posquirúrgico.** Hoy, con «nace siempre que haya protocolo», un posquirúrgico (sin protocolo) no la tiene; su radiografía es la de control, que nace sola. ¿También debe nacer la de la lesión en posquirúrgico?
4. **Toques de más.** «Completar protocolo» pide un toque más por la pregunta de la Rx de la lesión (`ingreso.spec.ts`: de 7 a 8 toques). El egreso de un operado sin la Rx de control palomeada pregunta por ese pendiente: un toque más, igual que cualquier pendiente abierto.
5. **Inestables bajo carga ajenas a esta rama** (`navegacion-bloques`, `jefatura`): ¿se encarga una rama que agregue en esas pruebas la espera a que el cliente esté hidratado?
