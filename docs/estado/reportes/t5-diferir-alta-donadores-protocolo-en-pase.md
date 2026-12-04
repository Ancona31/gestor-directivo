# t5 · Diferir alta, donadores con la solicitud de hemoderivados e «Iniciar protocolo» en el pase

Rama local `t5-diferir-alta-donadores-protocolo-en-pase`, creada desde `origin/foundation`. No hubo
push ni PR, y solo se usaron datos ficticios.

Quedaron sin tocar:
- Quirófano;
- el flujo de «otro servicio» y el embudo de ingreso (son de t6);
- la mecánica de `HojaSolicitud`;
- la semilla de la demo (`supabase/demo/sembrar.sql`) y su corrida.

Nada se integra con PHEDS ni con otro sistema del IMSS.

**Referencias:**
- origen, con etiquetas:
  - `docs/especificacion/origen/dar-de-alta-al-corriente.md` (§ «Diferir alta»);
  - `docs/especificacion/origen/iniciar-protocolo-y-material.md` (§ «Donadores…» y § «Iniciar
    protocolo en la tarjeta del pase»);
- migraciones:
  - `supabase/migrations/0550_diferir_alta.sql`;
  - `supabase/migrations/0551_donadores_hemoderivados.sql`;
- pruebas SQL, con dos unidades:
  - `supabase/tests/550_diferir_alta.sql`;
  - `supabase/tests/551_donadores_hemoderivados.sql`;
- pantallas: `src/app/(personal)/_piso/DarDeAlta.tsx` (`HojaDiferirAlta`, `TarjetaDeAlta`),
  `contexto.tsx` (la hoja es una sola, para todo el piso) y `hoy/pase/PaseDeVisita.tsx`;
- e2e: `e2e/diferir-alta-donadores-protocolo.spec.ts`; además se ajustaron `e2e/dar-de-alta.spec.ts`
  y `e2e/modo-pendientes.spec.ts`;
- capturas: `docs/capturas/t5-diferir-alta-donadores-protocolo/`, a 390 y 1280, más 390×560,
  320×568 y 844×390.

## A. Diferir alta

**Qué pidió Ángel.** «Cuando un paciente está de alta y se complica debe haber opción de diferir
alta; al agregar un pendiente a un paciente de alta el sistema debe preguntar si se difiere alta; en
caso de que no, el pendiente no impide el estado de alta; en caso de que se elija diferir alta el
sistema pregunta ¿está grave?; el paciente debe cambiar de estado a evolución.»

**Al agregar un pendiente.** Si el paciente está de alta, sale «¿Se difiere el alta?».
- Se considera «de alta» quien está en:
  - prealta: la del operado o la de «Dar de alta» con fecha;
  - listo para alta: «Hoy» o «Ya puede irse»;
  - alta demorada.
- La pregunta sale por cualquier camino:
  - en la ficha: rápidos, texto libre, pendiente del jefe con asignación, pedido del médico de
    base, prioritario y «Pedir revaloración»;
  - en el pase: «＋ Pendiente»;
  - en el censo: los rápidos del jefe.
- El pendiente se agrega primero y queda en todos los casos.

Las opciones, con los toques que suma cada una al agregar el pendiente:

| Respuesta | Qué pasa | Toques extra |
|---|---|---|
| «No, sigue de alta» (o cerrar la hoja) | Nada cambia; el pendiente no impide el alta | +1 |
| «Sí, diferir» → «¿Está grave?» → «No» | Pasa a «En evolución» | +2 |
| «Sí, diferir» → «Sí, está grave» → motivo de un toque | «En evolución» y grave, con ese motivo | +3 |

Detalles del motivo de grave:
- La base exige motivo para marcar grave, como siempre. Se elige de un toque de la lista de
  «Marcar grave» (Posinfartado, TCE, Derrame pleural) o se escribe en «Otro motivo» y se toca
  «Diferir y marcar grave».
- Si el paciente ya estaba grave con motivo, «Sí» lo conserva y guarda sin tercer paso.
- «No» nunca quita una marca de grave que ya existía.

**En la ficha.** La tarjeta verde ahora sale para cualquier paciente de alta, no solo con el alta
iniciada.
- Trae «Diferir alta» en lugar de «Cancelar alta». Va directo a «¿Está grave?»: Diferir → No = 2
  toques; Diferir → Sí → motivo = 3.
