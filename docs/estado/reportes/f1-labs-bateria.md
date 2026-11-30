# F1 · Laboratorios por batería y fecha de toma obligatoria

Rama local `f1-labs-bateria`, desde `origin/foundation` (6563a7d). Sin push.

Fusioné `foundation` cuatro veces:

| Fusión | Qué traía | Resultado |
|---|---|---|
| 5205f13 | 0140–0142 | sin conflictos |
| d7962a2 | 0143–0144, metas de movimiento | sin conflictos |
| 5297400 | f1-otro-servicio-programar, 0150–0153 | un conflicto, ver abajo |
| 25a3879 | f1-censo-contraido, sin SQL | sin conflictos |

- **El conflicto (5297400):** en `DEPENDENCIAS_INGRESO.preq` de `flujo-ingreso.ts`. Quedó `["labs", "bateria", "estudios", "val", "vpo", "vpa", "motivoOtro"]`.
- **Funciones:** ninguna migración 0140–0153 redefine funciones de 0145; las de 0152 (`recalcular_estado` y otras) solo se llaman desde 0145.
- **`bd.ts`:** regenerado con la CLI tras cada fusión, quedó idéntico al fusionado.
- **Su e2e:** `otro-servicio-programar.spec.ts` llamaba `fn_capturar_laboratorios` sin fecha. La base ahora lo rechaza en silencio, así que le agregué `p_tomado_en` y que compruebe el error.
- Todas las verificaciones de abajo son posteriores a la última fusión.

El trabajo lo empezó otro escritor, que se detuvo con el e2e de protocolo y el foco a medias; lo retomé, lo terminé y corregí tres pruebas (ver «E2E ajustados»).

Decisión de origen: `docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md`, §2.

## Qué cambió

### 1. Fecha de toma: solo la pone quien captura (base y pantallas)

**Base (`0145_baterias_laboratorio.sql`).** Ninguna función cae ya a `now()` ni al ingreso:

| Función | Antes | Ahora |
|---|---|---|
| `app.fn_capturar_laboratorios` | sin fecha = `now()` | sin fecha = 22023 «Elige la fecha de toma del laboratorio» (hint `fecha_toma`) |
| `app.fn_agregar_laboratorio` | sin fecha = `now()` | igual: 22023 |
| `app.fn_completar_ingreso` con laboratorios | sin fecha = `ingreso_en` | igual: 22023 (sin laboratorios no pide fecha) |
| `app.fn_capturar_bateria` (nueva) | — | `p_tomado_en` obligatorio |

Se conservan las mismas firmas (los grants siguen) y las mismas reglas de fecha: futura (más de 5 min) se rechaza como antes. Toda toma nueva tampoco puede ser de más de 30 días antes del ingreso; es la regla que ya tenían los personalizados, ahora para todas (`app.censo_validar_toma`).

**Pantallas.** Ningún lugar propone fecha:

- **Embudo de ingreso, las 4 vías.**
  - Urgencias, de otro servicio y consulta externa (con protocolo): la pregunta «¿Ya tiene laboratorios?» ahora es «Sí, ¿de cuándo son?» con Hoy · Ayer · Antier · Otra fecha. Siguen las opciones «No, pedirlos» y «Ya se tomaron, sin resultado».
  - Posquirúrgico: Hb posquirúrgica como batería de un renglón.
- **Completar protocolo:** el mismo patrón.
- **Ficha → «Estudios y labs»:** «Capturar laboratorios».
- **Corrección de un laboratorio agregado:** usa la fecha que ya tenía; si se borra, no guarda. Antes el campo arrancaba en «hoy».
- **Hb posquirúrgica y «Actualizar laboratorios»:** siguen siendo pendientes de un toque. Al capturar la batería se cierran solos, como antes.
- **Ningún atajo viene marcado.**

En el resumen del ingreso, el renglón de laboratorios dice el día («Ayer · Hb 12.4 · …»). Sin fecha queda marcado como pendiente y «Ingresar al censo» no manda una batería sin fecha: avisa «Laboratorios: Elige la fecha de la toma.».

### 2. Batería: una pantalla, un solo guardado

`src/componentes/censo/bateria/CapturaBateria.tsx`. Es un componente controlado: lo usan el embudo de ingreso, el de protocolo y la ficha.

