# F1 · La antigüedad no se puede falsear; anular en vez de borrar; alerta de pendientes antiguos

Rama local `f1-antiguedad-alerta`, creada desde `origin/foundation` en 462d077. Al final fusioné `foundation` hasta 6563a7d; solo traía un documento de decisiones y no hubo conflictos. No hice push.

Decisión que manda: `docs/decisiones/2026-11-30-historial-de-pendientes.md`, sección «La antigüedad no se puede falsear; alerta de 72 horas».

Migraciones nuevas (después de 0139, la última de staging):

- `0140_pendiente_anulado_tipo.sql`: solo el valor de enum `decision_pendiente = 'anulado'`.
- `0141_antiguedad_sin_falseo.sql`: nacimiento, reaperturas, anulación y migración de datos.
- `0142_pendientes_antiguos_lectura.sql`: umbral configurable, lectura de pendientes antiguos y lecturas con el nacimiento.

## 1. El nacimiento lo pone solo la base

`creado_en` sigue siendo cuándo se insertó el registro. La antigüedad ahora se lee de tres columnas nuevas de `public.pendientes`:

| Columna | Qué es |
|---|---|
| `nacio_en` | Nacimiento del pendiente. Mide «hace 3 días», «tardó» y la alerta. |
| `nacio_de` | El pendiente original cuyo nacimiento heredó. Es el rastro; nulo si el nacimiento es propio. |
| `proceso_desde` | Nacimiento del primer eslabón de su cadena («en proceso desde»). |

Las pone un disparador antes de insertar (`app.pendiente_nacimiento`), que **ignora lo que llegue**. Después nadie las cambia, ni el dueño: no están entre las columnas libres de `app.censo_fila_fija`. Además:

- `check (nacio_en <= creado_en and proceso_desde <= nacio_en)`;
- `check (nacio_de is not null or nacio_en = creado_en)`: un nacimiento heredado siempre dice de quién.

Reglas del disparador:

1. **Reapertura** (`anterior_id` del mismo tipo: deshacer, valoración anulada, ingreso restituido): hereda `nacio_en`, `nacio_de` (el original, no el eslabón anterior) y `proceso_desde`.
2. **Eslabón de una cadena** (`anterior_id` de otro tipo, p. ej. «¿ya se tomaron?» tras pedir labs): nacimiento propio y `proceso_desde` = el del primer eslabón.
3. **Volver a pedir lo que se cerró hace menos de 10 minutos** (el plazo de deshacer): hereda el nacimiento del cerrado. Aplica a lo manual y compara la descripción en «Otro» y «Lab especial».
4. Lo demás: nacimiento propio.

**Qué nacimiento manda en los encadenados** (propuesta del orquestador, aceptada): cada eslabón tiene el suyo, y la alerta usa ese. La ficha y la vista del jefe dicen además «en proceso desde hace 3 días» (el del primero) cuando difieren en más de un minuto.

«Deshacer» sigue abriendo otro registro encadenado (0070), porque el modelo exige que lo cerrado no se reabra. Lo que cambia es que ese registro hereda el nacimiento de forma inalterable y trazable. En la interfaz se ve el mismo pendiente con su fecha original. Un reabierto ya no se marca «Encadenado».

## 2. Vías por las que se podía reiniciar la antigüedad, y cómo quedó cada una

Todas se cerraron en la base y tienen prueba adversaria en `supabase/tests/141_antiguedad_sin_falseo.sql`: un residente autenticado lo intenta por cada vía.

