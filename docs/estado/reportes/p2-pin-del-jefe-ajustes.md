# p2 · PIN del jefe: ajustes

Rama local `p2-pin-del-jefe-ajustes`, desde `origin/foundation` (95553fc). Migración **0603**
(`supabase/migrations/0603_pin_del_jefe_ajustes.sql`); no se editó ninguna anterior. Lo que pidió
Ángel el 6 dic en `docs/especificacion/origen/entrevista-6-dic.md` (§ PIN del jefe); lo anterior
en `docs/especificacion/origen/pin-del-jefe.md` y `docs/estado/reportes/v2-pin-del-jefe.md`.
Sin push. Solo datos ficticios.

> Ventana de 12 h: desde el último uso; al vencer, mandar a confirmar con el PIN en vez de «sin
> acceso». Rechazar PIN obvios. Renglón «PIN de la computadora» siempre visible.

## Qué quedó, punto por punto

### 1. Las 12 h cuentan desde el último uso (con tope de 7 días)

| Pieza | Qué hace |
|---|---|
| `privado.segundo_factor_sesiones` | `verificado_en` pasa a significar **último uso registrado**; columna nueva `confirmado_en` = cuándo confirmó de verdad con passkey o PIN. Las filas que ya existían toman `confirmado_en = verificado_en`. |
| Regla | Vigente si `verificado_en > now() − 12 h` **y** `confirmado_en > now() − 7 días`. Escrita igual en `app.jefe()`, `app.fn_estado_cuenta()` y `app.verificada_con()` (sin función ayudante: `app.jefe()` va en cada política y un ayudante con `search_path` fijo se re-planearía en cada llamada, el problema que resolvió 0190). |
| Confirmar | `app.marcar_segundo_factor` (passkey) y `app.pin_cuenta_verificar` (PIN) ponen las dos marcas en `now()`. Igual para los dos métodos. |
| Registrar el uso | `app.fn_segundo_factor_uso(p_renovar)` (security definer, solo `authenticated`): toma la persona de `auth.uid()` y la sesión del `session_id` del JWT (nada del cliente). Con `p_renovar` escribe `verificado_en = now()` **solo** si la sesión sigue vigente y la última renovación tiene 5 min o más. Devuelve si la cuenta exige segundo factor, cuándo vence, los segundos que le quedan y si vence por el tope. Una sesión vencida (por falta de uso, por el tope o anulada por la recuperación con `-infinity`) **no revive**: hay que confirmar. |
| Quién lo llama | (a) El proxy, en cada **carga de página** del jefe (documento HTML, no precargas ni peticiones RSC ni acciones) en la jefatura y en las pantallas del piso que usa. (b) El latido de la pantalla: `VigiladorCuenta` hace `POST /api/actividad` tras un toque o una tecla, como mucho cada 5 min. |

**Por qué así y no «cada petición»:** las pantallas del piso se refrescan solas (en vivo, sondeos
de Prioritarios y Pendientes) con `router.refresh()` y acciones del servidor. Si eso contara como
uso, una computadora olvidada con el censo abierto nunca vencería (hasta el tope). Por eso solo
cuentan las cargas de página y los toques o teclas de una persona. Nunca se escribe en cada
lectura: como mucho una escritura cada 5 min por sesión.

**Efecto:** con uso normal, el jefe ya no ve la confirmación a media jornada; la vuelve a ver si
deja la app 12 h sin tocarla o, como mucho, una vez por semana (7 días desde que confirmó).

### 2. Al vencer: a confirmar y de vuelta, sin perder lo escrito

- **Al navegar** (cualquier pantalla de la jefatura o del piso que usa: `/censo`, `/hoy`, …): el
  proxy lo manda a `/entrar/verificar?siguiente=<pantalla con su consulta>`. Antes, en las
  pantallas del piso caía en `/sin-acceso` («necesitas el enlace vigente de tu servicio»); ahora va
  a confirmar como en la jefatura. `/entrar/verificar` abre directo en el PIN si así confirmó la
  última vez en ese navegador (ya existía) y al confirmar regresa a la pantalla
  (`destinoTrasEntrar` ahora acepta también `/hoy`, `/censo`, `/pendientes` y `/tema`).
- **A media pantalla** (`src/app/(personal)/_acceso/VigiladorCuenta.tsx`, montado por
  `VigiladorSesion` cuando la sesión es la cuenta del jefe): sabe cuándo vence (se lo dice
  `/api/actividad`); al llegar ese momento (reloj cada 15 s, al volver a la pestaña o al tocar)
  abre **en la misma pantalla** «Confirma que eres tú» con «Pasaron 12 horas sin usar Argus.
  Confirma que eres tú para seguir; lo que tengas en pantalla se queda.» (o «Por seguridad, cada
  7 días…» si es el tope), con el PIN (si así confirmó la última vez) o la huella o cara. Al
  confirmar se cierra y la pantalla sigue como estaba: **no se pierde lo escrito**. Mientras está
  vencida, los toques y teclas fuera del recuadro no llegan a la pantalla, así que **ninguna acción
  sale vencida** (no hay error genérico de permisos). Si confirmó con la passkey y alguien intentó
  su PIN, lo lleva a `/entrar/verificar` para ver el aviso de intentos (como al entrar).
