# I4 · Integración de la etapa 3 de Quirófano (11 dic 2026)

Rama local `i4-integra-etapa3` (sin push), desde `origin/quirofano`. Fusiones `--no-ff`, en orden:
`qx-ajustes-autorizados` (0891), `q3a-publicar-y-hojas` (0930–0931), `q3b-cierre-y-suspension`
(0940–0942), `q3c-urgencias` (0950–0951) y, al final, `i4a-develop-en-quirofano` (`76a78dea`: develop
con Acceso 0822–0827). Migraciones de costura **0952–0954** (las de número más alto de la rama).
Stack propio `argus-i4` (API 56010, base 56011), base simple `gestor_i4`.

## Conflictos de las fusiones

| Archivo | Cómo quedó |
|---|---|
| `src/tipos/bd.ts` | Nunca a mano: regenerado con `npm run tipos:bd` sobre la base con 0001–0954 (incluye Acceso 0822–0827); `tipos:bd:verificar` al día. |
| `supabase/tests/999_guardas_globales.sql` | Listas blancas sumadas en orden de migración (Acceso, QX, Q3A, Q3B, Q3C, I4). `cirugia_de_token(bytea)` una sola vez; fuera `token_cierre_para_pruebas`. |
| `supabase/demo/vaciar-pacientes.sql` | Las cinco tablas nuevas (`publicaciones_dia`, `impresos_quirofano`, `cirugia_suspensiones`, `cirugia_material_usado`, `cirugia_urgencias`) → `vaciar`. |
| `src/lib/navegacion/bloques.ts` (+ prueba) | `padreDeRuta`: cierre y urgencia vuelven a «Mi servicio» en todos los tamaños; `seccionesDelPersonal` (QX) intacta. |
| `TableroServicio.tsx`, `TableroConectado.tsx` | Acciones `retirar` (QX) y `cerrar` (Q3B); adaptador con suspendidas (Q3B) y marca «cambió después de publicar» (Q3A). |
| `src/app/(personal)/quirofano/page.tsx` | Una lectura con publicaciones, suspendidas, sin cierre y urgencias; «Urgencias de la guardia» arriba, luego «Sin cierre», luego el tablero con la banda del día. |
| `src/lib/datos/quirofano/solicitud-externa.ts` | `retiro` (QX) y `suspension` (Q3B) en `MiSolicitud`. |

## Costuras y cómo quedaron

1. **Conflictos**: arriba. `scripts/probar-vaciar.sh` no tuvo conflicto.
2. **`app.quirofano_version` (0954)**: UNA definición con todo: la de 0942 (Q3B: cirugías con
   programación en el rango y suspensiones) + lo de Q3A que 0942 había perdido (`publicaciones_dia`,
   `impresos_quirofano` tipo hoja quirúrgica) + `cirugia_urgencias` (la última semana y las abiertas,
   con el estado de su cirugía). En vivo: disparador `quirofano` en `cirugia_urgencias` y
   `quirofano_urgencia` en `cirugias` (cerrar/suspender una urgencia, que no tiene programación que
   avise). Guarda 22 en verde (sin la costura, 22 fallaba por `publicaciones_dia`).
3. **`cola_piso` / `mis_solicitudes`**: `cola_piso` queda la de 0942 (posición del acomodo, fuera la
   suspendida por reprogramar). `mis_solicitudes` (0954) = 0942 (causa, fecha programada viva,
   espera, incapacidad, archivos) + `retiro {en, motivo, por_mi}` de QX; la app ya no lee la tabla
   aparte. `cola_externa` queda la de 0904 (retirada y cancelada son `cancelada`).
4. **`/q/[token]` (0952 + app)**: emiten solo las hojas quirúrgicas (Q3A) y el paquete de urgencia
   (Q3C), los dos con la pieza común `app.token_cierre_nuevo` (32 bytes base64url, solo sha256,
   servicio y unidad). **Caducidad coherente**: 00:00 de la unidad del día de la cirugía + 30 (día de
   la programación viva o guardia de la urgencia; antes Q3C no caducaba). Valida UNA función,
   `app.cirugia_de_token` de 0941 (sesión de captura, servicio Y unidad; «ya se usó» / «venció» /
   «no sirve»). Cerrar, suspender o cancelar consumen todos los tokens de la cirugía. Se eliminó
   `app.token_cierre_para_pruebas` (las pruebas usan la pieza común como superusuario). En la app
   queda solo la ruta de Q3B (`route.ts` + `/q/entrar`); se retiraron la página mínima de Q3A y
   `src/lib/datos/quirofano/token-cierre.ts`.
