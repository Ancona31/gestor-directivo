# Integración · ronda de correcciones de Piso (2 de diciembre)

Rama local `integracion-correcciones-piso`, desde `origin/foundation` (2d20cfb). Sin push ni PR.
Fusionadas con `git merge --no-ff`, en este orden:

| # | Rama | Punta | Qué trae |
|---|---|---|---|
| 1 | `c4-configuracion-correcciones` | 77e56a9 | Puntos 31–34 y 36: Residentes sin scroll interno, ausencia que trababa la app, altas al tablero, botón «‹ atrás», portada |
| 2 | `c2-ingresar-correcciones` | 6c68d66 | Puntos 15 y 20–25: embudo de ingreso y ficha; migración **0300** |
| 3 | `c3-entrega-correcciones` | 8a6e5af | Puntos 3, 4 y 26–30: entrega de guardia, ventana 05:00–corte, casilla de Preparar para mañana |
| 4 | `c1-censo-correcciones` | 343a9fd | Puntos 8–14 y 16–19: censo, «Oficial» / «Mi vista», filtros, impreso; migración **0290** |

Fuente: `docs/decisiones/2026-12-02-ronda-de-correcciones-piso.md` y los cuatro reportes de
`docs/estado/reportes/` (c1–c4), que siguen en la rama.

## Cruces resueltos

Solo dos archivos chocaron en texto (al fusionar c1); los demás se combinaron solos y se revisaron a
mano.

- **`src/app/(personal)/_piso/datos.ts`** (c3 × c1). c3 cambió `cargarGuardiaHoy` para devolver
  guardia **y** ventana de la entrega (`leerGuardiaYVentana`); c1 añadió `cargarMiVistaCenso`. Se
  quedan las dos: la función de c1 y la firma nueva de c3 (Hoy en el piso ya la usa así).
- **`src/componentes/ui/TablaDatos.tsx`** (c4 × c1). c4: con `altoMaximo="none"` la tabla no tiene
  scroll vertical propio (punto 31). c1: orden controlado, colapsar columnas con doble clic y la
  acción de filtro en el encabezado. Se conservan las dos: `sinAltoMaximo` junto con
  `ordenPropio`/`controlado`/`colapsada`/`ancho`.
- **Revisados sin conflicto de texto:** `jefatura/Tablero.tsx` (c4 «Altas recientes» + c3 enlaces
  de la entrega solo dentro de la ventana: conviven), `lib/navegacion/bloques.ts` (c4
  `padreDeRuta` + c3 ventana de entrega en la barra lateral y ⌘4), `etiquetas.ts` y `config.ts`
  (solo los tocó una rama cada uno).
- **`src/tipos/bd.ts`.** Solo lo regeneró c1 (0290). La 0300 de c2 es `create or replace` de dos
  funciones internas con la misma firma, así que no cambia los tipos. Comprobado: `supabase gen
  types` (CLI 3.4.0) contra el stack propio con 0001–0300 da **exactamente** el `bd.ts` de la rama.
- **`999_guardas_globales.sql`.** Solo c1 lo cambió (funciones de 0290 en la lista blanca); la 0300
  no agrega funciones.
- **E2E de apoyo.** c3 fija el reloj del navegador dentro de la ventana en toda prueba que abre la
  entrega desde la app (`e2e/apoyo/entrega.ts`). Ninguna spec de c1, c2 o c4 entra a la entrega
  (las que dicen «entrega» en el texto van por `/hoy/entrega` directo, que no depende de la hora, o
  son de capturas). La suite completa pasa sin depender de la hora (se corrió de madrugada, fuera
  de la ventana).
- **`humo.spec.ts` / `scripts/humo.mjs`.** Solo c4: esperan 303 → `/entrar`. Sin cruce.

## Ajustes de coherencia (después de fusionar)

1. **Chips de estado: una sola fuente.** `ChipEstado` pasa de `src/app/(personal)/censo/` a
   `src/componentes/censo/ChipEstado.tsx`, con `ESTILO_ESTADO` (color e ícono por estado)
   exportado. La tarjeta de la entrega borra su copia local (que usaba hex sueltos `#32ade6`/
   `#a2845e` e íconos distintos: «entrar», «bisturí») y usa el chip del censo con
   `tamano="tarjeta"` (28 px de alto, como sus chips de días y pendientes); la caja de la cama toma
   el color de `ESTILO_ESTADO`. Quedan los íconos y los tokens `--color-sistema-cian`/`-cafe` de c1
   (claro y oscuro). La prueba de c3 (`data-chip="estado"`, texto «En evolución») sigue pasando.
