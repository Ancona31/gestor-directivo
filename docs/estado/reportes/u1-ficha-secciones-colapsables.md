# u1 · Secciones plegables en la ficha del paciente

Rama `u1-ficha-secciones-colapsables`, desde `origin/foundation` 0361e7e (trae Acceso, migraciones
hasta 0827). Sin migraciones, sin SQL: solo interfaz. Lo pidió Ángel el 11 dic; el detalle de cada
punto con su origen está en `docs/especificacion/origen/ficha-secciones-plegables.md`.

## 1. Qué cambia en pantalla

- En la ficha (pantalla empujada del teléfono e inspector de escritorio), **«Protocolo
  prequirúrgico» y «Pendientes» se pliegan como «Más»**: tocar el encabezado abre o cierra, la
  flecha gira y el contenido crece en su lugar con el resorte de la app (`--duracion-lenta`,
  `--ease-resorte`; interrumpible, parte del alto actual). Con «reducir movimiento» no se desplaza.
- El encabezado es una tarjeta con título, **resumen debajo del título** (en el teléfono cabe
  entero) y flecha. Para no repetir lo que ya está a la vista:

  | Sección | Abierta | Plegada |
  |---|---|---|
  | Protocolo | «2 de 6 hechos» o «Completo» (como antes) | «Completo» · «Falta 1: VPO» · «Faltan 2: ECG, VPA» · «Faltan 6: Laboratorios, ECG y 4 más» |
  | Pendientes | «Pendientes · 3» y «Toca para resolver/asignar» (como antes) | «Pendientes» y «3 sin resolver · 1 prioritario» (lo prioritario en rojo) · «Sin pendientes» |

- **Se recuerda** en el aparato y para todos los pacientes: `localStorage`, llave
  `gd:ficha-secciones` (versionada; lo que no se entiende vale fábrica; igual a fábrica se borra).
  Con try/catch: sin almacenamiento se pliega igual y solo no se recuerda.
- **De fábrica**: protocolo y pendientes abiertas, «Más» plegada, como hoy.
- **«Más» ahora también se recuerda** (antes se volvía a plegar con cada paciente). Lo dejé
  congruente con las otras dos, como se pidió. Su contenido se monta la primera vez que se abre
  (como antes: no pide el registro de cambios si nunca se abre).
- **Enlaces «en ese pendiente»** (`?pendiente=` desde Resumen de piso, avisos de asignados,
  antigüedad, modo pendientes; y `useLlevarAlPendiente` del censo y de Hoy): si su sección está
  plegada, se abre **de momento** (sin animar, sin tocar lo recordado) y se lleva y enfoca el
  renglón. Lo mismo el botón azul «Resolver pendientes» con varios: ahora enfoca el primer renglón
  (antes, el primer botón del bloque) y abre su sección si hacía falta.
- **En vivo**: el resumen sale de los mismos datos que la lista; un pendiente nuevo cambia la
  cuenta con la sección plegada.
- Accesibilidad: `<h3><button aria-expanded aria-controls aria-describedby>`; el nombre del botón
  es solo el título y el resumen va como descripción. La región conserva su nombre de siempre
  («Protocolo prequirúrgico», «Pendientes · N»), abierta o plegada. Plegado, el cuerpo queda con
  `visibility: hidden` (fuera del tabulador y del árbol de accesibilidad).
- Sin parpadeo ni desajuste de hidratación: `useSyncExternalStore` con el estado de fábrica como
  instantánea del servidor; la ficha se pinta en el cliente, así que lo recordado sale desde el
  primer cuadro. Solo se anima lo que la persona toca.
- Nada más cambia: tarjeta del pase, censo e impresos igual.

## 2. Cómo está hecho

- `src/lib/dominio/secciones-ficha.ts` (+ `.test.ts`, 11 pruebas): fábrica, lectura/escritura de la
  preferencia, nombres cortos del protocolo, `resumenProtocolo` y `resumenPendientes`.
- `src/app/(personal)/_piso/SeccionesFicha.tsx`: `useSeccionesFicha`, `SeccionPlegableFicha`,
  `FlechaPlegable`, `clasesCuerpoPlegable` y `abrirSeccionQueContiene` (abre por un evento del DOM la
  sección que contiene un renglón).
- `Ficha.tsx`: las dos `Lista` pasan a `SeccionPlegableFicha` (los renglones no cambian); «Más» usa
  la misma flecha y el mismo cuerpo animado (margen negativo para no dejar hueco plegada; el
  contenido de «Más» no se reindentó para que la fusión con t1 sea limpia).
- `llevar-al-pendiente.ts`: abre la sección plegada antes de llevar al renglón.
- «Qué falta» usa exactamente lo que la ficha ya usaba para decir «Completo»: renglones del
  protocolo abiertos + laboratorios hechos pero vencidos. No inventé otro cálculo ni bajé al
  semáforo por analítica (por eso dice «Laboratorios», no «TP»).
- No toqué archivos de t1 (`pedido.ts`, `semaforo.ts`, `HojaLabEspecial.tsx`, `acciones-ciclo.ts`,
  hoja de «Agregar pendiente», SQL), ni Acceso ni Quirófano.

