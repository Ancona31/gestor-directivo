# f1-tema-oscuro: parejas oscuras del tema

Rama `f1-tema-oscuro`, desde `origin/foundation` (213b368) y con foundation fusionada después (957779d, solo documentos). Mandan la sección "Color en el modo oscuro" de `docs/decisiones/2026-11-30-tema-por-usuario.md` y la maqueta `docs/maquetas/modo-oscuro-color.html` con su `.REPORTE.md`.

## Qué se construyó

1. **Cada tema trae su pareja clara y oscura.**
   - El mismo `data-tema` (actual, verde, acero, piedra) gobierna los dos modos: los crudos `--t-*` del claro y los `--o-*` del oscuro viven en el mismo selector de tema.
   - Se elige una sola vez en `/tema`. No hay selector aparte para el oscuro.
   - **No hizo falta migración ni columna nueva**: la columna `tema_claro` de 0130 ya es "el tema". El nombre quedó así; se puede renombrar luego si se quiere, ver "Requiere decisión".
   - El atributo `data-tema-oscuro` que dejé preparado en f1-tema-usuario desaparece: con parejas no hace falta.
2. **Una sola barra de intensidad (`--k`) para los dos modos**, 100 % de fábrica. En los tres temas nuevos multiplica el tinte del fondo, el del vidrio y el alfa de los resplandores, igual que en el claro. El **Actual oscuro no se mueve con la barra** (`--o-sigue-k: 0`), como en la maqueta ("El Actual no se mueve con la barra").
3. **Paletas exactas de la maqueta** (`src/app/globals.css`, bloque "TEMAS DEL MODO OSCURO"):
   - **Fondo casi negro teñido:** `#030605` + 16 % de `#0F3324` ≈ `#050D0A`; `#030607` + 16 % de `#0D2A30` ≈ `#050C0E`; `#070605` + 18 % de `#221C14` ≈ `#0C0A08`. El Actual sigue en `#000`.
   - **Resplandores `--amb1/2/3`** por tema, con la geometría de siempre del oscuro (la de la maqueta oscura es la misma de `navegacion-bloques.html`).
   - **Caída en curva S con tramado** en los nuevos (ver abajo). El Actual conserva la caída lineal.
   - **Vidrio:** base neutra más tinte (`#292C2A` + 9 % de `#2E6B52`…); saturación 140 / 145 / 115 % y **brillo 1.00**. El Actual sigue en 190 % y 1.06.
   - **Tarjetas:** `#1B1E1C`, `#1B1D20` y `#1E1D1B`, con canto teñido de 0.5 px, luz superior de 0.5 px y sombra negra (la `--card-sh` de la maqueta). Superficie elevada y pozos, un punto más claros y con el mismo tinte.
   - **Texto casi blanco** (`#EEF2EF`, `#EDF1F4`, `#F2F0EC`) y secundario sólido de la maqueta. Separadores y rellenos teñidos.
   - **Selección de la barra lateral:** `#5DBB8E` al 16 % con texto `#A6DDC0`; `#5FA8C2` al 16 % con `#A4D3E4`; `#C8B79A` al 14 % con `#E3D8C4`.
   - **Azul en los nuevos:** relleno de botón `#0A6CDB` (presionado `#095CBB`) y texto azul y foco `#64B2FF`.
   - **Bloque de riesgo** (`--color-clinica`) `#CF261C` en los nuevos. Los semánticos de texto no cambian.
   - **Barras de "Carga por tratante"** (tablero del jefe): nuevo token `--color-barra-carga`. En claro y en el Actual oscuro queda igual que antes (azul al 70 %). En Acero y Piedra oscuros es la selección al 72 %, y en **Verde oscuro, salvia apagado al 38 %**, para que el verde vivo de "bien" sea el único del tablero. `Tablero.tsx` cambió una clase.
   - **Barra del sistema (`meta theme-color`)** en oscuro: el fondo de la pareja (`fondoOscuro()` en `src/lib/apariencia/apariencia.ts`), en el guion del `<head>` y en el aplicador de cliente.
4. **Tramado sin costo.**
   - El resplandor de los temas nuevos usa las paradas de la maqueta (81 / 42 / 14 / 3 %) y una **máscara de ruido estática** de 128 px: el SVG `feTurbulence` de la maqueta en `data:`, que modula solo el alfa entre 0.74 y 1.
   - Va en la misma capa `::before` del lienzo, fija en escritorio y de 520 px en el teléfono. No se anima, no lleva `backdrop-filter` y no se agregaron capas.
   - El Actual tiene `--o-tramado: none` y paradas lineales: se ve igual que antes.
   - Revisé las capturas estirando 6× los niveles del canal: no hay anillos en el resplandor y el vidrio se ve ahumado, no lechoso.
