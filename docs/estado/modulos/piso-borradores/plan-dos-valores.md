# Plan: el mismo estudio con dos valores en una captura

Sin código todavía; va después del 347. Leído en develop hasta el 350.

## Resumen

1. **Es más grave que la pantalla.** Probado en una base local con datos ficticios: en una toma con Hb 12, creatinina 1.0, «Hgb 8» y «Glucemia 260», no sale aviso ni se detiene. La app solo juzga lo que está en su renglón.
2. **Cómo se llega hoy:** la captura ya rechaza «Hgb» y «Glucemia» con número, pero «Corregir» un estudio agregado sí deja ponerle ese nombre. También cuentan los guardados antes del 319 y los que no tienen renglón («Ácido úrico» y «Acido urico»).
3. **Falla parecida:** con creatinina 1.0 y «Creat 4» en la misma toma, la ficha y el pase toman el 4 como el valor «anterior».
4. **Regla nueva:** mismo estudio y misma captura, con valores distintos: se ven los dos, juntos, con «No coinciden». Para avisar y detener cuenta el peor.
5. **Dónde se arregla:** la regla va en una sola función de la base. Las lecturas siguen dando `valor` (el peor) y agregan `valores` (todos). Así, una pantalla sin tocar enseña el que detiene, nunca el que tranquiliza.
6. **Dueño:** casi todo es de Piso. Quirófano recibe el freno sin cambios en sus archivos; conviene que lo revise. `src/tipos/bd.ts` es de Base. Material y Acceso: nada.
7. **Tamaño:** un PR mediano con una migración, unos 15 archivos de Piso, pruebas SQL con dos hospitales, unitarias y una e2e.
8. **Decidido:** ver el final.

## Qué cuenta como «el mismo estudio»

- Con renglón propio (Hb, TP, plaquetas, glucosa, TSH, creatinina, INR, TTPa, PCR, procalcitonina): lo que reconoce `app.estudio_de_nombre` (319).
- Sin renglón: mismo nombre sin contar mayúsculas, acentos ni signos (`app.lab_nombre_normal`).
- Misma captura = misma batería. En lo viejo sin batería, misma hora de toma.
- Mismo valor escrito dos veces: se ve uno, sin aviso. Se compara en la misma unidad (1.2 = 1.20; la PCR, convertida).
- Con otra unidad, o sin número («positivo»): se ven aparte y con aviso, y no se juzgan. La PCR sí se convierte entre mg/L y mg/dL. Hoy no hay unidades reconocidas para Hb, TP, plaquetas, glucosa y TSH: hay que agregarlas (g/dL, s, /µL, mg/dL, µUI/mL).
- La glucosa capilar no se junta con la glucosa: Ángel dijo «Solo avisa».
- «Hemoglobina total» y otros nombres dudosos no se juntan solos: la captura ya pregunta cuál es.
- Lo anulado no cuenta. Al anular o corregir uno de los dos, el aviso se quita.

El peor: el más bajo en Hb y plaquetas; el más alto en TP. En glucosa y TSH, que tienen dos límites, el que esté en el nivel más grave; si empatan, el más alejado del rango. En los demás, el fuera de rango más alejado.

## Base de datos (Piso; número de migración, del PM)

| Función | Qué hace hoy | Qué cambia |
|---|---|---|
| nueva `app.labs_de_captura(...)` | — | Junta los dos orígenes, normaliza y da `valor`, `valores`, `no_coinciden`. Filtra por el servicio de la sesión; en disparadores, por el del renglón |
| `censo_labs_vigentes` | Último de cada básico, solo de `laboratorios` | La usa. De aquí salen semáforo, vigencia, protocolo y formatos |
| `censo_reglas` | Copia de la anterior, para el Censo | La misma regla; prueba de que las dos dan igual |
| `labs_ultimos` | Los dos últimos; confunde la pareja con el «anterior» | Un punto por captura, con sus `valores` |
| `labs_graves` | Juzga un valor | Juzga el peor; el texto dice los dos: «Hb 8 y 12 (no coinciden), menor de 10» |
| `labs_graves_dejan_pendiente`, `labs_avisos_graves` | Solo se disparan con `laboratorios` | También al agregar, corregir o anular en `laboratorios_personalizados`, sin duplicar el pendiente ni el aviso |
| `labs_excepcion_terminar`, `fn_deshacer_bateria` | Leen los vigentes | Sin cambio propio; se prueban |
| `bateria_resultado_json` | Da todo, separado en `valores` y `otros` | Marca los que no coinciden |
| `baterias_de` | Igual | Igual; «vigente» en los dos |
| `censo_labs_personalizados` | Tres últimos por `lower(nombre)` | Agrupa por nombre normal, con sus `valores` |
| `fn_corregir_laboratorio_personalizado` | — | Ya va en el PR chico (1423) |
| `entradas_de_estancia`, `historico_laboratorios` | Dan todos los renglones | Sin cambio |

## Pantallas e impresos

