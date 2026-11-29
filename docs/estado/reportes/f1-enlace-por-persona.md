# F1 · Enlace de acceso por persona

Rama `f1-enlace-por-persona`, creada desde `foundation` (63f122f). Datos 100 % ficticios. Migración nueva: `0050_enlace_por_persona.sql`. No se empujó ni se fusionó.

Decisión que se implementa (entrevista del 29-nov, `docs/decisiones/2026-11-29-embudos.md`): "Enlaces de acceso: uno por persona (dar de baja a alguien no afecta a los demás; desaparece 'elige tu nombre')". Se suman dos precisiones del dueño:

- el enlace no caduca por omisión;
- Telegram queda aplazado.

## 1. Qué cambió

### Modelo (0050)

- **Personal vs. compartidos.**
  - `privado.enlaces_acceso.personal_id` marca el enlace de una persona, y solo existe en el ámbito `personal`.
  - Los dispositivos compartidos siguen con enlace por servicio, como se propuso: quirófano (enfermería, elige nombre), kiosko y pantalla.
  - Se permite un enlace vigente por persona y uno por servicio y ámbito compartido.
- **Canje.** El enlace de una persona crea la sesión ya ligada a ella (`personal_declarado_id`) con la marca `nombre_fijo`.
  - Un disparador impide cambiar la persona o la marca.
  - `app.declarar_personal` rechaza los dispositivos con nombre fijo.
  - Si la persona está inactiva, el canje da el mismo error genérico de siempre.
- **El jefe, con su sesión** (sin la clave de servicio; la bitácora lo registra a su nombre):
  - `app.fn_crear_enlace_persona`: crea o regenera. El anterior muere al instante y sus dispositivos quedan fuera; el texto en claro se devuelve una sola vez.
  - `app.fn_revocar_enlace_persona`.
  - `app.enlaces_del_personal()`: quién tiene enlace, desde cuándo y con cuántos dispositivos.
  - El núcleo `app.crear_enlace_persona` es solo para `service_role`; lo usan la semilla local y las pruebas.
- **Baja lógica.** Un disparador revoca el enlace de esa persona y cierra todas sus sesiones, incluidas las de un quirófano donde eligió su nombre. Nadie más se ve afectado.
- **Auditoría y permisos.**
  - `privado.enlaces_acceso` entra a la auditoría. `token_hash` es columna reservada: nunca se guarda en la bitácora, y la prueba lo verifica.
  - Sin delete. Las tablas de `public` siguen con RLS activo y forzado.
- **Caducidad: apagada por omisión.** Existe el parámetro `configuracion_servicio.banderas.enlace_caducidad_dias` (entero de 1 a 9999). Sin él, el enlace vive hasta que el jefe lo regenera, lo revoca o da de baja a la persona. No tiene pantalla mientras el dueño decide.
- **Candados.** No se reabrió ninguna carrera:
  - el canje sigue tomando `for share` del enlace;
  - crear o regenerar toma el candado de la fila de la persona;
  - la baja revoca con un update del enlace.

### App

- **`/e/[token]`:**
  - el enlace personal va directo a `/inicio` con el nombre de la persona;
  - el arrastre del nombre de la sesión anterior solo aplica a los dispositivos compartidos.
- **`/elige-nombre`:** si el dispositivo tiene nombre fijo, manda a `/inicio`.
- **`/inicio`:** oculta "No soy yo" en esos dispositivos. Si la persona ya no existe, va a `/sin-acceso`.
- **Sin cambios:** `canje.ts` (solo se actualizó su documentación), `sesion.ts`, `exigir-sesion.ts` y `proxy.ts`. El modelo nuevo no les cambia nada.
- **Ficha de cada persona en la plantilla**, sección "Acceso":
  - "Crear enlace" (se muestra una vez, con Copiar);
  - "Regenerar enlace…" y "Revocar enlace…", con confirmación;
  - "Cerrar sus dispositivos…": el enlace sigue sirviendo;
  - fecha de creación y número de dispositivos del enlace.
- **Alta en embudo:** al terminar ofrece "Crear su enlace".
- **Pantalla de Accesos:** quedó como **Dispositivos**. Muestra quién está dentro y permite cerrar un dispositivo suelto. Ya no emite el enlace compartido del personal.
- **Telegram (preparado, sin construir):** `src/lib/servidor/enlaces.ts` devuelve el token y la URL solo dentro del servidor. La Server Action de la ficha entrega la URL al jefe una vez, y una función futura puede encolarla sin que nadie la copie.
- **Semilla:** `semilla.sql` no cambia; sigue idempotente y no guarda tokens. `ENLACES=1 npm run supabase:semilla` (o `bd:semilla`) imprime un enlace por persona activa para probar en local; cada corrida los regenera.

