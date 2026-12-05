# w1 · Valoración preanestésica para todo paciente con protocolo (0598)

Rama local `w1-preanestesica-para-todos`, desde `origin/foundation` (integrada de nuevo antes de
entregar: ya estaba al día). Sin push ni PR. Solo datos ficticios. Quirófano sin tocar; nada se
integra con PHEDS ni con otro sistema del IMSS.

Origen: `docs/especificacion/origen/valoraciones-preoperatorias.md`, sección «5 dic: la VPA para
todos». Ahí están las citas textuales de Ángel, su corrección sobre la urgencia, lo construido, lo no
construido y las preguntas abiertas.

## Qué cambió, en palabras simples

- **Corroborado.** La VPO ya nacía sola con más de 45 años (configurable) o alguna crónica, al
  ingresar o al cambiar la edad o las crónicas. Pero la misma regla decidía también la VPA: el joven
  sano en protocolo nacía sin VPA, ni se le preguntaba, y podía quedar «Listo para programar» sin
  ella.
- **Dos reglas, una sola definición en cada lado:**
  - en dominio, `requiereVpo` y `valoracionesDelProtocolo` (`src/lib/dominio/censo/reglas.ts`);
  - en SQL, `app.valoraciones_del_protocolo`.

  VPO = más de 45 o crónica (sin cambio). VPA = todo paciente con protocolo. `requiereValoraciones`
  ya no existe.
- **Todos los caminos** pasan por `app.protocolo_tipos_regla`, que ahora usa esa regla:
  - ingreso nuevo de cualquier vía con protocolo;
  - reingreso;
  - «¿Requiere protocolo?» contestado después (0144);
  - paciente de otro servicio que pasa a protocolo (0151/0558);
  - «Iniciar protocolo quirúrgico» (0510): la VPA aparece como «falta» para todos.

  El ingreso ya operado (vía posquirúrgica) y el manejo médico siguen sin valoraciones. Si cambian
  las crónicas o la edad *después de operado*, ya no nacen valoraciones.
- **Ingreso con el menor número de toques.** Cuando hay protocolo, «¿Qué estudios ya tiene?»
  muestra junto a radiografía, ECG y tele de tórax:
  - «Valoración preanestésica (VPA)», siempre;
  - «Valoración preoperatoria (VPO)», solo si la regla la pide.

  Sin marcar, nace pendiente. Marcada, se pregunta su resultado (apto, apto con recomendaciones o no
  apto, con su texto) y nace hecha.
  - Se quitó la pantalla aparte «¿Ya tiene valoraciones?». Nada se pregunta dos veces y, si no trae
    ninguna (lo común), no hay toques extra.
  - «Ninguno todavía» dice qué queda pendiente («…, ECG, tele de tórax y VPA quedan pendientes»).
  - El resumen muestra VPA (y VPO) como renglones propios; «Aún no» desmarca la casilla.
  - Los borradores viejos se migran solos (`borrador-ingreso.ts`).
- **«Listo para programar».** En protocolo y antes de operarse, sin VPA apta (o apta con
  recomendaciones) falta la VPA, aunque su pendiente se haya cancelado.
  - Está en el semáforo SQL (`app.semaforo_de`, parche en sitio como 0464/0467) y en su espejo TS
    (`semaforo.ts`, con `enProtocolo`).
  - Un «No apto» vigente es rojo.
  - La urgencia aceptada por el jefe (0467) se evalúa antes y fuerza verde.
  - El tablero, el reporte del piso («Valoración preanestésica pendiente») y los pendientes de hoy
    leen los mismos pendientes y el mismo estado, así que no hubo que tocarlos.
- **Datos existentes.** `app.vpa_faltante_del_protocolo(servicio)` corre servicio por servicio y da
  el pendiente de regla «vpa» a cada paciente que cumple todo esto, y recalcula su estado:
  - activo y en protocolo;
  - recién ingresado, listo o programado;
  - sin operar;
  - sin ninguna VPA registrada ni pedida.

  Es idempotente (índice `pendientes_regla` más la condición «ninguna VPA»). En staging fueron 0.
- **Demo y semilla.** Los escenarios con jóvenes sanos que deben estar listos o detenidos
  (`detiene_material`, `retiro_material`) ahora capturan su VPA; los demás jóvenes quedan con la VPA
  pendiente. `semilla.sql` captura la VPA en todo protocolo completo.
- **Configuración.** El ajuste «Pedir VPO (medicina interna) desde» explica que la VPA es para todos.

## Programar de urgencia / sin protocolo: no se construyó, y la puerta queda abierta