5. **Pantalla `/tema`.**
   - Cada muestra enseña **su pareja**: dos tiras con el fondo y el resplandor de ese tema en claro y en oscuro.
   - La miniatura grande **responde a la apariencia elegida**: Claro, Oscuro, o el sistema si es Automático, con la misma variante `dark`.
   - Textos: la sección se llama "Color" y la nota dice "Cada color trae su pareja clara y oscura. Automático sigue al sistema."

## El oscuro Actual

**No cambió de aspecto, y en la app no tenía los tres fallos AA.** La maqueta midió el oscuro de iOS en crudo: `#0A84FF` con texto blanco (3.65), `#409CFF` en la pestaña activa (3.88) y en la selección (3.93). La app ya no usaba esos tonos desde F0-11 y f1-acabado-visual:

- botón sólido `#0071E3`;
- texto azul `#3B9BFF`;
- texto de la selección `#7AB8FF`.

Lo medí sobre píxeles en la app (1440 y 390; hoy, censo y ficha) y pasan:

- blanco sobre botón: **4.70** (peor caso, botón sobre vidrio);
- enlace o pestaña activa sobre vidrio: **4.75**;
- selección de la barra lateral: **5.09**.

Por eso **no cambié ningún tono del Actual**. Ajustarlo al `#0A6CDB`/`#64B2FF` de la maqueta sería un cambio de aspecto que AA no pide. Ver "Requiere decisión".

## Contraste AA (medido sobre píxeles reales)

Lo mide `e2e/capturas-tema-oscuro.spec.ts` (`CAPTURAS_TEMA_OSCURO=1`, semilla local) con el mismo método que f1-tema-usuario:

- todos los textos visibles de `/hoy`, `/censo`, la ficha e "Ingresar";
- a 1440 y a 390 px (Chromium, emulando el iPhone 15 a 390);
- clasificados por token (principal, secundario, selección, acento, blanco sobre azul, semánticos) y por lugar (fondo, vidrio, tarjeta);
- texto oculto y peor píxel del fondo dentro del área visible de cada texto.

Resultado en `docs/capturas/f1-tema-oscuro/contraste.json`: **0 fallas** en los 4 temas × 40/100/140 % × 4 pantallas × 2 anchos.

La primera pasada tenía **6 fallas**: "Datos de prueba", secundario sobre el vidrio de la barra lateral, en Verde y en Acero al 140 %, daba 4.22 y 4.31. El secundario sobre vidrio de esos dos se aclaró un punto respecto a la maqueta: `#C3CCC6` y `#C1CAD2`, en vez de `#B3BDB7` y `#B2BBC3`.

Peores razones (las demás categorías pasan con holgura y están en el JSON):

| Texto | Actual | Verde 40 / 100 / 140 % | Acero 40 / 100 / 140 % | Piedra 40 / 100 / 140 % |
|---|---|---|---|---|
| Blanco sobre botón azul | 4.70 | 5.02 / 5.02 / 5.02 | 5.02 / 5.02 / 5.02 | 5.02 / 5.02 / 5.02 |
| Selección de la barra lateral | 5.09 | 6.21 / 5.25 / 4.71 | 6.08 / 5.11 / 4.69 | 6.77 / 6.03 / 5.61 |
| Enlace o pestaña activa sobre vidrio | 4.75 | 6.12 / 5.57 / 5.17 | 6.13 / 5.50 / 5.20 | 6.21 / 5.85 / 5.59 |
| Enlace sobre fondo | 6.69 | 8.56 / 7.59 / 6.85 | 8.58 / 7.66 / 6.99 | 8.63 / 7.99 / 7.48 |

## Capturas (`docs/capturas/f1-tema-oscuro/`)

- **`app/`, `maqueta/` y `lado/`:** `<1440|390>-<tema>-<hoy|censo|ficha|embudo>.jpg`, en los 4 temas al 100 % y en oscuro. Embudo es el primer paso de "Ingresar". Hay además `pantalla-tema` en Verde oscuro.
- **Equivalencias con la maqueta:**
  - tablero → hoy;
  - censo en tabla → censo;
  - "Embudo y ficha" → ficha y embudo;
  - a 390, "Teléfono: Hoy".

Las revisé todas: fondo, resplandor, vidrio, selección, tarjetas y textos coinciden en color con la maqueta. Lo que queda distinto es estructura, no color: la maqueta enseña el tablero del jefe, tiene otras columnas en la tabla y pone el teléfono dentro de un marco.