- «Cambiar día» se queda, solo con el alta iniciada.

**Aviso y deshacer.** Sale el aviso «Alta diferida · En evolución (· grave) · nombre» con
«Deshacer».
- Deshacer está disponible 10 minutos, para quien difirió o para el jefe, y solo mientras siga en
  evolución.
- Regresa el estado, el motivo, la marca de grave, el reloj de la prealta (sigue venciendo a las
  07:00) y el alta iniciada con su mismo día.

**Base (0550).**
- Tabla `public.altas_diferidas`:
  - lleva `unidad_id` y `servicio_id` obligatorios, con llaves compuestas a servicio y estancia y
    al alta iniciada (índice único `(id, servicio_id)` nuevo en `altas_iniciadas`);
  - la clave de idempotencia es única por servicio;
  - RLS activo y forzado, solo lectura desde la app y auditada;
  - una vez escrita, solo cambia `deshecha_en`/`deshecha_por`, una vez.
- Guarda quién difirió y cuándo, el estado de antes, grave sí/no con su motivo, el alta iniciada
  que canceló y el pendiente que lo provocó.
- Funciones `app.fn_diferir_alta(...)` y `app.fn_deshacer_diferir_alta(...)`:
  - toman el servicio de la sesión en su primera línea;
  - no aceptan servicio ni unidad del cliente;
  - rechazan a quien no está de alta (`no_de_alta`) y el grave sin motivo;
  - son idempotentes por clave;
  - un pendiente de otro paciente da «no encontrado».
- La espera de cama no bloquea el alta y la prealta sigue a las 07:00; ninguna de las dos se tocó.

## B. Donadores con la solicitud de hemoderivados

**Ahora es pendiente de solicitud.** «Donadores de sangre» funciona en dos tiempos, como el
material de t3:
1. «Imprimir solicitud»: la hoja de transfusión (Hemoderivados) de t2, sin cambiar su mecánica;
2. «Confirmar donadores» → «Ya están los donadores», que queda como nota del cierre.

**Sin duplicar (decisión, 0551).**
- Si el paciente ya tiene impresa la hoja de «Transfundir» y ese pendiente sigue abierto, los
  donadores nacen directo en «Confirmar donadores», con esa hoja y su folio. No sale una hoja nueva.
- Si la de «Transfundir» se imprime después, los donadores que esperaban la comparten.
- Deshacer la impresión de «Transfundir» deshace también lo compartido.
- Deshacer lo de los donadores no toca «Transfundir».
- Al revés no se comparte: «Transfundir» siempre lleva su propia hoja (prioridad urgente; la de
  donadores sale ordinaria).
- Todo vive en triggers con `security definer` y sin permisos para la app.

**Modo pendientes.**
- Primer tiempo: «Imprimir solicitud de donadores», de escritorio.
- Segundo tiempo: «Confirmar donadores (n)», que se junta por clase. Como todo lo que espera
  resultado, va al final de la propuesta.

## C. «Iniciar protocolo» en la tarjeta del pase

- Sale con la misma regla que la ficha (`iniciarProtocoloALaVista`): en evolución, sin operarse y
  sin nada del protocolo abierto.
- Va arriba de «＋ Pendiente» y «Visto». Si también toca «Dar de alta» (en evolución y al corriente
  suelen coincidir), comparten un renglón mitad y mitad. Si no, va a lo ancho.
- A la vista dice «Iniciar protocolo» y, para lectores de pantalla, «Iniciar protocolo
  quirúrgico».
- A 320 de ancho el texto baja a dos renglones y no se corta.
- Abre el embudo de siempre (`/censo/[estancia]/iniciar-protocolo`). Al terminar o cerrar regresa
  al pase en el mismo paciente: la dirección lleva `?paciente=` y el embudo hace `router.back()`.
- Toques: 1 para abrir, más los del embudo.

## Decisiones (para revisar)

1. Diferir aplica a cualquier alta, para que haya un solo «Diferir alta»:
   - la prealta del operado;
   - «Ya puede irse» (listo para alta sin alta iniciada);
   - la alta demorada.
