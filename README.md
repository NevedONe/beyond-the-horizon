# Beyond the Horizon

Ein tatsächlich spielbares 3D-Open-World-Abenteuerspiel im Browser (Three.js/WebGL, ohne Build-Schritt, komplett offline nach dem Klonen).

## Starten

Ein lokaler Webserver ist nötig (ES-Module funktionieren nicht per `file://`):

```bash
python3 -m http.server 8000
# oder: npx serve .
```

Dann **http://localhost:8000** im Browser öffnen → *Neues Spiel*.

## Enthaltene Region (erste spielbare Version)

- **Offenes Gelände** (1 × 1 km): Wald, schneebedeckter Berg im Nordwesten, See im Südosten – prozedural generiert, mit Tag-Nacht-Zyklus, Sternenhimmel und dynamischem Regenwetter.
- **Third-Person-Controller**: Laufen, Sprinten (Ausdauer), Springen, Schwimmen & Tauchen, Kamera mit Maus.
- **Kampfsystem**: Schwertangriff, Blocken (reduziert Schaden frontal), Ausweichen mit kurzer Unverwundbarkeit, Ausdauer-System.
- **Gegner**: Wildlebende Wölfe mit Verfolgens-KI plus **Alphawolf** am Berg als Mini-Boss.
- **Sammeln & Crafting**: Holz, Steine, Heilkräuter; Heiltrank brauen, Klinge permanent verbessern.
- **Quests**: Dreiteilige Quest-Kette vom Wald bis zum vergessenen Artefakt auf dem Berggipfel.
- **Speicherpunkte**: An den leuchtenden Obelisken rasten (heilt komplett und speichert im Browser-Speicher).
- **Inventar** (Tab) mit Gegenstandsverwendung und Crafting.

## Steuerung

| Taste | Aktion |
|---|---|
| W A S D | Bewegen |
| Maus | Kamera |
| Shift | Sprinten |
| Leertaste | Springen / Hochschwimmen |
| Strg | Tauchen |
| Linksklick / Rechtsklick | Angreifen / Blocken |
| Q | Ausweichen |
| E | Sammeln / Interagieren / Rasten |
| F | Heiltrank trinken |
| Tab | Inventar & Crafting |
| Esc | Pause |

## Projektstruktur

```
index.html          UI, Menüs, Import-Map
css/style.css       HUD & Menü-Styles
js/main.js          Game-Loop, Input, Kamera, Speicherstände
js/world.js         Terrain, Wasser, Himmel, Tag-Nacht, Wetter, Sammelobjekte
js/heightmap.js     Reine Höhenfunktion (gemeinsam für Mesh & Kollision)
js/noise.js         Deterministischer Perlin-Noise
js/player.js        Controller, Charaktermodell, Kampfwerte
js/enemies.js       Wolf-KI, Alphawolf, Treffer-Erkennung
js/items.js         Items, Inventar, Crafting-Rezepte
js/quests.js        Quest-Kette
js/ui.js            HUD, Inventar-Fenster, Menüs
vendor/three.module.js  Three.js r160 (lokal, offline-fähig)
```

## Roadmap (geplant für weitere Regionen)

- Klettersystem für steile Hänge, Seilschwingen, Höhlen
- Weitere Regionen: Dschungel, verlassene Stadt, Tempelruinen
- Bosskämpfe, Fähigkeitenbaum, Charakterentwicklung
- Mehr wettbewerbsfähige Tierwelt, NPCs mit Dialogen
- Schnellreise & Weltkarte
