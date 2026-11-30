# Informe de etapa: Analítica y recursos con identidad temporal

**Fecha:** 30 de noviembre de 2026.  
**Alcance:** conexión segura de Google, comprobación de fuentes reales y revisión del dashboard administrativo.

## Necesidad

La plataforma necesita conocer su crecimiento y sus recursos sin aumentar innecesariamente el consumo ni exponer credenciales. Google impide crear claves privadas permanentes en este proyecto. Se aprovechó la configuración de identidad federada que preparó el usuario, conservando esa protección.

## Trabajo realizado

Se adaptó la conexión para que Vercel presente una identidad temporal a Google y obtenga acceso limitado mediante la cuenta de lectura existente. Las bibliotecas oficiales administran el intercambio y la renovación. Las páginas públicas no reciben estos tokens. El entorno Preview sigue excluido.

Se configuraron las variables locales y un comando para renovar la identidad de desarrollo sin copiar claves al chat, sobrescribir otras credenciales ni publicar. Las plantillas de configuración y las instrucciones técnicas ahora explican este procedimiento.

Se conservaron los cinco módulos del dashboard, la caché compartida, el historial, las alertas y el simulador. Se mejoró la explicación de consultas bloqueadas y de informes sin visitas. Las cuotas gratuitas verificadas pueden mostrarse aunque su consumo sea desconocido; no se inventa un porcentaje de utilización.

También se corrigió un caso de navegación: con permiso del visitante, regresar del workspace a una página pública vuelve a registrar esa visita una sola vez. Las páginas privadas continúan excluidas. Las instrucciones se actualizaron en las guías de administración y de colaboradores según su público.

## Conexiones verificadas con datos reales

| Fuente | Resultado comprobado |
| --- | --- |
| Identidad Vercel y Google | Se obtuvo una identidad temporal de desarrollo mediante Vercel CLI; Google aceptó el intercambio y la cuenta de lectura. |
| Google Analytics | La API respondió correctamente y aceptó la dimensión de público/colaboradores. No hay vistas registradas en el intervalo consultado. |
| Firebase: metadatos | Se confirmó la elegibilidad gratuita de Firestore, su región y que la facturación está deshabilitada. |
| Firebase: consumo | Cloud Monitoring rechazó las consultas con HTTP 403 y explicó que exige facturación habilitada. No se activó. |
| Cloudinary | La API devolvió el plan Free y sus datos reales de uso y créditos. |
| Vercel | Se confirmaron plan Hobby y estado READY del último despliegue. FOCUS no encontró cargos disponibles para el intervalo; eso no confirma consumo ni costo cero. |

Las cifras privadas permanecen en un agregado local ignorado por Git. No se incluyen credenciales, correos de cuentas de servicio ni identificadores internos en este informe.

## Por qué Google Analytics todavía no tiene datos

Se inspeccionó el HTML de la web actualmente publicada. No contiene el identificador de medición, la etiqueta de Google ni el componente de consentimiento incorporados en esta implementación local. Por tanto, ese HTML todavía no puede recopilar visitas con el nuevo sistema.

La conexión de lectura a Google Analytics sí está comprobada. La recepción de eventos nuevos requiere publicar posteriormente el etiquetado con autorización, recibir visitas que acepten la medición y respetar el tiempo de procesamiento del proveedor. No se enviaron eventos ficticios a la propiedad para forzar números.

## Cómo se utiliza

El administrador abre **Analítica y recursos**, selecciona las fechas y revisa la procedencia y la fecha de cada dato. El tráfico usa el intervalo seleccionado; las cuotas mantienen sus propios periodos de renovación.

Por ejemplo, si Firestore muestra una franquicia diaria confirmada pero el consumo aparece desconocido, no significa que no se hayan realizado lecturas. Significa que Google no permitió obtener esa medición bajo la configuración actual. Puede revisarse la consola oficial de Firebase y registrar una observación fechada, claramente identificada como manual.

El simulador solo calcula capacidad y agotamiento cuando existe consumo medido y una base de visitantes comparable. Actualmente faltan esas bases para ofrecer una capacidad máxima fundamentada. Las tarifas de pago, si se registran como referencia, permiten estimaciones; no contratan ningún servicio.

Para renovar el acceso local se utiliza `pnpm refresh:analytics-oidc`; después se reinicia el servidor local si estaba abierto. El diagnóstico `pnpm check:analytics -- --live` consulta las fuentes en modo de lectura.

