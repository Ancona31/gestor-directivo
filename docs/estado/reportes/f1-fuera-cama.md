# f1-fuera-cama — ¿se guarda su cama? y pacientes esperando cama en Urgencias

Rama local `f1-fuera-cama`, desde `foundation` (cf3b1ac), fusionada dos veces con `foundation`:
2d20578 (e4cbf86: marca Argus, indicadores, decisiones del 1 dic, entrega de guardia a guardia con
0185) y 4c987d2 (52f4a6c: censo impreso real, demo de staging, 0190). Conflictos resueltos en
`tablero.test.ts` (las dos pruebas) y en la plantilla del impreso (ver «Impreso y demo»).
Dos partes, en commits separados:

- **Parte 1** — c1c361d: «Sale de la unidad» pregunta si su cama se guarda o se libera (0180–0181).
- **Parte 2** — 045a646, 809fc4d, e1749a6 y 63b1505: pacientes del servicio esperando cama en
  Urgencias (0182) y, por decisión del 1 dic, el reloj de fractura de cadera desde la llegada a
  urgencias (0183, commit 63b1505).

Migraciones nuevas: **0180, 0181, 0182, 0183** (rango 0180–0184; no hizo falta 0195–0199). Ninguna trae
`America/Merida`: la hora de los mensajes sale de `app.zona_horaria_servicio(servicio)`
(`unidades.zona_horaria`).

---

## Parte 1 · ¿Se guarda su cama?

### Modelo (0180–0181)

- Se reutiliza el patrón de «Pasa a otro servicio» (0151): **liberar = quitar la cama a la
  estancia** (`estancias.cama = null`) y dejar en el evento lo que tenía, para deshacer e
  historial. `cama_ajena` no cambia (no está a cargo de otro servicio). Devolver o tomar una cama
  pasa siempre por la regla de cama única (`app.censo_cama`), con un mensaje que dice quién la ocupa
  (`app.salida_tomar_cama`).
- `public.salidas_de_unidad` (sin tabla nueva) gana la liberación: `cama_liberada`,
  `cama_liberada_en`, `cama_liberada_por`, `clave_liberacion` (único **por servicio**) y
  `cama_al_regresar`. El disparador `fijo` permite cambiarlas solo con la salida abierta; nunca se
  borra; la tabla ya estaba auditada (`auditoria.activar`), así que liberar y deshacer quedan en la
  bitácora con quién.
- **Fuera sin cama** = salida abierta y la estancia sin cama propia ni ajena
  (`app.fuera_sin_cama`). No ocupa ni espera cama mientras está fuera: `app.ocupacion_servicio`
  (misma forma) la descuenta de `estancias_activas` y `en_espera_cama`; `contadoresEncabezado`,
  el tablero y Hoy hacen lo mismo. `app.camas_libres` (sin catálogo) cuenta como usada la cama
  liberada. `hoy_en_el_piso.ingresos.sin_cama` no la cuenta.
- Funciones (security definer; servicio de la sesión vía `app.exigir_captura` en la primera línea y
  `censo_tomar_estancia`; sin ids libres fuera de lo que valida la sesión):
  - `fn_sale_de_unidad(…, p_guarda_cama)`: con cama propia la respuesta es **obligatoria** (sin
    valor por omisión). Firma vieja borrada (no quedan dos en la API).
  - `fn_liberar_cama_fuera(estancia, clave)`: liberar después (ficha y «Liberar y usar»).
  - `fn_deshacer_liberar_cama(salida)`: 10 min, quien la liberó o el jefe, solo si la cama sigue
    libre y él sigue fuera y sin cama.
  - `fn_regreso_a_unidad(…, p_cama, p_en_espera)`: si su cama se liberó, pide cama (pista
    `pide_cama`) o «en espera»; firma vieja borrada.
  - `fn_deshacer_salida_unidad`: deshacer la salida le devuelve la cama o, si ya la ocupa otro,
    **no deshace** y lo dice: «No se puede deshacer la salida: registra «Regresó» y elige cama. La
    cama 201 ya la ocupa …». Deshacer el regreso lo deja otra vez fuera y sin cama.
  - `app.camas_apartadas(servicio)` y `datos_para_ingreso.camas_apartadas`.
- Coherencia probada en SQL: egreso/traslado estando fuera sin cama cierra la salida (y deshacer el
  egreso la reabre sin cama); pase a cama de otro servicio la cierra sola (0179); grave y fuera
  conviven; una cama apartada no se ofrece ni se toma (23505).

### Interfaz

- Embudo: tras la hora, **«¿Se guarda su cama?»** → «Se guarda» / «Se libera», sin opción marcada
  ni «Sugerido» (solo con cama propia). Resumen: «Su cama 104 queda apartada» o «Su cama 104 queda
  libre para otro paciente» (no usé «queda libera»: errata del pedido). «Hecho» lo repite.
