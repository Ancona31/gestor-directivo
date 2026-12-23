# Ingreso al terminar la cirugía · propuesta técnica

Leído en `origin/develop` (`ebcf2e1b`, migraciones hasta la 1230). Es una propuesta: nada se construyó ni se probó contra la base.

## 1. Quién lo crea

`app.fn_cerrar_cirugia` (última versión: 1136), en su misma transacción, con una función interna nueva: `app.ingreso_tras_cirugia(c public.cirugias)`, sin `grant` a nadie. El servicio y la unidad salen de la sesión, como hoy. No se llama desde la app en un segundo viaje: si el teléfono pierde la red entre los dos, quedaría una cirugía cerrada sin ingreso.

Va **después** de marcar la cirugía `realizada` y **antes** del bloque «Piso», que ya crea la Hb de control (más de 100 ml) y la salida del operado cuando hay estancia.

1. `p_datos.destino` = `interna` | `casa` | `defuncion`. La pantalla lo trae puesto según `cirugias.modalidad` (`hospitalizacion` o `ambulatoria`), así que el caso normal no suma toques.
2. Solo aplica a `origen = 'externa'` sin `estancia_id`. Urgencias siguen por su camino (0967).
3. Con `interna`, llama a `app.fn_ingresar_paciente`:

| Parámetro | Valor |
|---|---|
| `p_clave_idempotencia` | `md5('ingreso_tras_cirugia:' \|\| c.id)::uuid`; cerrar dos veces no duplica |
| `p_via_ingreso` | `consulta_externa` |
| `p_tratamiento_requerido` | `Posoperado`, el texto que ya guarda el embudo |
| `p_requiere_protocolo` | `false`; con `true` nacerían los estudios prequirúrgicos de alguien ya operado |
| `p_medico_tratante_id` | `c.solicitante_id` si es médico de base válido (regla del 28-nov: conserva al que lo mandó) |
| `p_ingreso_en` | `c.salida_quirofano` |
| `p_cama` | nulo: `sincronizar_espera_cama` (0193) abre sola la espera |
| `p_sin_contestar` | `{cronicas, alergias, anticoagulante}` |

4. Liga con el mismo cambio de `cirugias.estancia_id` de `app.fn_ligar_cirugia` (0951). El disparador de 0139 crea la radiografía de control.
5. `app.fn_espera_cama` pone «Recuperación» desde la hora de salida.
6. `app.fn_salida_operado` guarda `en_evolucion` con «Vigilancia posquirúrgica», o `prealta`. Así Piso no vuelve a preguntar cómo sale (15-dic: lo decide quien operó). Hay que admitir esa razón nueva en el cierre; hoy solo acepta complicación, se agravó, otro servicio, traslado y petición del médico de base.

`fn_ligar_cirugia` no basta sola: exige una estancia que ya exista. Sigue sirviendo para el ingreso a mano.

## 2. Qué dato falta en ese momento

| Dato de Piso | ¿Lo tiene Quirófano? | Qué se hace |
|---|---|---|
| Nombre, afiliación, agregado, edad, sexo | Sí | Pasa |
| Diagnóstico: código y complemento | Sí, obligatorios en la solicitud actual | Pasa. Una solicitud vieja sin complemento usa `app.complemento_heredado` |
| **Lado**, si el código lo admite | **No** | **Bloquea hoy**: `fn_ingresar_paciente` lanza «Falta el lado». Ver §3 |
| Crónicas, alergias, anticoagulante | No | Ya hay salida: nacen `preguntar_cronicas`, `preguntar_alergias`, `preguntar_anticoagulante` |
| Imagen de la lesión (1129) | No | La exige el embudo, no la función de ingreso. Queda por completar |
| Cama | No | «Espera cama» |
| Imagen del resultado | No | Pendiente `rx_control`, como hoy |

El lado nunca se deduce del complemento en silencio: se muestra el texto y el residente lo confirma. Mejora aparte: pedir el lado en la solicitud de consulta externa.

## 3. Cómo se marca incompleto

Sin estado nuevo y sin reutilizar columnas:

- Columna nueva y nula `estancias.ingreso_de_cirugia_id`, con llave compuesta a la cirugía del mismo paciente y servicio. Dice de qué cierre nació; nadie más la usa.
- Valor nuevo de `tipo_pendiente`: `anotar_lado`. Para la imagen, reutilizar `rx_lesion`, comprobando antes que su regla de protocolo no lo cierre ni lo oculte.
- **«Por completar» se calcula**: `ingreso_de_cirugia_id` no nulo y algún pendiente abierto de esos tipos. Al contestar el último, desaparece solo.
- El permiso para dejar `lado` nulo va en una marca local de la transacción, como `app.complemento_heredado`. Ningún cliente puede ponerla.