### Migración de datos (lo ya sembrado y staging)

- 0050 **revoca los enlaces de personal por servicio vigentes**. Por el disparador de 0004, sus sesiones caen en cascada: nadie queda entrando con un enlace compartido.
  - Tras aplicarla en staging, todo el personal debe recibir su enlace nuevo desde su ficha.
  - Quirófano, kiosko y pantalla no se tocan.
- **Probado encima de staging simulado:**
  - escenario: base con 0001–0043, la semilla, un enlace de personal por servicio vigente y un dispositivo dentro;
  - 0050 corre limpia: 0 enlaces vigentes y la sesión heredada revocada;
  - la cadena de auditoría queda íntegra.
- **Numeración.** Nació como 0050, pero staging ya tiene 0043 y `supabase db push` la habría rechazado. Se renumeró a **0050**, después del rango del censo (0044–0049); `BASE_REF=foundation npm run verificar` pasa. Su contenido no depende del orden respecto a 0040–0049.
- `app.crear_enlace(servicio, 'personal')` se conserva solo por compatibilidad: muchas pruebas SQL de otros equipos lo usan. Ninguna ruta de la app lo llama.

## 2. Verificación

| Paso | Resultado |
|---|---|
| `npm run lint` | ✓ |
| `npm run tipos` | ✓ |
| `npm run pruebas` | ✓ 311 |
| `npm run build` | ✓ |
| `npm run verificar` | ✓ (con la salvedad de numeración de arriba) |
| `npm run e2e -- --trace off` | ✓ 39 pruebas, contra el Supabase propio (0001–0043 + 0050) |
| `BD_LOCAL=f1_jefatura npm run bd:todo` (dos veces) | 1.ª: todo ✓ salvo `020_semilla` (inestabilidad ajena, ver abajo) · 2.ª: las 25 baterías ✓ |
| `npm run bd:semilla` / `ENLACES=1` | ✓ |
| `src/tipos/bd.ts` | regenerado desde el Supabase propio con 0001–0043 + 0050 |

Pruebas nuevas o ampliadas:

- **`050_enlace_por_persona.sql`:**
  - crear, regenerar y revocar;
  - el canje con nombre fijo, sin elegir nombre;
  - otra persona, el quirófano y el kiosko no se ven afectados;
  - baja;
  - caducidad apagada y encendida;
  - bitácora sin la huella;
  - RLS cruzada.
- **`concurrencia_acceso.sh` (f–i)**, con las pruebas anteriores intactas:
  - f: canje contra regeneración, en los dos órdenes;
  - g: canje contra baja, en los dos órdenes;
  - h: dos regeneraciones simultáneas de la misma persona;
  - i: regenerar a una persona mientras otra canjea.
- **E2E de acceso, reescritos:**
  - el enlace personal entra directo y no ofrece "No soy yo";
  - revocado e inexistente dan el mismo error;
  - regenerar saca solo a esa persona;
  - el quirófano sigue eligiendo nombre;
  - refresco real;
  - freno de intentos.
- **E2E de jefatura, nuevos:**
  - crear, copiar y regenerar desde la ficha, con el médico intacto, y cerrar un dispositivo;
  - la baja cierra solo sus dispositivos.

**Inestabilidad ajena:** `020_semilla.sql` falló una vez, a las 00:04 de Mérida, con "reingreso": `reingreso_dias` dio 11 en vez de 12. La semilla fija el egreso previo a una hora fija hace 12 días y el reingreso a "ahora", así que justo después de la medianoche de Mérida la diferencia es de 11. No lo causa 0050, que no toca estancias. Es del equipo de la semilla (F0-16).

### Tras renumerar a 0050 e integrar foundation (lector de cartilla)

- **Integración:** `npm ci` hecho; el merge de foundation no tuvo choques. `src/tipos/bd.ts` se regeneró con todas las migraciones y no cambió respecto al resultado del merge.
- **Cartilla:** `src/lib/servidor/cartilla-dependencias.ts` reconoce a la persona por `sesionVigente` con ámbito `personal` y al jefe por `jefeVigente`. La sesión de un enlace personal sigue siendo de ámbito `personal`, así que el lector la acepta igual; pasan sus pruebas unitarias y las E2E.
- **Verificación, todo en verde:**
  - lint, tipos y build;
  - 364 pruebas unitarias;
  - `BASE_REF=foundation npm run verificar`;
  - 44 pruebas E2E;
  - `BD_LOCAL=f1_jefatura npm run bd:todo` dos veces, con las 25 baterías (esta vez 020 también pasó);
  - la semilla.

## 3. Requiere decisión

