# r3 · Histórico de laboratorios

**Rama:** `r3-historico-de-laboratorios`, sobre `foundation`.
**Origen:** `docs/especificacion/origen/historico-de-laboratorios.md` (Ángel, 9 dic) y la maqueta
aprobada `docs/especificacion/origen/maquetas/historico-de-laboratorios.html`.

## Lo que se ve

- **Ficha → «Estudios y labs»:** un renglón «Histórico de laboratorios · N tomas» antes de
  «Capturar laboratorios». Los mosaicos de laboratorio ahora se tocan y abren la hoja en ese
  laboratorio. Además de los cinco de siempre aparecen mosaicos de INR, TTPa, creatinina, PCR y
  procalcitonina cuando el paciente tiene dato, en rojo si están fuera del normal.
- **Hoja «Histórico de laboratorios»** (cama · nombre · N tomas desde el día), con
  **Gráfica / Tabla**:
  - **Gráfica:** chips de cada laboratorio con datos (Hb, TP, INR, TTPa, Plaq, Glu, Cr, PCR, PCT,
    TSH y los «otros» por su nombre); periodo **Estancia / 7 días / 72 h**; el último valor
    grande con su ▴▾ respecto al anterior y el rango normal; eje de tiempo real; **banda verde del
    normal** con su leyenda; **cortes del servicio punteados** («Anemia 10», «Anemia severa 8»,
    «No operable 200», los de procalcitonina…); **la cirugía** como única línea de evento.
    Dentro del normal es un círculo azul; fuera, un **triángulo rojo** que apunta hacia donde se
    salió (forma además de color). Un «otro» viejo reconocido va hueco. Al tocar un punto (o con
    ← →): valor, fecha y hora, estado («anemia», «arriba del normal»…), el rango y el valor
    anterior; si vino de un «otro», «Capturado como otro: 2.1 mg/dL, convertido a mg/L».
    Abajo, **«Todas de un vistazo»**: una minigráfica por laboratorio con su último valor; un
    toque la elige.
  - **Tabla:** lo más reciente a la izquierda; primera columna fija con el nombre, la unidad y el
    rango; ↑↓ en rojo para lo fuera del normal; ▴▾ gris para la tendencia; lo anulado tachado con
    «anulado»; lo corregido con «corregido»; la PCR convertida con «convertido». **«Imprimir o
    PDF»** abre la hoja de impresión de siempre: carta horizontal, en blanco y negro, 9 tomas por
    hoja.
  - Si alguna PCR se capturó en la otra unidad, una nota abajo lo dice: «PCR capturada en mg/dL se
    muestra convertida a mg/L (1 mg/dL = 10 mg/L). Lo capturado no cambia.»
- **Tarjeta del pase:** los cinco labs son botones; un toque abre la misma hoja en ese laboratorio
  **sin salir del pase**. Cada uno lleva su ▴▾ gris. De fábrica: **Hb, TP, Plaquetas, Glucosa y
  Creatinina**; el jefe los cambia.
- **Capturar laboratorios (ficha):** debajo de los cinco habituales, «También, si vienen en la
  hoja»: INR, TTPa (s), Creatinina (mg/dL), PCR (en la unidad del servicio) y Procalcitonina
  (ng/mL). Opcionales, sin toques de más: Enter en los habituales no se detiene en ellos. Al
  escribir uno fuera del normal, debajo dice «Arriba del normal · normal 0.8–1.1».
- **Jefatura → Servicio → «Rangos de laboratorio»** (antes de «Quirófano»):
  - el rango normal de cada laboratorio con «De fábrica» o «De fábrica: …»; Hb edita su corte de
    anemia y TSH sus dos cortes;
  - «Cortes del servicio» (los 9: los del censo y los de procalcitonina);
  - «Unidad de la PCR»: mg/L (de fábrica) o mg/dL;
  - «Laboratorios de la tarjeta del pase»: 5 lugares; si el elegido ya estaba en otro lugar, se
    intercambian; «Volver a los de fábrica»;
  - «Restaurar valores de fábrica» (con confirmación).

## Cómo funciona

- **Lógica pura** en `src/lib/dominio/historico-labs.ts` (parámetros, rangos y cortes de fábrica,
  estado dentro/arriba/abajo, tendencia, conversión de la PCR, reconocimiento de «otros» por
  nombre normalizado, armado de series y tabla, escala y dominio del eje), con 20 pruebas en
  `historico-labs.test.ts`.
