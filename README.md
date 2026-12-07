# CAOS — VIDEOJUEGO DE SUPERVIVENCIA Y MUNDO ABIERTO
**Desarrollado por OND-S**

> **C**orrupción · **A**bandono · **O**presión · **S**upervivencia  
> *Un mundo destruido. Una sociedad abandonada. Tu supervivencia depende de ti.*

---

## Universo e Identidad
**CAOS** es un videojuego multijugador persistente de supervivencia, exploración, combate y Battle Royale ambientado en un país latinoamericano colapsado inspirado en Colombia y Venezuela.

- **Cero Zombis y Cero NPCs**: No existen comerciantes artificiales ni personajes controlados por computadora. Cada superviviente, aliado, comerciante o enemigo en el mapa es un **jugador real**.
- **Tres Experiencias Integradas**:
  1. **Mundo Libre Permanente**: Universo global único compartido, territorios, propiedades persistentes, comercio libre y alianzas/conflictos.
  2. **Supervivencia Profunda**: Hambre, sed, sueño, temperatura corporal, heridas/sangrado, enfermedades (hipotermia, golpe de calor, infección), agotamiento físico e inventario limitado estrictamente al peso de la mochila (sin almacenes personales externos).
  3. **Battle Royale (Solo y Dúos de 2 Jugadores)**: Partidas de hasta **50 jugadores reales**, aparición distribuida sin armas gratuitas y zona segura dinámica.

## Arquitectura del Repositorio
- `mobile/` — Aplicación multiplataforma en **Flutter** (`com.ondsc.caos`) para **Android (APK)**, **iOS (IPA)** y **PC**, con motor 3D WebGL2/Three.js integrado y servidor local `127.0.0.1` que carga los recursos almacenados en el dispositivo sin descargas gráficas durante las partidas.
- `game_resources/` — Catálogo verificado con **SHA-256** (`manifest.json` + **97 modelos 3D `.glb` CC0 1.0 de [3dassets.dev](https://3dassets.dev/)** + efectos de sonido 3D espaciales `.wav` + definición multirregión). Alojados en este repositorio de GitHub para su descarga incremental y verificación local en el dispositivo del jugador.
- `server/` — Servidor multijugador global persistente desplegado en **Cloudflare Workers + D1** (`https://caos-global.ondstudions.workers.dev`).
- `.github/workflows/` — Flujos automatizados de compilación de **Android (`CAOS-Android-Release.apk`)** e **iOS (`CAOS.ipa` sin firma para ESign/Sideloadly)** con publicación directa en GitHub Releases.
