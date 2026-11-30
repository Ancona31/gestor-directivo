# f1-complemento-dx: diagnóstico = código CIE-10 + complemento diagnóstico

Rama `f1-complemento-dx`, creada desde `origin/foundation` (2eeba93) y con foundation fusionada al final.
Decisión de origen: `docs/decisiones/2026-11-30-entrevista-3.md`, sección "Diagnóstico: código CIE-10 más complemento".

## Qué cambió

### Base de datos (0100–0101)

- **Se reutiliza `estancias.diagnostico_texto`** como complemento diagnóstico. Ya era el texto libre del diagnóstico y lo leen todas las funciones de lectura (`censo_fila` → `diagnostico.texto`). No hay columna nueva ni duplicada. Lleva `comment on column`. `cirugias.diagnostico_texto` se usa igual.
- `0100_complemento_dx_tipos.sql`: agrega `tipo_pendiente` `codigo_cie10` ("Anotar código CIE-10") y `complemento_diagnostico` ("Escribir complemento diagnóstico").
- `0101_complemento_dx.sql`:
  - `app.sincronizar_pendientes_diagnostico(uuid)` es interna (sin grant). Abre los pendientes de regla de lo que falte (código o complemento) y cierra los de lo que ya está. Solo actúa en estancias vivas.
  - `app.fn_pendientes_diagnostico(uuid)`: la llama el embudo después de ingresar cuando el código quedó para "Después". Es idempotente.
  - `app.fn_corregir_diagnostico(estancia, cie10, complemento, lado, version)`: la corrección desde la ficha.
    - Exige el complemento (3 a 300 caracteres). El código debe estar en el catálogo.
    - Un código ya anotado se puede cambiar, pero no quitar.
    - El lado es obligatorio si el código lo admite. Si no se manda, se lee del complemento con `app.lado_de_texto` o se conserva el que tenía con el mismo código.
    - Si no hay cambios, no escribe nada. Cierra los pendientes de diagnóstico y respeta la versión leída.
    - Permisos: los mismos de captura que hoy editan la estancia (`censo_tomar_estancia` → `exigir_captura`: jefe y personal de su servicio). La auditoría de `estancias` registra quién, cuándo, antes y después.
  - `app.grupo_pendiente`: los dos tipos nuevos van a "Preguntas pendientes del ingreso".
  - Migración de datos: ver "Decisiones" (4).
- `src/tipos/bd.ts` se regeneró con la CLI 3.4.0 contra mi Supabase local.
- `999_guardas_globales.sql` incluye las 3 funciones nuevas. No hubo choque con foundation.
- Prueba nueva: `supabase/tests/100_complemento_dx.sql`. Cubre tipos y grupo; el "Después" con su pendiente (idempotente, de regla); los pacientes de antes; la corrección (validaciones, lado escrito, leído o conservado, cierre de pendientes, auditoría con autor, sin cambios no escribe, no se quita el código, conflicto de versión); los permisos (otro servicio P0002, sin sesión 42501, la interna sin grant); y que un egresado no recibe pendientes.

### Dominio

- `src/lib/dominio/censo/diagnostico.ts` es la única función de formato, `formatoDiagnostico`, con pruebas en `diagnostico.test.ts`:
  - Con código y complemento: `S52.0 - Fractura de olécranon derecho`.
  - Sin código: solo el complemento.
  - Sin complemento (pacientes de antes): `CÓDIGO - descripción oficial` como respaldo.
  - Sin nada: "Sin diagnóstico" o el texto que pida quien llama.
  - El lado guardado se agrega al final solo si el texto no lo dice ya. La descripción oficial nunca se muestra si hay complemento.
- En el mismo archivo están `ladoDeTexto` (igual que `app.lado_de_texto`), `complementoValido`, `COMPLEMENTO_MAX` y `PENDIENTES_DE_DIAGNOSTICO`.
- Etiquetas y grupo de los dos pendientes nuevos en `etiquetas.ts`.

### Embudo de ingreso (las 4 vías)

- Paso `dx` (código): igual que antes, se toca uno frecuente o se busca. El pie ahora dice **"Después"**. Desaparece "Usar «…» como texto libre": si se dio "Después" con una búsqueda en palabras, esas palabras empiezan el complemento.
- Paso nuevo **`complemento`**, inmediatamente después del código:
  - El campo se enfoca solo y es obligatorio (sin "Ir al resumen").
  - Muestra la vista previa "En el censo: S52.0 - …".
  - Con Enter o "Continuar" avanza. Si el código admite lado y el texto ya lo dice ("…derecho"), el paso del lado queda resuelto y no se pregunta.
