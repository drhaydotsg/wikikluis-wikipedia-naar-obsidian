# WikiKluis Windows Desktop (`.exe`)

Met deze configuratie bouw je een echt Windows-installatiebestand (`WikiKluis-Setup-1.0.0.exe`) en een draagbare versie zonder installatie (`WikiKluis-Portable-1.0.0.exe`).

## Automatisch bouwen via GitHub Actions (geen Windows-tools lokaal nodig)

1. Zet deze repository op GitHub.
2. Open op GitHub het tabblad **Actions** → **Bouw Windows .exe (WikiKluis)**.
3. Klik rechts op **Run workflow** (of maak een release-tag aan zoals `v1.0.0`).
4. Download na ~2 minuten de gecompileerde `.exe`-bestanden onder **Artifacts** (of bij **Releases** als je een tag pushte).

## Zelf bouwen op een Windows-pc

Zorg dat **Node.js 20+** is geïnstalleerd en voer in deze map uit:

```powershell
cd electron
npm install
npm run build:win
```

De `.exe`-bestanden verschijnen daarna in `electron/dist-electron/`.

## Offline-disclaimer

De `.exe` opent WikiKluis als zelfstandig Windows-programma met eigen startmenu- en bureaubladkoppeling. Voor het ophalen van nieuwe Wikipedia NL-artikelen, *Vandaag op Wikipedia NL* en AI-suggesties is altijd internet nodig; eerder opgeslagen kluizen en gekoppelde lokale Obsidian-mappen blijven offline te bekijken, studeren en exporteren.