| # | Vía | Antes | Ahora | Prueba |
|---|---|---|---|---|
| 1 | Deshacer un «hecho» | Pendiente nuevo, contador en cero | Hereda el nacimiento. Probado tres veces seguidas; `nacio_de` apunta al original | §2 |
| 2 | Resolver y volver a pedir | Contador en cero | Dentro de 10 min hereda (sin distinguir mayúsculas ni espacios). Después nace de nuevo, pero el cierre anterior queda en el historial con quién y cuándo | §3 |
| 3 | Encadenados (labs → «¿ya se tomaron?») | Sin «en proceso desde» | Cada eslabón tiene su nacimiento y conserva `proceso_desde`. Deshacer el eslabón conserva el suyo | §4 |
| 3b | Deshacer los labs con el «¿ya se tomaron?» deshecho y reabierto | **El eslabón reabierto se quedaba abierto, huérfano** | `fn_deshacer_pendiente` también cancela el eslabón reabierto (lo detecta por `nacio_de`) | §4 |
| 4 | «Después» de un embudo sobre uno abierto | Devolvía el mismo | Igual: devuelve el mismo con su nacimiento. Si se había cerrado hace menos de 10 min, hereda | §3 |
| 5 | **Capturar la valoración y anularla** | **`fn_anular_valoracion` abría un VPO/VPA NUEVO: contador en cero.** Hueco real, no estaba en la lista | Reabre el mismo (`origen` cadena, `anterior_id` = el que cerró la captura) con su nacimiento | §5 |
| 6 | **Anular el ingreso y restituirlo** (jefe) | **Los pendientes cancelados («Ingreso anulado») no volvían; quien los volviera a pedir los tendría en cero** | `fn_restituir_estancia` los reabre con su nacimiento | §10 |
| 7 | Anular y volver a dar de alta el mismo tipo | No existía anular | Dentro de 10 min hereda. Después el jefe ve el anulado («Anulados» en la ficha: motivo y quién) junto al nuevo | §8 |
| 8 | Tareas del jefe | El residente podía resolverla y recrearla | No la anula (42501). Si la resuelve y la recrea, hereda | §6, §7 |
| 9 | Escribir directo en la tabla o falsificar el nacimiento | `authenticated` no tiene INSERT ni UPDATE | Igual. Además un insert que trae `nacio_en`/`nacio_de`/`proceso_desde` se ignora, y ni el dueño los cambia | §0, §1 |
| 10 | Reasignaciones (tratante, cama) | No tocan pendientes | Sin cambios: no son vía | — |
| 11 | Pendientes de regla (protocolo, Rx de control, diagnóstico) | `regla_clave` única por estancia: nunca renacen | Sin cambios: no son vía | — |
| 12 | «No aplica» y volver a pedir | Contador en cero | Igual que la vía 2: hereda dentro de 10 min; después queda «No aplica · quién · fecha» en el historial | §3 (misma regla) |
| 13 | Egresar y reingresar | Otra estancia, otros pendientes | Sin cambios: es otro internamiento (ver «Requiere decisión») | — |

**Migración de datos.** Los pendientes reabiertos por «Deshacer» antes de 0141 tenían el nacimiento reiniciado. Se reconstruyeron desde su propia cadena (`anterior_id`, que 0070 siempre llenó), no desde la auditoría, y sin tocar `creado_en`:

- `nacio_en` = el del original;
- `nacio_de` = el original;
- `proceso_desde` = el primer eslabón.

Esa corrección **sí queda en la auditoría**. El relleno trivial (`nacio_en` = `creado_en` en todas las filas) se hizo con el disparador de auditoría apagado, porque no es un cambio de nadie.

Lo comprobé en una base aparte: apliqué hasta 0139, creé un deshacer doble sobre un pendiente de hace 4 días y un «¿ya se tomaron?» deshecho, y después apliqué 0140–0142. Los tres reabiertos quedaron con el nacimiento del original y hay 3 entradas en la auditoría.

**No reconstruí** los casos anteriores de «resolver y volver a pedir dentro de 10 minutos». Sería una inferencia, no un dato: no hay cadena que lo pruebe. Esas filas quedan como estaban.

## 3. Anular en vez de borrar

`app.fn_anular_pendiente(pendiente, motivo, detalle)`:

- **Motivo obligatorio:** `repetido` («Repetido»), `paciente_equivocado`, `no_se_pidio` («No se pidió») u `otro` con texto de 1 a 120 caracteres.
- **Qué guarda:** estado `cancelado`, decisión `anulado`, el motivo en `cierre_nota` y la clave en `datos.anulado`, y quién y cuándo en `cerrado_por` / `cerrado_en`.
- **Auditoría:** entra sola (disparador de `pendientes`), con la persona declarada. La prueba lo verifica.
- **Quién puede:**
  - quien lo agregó, durante sus primeros 10 minutos (desde `creado_en`, y solo si su nacimiento es propio);
  - después, solo el jefe: titular o suplente vigente (`app.es_jefe()`);
  - los que nacen solos (`app.pendiente_nace_solo`) no los anula el personal: origen de regla o de cadena, y los tipos de protocolo, Rx de control, Hb posquirúrgica, código y complemento diagnóstico, «preguntar…», a cargo de otro servicio y envío a tercer nivel;
  - «A cargo de otro servicio» y «Envío a tercer nivel» no se anulan: tienen su propia operación.
