# Acceso — cierre del módulo (10 dic 2026)

Rama local `acceso-cierre` (sin push), desde `origin/acceso` (`9c70338`). Cierra el módulo Acceso
de Argus: lo demás ya estaba construido e integrado en `acceso` por las tandas 0–4. Manda
`docs/especificacion/acceso.md` y la maqueta `docs/especificacion/origen/maquetas/acceso.html`;
el plan, con lo que cambió al construirlo, en `docs/propuestas/acceso-plan-tecnico.md` (§9 «Como
quedó construido»).

## Qué es Acceso (lo que queda construido)

| Pantalla | Qué hace |
|---|---|
| `/h/<código>` | Dirección fija del hospital (QR del servicio). Deja el hospital recordado en el equipo (cookie httpOnly, solo el código) y lleva a `/entrada`. Con `?c=` (QR de la hoja) el código de la persona pasa a `/entrada` en una cookie httpOnly de 10 min. |
| `/entrada` | Equipo nuevo: escribir nombre (3 letras, máximo 6 coincidencias, nunca la lista), PIN de 6; huella o cara (passkey reconocible); «Tengo un código»; «Olvidé mi PIN». Máximo de equipos recordados por persona: cerrar uno o «Entrar solo esta vez». |
| `/bienvenida` | Primer ingreso y transición: crear PIN (dos veces, PIN obvio rechazado), «Tu foto» (obligatoria en residentes; solo gente de Piso), huella, listo. |
| `/desbloquear` | Teléfono recordado: huella o «Usar mi PIN»; a los 30 días sin entrar, PIN. Computadora del piso: nombre + PIN, 3 min. |
| `/mi-acceso` | Foto, cambiar PIN, huella en este equipo, mis equipos (N de M), bloquear ahora, cerrar todos mis accesos. |
| Jefatura › Accesos | Lista con estado por persona (Activo, Falta crear PIN, Código vencido «Venció el 5 dic», PIN apagado, Termina rotación, Falta su foto), filtro por grupo, contador de la transición, «Agregar personas» con hoja imprimible de códigos (QR), y en «⋯» código nuevo, código de 10 minutos con la huella del jefe, quitar foto, cerrar equipos. |
| `/colegiada` | La persona de la colegiada (sus avisos, «Cerrar mis accesos», su PIN, huella y equipos; el lugar que llena Quirófano) y el moderador (alta en bloque, la misma hoja de códigos, códigos de 10 min, cambiar datos, baja, moderadores). La colegiada no abre nada de Piso. |
| `/e/<token>` | Enlaces de antes durante la transición: aviso con la fecha y crear PIN; «Después» deja entrar esta vez. Tras la fecha, «Este enlace ya no sirve». |

## Migraciones 0800–0815

| Nº | Contenido |
|---|---|
| 0800 | Enums (ámbito `colegiada`, tipos de personal), `hoy_del_servicio`, `codigos_hospital`, eventos, contrato v1 |
| 0801 | Arreglos: zona por servicio, `revocar_sesion`, `fn_cerrar_equipos_de`, `mantener_accesos` servicio por servicio |
| 0802 | PIN de 6 con prehash, `pin_fallos`, tope del hospital, `comprobar_pin`, búsquedas |
| 0803 | Sesiones por persona, boletos, `entrar_con_pin`, máximo de recordados, «requiere PIN» |
| 0804 | Passkeys por persona y reconocibles, olvido con huella |
| 0805 | Códigos de alta y de PIN, alta en bloque |
| 0806 | Mi acceso |
| 0807 | Lecturas de Jefatura › Accesos |
| 0808 | Transición desde los enlaces personales |
| 0809 | Foto de perfil y bucket privado `perfiles` |
| 0810 | Colegiada, moderador, contrato v2 con Quirófano, filtro de tipo en Piso |
| 0811 | Lo que la entrada en equipo nuevo pide a la base; boleto atado al equipo |
| 0812 | Dirección del hospital para la hoja de códigos |
| 0813 | Candidatos a moderador y hospital de la colegiada |
| **0814** | (cierre) `codigo_vencio_en` en `accesos_del_servicio` y `personas_de_la_colegiada`; `maximo` (parámetro `dispositivos_por_persona`) en `mis_equipos` |
| **0815** | (cierre) rotación de la pimienta de punta a punta |

## Lo que hizo este cierre

### 1. La suite completa sobre el conjunto

Primera corrida, sobre `origin/acceso` tal cual (Chromium, `--trace off`, Supabase local
reiniciado): **537 pasaron, 24 fallaron, 154 omitidas** (las omitidas son capturas que solo
corren con su variable y pruebas condicionadas), en 31 min.

- 23 fallas de WebKit: falta el navegador en el contenedor (`/opt/pw-browsers/webkit-2359`). No
  son de Acceso.
- 1 falla de Acceso: `e2e/jefatura.spec.ts:218` («cada persona tiene su enlace») esperaba
  `/proteger` al abrir un enlace recién creado; con la transición (0808) un teléfono sin PIN de 6
  pasa antes por `/bienvenida`. La prueba toma «Después» y sigue cubriendo `/proteger` y que
  revocar el enlace saca a ese teléfono.