## Diferencias deliberadas con la maqueta

- **Actual oscuro:** conserva los azules AA que la app ya tenía, no el `#0A84FF`/`#409CFF` de iOS de la maqueta.
- **Secundario sobre vidrio en Verde y Acero:** un punto más claro (`#C3CCC6` y `#C1CAD2`), por AA al 140 % sobre el vidrio de la barra lateral.
- **Tercer texto y cuaternario** (que la maqueta no define): `#9AA49E`, `#99A2AA`, `#A39E96` y `#586059`, `#575D63`, `#5F5B55`.
- **Superficie elevada** (que la maqueta no define): `#272B28`, `#272A2E`, `#2B2A27`.
- **Geometría del teléfono en oscuro:** la de siempre de la app (capa de 520 px), con la caída de la maqueta.
- **"Acento de la dirección":** no se construyó. La decisión mantiene botones y enlaces en azul.

## Verificación

Supabase local propio: `gd-tema`, API 59421, base 59422. App en `E2E_PUERTO=3191`. Docker se cayó a media tarea y lo reinicié con `dockerd`. Al arrancar quedó sin contenedores, incluidos los de otros escritores: no los toqué.

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | correcto |
| `npm run pruebas` (`--maxWorkers=3`) | 50 archivos, 565 pruebas, todas pasan (2 nuevas: pareja oscura e intensidad compartida) |
| `npm run build` | correcto; las rutas siguen ◐ |
| `npm run verificar` | migraciones en orden, frontera limpia, sin secretos |
| `npm run formato:verificar` | correcto |
| `bd:todo` | no corrió: no hay cambios de SQL |
| `e2e/tema-usuario.spec.ts` | 5 pasan, incluida la nueva: "con el sistema en oscuro, el tema elegido trae su pareja oscura y la misma intensidad"; el Actual oscuro sigue en `#000` al 140 % |
| `CAPTURAS_TEMA_OSCURO=1 … capturas-tema-oscuro.spec.ts` | 3 pasan: capturas 1440, capturas 390 y contraste (0 fallas) |
| Suite E2E completa (`npx playwright test`, tras fusionar foundation) | **129 pasan, 0 fallan, 35 saltadas**. Entre las que pasan está la que emula iPhone con WebKit (`recorte-fotos` a 390 px). Las saltadas son las de capturas y medición (piden su variable), `primer-arranque` (pide base vacía) y las que ya se saltaban por diseño |
| `npm run e2e:primer-arranque` (con `SUPABASE_WORKDIR` del stack propio) | **6 pasan, 2 saltadas**. En el registro del servidor aparecen otra vez las dos líneas `permission denied for table archivos` que ya anoté en f1-tema-usuario: no las toca este trabajo, y la prueba pasa |

**Incidencia de la semilla, ajena a este trabajo.** `npm run supabase:semilla` falla entre las 07:00 y las 07:30 de Mérida con "La fecha del laboratorio no puede ser futura": `guardia_desde() + 30 min` queda en el futuro. La corrí después de las 07:30.

**Ajuste de pruebas.** La prueba de capturas del claro "el oscuro no cambia con el tema" se quitó, porque el oscuro ahora sí cambia con el tema. El Actual oscuro lo cubren el E2E nuevo y las capturas.

No verificado:

- Safari, iOS reales y Firefox. `mask-image` con SVG `feTurbulence` y `color-mix()` con `calc()` pueden verse distinto ahí.
- Una pantalla OLED física.
- Las capturas de la pantalla Tema en claro no se regeneraron en `f1-tema-usuario/`: allí la muestra ya enseña la pareja.

## Requiere decisión

1. **Actual oscuro.** Hoy pasa AA con sus azules (`#0071E3`/`#3B9BFF`/`#7AB8FF`) y no lo cambié. Si Ángel quiere el `#0A6CDB`/`#64B2FF` de la maqueta también en el Actual, es una línea por token en `[data-tema="actual"]`.
2. **¿El Actual oscuro debe seguir la intensidad?** La maqueta dice que no y así quedó. La barra solo mueve el claro del Actual.
3. **Nombre de la columna** `preferencias_apariencia.tema_claro`: ya gobierna los dos modos. Renombrarla a `tema` sería una migración (0131) sin cambio de comportamiento. No la hice.
4. **Azul acero oscuro** es el más cercano al Actual. La maqueta propone, si estorba, emparejar Acero claro con el Actual oscuro.
