# Bonnetjes delen

Webapp om de kosten van een feestje, weekend of vakantie tussen gezinnen te verdelen.

- **Gezinnen**: gebruikers loggen in met hun claude.ai-account en horen bij één gezin.
- **Activiteiten**: kies welke gezinnen meedoen en met hoeveel personen.
- **Bonnetjes scannen**: neem een foto met de gsm-camera; Claude leest winkel, datum, product, aantal en prijs uit (kortingen als negatieve lijnen).
- **Verdelen**: per lijn "Iedereen" (volgens aantal personen) of enkel bepaalde gezinnen, eventueel in aantallen.
- **Afrekening**: betaald vs. aandeel per gezin en de minimale overschrijvingen (wie betaalt wie).

## Hoe het draait

De app is één bestand, `index.html`, en draait als Claude-artifact op claude.ai. Het gebruikt deze artifact-capabilities:

| Capability | Waarvoor |
|---|---|
| `db` | gedeelde gegevens (`families`, `events`, `receipts`) |
| `user` (scope `profile`) | wie is aangemeld, namen, personen zoeken |
| `sample` (images) | Claude leest het bonnetje uit |
| `assets` (upload: interact) | foto van het bonnetje bewaren |

Buiten claude.ai (bv. via GitHub Pages) toont de pagina een startpagina met uitleg en een knop naar de app op claude.ai.

## GitHub Pages

Zet Pages aan via **Settings → Pages → Build and deployment**: Source *Deploy from a branch*, branch `main`, map `/ (root)`. De pagina komt dan op https://jimhoefnagels.github.io/bonnetjes-delen/.

Gebruikers moeten door de eigenaar uitgenodigd worden als **Editor** om te kunnen opslaan en foto's te uploaden.