- Una acción del servidor que ya iba en vuelo justo al vencer sigue sin redirigirse (a propósito:
  ver el comentario del proxy) y falla por permisos con el error de cada pantalla. Con el recuadro
  que se abre antes de que pueda tocar, ese caso queda en una carrera de milisegundos.

### 3. PIN obvios rechazados

Al **crear o cambiar** (no al entrar: un PIN ya creado sigue valiendo). Decide la base
(`app.pin_es_obvio`, llamada desde `app.pin_cuenta_definir`, error `22023 PIN obvio…`); el
servidor (`definirPinJefe`) y la pantalla (`MiPin`) aplican la misma regla
(`pinObvio` en `src/lib/acceso/pin-jefe.ts`) para avisar al instante. Mensaje: «Ese PIN es fácil
de adivinar. Elige otro: sin números iguales ni seguidos, sin años y sin patrones como 1212 o
2580.»

Lista (408 de 10 000; la prueba SQL y la de Vitest cuentan lo mismo):

| Regla | Ejemplos | Cuántos |
|---|---|---|
| Cuatro iguales | 0000, 1111 … 9999 | 10 |
| Cuatro seguidos hacia arriba | 0123, 1234 … 6789 | 7 |
| Cuatro seguidos hacia abajo | 9876, 4321 … 3210 | 7 |
| ABAB (par repetido) | 1212, 2020, 6969, 1010 | 90 |
| AABB | 1122, 7788, 0011 | 90 |
| Columnas del teclado numérico | 2580, 0852, 1470, 0741, 3690, 0963 | 6 |
| Años 1900–2099 | 1987, 2001, 2026 | 200 (2 ya contados: 1919, 2020) |

Se dejaron fuera (decisión): palíndromos ABBA (1221, 2002), saltos de 2 (1357, 2468), 7890 y
fechas DDMM/MMDD (serían ~400 más y empiezan a estorbar). Los años sí entran: quien ya tiene la
contraseña de Ángel probablemente sabe su año de nacimiento.

### 4. «PIN de la computadora» siempre a la vista

- Configuración › Tu cuenta: el renglón sale siempre. Si en esa sesión no se puede usar, lo dice:
  «Entra con tu correo y contraseña para crear tu PIN» (la sesión no se abrió con contraseña, p. ej.
  con el correo de recuperación), «Tu cuenta no puede usar PIN» (la base no reconoce la cuenta con
  contraseña) o «No se pudo leer tu PIN · vuelve a intentarlo» (la lectura falló).
- `/jefatura/mi-pin`: con esos mismos casos explica qué pasa y ofrece qué hacer («Salir y entrar
  con mi contraseña» o «Volver a intentar»), en vez de pedir la huella o cara sin que eso sirva.
- `lecturaPinCuenta()` (en `privilegiado/pin-cuenta.ts`) distingue el motivo; comprueba la sesión
  antes de usar la clave, como el resto.

## Riesgos de seguridad, en llano

1. **Una sesión robada que se siga usando ya no muere a las 12 h.** Antes, si alguien se llevaba
   la sesión ya confirmada del jefe (por ejemplo, se sentaba en su computadora desbloqueada), a las
   12 h como mucho tenía que poner el PIN o la huella. Ahora, mientras la use, sigue entrando hasta
   el **tope de 7 días** desde que se confirmó. Es el costo de no pedirle la confirmación a Ángel
   a media jornada. Lo acotan: el tope de 7 días; que con PIN no puede cambiar el PIN, registrar
   passkeys ni crear la cuenta del suplente (igual que antes); que si la deja 12 h, vence; y que
   la sesión de Supabase se cierra con «Salir».
2. **Una pantalla abierta y olvidada** no se mantiene viva sola: los refrescos automáticos no
   cuentan como uso; solo las cargas de página y los toques o teclas. A las 12 h sin tocarla,
   vence y pide confirmar.
3. **El latido viene del navegador.** Cualquiera con la sesión puede llamar `/api/actividad` y
   renovar; pero eso ya exige tener la sesión confirmada, y no salta el tope de 7 días ni revive
   una vencida. La base decide todo (no confía en el reloj del cliente).
4. **PIN obvios:** solo se rechazan al crear o cambiar. Un PIN obvio creado antes sigue valiendo
   hasta que Ángel lo cambie (lo pidió así). Con 408 PIN prohibidos quedan 9 592 posibles; con el
   tope de 15 fallos al día, probar la mitad sigue tomando más de año y medio.

