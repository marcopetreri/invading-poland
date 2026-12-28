# Invading Poland: versione web P2P

## Context

Vuoi rigiocare a *Invading Poland - Carte contro l'umanità* (app Android italiana di Meteory, ispirata a Cards Against Humanity) nel browser, con gli amici. Il repository è vuoto, quindi si parte da zero.

Scelte già fatte: si gioca nella stessa stanza e solo con i telefoni, collegamento il più locale possibile e senza server, giudice a rotazione, traduzione italiana delle carte.

Dell'app originale so solo quanto riportano i risultati di ricerca: carta nera al centro, 10 carte bianche in mano, partite online. Il resto segue le regole classiche di Cards Against Humanity.

## Collegamento tra i telefoni

I telefoni si collegano direttamente via WebRTC sullo stesso Wi-Fi. Niente Trystero, STUN, TURN o altri servizi: internet serve solo per aprire la pagina.

WebRTC richiede uno scambio in due direzioni, che si riduce a **un solo gesto, "faccia a faccia"**:

1. Tutti aprono il sito. L'host crea la stanza e tocca "Aggiungi giocatore", l'amico tocca "Entra".
2. I due telefoni si mettono uno davanti all'altro, con schermo e fotocamera frontale attivi.
3. L'amico legge il QR dell'host e mostra subito il QR di risposta. L'host lo legge.
4. Suono e vibrazione (dove supportata) confermano il collegamento. Si passa al giocatore successivo.

**Riserva:** se le fotocamere frontali non riescono a leggere, si fanno gli stessi due scambi con la fotocamera posteriore, uno alla volta.

**Cosa sappiamo già:** in una prova con due sessioni di Chromium sullo stesso computer, il collegamento è riuscito senza servizi esterni, con codici di 80-125 caratteri e anche aspettando 30 secondi prima della risposta. I dati passavano via codice, non da una fotocamera.

**Da dimostrare con la POC:** lettura con le fotocamere frontali, funzionamento su iPhone e Android, collegamento su un vero Wi-Fi.

**Hosting consigliato: Cloudflare Pages.** Servono solo file statici. GitHub Pages gratuito richiede un repository pubblico, e questo è privato. Il collegamento al tuo account lo fai tu, alla fine.

## Come funziona

- Chi crea la stanza è l'**host**: il suo browser tiene mazzo, mani e punteggi, e applica le regole.
- Gli altri entrano con il **gesto faccia a faccia**, scelgono un nome e inviano all'host solo le proprie mosse. Ognuno è collegato solo all'host.
- L'host manda a ciascuno solo ciò che può vedere: la propria mano, e le risposte senza autore fino alla scelta del giudice.

**Limiti accettati**
- Se l'host ricarica la pagina, la partita riprende da dov'era perché è salvata nel suo browser, ma **tutti devono ripetere il gesto**. Può succedere anche se blocca il telefono, cambia app o riceve una chiamata.
- Se cade un solo giocatore, ripete il gesto solo lui.
- Lo schermo resta acceso durante la partita, dove il browser lo permette, per ridurre le cadute.
- Alcune reti Wi-Fi per ospiti impediscono ai dispositivi di vedersi: lì il gioco non funziona.
- Un host esperto potrebbe sbirciare le carte altrui. Tra amici è accettabile.

## Regole della v1

- 3-10 giocatori, 10 carte in mano, vittoria a 7 punti (modificabile dall'host).
- Turno: carta nera → tutti tranne il giudice rispondono → il giudice sceglie → punto → si ripescano le carte → il giudice passa al successivo.
- Carte nere con più spazi: si giocano più carte, in ordine.
- Mazzo finito: si rimescolano gli scarti.
- Chi si disconnette ripete il gesto e rientra con la stessa mano e gli stessi punti. L'host può saltare un assente o rimuovere un giocatore; se manca il giudice, il turno si annulla e le carte tornano in mano.
- Chi entra a partita iniziata gioca dal turno successivo.

Fuori dalla v1: gioco a distanza, partite pubbliche, chat, timer, carte personalizzate, passaggio automatico dell'host.

## Implementazione

Stack: Vite, React, TypeScript, Vitest, `qrcode` (crea i QR), `jsqr` (li legge). WebRTC è quello nativo del browser.

1. **POC del collegamento** (`poc/`), prima di tutto il resto
   - Una pagina senza gioco: due telefoni si collegano faccia a faccia e si scambiano un messaggio. Mostra tempi ed errori.
   - Va aperta in HTTPS, altrimenti il browser non concede la fotocamera. Come pubblicarla lo decidiamo prima di iniziare.
   - **Ci fermiamo qui e decidiamo insieme:** se il gesto funziona si prosegue, altrimenti si passa alla riserva o si rivede il collegamento.
2. **Carte** (`scripts/import-cards.ts` → `src/data/cards.it.json`)
   - Collego in sola lettura `TakFog/json-against-humanity-ita` e **controllo licenza e formato prima di usarlo**. La licenza sembra CC BY-NC-SA, ma non l'ho ancora confermata. Se non lo è, mi fermo e te lo dico.
   - Normalizzo in `{ black: [{ text, pick }], white: [text] }`, eliminando doppioni e residui LaTeX.
3. **Motore** (`src/game/engine.ts`, `types.ts`, `view.ts`)
   - Funzione pura `reduce(state, action)`, con casualità iniettata per i test e nessuna dipendenza da rete o interfaccia.
   - `viewFor(state, userId)` è l'unico punto che decide cosa vede ciascun giocatore.
4. **Rete** (`src/net/signal.ts`, `scanner.ts`, `host.ts`, `client.ts`)
   - `signal.ts` riduce i dati di connessione al minimo per il QR e li ricostruisce, senza alterare quelli generati dal browser: Chrome sta bloccando queste modifiche.
   - `scanner.ts` gestisce fotocamera frontale o posteriore e lettura dei QR.
   - Un identificativo salvato nel telefono permette di rientrare con le proprie carte. L'host convalida ogni mossa.
5. **Interfaccia** (`src/ui/`): Home, Lobby, Faccia a faccia, Tavolo, Classifica finale. In italiano, pensata per il telefono, con indicatore di connessione.
6. **Documentazione**: `README.md` con avvio, pubblicazione e limiti del collegamento; `CREDITS.md` con attribuzione e licenza delle carte, visibile anche nell'app.

**Nome e licenza:** se le carte sono CC BY-NC-SA, il gioco deve restare non commerciale. "Invading Poland" è il nome di un'app esistente: va bene tra amici, ma da cambiare se vorrai diffonderlo.

Lo sviluppo parte solo dopo l'accordo sul piano, sul branch `claude/keen-carson-yagu1a`.

## Verifica

- **Motore (Vitest):** partita completa, rotazione del giudice, carte con più spazi, mazzo esaurito, disconnessione di giocatore e giudice, mosse non valide.
- **Segretezza (Vitest):** `viewFor` non espone mai mani altrui, mazzo o autori delle risposte prima della scelta.
- **Partita simulata (Playwright):** 3 browser isolati giocano fino alla vittoria passandosi i dati dei QR, con ricarica della pagina di un giocatore e dell'host. Controllo gli screenshot in formato telefono.
- **Build:** `npm run build` e controllo dei tipi senza errori.
- **Da provare insieme a te:** POC e poi partita completa su telefoni veri, almeno un iPhone e un Android, sullo stesso Wi-Fi. Questo ambiente non può simularlo.