- **Arriba, la fecha una sola vez:** Hoy · Ayer · Antier · Otra fecha, de un toque.
  - Los días se calculan en calendario de Mérida, sin horas: `restarDias` y `fechaDeAtajo`.
  - «Otra fecha» abre el selector de día (máximo hoy; mínimo 30 días antes del ingreso).
  - «Agregar hora» es opcional. Sin hora: hoy = el instante de captura; otro día = 08:00, la regla que ya existía (`instanteDeToma`). Se guarda `con_hora = false` y la hora no se muestra.
- **Abajo, los habituales:**
  - Un renglón por laboratorio con `inputmode="decimal"` y `enterkeyhint="next"`.
  - Enter o Siguiente salta al siguiente; en el último, continúa o guarda.
  - Al elegir la fecha, el foco cae en el primer renglón vacío (`data-autofocus` del `EmbudoGuiado`).
  - Las plaquetas se escriben en miles, como antes («= 245,000 plaquetas por µL»).
  - Fuera de corte: nota discreta en rojo bajo el renglón.
  - El riesgo real (glucosa > 200, TSH crítica, Hb posquirúrgica < 8) muestra el `BloqueRiesgo` en el paso, como antes.
- **Los vacíos no se guardan.**
- **«Agregar otro»:** nombre, valor y unidad (texto libre, como los personalizados), con sugerencias de lo usado en el servicio; «Quitar» lo elimina.
- **Un solo «Guardar»:** `app.fn_capturar_bateria`, **una llamada = una transacción**. Recibe `p_fijos` (jsonb) y `p_otros` (jsonb).
  - Idempotente por `p_clave_idempotencia`, obligatoria: repetir devuelve la misma batería con `repetido = true` y no toca nada.
  - Mismos efectos que capturar laboratorios: Hb del censo, cierre de pendientes, avisos de Hb posquirúrgica, recalcular estado.
  - Validación completa antes de escribir: nada a medias.
- **Si falla:**
  - En la ficha, lo capturado y la clave se conservan. El mensaje lleva `(ref.: laboratorios · <8 caracteres de la clave>)` y Reintentar no duplica (probado con corte de red y doble toque).
  - En el embudo de ingreso va con el mismo reintento por pasos de siempre (`hechos`) y su propia clave (`claves.bateria`).
- **Fechas distintas son baterías distintas; un laboratorio suelto es una batería de un renglón.** También `fn_capturar_laboratorios` y `fn_agregar_laboratorio` crean su batería.

**Modelo:**

- Tabla `public.baterias_laboratorio`: inmutable (sin update ni delete; el disparador `impedir_cambios`).
  - RLS activo y forzado; `select` para jefe, personal y quirófano del servicio.
  - `revoke all` a anon, authenticated y service_role; solo `grant select` a authenticated (guarda 16).
  - Auditada.
- Nuevas columnas `laboratorios.bateria_id`, `laboratorios_personalizados.bateria_id` y `adjuntos.bateria_id`:
  - nulas;
  - misma estancia por llave compuesta;
  - parte de la identidad (no se cambian).
- Las funciones internas (`censo_validar_toma`, `censo_contexto_de_toma`, `censo_nueva_bateria`, `censo_capturar_fijos`) no tienen execute para nadie. Las públicas, solo para authenticated. La lista blanca de 999 está actualizada.

### 3. Foto de la hoja ligada a la batería

- **En «Capturar laboratorios»:** «Foto de la hoja · Opcional» → cámara → `RecorteDocumento`. Es el mismo paso: propone la hoja detectada por ser papel.
  - Vista previa en el formulario. Al guardar: primero la batería, luego la foto como PDF de una página sin márgenes (`useFotoComoPdf`, el mismo camino reserva → subida → confirmación).
  - Si la foto falla, la batería ya quedó guardada. El formulario lo dice y ofrece «Reintentar la foto» o «Cerrar sin la foto», con la referencia de la subida.
- **En cada batería ya guardada sin hoja:** «Agregar foto de la hoja», con el mismo flujo.
- **Base:** `app.fn_reservar_hoja_laboratorio(bateria, bytes, páginas)`.
  - Reserva un documento PDF «Hoja de laboratorio» con fecha = día de la toma y la misma cuota de adjuntos.
  - No toca `fn_reservar_adjunto`, para no chocar con otros escritores.
  - `adjunto_json` devuelve `bateria_id`.