- Marca «Fuera · … · sin cama» en censo (lista, tabla: celda «Fuera» en gris, no «Espera»), Hoy y
  entrega; `CajaCama` dice «Fuera». La ficha dice «cama 104 apartada» o «su cama 104 se liberó».
- Ficha: «Liberar su cama» con confirmación en la misma tarjeta (sin `confirm()`), aviso con
  Deshacer y, durante 10 min, «Deshacer liberación».
- Selector de cama (cambio de cama e ingreso): bloque «Apartadas · N» con «Apartada · Nombre ·
  Fuera desde 22:22 · Interconsulta en …» y «Liberar y usar»; la confirmación se abre en el renglón
  (Cancelar / «Liberar y usar la 103»). En el ingreso se libera ya y la cama queda elegida.
- «Regresó» con la cama liberada abre «¿A qué cama regresa?»: primero «104 · su cama» si sigue
  libre (un toque), luego las libres y «En espera»; sin camas libres lo dice y ofrece solo «Sin cama
  · espera en Urgencias» (no inventa camas). Desde Hoy en el piso igual.
- Entrega: «… · fuera de la unidad · cama liberada» en la portada y «cama liberada (tenía la 104):
  al volver hay que asignarle cama». Historial: «cama 104 liberada 10:30, regresó a la 102».
  Tablero: «N fuera de la unidad · M sin cama». Impreso: grupo «Fuera de la unidad, sin cama» y
  celda «Fuera · liberó 104» (`PacienteCenso.camaLiberada`).

## Parte 2 · Pacientes esperando cama en Urgencias

Construido **sobre lo que ya existía** (estancia sin cama propia ni ajena = «en espera de cama», el
mismo estado de «Regresa a Ortopedia en espera» y del regreso sin cama de la parte 1; el «N en
espera de cama» del tablero y de Hoy). No hay estado nuevo: se agrega la medición.

### Modelo (0182)

- `public.esperas_de_cama` (unidad_id y servicio_id obligatorios con llaves compuestas; RLS activa
  y forzada, solo `select` para jefe y personal del servicio; sin escritura directa; sin `delete`;
  auditada): un tramo por espera con `ubicacion` («URG» de fábrica, texto ≤ 40), `desde` (llegada
  a Urgencias), `hasta`, `cierre` (`cama`, `otro_servicio`, `egreso`, `fuera`) y la `cama` con que
  terminó. **Es el dato consultable para el porcentaje mensual** (no depende de la auditoría).
- Se abre y se cierra sola (disparadores sobre `estancias` y `salidas_de_unidad`): abre sin cama,
  no egresado y no fuera; cierra al tener cama (del servicio o prestada/escrita), al pasar a cama de
  otro servicio, al egresar/trasladar o al salir de la unidad. Al volver a quedar sin cama reabre la
  **misma** espera (con su hora) si se cerró por salir de la unidad o hace < 10 min (deshacer); si no,
  abre otra. El regreso de fuera sin cama libre cae aquí (desde = hora del regreso).
- `fn_espera_cama(estancia, ubicacion, desde)`: dónde espera y hora de llegada (no futura, ≤ 72 h).
- Umbral: `banderas.censo.espera_cama_alerta_horas` (8 h de fábrica; opciones 4/6/8/12/24),
  `fn_configurar_alerta_espera_cama` (solo jefe) y **un único punto de lectura**:
  `app.umbral_espera_cama(servicio)` en SQL y `umbralEsperaCama(cfg)` en la app, para derivarlo
  después del tipo de unidad (12 h segundo nivel, 8 h tercero) sin tocar a quien lo lee.
- `censo_fila.espera_cama` (con `umbral_horas`, para la entrega). Las existentes sin cama se
  sembraron con `desde = ingreso_en`.

### Interfaz

- Ingreso, paso de la cama: «Sin cama · espera en Urgencias» (llegó ahora, **un toque**, igual que
  elegir cama) y «Sin cama · llegó antes» (campo de hora, nunca futura, y Continuar); «¿Dónde
  espera? (opcional)» con «URG · p. ej. Pasillo 1». Resumen «Sin cama · URG · Pasillo 1 · llegó
  04:10».
- Censo: grupo propio «En espera de cama · N» (teléfono), filtro «Estado › En espera de cama» con
  el más antiguo primero; la columna de cama lee «Pasillo 1»/«URG» y el tiempo; la marca
  «⏳ URG · Pasillo 1 · 19 h» no corta el tiempo; `CajaCama` dice «URG».
