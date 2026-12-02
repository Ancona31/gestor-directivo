# D0 · Defectos de Piso (mesa del 2 de diciembre)

Rama local `d0-defectos-piso`, desde `origin/foundation` (012ccdb). Sin push ni PR. Alcance: solo los
defectos D1–D13 de `docs/propuestas/mesa/02-piso.md` («Defectos encontrados») y el arreglo visual de
la franja de guardias pendiente de la integración. Sin mejoras nuevas ni rediseños; «Hoy en el piso»
solo D3 y D12 (se rehará con la opción B). Nada de Quirófano. Solo datos ficticios.

## Por defecto

| # | Causa real | Cambio | Prueba |
|---|---|---|---|
| **D1** (alta) | `Ficha.tsx` (`filaAbierta`) y la lista de Hoy mandaban todo pendiente sin embudo a `piso.resolver` → `fn_resolver_pendiente`: «Preguntar alergias / enfermedades crónicas / si toma anticoagulante» se palomeaban sin dato. Además no existía manera de anotar la respuesta después del ingreso: desde 0250 no hay escritura directa en `pacientes`/`estancias` y solo `fn_ingresar_paciente` escribía esos campos. | **Migración 0310** `app.fn_contestar_antecedente(estancia, pregunta, respuesta[])`: guarda la respuesta donde la guarda el ingreso (`pacientes.alergias` y `sin_alergias_conocidas`; `estancias.comorbilidades`; `estancias.anticoagulante` y `anticoagulante_detalle`) y en la misma operación cierra el pendiente abierto como «hecho» con la respuesta de nota (vía `fn_decidir_pendiente`). Con crónicas, el disparador de 0041 crea VPO/VPA/TSH igual que al ingresar; «Otra» alergia deja «Especificar la alergia «otra»» como el ingreso. En la app: `PREGUNTA_DE_PENDIENTE` (dominio); `piso.resolver` abre para esos tipos la hoja `HojaPregunta` con **las mismas opciones del embudo de ingreso** (`OpcionesAntecedente`, componente que ahora usa también `EmbudoIngreso`); «Sin alergias conocidas», «No, ninguna», «No toma» o un anticoagulante se guardan de un toque; varias alergias o crónicas, con «Guardar». Cerrar la hoja sin contestar no cierra nada. Renglón con chevron y etiqueta «Contestar: …» en la ficha y en Hoy. | SQL `310_contestar_antecedentes.sql` (dos unidades; sin respuesta no cierra; reemplaza y corrige; VPO/VPA/TSH; validación; la vecina no ve ni toca; sin sesión nada). Unitaria `OpcionesAntecedente.test.tsx`. E2E `defectos-piso.spec.ts` (ficha: cerrar sin contestar deja el pendiente, «Sin alergias conocidas» de un toque, Apixabán, crónicas con Guardar; Hoy: la palomita abre la hoja). |
| D1 · datos ya cerrados | Los «Preguntar alergias» cerrados con un toque antes de esto dejaron `alergias = {}` y `sin_alergias_conocidas = false`. | **No se tocan por migración.** La ficha ya decía «Alergias sin preguntar» en ese caso; ahora ese texto es un botón que abre la misma hoja y guarda la respuesta (sin pendiente que cerrar). Mientras «Preguntar si toma anticoagulante» siga abierto, la línea dice «anticoagulante sin preguntar» en lugar de «sin anticoagulante». | E2E «cerrada sin respuesta (antes del arreglo)». |
| D2 | `minusculaInicial` de `flujo-salidas.ts` bajaba la primera letra de cualquier texto que no empezara con dos mayúsculas: «S52.5 - …» → «s52.5 - …» (entrega y «Sugerido por su diagnóstico» del egreso). | Respeta también lo que empieza con letra y dígito (clave CIE-10). | Unitarias en `flujo-salidas.test.ts`; E2E (tarjeta «con S52.5 - »). |
| D3 | El título de la lista agregaba « pendientes» a toda etiqueta de grupo, y la de preguntas ya lo traía. | `tituloListaPendientes` no lo repite. | `formato.test.ts`; E2E (título de la lista). |
| D4 | `posicionEnFlujo` mostraba «Pregunta i de total» con el total de los pasos visibles, que crece con las respuestas; «Faltan K» igual. | Sin «Pregunta N de M» ni «Faltan K» en los embudos de Piso (ingreso, completar protocolo, salidas). Queda la barra, y `EmbudoGuiado` **no la deja retroceder al avanzar** (con «Atrás» sí regresa). | `embudo-flujo.test.ts`; E2E (ningún «N de M»/«Faltan» y barra no decreciente en 9 pasos del ingreso). |
| D5 | La barra de `PantallaEmpujada` ponía el título con `inset-x-24` (96 px) fijos; «‹ Censo» mide más. | Barra en tres columnas (regreso · título · acciones): el título se acorta entre los botones y sigue centrado cuando cabe. | E2E (el título empieza después del botón). |
| D6 | Con un médico puesto, el botón «Médico» mostraba el nombre completo («Dr. Ernesto Baeza Novelo»), empujaba la barra y el control de filtros rápidos recortaba sus etiquetas. | El botón muestra el médico por apellido («Dr. Baeza», decisión 10, mismo mapa que la tabla); el nombre completo queda en el título. | E2E 1280 px con nombres largos: ninguna etiqueta recortada. |
| D7 | La entrega no decía la hora de corte hasta la revisión final; si pasaba a media entrega (o el aparato iba atrasado respecto a la base), se enteraba ahí. | `corteDeLaEntrega` (dominio): «Corte 09:00 · quedan 40 min» arriba a la derecha en cada pantalla de quien la cierra; reloj del aparato cada 20 s; lo que diga la base (`vencida`) manda. Si ya pasó (al entrar o en ese momento): aviso «Ya pasó la hora de corte (09:00) · Esta entrega ya no se puede cerrar: puedes recorrerla para leerla» en la primera pantalla (y donde pase), se piden datos frescos y desaparece «Entregar guardia». No cambian las reglas de quién cierra ni el corte. | Unitarias `entrega.test.ts` (incluido «aparato 06:30, base vencida»); E2E con el reloj del navegador fijado 40 min antes y 1 s después del corte. |
| D8 | El paso NSS tenía `ayuda` («10 dígitos. Si trae el verificador, 11.») y la pista del campo decía lo mismo. | Se quita la ayuda; queda la pista en vivo. | E2E («verificador» una vez). |
| D9 | «Sí, ¿de cuándo son?» ya elige la fecha y `CapturaBateria` volvía a pintar los atajos de fecha. Pasa igual en el ingreso (misma pieza). | `CapturaBateria` con `fechaYaElegida`: con la fecha elegida, solo «Tomados el …» y «Cambiar fecha»; con «Otra fecha», el selector de día. Completar protocolo e ingreso. | E2E (`labs-bateria.spec.ts` ajustada y `defectos-piso.spec.ts`). |
| D10 | `PendientesResumen` siempre decía «Se crearán»; en el aterrizaje la lista empujaba las salidas bajo el pliegue. | `yaCreados`: «Quedaron 6 pendientes». Las salidas quedan fijas abajo (sticky) en el aterrizaje. | E2E 390 px: «Quedaron N», «Completar protocolo» e «Ir al censo» en la ventana. |
| D11 (por confirmar) | **No es defecto: es el diseño.** El filtro «Médico» de la barra (como búsqueda, Pend., +7 días y Estado) es estado de la pantalla; en «Mi vista» se guardan los filtros de **columna** (decisión 1 de `c1-censo-correcciones.md`). Reproducido en código: `medico` es `useState` y no entra en `VistaCenso`. | Sin cambiar el diseño: en «Mi vista», si hay filtros de la barra, el aviso fijo termina en «… · los de la barra no se guardan». | E2E 1280 px. |
| D12 | La descripción de la lista usaba `def.filas.length` (renglones) como pacientes. | `cuentaLista`: en listas de pendientes, «28 pendientes de 20 pacientes» (o «N pacientes» si coinciden); las demás listas siguen contando pacientes. | `formato.test.ts`; E2E («3 pendientes de 1 paciente»). |
| D13 (por confirmar) | **Contradicción real en los datos, no solo texto.** «Tiene: Rx» sale de `estancias.estudios_imagen` (lo anotado al ingreso) y «Le falta: radiografía de la lesión» del pendiente `rx_lesion` abierto. Antes del punto 21 marcar «Radiografía» en el ingreso no cerraba `rx_lesion` (0138: «ninguna radiografía se da por hecha»); así quedó la demo y lo ingresado antes, y vuelve a pasar si se deshace el renglón. | Mientras `rx_lesion` siga abierto, la Rx del ingreso no va en «Tiene» y «Le falta» dice «marcar la radiografía de la lesión (la trae del ingreso)». Sin migración: los datos no cambian. | Unitarias y E2E (sin «Tiene: Rx»). |
| Franja | Los círculos se enciman 4 px (`-space-x-1`) y el anillo de 2 px tapaba las iniciales; el ausente (relleno translúcido) dejaba ver el de atrás. | Sin encimarse, con el anillo del color del fondo (`ring-2 ring-superficie`), y el ausente en gris opaco. | `FranjaGuardias.test.tsx`; E2E (ningún círculo se encima). |

