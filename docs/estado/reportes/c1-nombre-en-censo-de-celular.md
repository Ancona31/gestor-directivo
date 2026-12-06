# c1 · El nombre en el censo del celular

Rama `c1-nombre-en-censo-de-celular` desde `foundation` (`d23eb48`). Datos de prueba ficticios en todo.

## El defecto

Captura del jefe (iPhone, «Censo», oscuro): en la tarjeta de cada paciente el nombre compartía renglón con las insignias («Recién ingresado», reloj de cadera «25 h», gota de alergia). El nombre era el único elemento que se encogía (`truncate` contra insignias `shrink-0`), así que quedaba en «B.» o «To…» y, con tres insignias, en nada: la cama 304 «salía sin nombre». Se reprodujo igual a 390 px (capturas «antes»).

Lo que pidió, textual: «Está bien que se contraiga porque estamos en un celular, pero prácticamente todo el nombre se borra… agrega un renglón arriba donde se vea, aunque sea el nombre y el primer apellido. O sea, aunque se corte el nombre, aunque se resuma.»

## Qué cambió

- **Renglón propio para el nombre** (`FilaPaciente`, `src/app/(personal)/censo/Censo.tsx`). En teléfono (menos de 640 px) el título de la tarjeta es de dos renglones: el nombre arriba, solo, y debajo las insignias, que pueden envolver. Debajo sigue la línea de edad · sexo · días · diagnóstico, sin cambios. Desde 640 px (tableta vertical, que también usa esta lista porque la tabla aparece hasta 1024 px) todo va en un renglón mientras quepa. Si no cabe, las insignias bajan y el nombre conserva el ancho completo: nunca compite por ancho con ellas.
- **Forma corta del nombre** (`src/lib/dominio/censo/nombre-paciente.ts`, `nombrePacienteCorto`). En el dominio no había una forma corta para pacientes: `nombreCorto` y `medicoCorto` dan solo el apellido del médico («Dra. Cámara»). Se creó una función pura: «Luis Felipe Tun Cauich» → «Luis Felipe Tun». Con tres partes o más quita el segundo apellido; con dos o menos no quita nada. Las partículas («de», «de la», «del», «de los», «y»…) se pegan a la palabra que sigue: «María de los Ángeles Pérez López» → «María de los Ángeles Pérez», «Juan Pérez de la Cruz» → «Juan Pérez». «Apellidos, Nombres» se voltea. Nunca devuelve una inicial ni vacío.
- **`NombrePaciente`** (`src/componentes/censo/NombrePaciente.tsx`). Muestra el nombre completo si cabe a lo ancho de su renglón. Si no cabe, muestra el corto y, si aun así no cabe, lo corta con elipsis al final. Mide el ancho del nombre completo con la tipografía real (canvas `measureText`) contra el ancho del contenedor, con un `ResizeObserver`, así que vuelve al completo al ensancharse. El resto del nombre se queda en el DOM con `sr-only` (lo lee el lector de pantalla y `getByText` lo sigue encontrando), y el completo queda en el `title`. Sin medir (servidor, primer pintado) sale el completo con elipsis, que nunca es peor que antes.
- **Escritorio**: la tabla no cambia. En su columna Nombre el nombre ya envuelve en `flex-wrap` y no puede desaparecer (ver captura a 1280 px en la verificación).

## Otras listas revisadas (la misma clase de defecto)

| Lista | ¿Defecto? | Qué se hizo |
|---|---|---|
| Censo, tarjeta del teléfono / tableta (`Censo.tsx` · `FilaPaciente`) | **Sí** (el reportado) | Corregido como arriba. |
| Resumen de piso, listas en hoja (`HoyEnElPiso.tsx` · `ListaModal`: graves, ingresos nuevos, fuera, espera…) | **Sí, parcial**: el nombre (`min-w-[45%]`, truncado) compartía renglón con la alergia y el anticoagulante en texto. No llegaba a vacío, pero quedaba en «Marco Antonio…» sin apellido. | `flex-wrap` + `NombrePaciente`: si no caben juntos, las alertas bajan y el nombre usa todo el ancho (corto si hace falta). |
| Resumen de piso, programados para quirófano (`HoyEnElPiso.tsx`, con `AlertasEnLinea`) | No: ya era `flex-wrap` y el nombre no se trunca. | Nada. |
| Buscador de Resumen (`piezas-hoy.tsx`) | No: nombre solo en su renglón. | Nada. |
| Pase de visita (`TarjetaPase.tsx`, índice y fin del pase) | No: las insignias van en su propio renglón y el nombre va solo. | Nada. |
| Modo pendientes y Pendientes de hoy (`ModoPendientes.tsx`, `PendientesDeHoy.tsx`) | No: nombre solo junto a la cama, sin insignias. | Nada. |
| Prioritarios, egresos de hoy, tablero y servicio de jefatura (`Prioritarios.tsx`, `EgresosDeHoy.tsx`, `Tablero.tsx`, `CensoServicio.tsx`) | No: sin insignias junto al nombre (el del tablero es la carga por médico, no son pacientes). | Nada. |
| Entrega de guardia (`TarjetaEntrega.tsx`) | No: chips en renglón aparte. | Nada. |
| Tabla del censo (escritorio) | No: envuelve. | Nada. |

No se tocaron los archivos que tienen otros escritores (`_piso/Ficha.tsx`, `CicloPendiente.tsx`, `AnularPendiente.tsx`, `MarcarPrioritario.tsx`, `protocolo/page.tsx`, `flujo-ingreso.ts`).

