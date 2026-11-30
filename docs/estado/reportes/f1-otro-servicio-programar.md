# f1-otro-servicio-programar — otro servicio con cama real, cambio de servicio y "Programar" automático

Rama `f1-otro-servicio-programar` (desde `origin/foundation` 6563a7d; fusionada después con
`foundation` 5205f13, que trae `f1-antiguedad-alerta`, y con d7962a2, que trae
`f1-antiguedad-cierre`, 0143–0144). El primer escritor se detuvo a medias; un segundo escritor
terminó la fusión, la herencia del nacimiento en "Programar", la verificación y este reporte. Manda
`docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md` §1, §3, §4 y §5.
Migraciones **0150–0153**.

## Qué construí

### 1. Cama de pacientes en otro servicio (0151, 0153)

- Causa de "Otro": el ingreso por otro servicio no guardaba la cama; viajaba dentro de
  `via_ingreso_detalle` ("Medicina Interna · cama 214-B") y la tabla pintaba `p.cama ?? "Otro"`.
- Nueva columna `estancias.cama_ajena` (la cama es de otro servicio). Nace verdadera al ingresar
  por "de otro servicio" (disparador `censo_cama`) y cambia solo con "Pasa a otro servicio" y
  "Regresa a Ortopedia". La vía de ingreso queda como lo que es: cómo llegó.
- `estancias.cama` guarda la cama real escrita; `null` = "Sin cama", y nace solo el pendiente
  "Anotar la cama del otro servicio" (`anotar_cama`, de regla), que se cierra solo al escribirla
  (o al regresar a una cama de Ortopedia).
- Regla verificada y movida a `cama_ajena`: esas camas no se validan contra la cama única de
  Ortopedia, no cuentan en `ocupacion_servicio` ni en `camas_libres`, no mueven el rol de tratante
  (`censo_tratante_cama`) y no salen en "camas ocupadas" del ingreso (`datos_para_ingreso`).
- Pantallas: lista y tabla del censo, ficha (recuadro y "Datos"), panel, Hoy en el piso, entrega
  de guardia (portada, tarjeta y párrafo "Está en la cama X de <servicio>"), tablero (en espera /
  en otro servicio) y el impreso (`camaAjena`, cama real o "Sin cama" en el grupo "en cama de otro
  servicio"). Mismo morado de sistema en tokens (`CLASE_TEXTO_CAMA_AJENA`), sin colores literales.
- Cambio de cama de un paciente en otro servicio: se escribe la cama de ese servicio o "No sé".
- **Estancias existentes** (migración, sin tocar estados): `cama_ajena = true` en toda estancia con
  vía "de otro servicio"; la cama escrita se rescata de `via_ingreso_detalle` ("… · cama X") y el
  detalle queda solo con el servicio; las que no tenían cama reciben su pendiente "Anotar la cama".

### 2. "¿Va a requerir cirugía?" en el ingreso por otro servicio (0150, 0151)

- En la vía "de otro servicio" la pregunta de protocolo pasa a ser "¿Va a requerir cirugía?" (Sí,
  No, No se sabe) y va junto a lo del otro servicio (servicio → cama → cirugía → motivo).
  - **Sí:** protocolo prequirúrgico como cualquier quirúrgico (renglones, semáforo, siguiente paso,
    Programar). No se pregunta el motivo ni se crea "a cargo de otro servicio" (si se creara,
    el estado quedaría "en evolución" a mano y nunca llegaría a "listo para programar").
  - **No:** sin protocolo; "a cargo de <servicio>" con su motivo → actualización diaria.
  - **No se sabe** (o saltado con "Ir al resumen"): igual que No y además el pendiente
    `preguntar_cirugia` (grupo "Preguntas pendientes del ingreso"). Se responde en su embudo
    (`/censo/[id]/requiere-cirugia`, `app.fn_responder_cirugia`): Sí → cierra "a cargo",
    `fn_requiere_protocolo(true)` y sus renglones; No → seguimiento diario.
- **Estancias existentes:** no les creé la pregunta. Todas tienen ya `requiere_protocolo`
  contestado (sí o no), que es la respuesta; crearla no sería coherente. Estados intactos.

### 3. Cambio de servicio en las dos direcciones (0151)

- `public.cambios_de_servicio`: registro de solo inserción (salvo la marca de deshecho) con lo de
  antes (cama, cama ajena, estado) — RLS activo y forzado, solo lectura para jefe/personal del
  servicio, auditado.
- **Pasa a otro servicio / manejo conjunto** (acción nueva en "Más", y el mismo embudo en la salida
  del operado "en evolución · a cargo de otro servicio"): servicio (catálogo de interconsultas del
  servicio + "Otro servicio" escrito), motivo (un toque o escrito) y cama: "Conserva su cama" o
  "Pasa a una cama de <servicio>" (escrita o "No sé la cama"). `app.fn_pasa_a_otro_servicio`
  reutiliza `fn_a_cargo_otro_servicio` (pendiente + en evolución + actualización diaria). Con cama
  del otro servicio la de Ortopedia se libera en ese momento (otro paciente puede ocuparla).
  Reemplaza al embudo "A cargo de otro servicio" (se quitó "Fuera de la unidad": ver decisiones).
- **Regresa a Ortopedia** (acción en "Más" si está a cargo de otro servicio o en cama ajena, y la
  opción de "Actualizar hoy", que ahora lleva a este embudo): una cama libre del catálogo en un
  toque, "Se queda en la <cama>" si conservó la suya, "Otra" escrita o "En espera". Valida como
  cualquier cambio de cama (cama única). Registra la misma actualización diaria "Regresa a
  Ortopedia" de siempre. `fn_actualizacion_diaria` ya no acepta "regresa_ortopedia" suelto (sin
  cama).
