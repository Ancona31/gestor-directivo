# f1-censo-pantallas-2: la ronda 2 del censo en las pantallas

Rama `f1-censo-pantallas-2`, creada desde `foundation` (7afdb1f). Fuentes:

- `docs/decisiones/2026-11-29-ronda-nocturna.md`;
- la sección "Gravedad" de `docs/decisiones/2026-11-30-acceso.md`;
- las firmas de `docs/estado/reportes/f1-censo-ronda2.md` (0072–0075).

No reescribí reglas: todo va por los envoltorios de `src/lib/datos/censo/` y `camas.ts`. **No hubo SQL nuevo**: el servidor ya traía todo. Solo agregué una lectura TS con RLS, `leerEstanciasInvalidadas`. Commits locales, sin push.

## Qué se hizo, por punto

### 1. Pendientes en la ficha

- **"Agregar pendiente"** es la última fila de la lista de pendientes. Abre una tarjeta con un campo de texto libre ya enfocado; Enter o "Agregar" lo guardan (`crearPendienteLibre`).
  - Son **un toque, escribir y un toque**.
  - En la misma tarjeta están los pendientes rápidos, de un toque.
  - Ya no hay chips en "Más".
- **Marcas discretas** bajo el texto del pendiente: "• Nuevo" en azul y "Del jefe" en gris.
  - Al abrir la ficha se llama `marcarPendientesVistos`.
  - La marca "Nuevo" sigue visible mientras la ficha está abierta (instantánea al abrirla), para no parpadear.
- **El jefe agrega pendientes a cualquier paciente:**
  - desde la ficha, con el texto "al equipo le aparece como nuevo, marcado como del jefe";
  - desde la **tabla del censo**, con una columna "Tarea" (botón "+ Pendiente") que solo ve el jefe.
- En la tabla, la columna de pendientes muestra "nuevo" cuando aplica.

### 2. Hoy en el piso

- **"Otros"** incluye los pendientes libres; lo agrupa el servidor.
- **Bajo cada tipo:** "2 nuevos · 1 del jefe". **Bajo el título "Pendientes del piso":** el resumen (`pendientes_resumen`).
- **Lista de cada tipo:** "Nuevo / Del jefe" en cada paciente.
- **"Sin actualizar hoy"** viene ya corregido del servidor. Lo que en ese grupo no es un pendiente (los pacientes en evolución) lleva "Actualizar"; no tiene ✓.
- **Ocupación:** "23/24 camas · 96 %". Cuenta la espera de cama, porque así lo calcula el servidor. Si pasa de 100 % agrega "Sobreocupación +N %" en negritas, sin rojo.

### 3. Gravedad

- **"Marcar grave"** ofrece las sugerencias de `MOTIVOS_GRAVE`, igual que `app.motivos_grave()`:
  - Posinfartado, Traumatismo craneoencefálico y Derrame pleural se guardan con **un toque**;
  - "Otro motivo" es texto libre.
- **"Quitar grave":** cualquier médico, con Deshacer.
- **"Impedimentos":** no queda ningún rastro en la interfaz del piso. La E2E lo comprueba. El identificador interno `resolver_impedimento` del dominio solo se muestra como "Resolver lo que impide operar".

### 4. Valoraciones

- Cada tarjeta de VPO y VPA muestra el comentario (recomendación o motivo).
- "Condicionada" se ve como **"Apto con recomendación"**, la etiqueta del dominio. En la tabla se abrevia "Apto c/rec.".
- **El "no apto" se ve sin desplegar nada:** una línea roja bajo las alertas: "VPA no apto: \<motivo\>" (o "(sin motivo escrito)").

### 5. Acciones solo del jefe (ficha → "Más" → "Solo el jefe")

- **Reasignar médico tratante:**
  - lista de médicos de base con su carga (`carga_por_medico`): pacientes, graves, ausente;
  - el actual aparece marcado;
  - un toque reasigna, y queda Deshacer.
- **Retirar por error:** pide motivo. Una línea explica que "sale del censo sin egreso y no cuenta en ninguna estadística; se puede restituir desde Jefatura".
- **Restituir:** en **Jefatura › Servicio**, sección "Retirados por error y anulados" (motivo, fecha y botón "Restituir").

### 6. Jefatura › Servicio

- **Catálogo de camas:**
  - las camas se ven como fichas compactas, y las desactivadas tachadas;
  - "Agregar camas…" da de alta una o varias pegando una lista (renglones, comas, punto y coma o tabuladores), sin validar la lógica del número;
  - al tocar una cama: renombrarla, y activarla o desactivarla, con Deshacer;
  - sin catálogo, se explica que se usa el número de camas censables.
