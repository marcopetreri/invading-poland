# Invading Poland

Versione web, giocabile tra amici nella stessa stanza, di un gioco di carte in italiano ispirato a Cards Against Humanity. Il piano è in [`plans/invading-poland-web.md`](plans/invading-poland-web.md).

## Prova di collegamento

In `poc/` c'è una pagina che collega i telefoni tra loro senza server, senza ancora il gioco. A ogni aggiornamento di `main` viene pubblicata su <https://marcopetreri.github.io/invading-poland/>.

1. Aprite la pagina su due telefoni collegati allo stesso Wi-Fi.
2. Uno tocca "Aggiungi giocatore" e consente il microfono, l'altro tocca "Entra" e consente la fotocamera. Su Android e su Chrome per iPhone serve anche il permesso per la rete locale: la pagina spiega come darlo.
3. Chi entra alza il volume e inquadra il QR di chi ospita. Il suo telefono risponde con un suono, poi gli schermi diventano verdi. Se il suono non arriva, chi ospita tocca "Leggi il suo QR".
4. Toccate "Manda un ping": l'altro telefono lampeggia e suona.

Per lavorarci sul computer (Node 22 o successivo):

```sh
cd poc
npm install
npm run dev
```