Al correr las capturas de Acceso (`CAPTURAS_ACCESO=1`), `capturas-acceso-t2b` se atoraba en «Tu
foto» (escrita antes de la foto obligatoria): ahora la residente trae su foto.

### 2. Pulido de la auditoría

- Moderadores: «Jefe del servicio · modera por su cargo».
- Colegiada: `/bienvenida` dice «6 números. Con él entras en un equipo nuevo.» (sin la
  computadora del piso) y no muestra «Tu foto» (e2e). El aviso «El moderador te dio un código…»
  ofrece «Cerrar mis accesos» (con confirmación; lleva a `/entrada`). `fn_cerrar_todos_mis_accesos`
  ya servía para la colegiada: la prueba 810 la llama desde su sesión y comprueba que solo cambian
  sus filas (sesiones, huellas, PIN, códigos, eventos, avisos y bitácora) y nada de Piso.
- Una sola hoja de códigos: `/colegiada` usa `src/app/(personal)/_acceso/HojaCodigos.tsx` (con
  un renglón propio por tira: «Médico · Colegiada · Urología») y se borró la copia. Ahora sale en
  su diálogo, como en Jefatura, con «Ver hoja» si se cierra sin «Listo».
- Jefatura › Accesos y la lista del moderador: «Venció el 5 dic» (0814 da la fecha).
- Filtro del teléfono: «De base» cabe entero (en pantallas anchas sigue «Médicos de base»; el
  nombre accesible es siempre «Médicos de base»).
- «Mis equipos · N de M» y «Ya tienes N equipos»: M sale de `dispositivos_por_persona` del
  servicio (0814), en Mi acceso, `/entrada` y `/colegiada`.

### 3. Endurecimiento (parte N del plan)

- **Rotación de la pimienta (0815), completa.** Cada pimienta tiene una versión (2…32767)
  derivada de ella misma con HMAC: no hay número que llevar a mano ni se revela la pimienta. El
  prehash viaja como `«<hex>:<v>»` y, con `ACCESO_PIMIENTA_ANTERIOR`, `«<hex>:<v>,<hex>:<v_ant>»`.
  `comprobar_pin` compara contra la pimienta con la que se guardó ESE PIN (siempre un solo bcrypt)
  y, si era la anterior y acierta, lo vuelve a guardar con la vigente. Los PIN de 6 de antes de
  0815 (versión 1) se toman como de la vigente y solo se les pone la versión. Los que guardan
  (`fn_definir_pin`, `fn_olvide_con_passkey`, `fn_cambiar_pin`) usan siempre la vigente. Códigos:
  la huella ya depende de la pimienta, así que no llevan versión aparte; se buscan con las dos
  (64 bytes, vigente ‖ anterior) y se crean siempre con la vigente. Si las dos pimientas dieran
  la misma versión, el servidor falla cerrado. Pruebas: SQL 815 (dos unidades), unitarias de
  `pimienta.ts` y concurrencia (o).
- **Respuestas y tiempos parejos en `/entrada`.** Había un atajo: una persona o un PIN con forma
  inválida respondían «incorrecto» sin pasar por la base (más rápido). Ahora se comprueban como
  alguien que no existe (bcrypt ficticio). En la base ya era parejo: inexistente, sin PIN, PIN mal
  y otra unidad corren un bcrypt y dicen «incorrecto».
- **Concurrencia** (`supabase/tests/concurrencia_acceso.sh`): (n) 8 PIN equivocados a la vez desde
  equipos distintos: 4 «incorrecto» y 4 «pausado», un aviso; (o) 5 entradas con el PIN bueno a la
  vez en plena rotación: entran las 5 y el PIN queda guardado una vez con la vigente; (p) 4 canjes
  del mismo código de alta: entra uno; (q) 3 equipos piden «recordar este equipo» con un lugar
  libre: se recuerda uno.
- **Freno por IP**: ya lo tenían PIN y código; ahora también buscar nombre (300 / 10 min, holgado
  por el NAT del hospital), huella en equipo nuevo y la dirección `/h` (120 / 10 min). La IP sale
  solo de `ipDelCliente` (todo lo demás pasa por `ipDeCabeceras`, que la llama).
- **Cabeceras**: el proxy pone `Cache-Control: private, no-cache, no-store…` y
  `Referrer-Policy: no-referrer` a todas las pantallas de acceso (`esRutaSinRastro`:
  `/h`, `/entrada`, `/entrar`, `/bienvenida`, `/desbloquear`, `/proteger`, `/mi-acceso`,
  `/enlace-apagado`, `/jefatura/accesos`, `/jefatura/mi-pin`, `/colegiada`, `/sin-acceso`). e2e
  `acceso-cabeceras.spec.ts`: cabeceras, el `Location` de `/h` sin el código, ninguna petición
  después del QR lleva el código, ni el almacenamiento del navegador; la cookie que lo guarda es
  httpOnly. Grep: ningún `console.*` con PIN, código, prehash o boleto; los errores de la base que
  se vuelven a lanzar llevan el mensaje de Postgres, nunca los parámetros.