- **Otros casos:** repetirlo devuelve el mismo; anular algo ya cerrado de otra forma es error.

Un anulado:

- no cuenta en Hoy en el piso, en el protocolo, en el semáforo ni en «Otros pendientes completados»;
- en `app.historial_pendientes` sale aparte (`anulados`) **solo para el jefe**.

**Interfaz.**

- **Personal:** el renglón abierto que agregó a mano lleva un `⋯` discreto mientras dure su plazo. Abre una hoja con «Nació», «Lo pidió» y el botón **«Anular pendiente · quedan 8 minutos»**, el mismo texto y la misma mecánica que «Anular ingreso». Pasado el plazo, el `⋯` desaparece.
- **Jefe:** el `⋯` sale en todo lo agregado a mano, sin plazo.
- **Motivo:** se elige de una lista de un toque. «Otro» pide el texto.
- **Aviso:** «Pendiente anulado», con «Deshacer», que reabre el mismo con su nacimiento.
- **Ficha del jefe:** el renglón «Anulados · N» abre la lista apagada «Anulado 30 nov · motivo · quién». El detalle muestra Nació, Lo pidió, Lo anuló y Motivo.
- **Toques:** `⋯`, Anular y motivo = 3 (4 con «Otro»).

## 4. Alerta de pendientes antiguos

**Umbral.**

- Vive en `banderas.censo.alerta_pendiente_horas`, la configuración versionada del servicio. De fábrica son 72 h.
- `app.fn_configurar_alerta_pendientes(horas)`: solo el jefe, de 12 h a 30 días.
- **Configuración › Servicio › «Pendientes antiguos»:** se elige en un toque entre «Más de 24 h», «48 h», «72 h (de fábrica)», «4 días» y «7 días», con aviso y Deshacer como el resto de esa pantalla.

**Una sola regla.** `pasaDelUmbral(nacio, umbralHoras, ahora)` en `src/lib/dominio/censo/antiguedad.ts`: estrictamente más de N horas desde el nacimiento. La usan la tarjeta, la vista completa, la ficha y Hoy en el piso. Tiene pruebas para:

- el borde de 72 h justas;
- umbral inválido o en cero;
- reloj desfasado;
- cruce de medianoche y fin de mes.

La base no decide la alerta: entrega las fechas y el umbral.

**`app.pendientes_antiguos()`**, la única lectura nueva:

- `security invoker`: deciden la RLS de pendientes, estancias, pacientes y personal;
- lanza 42501 si quien llama no es el jefe (`app.es_jefe()`). Residente, médico y quirófano fracasan, y el jefe de otro servicio no ve nada;
- `grant execute` solo a `authenticated`, revocado a `public`; la lista blanca de 999 está actualizada;
- **qué devuelve:** todos los abiertos del servicio en estancias activas, del más viejo al más nuevo, con cama, paciente, tipo y grupo, quién lo creó, nacimiento y proceso;
- **qué deja fuera:** «A cargo de otro servicio», que es un estado del paciente con su actualización diaria, no un trabajo por hacer.

**Tablero del jefe (`/jefatura`), tarjeta «Pendientes más antiguos».**

- **Dónde va:** en la columna del centro, bajo «Entrega de guardia», en el lugar de «Cirugías de hoy», que sigue oculta. Ocupación y graves siguen siendo el protagonista y la retícula de la maqueta no cambia.
- **Qué muestra:** los 5 más viejos y el conteo «2 con más de 72 h», en naranja si hay alguno.
- **Cada renglón:** cama, pendiente, «paciente · Lo pidió …» y «hace 4 días» en negritas naranja si pasa del umbral. Abre la ficha **en ese pendiente**: `/censo?paciente=…&pendiente=…`, con desplazamiento y foco en el renglón.
- **«Ver todos»:** lleva a `/jefatura/pendientes`, la vista completa. Es parte de Inicio en la navegación y tiene filtro por tipo con enlaces (sin estado en el navegador).
- **Teléfono:** un renglón más en «Del servicio», «Pendientes más antiguos · 2 con más de 72 h · el más viejo hace 4 días», que lleva a la vista completa.

**Color:**

