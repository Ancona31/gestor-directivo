# Q1P · Pantallas de configuración del quirófano (11 dic 2026)

Rama local `q1p-pantallas-configuracion` (sin push), desde `origin/quirofano` (`402c56c`). **Sin
migraciones.** Alcance: plan técnico §7.2 (Q1P) y §4; maquetas `quirofano-colegiada.html`
(Configuración › Salas y turnos y Servicios) y `quirofano-dia-y-hojas.html` (Festivos);
`quirofano-colegiada.md` §3 y §6.6, `quirofano-dia.md` §6; origen `colegiada.md` §13, 14, 17, 18 y
`dia-de-quirofano.md` §5. Usa tal cual las funciones, lecturas y acciones de Q1 y Q1F.

## Qué se construyó

- **Rutas** (una por pestaña): `/quirofano/configuracion` (Salas y turnos),
  `/quirofano/configuracion/servicios` (`?primera=1` tras estrenar) y
  `/quirofano/configuracion/festivos` (`?anio=`). Pestañas arriba: Salas y turnos · Servicios ·
  Festivos · **Vigencias** (atenuada, «pronto»: Q2B la enciende con `lista: true` en
  `_configuracion/secciones.ts` y crea `configuracion/vigencias/page.tsx`).
- **Entrada**: solo sesión de jefatura (jefe o suplente); los demás son regresados a «Mi servicio».
  Configura el del servicio anfitrión; el jefe de otro servicio ve un aviso en llano. Navegación:
  destino «Configuración» del bloque Quirófano (barra lateral y pestaña del teléfono), filtrado por
  `destinosDe(…, esJefe)` en `bloques.ts`.
- **Estreno**: si el quirófano no existe, la primera visita llama `estrenarQuirofanoAccion` (lo
  dice: «Estrenando el quirófano de tu hospital…») y lleva a elegir los servicios.
- **Salas y turnos**: turnos del hospital en un renglón con «Cambiar» (inicio y fin de los tres;
  preparación con 0 y el aviso «No se recomienda dejarlo en 0»); lista angosta + editor ancho
  (container query: con menos de 700 px de contenido, lista o sala con «‹ Salas»); lo primero
  «¿Esta sala es fija de un solo servicio?» (Sí → buscador del servicio, confirmación si ya tenía
  varios valores, «Ofrecer los huecos libres» apagado de fábrica; No → «Todos (colegiada)» o
  «Solo estos» con buscador y chips); turnos que opera + «Sábado y domingo»; semana tipo 7 × 3 en
  `Desplazable` (columna de turnos fija, ancho seguro 88 px) con menú por casilla limitado a los
  permitidos; «Toda la semana igual» (con deshacer); excepciones por fecha (alta y quitar; avisa
  cuántas cirugías ya hay en el tramo); quitar de la lista con aviso «Sus N casillas pasaron a
  «Colegiada»» y **Deshacer** (lista, casillas y excepciones); renombrar (repetido: error en
  línea); quitar sala (sin cirugías: confirmación; con cirugías futuras: «tiene N cirugías
  programadas; muévelas o cancélalas primero»).
- **Servicios**: dos grupos en casillas compactas (en angosto, abreviatura arriba y nombre abajo,
  dos columnas). Primera vez: casillas marcadas, el dueño bloqueado, «Agregar otro» con
  abreviatura sugerida y error si se repite, «Listo». Después: editor a un lado (hoja en angosto)
  con nombre, abreviatura única, paleta de 12, Opera / Solo asiste, lo que tiene (personas,
  salas, cirugías) y Quitar (con deshacer; con dependencias, alerta con el «porqué» de la base;
  el dueño y los que usan la plataforma, no). «Disponibles para agregar» con lo desmarcado.
- **Festivos**: aviso «Un festivo no bloquea programar», año (este y el siguiente), los del Seguro
  con fecha y regla y su interruptor (quitar / volver a fábrica), la jornada electoral sembrada
  entre ellos, «Agregados por el jefe» con su interruptor y «Agregar festivo».
