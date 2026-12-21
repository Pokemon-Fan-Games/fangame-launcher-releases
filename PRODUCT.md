# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Jugadores de fangames de Pokémon que buscan el instalador oficial de Fangame Launcher para Windows, Linux, macOS o Android y quieren saber qué hace antes de instalarlo.
- Makers de fangames que llegan a la página para publicar o gestionar su juego en el portal.
- Desarrolladores que consultan la documentación de la API pública del catálogo.

## Product Purpose

Presentar Fangame Launcher y entregar su descarga oficial: explicar qué hace, ofrecer el instalador que corresponde a cada sistema y arquitectura, mostrar los juegos del catálogo público, enlazar al portal de makers y mantener accesibles las novedades, la documentación de la API y la política de privacidad. El éxito es que un visitante encuentre el archivo correcto para su sistema y entienda qué obtiene antes de instalarlo.

## Positioning

Es la superficie pública de presentación y distribución del launcher, separada del portal de makers y del backend del catálogo. La página enlaza los instaladores adjuntos a las releases oficiales de este repositorio, muestra capturas reales de la aplicación y lista los juegos del catálogo público con un acceso directo para abrirlos en el launcher.

## Operating Context

- Sitio estático sin build: HTML, CSS y JS servidos desde `docs/` en GitHub Pages bajo fangames-launcher.dpserver.es.
- Bilingüe ES/EN resuelto en el cliente, con español por defecto y preferencia recordada; las traducciones viven en `docs/locales/en.js`.
- Navegación por secciones en la portada (funciones, capturas, juegos, makers, descargas, FAQ) más páginas de novedades, API y privacidad.
- Juegos: la portada lista el catálogo público (`GET /api/v1/games/`, páginas de 12 con `cursor`) en tarjetas con portada, nombre, estado y maker. El listado se ordena por fecha de subida (la más reciente primero) y «Ver más» pagina de 12 en 12 en el cliente. Un solo botón por tarjeta intenta abrir la ficha en el launcher (`fangame://game/<id>`, también en Android); si en 1,5 s la página no pierde foco ni visibilidad, el botón pasa a «Descargar» y enlaza a la sección de descargas. Si la API falla o devuelve vacío, la sección y su enlace de navegación se ocultan sin errores.
- Novedades: `docs/releases/index.json` y notas Markdown por versión e idioma, renderizadas en el cliente.
- La API documentada es de solo lectura y sin autenticación; el catálogo real vive en el backend del launcher.
- Las descargas todavía no están publicadas: la página las anuncia como «Próximamente» y no muestra enlaces vivos.

## Capabilities and Constraints

- Cuatro páginas y los assets de la web en local; sin CDN ni fuentes externas. Las portadas de la sección de juegos se sirven desde el servidor del catálogo.
- La sección de juegos solo lee la API pública: no envía datos del visitante, no usa almacenamiento y escapa todo el texto recibido (sin `innerHTML`); las imágenes solo se cargan por http(s).
- Tests con `node --test`: estáticos más navegador real sobre un servidor local, incluida la comprobación de que `docs/privacy.html` replica `PRIVACY`.
- Capturas reales de la aplicación en `docs/assets/screenshots/` a 1600×900; no se generan mockups.
- El copy evita superlativos, comparaciones y promesas que el launcher no cumpla.
- No hay cifras de usuarios, testimonios, prensa ni benchmarks: no deben fabricarse.

## Brand Commitments

- Nombre y marca: Fangame Launcher; icono en `docs/assets/icon.png`; verde `#00d992` sobre casi negro `#101010`.
- Voz directa y concreta, sin hype; el estado real de las descargas se muestra tal cual.
- Precisión sobre marketing: cada función descrita tiene que existir en el launcher o en el portal.

## Evidence on Hand

- Capturas reales del launcher en `docs/assets/screenshots/`.
- `PRIVACY` en la raíz y su réplica `docs/privacy.html`.
- Notas de versión en `docs/releases/`.
- Documentación de la API en `docs/api.html`.
- `README.md` con requisitos y pasos de instalación por sistema (AppImage, `.deb`, `.exe`, `.dmg`).
- No hay testimonios, casos de estudio, métricas públicas ni material de prensa.

## Product Principles

1. La descarga correcta primero: sistema y arquitectura visibles, con sus requisitos, antes que cualquier otra cosa.
2. Honestidad de estado: si una descarga no está lista, se dice «Próximamente» y no se enlaza nada.
3. Una sola fuente de verdad por tema: releases del repositorio, `PRIVACY`, `docs/releases/` y la API.
4. Bilingüe de verdad: el inglés no es una traducción de segunda.
5. Capturas reales: nada de mockups ni de UI que la aplicación no tenga.

## Open Decisions

- Fecha y orden de publicación de los instaladores por plataforma.

---

Derivado del código, el copy y los documentos existentes en diciembre de 2026. Corregir cualquier afirmación que no coincida con el producto.