2. **Columna «Estado» del censo de 186 a 220 px.** Visto en las capturas: con el chip, «Listo para
   programar» salía cortado («Listo para progra…»), peor en «Mi vista» por el embudo del encabezado.
   Ahora cabe completo con el semáforo delante.
3. **Botón «atrás» de c4 en las pantallas de c1, c2 y c3.** `padreDeRuta` devuelve `null` para las
   rutas del piso (`/censo`, `/hoy`, `/hoy/entrega`, `/censo/ingresar`), así que el marco no agrega
   nada ahí; Pantalla además lo omite si la pantalla trae `izquierda` (Cancelar). Comprobado en
   capturas a 390 y 1280: censo sin botón (tiene sus pestañas); ficha con un solo «‹ Censo» (390) o
   la ✕ del panel (1280); embudo de ingreso y entrega con un solo «‹ Atrás» y la ✕; nada tapado.
   Destinos de Configuración: «‹ Configuración» a 390; a 1280 no se pinta (la barra lateral ya los
   lista), sin duplicar.

## Migraciones

Última en staging: 0280. Entran **0290** (vistas de censo) y **0300** (toma de laboratorio hasta
dos años). Huecos permitidos.

```
$ git fetch origin develop
$ BASE_REF=origin/develop node scripts/verificar-migraciones.mjs
Migraciones en supabase/migrations · rama integracion-correcciones-piso · base origin/develop
  aviso: Huecos en la numeración: … 0281 … 0289, 0291 … 0299.
✓ Migraciones en orden.
```

## Verificación (resultados reales, árbol final)