## Seguridad, precisión y eficiencia

Se mantienen el acceso exclusivo de administradores, la comprobación de permisos vigentes y las protecciones de guardado. Los errores externos se convierten en explicaciones seguras, sin mostrar respuestas que pudieran contener tokens. Las variables y archivos de identidad temporal están ignorados por Git.

Se reutilizan credenciales temporales hasta que corresponde renovarlas y se agrupan solicitudes simultáneas. La caché evita consultar proveedores en cada navegación del panel. No se escribe un registro en Firebase por cada visitante.

El consentimiento sigue siendo opcional. Se excluyen nombres, correos, identificadores personales, búsquedas, parámetros de las direcciones y páginas del workspace. Las pruebas locales no generan visitas reales en GA4.

## Comprobaciones y estados

**Desarrollo:** implementado localmente.  
**Conexiones:** autenticación OIDC local y respuestas de API verificadas; limitación de Monitoring identificada mediante respuesta real.  
**Pruebas automáticas:** aprobadas para autenticación, permisos por rol, consentimiento, deduplicación de vistas, scopes, bloqueo de Preview, cálculos, cuotas con consumo desconocido y errores sin credenciales. Reglas y persistencia REST comprobadas en emulador de demostración, incluidas precondiciones y bloqueo entre instancias.  
**Compilación y revisión visual final:** aprobadas; resultados detallados en el registro de cierre de esta etapa.  
**Publicación:** no realizada. No se publicaron reglas, no hubo push ni despliegue, no se habilitó facturación y no se contrataron planes.

## Pendientes y límites

1. Cloud Monitoring no proporciona estas mediciones sin habilitar facturación en el proyecto actual. Se conserva la restricción solicitada; la alternativa disponible es consultar la consola de Firebase y registrar observaciones oficiales. No se solicitan permisos administrativos adicionales.
2. La API FOCUS de Vercel no proporciona cantidades de uso en la respuesta obtenida. La consola Usage sigue siendo una alternativa para verificar esos recursos.
3. La ejecución OIDC dentro de una función publicada, la ruta administrativa con una sesión real y las reglas publicadas requieren una etapa posterior expresamente autorizada.
4. Faltan visitas consentidas y consumo comparable para proyecciones basadas en datos. Hasta entonces no se declara un costo total, una capacidad máxima ni una fecha de agotamiento como comprobados.
5. La disponibilidad se limita a los estados consultados de las APIs y del despliegue; no existe vigilancia continua ni envío de correos.

Esta etapa no modifica el material académico ni su autoría. La arquitectura y los comandos están documentados en [Analítica y recursos](../analitica-recursos.md).

## Registro de cierre

- Compilación local de Astro y comprobación de tipos aprobadas; salida de funciones configurada para Node 22. Hay avisos previos de variables sin uso y APIs obsoletas en otros componentes, sin errores de tipos que impidan compilar.
- Chromium recorrió los cinco módulos a 1280, 768 y 390 píxeles con la instantánea real de APIs: sin desbordamiento horizontal del documento ni errores JavaScript, con navegación por teclado, fechas legibles, configuración y entrada del simulador comprobadas. Las tablas conservan desplazamiento interno cuando es necesario.
- Las capturas permitieron corregir un texto confuso: una cuota conocida sin consumo ahora indica «Sin consumo medido». Se conserva la cifra de cuota confirmada y no se calcula porcentaje. El motivo del bloqueo de Monitoring se muestra sin tener que desplegar sus detalles.
- Las series enteramente en cero se explican con un mensaje compacto. La carga inicial y el evento de navegación no duplican vistas; volver desde el workspace permite registrar la nueva visita pública consentida.
- La revisión del paquete público no encontró las credenciales locales, el token OIDC temporal ni los módulos privados de STS/IAM. Las rutas administrativas siguen renderizadas en servidor.
- Reglas y persistencia aprobaron en el proyecto emulado de demostración; esta comprobación no significa que las reglas se hayan publicado ni que exista validación manual con una sesión real en producción.
- No hace falta proporcionar otra credencial para los accesos ya comprobados. Las limitaciones actuales de Monitoring y FOCUS no se resuelven inventando datos ni solicitando permisos administrativos más amplios.

El flujo se implementó con las bibliotecas oficiales según [Vercel OIDC para Google](https://vercel.com/docs/oidc/gcp) y [Google Auth Library](https://github.com/googleapis/google-auth-library-nodejs).