## Base de datos (0310)

`supabase/migrations/0310_contestar_antecedentes.sql`: una función `security definer` sin tablas
nuevas. El servicio sale de la sesión en su primera línea (`app.exigir_captura`); la estancia se toma
con `app.censo_tomar_estancia` (filtra por ese servicio y exige que siga internada); el paciente se
alcanza solo por esa estancia y dentro de su unidad; el pendiente se busca por estancia **y**
servicio. Respuesta acotada (≤ 12, ≤ 60 caracteres, sin control); crónicas del catálogo del ingreso;
anticoagulante, uno. Sin escrituras directas ni delete. `revoke` a public/anon, `grant` a
authenticated; en la lista blanca de `999_guardas_globales.sql`. `src/tipos/bd.ts` regenerado con la
CLI 3.4.0 contra el stack propio (solo agrega esta función).

## Decisiones (sin preguntar)

1. **La base no prohíbe palomear una pregunta.** `fn_resolver_pendiente` sigue aceptando «hecho» en
   «Preguntar …»: el egreso con «Todos resueltos» y flujos existentes la usan. La regla «sin
   respuesta no se cierra» se cumple porque la app ya no ofrece otro camino que la hoja.
2. **Contestar reemplaza** lo anotado (no suma): sirve para corregir. Sin «Deshacer» en el aviso
   («Anotado · Sin alergias conocidas · paciente»): deshacer un dato clínico ya escrito no es el
   patrón de un toque de los pendientes.