- **"Cómo se asigna el médico tratante":** los tres modos, cada uno con su explicación de una línea. Por omisión "El médico de base que ingresa se queda al paciente". Cambiarlo tiene Deshacer.
- **Carga por médico:** tabla con orden del rol, graves, en evolución, temporales y ausentes. Al pie, los pacientes sin tratante.
- **Archivos tocados:** solo las páginas de Servicio (`Servicio.tsx` recibe la sección como hueco) y archivos nuevos: `CensoServicio.tsx`, `censo-datos.ts` y `censo-acciones.ts`.
- **No toqué:** la sección de acceso de la ficha de personal, `canje.ts`, `sesion.ts`, `exigir-sesion.ts`, `proxy.ts`, `EmbudoGuiado` ni los embudos de ingreso y protocolo.

## Verificación

| Paso | Resultado |
|---|---|
| `npm run lint` | ✓ |
| `npm run tipos` | ✓ |
| `npm run pruebas` | ✓ 404 |
| `npm run build` | ✓ |
| `BASE_REF=foundation npm run verificar` | ✓ |
| `npm run e2e -- --trace off --workers 1` | ✓ 64 pasaron y 5 omitidas (`capturas-ingreso`, que solo corre a pedido) |

Las 6 pruebas nuevas están en `e2e/censo-pantallas-2.spec.ts`, una por punto:

1. **Pendiente libre del jefe:** el jefe lo asigna desde la tabla. El residente lo ve en "Otros" de Hoy ("1 nuevo · 1 del jefe") y marcado en la ficha. Al abrirla queda visto en la base. Luego el residente agrega uno propio con texto libre.
2. **Ocupación:** dos pacientes con una cama dan "Sobreocupación +100 %", sin clase roja.
3. **Gravedad:** marcar grave con "Derrame pleural" (un toque), sin la palabra "impedimento", y quitarlo.
4. **Valoraciones:** "Apto con recomendación" con su comentario, y el motivo del no apto visible sin desplegar.
5. **Solo el jefe:**
   - el residente no ve las acciones del jefe;
   - el jefe reasigna (cambia en la base) y retira por error (el censo queda vacío);
   - después restituye desde Servicio.
6. **Servicio:** alta de camas pegando "401\n402, 403", desactivar 402, cambiar el modo del tratante (persiste tras recargar) y ver la carga de los tres médicos.

Lo que observé al correr la E2E:

- Con el contenedor cargado (carga promedio de 18 por otros escritores), dos pruebas largas pasaban de 30 s. Les di un margen de 90 s en ese archivo. Además, una de ellas recargaba antes de que el cambio se guardara: ahora espera el aviso de guardado.
- `bd:todo` no hacía falta, porque no hubo cambios de SQL.

**Capturas:** `docs/capturas/f1-censo-2/`, 11 JPG (744 KB), a 390×844 y 1440×900, en claro y oscuro:

- ficha con pendientes "Nuevo · Del jefe";
- tarjeta "Agregar pendiente";
- marcar grave con sugerencias;
- valoraciones con comentario;
- Hoy con nuevos y del jefe;
- tabla del censo del jefe con la columna "Tarea";
- reasignar con la carga;
- Servicio: camas, modos del tratante, carga y retirados.

## Incidencias del entorno

- **Docker estaba detenido** al empezar este lote: el contenedor se reinició y no había ningún `dockerd`. Lo levanté (`dockerd`, bitácora en `/var/log/docker.log`). Los stacks de otros escritores no estaban corriendo; quien los use tendrá que volver a levantarlos.
- **Mi Supabase** usa una carpeta propia (`scratchpad/f1-censo-pantallas-supabase/`, proyecto `gestor-f1-censo`) y lo detengo por nombre (`--project-id`).
- **Para las capturas del jefe** de la semilla creé, solo en mi Supabase local, una cuenta "jefe.capturas@ejemplo.invalid". Le reasigné el `auth_user_id` al jefe de prueba, y lo **restauré** después, porque la semilla lo necesita. Nada de esto está en el repo.

## Requiere decisión (dejé el supuesto conservador)

1. **Color de la sobreocupación:** negritas en el color de texto, sin rojo. ¿La quiere en rojo o naranja cuando pase de 100 %?
2. **"Nuevo" es compartido:** basta que una persona distinta de quien lo creó abra la ficha para que deje de ser nuevo para todos (supuesto del servidor). ¿Debe ser por persona?
3. **La columna "Tarea" del jefe** solo está en la tabla de escritorio. En el teléfono el jefe asigna desde la ficha.
4. **Al reasignar se muestran todos los médicos de base, también los ausentes,** marcados como "ausente hoy". ¿Se ocultan los ausentes?
5. **Retirar por error no tiene Deshacer en el aviso:** se restituye desde Jefatura, para que quede deliberado. ¿Lo quiere también en el aviso?
6. **Camas como fichas:** el catálogo se ve como fichas compactas y no como lista de filas, para que 24 o más camas no dominen la página de Servicio.