- **Dónde se ve:** junto a su batería en «Estudios y labs» (visor: ver, descargar o compartir registrado; el jefe anula). También en la lista general de documentos, como las fotos de VPO/VPA/ECG.

### 4. Vigencia y agrupación en «Estudios y labs»

- **Regla de vigencia:** la que ya está definida. No hay plazo en días en la base, en la configuración ni en los documentos: el valor vigente de cada laboratorio es el último no anulado (`app.censo_labs_vigentes`, el que usa el semáforo). No inventé umbrales. Ver «Requiere decisión».
- **`app.baterias_de(estancia)`** (SECURITY INVOKER) agrupa por batería, la toma más reciente primero. Cada fijo lleva `vigente`. Cada agregado lleva `vigente` si es el último de su nombre.
- **Ficha:** la rejilla de los cinco vigentes no cambió y muestra la fecha de cada valor. Abajo, «Capturar laboratorios» y una lista por toma:
  - encabezado «Hoy · 07:30» / «Antier» / «28 nov», con la antigüedad a la derecha («hace 2 días»);
  - pie con el contexto y quién capturó;
  - lo reemplazado por una toma más reciente, en gris con «Hay uno más reciente»;
  - los agregados se tocan para corregir o anular, como antes;
  - la hoja de laboratorio y su «Agregar foto de la hoja».
- **Lo guardado antes de 0145** (sin batería) se agrupa por su fecha y hora exactas y lleva la nota «capturados antes de las tomas».
- La sección «Otros laboratorios» desaparece: sus renglones ahora viven en su batería.

### 5. Fecha y hora que chocaban en iOS (defecto reportado por Ángel)

**El defecto:** en «Corregir laboratorio» (iPhone plegable, oscuro), la fecha quedaba debajo de la hora y la hora se salía del diálogo por la derecha.

**Causa:** iOS/WebKit da a `<input type="date|time">` un ancho mínimo propio. Dentro de una rejilla no se encoge, y la columna de 7.5rem de la hora no lo contenía.

**Corrección (patrón compartido, no solo ese diálogo):**

- **Regla global en `globals.css`**, sin capa para ganar a la hoja del navegador y a cualquier utilidad. Aplica a todo `input` date/time/datetime-local: `min-width: 0`, `max-width: 100%`, `box-sizing: border-box` y el valor alineado al inicio. Solo en iOS (`@supports (-webkit-touch-callout: none)`), además `appearance: none`; el selector nativo se sigue abriendo.
- **`Campo` (`src/componentes/ui/Campo.tsx`):** la envoltura lleva `min-w-0`, así que el campo se encoge con su columna.
- **`FilaCampos` nuevo:** campos lado a lado que se apilan solos si no caben (`repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr))`). Lo usa «Corregir laboratorio» para Fecha de la toma y Hora.
- **Batería:** la hora opcional tiene ancho fijo de 7.5rem con `min-w-0`, y «Otra fecha» ya era `min-w-0 flex-1`.

**Revisé todos los formularios con fecha u hora.** Ninguno tenía dos de esos campos lado a lado, y todos quedan cubiertos por la regla global:

- `Campo type=date|time` a todo lo ancho: `Pregunta` de Jefatura (rotantes con fecha de fin, acceso hasta, suplencia por fechas, ausencias, alta de personal, turnos, horarios de quirófano) y `Embudo` (pasos de fecha).
- `CampoEmbudo` de salidas (hora y fecha): `min-w-0 flex-1`.

**Prueba:** `e2e/campos-fecha-hora.spec.ts`.

- Corre en WebKit con el perfil de iPhone 13, a 390 px y a 720 px (plegable abierto), en claro y oscuro, con `es-MX` y la zona de Mérida.
- Cubre la batería («Otra fecha» con hora) y «Corregir laboratorio».
- Mide por `getBoundingClientRect` que ningún campo se encima con otro y que todos quedan dentro del panel del diálogo. También revisa que ningún contenedor desborde a lo ancho.
- El WebKit de Playwright en Linux no tiene el ancho mínimo de iOS, así que la prueba lo modela con una hoja inyectada: `min-width: 12rem` con especificidad cero y sin capa. Es más estricta que iOS, porque gana a las utilidades de Tailwind.
- Sin la corrección falla igual que en el teléfono: «campo 3 se sale por la derecha», la hora termina en x = 430 con el panel en 374. Con la corrección pasa.

