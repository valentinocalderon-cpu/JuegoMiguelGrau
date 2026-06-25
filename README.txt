================================================================
  DEFENSA DEL HUÁSCAR · Oleadas del Pacífico
  Videojuego Tower Defense educativo — Guerra del Pacífico (1879)
================================================================

CÓMO JUGAR
----------
RECOMENDADO (para que suene el audio y funcione la voz): abre el
proyecto con un servidor local. La forma más simple:
   - En VS Code instala "Live Server" y pulsa "Go Live", o
   - En la carpeta del proyecto ejecuta:  python -m http.server 8000
     y entra a  http://localhost:8000  en Google Chrome.
Alternativa rápida: doble clic en index.html (los gráficos cargan,
pero algunos navegadores bloquean los .mp3 con file://).

1. Se abre una INTRO con el rostro del almirante Miguel Grau.
2. Escribe tu nombre y pulsa "Comenzar campaña".
3. Coloca defensas y resiste las oleadas.

CONTROLES
---------
- Clic            Coloca la defensa, o SELECCIONA una ya puesta (panel)
- Teclas 1 2 3    Elige Cañón / Torre / Huáscar
- U / V           Mejora / Vende la defensa seleccionada (Esc deselecciona)
- Q               FURIA DE GRAU (definitiva: golpea a toda la flota)
- H               Repara el fuerte (gasta recursos)
- Enter / Espacio Inicia la oleada
- F               Velocidad x2 (durante el combate)
- D               Cambia dificultad (en el menú)
- R / L           Muestra el récord / las medallas
- P               Pausa
- M               Activa / silencia TODO el audio
- Voz (Chrome)    "torre tres", "cañón uno", "mejorar", "iniciar"

CONTENIDO DEL JUEGO
-------------------
- 3 niveles con OLEADAS POR FASES (anuncios y respiros entre oleadas)
- 3 escenarios marinos distintos: amanecer, atardecer y noche de tormenta
- Enemigos: barco ligero, lancha rápida, fragata, blindado y CORACERO
  (blindado pesado de acero)
- JEFE FINAL: el blindado "Almirante Cochrane" (Combate de Angamos)
- 3 DEFENSAS mejorables (3 niveles) y vendibles (panel al hacer clic)
- FURIA DE GRAU (definitiva con recarga) y REPARAR el fuerte
- 10 LOGROS / MEDALLAS con notificación, guardados en el navegador
- DIFICULTAD ajustable (Fácil / Normal / Difícil), guardada en el navegador
- RÉCORD y estadísticas persistentes (mejor puntaje, hundidos, jefes)
- VELOCIDAD x2, vista previa de la próxima oleada y combo de puntaje
- Control por voz (Web Speech API, es-PE)
- Banda sonora y efectos REALES (mp3) conectados a cada jugada,
  con respaldo sintetizado (Web Audio API) si falta algún archivo
- Música de combate, tema propio del JEFE y ambiente día/noche
- Escena de DECISIÓN del rescate (el gesto histórico de Grau)
- CRÉDITOS con la historia real de la guerra y la vida de Grau

ESTRUCTURA DE CARPETAS
----------------------
  index.html ............ Punto de entrada del juego
  css/styles.css ........ Hoja de estilos
  js/assets.js .......... Sprites pixel-art en base64 (datos)
  js/game.js ............ Toda la lógica del juego
  audio/ ................ Música, ambiente y efectos (.mp3) — ver LEEME.txt
  assets/ ............... Sprites pixel-art y arte (PNG editables):
      huascar, canon, torre ......... defensas
      enemy_light, enemy_frigate,
      enemy_armored, enemy_boss ..... enemigos y jefe
      ball, shell, exp0/1/2 ......... proyectiles y explosiones
      grau .......................... retrato de Miguel Grau (intro)
      castaway ...................... náufrago (escena de rescate)
      spritesheet.png ............... hoja de sprites (todos juntos)
      portada.png ................... portada del trabajo
  fuente/gen_assets.py .. Código Python que genera todos los sprites
                          (editable: técnicas de pixel-art avanzado)

NOTA SOBRE LA PORTADA
---------------------
La portada (assets/portada.png) tiene un campo de autor de ejemplo.
Para personalizarla con tu apellido y el de tus compañeros, edita la
función build_portada() en fuente/gen_assets.py (variable "student")
y vuelve a ejecutar:  python3 gen_assets.py

MOTOR Y TECNOLOGÍA
------------------
HTML5 Canvas 2D + JavaScript puro (sin librerías externas).
Sprites pixel-art generados con Python (PIL/Pillow + numpy):
rampas de 6 tonos con temperatura de color, dithering ordenado
(Bayer), reflejos especulares, oclusión ambiental, contorno
selectivo, reflejos en el agua y humo volumétrico.

================================================================

AUDIO (música, ambiente y efectos)  —  ver audio/LEEME.txt
-----------------------------------------------------------
Cada sonido está conectado a una jugada concreta:
  CanonCostero.mp3 / TorreArtillera.mp3 / HuscarDisparos.mp3
                                 → disparo de cada defensa
  FuegoEnemigo.mp3               → impacto enemigo contra el fuerte
  MusicaDelJuegoGeneral.mp3      → música de combate (niveles 1-2-3)
  PeleaFinal.mp3                 → música del jefe (Almirante Cochrane)
  AmbienteDia.mp3 / AmbienteNoche.mp3 → ambiente día / tormenta noche
  Narracion.mp3                  → voz de la narradora en los créditos
Si falta un archivo se usa un efecto sintetizado de respaldo.
El botón "🔊 Sonido" y la tecla M controlan TODO el audio.
(Para que los .mp3 suenen, abre el juego con un servidor local.)