2. Diferir cancela el alta iniciada a nombre de quien difiere.
3. El grave pide motivo, que la base exige: de un toque o «Otro». Si ya lo tenía, no se vuelve a
   pedir.
4. Cerrar la hoja de la pregunta equivale a «No». El pendiente ya quedó.
5. Deshacer el diferimiento: 10 minutos, quien difirió o el jefe.
6. Donadores: comparten la hoja de «Transfundir» ya impresa; al revés no.
7. `e2e/modo-pendientes.spec.ts` usaba «Donadores» como trámite de un toque. Ahora usa «Solicitar
   ambulancia», que sigue siendo de un toque y se junta por clase.
8. Atribución del commit: se usó el pie que manda el sistema de esta sesión. El encargo traía otro
   pie y no se pusieron los dos.

## Preguntas abiertas

- ¿Tras «Deshacer», hace falta un «re-dar de alta» de un toque? Hoy vuelve a «Dar de alta» cuando
  queda al corriente.
- ¿La hoja de los donadores debe decir algo propio, como «reposición de donadores» en
  observaciones? Hoy sale con producto «concentrado» y prioridad ordinaria.
- Las instrucciones de B y C llegaron por el encargo sin cita textual de Ángel. Por eso se
  etiquetaron [Aceptada] y no [Ángel].

## Verificación (en mi pila: Supabase con proyecto propio y BD local `t5_diferir`)

Todo en verde. Ninguna prueba falló, así que no hubo que correr nada aislado.

| Paso | Resultado |
|---|---|
| `npm ci` | instalado al empezar (sin cambios en dependencias) |
| `npm run lint` | sin errores ni avisos |
| `npm run tipos` | ok |
| `npm run pruebas` | 113 archivos, 1253 pruebas ok |
| `npm run build` | ok |
| `npm run formato:verificar` | ok |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden (solo el aviso de huecos de siempre), frontera, secretos y aislamiento ok |
| `npm run bd:todo` (`BD_LOCAL=t5_diferir`) | todas las pruebas SQL ok, incluidas 550, 551, 401 y 999, más las de concurrencia |
| `scripts/probar-demo.sh` (`BD_LOCAL=t5_demo`) | ok: auditoría íntegra; retirar y resembrar sin duplicar |
| `scripts/bd-reloj.sh "07:02" "23:55"` | ok en las dos horas |
| `src/tipos/bd.ts` | regenerado desde la pila con 0550 y 0551 |
| e2e completo, `--trace off`, 4 procesos | 397 pasaron, 130 omitidas (capturas y las que piden variables) y 0 fallaron, en 18.7 min |

**Las e2e nuevas y ajustadas:**
- `diferir-alta-donadores-protocolo` (7);
- `dar-de-alta` (4, ahora con «Diferir alta»);
- `modo-pendientes` (6).

Además pasaron en corridas aparte, con capturas (`CAPTURAS_T5=1`).

La e2e completa reescribe capturas de `m1-reingreso` y `m2-reingreso-familia`. Se restauraron.

`origin/foundation` no tenía commits nuevos al cerrar, así que no hubo nada que fusionar.

## Arreglo tras el CI del PR 45 (`pase-de-visita.spec.ts:185`)

**Qué pasaba.** Al deslizar con el dedo en el pase, a veces la tarjeta regresaba sola al paciente
de antes.

**Causa.** Una lectura fresca (`router.refresh` tras «Hecho») podía llegar entre el deslizamiento y
el momento en que React pinta el índice nuevo. Al llegar, el carril se volvía a centrar con el
índice viejo. Es un defecto real para el usuario, no solo de la prueba. Con t5, esa lectura llega en
otro momento y en el CI la carrera se volvió fija.

**Arreglo** (`PaseDeVisita.tsx`): el índice del carril se guarda al instante, al deslizar y en
`irA`. Así, una lectura que llegue después centra en el paciente correcto. La prueba no cambió.

**Comprobación.**
- Reproducido aquí con la CPU frenada 8× (Chromium de `playwright install`, `CI=1`): fallaba igual
  que en el CI. Con el arreglo pasó 3 de 3.
- `pase-de-visita` más la spec de t5, en modo CI con 2 procesos: 17 de 17, dos veces seguidas y sin
  reintentos.