**Capturas:**

- Antes: `13-…-iphone-390-oscuro-antes.png` y `14-corregir-lab-iphone-390-oscuro-antes.png`. Este es el caso reportado; las otras combinaciones no se capturaron antes porque la prueba se detiene en la primera falla.
- Después: `13-bateria-otra-fecha-*-despues.png` y `14-corregir-lab-*-despues.png`, a 390 y 720, en claro y oscuro.

**La fecha de toma nunca viene sugerida:**

- Al corregir se muestra la que el laboratorio ya tenía.
- Los nuevos entran por la batería, sin atajo marcado.

## Laboratorios habituales: cuáles y de dónde salen

**Hb, TP, plaquetas, glucosa y TSH.** Salen de:

- el protocolo prequirúrgico y el semáforo: Hb, TP y plaquetas siempre; glucosa del diabético; TSH del tiroideo (`faltaDelProtocolo`, `app.semaforo_prequirurgico`);
- la decisión del 30-nov, «Hb, TP, plaquetas, glucosa y TSH son los fijos: siempre presentes».

No hay catálogo ni configuración del jefe para esto: `configuracion_servicio` no tiene lista de laboratorios. `renglonesHabituales()` está en `src/lib/dominio/censo/bateria.ts`.

| Dónde | Renglones |
|---|---|
| Ingreso (con protocolo) | Hb, TP, plaquetas, glucosa; TSH solo si marcó tiroides (como antes) |
| Ingreso posquirúrgico | Hb posquirúrgica |
| Completar protocolo | Hb, TP, plaquetas, glucosa (+ TSH si es tiroideo o falta). Lo que falta va marcado «Falta para el protocolo» |
| Ficha | los cinco |

En todos: «Agregar otro».

## Toques y campos escritos (antes → después)

«⏎» es la tecla Siguiente/Enter del teclado numérico del teléfono. Antes eran el «Siguiente» de cada pantalla del teclado de la app.

| Camino | Antes | Después |
|---|---|---|
| Ingreso con protocolo, capturar Hb, TP, plaquetas y glucosa | Sí, capturarlos · Siguiente ×4 = **5 toques, 4 escritos** | Hoy/Ayer… · ⏎ ×3 · Siguiente = **5 toques, 4 escritos** (fecha incluida) |
| Ídem con TSH (tiroides) | 6 toques, 5 escritos | 6 toques, 5 escritos |
| Ingreso, «No, pedirlos» / «Ya se tomaron» | 1 | 1 (igual) |
| Ingreso posquirúrgico, Hb con valor | Siguiente = **1 toque, 1 escrito** | Hoy · ⏎ = **2 toques, 1 escrito** (+1: la fecha, que ahora es obligatoria) |
| Ingreso posquirúrgico, «Pedir Hb» | 1 | 1 (igual) |
| Completar protocolo, capturar lo que falta (Hb, TP, plaquetas) | Sí, capturarlos · Siguiente ×3 = **4 toques, 3 escritos** | Hoy · ⏎ ×2 · Siguiente = **4 toques, 3 escritos** (igual; el foco cae en el primer faltante) |
| Ficha, capturar laboratorios | no existía para los fijos; un agregado: Agregar laboratorio · Guardar + 3 escritos (fecha prellenada en hoy) | Capturar laboratorios · Hoy · Guardar = 3 + lo escrito |

- El e2e nuevo mide el primer camino (5 toques; 3 escritos porque deja la glucosa vacía) y el de completar protocolo (4 toques).
- Los topes de `e2e/ingreso.spec.ts` (8, 9, 11, 8 y 8) no cambiaron: sus caminos más cortos no capturan laboratorios.

**E2E ajustados (solo lo indispensable):**