## Pruebas

- SQL `supabase/tests/603_pin_del_jefe_ajustes.sql`: dos unidades; permisos (solo `authenticated`
  ejecuta `fn_segundo_factor_uso`; nadie `pin_es_obvio`); passkey y PIN ponen las dos marcas;
  confirmada hace 3 días y usada hace 11 h sigue vigente; leer no escribe; renovar deja 12 h; no
  escribe antes de 5 min; 12 h sin uso → vencida y no revive; confirmada hace más de 7 días →
  vencida aunque la use; cerca del tope `por_tope`; el dispositivo anónimo y la sesión sin
  `session_id` no tienen nada; la vecina con la sesión de A en su JWT no la ve, no la renueva ni
  se hace jefe; B renueva la suya y A sigue igual; 408 obvios, rechazados con `22023 PIN obvio`,
  los no obvios no; con PIN sigue pidiendo la passkey antes; un PIN obvio ya creado sigue
  entrando. Las marcas de tiempo se fijan relativas a `now()` (sin depender de la hora).
- `supabase/tests/597_pin_del_jefe.sql` y `e2e/pin-del-jefe.spec.ts`: usaban 4321 y 2580 (ahora
  obvios); pasan a 4831 y 7294.
- `999_guardas_globales.sql`: `app.fn_segundo_factor_uso(boolean)` → `{authenticated}`,
  `app.pin_es_obvio(text)` → `{}`.
- `190_identidad_sin_replanear.sql` sigue en verde: compara `app.jefe()` con su cuerpo viejo en
  los casos sin tope y da lo mismo.
- Vitest: `pin-jefe.test.ts` (obvios, 408, textos) y `canje.test.ts` (regreso a las pantallas del
  piso, rechazo de `/\…`).
- No hay tabla nueva (solo una columna), así que `supabase/demo/vaciar-pacientes.sql` no cambia
  (`privado.segundo_factor_sesiones` ya está clasificada «conservar»).

## Verificación

- `npm ci`, `npm run lint`, `npm run tipos`, `npm run formato:verificar`,
  `BASE_REF=origin/develop npm run verificar` (migraciones, frontera, secretos, aislamiento): en
  verde.
- `npm run pruebas`: 130 archivos, 1436 pruebas en verde.
- `npm run build`: en verde.
- `npm run bd:todo` (Postgres 16 propio en el puerto 55491, `BD_LOCAL=gd_p2`): 120 en verde,
  017, 091, 190, 597, 603 y 999 incluidas.
- `scripts/bd-reloj.sh "00:10" "07:05" "16:40" "23:50"` (puertos 55493–55496): las cuatro en verde.
  `BD_RELOJ_ACCION=vaciar scripts/bd-reloj.sh "07:05"`: en verde.
- Supabase local propio (`project_id` gd-p2, puertos 59760–59762; `supabase/config.toml` restaurado
  al terminar): `npm run tipos:bd:verificar` en verde (bd.ts al día).
- E2E afectadas (pin-del-jefe, acceso, acceso-seguridad, configuracion-correcciones, jefatura,
  primer-arranque, navegacion-inmediata): 43 pasaron, 5 omitidas, 0 fallaron. La nueva de
  pin-del-jefe cubre: PIN obvio rechazado, 12 h sin uso en `/censo` → `/entrar/verificar` con el
  PIN → de vuelta a `/censo`, y a media pantalla (reloj del navegador adelantado 12 h) confirmar
  con el PIN ahí mismo sin perder lo escrito en la búsqueda.
- E2E completo (no CI, 3 trabajadores, máquina compartida con otros escritores): 476 pasaron,
  136 omitidas, 3 fallaron (acceso-seguridad:78 passkey del dispositivo, modo-pendientes:214,
  pase-de-visita:493 a 390×560); las tres pasaron al repetirlas solas. Ninguna usa la cuenta del
  jefe con segundo factor.

No verificado: el ritmo real en producción (un jefe que de verdad usa la app 12 h seguidas) y el
comportamiento con la computadora suspendida (el reloj de 15 s y `visibilitychange`/`focus` lo
cubren; la E2E lo simula adelantando el reloj).

## Preguntas para Ángel

1. ¿7 días de tope te parece bien? Más corto (p. ej. 3 días) es más seguro y te la pide un poco
   más seguido; más largo casi nunca.
2. ¿La lista de PIN prohibidos te parece bien (incluye años 1900–2099)? ¿Lo mismo para el PIN de
   residentes y médicos de base (`privado.pines`)? Hoy ese acepta cualquiera; no lo toqué.
3. Al vencer a media pantalla se confirma ahí mismo, sin perder lo escrito. ¿Prefieres que además
   te avise unos minutos antes del tope de 7 días?
