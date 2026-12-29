# Invading Poland

Versione web, giocabile tra amici nella stessa stanza, di un gioco di carte in italiano ispirato a Cards Against Humanity. Il piano è in [`plans/invading-poland-web.md`](plans/invading-poland-web.md).

## Come si gioca

La pagina è <https://marcopetreri.github.io/invading-poland/>. Servono da 3 a 10 telefoni collegati allo stesso Wi-Fi, niente app e niente account.

1. Aprite tutti la pagina e scrivete il vostro nome.
2. Una persona tocca "Crea una partita", poi "Aggiungi giocatore" per ognuno degli altri, che toccano "Entra".
3. Collegate i due telefoni, finché gli schermi diventano verdi:
   - **Faccia a faccia:** mettete i telefoni uno davanti all'altro, a circa 25 cm, con gli schermi che si guardano.
   - **QR e fischi:** chi entra alza il volume e inquadra il QR di chi ospita. Il suo telefono risponde fischiando. Se non basta, chi ospita tocca "Leggi il suo QR".
4. Quando ci siete tutti, chi ospita inizia la partita.

La prima volta il telefono chiede dei permessi. Da Android 17 serve anche "Dispositivi nelle vicinanze": la pagina spiega come darlo.

**Limiti**
- La partita vive nel telefono di chi ospita, senza server. Se ricarica la pagina, tocca "Riprendi la tua partita" e ricollega tutti: carte e punti restano. Se se ne va, la partita finisce.
- Tenete la pagina aperta: cambiando app o bloccando il telefono ci si può scollegare. Chi si scollega rientra con le sue carte e i suoi punti.
- Alcune reti Wi-Fi per ospiti e le VPN impediscono ai telefoni di vedersi.

## Sviluppo

Serve Node 22 o successivo.

```sh
npm install
npm run dev     # prova sul computer
npm test
npm run build
```

- `src/data/`: le carte. Hanno una licenza propria, CC BY-NC-SA 2.0 IT: autori e modifiche sono in [`CREDITS.md`](CREDITS.md).
- `src/game/`: le regole, senza rete né interfaccia.
- `src/net/`: il collegamento tra i telefoni e lo scambio delle mosse.
- `src/ui/`: le schermate.
- `src/try/`: la [pagina di prova](https://marcopetreri.github.io/invading-poland/try/) del nuovo collegamento, separata dal gioco.
- `scripts/sounds/`: per ascoltare e misurare i suoni nuovi.

Ogni aggiornamento di `main` viene pubblicato su GitHub Pages.
