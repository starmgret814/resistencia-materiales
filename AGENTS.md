<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Plan de mejoras por etapas

El plan se encuentra en `docs/plan-mejoras-plataforma.md`. El usuario quiere discutir qué mejoras se aceptan, ajustan, posponen o descartan antes de implementarlas. La presencia de una idea en el plan no autoriza su implementación. Cuando se acuerde trabajar en un paso, actualizar su decisión y estado; resolver autónomamente los detalles rutinarios dentro del alcance aprobado.

## Novedades en las guías de uso

Cada cambio nuevo debe registrarse en la guía correspondiente según quién lo utilice, además de actualizar sus instrucciones de uso:

- **Cambios para todos o para colaboradores**: registrarlos en la sección «Novedades para colaboradores» de `src/pages/guia-colaboradores.astro`. No incluir en esta guía funciones o detalles exclusivos de administración.
- **Cambios exclusivos para administradores**: registrarlos en `GUIA_ADMINISTRADORES.md` (visible en `src/pages/workspace-mc361/management/guide.astro`), en su sección de novedades correspondiente.

En ambos casos, añadir las entradas más recientes arriba, con la fecha del cambio, una explicación clara y enlaces a las secciones pertinentes; conservar las entradas anteriores y distinguir las funciones nuevas de las correcciones y de la documentación de funciones que ya existían.

## Documentación funcional para el docente

Cuando el usuario pida documentación después de una mejora importante, requiere un informe de lo realizado en esa jornada o etapa para presentarlo a un profesor sin conocimientos de programación.

- Preparar el informe cuando el usuario lo solicite; no actualizar automáticamente un informe general después de cada función. Guardarlo por defecto como un archivo Markdown en `docs/informes/`, identificado por la fecha y la etapa, con formato fácil de copiar a Word. Responder en el chat con una confirmación breve y el enlace al archivo, sin reproducir todo el informe.
- Explicar en español claro la necesidad, el trabajo realizado, cómo se utiliza, un ejemplo, el beneficio, las comprobaciones y los límites. No sustituir esta explicación por una lista de archivos o términos técnicos.
- Registrar por separado los estados de desarrollo, verificación y publicación. No afirmar que algo está publicado o comprobado manualmente sin evidencia; identificar propuestas y pendientes.
- Limitar el informe al periodo o trabajo solicitado: explicar las mejoras de esa etapa y distinguir las funciones anteriores que solo se comprobaron. Mantener los detalles técnicos en la documentación de arquitectura y las instrucciones de uso en la guía de colaboradores cuando corresponda.
- Distinguir la autoría del material académico del Ing. Eden Angel Molina Capcha, la adaptación de contenidos y el desarrollo de la plataforma. No inventar horas, métricas, fechas históricas ni atribuciones individuales.
- Mantener un formato fácil de trasladar a Word. La documentación pública del proyecto no debe incluir correos privados, credenciales ni datos internos de acceso.
