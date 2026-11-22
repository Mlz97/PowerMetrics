# Protección de datos: inventario para Facilita RGPD

Qué datos personales trata PwrMetrics, para qué y durante cuánto tiempo. Sirve para rellenar la herramienta **Facilita RGPD** de la AEPD (https://www.aepd.es → Herramientas → Facilita RGPD), que genera las cláusulas informativas (la política de privacidad) y el registro de actividades de tratamiento.

Este documento describe lo que hace el código; no es asesoramiento legal. Si el código cambia (cuentas de usuario, rankings públicos, analítica, otro proveedor), hay que actualizarlo y volver a pasar por la herramienta.

## Responsable

| Campo | Valor |
|---|---|
| Responsable del tratamiento | _Pendiente: nombre o razón social, NIF, dirección_ |
| Contacto para ejercer derechos | _Pendiente: email_ |
| Delegado de protección de datos | No obligatorio a priori (no hay tratamiento a gran escala ni de categorías especiales); confirmarlo en la herramienta |

## Tratamiento: análisis de series por vídeo

| Pregunta | Respuesta |
|---|---|
| Finalidad | Calcular métricas de entrenamiento (repeticiones, velocidad, potencia, altura de salto) a partir de un vídeo que sube el usuario, y guardarlas en su historial |
| Base jurídica | Ejecución del servicio que el usuario solicita al subir el vídeo (art. 6.1.b RGPD) |
| Interesados | Personas que usan la web sin cuenta; también pueden aparecer terceros en el fondo del vídeo |
| Menores | _Pendiente: decidir edad mínima y decirlo en la política_ |

### Datos

| Dato | De dónde sale | Conservación |
|---|---|---|
| Vídeo original | Lo sube el usuario | Se borra en cuanto termina el análisis, con éxito o con error |
| Vídeo anotado (generado por el análisis) | Servicio de análisis | Se borra junto con el original; el usuario no lo recibe |
| Carga (kg), peso corporal, altura | Los introduce el usuario | Mientras exista la sesión (sin plazo de borrado hoy) |
| Métricas calculadas (reps, velocidad, potencia, altura de salto, fecha) | Calculadas | Mientras exista la sesión (sin plazo de borrado hoy) |
| Identificador anónimo de cliente (cookie `pwr_cid`) | Lo genera el servidor | Cookie de 365 días; en la base, ligado a cada sesión |
| Dirección IP | Conexión | Solo en memoria del servidor, para el límite de peticiones por IP; no se guarda en disco |

- **No hay cuentas** ni nombre, email o teléfono.
- **No se usa el vídeo para identificar a nadie.** El modelo de pose (MediaPipe) solo localiza articulaciones para medir ángulos y desplazamientos. No es un tratamiento biométrico de identificación (art. 9 RGPD), pero conviene confirmarlo al rellenar la herramienta.
- Las preferencias de la web (perfil, idioma) se guardan en el `localStorage` del navegador del usuario, no en el servidor.

### Cookies

| Cookie | Tipo | ¿Necesita consentimiento? |
|---|---|---|
| `pwr_cid` | Técnica: identifica al navegador para que vea solo su historial | No (estrictamente necesaria para el servicio pedido) |

No hay cookies de analítica ni de publicidad.

### Destinatarios y encargados

| Quién | Qué recibe | Notas |
|---|---|---|
| Proveedor del VPS | Todo lo anterior, al alojar el servidor | _Pendiente: proveedor y país del centro de datos (mejor dentro de la UE)_ |
| Google Fonts | IP del visitante al cargar las fuentes | Transferencia evitable: alojar las fuentes en el propio servidor (ver `PENDIENTES.md`) |

No hay cesiones a terceros ni transferencias internacionales una vez alojadas las fuentes en el propio servidor.

### Seguridad

- HTTPS en todo (Caddy).
- La base de datos y el servicio de análisis no se publican fuera de la red interna de Docker.
- Límite de peticiones por IP.
- El vídeo solo existe en disco mientras se analiza.

## Derechos de los interesados

Como no hay cuenta, la sesión se identifica por la cookie `pwr_cid`. Hoy no hay botón para borrar el historial: atender una solicitud de supresión exige borrar a mano las sesiones de ese identificador. _Pendiente: añadir "Borrar mi historial" en la web._

## Pendiente antes de publicar la política

- [ ] Rellenar Facilita RGPD con este inventario y publicar las cláusulas en la web (enlace "Privacidad" del pie).
- [ ] Datos del responsable, proveedor y país del VPS.
- [ ] Alojar las fuentes en el propio servidor.
- [ ] Plazo de conservación de las métricas (p. ej. borrar sesiones sin actividad tras N meses).
- [ ] "Borrar mi historial" en la web.