- `ingreso-estados.spec.ts`: el paso de teclado ahora es el renglón de la batería.
- `capturas-ingreso.spec.ts`: solo corre con su variable.
- `censo-adjuntos.spec.ts` («laboratorios: los cinco fijos siempre…»): la sección «Otros laboratorios» y su «Agregar laboratorio» ya no existen. Ahora agrega la Troponina I con «Capturar laboratorios» → «Agregar otro» → «Hoy» + hora 00:00. Se conservan las mismas comprobaciones (hora real guardada, corregir, anular con motivo, la fila sigue en la base).
- `labs-bateria.spec.ts`:
  - Antes de teclear tras «Hoy/Ayer», espera a que el primer renglón tenga el foco. Tecleaba antes de que el foco llegara y el texto se perdía: falló 2 de 2 en una corrida y pasó 6 de 6 con la espera.
  - En WebKit espera el destino final del enlace (`/hoy` o `/proteger`) y su carga antes de ir a la ficha. Antes aceptaba `/inicio`, que todavía redirige, y la navegación se interrumpía.

## Laboratorios ya guardados con fecha asumida (auditoría; no se tocó nada)

Lo que la app guardaba antes de 0145:

- **Ingreso (las 4 vías), laboratorios capturados:** no mandaba fecha, y la base ponía `ingreso_en`. Se reconocen por la clave `md5('censo:ingreso:labs:' || estancia_id)::uuid` y por `tomado_en = ingreso_en`. **Fecha asumida, segura.**
- **Hb posquirúrgica en el ingreso y completar protocolo:** no mandaban fecha, y la base ponía `now()`. Se reconocen por `tomado_en = creado_en` (misma transacción). **Fecha asumida, segura.**
- **Ficha, «Agregar laboratorio» (personalizados):** el campo venía prellenado con hoy, pero la persona lo veía y podía cambiarlo. **Ambigua:** no se distingue «lo dejó en hoy porque era hoy» de «no lo cambió». Sin hora, se guardaba la hora de captura, así que tampoco sirve `tomado_en ≈ creado_en`.
- **La semilla:** fechas explícitas.

Consulta para medirlo en staging (solo lectura):

```sql
select count(*) filter (where l.clave_idempotencia = md5('censo:ingreso:labs:' || l.estancia_id::text)::uuid
                          or l.tomado_en = e.ingreso_en) as ingreso_asumida,
       count(*) filter (where l.tomado_en = l.creado_en) as ahora_asumida,
       count(*) as total
  from public.laboratorios l join public.estancias e on e.id = l.estancia_id
 where l.bateria_id is null and l.anulado_en is null;
```

## Verificaciones (resultados exactos)

Todo sobre el árbol final: la fusión de 25a3879 más mis commits. Supabase propio `gd-bateria`, carpeta `sb-bateria` en el scratchpad, puertos 573xx, `SUPABASE_BD_PUERTO=57322`, `E2E_PUERTO=3245`.

| Verificación | Resultado |
|---|---|
| `npm run lint` | 0 errores |
| `npm run tipos` | 0 errores |
| `npm run formato:verificar` | sin cambios |
| `npm run pruebas` (vitest `--maxWorkers=3`) | 56 archivos, **615 pruebas pasan** |
| `npm run build` | OK |
| `npm run verificar` | migraciones en orden, frontera y secretos ✓ |
| `BD_LOCAL=bateria npm run bd:todo` | **45 ✓, 0 ✗** (incluye `145_baterias_laboratorio.sql`, guardas de 999 y la concurrencia) |
| `scripts/bd-reloj.sh` paralelo, 30-nov 07:05, 00:10 y 23:50 (fin de mes) | las tres horas ✓, 0 ✗ |
| `bd.ts` | idéntico a lo que genera la CLI (`supabase gen types`) sobre la base reiniciada |
| `npm run e2e:primer-arranque` (con `SUPABASE_WORKDIR` propio) | 6 pasan, 2 omitidas por diseño |
| E2E completo, `--workers=3`, incluye WebKit (corrida final) | **168 pasan, 47 omitidas, 1 falla** (ver punto 5) |

**Corridas e2e completas anteriores (para que se vea lo que falló y por qué):**

1. Antes de los arreglos: 144 pasan y 2 fallan.
   - `historial-pendientes` «radiografías»: leía el orden antes de que llegara el historial. Ahora espera el orden.
   - `ingreso-estados` «teclado»: tecleaba antes del foco.
2. 145 pasan y 2 fallan, ambas en `acceso-seguridad` (116 y 147). El latido de actividad que manda el último toque llegaba después de envejecer la sesión y la rejuvenecía. Ahora espera a que la red quede quieta; pasó 8 de 8.
3. Tras la fusión de 5297400: 149 pasan y 3 fallan.
   - `campos-fecha-hora`: excedió el tiempo con las 8 combinaciones en una sola prueba. Ahora es una prueba por ancho y tema.
   - `censo-pantallas` «Hoy en el piso…» y `censo-pantallas-2` «el jefe asigna…»: pasan 11 de 11 aisladas. Son de la semilla compartida bajo carga. No toqué esas pruebas ni su código; si se repiten, investigar.