5. **Urgencias + cierre (0953)**: `cirugia_tope_cierre`, `quirofano_pendiente_sin_cierre` y
   `sin_cierre_registrado` usan `cirugia_urgencias.entrada_en` y `.guardia` (el pendiente prioritario
   va a la guardia en que ENTRÓ; la lista del jefe trae folio y guardia, con o sin estancia).
   `fn_cerrar_cirugia` ya aceptaba la urgencia `programada` sin programación. «Cerrar a mano» en cada
   urgencia abierta de la lista (`data-cerrar-urgencia`); los renglones pasan sus botones abajo si no
   caben (a 320 px el nombre se partía letra por letra con el botón nuevo).
6. **Paquete en `impresos_quirofano`**: `fn_paquete_urgencia` anota cada impresión (tipo
   `paquete_urgencia`, día de su guardia, lo impreso) y solo da token si la cirugía sigue abierta. La
   ruta del PDF se plegó a `api/quirofano/pdf?tipo=paquete_urgencia&cirugia=<id>` (un solo patrón,
   `no-store`, `no-referrer`); se retiró `api/quirofano/urgencias/[cirugia]/paquete`.
7. **Tarea programada de Q3B**: mismo patrón que la de 0152 (`sincronizar_programar`) (si no hay `pg_cron`, aviso y
   nada; si lo hay, `cron.schedule` con nombre fijo, idempotente); recorre servicio por servicio con
   `exception` por servicio (un error no detiene a los demás). En `argus-i4` aparece
   `quirofano_sin_cierre */15`; `bd:todo` (sin pg_cron), `supabase:probar`, demo y vaciar en verde.
8. **Pantalla `/quirofano`**: en el teléfono «Mis solicitudes» y «Solicitar cirugía» van bajo el
   título a todo lo ancho (en la barra se salían a 390 px); desde tableta siguen en la barra. e2e
   nueva de colisiones con jefe, médico de base y residente a 1440/1280/820/390/320, claro y oscuro,
   con urgencias, «Sin cierre» desplegada, banda del día y suspendidas; además comprueba que ningún
   botón/enlace se salga de la ventana.
9. **Residente y urgencias**: QX lo saca de `/quirofano/solicitar`; la urgencia sigue alcanzable en
   computadora y teléfono (e2e: redirige solicitar, ve «Solicitar urgencia», registra, imprime y
   cierra).
10. **«Mi acceso» recorta «Residente · R2 · Guardia A»**: no se tocó; encargo a Acceso/marco (abajo).
    La e2e lo excluye por su texto, igual que el nombre de la persona en la barra lateral.
11. **Capturas ajenas**: las que regeneró la e2e (m1, m2, f1, t1, u1) se devolvieron. `git diff
    --name-only origin/quirofano -- docs` muestra `docs/capturas/q3a-publicar-y-hojas/*`, reportes y lo
    que trajo develop vía I4A (documentos y capturas `.webp` de Acceso, sin regenerar).
12. **Migraciones**: 0952 (tokens y paquete), 0953 (urgencias con cierre; cancelación definitiva),
    0954 (lecturas finales y en vivo). Ninguna existente editada.
13. **e2e de punta a punta nueva** (`e2e/quirofano-etapa3.spec.ts`, 4 pruebas): programar → publicar
    (banda) → hoja quirúrgica por `api/quirofano/pdf` → llega el día → el residente abre `/q/<token>`
    en su teléfono → cierra (los dos tokens consumidos, el QR dice «ya se usó»); suspender por
    patología agregada (detenido) y por falta de insumos (listo); cancelar por defunción (en evolución,
    fuera de toda cola); urgencia del residente → paquete (en impresos, con QR) → «Cerrar a mano».
    Para «llega el día» la prueba mueve la hora de la programación en la base (publicar exige un día
    que no haya pasado y cerrar uno que ya llegó).
14. **Cancelación definitiva (decisión del jefe recibida durante la integración)**: la clasificación
    de suspensión de Q3B queda igual (No se presentó y Sin vigencia → del paciente; hemocomponentes →
    listo). Al CANCELAR (0953, `app.quirofano_soltar_cancelada`): `soltar_programado` sin
    `quirofano_detener_por_causa`; luego el mecanismo que Piso ya tiene para «no se opera»:
    `app.fn_requiere_protocolo(estancia, false)` («Sin protocolo prequirúrgico»: pendientes del
    protocolo cancelados de forma reabrible, «Programar» cerrado) y estado «En evolución» con motivo
    «Cirugía cancelada: <causa>». Así no vuelve a la cola de Piso ni la regla horaria
    `sincronizar_programar` lo regresa (probado en 940). Si después se decide operar, Piso usa
    «Requiere protocolo» o «Iniciar protocolo quirúrgico» (reabren con su antigüedad). Si el paciente
    tiene otra cirugía viva (p. ej. una urgencia aparte), Piso no se toca. Ajustados `causas.ts`
    (+ `regresaACola`), el texto del final del formulario, la prueba SQL 940 y la e2e de Q3B.