- **Lectura:** `app.historico_laboratorios(estancia)` trae todo lo capturado del internamiento
  (también lo anulado, para la tabla), los «otros», las cirugías realizadas y la configuración del
  servicio. Se pide al abrir la hoja (`leerHistoricoLabsAccion`) y se vuelve a pedir con el «en
  vivo» del paciente (`useVersionEnVivo`), conservando lo que se ve mientras llega.
- **Configuración del servicio:** `app.config_labs(servicio)` arma rangos, cortes, unidad de la PCR
  y los 5 del pase a partir de `configuracion_servicio` (los cortes del censo siguen donde
  estaban; lo nuevo en `banderas.labs`). Llega a la app con el censo del día (`config_labs`) y por
  el contexto del piso (`usePiso().configLabs`), así ficha, pase y captura usan lo mismo.
- **«Otros» viejos:** si el nombre se reconoce («Proteína C reactiva», «PCR», «Procalcitonina»,
  «Creatinina», «INR», «TTP»…) y es número con la unidad del parámetro (o convertible), van a su
  línea marcados; si no, a la tabla por su nombre. No se reescribe nada. Un «otro» **nuevo** con
  uno de esos nombres se rechaza: «PCR ya tiene su renglón: captúralo en la batería de
  laboratorios». Al **corregir** un «otro» viejo no se le pone esa traba.
- **Impresión:** `GET /api/laboratorios/historico/impreso?estancia=…` →
  `generarHistoricoLabsImpreso` (lee con la sesión, deja la lectura en la bitácora como
  `historico_laboratorios_impreso`) → plantilla `@react-pdf` `historico-labs.tsx`. La hoja de
  impresión (`HojaDeImpresion.tsx`) es la de pendientes de hoy hecha genérica.
- **Qué sigue la elección de los 5:** la tarjeta del pase. Los mosaicos de la ficha siguen siendo
  los cinco de siempre más los nuevos con dato (ahí caben todos). La columna de labs del censo, el
  censo impreso y el censo congelado no cambian. El rojo del pase para Hb, TP, plaquetas, glucosa y
  TSH sigue los cortes de siempre; para los nuevos, su rango normal.

## Base (0710)

Sin tablas nuevas. `supabase/migrations/0710_historico_de_laboratorios.sql`:

1. Columnas nuevas en `laboratorios`: `inr`, `ttpa_seg`, `creatinina`, `pcr`, `pcr_unidad`,
   `procalcitonina`, con sus límites (la PCR según su unidad).
2. `fn_capturar_bateria` acepta las cinco claves nuevas en `p_fijos` y las guarda en **su propio
   renglón** de la batería (`censo_capturar_ampliados`), con la unidad de la PCR del servicio en
   ese momento; ese renglón no cierra pendientes ni mueve el semáforo, y se anula igual que los
   fijos. Rechaza como «otro» nuevo los nombres que ya tienen renglón.
3. Configuración por servicio: `config_labs`, `config_labs_de_sesion`, y para el jefe
   `fn_configurar_rango_lab`, `fn_configurar_corte_lab`, `fn_configurar_unidad_pcr`,
   `fn_configurar_labs_del_pase`, `fn_restaurar_rangos_lab`. Todas `security definer`, toman el
   servicio de la sesión en su primera línea (`labs_exigir_jefe`), con límites por clave.
4. `historico_laboratorios(estancia)`: solo del servicio de la sesión; null si no.
5. `baterias_de` muestra los nuevos (vigencia y unidad de la PCR); el renglón del censo lleva
   `labs_ultimos` (último y anterior de cada parámetro, para el pase y la ficha) y el censo del
   día, `config_labs`.

Revisado y sin cambio: el censo congelado (0680: las fotos viejas no traen `config_labs` y usan
los de fábrica), `app.en_vivo_version()` (los nuevos van en `laboratorios`, que ya avisa), la
semilla de la demo (captura con `fn_capturar_laboratorios`, sin los nuevos) y
`vaciar-pacientes.sql` (no hay tabla nueva; `probar-vaciar.sh` pasa).

Pruebas: `supabase/tests/710_historico_de_laboratorios.sql` (dos unidades: la vecina no ve el
histórico ni su configuración, y sus rangos no tocan a la otra; solo el jefe configura; límites;
la PCR guarda su unidad; los nuevos no cierran pendientes; restaurar; el «otro» reconocido se
rechaza); `145`, `155`, `230`, `630` y `999` al día.

