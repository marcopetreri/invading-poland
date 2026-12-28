# Invading Poland

Versione web, giocabile tra amici nella stessa stanza, di un gioco di carte in italiano ispirato a Cards Against Humanity. Il piano è in [`plans/invading-poland-web.md`](plans/invading-poland-web.md).

## Gioco

In costruzione: per ora ci sono le carte (`src/data/`) e le regole (`src/game/`). Per provarle sul computer (Node 22 o successivo):

```sh
npm install
npm test
```

Le carte hanno una licenza propria, CC BY-NC-SA 2.0 IT: autori e modifiche sono in [`CREDITS.md`](CREDITS.md).

## Prova di collegamento

In `poc/` c'è una pagina che collega i telefoni tra loro senza server, senza ancora il gioco. A ogni aggiornamento di `main` viene pubblicata su <https://marcopetreri.github.io/invading-poland/>.

1. Aprite la pagina su due telefoni collegati allo stesso Wi-Fi.
2. Scegliete lo stesso modo su entrambi. Uno tocca "Aggiungi giocatore", l'altro "Entra", e date i permessi richiesti. Da Android 17 serve anche "Dispositivi nelle vicinanze": la pagina spiega come darlo.
3. Collegateli, finché gli schermi diventano verdi:
   - **QR e fischi:** chi entra alza il volume e inquadra il QR di chi ospita. Il suo telefono risponde fischiando. Se non basta, chi ospita tocca "Leggi il suo QR".
   - **Faccia a faccia:** mettete i telefoni uno davanti all'altro, a circa 25 cm, con gli schermi che si guardano.
4. Toccate "Manda un ping": l'altro telefono lampeggia e suona.

Per lavorarci sul computer (Node 22 o successivo):

```sh
cd poc
npm install
npm run dev
```