- Se quitó el paso opcional "Detalle del diagnóstico" (`dxdet`): el complemento lo absorbe.
- Resumen: "Diagnóstico" muestra `CÓDIGO - Complemento` (obligatorio) y "Código CIE-10" muestra el código o "Después" (pendiente). Lo previsto incluye "Anotar código CIE-10".
- Posquirúrgico: el código y el complemento vienen de la cirugía. Si la cirugía no trae complemento, se pregunta.
- Servidor (`confirmarIngreso`): rechaza el envío sin complemento. Si no hay código, llama a `fn_pendientes_diagnostico`.
- Los borradores viejos (sessionStorage) se convierten al retomarlos (`datosDeBorrador`): el texto libre y el detalle pasan al complemento.

### Ficha y lecturas

- **Ficha:**
  - La línea del diagnóstico ("S52.0 - … · Dr. …") se puede tocar y abre **"Diagnóstico"** (`_piso/CorregirDiagnostico.tsx`), igual que "Más › Acciones › Corregir diagnóstico".
  - El modal trae el complemento y el buscador del código ("Cambiar"). El lado aparece solo si el código lo admite y el texto no lo dice. También muestra la vista previa.
  - Los pendientes "Anotar código CIE-10" y "Escribir complemento diagnóstico" abren ese modal en vez de palomearse. En Hoy en el piso no tienen palomita: se toca la fila y se corrige en la ficha.
- **`CÓDIGO - Complemento` en todas las lecturas:**
  - Lista y tabla del censo, incluidas la búsqueda y "Copiar datos".
  - Ficha y Hoy en el piso.
  - Entrega de guardia (texto en voz alta) y páginas de salida ("Sugerido por su diagnóstico").
  - Completar protocolo y aterrizaje del ingreso.
  - PDF del censo (plantilla del snapshot) y hoja de cirugía. Todo pasa por `formatoDiagnostico`.
- La columna "Diagnóstico" de la tabla pasó de 230 a 280 px por el código delante.

### Semilla y datos de prueba

- `semilla.sql`: complementos realistas y ficticios de ortopedia para todos los pacientes, con el lado coherente con su texto.
  - El 2 queda como paciente "de antes" (código sin complemento: se ve el respaldo y tiene el pendiente).
  - El 23 dejó el código para "Después" (solo complemento y su pendiente).
  - Las cirugías copian el complemento.
- e2e: los fixtures (`apoyo/censo.ts`, `apoyo/salidas.ts`) llevan complemento. Los recorridos del embudo lo escriben.

## Decisiones tomadas

1. **El complemento va en un paso propio, justo después del código**, no en la misma pantalla.
   - Los toques son los mismos: tocar el código (avanza solo), escribir y Enter o "Continuar".
   - Si el texto dice el lado, se ahorra el toque del lado. Por eso urgencias y de otro servicio siguen en 8 toques.
   - En el teléfono, el teclado no tapa la lista del buscador y el campo se enfoca solo.
   - El código va primero porque los frecuentes son un toque y el complemento puede leer de él el lado.
2. **Complemento obligatorio y código opcional ("Después" → pendiente)**, como pidió el orquestador (en la decisión dice "por confirmar con Ángel"). Se exige en la pantalla y en la acción del servidor. La base todavía acepta un ingreso con solo código para no romper clientes y borradores viejos ni las baterías SQL existentes.
3. **No se reusó "Detalle del diagnóstico":** quedó absorbido por el complemento.
4. **Datos existentes (migración 0101), sin perder nada:**
   - El texto libre que ya había ES el complemento; no se mueve nada.
   - Estancias activas con código y sin complemento: se muestra `CÓDIGO - descripción oficial` como respaldo y reciben el pendiente "Escribir complemento diagnóstico".
   - Estancias activas con solo texto: reciben "Anotar código CIE-10".
   - Los egresados no se tocan.
   - Ojo: en las estancias viejas con código + "detalle", el detalle (p. ej. "Gustilo IIIA, caída de su altura") pasa a ser el complemento y se verá `S82.2 - Gustilo IIIA, caída de su altura` hasta que alguien lo corrija.
5. **Lado:**
   - Se agrega al final del texto solo si el complemento no lo dice.
   - En el embudo y en la corrección se lee del complemento (`ladoDeTexto` / `app.lado_de_texto`).
   - Sin código no se guarda lado.
6. **Un código ya anotado no se quita, solo se cambia.** Los pendientes de regla no renacen (diseño de 0040).
7. **Los pendientes de diagnóstico no se palomean** en la ficha ni en Hoy en el piso. Al egresar con "pendientes resueltos" se cierran como los demás (no se bloqueó `fn_resolver_pendiente` ni el egreso).