- **Reglas de varias unidades** sobre 0800–0815 y `src/`: sin `limit 1` sobre servicios (los que
  hay son «el más reciente de esta persona en este servicio»), sin `'America/Merida'` nuevo, sin
  `using (true)`, sin `"use cache"`/`cacheTag`/`unstable_cache`, clave de servicio solo en
  `privilegiado/`. Las únicas acciones con un id de servicio del cliente son
  `nombrarModerador(persona, servicio)`: es el servicio de la PERSONA (llave compuesta), y la base
  comprueba que es el suyo y de la unidad del moderador (prueba 810).

### 4. Peso del repo

Las 190 capturas de `docs/especificacion/origen/capturas/acceso-*/` pasan de PNG a WebP calidad
82 (mismo nombre base): 46,1 MB → 9,2 MB, regeneradas con la interfaz de este cierre. Las cuatro
specs de capturas guardan ya en WebP (`e2e/apoyo/captura.ts`).

## Decisiones de este cierre

1. Rotación de la pimienta: completa, sin rediseño (ver arriba). La versión 1 queda como «la de
   antes de 0815 = la vigente al estrenar 0815». En producción no hay PIN de 6 todavía, así que no
   hay ambigüedad.
2. Códigos sin columna de versión: la huella HMAC ya identifica su pimienta; agregar versión
   obligaba a cambiar las firmas de cinco funciones (y del contrato con Quirófano) sin ganar nada.
3. El QR de la hoja sigue siendo `/h/<hospital>?c=<código>` (así está en el plan y en las hojas):
   el código de 8 caracteres llega una vez en la petición del QR. Ver «Pendiente».
4. `/colegiada` imprime en el diálogo compartido (antes era una página propia): es la «una sola
   hoja» pedida.

## Cómo probar

```
npm ci
npm run supabase:local && scripts/supabase-local.sh reiniciar
npm run build
npx playwright test --project=chromium --trace off            # toda la suite
CAPTURAS_ACCESO=1 npx playwright test e2e/capturas-acceso      # capturas (WebP)
BD_LOCAL=acceso_cierre npm run bd:todo                         # SQL en Postgres pelado
npm run supabase:probar
```

## Verificación final (sobre `acceso-cierre`)

| Comando | Resultado |
|---|---|
| `npm run lint` | sin errores |
| `npm run tipos` | sin errores |
| `npm run formato:verificar` | al día |
| `npm run pruebas` | 164 archivos, 1750 pruebas, todas pasan |
| `BASE_REF=origin/develop npm run verificar` | migraciones en orden, frontera, secretos y aislamiento en verde |
| `npm run build` | compila |
| `BD_LOCAL=acceso_cierre npm run bd:todo` | 155 de 155 (incluye 814, 815 y concurrencia n–q) |
| `npm run supabase:probar` (base recién reiniciada) | 155 de 155 |
| `npm run tipos:bd:verificar` | al día |
| `scripts/probar-vaciar.sh` | 8 de 8 |
| e2e completa, Chromium | 540 pasan, 23 fallan (todas WebKit: navegador ausente), 154 omitidas |
| e2e capturas (`CAPTURAS_ACCESO=1`) | 10 de 10 |

## Diferencias con la maqueta vistas y no tocadas

- Tonos: «Código vencido» es naranja en Jefatura y rojo en la lista del moderador; «Falta crear
  PIN», amarillo en Jefatura y naranja en la del moderador (la maqueta usa el mismo tono en los dos).
- En el teléfono la lista de Jefatura › Accesos no muestra la columna «Último ingreso» (ni
  «Venció el …»); en escritorio sí.
- En escritorio, el fondo degradado de las pantallas de Jefatura termina antes del final de una
  página larga (se ve en las capturas de página completa).

## Pendiente (real)

- **Verificación en iPhone/Safari real** (huella o cara, cámara del paso de la foto, impresión de
  la hoja): el contenedor no tiene WebKit.
- **`ACCESO_PIMIENTA` en Vercel**, producción y preview, distinta en cada uno (`openssl rand
  -base64 32`). Sin ella todo lo del PIN falla cerrado. Para rotarla: `.env.example`.
- **Código del hospital por unidad** en `privado.codigos_hospital` (lo siembra el operador; sin
  él la hoja sale sin QR y `/h` no lleva a nada).
- **Fecha de arranque de la transición**: `privado.transicion_acceso.enlaces_hasta` se siembra con
  hoy + 30 al aplicar 0808; ajustarla al día real del estreno por servicio.
- El código de la hoja va en la consulta (`?c=`) de la petición del QR: queda en los registros de
  peticiones de Vercel y en el historial del navegador de quien lo escaneó (no en la página a la
  que llega). Si se quiere evitar, pasar a `#c=` (el fragmento no viaja al servidor) con una lectura
  en `/entrada`; cambia las hojas impresas.
- 23 pruebas WebKit no corren aquí (navegador ausente); `e2e/residentes-guardias.spec.ts` puede
  fallar entre 05:00 y 07:00 de Mérida.