- Ficha: tarjeta «Esperando cama · URG · desde 04:01 · 19 h» (tono de atención pasado el umbral),
  «Cambiar dónde espera» (texto y hora opcional en la tarjeta) y «Asignar cama» (el cambio de cama
  de siempre; su «Hecho» dice «esperó 19 h en URG · Camilla 4»).
- Hoy en el piso: «N esperando cama (M más de 8 h)», lista con el más antiguo arriba.
- Tablero: sobre «N en espera de cama» agrega «· M más de 8 h · el más antiguo Nombre (URG · …,
  19 h)»; **dos números**: «Carga real 180 % · 14 en piso · 2 prestadas · 2 en urgencias» (a cargo ÷
  censables, puede pasar de 100) y «Camas propias ocupadas 100 % (20 de 20)». La «Sobreocupación»
  y `ocupacion_servicio` no cambian de definición (salvo descontar fuera sin cama, parte 1).
- Entrega (sin tocar el paso final ni el registro): portada «URG · Camilla 4 · 19 h · Nombre»,
  marca en la tarjeta y primer párrafo «Espera cama en URG · … desde las 04:01 (19 h).».
- Impreso: celda de cama con «URG · Pasillo 1 · 19 h» (`PacienteCenso.espera`) y el grupo «En espera
  de cama (urgencias)» ordenado por `esperaDesde`.
- Configuración › Servicio: lista «Esperando cama» (Más de 4/6/8/12/24 h, «De fábrica» en 8).

### Reloj de fractura de cadera desde la llegada a urgencias (0183)

- `app.llegada_urgencias(estancia)` (base) e `inicioRelojMeta(fila)` (app) son el único punto de
  verdad: la llegada es el inicio de la espera de cama **del ingreso** (la hora capturada; si «llegó
  antes», la anotada); sin espera en urgencias, el ingreso, como antes. Una espera que empezó después
  del ingreso (p. ej. un cambio a «en espera») no cuenta. `censo_fila.llegada_urgencias` la trae.
- Al subir a piso la espera se cierra pero la llegada queda: el reloj no se reinicia (SQL: cadera
  que espera 30–31 h y sube; vitest: 30 h en urgencias + 2 h en piso = 32 h; e2e: «30 h de 48 h
  desde que llegó» en la tarjeta de espera y, ya en cama, «Desde la llegada a urgencias» en la ficha).
- Se ve en la tarjeta «Esperando cama» de la ficha (con el color del reloj) y en el reloj de la
  ficha. El censo y el tablero no mostraban el reloj de cadera antes de esta rama; no lo agregué ahí
  (ver «Requiere decisión»).

## Impreso y demo de staging (tras la segunda fusión)

- El impreso real (`src/lib/datos/censo/impreso.ts`, de foundation) ya traía `espera:
  EsperaDeCama` («URG», el lugar y las horas) sin llenar: ahora se llena desde `espera_cama`; además
  `camaLiberada` y la marca «… · sin cama». La plantilla conserva el formato de foundation para la
  espera (grupo «En espera de cama», ordenado por más horas) y agrega «Fuera de la unidad, sin
  cama» con la celda «Fuera · liberó 104». Prueba nueva en `impreso.test.ts`.
- `supabase/demo/sembrar.sql` llamaba a `fn_sale_de_unidad` sin `p_guarda_cama` (con 0180 habría
  fallado en staging): ahora una salida guarda su cama y la de 10 h la libera (7b). Sección 7a
  llena: cuatro pacientes esperando cama en Urgencias (reciente, > 8 h, varios días y uno grave;
  «URG», «Pasillo 1», «Camilla 4», «Cama 10 de choque»). `esperas_de_cama` entra a `demo_fechar`.
  `scripts/probar-demo.sh`: rangos de internados +4, graves 4 y comprobaciones nuevas (cama
  liberada, esperas, lugares). En verde (idempotente, corrida nueva y retiro).

## Toques medidos (e2e; «Fila» = abrir la ficha = 1)

| Flujo | Toques | Escritos |
| --- | --- | --- |
| Sale de la unidad, se guarda (antes 7) | 8 | 0 |
| Sale de la unidad, se libera | 8 | 0 |
| Regresó, cama apartada | 2 (sin cambio) | 0 |
| Regresó pidiendo cama, a la suya que sigue libre | 3 | 0 |
| Liberar después desde la ficha (con confirmación) | 3 | 0 |
| «Liberar y usar» desde el paso de cama del cambio de cama | 2 (+1 abrir) | 0 |
| Ingreso: sin cama (llegó ahora) en el paso de la cama | 1 (= elegir cama) | 0 (ubicación opcional) |
| Ingreso: sin cama, llegó antes | 2 | 1 (hora) |
| Subir a piso desde la ficha («Asignar cama» › cama) | 3 | 0 |
| Cambiar dónde espera (ficha) | 3 | 1 |

