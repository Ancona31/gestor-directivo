# f1-navegacion-webkit: el clic del tablero que tardaba más de 5 s en WebKit

Rama local `f1-navegacion-webkit`, desde `origin/foundation`. Fusioné `origin/foundation` al empezar y antes de entregar (c419b71, solo documentos, sin conflictos). Retomé el trabajo de otro escritor que se perdió con el reinicio del contenedor. Me dejó el arnés `e2e/medicion-navegacion.spec.ts` (sin confirmar y con errores de tipos) y sus mediciones en el scratchpad. Usé las dos cosas, corregí los tipos y amplié el arnés. Sin SQL. Supabase local propio: proyecto `gd-webkit`, API 59521, base 59522. App en `E2E_PUERTO=3393`.

## 1. Causa (demostrada)

**La navegación se pedía dentro del `update` de una View Transition.** `navegarConTransicion` llamaba a `router.push` solo cuando el navegador ya había capturado la pantalla vieja.

**En WebKit esa captura bloquea la página.** WebKit pinta la captura de cada elemento con `view-transition-name` en el hilo principal. Aquí ese elemento es la barra lateral, `barra-lateral`. En WebKit de Linux, sin GPU, esa pintura pasa por GL por software (Mesa). La primera vez compila sombreadores y los guarda en `~/.cache/mesa_shader_cache`. Mientras tanto no corre ningún temporizador ni `requestAnimationFrame`, y Playwright no recibe respuesta de la página. La URL sigue en `/jefatura` y la petición de `/censo` ni siquiera sale.

**Por qué falla en el CI y solo al primer intento:**

- El runner es nuevo, así que la caché de sombreadores está vacía.
- La :522 fue la primera prueba de WebKit de escritorio que navega con transición: es la nº 124 en el PR 16 y la nº 133 en el PR 18. En el PR 18 las de WebKit anteriores, `campos-fecha-hora`, no navegan con transición.
- Las 2 vCPU están ocupadas con 3 trabajadores, el servidor y Supabase.
- El reintento pasa porque la caché ya quedó escrita en el disco.
- En el CI el registro de llamadas de `toHaveURL` sale vacío: en 5 s la página no contestó ni una consulta. Si fuera espera del servidor, saldrían líneas «N × locator resolved» con la página respondiendo, como en las fallas de `/entrar` bajo carga.

### Mediciones de la captura

Medí el tiempo de `startViewTransition` a `update`. «Caché fría» es una carpeta `XDG_CACHE_HOME` nueva, como un CI recién creado; se mide en una página recién cargada.

| Qué se captura | WebKit, caché tibia | WebKit, caché fría (4 CPU libres) | Chromium |
|---|---|---|---|
| como hoy (raíz + barra lateral) | 100–150 ms (la primera de la página: 311–751) | **1 544–2 402 ms** | 4–7 ms |
| solo la raíz | 3–17 ms | 12–17 ms | 3–4 ms |
| raíz + un `h1` | 3–17 ms | 73–92 ms | 5–7 ms |
| barra sin `backdrop-filter`, sin sombras, sin radios o sin SVG | 100–240 ms | 1 544–2 402 ms | — |
| nivel de efectos Mínimo | 43–60 ms | 1 600 ms | 4–5 ms |

El costo no es del vidrio ni de las sombras: es capturar un elemento con nombre propio, una capa fija compuesta. La raíz sola es barata en WebKit incluso con la caché fría.

### Línea de tiempo antes del arreglo

WebKit desde el tablero a `/censo`, sin reintentos. Es la mediana o el rango de N corridas, en ms desde el evento `click` de la página.

| Condición | N | inicio de la transición | `update` (fin de la captura) | sale la petición RSC | cambia la URL | responde el servidor |
|---|---|---|---|---|---|---|
| CPU libre (escritor anterior) | 6 | 0 | 415–540 | 459–602 | 423–741 | 497–891 |
| todo en 2 CPU | 20 | 0 | 366–1 187 | 374–1 236 | 401–1 846 | 429–1 788 |
| todo en 1 CPU, caché fría | 7 | 0 | **7 481–8 581** | 7 530–8 610 | 7 549–8 659 | 8 572–9 692 |

En la corrida de 1 CPU, 6 de 7 pasaron de 5 s. Un latido de 50 ms dentro de la página deja de sonar entre el primer cuadro (~300 ms) y `update`. Es decir, el hilo principal está detenido 1.1–1.3 s con la CPU libre, y mucho más con la CPU ocupada.

