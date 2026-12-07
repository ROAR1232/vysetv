<div align="center">

# 🎬 German Providers für Nuvio

**Deutsche Filme, Serien & Anime als Quellen für [Nuvio](https://github.com/NuvioMedia).**

[![Lizenz: GPL-3.0](https://img.shields.io/badge/Lizenz-GPL--3.0-blue.svg)](LICENSE)
![Provider](https://img.shields.io/badge/Provider-11-green.svg)
![Plattform](https://img.shields.io/badge/Plattform-Android%20%C2%B7%20TV%20%C2%B7%20iOS%20%C2%B7%20macOS%20%C2%B7%20Windows-orange.svg)

</div>

> [!WARNING]
> Dieses Projekt ist in Entwicklung. Einzelne Provider können ausfallen, weil sich Seiten oder Hoster ändern.
> Wenn etwas nicht funktioniert, [öffne ein Issue](https://github.com/InvalidPandaa/nuvio-german-providers/issues/new/choose).

Reine JavaScript-Plugins im Nuvio-Format, portiert aus dem CloudStream-Repo
[Bnyro/GermanProviders](https://github.com/Bnyro/GermanProviders).

## 📦 Installation

In Nuvio unter **Einstellungen → Plugins / Local Scrapers** diese Repository URL hinzufügen:

```
https://git.invalidpanda.dev/invalidpanda/nuvio-german-providers/raw/branch/main/manifest.json
```


## 🗂️ Provider

- FilmFrei24
- Filmo
- Huhu
- FilmPalast
- Megakino
- HDFilme
- Serienstream
- KinoKing
- Aniworld
- Movie2k
- Streamcloud


## 🛠️ Entwicklung

```bash
npm ci          # Abhängigkeiten
node build.js   # src/<id>/index.js -> providers/<id>.js (esbuild)
node check.js   # Offline-Self-Check der Extraktoren
TMDB_API_KEY=*** node test.js <provider> <tmdbId> <movie|tv> [staffel] [episode]   # Live-Test
node bump.js    # Version in manifest.json erhöhen (patch|minor|major)
```

- Quellcode liegt in `src/<provider>/`, gemeinsame Logik in `shared/`.
- Jeder Push auf `main`, der Provider-Code ändert, baut die Bundles frisch, prüft sie (`check.js`), zählt die Version hoch (`bump.js`) und committet Manifest und Bundles zurück nach `main` (Forgejo Actions, `.forgejo/workflows/release.yml`). Nuvio lädt sie direkt über die raw-URL.
- Pull Requests werden nur gebaut und geprüft. Größere Sprünge (`minor`/`major`) per manuellem Start des Workflows.

## 📄 Lizenz & Credits

[GPL-3.0-or-later](LICENSE). Seiten-Logik nach [Bnyro/GermanProviders](https://github.com/Bnyro/GermanProviders) (GPL-3.0),
Hoster-Decoder nach [recloudstream/cloudstream](https://github.com/recloudstream/cloudstream) (GPL-3.0).

---

<div align="center">

*Die Plugins hosten keine Inhalte — sie verhalten sich wie ein Browser, der öffentlich erreichbare Seiten aufruft.*

</div>