## Topes de toques en e2e (ajustes)

| Recorrido | Antes | Ahora | Por qué |
|---|---|---|---|
| Urgencias con foto | 8 toques / 0 escritos | 8 / **1** | Se escribe el complemento; el lado sale del texto ("…derecha") |
| De otro servicio con foto | 8 / 0 | 8 / **1** | Igual |
| Posquirúrgico (cirugía registrada) | 9 / 0 | 9 / 0 | El complemento viene de la cirugía |
| Posquirúrgico con suplencia | 11 / 0 | 11 / 0 | Igual |
| Consulta externa a mano | 4 escritos | **5** escritos (sin tope de toques) | Complemento sin lado → se pregunta el lado (ahí quedó la prueba de las 4 opciones) |
| Código para "Después" (nuevo) | — | ≤ 8 toques | El "Después" ocupa el toque del código |

Los demás recorridos (capturas, estados, ronda 2) escriben un complemento sin lado y conservan su toque del lado.

## Verificación (resultados exactos)

- `npm run lint`: 0 errores, 0 advertencias.
- `npm run tipos`: correcto.
- `npm run pruebas` (vitest `--maxWorkers=3`): 44 archivos, 497 pruebas, todas pasan.
- `npm run build`: correcto (salida 0).
- `npm run verificar`: migraciones en orden, frontera y secretos ✓.
- `npm run formato:verificar`: ✓.
  - Ojo: `censo.tsx` y `hoja-cirugia.tsx` del PDF no estaban formateados en foundation. Al tocarlos, el verificador los exige, así que Prettier los reformateó completos. La diferencia es de formato, salvo las 2 líneas del diagnóstico.
- `BD_LOCAL=complemento npm run bd:todo`: 35/35 (28 `.sql` y 7 `.sh`), incluido `100_complemento_dx.sql` y la semilla.
- Mi Supabase local (proyecto `gestor-complemento`, puertos 57320–57322, carpeta del scratchpad) aplicó 0001–0101 sin error. La semilla se sembró ahí sin error.
- E2E contra mi Supabase (un trabajador, tras el último build): `complemento-dx ingreso ingreso-estados ingreso-ronda2 censo-pantallas censo-pantallas-2 censo-adjuntos salidas salidas-bloqueo` → **50 pasan, 10 se omiten** (capturas que solo corren con su variable), 0 fallan. Luego, `CAPTURAS_COMPLEMENTO=1 … complemento-dx`: 2 pasan.
- Capturas en `docs/capturas/f1-complemento-dx/`:
  - `1440-censo-tabla-semilla.png` (tabla con la semilla: código + complemento, respaldo del paciente 2, solo complemento del 23).
  - `1440-ficha-semilla.png` y `390-ficha.png` (ficha).
  - `390-ficha-corregir.png` (modal "Diagnóstico").
  - `390-ingreso-complemento.png` y `390-ingreso-resumen.png` (embudo).
  - `1440-censo-tabla.png`.
  - Se regeneran con `CAPTURAS_COMPLEMENTO=1 npm run e2e -- complemento-dx`.
- **No corrí:** las capturas de los otros lotes (`CAPTURAS_INGRESO`, `capturas-ingreso-2`, `capturas-salidas`), aunque ajusté sus pasos de diagnóstico; acceso, archivos, jefatura, lector, humo ni primer arranque, porque no tocan el diagnóstico. Tampoco probé el PDF del censo en una impresora: solo pasa la prueba unitaria del PDF y el formato centralizado.

## Requiere decisión

1. **Confirmar con Ángel** que el complemento es obligatorio y el código puede quedar para después (criterio del orquestador aplicado).
2. **¿La base debe exigir el complemento en `fn_ingresar_paciente`?** Hoy lo exigen la pantalla y la acción del servidor. Exigirlo en la base obliga a ajustar unas 60 llamadas de las baterías SQL y los fixtures que ingresan con solo código.
3. **Estancias viejas con "detalle":** su complemento quedó como el detalle ("Gustilo IIIA…"). ¿Se prefiere que la migración los combine como "descripción oficial, detalle"? Va contra "no mostrar la descripción oficial", pero se lee mejor.
4. **Complementos sugeridos:** el paso del complemento podría ofrecer en un toque los complementos que el servicio ya usó con ese código (p. ej. S52.0 → "Fractura de olécranon derecho"). Menos tecleo. No se hizo para no ampliar el alcance.
5. **Quitar un código ya anotado:** hoy no se puede, solo cambiarlo. ¿Se necesita?
6. **Pantallas de muestra** (`/muestra/*`, datos de diseño): no se tocaron; siguen con su texto de ejemplo.
