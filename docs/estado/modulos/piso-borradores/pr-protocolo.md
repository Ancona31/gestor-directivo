## Qué cambia

«Completar protocolo» ya no guarda sobre lo que otra persona capturó mientras se contestaba. Usa la misma regla, los mismos avisos y las mismas piezas del #364.

- **Cubre todo lo que se guarda ahí:** VPO, VPA, laboratorios y estudios (electrocardiograma y tórax).
- **Si otra persona cambió algo**, al retomar el embudo o con la pantalla abierta: se dice qué («Ya contestaron la VPO · Ahora: Apto con recomendaciones»), lo contestado sigue ahí y el primer guardado no pasa; con otro toque, sí. Un borrador que no dice qué se veía avisa igual.
- **Si con lo ajeno el protocolo quedó completo**, lo contestado sigue a la vista: se guarda con otro toque o se deja con «Aún no».
- **Si no se pudo leer lo de ahora**, se dice y no se guarda.
- **Si nadie cambió nada**, igual que antes: ni un toque más.
- **La valoración viaja con el pendiente que se vio** (`p_pendiente`), que la base ya acepta. Si no se pudo leer qué pendiente está abierto, es un error y no se guarda sin él.

Además, `e2e/borrador-retomado.spec.ts` espera el motivo del manejo conjunto tal como se escribió, con su mayúscula, como lo dejó el #347 (en `develop` fallaban dos pruebas por eso).

Sin migraciones.

## Lo que queda

Entre la lectura y el guardado queda un momento corto (de 22 a 43 ms medidos en «Grave», en local; aquí no se midió). Un cambio ajeno justo ahí:

| Dato | ¿La base lo rechaza? | Función |
| ---- | -------------------- | ------- |
| VPO y VPA | sí, si otra persona ya cerró ese pendiente, y dice quién. No, si capturó «No apto» (el pendiente sigue abierto) o si no había pendiente abierto | `fn_capturar_valoracion` |
| Laboratorios | no: agrega otra toma | `fn_capturar_bateria` |
| Electrocardiograma y tórax | sí, si otra persona ya cerró ese pendiente. Si solo registró la solicitud, un «Se tomaron» que llega ahí lo cierra | `fn_decidir_pendiente` |

Cerrarlo pide una migración, que no va aquí.

## Cómo se probó

- `e2e/protocolo-sin-pisar.spec.ts` (nueva, dos personas): 18 de 18. Cambio ajeno antes y después de retomar, sin cambio, borrador sin lo que se veía y sin poder leer. En `1ad2bc406` fallan 13 y pasan las 5 «sin cambios».
- Vecinas, sobre `develop` a7c0359c5: 146 de 150, con `borrador-retomado` completa. Una falla porque abre WebKit, que no está instalado donde se corrió (`labs-bateria.spec.ts:556`), y 3 se omiten solas. Las demás: `fondo-protocolo-anular`, `ingreso`, `ingreso-ronda2`, `ingreso-por-completar`, `labs-bateria`, `resultado-del-valorador`, `dia-del-servidor`, `censo-pantallas`, `valoracion-cierre`, `atras-al-dia`, `iniciar-protocolo` y `preanestesica-para-todos`.
- 5103 pruebas unitarias: 5101 en la corrida completa y 2 ajenas a este cambio que pasaron del límite de 5 s con la máquina cargada; solas, pasan.
- Tipos, lint sin errores y `build`. `verificar`, tipos y lint pasan también unida a `develop` 78f44a709; las pruebas de navegador no se repitieron ahí.
- Solo en Chromium.

## Conteo de toques (si es flujo de médico o residente)

| Flujo | Antes | Después |
| ----- | ----- | ------- |
| «Completar protocolo», si nadie cambió nada | igual | igual |
| Si otra persona cambió algo de lo que se guarda | se guardaba encima | uno más: volver a tocar |

## Frontera y datos

- [x] Sin integración, scraping ni envío automático a PHEDS u otro sistema del IMSS.
- [x] Solo datos ficticios; ningún dato real de pacientes.
- [x] Sin secretos ni archivos `.env` (salvo `.env.example`).

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01SFKuRTpUWrqjzvWLP2onoG