3. **Datos cerrados sin respuesta**: no se tocan. Alergias: la ficha los distingue (`{}` y
   `sin_alergias_conocidas = false`) y se contestan ahí. Crónicas y anticoagulante no tienen cómo
   distinguir «no preguntado» de «no» en lo ya guardado (vacío y `false` de fábrica), así que la
   ficha solo dice «anticoagulante sin preguntar» mientras el pendiente siga abierto. Queda anotado
   como límite.
4. **D4 sin total:** se eligió quitar «N de M» y «Faltan K» (lo propone la síntesis) en vez de
   calcular un máximo: «Faltan K» también puede subir (al elegir capturar valoraciones aparecen
   cuatro pasos). El `Embudo.tsx` anterior (jefatura: alta de personal y ausencias, muestra) no es
   de Piso y no se tocó.
5. **D7 con el reloj del aparato**, como el acceso a la entrega (punto 3), más lo que diga la base.
6. **D9 también en el ingreso**: es la misma pieza y el mismo doble pedido.

## Verificación

Entorno: Supabase propio `gd-d0` (API 59621, base 59622; carpeta propia del scratchpad), app de e2e
en `E2E_PUERTO=3691`, Postgres 16 desechable (puerto 59632) para `bd:todo`.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 86 archivos, **895 pruebas, todas pasan** |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (solo el aviso de huecos), frontera, secretos y aislamiento ✓ |
| `npm run formato:verificar` | ✓ |
| `npm run build` | compila |
| `BD_LOCAL=d0_defectos npm run bd:todo` (Postgres 16 propio) | **75 ✓, 0 ✗** (incluye 310 y 999) |
| `bd-local.sh probar` sobre la base del stack (con pg_cron, como el CI) | **75 ✓, 0 ✗** |
| E2E completa, Chromium, `--trace off` (`--workers 3`) | **273 pasan, 0 fallan**, 105 omitidas por diseño (capturas y otras que piden su variable de entorno); 12.3 min. Incluye `defectos-piso.spec.ts` (8) y `labs-bateria.spec.ts` ajustada a D9 |

## Capturas (390 px salvo la de 1280)

Después: `docs/capturas/d0-defectos-piso/` (`CAPTURAS_D0=1 npx playwright test e2e/defectos-piso.spec.ts`).
Antes: las de la mesa (`docs/capturas/mesa-piso/`) y la de la integración.

| Defecto | Antes | Después |
|---|---|---|
| D1 | `mesa-piso/390-14-alergias-resuelto-sin-respuesta.png`, `390-15-alergias-sigue-sin-preguntar.png` | `390-D1-hoja-alergias.png`, `390-D1-ficha-contestada.png` |
| D3 · D12 | `mesa-piso/390-04-titulo-pendientes-pendientes.png`, `390-03-hoy-lista-rayos-x.png` | `390-D3-D12-lista-preguntas.png` |
| D4 | `mesa-piso/390-23-ingreso-pregunta-1-de-13.png`, `390-24-ingreso-pregunta-7-de-15.png` | `390-D4-ingreso-sin-contador.png` |
| D5 | `mesa-piso/390-10-ficha-mas-y-encabezado-encimado.png` | `390-D5-ficha-titulo.png` |
| D6 · D11 | `mesa-piso/1280-03-mi-vista-filtros-recortados.png` | `1280-D6-censo-filtro-medico.png` |
| D7 | `mesa-piso/390-33-entrega-revision-no-se-entrego.png` | `390-D7-entrega-con-corte.png`, `390-D7-entrega-corte-pasado.png` |
| D10 | `mesa-piso/390-27-ingreso-hecho.png` | `390-D10-aterrizaje.png` |
| D2 · D13 | `mesa-piso/390-31-entrega-tarjeta.png` | `390-D13-tarjeta-entrega.png` |
| Franja | `integracion-correcciones-piso/390-08-entrega-franja-de-guardias.png` | `390-franja-guardias.png` |