1. **Caducidad del enlace:** apagada (precisión del dueño). Si se quiere mensual, basta con poner `banderas.enlace_caducidad_dias = 30`; falta decidir si va con pantalla.
2. **Dispositivos por persona: sin límite.** Hoy una persona puede abrir su enlace en varios aparatos. La ficha muestra cuántos y se pueden cerrar. Lo conservador sin decisión es no bloquear; un tope (p. ej. 2) se agrega en el canje.
3. **Retirar del todo `crear_enlace(servicio, 'personal')`.** Requiere reescribir pruebas SQL de otros equipos (009, 011–016, 018, 040 y concurrencias); conviene hacerlo en un lote coordinado.
4. **Aviso al jefe cuando un enlace se canjea desde un dispositivo nuevo** (AUDITORIA §5.2 lo recomendaba). No está construido.
5. **Etiqueta del dispositivo** ("celular de guardia"). La columna existe, pero no hay pantalla.

## 4. Riesgos del acceso por enlace (para el módulo de autenticación)

- **Enlace reenviado o filtrado.**
  - Quien tenga el enlace de una persona entra **como esa persona**. Es peor que antes: la autoría ya no es "declarativa", ahora parece verdadera.
  - No hay segundo factor ni comprobación de quién lo abre.
  - Mitigación actual: regenerar o revocar desde la ficha, que es inmediato y solo afecta a esa persona, y ver cuántos dispositivos lo usan.
- **Vida del enlace:** sin caducidad, un enlace de hace meses guardado en un chat sigue sirviendo mientras no se regenere.
- **Dispositivos por persona:** sin límite. Un enlace filtrado puede abrir sesiones en paralelo sin que nada lo frene; solo se nota si el jefe mira el número en la ficha.
- **Qué ve el jefe por dispositivo:**
  - persona, ámbito, navegador resumido, último uso y fecha de canje;
  - la IP del canje se guarda, pero no se muestra;
  - no ve ubicación ni historial de accesos por dispositivo en la pantalla, aunque la bitácora (`auditoria.cambios`) tiene cada cambio con sesión, navegador e IP.
- **Detección de uso anómalo:** hoy no hay ninguna automática. Señales disponibles para un detector:
  - más de N dispositivos por persona;
  - canjes desde IP o navegador muy distintos en poco tiempo;
  - uso fuera de horario;
  - dos dispositivos de la misma persona escribiendo a la vez.

  El freno de intentos es solo por IP contra tokens falsos; no detecta un token válido usado por otro.
- **Sesión larga:** la sesión de dispositivo no caduca por inactividad. La bandera de "caducidad de sesiones" del plan sigue sin construirse.
- **El token en claro** solo vive en la respuesta al jefe (o, en el futuro, en el mensaje encolado). Si se encola para Telegram, `mensajes_salientes.variables` lo guardaría en claro hasta enviarse: conviene borrarlo al enviar.

## 5. Siguiente (Telegram, aplazado al final del proyecto)

Ya existe:

- en `personal`: `telegram_usuario`, que la ficha muestra como "Telegram: sin registrar";
- tablas: `telegram_vinculos` (`chat_id`, `personal_id`, `consentimiento_en`, `vinculado_en`, `revocado_en`) y `privado.codigos_vinculo_telegram`;
- funciones:
  - `app.generar_codigo_vinculo_telegram(persona)` y `app.generar_codigo_telegram_jefe`;
  - `app.vincular_telegram_personal(chat_id, código)`, que llama el worker;
  - `app.fn_encolar_mensaje`;
  - el tipo de variable `enlace` en las plantillas de mensajes.

Cómo colgarlo:

1. **Invitación:** en la ficha, "Invitar a Telegram" genera el código con `generar_codigo_vinculo_telegram` y muestra un enlace `t.me/<bot>?start=<código>` o un QR.
2. **Vincular:** la persona toca "Iniciar" y el worker llama a `vincular_telegram_personal`, que liga `chat_id` con la persona en `telegram_vinculos`.
3. **"Enviar enlace":** una Server Action que verifica al jefe, llama a `crearEnlaceDePersona` (regenera, y el anterior muere) y encola con `fn_encolar_mensaje` una plantilla nueva `enlace_acceso` con la variable `enlace`, dirigida a la persona.
4. **Envío:** el worker lo manda y borra `variables` tras enviar.
5. **Sin vínculo:** si la persona no tiene `telegram_vinculos` vigente, el botón ofrece primero la invitación.

## 6. Lo que no se pudo probar sin Supabase real

- Todo corrió contra Supabase local (Auth, PostgREST y Postgres 17) y Postgres 16 simple.
- 0050 encima de staging solo se simuló, con una base local con 0001–0043 y datos. No se probó en el proyecto real ni con `supabase db push` (ver numeración).
- El origen de la URL del enlace (`x-forwarded-host` y `x-forwarded-proto`) no se probó detrás de Vercel.
