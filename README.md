# Bonnetjes delen

Webapp om de kosten van een feestje, weekend of vakantie tussen gezinnen te verdelen.

- **Groepen**: iedereen maakt een account (e-mail en wachtwoord). Een groep (vriendenkring, familie) nodig je uit met een link of code.
- **Gezinnen**: binnen een groep hoort iedereen bij één gezin.
- **Activiteiten**: kies welke gezinnen meedoen en met hoeveel personen.
- **Bonnetjes scannen**: neem een foto met je gsm; Claude leest winkel, datum, product, aantal en prijs uit (kortingen als negatieve lijnen). De foto wordt bewaard.
- **Verdelen**: per lijn "Iedereen" (volgens aantal personen) of enkel bepaalde gezinnen, eventueel in aantallen.
- **Afrekening**: betaald vs. aandeel per gezin en de minimale overschrijvingen (wie betaalt wie), om te kopiëren naar WhatsApp.

Live: https://jimhoefnagels.github.io/bonnetjes-delen/ toont voorlopig de startpagina met een knop naar de app op claude.ai.
De Supabase-versie staat klaar op https://jimhoefnagels.github.io/bonnetjes-delen/supabase.html en werkt zodra stap 1 tot 3 hieronder gedaan zijn.
Om ze de hoofdpagina te maken: hernoem `supabase.html` naar `index.html`.

## Hoe het in elkaar zit

| Onderdeel | Waar |
|---|---|
| Webpagina (`index.html`, `app.js`, `app.css`) | GitHub Pages |
| Inloggen, database, foto's | [Supabase](https://supabase.com) (gratis plan volstaat) |
| Bonnetje uitlezen | Supabase Edge Function `lees-bonnetje` → Claude API |
| Instellingen voor de pagina | `config.js` |

De API-sleutel van Claude staat alleen als geheim in Supabase, nooit in de webpagina.
Alle gegevens zijn afgeschermd per groep met row level security: alleen leden van een groep zien en wijzigen haar gezinnen, activiteiten, bonnetjes en foto's.

## Eenmalig instellen

### 1. Supabase-project
1. Maak een account en een nieuw project op https://supabase.com (kies regio *Central EU (Frankfurt)*).
2. Ga naar **SQL Editor → New query**, plak de volledige inhoud van [`supabase/schema.sql`](supabase/schema.sql) en klik **Run**.
3. Ga naar **Authentication → URL Configuration**:
   - *Site URL*: `https://jimhoefnagels.github.io/bonnetjes-delen/`
   - *Redirect URLs*: voeg dezelfde URL toe.
4. Optioneel, **Authentication → Sign In / Providers → Email**: zet *Confirm email* uit als je niet wil dat nieuwe gebruikers eerst een bevestigingsmail moeten aanklikken. De ingebouwde mailserver van Supabase verstuurt maar enkele mails per uur.

### 2. Claude API-sleutel
1. Maak een account op https://console.anthropic.com en voeg een betaalmethode toe.
2. Maak bij **API Keys** een sleutel aan. Stel bij **Limits** gerust een maandlimiet in.

Eén bonnetje uitlezen kost ongeveer 2 à 5 eurocent. Per gebruiker zijn er standaard maximaal 40 scans per dag (aan te passen met het geheim `SCAN_LIMIT`).

### 3. Edge Function
In het Supabase-dashboard:
1. **Edge Functions → Secrets**: voeg `ANTHROPIC_API_KEY` toe met je sleutel.
2. **Edge Functions → Deploy a new function → Via Editor**: noem de functie `lees-bonnetje`, plak de inhoud van [`supabase/functions/lees-bonnetje/index.ts`](supabase/functions/lees-bonnetje/index.ts) en klik **Deploy**.

Of met de Supabase CLI:

```bash
supabase secrets set ANTHROPIC_API_KEY=...
supabase functions deploy lees-bonnetje
```

### 4. Pagina koppelen
Vul in [`config.js`](config.js) de **Project URL** en de **anon / publishable key** in (Supabase → *Project Settings → API*). Die sleutel mag publiek staan; de toegangsregels in de database beschermen de gegevens. Commit en push: GitHub Pages toont dan de werkende app.

## Gebruiken
1. Open de pagina, maak een account en een groep.
2. Kopieer via de groepsnaam bovenaan de uitnodigingslink en stuur die door.
3. Maak de gezinnen aan en vink aan wie erbij hoort.
4. Maak een activiteit, scan bonnetjes, duid aan wie wat nam en bekijk de afrekening.

Tip: kies in je gsm-browser "Toevoegen aan beginscherm" om de app als icoon te hebben.

## Claude.ai-versie
In [`claude-artifact/`](claude-artifact/) staat de oorspronkelijke versie die als artifact op claude.ai draait (zonder Supabase, met de opslag en login van claude.ai).
