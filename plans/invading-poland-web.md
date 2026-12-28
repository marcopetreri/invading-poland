# Invading Poland: versione web P2P

## Context

Vuoi rigiocare a *Invading Poland - Carte contro l'umanità* (app Android italiana di Meteory, ispirata a Cards Against Humanity) nel browser, con gli amici. Il repository è vuoto, quindi si parte da zero.

Scelte già fatte: stanze private su invito, nessun server da gestire, giudice a rotazione, traduzione italiana delle carte.

Dell'app originale so solo quanto riportano i risultati di ricerca: carta nera al centro, 10 carte bianche in mano, partite online. Il resto segue le regole classiche di Cards Against Humanity.

## Si può fare senza server?

**Sì, con due precisazioni.** I browser si collegano direttamente tra loro via WebRTC, ma:

1. **Per trovarsi serve un intermediario.** La libreria `trystero` (MIT, 0.27.0) usa relay pubblici già esistenti: niente account e niente da installare. I dati della partita non passano da lì.
2. **Alcune reti bloccano il P2P**, soprattutto quelle mobili. Stime di fornitori, non verificate: 10-20% degli utenti. In quei casi serve un ripetitore (TURN). La v1 parte senza, mostra un errore chiaro ("prova con il Wi-Fi") e lascia la configurazione TURN pronta.

**Hosting consigliato: Cloudflare Pages.** Servono solo file statici. GitHub Pages gratuito richiede un repository pubblico, e questo è privato. Il collegamento al tuo account lo fai tu, alla fine.

## Come funziona

- Chi crea la stanza è l'**host**: il suo browser tiene mazzo, mani e punteggi, e applica le regole.
- Gli altri entrano con **link o codice QR**, scelgono un nome e inviano all'host solo le proprie mosse.
- L'host manda a ciascuno solo ciò che può vedere: la propria mano, e le risposte senza autore fino alla scelta del giudice.

**Limiti accettati**
- Se l'host chiude la pagina, la partita va in pausa. Riprende quando la riapre, perché lo stato è salvato nel suo browser. Meglio che l'host usi un computer.
- Un host esperto potrebbe sbirciare le carte altrui. Tra amici è accettabile.

## Regole della v1

- 3-10 giocatori, 10 carte in mano, vittoria a 7 punti (modificabile dall'host).
- Turno: carta nera → tutti tranne il giudice rispondono → il giudice sceglie → punto → si ripescano le carte → il giudice passa al successivo.
- Carte nere con più spazi: si giocano più carte, in ordine.
- Mazzo finito: si rimescolano gli scarti.
- Chi si disconnette rientra con la stessa mano e gli stessi punti. L'host può saltare un assente o rimuovere un giocatore; se manca il giudice, il turno si annulla e le carte tornano in mano.
- Chi entra a partita iniziata gioca dal turno successivo.

Fuori dalla v1: partite pubbliche, chat, timer, carte personalizzate, passaggio automatico dell'host.

## Implementazione

Stack: Vite, React, TypeScript, Vitest, `trystero`, `qrcode`.

1. **Carte** (`scripts/import-cards.ts` → `src/data/cards.it.json`)
   - Collego in sola lettura `TakFog/json-against-humanity-ita` e **controllo licenza e formato prima di usarlo**. La licenza sembra CC BY-NC-SA, ma non l'ho ancora confermata. Se non lo è, mi fermo e te lo dico.
   - Normalizzo in `{ black: [{ text, pick }], white: [text] }`, eliminando doppioni e residui LaTeX.
2. **Motore** (`src/game/engine.ts`, `types.ts`, `view.ts`)
   - Funzione pura `reduce(state, action)`, con casualità iniettata per i test e nessuna dipendenza da rete o interfaccia.
   - `viewFor(state, userId)` è l'unico punto che decide cosa vede ciascun giocatore.
3. **Rete** (`src/net/transport.ts`, `host.ts`, `client.ts`)
   - `transport.ts` è l'unico file che usa Trystero, così si può sostituire.
   - Plugin `roles()` per verificare l'host, `userId` persistente per i rientri, messaggi mirati per le viste private.
   - L'host convalida ogni mossa; relay e TURN si impostano da variabili di build.
4. **Interfaccia** (`src/ui/`): Home, Lobby con link e QR, Tavolo, Classifica finale. In italiano, pensata prima per il telefono, con indicatore di connessione e schermo dell'host tenuto acceso.
5. **Documentazione**: `README.md` con avvio, pubblicazione su Cloudflare Pages e limiti P2P; `CREDITS.md` con attribuzione e licenza delle carte, visibile anche nell'app.

**Nome e licenza:** se le carte sono CC BY-NC-SA, il gioco deve restare non commerciale. "Invading Poland" è il nome di un'app esistente: va bene tra amici, ma da cambiare se vorrai diffonderlo.

Lo sviluppo parte solo dopo l'accordo sul piano, sul branch `claude/keen-carson-yagu1a`.

## Verifica

- **Motore (Vitest):** partita completa, rotazione del giudice, carte con più spazi, mazzo esaurito, disconnessione di giocatore e giudice, mosse non valide.
- **Segretezza (Vitest):** `viewFor` non espone mai mani altrui, mazzo o autori delle risposte prima della scelta.
- **Partita reale (Playwright):** 3 browser isolati giocano fino alla vittoria tramite un relay locale, con ricarica della pagina di un giocatore e dell'host. Controllo gli screenshot su telefono e computer.
- **Build:** `npm run build` e controllo dei tipi senza errori.
- **Da provare insieme a te:** collegamento tra reti diverse (Wi-Fi e 4G/5G). La rete di questo ambiente è limitata e non può simularlo.