## Pruebas

- Unitaria: `src/lib/dominio/censo/nombre-paciente.test.ts` (5 casos: nombre y primer apellido, compuestos, partículas, «Apellidos, Nombres», espacios y vacíos).
- E2E: `e2e/censo-nombre-en-telefono.spec.ts` (Chromium) y `e2e/censo-nombre-en-telefono-webkit.spec.ts` (WebKit, si está instalado; el proyecto solo configura Chromium y el CI no instala WebKit, así que allí se salta). La lógica común está en `e2e/apoyo/nombre-en-telefono.ts`. Siembra una unidad propia con «Marco Antonio Interián Chablé», cama 304, fractura de cadera (reloj), alergia y recién ingresado (las tres insignias). A 390 px, en claro y en oscuro, comprueba:
  - se ve «Marco Antonio Interián» completo, sin elipsis, con `data-nombre-corto`;
  - el texto completo sigue en el DOM;
  - las tres insignias están visibles y por debajo del nombre, sin encimarse.

  Contra el código anterior, la prueba falla (no hay nombre).
- Capturas (`CAPTURAS_C1=antes|despues`, `deviceScaleFactor` 2) en `docs/estado/reportes/c1-capturas/`:
  - `antes-390-claro.png`, `antes-390-oscuro.png` y sus `-webkit`: la 304 sin nombre.
  - `despues-390-claro.png`, `despues-390-oscuro.png` y sus `-webkit`: «Marco Antonio Interián» arriba; «Recién ingresado», «1 h» y la gota debajo.

## Verificación

- `npm run lint`: sin errores.
- `npm run tipos`: sin errores.
- `npm run formato:verificar`: «All matched files use Prettier code style!».
- `npm run pruebas`: 131 archivos, 1456 pruebas en verde.
- `BASE_REF=origin/develop npm run verificar`: migraciones, frontera, secretos y aislamiento en verde.
- `npm run build`: exit 0.
- E2E contra Supabase local propio (`project_id` gd_c1, puertos 55520-55522; `config.toml` solo se cambió en local, no va en el commit). Pasaron `censo-nombre-en-telefono` (Chromium y WebKit), `recien-ingresado-y-guardia`, `censo-pantallas`, `hoy-en-el-piso`, `censo-burbuja` y `censo-mis-pacientes` (24/24). En una corrida previa también pasaron `censo-pantallas-2`, `censo-contraido`, `encabezado-telefono` y `cama-ocho-caracteres`.
- La primera versión de `NombrePaciente` medía con un duplicado invisible del nombre. Eso rompía `getByText` en `recien-ingresado-y-guardia` y `censo-pantallas`, así que se cambió a medir con canvas. Con ese cambio todas pasan.
- Sin SQL: no aplica `bd:todo`.

## c1b · El nombre en el WebKit del CI

El CI sí instala WebKit (contra lo que decía arriba) y ahí `censo-nombre-en-telefono-webkit` falló en `expect(medida.cortado).toBe(false)`.

**Causa (reproducida en local, Chromium y WebKit 2359).** No era la medición: el componente sí pasó al corto (`data-nombre-corto` estaba). En el WebKit de Linux la pila `-apple-system…` se pinta con la fuente del sistema (DejaVu Sans en Ubuntu), más ancha que la de Chromium. A 390 px el renglón del nombre mide 199 px (la cama a la izquierda; el número de pendientes y la flecha a la derecha). Con DejaVu Sans, el corto «Marco Antonio Interián» mide 212.7 px: no cabe, y la regla de c1 lo cortaba con elipsis («Marco Antonio Inter…»). Forzando DejaVu Sans, la prueba de c1 falló igual en los dos motores (`completo` 281.6, `corto` 212.7, `disponible` 199). Con SF Pro en el iPhone el corto mide unos 180 px: un nombre un poco más largo ya tenía la misma elipsis. Además, la prueba medía una sola vez, sin esperar a la hidratación.

**Qué cambió.**
- `formaDelNombre` (`src/lib/dominio/censo/nombre-paciente.ts`, función pura con pruebas): «completo» si cabe; si no, «corto» si cabe; si tampoco, «dos-renglones»: el corto partido por palabras en dos renglones, entero. La elipsis queda solo para lo que ni en dos renglones cabe. Hay 1 px de holgura en contra de la forma más larga, por el redondeo subpíxel.
- `NombrePaciente` ya no mide con canvas. Mide con la maquetación real: el mismo elemento, por un instante a lo ancho de su contenido (con y sin el resto del nombre), dentro de la misma tarea y sin copias en el DOM; con decimales (`getBoundingClientRect`) contra la caja de contenido del contenedor. Vuelve a medir al cambiar el nombre, con `ResizeObserver` y al cargar fuentes (`document.fonts.ready` y `loadingdone`). Expone `data-nombre-forma` y, ya medido, `data-nombre-medido`.
- La prueba (`e2e/apoyo/nombre-en-telefono.ts`) ya no depende de la fuente. Espera `data-nombre-medido` y comprueba con reintentos que se ve el completo o el corto, que ningún trozo se sale de la caja, que el corto sale solo si el completo no cabe y que los dos renglones salen solo si el corto no cabe. Casos nuevos, en Chromium y en WebKit: «ancha» (DejaVu Sans, como el CI) y «muy-ancha» (además, espaciado de 0.15em en el nombre, que exige «dos-renglones»). La fuente se inyecta en la hoja de estilos desde el primer pintado.