Entorno: Supabase propio `gd-integ` (API 59421, base 59422; carpeta propia del scratchpad), app de
e2e en `E2E_PUERTO=3491`, Postgres 16 desechable (`initdb` en un directorio temporal, puerto 59532)
para `bd:todo` y la demo.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run pruebas` | 84 archivos, **882 pruebas, todas pasan** |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (solo el aviso de huecos), frontera, secretos y aislamiento ✓ |
| `npm run formato:verificar` | ✓ |
| `npm run build` | compila |
| `BD_LOCAL=integ_correcciones npm run bd:todo` (Postgres 16 propio) | **73 .sql ✓ + 7 .sh ✓, 0 ✗** (incluye 017, 077, 145, 290, 300 y 999) |
| `bd-local.sh probar` sobre la base `postgres` del stack de Supabase (como `supabase:probar` del CI, con pg_cron) | 0 ✗ |
| `bd.ts` contra `supabase gen types` del stack con 0001–0300 | idéntico |
| `BD_LOCAL=integ_demo npm run bd:demo:probar` | ✓ siembra, idempotente, sin fechas futuras, 999 y 230 sobre la demo, corrida nueva, retirar |
| e2e completa, Chromium (`--workers=3 --trace off`), antes de los ajustes 2 | **265 pasan, 0 fallan, 95 omitidas** |
| `npm run e2e:primer-arranque` (base vacía, su propio guion) | **6 pasan**, 2 omitidas (las «sin código», por diseño de ese guion) |
| e2e completa, Chromium, árbol final (con la demo sembrada en la base) | **265 pasan, 0 fallan, 105 omitidas** (las 95 de antes + las 10 de capturas de esta integración) |

Omitidas: todas son capturas o mediciones que piden su variable (`CAPTURAS_*`, `MEDIR_*`), la de
movimiento reducido a 2000 px y las cinco de primer arranque, que corren con su guion (arriba).
Ninguna prueba se desactivó ni se marcó como omitida en esta integración.

**WebKit:** `playwright.config.ts` solo tiene el proyecto `chromium`; no hay proyecto de WebKit
que correr. Las specs que usan WebKit lo lanzan ellas mismas (`censo-impreso`, `recorte-fotos`,
`campos-fecha-hora`…) y pasaron dentro de la suite.

## Capturas

`docs/capturas/integracion-correcciones-piso/` (demo sembrada, modo claro, 390 px tipo iPhone 15 y
1280 px; spec `e2e/capturas-integracion-correcciones.spec.ts`, solo con `CAPTURAS_INTEGRACION=1`):

| Archivo | Pantalla |
|---|---|
| `*-01-censo-oficial` | Censo, pestaña Oficial |
| `*-02-censo-mi-vista-filtro` | Mi vista con filtro (1280: médico; 390: días > 7) y el aviso «Viendo N de 44 · Quitar filtros» |
| `*-03-ficha-agregar-pendiente` | Ficha con «+ Agregar pendiente» a la vista |
| `*-04-ingreso-paso-de-cama` | Paso de cama con la demo (todas ocupadas: solo «Apartadas» y «Sin cama») |
| `*-04b-ingreso-paso-de-cama-con-libres` | Paso de cama con dos libres (servicio de prueba) |
| `*-05-hb-posquirurgica` | Hb posquirúrgica (servicio de prueba: la demo no trae una cirugía externa realizada) |
| `*-06-entrega-tarjeta` | Tarjeta de la entrega con el chip de estado ya unificado |
| `*-07-entrega-concentrado` | Concentrado de pendientes |
| `*-08-entrega-franja-de-guardias` | Revisión final con la franja desplegada |
| `*-09-residentes` | Residentes (página completa) |
| `*-10-tablero-altas-recientes` | Tablero del jefe con «Altas recientes» (página completa) |
| `*-11-pantalla-interior-con-atras` | Guardias: «‹ Configuración» a 390; a 1280, barra lateral sin botón duplicado |

### Lo que vi en las capturas

- **Corregido:** el chip «Listo para programar» cortado en la columna Estado (ver ajuste 2).
- **Franja de guardias (entrega):** los círculos de iniciales se enciman sin un borde que los
  separe; la segunda letra de cada círculo queda pegada al borde del siguiente («VC», «RM»…). Se
  lee, pero se ve apretado. No lo cambié (es diseño de c3); un anillo del color de la superficie
  alrededor de cada círculo lo resolvería.
- **Ficha a 1280:** el subtítulo «En espera de cama · 45 años · Hombre · 0 dí…» se corta con
  puntos suspensivos en el panel; ya era así antes de la ronda.
- **Tablero del jefe a 1280 (página completa):** la barra lateral termina a media página en la
  captura de página completa; es el efecto de capturar una barra fija con `fullPage`, no se ve así
  en pantalla.
- **Datos:** en la ficha y el tablero aparecen además algunos registros «Prueba …» que dejaron las
  e2e en el mismo stack antes de sembrar la demo (todos ficticios).
- Lo demás (censo, Mi vista y su aviso, ficha, embudo, Hb, tarjeta, concentrado, Residentes,
  Altas recientes, botón atrás) se ve como lo describen los reportes, sin solapes.

## Qué cambia a la vista (para que el jefe pruebe)

**Portada y navegación**
- Abrir la app instalada sin sesión lleva a «Entrar»; con sesión de jefe, al tablero; un residente
  con su enlace, a Hoy en el piso.
- En el teléfono, las pantallas de Configuración (Residentes, Guardias, Rol, Turnos, Servicio,
  Accesos, Dispositivos, Médicos de base) tienen arriba «‹ Configuración». Lo que cuelga de ellas
  (dar de alta un residente, registrar ausencia) regresa a su pantalla.

**Configuración**
- Residentes: las tablas por guardia ya no tienen su propio scroll; la rueda o el dedo mueven la
  página entera.
- Guardias → «Registrar ausencia…» → elegir a la persona: ya no se traba. Al terminar dice «Volver
  a Residentes» / «Volver a Médicos de base».
- Accesos ya no muestra los avisos de «Alta de un paciente…».

**Tablero del jefe**
- Tarjeta nueva «Altas recientes» con el número, enlace al Censo y «Listo» por aviso (solo si hay
  altas sin leer).
- Los enlaces a la entrega de guardia solo aparecen de 05:00 a la hora de corte.

**Hoy en el piso**
- El botón de la entrega de guardia solo se ve de 05:00 a la hora de corte (9:00 de fábrica); lo
  mismo en la barra lateral, ⌘/Ctrl 4 y «Más».
- «Preparar para mañana»: la casilla se marca una vez y se queda marcada.

**Censo**
- Nombre con «Fuera · …» en una segunda línea; diagnóstico completo; médico por apellido
  («Dr. Baeza»); estado en chips de color con ícono; todos los pendientes completos en el mismo
  renglón; «Tarea» apagada de fábrica.
- Dos pestañas: **Oficial** (la acomoda solo el jefe) y **Mi vista** (cada quien la suya, se guarda
  en la cuenta). En Mi vista: embudo en cada encabezado para filtrar y ordenar (en el teléfono, el
  botón «Filtros»), y el aviso fijo «Viendo 8 de 30 pacientes · Quitar filtros».
- Doble clic (o doble toque) en un encabezado colapsa o expande la columna.
- «Imprimir» imprime la pestaña abierta tal como se ve, con la leyenda del filtro si hay.

**Ingresar**
- Laboratorios de hasta dos años antes del ingreso se aceptan.
- Si se marca «Radiografía» de la lesión, el resumen ya no anuncia ese pendiente.
- Paso de cama: primero «Escríbela», luego las libres; al final un solo botón «Sin cama, se queda en
  urgencias», que pregunta «¿Desde qué hora está en urgencias?» («Acaba de llegar» o poner la hora).
- Cirugía mayor: cada opción trae su explicación.
- Hb posquirúrgica: lo principal es «Pedir Hb posquirúrgica» con la lista (biometría hemática
  marcada; química, electrolitos, tiempos, otro); «Ya tiene resultados» es el enlace discreto.

**Ficha**
- «+ Agregar pendiente» a la vista, debajo del botón del siguiente paso.

**Entrega de guardia**
- Tarjetas con chips: estado (los mismos colores que el censo), Grave en rojo, días, pendientes; la
  cama toma el color del estado.
- «En la ficha · Radiografías N · Fotos N · Documentos N»: cada uno abre el visor sin salir de la
  entrega.
- Antes de cerrar, «Pendientes · N» por tipo y paciente; en la revisión final, «Pendientes: N».
- Franja «Guardia B → Guardia C» con iniciales (gris el ausente); al tocarla, los nombres.

## Decisiones abiertas (reunidas de los cuatro reportes)

**c1 · Censo** (tomadas sin preguntar; revisar con Ángel si no le cuadran)
1. En la Oficial nadie guarda filtros; los filtros por columna son solo de «Mi vista».
2. Colapsar en la Oficial solo vale en esa pantalla, no se guarda.
3. «Mi vista» puede mostrar columnas que el jefe apagó en la Oficial.
4. Las columnas colapsadas sí salen en el impreso; las ocultas no.
5. En la computadora compartida del piso, «Mi vista» no se guarda.
6. Nombre corto del médico deducido del nombre completo; se desambigua entre los médicos del censo.
7. Un filtro por valores no incluye solo los valores que aparezcan después (como hoja de cálculo).
8. Teléfono: agrupado por estado salvo que «Mi vista» esté ordenada por otra columna.
9. Quien no es jefe ya no oculta columnas en la Oficial (eso es «Mi vista»).
10. Hb y Laboratorios comparten celda en el impreso: ocultar solo una no quita la celda.

**c2 · Ingresar** (requieren decisión)
1. Laboratorios viejos y vigencia: un laboratorio de consulta externa de 3 meses se captura, pero
   la vigencia del protocolo (30 días de fábrica) lo da por vencido y «Pedir laboratorios» sigue
   abierto. ¿Así, o deben contar para el protocolo?
2. ¿Un TAC o RM de la lesión marcado al ingresar debe cerrar «Radiografía de la lesión»? Hoy no.
   (Tomadas: tope de 730 días para toda captura; «aproximada» como enlace dentro de «Poner la
   hora»; lista de la Hb visible de entrada; sin «Después» en la Hb.)

**c3 · Entrega** (tomadas sin preguntar)
1. La ventana oculta los accesos; la ruta `/hoy/entrega` escrita a mano sigue abriendo en lectura.
2. Dentro de la ventana la ve todo el que entra al piso (lectura), como antes.
3. El concentrado cubre los pacientes de la entrega, no todo el servicio; «Pendientes: N» cuenta
   pendientes, no pacientes.
4. El concentrado es una pantalla propia antes de la revisión final (un «Siguiente» más, solo si
   hay pendientes).
5. La franja va arriba de la revisión final.
6. ~~Colores de estado locales en la tarjeta~~: **resuelto en esta integración** (una sola fuente).

**c4 · Configuración y navegación** (tomadas sin preguntar)
1. Altas de pacientes en el tablero del jefe (tarjeta propia, sin contar en el engrane).
2. En escritorio los destinos de Configuración no repiten el botón de volver; sin migas.
3. Configuración (resumen) no lleva volver.
4. Sin sesión, la portada va a `/entrar`, no a `/sin-acceso`.

**Integración**
- Franja de guardias: ¿anillo de separación entre los círculos de iniciales? (ver capturas).