### Pruebas e2e tocadas

- Nueva: `e2e/ficha-secciones-plegables.spec.ts` (teléfono 390 y computadora 1440): de fábrica
  abiertas; plegar cada una y su resumen (protocolo con muchos faltantes recortado, con 2
  faltantes, completo; pendientes con prioritario, sin prioritario y sin pendientes; sin sección
  de protocolo si no lo requiere); recargar y abrir otras fichas: siguen plegadas; un pendiente
  nuevo en vivo cambia la cuenta sin abrir; enlace a un pendiente normal y a uno del protocolo abre
  su sección, enfoca y deja lo recordado igual; «Más» recordado; teclado (Enter y espacio); de
  vuelta a fábrica borra la llave. Otra prueba: sin `localStorage` se pliega igual. Las capturas
  (con `CAPTURAS_U1=1`) incluyen iPad 820.
- `e2e/capturas-m2-hojas-de-impresion.spec.ts` y `e2e/otro-servicio-programar.spec.ts`: tocaban
  «Más» más de una vez en el mismo aparato suponiendo que se volvía a plegar; ahora solo la abren si
  está plegada (la segunda comprueba que quedó abierta; el tope de toques no cambia).

## 3. Verificación

Stack propio de Supabase (`project_id` gd-u1, API 56321, base 56322; `SUPABASE_BD_PUERTO=56322`,
`E2E_PUERTO=3260`), `.env.local` escrito por `scripts/supabase-local.sh` como en el CI (claves del
stack local y `ACCESO_PIMIENTA` aleatoria), nunca en el repo. Sin SQL tocado: no corrí `bd:todo`
ni creé `gd_u1`.

| Comando | Resultado |
|---|---|
| `npm run lint` | limpio |
| `npm run tipos` | limpio |
| `npm run formato:verificar` | limpio (base origin/develop, 23 archivos) |
| `npm run pruebas` | 176 archivos, 1849 pruebas, todas pasan (11 nuevas) |
| `BASE_REF=origin/develop npm run verificar` | migraciones, frontera, secretos y aislamiento: ✓ |
| `npm run build` | correcto |
| e2e completa (`--trace off`, 3 trabajadores, 39 min) | 754: **584 pasan, 3 fallan, 167 omitidas** (las omitidas piden la demo u otras banderas) |
| Repetición de las 3 que fallaron + la nueva + afines (`historial-pendientes`, `otro-servicio-programar`, `embudos-cortos`), 2 trabajadores | 47 pasan, 1 falla (`pase-de-visita` 1280 jefe), 5 omitidas |
| `pase-de-visita.spec.ts` «1280 jefe» sola | pasa |
| `ficha-secciones-plegables.spec.ts` | 3 pasan (+ capturas con `CAPTURAS_U1=1`) |

Las 3 fallas de la corrida completa, ninguna en la ficha:

- `glucosa-tres-bandas.spec.ts:157` (1440): la hoja del histórico no apareció a tiempo; en la
  repetición pasa.
- `salidas.spec.ts:378` (entrega de guardia, «Entrega cerrada»): en la repetición pasa.
- `pase-de-visita.spec.ts:327` (1280 jefe): en Resumen de piso, «Continuar en la X» existía pero
  no visible. Falló también en la repetición con 2 trabajadores y **pasa sola**: intermitente bajo
  carga, en `/hoy` (no toca la ficha ni las secciones plegables).

`residentes-guardias.spec.ts` no cayó en la franja 05:00–07:00 de Mérida (corrí a las 11:16–12:00
de Mérida) y pasó.

## 4. Decisiones mías (a confirmar con Ángel)

1. El resumen va debajo del título, no a la derecha (en el teléfono, a la derecha se cortaba «qué
   falta»).
2. Abierta, cada sección conserva lo de antes (cuenta y «Toca para resolver»); el resumen con
   nombres y prioritarios solo plegada, para no repetir lo que ya está a la vista.
3. Nombres cortos del protocolo y «Laboratorios vencidos»; pedir y recabar laboratorios cuentan
   como uno; hasta 3 nombres, si son más, 2 y «y N más».
4. Lo prioritario del resumen en rojo (como la marca «Prioritario del jefe»).
5. «Más» se recuerda igual que las otras dos.
6. Un enlace a un pendiente abre su sección solo de momento; no cambia lo recordado.
7. Se recuerda por aparato, no por persona (así lo pidió Ángel; en un aparato compartido, todos ven
   lo que dejó el último).

## 5. Capturas

`docs/capturas/u1-ficha-secciones-colapsables/`: `{telefono,ipad,computadora}-{claro,oscuro}-{abierta,plegada}.png`
y `teléfono-plegadas.png` / `computadora-plegadas.png` (de la prueba de punta a punta).

## 6. Limpieza

`supabase/config.toml` restaurado, `.env.local` borrado, stack `gd-u1` detenido (sin respaldo de
volúmenes), capturas ajenas regeneradas por la suite restauradas, worktree limpio. No hice push ni
PR.