## Capturas

Escenario ficticio: Hb 9.5 → 10.5 → 11.2; glucosa 150 → 190 → 132; creatinina 1.1 → 1.4; PCR 12
y 4.2 mg/L más un «otro» viejo «Proteína C reactiva 2.1 mg/dL»; una toma de TP 19 anulada;
«Ferritina» corregida; la cirugía hace 60 h.

| | |
|---|---|
| Ficha, teléfono ![](../../capturas/r3-historico-de-laboratorios/01-ficha-390.png) | Gráfica de Hb: 9.5 en rojo, banda ≥ 10 ![](../../capturas/r3-historico-de-laboratorios/02-grafica-hb-390.png) |
| PCR: el «otro» reconocido y convertido ![](../../capturas/r3-historico-de-laboratorios/03-grafica-pcr-otro-390.png) | Tabla, teléfono ![](../../capturas/r3-historico-de-laboratorios/04-tabla-390.png) |
| Captura con los renglones nuevos ![](../../capturas/r3-historico-de-laboratorios/06-captura-ampliada-390.png) | Tarjeta del pase (Cr en rojo, ▴▾) ![](../../capturas/r3-historico-de-laboratorios/07-pase-390.png) |
| La hoja abierta desde el pase ![](../../capturas/r3-historico-de-laboratorios/08-pase-historico-390.png) | Teléfono, oscuro ![](../../capturas/r3-historico-de-laboratorios/21-grafica-390-oscuro.png) |
| iPad, claro ![](../../capturas/r3-historico-de-laboratorios/21-grafica-820-claro.png) | iPad, oscuro ![](../../capturas/r3-historico-de-laboratorios/21-grafica-820-oscuro.png) |
| Tabla en iPad, oscuro ![](../../capturas/r3-historico-de-laboratorios/22-tabla-820-oscuro.png) | Tabla, computadora ![](../../capturas/r3-historico-de-laboratorios/04-tabla-1440.png) |
| Jefatura: rangos y cortes ![](../../capturas/r3-historico-de-laboratorios/09-jefatura-rangos-1440.png) | Jefatura: PCR en mg/dL ![](../../capturas/r3-historico-de-laboratorios/10-jefatura-cambiada-1440.png) |
| La hoja impresa (carta horizontal) ![](../../capturas/r3-historico-de-laboratorios/11-impreso-1.png) | Vista previa de impresión ![](../../capturas/r3-historico-de-laboratorios/05-impresion-1440.png) |

## Diferencias con la maqueta

- **TP e INR en chips separados** (la maqueta tenía «TP / INR» juntos): son escalas distintas y
  juntarlas pide dos ejes, que se leen mal.
- **Hemoglobina sin rango por sexo** y **glucosa 100–180** (decisiones de Ángel posteriores a la
  maqueta): la banda de Hb no tiene tope.
- **Sin interruptor de eventos** y solo la cirugía (decisión de Ángel).
- La tarjeta del pase de fábrica lleva **Creatinina en vez de TSH** (decisión de Ángel).
- Los renglones nuevos de la captura van en un segundo grupo «También, si vienen en la hoja»,
  para que Enter en los habituales no se detenga en ellos.
- La cuenta «N tomas» no incluye una toma anulada entera (sigue en la tabla, tachada).

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores ni avisos |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | todo con Prettier |
| `npm run pruebas` | 146 archivos, 1612 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | pasa (frontera, secretos, aislamiento) |
| `npm run build` | compila |
| `BD_LOCAL=gd_r3 npm run bd:todo` | 137 pruebas (SQL y concurrencia), todas pasan |
| `scripts/bd-reloj.sh "07:02" "23:55"` | las dos horas pasan |
| `scripts/probar-vaciar.sh` | pasa |
| `npm run supabase:local` + `scripts/supabase-local.sh reiniciar` + `supabase:probar` | 137 pasan |
| `npm run tipos:bd:verificar` | `src/tipos/bd.ts` al día |
| e2e completo (`--trace off`) | 677: 534 pasan, 140 se saltan por su propia condición, 3 fallan (abajo); tras corregir, las 2 mías pasan |
| e2e nuevo `e2e/historico-de-laboratorios.spec.ts` + `labs-bateria` + `vigencia-listos` | 17 pasan, 3 se saltan (capturas de otras ramas) |

