# Connection Lost

**Connection Lost** ist ein gemeinsames Kugel-Labyrinth für zwei Spieler. Zwei Achsen werden von zwei Personen unabhängig gesteuert, wobei die Server-Seite Spielphysik, Levelzustand und Spielerzuordnung verwaltet.

Das Spiel zeigt die Platte in einer Three.js-Szene und ermöglicht neben einfachen Tast-/Maus-Steuerungen auch die Steuerung über die Bewegungssensoren eines Smartphones.

## Features

- Zwei-Spieler-Steuerung für die X- und Y-Achse
- Gemeinsamer Spielzustand über WebSocket
- Physik und Kollisionserkennung auf dem Server
- Fünf Level mit unterschiedlichen Hindernissen und Farben
- Automatischer Wechsel zum nächsten Level nach einem Treffer
- Chat-Nachrichten für alle verbundenen Spieler
- Optionales Neigen per Gerätedrehung
- Responsive Darstellung für Desktop und mobile Geräte

## Technik

- React 19 und TypeScript
- Vite
- Three.js
- WebSocket Server mit `ws`
- Gemeinsame Leveldaten in `shared/game-config.json`

## Voraussetzungen

- Node.js 20 oder neuer
- npm

## Installation

```bash
npm install
```

## Entwicklung starten

Zuerst den WebSocket-Server starten:

```bash
npm run server
```

Der Server lauscht standardmäßig auf `0.0.0.0:3000`.

In einem zweiten Terminal die Vite-Anwendung starten:

```bash
npm run dev
```

Vite zeigt in der Ausgabe die lokale Adresse der Anwendung, normalerweise `http://localhost:5173`.

> Die Frontend-Verbindung ist derzeit fest auf `wss://connectionlost.buffon.uber.space/ws` gesetzt. Für eine lokale WebSocket-Verbindung muss diese Adresse in `src/App.tsx` auf `ws://localhost:3000` geändert werden.

## Steuerung

1. Einen Namen eingeben.
2. Die X-Achse oder Y-Achse auswählen.
3. Die freie Achse wird von einer zweiten Person übernommen.
4. Mit den Richtungsschaltflächen oder der Geräteneigung die Platte kippen.

Die Kugel bewegt sich entsprechend der Neigung beider Achsen durch das Labyrinth. Mit dem Ziel erreicht die Kugel das Loch und das nächste Level wird geladen.

## Bewegungssensor

Nach Auswahl einer Achse kann die Steuerung per Bewegungssensor aktiviert werden. Browser müssen dafür den Zugriff auf Orientierungssensoren erlauben. Bei iOS-Geräten ist eine explizite Benutzerfreigabe erforderlich.

## Nützliche Befehle

| Befehl | Beschreibung |
| --- | --- |
| `npm run dev` | Startet die Vite-Entwicklungsumgebung |
| `npm run server` | Startet den WebSocket- und Physics-Server auf Port 3000 |
| `npm run build` | Erstellt den Produktionsbuild |
| `npm run preview` | Startet eine Vorschau des Produktionsbuilds |
| `npm run lint` | Prüft den Quellcode mit Oxlint |

## Build erstellen

```bash
npm run build
```

Die erzeugten Dateien liegen anschließend im Verzeichnis `dist/`.

## Level konfigurieren

Alle Level-Geometrien, Startpunkte, das Ziel, der Kugelradius und die Farben werden in `shared/game-config.json` verwaltet:

- `levelWalls`: Hindernisse der einzelnen Level
- `levelStarts`: Startpositionen pro Level
- `levelNames`: Anzeigenamen der Level
- `levelColors`: Farben der Level
- `goal`: Zielposition und Radius
- `edgeWalls`: Begrenzungswände der Platte
- `ballRadius`: Radius der Kugel

Änderungen an der gemeinsamen Konfiguration wirken sowohl in der Three.js-Darstellung als auch in der Server-Physik.