Ángel se corrigió: «Sí existe, pero cuando se programa una urgencia se salta todo el protocolo.
Regularmente lo único que se usan son laboratorios, pero no debe de ser bloqueante…». Esto va al
módulo de Quirófano; en el origen quedó como no construido.

- **No se agregó ningún candado** a la programación. Hoy ninguna función de la base impide programar
  a un paciente con VPA, VPO o laboratorios pendientes.
- «Listo para programar» (`app.estado_derivado`, `app.semaforo_de`) y la condición «listo» de
  «Programar» (`app.protocolo_de`) solo se leen: describen, no bloquean.
- El camino futuro de urgencia puede programar sin consultarlos. Si quiere que el semáforo lo muestre
  en verde, tiene el precedente de `app.urgencia_de` (0467), que se evalúa antes que los motivos.
- En piso no hay excepción de urgencia al nacer: todo el que entra a protocolo nace con su VPA.

## Decisiones tomadas sin poder preguntar

1. **La VPO también es casilla** en «¿Qué estudios ya tiene?», en vez de pantalla aparte: es lo de
   menos toques y no pregunta dos veces. Solo aparece si la regla la pide.
2. **«No apto» detiene la programación:** semáforo en rojo y la VPA sigue abierta hasta revalorar. Lo
   decidió el orquestador; queda como pregunta abierta.
3. **Una VPA cancelada o «no aplica» sigue faltando** en protocolo antes de operarse. Antes eso dejaba
   «listo» al joven. Ahora solo sale capturándola o con la urgencia aceptada por el jefe.
4. **Tras la cirugía**, cambiar las crónicas o la edad ya no hace nacer valoraciones.

## Preguntas abiertas para Ángel

1. ¿El «No apto» de Anestesiología detiene la programación? Así quedó.
2. ¿Va bien la VPO como casilla junto a la VPA?
3. Si alguien cancela la VPA de un paciente en protocolo, ¿debe seguir faltando? Así quedó.
4. Para Quirófano: falta construir «programar de urgencia / sin protocolo».

## Pruebas

- **SQL `supabase/tests/598_preanestesica_para_todos.sql`** (dos unidades). Cubre:
  - la regla y sus privilegios;
  - el joven sano, con VPA y sin VPO; el mayor y el crónico joven, con ambas;
  - consulta externa, otro servicio, `fn_requiere_protocolo`, `fn_responder_cirugia` e «Iniciar
    protocolo»;
  - el posquirúrgico, sin ninguna;
  - «listo» solo con VPA apta, el «no apto» en rojo y la VPA cancelada que sigue faltando;
  - el relleno de datos, idempotente y por servicio;
  - la vecina, que no ve ni toca nada.
- **SQL ajustadas a la regla nueva:** 040, 044, 150, 155, 230 (su copia del semáforo) y 999 (lista
  blanca).
- **Vitest:**
  - nuevas pruebas en `reglas.test.ts`, el semáforo y `flujo-ingreso.test.ts` (4 nuevas);
  - `borrador-ingreso.test.ts`, archivo nuevo;
  - `protocolo-inicio.test.ts` ajustado a la regla nueva.
- **e2e nuevo, `e2e/preanestesica-para-todos.spec.ts`:**
  - la casilla se ve, y sin marcar nace pendiente;
  - marcada «Apto», nace hecha;
  - «No apto» con su motivo queda abierta y en «recién ingresado»;
  - al mayor, la VPO le aparece como casilla.
- **e2e ajustado, `e2e/ingreso-correcciones.spec.ts`:** el mayor de 45 ya no pasa por «¿Ya tiene
  valoraciones?». Tras «Listo» llega directo al resumen.

## Verificación

| Paso | Resultado |
| --- | --- |
| `git fetch origin foundation && git merge origin/foundation` | al día |
| formato / lint / tipos | ✓ |
| `BASE_REF=origin/develop npm run verificar` | ✓ |
| `npm run pruebas` | ✓ 126 archivos, 1406 pruebas |
| `npm run build` | ✓ |
| `bd:todo` (Postgres 16 propio, `BD_LOCAL=gd_w1`) | ✓ sin fallas |
| `scripts/bd-reloj.sh "2026-12-05 07:05" "2026-12-05 00:10" "2026-12-31 23:50"` | ✓ las tres horas |
| `probar-demo` / `probar-vaciar` | ✓ / ✓ |
| `tipos:bd` | regenerado (dos funciones nuevas de `app`) |
| e2e completo, modo CI (`--trace off`) | 472 ✓, 1 ✘ (`ingreso-correcciones`, por el paso quitado); corregido, el spec pasa 2/2. 130 omitidas: capturas y mediciones fuera de CI |