El e2e nuevo cubre, en teléfono (390, táctil) y computadora (1440): el renglón «4 tomas» y la
misma cuenta en la hoja; Hb 9.5 abajo (triángulo) y 10.5 / 11.2 dentro, con la banda, los cortes
y la cirugía; la lectura al tocar; glucosa 150 dentro, 190 arriba y 132 dentro; la PCR con el
«otro» viejo reconocido, convertido y marcado; la tabla con el anulado (TP 19), el corregido
(Ferritina), ↑↓ y las columnas; el PDF (200, `application/pdf`, carta horizontal 792×612) y la
vista previa; el mosaico que abre su laboratorio; la captura de INR, creatinina y procalcitonina en
la batería (guardadas en su renglón) y su mosaico. En el pase: los 5 de fábrica en orden, la
creatinina fuera con ▴, y tocar Hb abre la hoja con la URL del pase intacta y la tarjeta en su
lugar al cerrar. En Jefatura: glucosa hasta 200 (190 deja de ser rojo), PCR en mg/dL (el rango
pasa a < 0.5 y la nota de conversión cambia de sentido), PCR en el lugar 5 (aparece en la tarjeta
y sale la creatinina), «Restaurar valores de fábrica» y «Volver a los de fábrica», y que lo
capturado no cambió.

Fallas de la suite completa:

- `labs-bateria.spec.ts` «ingreso: sin fecha no avanza…» y `vigencia-listos.spec.ts` «adversaria:
  una hoja sin valores…»: **eran de esta rama**. La primera capturaba «Procalcitonina < 0.05» como
  «otro» y la regla nueva lo rechazaba: un resultado que no es número no cabe en el renglón
  numérico, así que ahora la regla solo aplica cuando el valor es un número (en la base y en la
  app). La segunda sembraba «PCR 3» como «otro»; se cambió por «Ferritina». Las dos pasan.
  Además, en el ingreso y en «completar protocolo» (que solo muestran los cinco de siempre) un
  «otro» numérico como «PCR 12» dice que se capture en la ficha, en «Capturar laboratorios».
- `historial-de-censos.spec.ts` «la copia del día no cambia…» (**ajena**): repetida sola 3 veces,
  falla las 3 con «Tomado tarde, el 9 de diciembre a las 0:28»: espera «Tomado (tarde, )?a las»
  y pasada la medianoche de Mérida la copia dice el día. Depende de la hora; esta rama no toca
  el historial de censos.

## Para que el jefe confirme

1. **Creatinina con un solo rango (0.7–1.3), sin separar por sexo.** Separarlo pondría dos bandas
   distintas en el servicio y en mujeres marcaría en rojo valores que el laboratorio quizá no
   marca; lo que avisa de falla renal es que suba entre tomas (la ▴). Lo que se pierde: una mujer
   con 1.1 no sale en rojo.
2. TP e INR van en gráficas separadas (no juntos como en la maqueta).
3. Los extremos del rango cuentan como normales (glucosa 180 está dentro; Hb 10 está dentro).
4. En el pase, el rojo de Hb, TP, plaquetas, glucosa y TSH sigue los cortes del censo de siempre
   (p. ej. TP rojo desde 15 s); el de creatinina, PCR, INR, TTPa y procalcitonina, su rango normal.
5. La elección de los 5 solo cambia la tarjeta del pase. Los mosaicos de la ficha muestran los
   cinco de siempre más los nuevos con dato; la columna del censo y el censo impreso no cambian.
6. «Restaurar valores de fábrica» no toca los 5 del pase; tienen su propio «Volver a los de
   fábrica».
7. Un «otro» nuevo llamado «PCR», «Creatinina», etc. ya no se acepta: se pide en su renglón. Los
   viejos se quedan como están y se grafican si se puede. Un resultado que no es número
   («< 0.05», «negativa») sí se acepta como «otro» y va a la tabla. En el ingreso y el protocolo
   (solo los cinco de siempre) se pide capturarlo en la ficha.
8. Un «otro» viejo de PCR sin unidad va solo a la tabla (no se sabe si era mg/L o mg/dL).
9. La Hb se puede editar en dos lugares (Clínicos y Rangos de laboratorio); los dos cambian el
   mismo corte.
10. La impresión lleva 9 tomas por hoja; si hay más, sigue en la hoja siguiente.