4. Tras esos ajustes: **155 pasan, 46 omitidas, 0 fallan.** Las omitidas son las de capturas, que corren con su variable, y las del primer arranque, que tienen su propio comando.
5. **Final, tras la fusión de 25a3879: 168 pasan, 47 omitidas, 1 falla.**
   - La que falla es `censo-pantallas-2.spec.ts:199` «valoraciones: 'Apto con recomendación'…». Excedió el tiempo esperando que el botón «Más» de la ficha quedara quieto (`stable`) mientras corría `censo-contraido.spec.ts`, el archivo nuevo de esa fusión, que tardó 6.3 min.
   - Aislada pasa 3 de 3.
   - No es código de esta rama y no ajusté la prueba, así que no repetí la suite.
   - Todas las de laboratorios, batería, fecha y hora, protocolo e ingreso pasan.

**Capturas** (`docs/capturas/f1-labs-bateria/`), con `CAPTURAS_BATERIA=1`; las revisé todas:

- 390 y 1440 en claro y oscuro: ingreso, ficha y tomas.
- iPhone WebKit en claro y oscuro.
- Fecha y hora antes y después, a 390 y 720.

**No corrí:**

- `npm run supabase:probar` (la suite SQL contra el Supabase local), porque corre lo mismo que `bd:todo`.
- El `humo` contra staging.
- Nada en un iPhone real: el ancho mínimo de iOS está modelado, no medido en el aparato.

## Requiere decisión

1. **Laboratorios viejos con fecha asumida:** ¿marcarlos «fecha no confirmada»?
   - Propuesta: columna `fecha_confirmada boolean` (false solo en los dos casos seguros de arriba). La ficha los mostraría con «fecha no confirmada» y un toque para confirmar o corregir la fecha, que dejaría rastro en la bitácora.
   - Los personalizados ambiguos quedarían como están.
   - No lo construí.
2. **Vigencia por días:** no existe ningún plazo definido para los labs prequirúrgicos ni para la TSH. Hoy, vigente = el último valor. ¿Quiere Ángel un plazo (p. ej. «labs prequirúrgicos vigentes N días antes de la cirugía», «TSH de los últimos N meses»)? Afecta el semáforo y el «Programar cirugía» automático (§3 de la misma decisión, que habla de «laboratorios vigentes»).
3. **Foto de la hoja en el embudo de ingreso:** no la puse. La batería del ingreso se guarda al final, con «Ingresar al censo», y el borrador no guarda fotos. Se agrega después desde la ficha («Agregar foto de la hoja», 1 toque + cámara + Usar así). ¿Hace falta dentro del embudo?
4. **Hb posquirúrgica sube un toque** (1 → 2) por la fecha obligatoria. Alternativa: poner los atajos de fecha en la pregunta anterior («¿Fue cirugía mayor?»), como hice en «¿Ya tiene laboratorios?», aunque mezclaría dos preguntas.
5. **Mínimo de fecha 30 días antes del ingreso para toda toma:** antes solo aplicaba a los personalizados. ¿Correcto para los fijos (laboratorios traídos de otra unidad)?
6. **«Hoy» sin hora** guarda la hora de captura como convención (`con_hora = false`, no se muestra). Para la vigencia por días bastaría el día; si se quisiera exactitud de horas, la hora tendría que ser obligatoria.
7. **Hoja de laboratorio también en la lista general de documentos:** como las fotos de VPO/VPA. ¿Se oculta ahí y queda solo junto a su batería?
8. **Fecha y hora en el iPhone plegable:** la corrección está probada en WebKit con el ancho mínimo de iOS modelado; falta confirmarla en el aparato de Ángel («Corregir laboratorio» en oscuro).
9. **Pruebas que fallaron una vez con carga y pasan aisladas** (`censo-pantallas` 36, `censo-pantallas-2` 89 y 199): no las toqué. La 199 espera que «Más» de la ficha quede quieto y coincidió con `censo-contraido`, recién integrado; vigilar en CI.
