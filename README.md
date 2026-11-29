# PV-Board – Desktop-App

Das PV-Board als eigene App mit Tabs **Board · VCOM · pds**.

- **Board** wird wie bisher von `https://pvb.moxlab.de/` geladen – Board-Updates kommen sofort, ohne die App neu zu installieren.
- **VCOM** hat einen eigenen Tab mit gespeichertem Login. Links aus dem Board („In VCOM öffnen“) springen direkt dorthin.
- **pds** (nur Mac, zu Hause): Beim Öffnen der App wird die pds-VM auf dem Proxmox gestartet, pds erscheint über Guacamole im Tab. Beim Beenden wird die VM nach der eingestellten Wartezeit heruntergefahren. Wird die App vorher wieder geöffnet, bleibt die VM an.

## Bauen

GitHub baut die App automatisch:

- **Actions > App bauen > Run workflow** – die fertigen Dateien liegen danach beim Lauf unter „Artifacts“.
- Bei jedem Hochladen auf `main` entsteht automatisch ein Release (Version aus `package.json`) mit den Dateien unter „Releases“.

Ergebnis:
- Mac: `PV-Board-<Version>-arm64.dmg` (Apple-Chip) bzw. `…-x64.dmg` (Intel)
- Windows: Installer `PV-Board Setup <Version>.exe` oder `PV-Board-portable-<Version>.exe` (ohne Installation)

## Installieren am Mac

Die App ist nicht bei Apple signiert. Nach dem Kopieren in „Programme“ einmal im Terminal:

```
xattr -cr /Applications/PV-Board.app
```

Danach startet sie normal per Doppelklick.

## Einstellungen

Zahnrad oben rechts (oder Cmd+,). Proxmox-Token-Secret und Guacamole-Passwort werden verschlüsselt im Schlüsselbund des Rechners gespeichert.

## Tastenkürzel

- Cmd+1 / 2 / 3: Board / VCOM / pds
- Cmd+R: Tab neu laden
- Cmd+[: zurück