En Chromium, `update` llega a los 7–50 ms en cualquier condición.

### Reproducción de la falla del CI con la prueba real (`censo-contraido.spec.ts:522`)

Condiciones: navegadores y trabajadores en 1 CPU, servidor Next y Supabase en otras 2, caché de Mesa vacía en cada tanda, 3 trabajadores, sin reintentos. Guion: `scratchpad/frio522n.sh`.

| | Corridas | Fallas | Dónde |
|---|---|---|---|
| Antes | 15 | **9** | todas en `irAlCenso`: «Expected /\/censo$/, Received …/jefatura», como en el CI |
| Después | 15 | **0** | — |
| Después, con la prueba nueva (Chromium y WebKit) | 36 | **0** | — |

Con todo en 2 CPU (0/21) y con `jefatura.spec.ts` en paralelo (0/60) no se reproduce. Esta máquina es más rápida que el runner de 2 vCPU. Con todo en 1 CPU, 9 de 10 fallas ocurrieron antes, al entrar (`/entrar`), por la carga y no por esto. Por eso aislé la CPU de los navegadores.

### Segundo defecto, en cualquier navegador: servidor lento o pantalla no precargada

Mientras esperaba la ruta, `update` retenía la View Transition hasta 1.2 s. Durante ese tiempo la pantalla quedaba congelada en la captura vieja. Después la animación corría de la pantalla vieja **sobre sí misma**, porque la «nueva» seguía siendo la vieja. La pantalla de verdad aparecía más tarde, sin animación y sin ninguna señal mientras tanto.

Medido con el servidor retrasado 3 s y sin precarga:

- La transición terminó a los 1.5 s (Chromium) y 2.2 s (WebKit).
- La URL cambió a los 3.3–3.7 s.
- Hasta entonces el clic no dio ninguna respuesta visible.

**Sí le puede pasar a un usuario real**, con cualquier servidor lento: una red mala del hospital o un arranque en frío de Vercel.

### Descartado, con números

- **Falta de `loading.tsx` o de Suspense:** `/censo` tiene su Suspense con el marco y «Cargando Censo». Con la precarga, el esqueleto se ve al cuadro siguiente de la navegación (30–209 ms en WebKit después del arreglo) y el contenido llega aparte.
- **El enlace no está precargado en WebKit:** sí lo está. Sin precarga (abortada a propósito), WebKit y Chromium esperan al servidor (3.3–3.7 s). Con precarga, el esqueleto aparece sin esperar la respuesta, que llega después.
- **El proxy encola trabajo por navegación:** la petición RSC no está en el camino de la URL cuando hay precarga: la URL cambia antes de que el servidor responda en todas las corridas. `conApariencia` solo corre en cargas de documento, no en RSC.
- **El clic cae antes de que el router esté listo:** el manejador corre al instante. La transición arranca a los 0–11 ms del `click` en todas las corridas.

## 2. Arreglo

`src/componentes/ui/navegacion-transicion.tsx` y las reglas puras en `navegacion-modo.ts`, con prueba unitaria. Nada en el camino de la navegación espera una animación ni al servidor.

1. **WebKit navega sin capturar.** Es Safari, cualquier navegador del iPhone y WebKit de Linux (`navigator.vendor`).
   - `router.push` sale en el mismo clic.
   - La pantalla nueva entra con un fundido de 200 ms en el compositor: solo opacidad sobre `#contenido`, con la curva `--ease-salida` del fundido de pestaña. Solo opacidad para no volver a `#contenido` el bloque contenedor de lo fijo.
   - La barra lateral y las pestañas no se mueven, como antes.
   - Lo mismo pasa en navegadores sin View Transitions con tipos, y en cualquier dispositivo donde una captura ya tardó más de 250 ms (se guarda en `localStorage` como `gd_vt_captura_lenta`).
2. **Chromium conserva la View Transition** (captura de 4–7 ms), con dos cambios:
   - `update` espera la ruta nueva a lo más 150 ms. Si no llega (no estaba precargada), la transición se salta, la pantalla no se congela ni se anima sobre sí misma, y la nueva entra con el fundido al llegar.
   - Antes esa espera era de 1.2 s.
3. **Respuesta visible inmediata aunque la ruta tarde.** El destino pedido se marca en la barra lateral en el acto (`useDestinoPendiente`, con `aria-current`). Se borra al cambiar la ruta, o a los 15 s si la navegación nunca llega. En el teléfono, la lente de las pestañas ya se movía en el acto.
4. Movimiento reducido y nivel Mínimo quedan igual: navegación directa sin animación.

