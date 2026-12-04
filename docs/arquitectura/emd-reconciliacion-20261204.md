# EMD · conciliación de fuente y publicación

Propuesta: `CHG-EMD-RECONCILIACION-20261204` · revisión del modelo: `2026-12-04.emd-reconciliacion.1`.

Este cambio documenta rutas presentes en la fuente privada del editor leída el 4 de diciembre de 2026. La captura contiene 17 archivos de fuente; su modificación informada es del 3 de diciembre. El original, su integridad y respaldo permanecen en el expediente privado. La fecha de captura no se presenta como fecha de publicación o de envío.

La revisión del atlas de noviembre describía los contratos de guardado y mejora continua. La fuente observada contiene además `OfficeAccess.gs`, `OfficePilot.gs` y `RosterInvitations.gs`. Se registra esa evolución sin atribuirla retrospectivamente al alcance de las propuestas anteriores, sin publicar fuentes privadas y sin alterar el comportamiento del sistema.

## Alcance observado

| Elemento | Evidencia de código | Límite de la conclusión |
| --- | --- | --- |
| `OfficeAccess` | Gestión de miembros, acceso, recuperación, progreso y avisos; llamadas a MailApp | No acredita propiedades habilitadas, consentimiento o correos entregados |
| `OfficePilot` | Vinculación de piloto, participante y convocatoria al ámbito privado | No acredita activación del piloto ni aceptación humana |
| `RosterInvitations` | Vista previa, lotes, recibos, conciliación, remitente y proveedores | No acredita por sí mismo el estado de un lote real |
| MailApp | Servicio de correo integrado de Apps Script | Un acuse de solicitud no demuestra recepción |
| Gmail OAuth | Adaptador de remitente con `gmail.send` | Conexión, consentimiento y habilitación efectivos pendientes de recibo |
| Microsoft Graph | Adaptador opcional con lectura de identidad y `sendMail` | Código opcional presente; no se declara habilitado ni utilizado |
| Manifest | Declara `script.send_mail` y `script.external_request`, además de los scopes previos | Declaración de scopes distinta de consentimiento y de permisos OAuth del proveedor |

Los módulos pertenecen a `GAS-EMD`, el backend existente. No se registran como nuevos deployments. `EXT-GMAIL` se conserva; se distinguen el servicio MailApp y el proveedor opcional Microsoft Graph. El almacén lógico sigue siendo `SHEET-EMD`: este registro no afirma que cada tabla sea un archivo físico distinto.

## Diagrama de las rutas de código

Todas las flechas siguientes representan rutas observadas en fuente. Ninguna certifica ejecución en producción.

```mermaid
flowchart LR
    UI[SYS-EMD · interfaz privada] --> GAS[GAS-EMD · backend existente]
    GAS --> DATA[SHEET-EMD · datos y recibos privados]
    GAS --> MAIL[EXT-GOOGLE-MAIL · MailApp]
    GAS --> GMAIL[EXT-GMAIL · OAuth Gmail]
    GAS -. Adaptador opcional .-> GRAPH[EXT-MICROSOFT-GRAPH]
```

## Contratos y preservación

- `CTR-EMD-OFFICE-ACCESS`: separa acceso, recuperación, piloto y aviso. Las comprobaciones no reinician evaluaciones ni generan enlaces reales.
- `CTR-EMD-ROSTER-MAIL`: separa configurar/conectar remitente, habilitar envío, revisar lote, enviar y conciliar recibos. Un resultado incierto se concilia antes de cualquier reintento.
- `CTR-EMD-RECONCILIATION-RECEIPT`: exige evidencia independiente para código integrado, fuente del editor, versión publicada, configuración y aceptación humana.

Se preservan los IDs y las reglas de `CTR-EMD-INVITES`, `CTR-EMD-RUNTIME-MODE` y `CTR-EMD-CONTINUOUS-ADMIN`. Sus restricciones de no ampliar permisos siguen describiendo el alcance de aquellas propuestas. Esta conciliación registra los scopes y adaptadores que la fuente posterior declara; no concede permisos, habilita funciones ni constituye aprobación de un lote de correo.

La recuperación e idempotencia se validan con datos sintéticos, comprobación de persistencia y recibos. Una operación no se considera confirmada si los datos no se guardaron. Las incidencias y pruebas operativas detalladas se conservan en el expediente privado.

## Cierre y pendientes

Para acreditar la publicación se necesita el recibo verificable del deployment original: versión publicada, respaldo privado íntegro, fuentes leídas de vuelta, correspondencia entre build del frontend y `getAccess.release`, y comprobación de configuración y almacén sin secretos. Un HTML equivalente, HTTP exitoso, PR integrado o acuse de correo aislado no cubre esos criterios.

El registro técnico distingue solicitud aceptada por proveedor, entrega, apertura, respuesta y aceptación humana. El uso del sistema y la existencia de resultados no sustituyen una aceptación que nadie haya expresado. Los pendientes humanos mantienen responsable y siguiente paso en el expediente privado; este atlas no publica nombres, destinatarios ni respuestas.

Esta rama solo prepara el atlas. Sus checks validan modelo y vistas; no son pruebas de producción. La integración posterior del commit en el consumidor EMD se acredita por separado. No se ejecutan envíos, mutaciones de negocio, cambios de ACL ni activación de proveedores desde este trabajo.

## Verificación y reversión

Ejecutar generación y comprobación determinista del atlas, las pruebas del repositorio, los verificadores de portal/accesos/obra y `git diff --check`. Registrar los resultados efectivos en el PR; no marcar una prueba como realizada por enumerarla aquí.

Revertir el commit documental y regenerar las vistas permite retirar esta conciliación. No restaurar datos sobre trabajo posterior ni cambiar código publicado, permisos o configuración de correo como efecto de esa reversión. Las fuentes originales y los recibos privados se conservan.