## Verificación (sobre el commit final)

| Verificación | Resultado |
|---|---|
| `npm run lint` · `npm run tipos` · `npm run formato:verificar` | sin errores |
| `npm run pruebas` (3 workers) | 205 archivos, **2 113 pruebas** en verde |
| `BASE_REF=origin/develop npm run verificar` | «✓ Migraciones en orden», frontera, secretos y aislamiento en verde |
| `npm run build` | compila (`/api/quirofano/pdf`, `/q/[token]`, `/q/entrar`, `/quirofano/urgencia`) |
| `BD_LOCAL=gestor_i4 npm run bd:todo` | **183 de 183** (incluye la nueva `952_quirofano_costuras_etapa3.sql` y 999) |
| `supabase db reset` (argus-i4) + `npm run supabase:probar` | **183 de 183** |
| `scripts/bd-reloj.sh` 07:05, 00:10, 2026-12-31 23:50 | las tres horas en verde: **552 ✓, 0 ✗** |
| `scripts/probar-vaciar.sh` · `scripts/probar-demo.sh` | en verde |
| `npm run tipos:bd:verificar` | al día |
| `npm run e2e:primer-arranque` (paso nuevo de CI de Acceso) | **7 pasan**, 2 saltadas (WebKit no instalado: el propio archivo lo omite) |
| e2e de Quirófano y navegación (antes de fusionar I4A) | 60 pasan; 1 de WebKit (no instalado) y la de colisiones nueva, corregida (no contaba el marco) y luego 8 de 8 con `--repeat-each=2` |
| e2e COMPLETA (`--trace off`, 3 workers, sobre la fusión con I4A) | 817: **606 pasan**, 183 saltadas, 28 fallan (32 min). **23 de WebKit** (no instalado; entre ellas `columnas-tipo-hospital:622` «teléfono 390», que lanza WebKit: falla igual sola). Repetidas solas: `acceso-entrada:247`, `quirofano-arrastre:121` y `quirofano-programar:148` **pasan** (carga). `quirofano-barra-personal:74/123` fallaban también solas de forma intermitente (2 de 3): la prueba leía la barra mientras cargaba la persona (la duda 3 de QX); se corrigió la prueba con espera, como QX ya había hecho para el jefe: **15 de 15** con `--repeat-each=3`. |

Prueba SQL nueva `952_quirofano_costuras_etapa3.sql` (dos unidades, Ciudad de México y Tijuana):
la función «para pruebas» ya no existe; una sola `cirugia_de_token` que exige la unidad; disparadores
en vivo; huella con las tres etapas; urgencia que entró hace 10 h registrada ahora → tope desde la
entrada; paquete ×2 = 2 tokens con caducidad guardia + 30 y 2 impresos; lista del jefe con folio y
guardia; pendiente prioritario de SU guardia; la vecina no abre el token, no imprime, no cierra, no
cancela, no ve impresos ni urgencias y su huella no se mueve; cerrar a mano consume los dos tokens,
el paquete ya sale sin QR, sale de la lista, el pendiente se cumple y la huella cambia; «Mis
solicitudes» trae el retiro. 940 suma la cancelación definitiva; 930 usa la validación única.

No corrido: WebKit (no está instalado en el contenedor).

## Decisiones

1. Validación única = la de Q3B (errores con motivo); la de Q3A (null) se sustituyó: la pantalla
   necesita distinguir «ya se usó» de «no es de tu servicio».
2. Caducidad del QR: día de la cirugía + 30 también para urgencias.
3. Cancelación: «Sin protocolo prequirúrgico» de Piso (reabrible) en lugar de dejarlo «como antes de
   programarse» (eso lo devolvía a la cola de Piso como listo, contra la decisión).
4. Paquete por `api/quirofano/pdf`, con la misma comprobación de nombre que tenía su ruta.
5. Barra de acciones de «Mi servicio» en el teléfono: bajo el título (no se tocó `Pantalla.tsx`).

## Dudas

1. Cerrar una urgencia recién registrada: el formulario precarga entrada = salida − 2 h (Q3B), que
   puede quedar antes de la entrada registrada (`cirugia_urgencias.entrada_en`). ¿Precargar con la
   entrada de la urgencia? No se cambió (habría que rehacer `cierre_de_cirugia`).
2. ¿La cancelada de Piso debe quedar «En evolución» (decisión 3) o el jefe prefiere otro estado?
3. La huella de urgencias mira 8 días atrás más las abiertas; una cerrada más vieja no cambia nada en
   pantalla, así que no hace falta.

