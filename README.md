# Gym Tracker

Persönlicher Gym Tracker als PWA (Web-App, die sich wie eine native App aufs iPhone installieren lässt).
Kein Framework, kein Build-Schritt, keine Kosten.

## Stack
- **Frontend:** reines HTML/CSS/JavaScript (`index.html`, `styles.css`, `app.js`, `nutrition.js`)
- **Datenbank:** IndexedDB im Browser, also lokal auf dem iPhone (offline, privat, kostenlos)
- **Offline:** Service Worker (`sw.js`), App-Manifest (`manifest.webmanifest`)
- **Hosting:** GitHub Pages, kostenlos: https://leondavis97.github.io/GymTracker/
- **Sicherheit:** Content-Security-Policy in `index.html`. Neue Online-Dienste dort unter `connect-src` eintragen, sonst blockiert der Browser sie.
- **Optional später:** Cloud-Sync über Supabase (Free Tier)

## Funktionen
- Training starten (frei, aus Plan oder als Wiederholung), Sätze mit kg × Wdh. abhaken, Cardio mit Minuten/km
- „Letztes Mal“-Anzeige und vorausgefüllte Werte, −/+ Buttons (Schritt einstellbar), Fortschrittsleiste, Auto-Scroll zur nächsten Übung
- Bildschirm bleibt während des Trainings an (abschaltbar), Pausentimer mit Ton (standardmäßig aus)
- Trainingspläne anlegen und bearbeiten
- Orte (Gyms) per GPS speichern und beim Start automatisch erkennen
- Statistik: Trainings pro Woche, Kraftverlauf (geschätztes 1RM), Max-Gewicht, Volumen, Muskelgruppen, Orte, Körpergewicht
- Gamification: XP, Level mit Titeln, Wochen-Streak (Wochenziel einstellbar), persönliche Rekorde, 15 Erfolge
- Ernährung: Tageslog mit Kcal und Makros (Eiweiß, Kohlenhydrate, Fett) je Mahlzeit, 7-Tage-Verlauf
  - Barcode-Scan mit der Kamera (`lib/zxing.min.js`, ZXing, MIT) und Produktdaten aus [Open Food Facts](https://world.openfoodfacts.org) (kostenlos, ODbL)
  - Fertige Gerichte (Currywurst, Döner, Pizza, russische Küche, Fastfood-Ketten …) mit Richtwerten aus `dishes.js`
  - Nicht gefunden? Einmal selbst eintragen, beim nächsten Scan kennt die App das Produkt
  - Bewegung: Trainings aus dem Tracker und eigene Aktivitäten (Laufen, Rad, Schritte …) als geschätzte kcal, optional zum Tagesziel addiert
  - Kcal-Rechner (Mifflin-St Jeor) mit Ziel Diät / Halten / Aufbau, Tagesziel frei anpassbar
- Backup als JSON exportieren/importieren (inkl. Ernährung): auf dem iPhone über das Teilen-Menü („In Dateien sichern“), Erinnerung nach 14 Tagen ohne Backup, vor jedem Import wird der bisherige Stand gesichert und lässt sich wiederherstellen

## Lokal testen (MacBook)
```bash
cd gym-tracker
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```

## Aufs iPhone bringen (kostenlos)
1. Ordner in ein GitHub-Repo pushen, unter *Settings → Pages* den Branch `main` / Root aktivieren.
2. Die Pages-URL in **Safari** auf dem iPhone öffnen → Teilen → **Zum Home-Bildschirm**.
3. Nach Code-Änderungen in `sw.js` die `VERSION` erhöhen. Die App zeigt dann „Neue Version verfügbar“, ein Tipp lädt sie.

Die Daten bleiben auf dem iPhone. Ab und zu unter *Mehr → Backup exportieren* sichern (z. B. in iCloud Drive).