- **Deshacer** (`app.fn_deshacer_cambio_servicio`): 10 min, quien lo hizo o el jefe, el más reciente
  primero. "Pasa": cancela el "a cargo" que creó y regresa cama y estado (si su cama ya la ocupó
  otro, lo impide con el aviso de cama ocupada). "Regresa": reabre "a cargo" encadenado (hereda el
  nacimiento por `anterior_id`) y regresa la cama.
- Coherencia: Hoy en el piso ("En cama de otro servicio", "Sin actualizar hoy"), entrega de guardia
  y tablero leen `cama_ajena` y el "a cargo" de siempre.

### 4. "Programar cirugía" automático y condicionado (0152)

- Pendiente `programar_cirugia` (uno abierto por estancia; de regla, no anulable por el personal).
  **Nace solo** (`app.sincronizar_programar`, idempotente) cuando `app.protocolo_para_programar`
  se cumple: requiere protocolo; "recién ingresado" o "listo para programar"; semáforo verde (Hb,
  TP y plaquetas en rango; glucosa y TSH cuando aplican; ECG, Rx de la lesión, tele, VPO y VPA
  hechos y sin "no apto"; no grave); sin pendientes de laboratorio abiertos; **laboratorios
  vigentes** (`vigencia_labs_dias`, 30 de fábrica, configurable por servicio en `banderas.censo`);
  y sin cirugía programada. VPO/VPA: según la regla existente (mayor de 45 o con crónicas); apto o
  "apto con recomendación".
- **Se cierra solo** al programarse: estado "programado" (`fn_preparar_cirugia`), una cirugía de
  la estancia en "programada" o una realizada después de que nació. Si deja de requerir protocolo:
  "no aplica". Nunca se borra.
- **Condición** (en `datos`): "listo" o "condicionado". Pasa a condicionado **solo** si una
  condición deja de cumplirse (vencen los labs, aparece un pendiente de protocolo, se marca grave,
  pasa a otro servicio…) con esos motivos; o **a mano**. Vuelve **solo** a "listo" al cumplirse
  todo sin faltantes abiertos, y entonces vuelve a preguntar (se borra la confirmación). Conserva
  su fecha de nacimiento siempre.
- Sincroniza al recalcular el estado (labs, valoraciones, pendientes), al cambiar estado /
  protocolo / grave / motivo, al cambiar una cirugía, al cerrarse o reabrirse un faltante, y cada
  hora con pg_cron (`sincronizar_programar`, minuto 7) para lo que vence con el reloj. La lectura
  (`app.programar_json`, en `censo_fila`) calcula además la condición en vivo: un vencimiento se ve
  antes de la sincronización de la hora.