- en el tablero, el tono de atención del sistema (`text-naranja-texto`, con sus 4+4 temas); el rojo queda para graves y riesgo;
- en la ficha y en Hoy en el piso, solo negritas con ese mismo tono;
- nada se anima ni parpadea y no hay insignias.

**Contador de avisos (engrane): no la agregué.** El engrane cuenta avisos de **acceso** y vive en Configuración. Meter ahí una alerta clínica mezclaría dos cosas y sumaría ruido a un número que hoy significa «alguien no puede entrar». La alerta ya está en el inicio del jefe, la tarjeta y el renglón del teléfono, con su conteo propio.

**Médicos y residentes** no ven la vista de servicio: la base responde 42501 y el proxy los manda a la entrada desde `/jefatura/*`. Sí ven el resaltado en la ficha y en Hoy en el piso.

**Sin cambios:** el posquirúrgico sigue sin Rx de la lesión, y «Hoy en el piso» sigue mostrando solo lo pendiente.

## 5. Otros cambios pequeños

- `FilaLista` acepta `extremo`, un botón a la derecha **fuera** del botón de la fila (no anidado), e `id`.
- **El aviso del piso ya no se pierde al cerrarse el diálogo.** Antes se pintaba dentro del `<dialog>` aunque este se estuviera cerrando, o aunque se desmontara con los datos nuevos, y no se veía. Ahora:
  - ignora los diálogos que ya se están cerrando;
  - pasa a la página si su diálogo se cierra;
  - acepta `enPagina` para los avisos que se dan al cerrar una hoja.
- `139_rx_control_y_antiguedad.sql`: desempate estable al ordenar filas con el mismo `creado_en`, que en una transacción es el mismo `now()`. Falló una vez en una corrida local por empate y desde entonces pasó en todas.
- **«En ese pendiente» en el teléfono.** La ficha puede estar montada dos veces (inspector y hoja), y la hoja enfoca su «Volver» al abrir. El foco va al renglón visible y se reintenta hasta 6 s; si la persona toca o teclea antes, deja de insistir.
- **Pruebas inestables que ajusté porque fallaron en mis corridas** (las dos actuaban antes de que el cliente hidratara):
  - `tema-usuario.spec.ts`: lee el color con sondeo;
  - `navegacion-bloques.spec.ts:50`: repite el atajo, que es idempotente.

## Herramientas de sistema

Ninguna nueva. Las E2E usan `psql`, como las anteriores, y `bd-reloj.sh` usa PostgreSQL 16 con libfaketime; todo ya está en el CI.

## Verificaciones (resultados exactos)

Supabase local propio:

- proyecto `gd-antig`, API 58421, base 58422;
- carpeta de trabajo en el scratchpad, con enlaces a `supabase/migrations`, `seed` y `local`;
- app en `E2E_PUERTO=3291`;
- Postgres simple propio en el puerto 5433.

| Verificación | Resultado |
|---|---|
| `npm run lint` | sin errores ni avisos |
| `npm run tipos` | sin errores |
| `npm run pruebas -- --maxWorkers=3` | 53 archivos, **583 pruebas pasan**. Nuevas: `pasaDelUmbral` (borde de 72 h, umbral inválido, reloj desfasado, medianoche y fin de mes), `antiguos.test.ts`, anulado en el historial y vista de Inicio para `/jefatura/pendientes` |
| `npm run build` | compila |
| `npm run verificar` | migraciones en orden (solo avisos de huecos de numeración, como siempre) · frontera limpia · sin secretos |
| `npm run formato:verificar` | todos con formato |
| `BD_LOCAL=antig npm run bd:todo` (PGPORT=5433) | **42 ✓, 0 ✗** (incluye 141, 136 ajustada, 139 ajustada y 999 con la lista blanca nueva). En una corrida intermedia falló `139_rx_control_y_antiguedad.sql` por un empate de orden; la ajusté y la base completa pasó otras 4 veces sin fallas |
| `scripts/bd-reloj.sh "07:05" "00:10" "2026-11-30 23:50"` (en paralelo) | **las 3 horas ✓, 129 ✓ y 0 ✗**, incluidas `141_antiguedad_sin_falseo.sql` y `999` |
| `supabase:probar` (mi Supabase, base recién reiniciada) | **42 ✓, 0 ✗**. Sobre la base que deja `e2e:primer-arranque` (con una cuenta ligada) fallan 002, 050 y 091, que asumen una base limpia; pasa igual sin mis cambios |
| `src/tipos/bd.ts` | regenerado con la CLI; idéntico a lo que genera la base |
| Migración de datos (base aparte, hasta 0139 → deshacer doble y eslabón → 0140–0142) | 3 reabiertos con el nacimiento del original; 3 entradas de auditoría |
| `e2e/antiguedad-alerta.spec.ts` | 5/5 (más la de capturas); con `--repeat-each=4 --workers=3`, **20/20** |
| Suite E2E completa (`--workers=3`, incluye WebKit-iPhone) | **139 pasan, 0 fallan, 40 omitidas** (7.3 min; incluye `recorte-fotos` «iPhone (WebKit, 390 px)»). Corridas anteriores:<br>1) 138 ✓ y 1 ✘ en `tema-usuario.spec.ts` (leía el color de un elemento que la hidratación sacaba del documento): ahora lee con sondeo; esa prueba sola, 20/20.<br>2) Tras el arreglo del foco en el teléfono: 138 ✓ y 1 ✘ en `navegacion-bloques.spec.ts:50`, la inestable conocida (atajo antes del escuchador): ahora repite el atajo hasta ver la ruta; sola, 18/18.<br>Después de cada ajuste corrí la suite completa otra vez; la última es la de arriba |
| `npm run e2e:primer-arranque` | **6 pasan, 2 omitidas**, como siempre (`SUPABASE_WORKDIR` propio) |