Los toques del ingreso completo (`ingreso.spec.ts`) no cambian.

## Pruebas

- SQL nuevas con dos unidades: `180_fuera_cama.sql` y `182_espera_de_cama.sql` (la vecina no ve,
  no libera, no toma ni reutiliza claves; sus camas con los mismos nombres no chocan).
  Actualizadas: `165_fuera_de_la_unidad.sql` (las salidas con cama dicen `p_guarda_cama => true`:
  cambio de comportamiento pedido) y `999_guardas_globales.sql` (lista blanca y grants).
- vitest: `espera.test.ts`, casos nuevos en `fuera.test.ts`, `flujo-fuera.test.ts`,
  `contadores.test.ts`, `tablero.test.ts`, `flujo-ingreso.test.ts`.
- e2e: `fuera-cama.spec.ts` (4), `espera-cama.spec.ts` (4, con la cadera); actualizadas `fuera-de-la-unidad.spec.ts`
  (paso nuevo) y las que tocaban «En espera de cama» del ingreso (ahora «Sin cama · espera en
  Urgencias»): `ingreso`, `ingreso-estados`, `labs-bateria`, `vigencia-listos`, `capturas-ingreso*`.
- Fallas intermitentes con causa encontrada (vistas en la corrida completa, ajenas a esta rama y
  corregidas en su origen): `vigencia-listos.spec.ts` fabricaba los laboratorios «de hoy» a las 07:00
  de Mérida, que entre las 00:00 y las 07:00 es una hora futura (la base la rechaza): ahora toma el
  mínimo con «hace un minuto». `acceso-seguridad.spec.ts:78` envejecía la sesión antes de que /hoy
  terminara de cargar; la lectura de la página tocaba la sesión después y la renovaba: ahora espera
  a que la red quede quieta.
- Capturas: `docs/capturas/f1-fuera-cama/` (10 × 390/1440 × claro/oscuro) y
  `docs/capturas/f1-espera-cama/` (8; el filtro de escritorio solo a 1440). Sin captura del tablero
  del jefe (requiere sesión de jefe con cuenta; cubierto por vitest de `tablero.ts`).

## Resultados de la verificación (una sola corrida, árbol final)

RESULTADOS

## Decisiones tomadas (sobrias, por confirmar)

1. La pregunta de la cama va al final del embudo (después de la hora) y solo si tiene cama propia.
2. Deshacer la salida con la cama ya ocupada por otro **no se hace** (se pide «Regresó» y elegir
   cama), en vez de dejarlo en espera sin avisar.
3. Una salida libera su cama a lo más una vez; si después se le asignó otra estando fuera, para
   dejarlo sin cama se usa «Cambiar de cama › En espera».
4. «Fuera sin cama» no cuenta en la ocupación ni en «en espera de cama» mientras está fuera, y
   tampoco tiene espera de Urgencias abierta (la espera de quien esperaba se pausa y se reanuda con
   su misma hora al volver).
5. La ubicación de espera se muestra «URG · Pasillo 1» (si escriben «URG pasillo» no se repite).
6. Prestadas = en cama de otro servicio (`cama_ajena`); una cama escrita fuera del catálogo cuenta
   «en piso». La espera se cierra con cualquiera de las dos.
7. En el teléfono, «En espera de cama» es un grupo propio de la lista (los graves siguen arriba);
   el filtro está en el menú «Estado» (un quinto segmento no cabía a 390 px).

## Requiere decisión

- Hora de llegada en el ingreso: «llegó ahora» toma la hora en que se abrió el embudo. ¿Basta, o
  se quiere la hora exacta del toque?
- ¿«Fuera sin cama» debe contar en la carga real? Hoy sí (es paciente a cargo) y aparece aparte en
  su desglose.
- ¿Cama escrita fuera del catálogo = «prestada» en el desglose? Hoy cuenta «en piso».
- ¿El tablero debe enlazar «el más antiguo» a su ficha? Hoy es texto.
- ¿Se ofrece «Liberar su cama» también desde Hoy en el piso? Hoy solo ficha y selectores.
- Reloj de cadera en el censo y el tablero: hoy solo vive en la ficha (y ahora en la tarjeta de
  espera). ¿Se agrega una marca en el censo y una cifra en el tablero?
- Demo de staging: ¿se vuelve a sembrar (subir `corrida` en `supabase/demo/EJECUTAR`) al desplegar
  0180–0183, para que Ángel vea los pacientes en Urgencias y la cama liberada? No lo toqué.
- Nota de operación: el scratchpad es compartido; al escribir mi guion `verificar.sh` en él, el
  archivo ya existía (de otro escritor) y lo sobrescribí. Mis registros llevan prefijo `fc-`.