- **Embudo** `/censo/[id]/programar` (antes "Próximamente"):
  - Listo sin confirmar: "¿El protocolo está completo y el paciente es apto?". **Sí** guarda en ese
    toque (`fn_confirmar_programar`) y queda **"Listo para programar"** para el jefe. La
    programación en calendario NO se construyó (el bloque de Quirófano no existe): la pantalla lo
    dice. **No**: "¿Qué hizo falta?" en multiselección de un toque (más laboratorios, valoración
    por otro servicio, control metabólico o de presión, suspender anticoagulante, material no
    disponible, sin tiempo quirúrgico, condición de piel o infección, Otro escrito) y "¿Quién lo
    pidió?" opcional (Anestesiología, Medicina interna, El cirujano, Otro escrito, "No anotar");
    resumen editable; `fn_condicionar_programar`. Cada faltante nace como **pendiente propio** con
    su antigüedad ("Más laboratorios" → "Actualizar laboratorios", que se cierra solo al capturar
    labs; los demás → "Para programar: … (pidió …)"), ligado por `datos.programar_id`.
  - Condicionado o ya confirmado: el estado, lo que falta y el **historial** (cuántas veces y por
    qué se condicionó, solo o a mano, quién lo pidió, quién lo registró), con "Agregar algo más que
    hace falta" / "Ya no está listo: ¿qué hizo falta?" y Deshacer del condicionamiento en su plazo
    (`fn_deshacer_condicion`: 10 min, quien lo hizo o el jefe; cancela los faltantes que creó).
  - `public.programar_eventos`: historial de solo inserción (nace, condicionado, listo, confirmado,
    deshecho, cerrado), RLS forzado, auditado.
- Dónde se ve: ficha (siguiente paso: "Programar cirugía · ¿completo y apto?", "Listo para
  programar · espera la fecha del jefe" o "Programar: condicionado · Falta: …"; y su renglón en
  Pendientes con antigüedad, que abre el embudo), Hoy en el piso (grupo propio "Por programar",
  sin palomeo: "Abrir"), tablero del jefe (grupo "Por programar" siempre visible) y la vista de
  pendientes antiguos / alerta de 72 h del otro escritor (usa el nacimiento como cualquier
  pendiente).
- Pendientes que no se palomean (`EMBUDO_DE_PENDIENTE`: programar, "¿Va a requerir cirugía?",
  anotar cama): en la ficha, Hoy en el piso y el siguiente paso llevan a su embudo.
- Estancias existentes: al migrar se sincronizan; a quien ya cumple le nace "Programar" con la
  fecha de la migración (antes no existía).

### Integración con `f1-antiguedad-cierre` (0143–0144)

- Ninguna migración 015x redefine `pendiente_nacimiento`, `fn_decidir_pendiente`,
  `fn_requiere_protocolo` ni `fn_deshacer_egreso`: se usan las de 0143–0144 tal cual
  (`fn_responder_cirugia` llama a `fn_requiere_protocolo`, así que el "Sí" reabre con su
  nacimiento lo que canceló "Sin protocolo").