## Capturas (`docs/capturas/f1-antiguedad-alerta/`, revisadas)

Se toman con `CAPTURAS_ANTIGUEDAD=1`. Tema Actual y Verde, claro y oscuro, a 1440 y 390:

- `01-tablero-*` y `01b-tablero-tarjeta-*`: la tarjeta en la columna del centro, «2 con más de 72 h» en naranja y los renglones viejos en negritas naranja. En el teléfono es un renglón más bajo «Pendientes del piso».
- `02-vista-completa-*`: filtro por tipo y renglones del más viejo al más nuevo.
- `03-ficha-mas-de-72h-*`: la ficha abierta en ese pendiente, con foco y «hace 4 días» en negritas naranja.
- `04-ficha-anulados-*` y `05-anulado-detalle-*`: «Anulado 28 nov · Repetido · Residente…» apagado; el detalle con Nació, Lo pidió, Lo anuló y Motivo.
- `06-hoy-antiguedad-1440-{claro,oscuro}-actual`: «hace 4 días» resaltado en Hoy en el piso; lo reciente queda en gris.

## Requiere decisión

1. **El jefe puede anular lo que nace solo (protocolo, Rx de control…) desde la base, pero la ficha no se lo ofrece.** Lo hice para no llenar el protocolo de `⋯`; para eso están «No aplica» y «Sin protocolo». ¿Lo quieres también en la ficha?
2. **«No aplica» no tiene plazo ni restricción.** Lo tiene cualquiera con captura, desde los embudos. Pasados 10 minutos, «No aplica» y volver a pedirlo reinicia el contador, aunque deja «No aplica · quién · fecha» en el historial. ¿Le ponemos las reglas de anular (quien lo pidió en 10 min; después solo el jefe), o basta el rastro?
3. **Plazo de «volver a pedir» = 10 minutos**, el mismo de deshacer. ¿Lo hacemos más largo? Una guardia o 24 h cerraría también el reinicio deliberado de «resolver y volver a pedir», a costa de que un pendiente nuevo legítimo del mismo tipo herede una fecha vieja.
4. **Hb posquirúrgica y Rx de control pedidas a mano** (lista rápida de la ficha) cuentan como «nacen solos»: el residente que las agregó por error no las anula, solo el jefe. ¿Correcto?
5. **Bug previo, no corregido (fuera de alcance):** tras «Sin protocolo prequirúrgico», volver a «Requiere protocolo» no recrea los renglones. Choca con la `regla_clave` única y el protocolo queda vacío. No es vía de falseo; lo anoto para otra rama.
6. **Reingreso:** una nueva estancia del mismo paciente empieza sus pendientes de cero. ¿Debe heredar los que quedaron abiertos al egreso (p. ej. una interconsulta)?
7. **«Volver» de la vista completa:** la página tiene «‹ Inicio» además del «Inicio» de la barra superior. ¿Lo quitamos en escritorio?