No se toca el significado de `estado`, `estado_motivo`, `cama`, `ingresado_por` ni `requiere_protocolo`. `lado` nulo hoy significa «no aplica»; con `anotar_lado` abierto significa «falta». Hay que revisar los impresos que lo leen.

Completar usa las operaciones que Piso ya tiene para cada pregunta. `fn_corregir_diagnostico` ya recibe el lado.

## 4. Casos

| Caso | Regla |
|---|---|
| Ambulatoria | No genera ingreso |
| Ambulatoria que se queda | Se cambia el destino en el cierre. Después de cerrar, «Se quedó internado» llama a la misma función |
| Con ingreso que se va | Destino `casa`. Después de cerrar, retira el ingreso solo si nadie lo tocó |
| Ya internado, mismo servicio | Se liga a esa estancia y se pregunta «¿Cómo sale?». Hay que detectarlo **al abrir** el cierre: `cirugias.estancia_id` puede venir vacío |
| Internado en otro servicio | `fn_ingresar_paciente` lanza un error que tiraría el cierre. Se revisa antes: se cierra, no se crea ingreso y se avisa a Piso |
| Defunción | Pendiente de Ángel. Propuesto: entra y egresa con `defuncion` en el mismo acto, sin espera de cama ni pendientes. Hoy el cierre no tiene cómo registrarla |
| Suspendida o cancelada | `fn_suspender` no crea nada |
| Dato corregido | El ingreso no copia sangrado ni procedimiento: se leen de la cirugía. Cambiar la hora de salida no mueve el ingreso solo |
| Cierre anulado, ingreso sin tocar | Se retiran los dos en la misma transacción |
| Cierre anulado, con cama o datos | Se rechaza; primero Piso egresa o el jefe retira por error |

**«Anular cierre» y «Corregir cierre» no existen en la base.** Están descritos en `quirurgico.md` pero sin función. Los casos 9 y 10 y «Corregir un dato» de la maqueta dependen de construirlos. `fn_anular_ingreso` sí existe: 15 minutos, quien ingresó o el jefe.

«Sin tocar» = sin cama, sin pendientes resueltos, sin laboratorios ni notas posteriores al ingreso.

El destino real va en una columna nueva, `cirugias.destino_tras_cirugia`. `modalidad` se queda como lo que pidió la solicitud, para poder comparar.

## 5. Riesgos

1. **Que un fallo de Piso impida cerrar.** Los casos conocidos se revisan antes. Ante un error inesperado, el ingreso corre en un bloque con `exception`: la cirugía se cierra y queda visible «Falta ingresarlo», con reintento.
2. **Bloqueo cruzado.** El cierre toma cirugía y luego paciente; el ingreso posquirúrgico toma paciente y luego cirugía. Hay que fijar un solo orden (paciente primero) y probar los dos a la vez.
3. **Cierre tardío.** Con `ingreso_en` en el pasado, un censo de las 07:00 ya guardado no lo tendrá. Si pasó el tope del cierre, el destino no viene puesto: se pregunta, porque quizá ya se fue.
4. **Reingreso el mismo día.** Un egreso posterior a la salida de quirófano hace fallar `fn_ingresar_paciente`. Se revisa antes.
5. **Cuentas.** Suben ingresos y pacientes en espera de cama. Es correcto, pero el jefe debe saberlo.
6. **Quién lo creó.** `ingresado_por` será quien cerró, y por eso podrá anularlo 15 minutos.
7. **Servicios sin Argus.** Sus cirugías viven en `cirugias_otros_servicios`, sin Piso: no generan ingreso.

## 6. Hallazgo aparte

El ingreso posquirúrgico toma como cirujano a quien **cerró** (`coalesce(v_cx.cerrada_por, …)`, 1140, línea 305), no a quien operó (`cirujano_id`). El censo muestra lo mismo (líneas 769 y 994). La regla del 29-nov es que el tratante sea quien operó: si cierra un residente, el tratante queda vacío y el censo lo muestra a él como cirujano. La vía propuesta aquí no usa ese camino para el tratante, pero el censo sí mostraría al cirujano equivocado.

## 7. Pruebas SQL mínimas

Dos unidades sembradas y la vecina sin ver nada. Además: cada caso de §4, cierre repetido con la misma clave y con otra, dos cierres simultáneos, código con y sin lado, cierre tardío, reingreso, y que `censo_del_dia` muestre la espera y «por completar».