- **"Programar" no reinicia su antigüedad.** Antes, si se cerraba sin operarse (dejó de requerir
  protocolo, se desprogramó la cirugía, el jefe lo anuló) y volvía a cumplirse, nacía de nuevo
  con fecha de hoy. Ahora `sincronizar_programar` lo encadena al último cerrado (`origen =
  'cadena'`, `anterior_id`) y hereda `nacio_en` por la regla 1 de `pendiente_nacimiento`. Solo es
  nuevo si hubo una cirugía realizada después de ese nacimiento (otra cirugía). Los faltantes y el
  historial se ligan a la raíz del linaje (`coalesce(nacio_de, id)`), y la lectura ("Pendiente
  desde…") usa `nacio_en`. Deshacer un egreso reabre "Programar" y sus faltantes con 0144 y sigue
  ligado.
- Prueba en `150_otro_servicio_programar.sql`: se envejece el "Programar" cancelado 2 días,
  vuelve a requerir protocolo y el nuevo trae el mismo `nacio_en` (`nacio_de` = el cancelado),
  se condiciona (el faltante se liga a la raíz, el historial anterior se ve) y vuelve a listo con
  el mismo nacimiento. La prueba previa (condicionar y volver a listo conserva el nacimiento) se
  mantiene.

### Integración con `f1-antiguedad-alerta`

Fusioné `foundation` (5205f13). Conflictos en la ficha (renglón de pendiente: embudo propio +
"⋯ Anular" de ellos), contexto y piezas; `bd.ts` regenerado con la CLI sobre 0001–0153. Para no
pisar sus redefiniciones, `censo_fila`, `hoy_en_el_piso`, `datos_para_ingreso`,
`censo_valores_de_fabrica` y `fn_actualizacion_diaria` se modifican **sobre la definición vigente**
(reemplazo de texto con comprobación que falla si el texto esperado cambió). Con `f1-labs-bateria`
(0145–0149) debería combinarse igual; si redefine alguna de esas con otro texto, la migración falla
con un mensaje claro en vez de pisarla.

## Toques medidos (e2e, desde la ficha; "Fila" = abrir al paciente = 1)

| Flujo | Toques | Escritos |
| --- | --- | --- |
| Pasa a otro servicio conservando su cama | 7 | 0 |
| Pasa a una cama de otro servicio (libera la suya) | 8 | 1 (la cama) |
| Regresa a Ortopedia con cama libre | 4 | 0 |
| Actualizar hoy → Regresa a Ortopedia → se queda en la misma | 4 | 0 |
| Anotar la cama del otro servicio (desde su pendiente) | 4 | 1 |
| "¿Va a requerir cirugía?" pendiente → Sí | 3 | 0 |
| Programar → Sí (listo para programar) | 3 | 0 |
| Programar → No, dos faltantes, quién lo pidió | 8 | 0 |
| Ingreso por otro servicio: la pregunta agrega 1 toque y, con Sí, quita el del motivo | ±0 | 0 |

## Resultados

Sobre d305e3a (fusión con `foundation` d7962a2), en este contenedor:

- `npm run lint`: sin errores.
- `npm run tipos`: sin errores.
- `npx vitest run --maxWorkers=3`: 54 archivos, 595 pruebas, todas pasan.
- `npm run verificar`: migraciones en orden, frontera y secretos limpios.
- `npm run build`: compila.
- `BD_LOCAL=otroserv npm run bd:todo`: 0001–0153 aplican; 45/45 pruebas SQL y guiones pasan
  (incluye `143_antiguedad_cierre.sql`, `150_otro_servicio_programar.sql`, `999_guardas_globales.sql`).
- `scripts/bd-reloj.sh "07:05" "00:10" "2026-11-30 23:50"`: 45/45 en cada hora (135 ✓).
- `src/tipos/bd.ts`: `supabase-local.sh tipos-verificar` → al día (CLI 3.4.0 sobre 0001–0153).
- e2e completo (`npx playwright test`, Chromium + el de WebKit-iPhone de `recorte-fotos`):
  142 pasan, 44 se saltan (capturas y opcionales por variable, y `primer-arranque`, que corre
  aparte), 2 fallaron en esa corrida, ambos con `bd-reloj.sh` corriendo a la vez en el contenedor:
  `ingreso-estados.spec.ts:112` (el teclado escribió antes de que la pregunta escuchara: recibió
  "—") y `jefatura.spec.ts:196` («cada persona tiene su enlace», intermitente ya anotada en
  ESTADO). No toqué esas pruebas; repetidas solas (`--repeat-each=2`, ambos archivos): 26/26
  pasan. No repetí la suite completa porque no ajusté ninguna prueba.
- `npm run e2e:primer-arranque`: 6 pasan, 2 se saltan (como siempre). El ruido
  `[adjuntos] … permission denied for table archivos` es el conocido de otros reportes.
- Capturas (`CAPTURAS_OTRO_SERVICIO=1`): regeneradas tras el último cambio de interfaz (faltantes
  con mayúscula inicial, "Por programar"), 13 × 390/1440 × claro/oscuro, revisadas.

## Decisiones tomadas (por confirmar con Ángel)

1. "Programar" con "Sí": queda "Listo para programar" confirmado; el pendiente sigue abierto hasta
   que el bloque de Quirófano asigne la fecha (cuenta antigüedad y entra a la alerta de 72 h).
2. Si una condición deja de cumplirse: pasa a **condicionado** con ese motivo (automático, queda en
   el historial), nunca se borra; vuelve solo a listo y vuelve a preguntar.
3. Vigencia de laboratorios para programar: **30 días** de fábrica, configurable por servicio.
   Solo cuenta para "Programar" (no cambia el semáforo).
4. Los condicionamientos automáticos también cuentan en "veces condicionado".
5. Otro servicio + "Sí se va a operar": no se pide el motivo ni la actualización diaria; sigue en
   la cama de ese servicio (color propio) hasta "Regresa a Ortopedia".
6. Al responder "Sí" a la pregunta pendiente se cierra "a cargo de otro servicio" (entra al
   protocolo como cualquier quirúrgico).
7. Se quitó "Fuera de la unidad" del embudo de otro servicio (la decisión pide "conserva la suya" o
   la cama nueva).
8. "¿Va a requerir cirugía?" respondida no tiene deshacer propio (se cambia con "Requiere
   protocolo" de siempre). Lo demás (pasa, regresa, condicionar) sí.

## Requiere decisión

- Vigencia de laboratorios (30 días propuesto) y si debe pintar el semáforo en amarillo.
- ¿"Programar" condicionado debe entrar en la alerta de 72 h igual que uno listo?
- ¿Mostrar "Listos para programar" como cifra propia en el tablero del jefe (hoy es el grupo
  "Por programar")?
- ¿Volver a ofrecer "Fuera de la unidad" (p. ej. estudio en otra unidad) como opción aparte?