- **En vivo**: `useEnVivoQuirofano` (canal `quirofano:<unidad>`, ráfaga 400 ms, respeta el momento
  seguro, sondeo de 30 s sin canal): Salas y Servicios vuelven a leer la configuración; Festivos
  hace `router.refresh()`.
- Dominio puro `src/lib/dominio/quirofano/pantalla-configuracion.ts` (+ 12 pruebas).

## Verificación

| Comando | Resultado |
|---|---|
| `npm run lint` · `tipos` · `formato:verificar` | sin errores |
| `npm run pruebas` (`--maxWorkers=3`) | 187 archivos, 1 994 pruebas en verde (tras corregir un `.catch` mudo que marcó la guarda) |
| `BASE_REF=origin/develop npm run verificar` | en verde |
| `npm run build` | compila |
| `BD_LOCAL=gestor_q1p npm run bd:todo` | en verde (no hay SQL nuevo) |
| `e2e/quirofano-configuracion.spec.ts` (stack `argus-q1p`, 55310/55311) | 8 de 8 (+ capturas con `CAPTURAS_Q1P=1`) |
| e2e completa (`npm run e2e -- --trace off`, 773) | 561 pasan, 173 saltadas, 39 fallan: 27 piden WebKit (no está en el contenedor), 2 eran mías y se corrigieron (`navegacion-bloques:208` esperaba las pestañas viejas del bloque Quirófano; una carrera en mi spec), y 10 intermitentes por carga (`acceso-*` ×4, `cerrar-al-recabar` ×5, `defectos-piso:186`, `embudos-cortos:119`, `estados-automaticos:222`, `impresion-fiable:514`, `pase-de-visita:327`) que pasan al repetirlas (y en `origin/quirofano` limpio) |

Colisiones (script de `e2e/apoyo/colisiones.ts`) a 1440, 1280, 820, 390 y 320, claro y oscuro, en
salas, sala abierta, turnos abiertos, servicios y festivos: cero fallas.
Capturas: `docs/capturas/q1p-configuracion/` (salas, sala con menú, lista en teléfono, servicios,
festivos; 1280 y 390, claro y oscuro; primera vez a 1280).

## Decisiones

1. **Sin migración**: la «primera vez» de Servicios es la visita que estrena (`?primera=1`). Si el
   jefe sale sin «Listo», después ve el modo normal (puede quitar y agregar igual).
2. Las ediciones de sala y servicio mandan solo lo que cambia con versión nula (último gana por
   campo) y se bloquean los controles mientras se guarda; turnos sí usan su versión.
3. «Sábado y domingo» es un interruptor de días (no un turno) para que una sala fija pueda no
   operar el fin de semana (`opera_fin_de_semana` de Q1).
4. Una sala fija se presta por excepción a cualquier servicio que opera (Q1, decisión 2).
5. Festivos: año actual y siguiente; el nocturno que cruza la medianoche lo explica su burbuja.

## Encargo pendiente (no tocado; para el jefe / Piso)

`src/app/(personal)/jefatura/servicio/Servicio.tsx` (líneas ~128–167 y la lista «Quirófano»,
~276–296) y `src/lib/dominio/configuracion.ts` (`ConfigQuirofano`, `leerQuirofano`,
`quirofanoParaGuardar`, `errorQuirofano`, ~176–230) siguen editando turnos, tiempo muerto y
«cirugías por turno sin aviso» del servicio. Habría que quitar esa lista (o dejar un renglón que
lleve a `/quirofano/configuracion`), porque turnos y preparación ya son del hospital, y dejar en
`configuracion_servicio.quirofano` solo las vigencias (Q2B).

## Dudas para el orquestador

1. Choques esperables al integrar: `src/lib/navegacion/bloques.ts` (Q2A/Q2B agregarán destinos al
   bloque Quirófano) y `bloques.test.ts`.
2. La prueba de «quitar sala con cirugías» crea `programaciones_quirofano` con las columnas del
   plan si no existe; cuando entre Q2A, el insert de la prueba tal vez necesite sus columnas
   obligatorias.
3. Un jefe de un servicio no anfitrión ve el destino «Configuración» y adentro el aviso; ocultarlo
   pediría leer el anfitrión en el marco (archivo de Piso).