| Lugar | Archivo y punto | Hoy | Tocaría |
|---|---|---|---|
| Reglas comunes | `dominio/historico-labs.ts`: `armarHistorico`, `tendenciaEnFila`, `ultimoLab` | Dos celdas en la toma; la tendencia usa la primera | Marca de «no coinciden»; tendencia contra el peor; reconocer los 10 nombres, no 5 |
| Histórico | `_piso/HistoricoLaboratorios.tsx` | La tabla ya enseña los dos, sin aviso; la gráfica y «último» usan uno | Aviso; dos puntos en la misma hora |
| Histórico impreso | `pdf/plantillas/historico-labs.tsx` | Los dos, sin aviso | Aviso en texto (sirve en blanco y negro) |
| Ficha: mosaicos | `_piso/Ficha.tsx`: `Laboratorios`, y el resumen con Hb y TP | Uno | Los dos y el aviso |
| Ficha: capturas | `_piso/LabsPorBateria.tsx` | Los dos, en renglones separados | Juntarlos y avisar; «Corregir» y «Anular» siguen ahí |
| Pase: tarjeta | `dominio/pase/pase.ts` `labsClave`; `hoy/pase/TarjetaPase.tsx` | Uno | Los dos |
| Pase: historial | `dominio/pase/historial.ts:223` | **Escoge el primero** | Los dos |
| Pase: resultados | `dominio/pase/resultados.ts:49` | **Escoge el primero** | Los dos; `ultimoFuera` con el peor |
| Censo | `censo/Censo.tsx`: columnas Hb y Laboratorios; `dominio/censo/labs-no-basicos.ts` | Uno | Los dos; ordenar por el peor |
| Alertas y semáforo | `dominio/censo/reglas.ts` `alertasLaboratorio`, `avisosProgramacion`; `semaforo.ts` `labsGraves` | Juzgan uno | El peor; mismo texto que la base |
| Embudo de protocolo | `censo/ingreso/EmbudoProtocolo.tsx:354` | Uno | Los dos |
| Pendientes | `dominio/censo/resultado.ts` `piezasDeLabs`; `_piso/ResultadoDePendiente.tsx` | Si el pendiente pide un estudio, **el otro no sale** | Los dos |
| Entrega | `dominio/censo/salidas.ts` `tieneTexto` | Uno | Los dos |
| Censo impreso | `datos/censo/impreso.ts` `lab`; `pdf/plantillas/censo.tsx` | Uno | «Hb 8.0▼ / 12.0 no coinciden»; revisar que quepa |
| Hojas y formatos | `dominio/formatos.ts:804`; `pdf/plantillas/formatos/hojas.tsx:874` | Uno | Los dos. Es un documento que se firma: no debe salir uno solo |
| Quirófano, colegiada y mesa | `colegiada_labs_de`, `mesa_protocolo`, `cola_piso`, `ms_cola`, `programar_paciente` leen las funciones de arriba | Solo dicen «Laboratorios alterados» o el motivo | Nada en sus archivos: el freno y el texto llegan solos. Correr sus pruebas |
| Solicitud externa | `solicitud_externa_estudios` | Guarda fechas, no valores | Nada |
| Valoraciones | El semáforo de VPO y VPA lee los mismos laboratorios | Uno | Nada propio: sale del semáforo |

`src/` y `src/app/(personal)/` se omiten. Todos esos archivos son de Piso, según `docs/estado/modulos/piso.md`.

## Pruebas

- SQL con dos hospitales: Hb 12 y «Hgb 8» detiene, avisa y deja un solo pendiente; glucosa 100 y «Glucemia 260» también; al anular el malo se libera; valores iguales no avisan; la capilar no detiene; el vecino no ve ni cambia nada.
- La misma tabla de casos en SQL y en TypeScript, como ya hace el 319.
- Unitarias por cada renglón de la tabla de pantallas; e2e corta: ficha, Censo, pase y programar.
- 1486, 1487, 999 y las de Quirófano que leen el semáforo.

## Riesgos

- `censo_labs_vigentes` y `censo_reglas` se llaman por cada paciente del Censo: medir el tiempo antes y después.
- Al aplicarla, algún paciente que hoy sale «listo» puede quedar detenido por un dato viejo. Es lo correcto, pero hay que decirlo en el PR. Los avisos y pendientes no se crean hacia atrás.
- Choca con lo que toque `Ficha.tsx`, `Censo.tsx` y `TarjetaPase.tsx`: empezar cuando entren el 339, el 347 y el 97.

## Decidido (el PM aceptó el plan)

- «Hgb 8» sola, sin Hb en su renglón, también detiene.
- La glucosa capilar sigue solo avisando.
- Con la misma hora, gana la última captura.
- Basta el aviso «No coinciden»: no nace un pendiente nuevo.
- Solo se juntan nombres que sin duda son el mismo estudio y con la misma unidad. Ante la duda se ven aparte y se avisa.
- Si un paciente pasa de «listo» a detenido, el jefe ve qué valor lo detiene y de qué día.
- Una cirugía ya programada no se quita sola.
- Antes de unir el PR, decirle al PM qué verá el jefe.
- «Corregir» sale antes, en un PR chico (1423, `piso/corregir-sin-duplicar`). Este PR va después del 347 y del 97. Quirófano revisa los dos.

## De la revisión del 355 (Quirófano, 27-dic): entra en el PR grande
- Cerrar la excepción: un renglón dudoso guardado como texto que después recibe un número.
- Texto más claro al rechazar «> 5» o «9,5» en un nombre seguro ya guardado: «escríbelo en su renglón, solo el número».
- Al corregir con un nombre dudoso nuevo, poder contestar ahí mismo qué estudio es.
