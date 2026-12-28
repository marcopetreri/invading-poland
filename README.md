# Invading Poland

Versione web, giocabile tra amici nella stessa stanza, di un gioco di carte in italiano ispirato a Cards Against Humanity. Il piano è in [`plans/invading-poland-web.md`](plans/invading-poland-web.md).

## Prova di collegamento

In `poc/` c'è una pagina che collega i telefoni tra loro senza server, senza ancora il gioco. A ogni aggiornamento di `main` viene pubblicata su <https://marcopetreri.github.io/invading-poland/>.

1. Aprite la pagina su due telefoni collegati allo stesso Wi-Fi.
2. Uno tocca "Aggiungi giocatore", l'altro "Entra". Consentite l'uso della fotocamera.
3. Mettete i telefoni uno davanti all'altro, a circa 25 cm, finché lo schermo diventa verde.
4. Toccate "Manda un ping": l'altro telefono lampeggia e suona.

Per lavorarci sul computer (Node 22 o successivo):

```sh
cd poc
npm install
npm run dev
```
