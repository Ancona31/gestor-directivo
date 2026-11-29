# Propuesta: acceso del personal (para decidir con Ángel)

Estado: propuesta del orquestador. Nada de esto está decidido salvo lo marcado como "ya decidido".

## El problema en una frase

El enlace personal es cómodo, pero quien lo tenga entra **como esa persona** y puede mover el censo. Hay que subir la seguridad sin volverlo un trámite.

## Ya decidido

- El único con cuenta (correo y contraseña) es el jefe.
- Médicos de base y residentes entran con un enlace personal, sin contraseña.
- El enlace no caduca; muere si el jefe lo regenera o le quita el acceso.
- Dar de baja a alguien cierra sus dispositivos y no afecta a los demás.

## Qué puede salir mal

| Situación | Qué pasa hoy |
|---|---|
| Un residente reenvía su enlace a un compañero o a un grupo | El otro entra con su nombre; nada lo frena ni avisa |
| El enlace queda en un chat viejo o en un teléfono prestado o perdido | Sigue sirviendo meses después |
| Alguien abre el enlace en muchos dispositivos | Sin límite; solo se ve si el jefe abre la ficha |
| Un teléfono se queda desbloqueado en el piso | La sesión no se cierra sola |
| Un residente termina su rotación | Entra hasta que el jefe lo dé de baja |

## Principio que propongo

El enlace sirve **una vez por dispositivo**: es la llave para registrar un teléfono, no una contraseña que se teclea cada día. Lo que protege el día a día es el teléfono registrado. Así un enlace reenviado deja huella (aparece un dispositivo nuevo) y se puede frenar.

## Decisiones que necesita el módulo

### 1. Dispositivos por persona

- **A (recomendado): máximo 2** (teléfono y una computadora). Al registrar el tercero, se le pregunta cuál cerrar. Un enlace reenviado saca al dueño o no entra.
- B: sin límite, solo avisar al jefe.
- C: 1 solo dispositivo.

### 2. Dispositivo nuevo

- **A (recomendado): entra y avisa.** El jefe recibe "Dr. X registró un dispositivo nuevo" y la persona lo ve en su inicio ("¿No fuiste tú? Cerrar").
- B: entra, sin avisos.
- C: el dispositivo nuevo queda en espera hasta que el jefe lo aprueba (más seguro; de noche o en guardia deja a alguien sin acceso).

### 3. Enlace ya usado

- **A (recomendado): se apaga al llegar al máximo de dispositivos.** Para registrar otro, el jefe toca "Regenerar". El enlace guardado en un chat deja de servir.
- B: sirve siempre (lo actual).

### 4. Bloqueo del teléfono dentro de la app

- **A (recomendado): usar el del teléfono.** Al abrir la app tras un rato sin uso, pide huella, cara o el código del teléfono (passkey del dispositivo). No hay contraseña que recordar. Si el teléfono no lo admite, cae a un PIN de 4 dígitos propio.
- B: PIN de 4 dígitos para todos.
- C: nada; basta con tener el teléfono.

### 5. Cierre por inactividad

- **A (recomendado): se bloquea a los 15 minutos sin uso** (pide huella o PIN, no el enlace) y **se cierra a los 30 días sin entrar**.
- B: nunca se cierra.
- C: se cierra cada mes para todos (hay que regenerar enlaces mensualmente).

### 6. Residentes rotantes

- **A (recomendado): fecha de fin opcional** al dar de alta ("rota hasta el 31 de enero"); ese día su acceso se apaga solo y el jefe recibe aviso una semana antes.
- B: baja manual.

### 7. Qué puede hacer cada quien

Hoy todo el personal captura todo lo del censo. Propuesta: mantenerlo así (menos fricción) y dejar **solo al jefe**: configuración, plantilla, accesos, deshacer egresos después del corte y cambiar a mano datos de identidad ya confirmados. ¿O el residente debe tener algo más restringido (por ejemplo, no egresar por defunción sin médico de base)?

### 8. Huella de cada acción

Ya se guarda quién, cuándo y desde qué dispositivo. Propuesta: que la ficha del paciente muestre "último cambio: Dr. X, 10:42" y que el jefe tenga una vista "actividad de hoy por persona" para detectar usos raros sin leer bitácoras.

### 9. Alertas automáticas al jefe

- **Recomendado:** dispositivo nuevo; mismo usuario activo en dos lugares a la vez; actividad de alguien marcado ausente o de vacaciones; muchos cambios en pocos minutos.

### 10. Cuenta del jefe

- Alta inicial: **recomendado** un enlace de instalación de un solo uso que genera quien despliega la plataforma; el jefe pone su correo y contraseña.
- Recuperación: por correo (requiere el dominio de envío).
- Segundo factor: **recomendado** passkey del teléfono (huella o cara) en vez de códigos; es la cuenta que lo controla todo.
- ¿Un jefe suplente con los mismos permisos cuando el titular está ausente?

### 11. Dispositivos compartidos (computadora del piso, quirófano, kiosko, pantalla)

Siguen con enlace por servicio. En la computadora del piso cada quien elige su nombre; propuesta: que ahí se pida el PIN personal al capturar, para que la autoría sea real.

## Cómo se siente para el médico (con las recomendaciones)

1. Recibe su enlace (después, por Telegram).
2. Lo toca: el teléfono queda registrado y le pide confirmar con su huella.
3. Desde entonces abre la app y entra; si pasaron 15 minutos, huella.
4. Si cambia de teléfono, le pide al jefe un enlace nuevo.

No hay usuario ni contraseña en ningún momento.

## Costo de construir

- 1, 2, 3, 5, 6, 8 y 9: cambios sobre lo que ya existe (tablas de sesiones de dispositivo y auditoría).
- 4 (huella o cara): es lo más nuevo; usa el estándar de passkeys del navegador. Hay que probarlo en los teléfonos reales del servicio.
- 10: pantallas nuevas de alta y recuperación; depende del correo.