### Después del arreglo

| Condición | N | sale la petición RSC | cambia la URL | esqueleto en pantalla |
|---|---|---|---|---|
| WebKit, CPU libre | 6 | 7–187 | **9–21** | 30–209 |
| WebKit, todo en 1 CPU, caché fría | 4 | 63–116 | 22–632 | (cuadros lentos por la CPU) |
| Chromium, servidor lento sin precarga | 3 | 27–56 | al responder (3.3–4.1 s) | al responder; la transición se suelta a los 164–202 ms y la barra marca el destino en el acto |
| WebKit, servidor lento sin precarga | 3 | 3–5 | al responder (3.1–3.5 s) | igual, sin transición |

Antes, la URL cambiaba a los 423–741 ms en WebKit con la CPU libre y a los 7.5–8.7 s con 1 CPU y la caché fría.

**Lo que no se puede dar sin el servidor:** si la pantalla destino no está precargada, Next no puede pintar su esqueleto hasta que el servidor responde. Ahí la respuesta inmediata es el destino marcado y una página que sigue respondiendo. En el uso normal la precarga ya está hecha: cada `Link` visible precarga el App Shell (`partialPrefetching`).

## 3. Pruebas

- **Nueva:** `e2e/navegacion-inmediata.spec.ts`, en Chromium y WebKit de escritorio. Pone el servidor de `/censo` con 4 s de retraso y sin precarga, y exige, con el reloj de la página:
  - el Censo marcado en la barra lateral antes de que responda el servidor y a menos de 1 s del clic;
  - en WebKit, ninguna View Transition al navegar;
  - en Chromium, ninguna transición viva al cambiar la URL;
  - que la pantalla llegue.
  Contra el código anterior falla en ambos motores. 36/36 en las condiciones de arriba.
- **Unitaria:** `src/componentes/ui/navegacion-modo.test.ts`.
- **Medición:** `e2e/medicion-navegacion.spec.ts`, solo con `MEDIR_NAVEGACION=1`, `MEDIR_VT_CAPTURA=1` o `MEDIR_VT_FRIO=1`. Le corregí los tipos y le agregué `MEDIR_CACHE_VACIA`, la captura en frío por variante y `MEDIR_VT_PRIMERO`.
- **Sin cambios:** la :522, sin alargar ninguna espera. Pasa porque la navegación ya no espera la captura.

## 4. Verificación

Con `origin/foundation` fusionada hasta c419b71. Mientras corría, la máquina estaba cargada por otros escritores (carga de 10–23 en 4 CPU).

| Comando | Resultado |
|---|---|
| `npm run lint` | limpio |
| `npm run tipos` | limpio |
| `npx vitest run --maxWorkers=3` | 60 archivos, 646 pruebas en verde. Antes falló una vez `regla-privilegiado` por tiempo; ver «Requiere decisión» 3 |
| `npm run verificar` | migraciones, frontera y secretos en verde |
| `npm run formato:verificar` | en verde |
| `npm run build` | en verde |
| `npx playwright test --workers=3` (suite completa, con WebKit) | **176 pasaron, 0 fallaron**, 56 omitidas (capturas, mediciones y primer arranque, que piden variables) |
| `npm run e2e:primer-arranque` (con `SUPABASE_WORKDIR` del stack propio) | 6 pasaron, 2 omitidas |
| `npm run bd:todo` | no aplica: sin SQL |

No se verificó en Safari ni en un iPhone real.

## Requiere decisión

1. **Safari pierde la salida de la pantalla vieja al navegar.** El paralaje de «avanzar» y «volver», la bajada de «despedir» y la subida de «presentar» desaparecen. La nueva entra con un fundido corto, como entre pestañas.
   - Lo hice porque en WebKit la captura detiene la página antes de navegar. En una Mac o un iPhone reales probablemente cuesta mucho menos que aquí, porque WebKit de Apple pinta con GPU, pero no lo pude medir.
   - Chromium queda igual que antes.
   - Si Ángel quiere el movimiento completo en Safari, se puede volver a activar solo ahí con una medición en su equipo. Hay que aceptar que la primera navegación de cada sesión espere la captura.
2. **Destino marcado antes de llegar:** la barra lateral marca el destino desde el clic. Si la navegación falla del todo, la marca dura hasta 15 s. ¿Bien así?
3. La prueba `regla-privilegiado.test.mjs` venció su tiempo de 5 s una vez con la máquina cargada por otros escritores (carga de 23). También falla así sin mis cambios; no la toqué.