## Encargos a Piso (para copiar)

**E1 · Nombre de la cirugía programada (Q2A).** Mostrar «3 de diciembre, turno matutino, primera
hora» (o «…, segunda cirugía, 11:15»; «…, fuera de turno, 07:30») con
`select app.cirugia_programada_de(<estancia_id>)` (cliente de la sesión; `{fecha, turno, orden,
inicio, texto}` o null) en la ficha junto a «Programado», la tarjeta del censo, el renglón del pase de
visita y el censo impreso (hoy solo `cirugia_preparacion.fecha_cirugia`). Espejo TS: `nombreCirugia`
(`src/lib/dominio/quirofano/nombre-cirugia.ts`). También: la burbuja «Se sugiere reprogramar:
<motivo>» sobre un «Programado».

**E2 · Buscador de diagnóstico con la CIE-10 completa (Q2C).** El buscador del censo (ingresar y
corregir diagnóstico) ya busca en los 14 497 códigos; los 126 de ortopedia y sus sinónimos salen
primero. Revisar con búsquedas reales; proponer sinónimos («hernia discal», «pie diabético») como
migración de datos; revisar que los prefijos de «frecuentes», Hb de control, metas y días de
estancia cubran códigos hermanos nuevos (M16.3, S42.8). Si Piso prefiere su propio orden, 0885 se
retira sin tocar la carga.

**E3 · Ingreso «De la consulta externa» con su cirugía (Q3C).** Preguntar para qué se ingresa:
(1) posoperado, (2) se interna para operarse, (3) otra razón. En 1 y 2, con NSS y agregado válidos,
`leerCirugiasLigables(cliente, nss, agregado)` (`src/lib/datos/quirofano/paso-externa.ts`) y mostrar
las de `para` igual a la respuesta (una sola: preseleccionada). Ingresar como hoy
(`fn_ingresar_paciente`, vía `consulta_externa`) y luego `ligarCirugia(cliente, estancia_id,
cirugia_id, version)`: queda «Programado» con su día (2) o «En evolución · Vigilancia posquirúrgica»
con su Rx (1). Si ligar falla, el ingreso queda hecho y se avisa.

**Q3A · Una sola hoja quirúrgica.** Retirar el formato «Hoja quirúrgica» de Piso
(`src/lib/dominio/formatos.ts`, `src/lib/pdf/plantillas/hoja-cirugia.tsx`); la única es la de
Quirófano con QR y código de barras (`api/quirofano/pdf`, `tipo=hoja_quirurgica`). Sugerencia: con
la cirugía ya programada, el botón de Piso imprime la de Quirófano.

**Q3B · Cierre y suspensión en Piso.**
- Pendiente «Cerrar la cirugía del … (sin cierre registrado)»: `otro` de regla `cierre_<cirugía>`,
  prioritario del jefe, con `datos.guardia_dia`/`guardia_id` (en urgencias, la guardia en que
  entró). Piso debe (a) dirigirlo a ESA guardia (hoy el prioritario avisa a la guardia activa, 0380)
  y (b) en vez de «Hecho»/«No aplica», llevar a `/quirofano/cierre/<datos.cirugia_id>` (se cumple solo
  al cerrar; si se cancela con «No aplica», la tarea no lo recrea).
- Suspendida por causa del paciente: detención `otro` de «Programar» con su pendiente (`datos.causa`).
- Cancelada: el paciente queda «En evolución · Cirugía cancelada: <causa>», sin protocolo; para
  volver a operarlo, «Requiere protocolo» o «Iniciar protocolo quirúrgico».
- Mostrar en ficha y censo lo cerrado (procedimiento realizado, sangrado, herida, complicaciones,
  captura tardía: `cirugias` o `app.cierre_de_cirugia`) y la causa de suspensión/cancelación
  (`cirugia_suspensiones`, `app.causa_con_grupo`).
- Entrega de guardia: que pregunte por el pendiente de cierre con su enlace.
- Hb de control nacida en el cierre: `hb_posquirurgica` de regla `hbc_<cirugía>` con
  `datos {cirugia_id, sangrado_ml}`.

**QX.** Sin encargo a Piso (tocó `BarraLateralBloques.tsx`, `bloques.ts` y Jefatura › Servicio con
autorización del jefe; ver su reporte). Para Piso/Indicadores (I3): `v_incapacidades_dias` marca
«prolongada» dos días antes que Quirófano.

**Para Acceso/marco (no Piso):** la ficha «Mi acceso» de la barra lateral recorta «Residente · R2 ·
Guardia A» con «…» en escritorio (hallazgo de Q3C; también se recorta el nombre largo de la persona).
