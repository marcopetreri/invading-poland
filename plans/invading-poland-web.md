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

## Permessi dei telefoni

Senza questi permessi i telefoni non si collegano, e il browser non spiega perché.

| Telefono | Permesso | Dove si attiva | Stato |
|---|---|---|---|
| Tutti, chi entra | Fotocamera | Richiesta del browser al primo uso | Confermato |
| Tutti, chi ospita | Microfono, solo con QR e fischi | Richiesta del browser al primo uso | Confermato |
| Android 17 o successivo, Chrome | Dispositivi nelle vicinanze ([rete locale](https://developer.android.com/privacy-and-security/local-network-permission)) | Impostazioni → App → Chrome → Autorizzazioni | Confermato dalla prova: senza, errore di rete |
| Android, Chrome | Accesso alla rete locale per il sito | Richiesta di Chrome, se compare | Da verificare: per WebRTC potrebbe arrivare in una versione futura |
| iPhone, tutti i browser | Rete locale | Non va chiesto: iOS [non lo richiede alle pagine web](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy) | Secondo Apple; funziona nelle prove con Safari |

Servono anche lo stesso Wi-Fi, non per ospiti, e nessuna VPN attiva.

**Richiesta attiva.** Una pagina web non può aprire le impostazioni del telefono né attivare un permesso da sola: può solo far comparire la richiesta, quando il sistema lo consente.

- **Fotocamera:** l'app la chiede dopo un tocco, spiegando prima a cosa serve.
- **Rete locale su Android:** prima del collegamento l'app prova a contattare un indirizzo locale, così Chrome mostra la richiesta. Provato in Chromium 159 su computer: compare solo se all'indirizzo risponde qualcosa, quindi l'app contatta il router. Confermato su Android.
- **Rete locale su iPhone:** non c'è una richiesta da far comparire. L'aiuto lo spiega e, se il collegamento fallisce, indica dove controllare.

**Schermata di aiuto "Permessi".** Riconosce telefono e browser e mostra solo i passaggi che servono.

- Si apre dalla Home, prima del primo collegamento e **da sola quando il collegamento fallisce**, al posto del generico errore di rete.
- Indica lo stato dei permessi che il browser permette di leggere. Per gli altri dice come controllarli, senza dichiararli attivi.
- Ha un pulsante "Riprova".

## Pubblicazione

**GitHub Pages**, su `https://marcopetreri.github.io/invading-poland/`. È gratuito perché il repository è pubblico, è in HTTPS (necessario per la fotocamera) e non richiede altri account. I giocatori non devono registrarsi.

- Un workflow (`.github/workflows/pages.yml`) pubblica il sito a ogni aggiornamento di `main`.
- Pages va attivato una volta sola: *Settings → Pages → Source: GitHub Actions*. Lo fai tu.
- Codice, carte e sito sono visibili a tutti.

## Come funziona

- Chi crea la stanza è l'**host**: il suo browser tiene mazzo, mani e punteggi, e applica le regole.
- Gli altri entrano **faccia a faccia o con QR e fischi**, scelgono un nome e inviano all'host solo le proprie mosse. Ognuno è collegato solo all'host.
- L'host manda a ciascuno solo ciò che può vedere: la propria mano, e le risposte senza autore fino alla scelta del giudice.

**Limiti accettati**
- Se l'host ricarica o riapre la pagina, la partita riprende da dov'era perché è salvata nel suo browser, ma **tutti devono ripetere il gesto**. Può succedere anche se blocca il telefono, cambia app o riceve una chiamata.
- Se l'host abbandona del tutto, la partita finisce (vedi v2).
- Se cade un solo giocatore, ripete il gesto solo lui.
- Lo schermo resta acceso durante la partita, dove il browser lo permette, per ridurre le cadute.
- Alcune reti Wi-Fi per ospiti impediscono ai dispositivi di vedersi: lì il gioco non funziona.
- Un host esperto potrebbe sbirciare le carte altrui. Tra amici è accettabile.

## Regole della v1

- 3-10 giocatori (consigliati 4-8), 10 carte in mano, vittoria a 7 punti (modificabile dall'host).
- Turno: carta nera → tutti tranne il giudice rispondono → il giudice sceglie → punto → si ripescano le carte → il giudice passa al successivo.
- Carte nere con più spazi: si giocano più carte, in ordine.
- Mazzo finito: si rimescolano gli scarti.
- Chi si disconnette ripete il gesto e rientra con la stessa mano e gli stessi punti. L'host può saltare un assente o rimuovere un giocatore; se manca il giudice, il turno si annulla e le carte tornano in mano.
- Chi entra a partita iniziata gioca dal turno successivo.

Fuori dalla v1: gioco a distanza, partite pubbliche, chat, timer, carte personalizzate, passaggio dell'host.

## Previsto per la v2

I punti da 1 a 8 si definiscono insieme, uno alla volta e in quest'ordine. Il codice di un punto parte solo quando non ha più domande aperte.

Definiti i punti che toccano le schermate (da 1 a 8), si preparano i mockup con i flussi e le animazioni, da provare sul telefono e rivedere insieme passo per passo. Il codice del gioco parte dopo.

**Revisione dei mockup:** visti tutti gli otto passi: Home, Stanza, Entrare, Rispondere, Giudicare, Ascoltare, Vincitore e Imprevisti.

### 1. Il vincitore diventa giudice

**Definito.** Chi vince un turno è il giudice di quello dopo. Sostituisce la rotazione della v1.

1. Il giudice sceglie la risposta migliore e tutti vedono chi ha vinto e chi ha scritto le altre.
2. Lo stesso giudice chiude il turno quando vuole.
3. Tutti i telefoni annunciano il nuovo giudice.
4. Il nuovo giudice inizia il turno quando è pronto. Solo allora compare la nuova carta nera.

Casi particolari:
- **Turno annullato:** tutti vedono un avviso con il motivo e il nuovo giudice. Le carte bianche giocate tornano in mano a chi le aveva giocate. Succede solo se chi ospita salta o toglie il giudice, oppure tutti quelli che dovevano rispondere.
- **Pesca del nuovo giudice:** serve dopo un turno annullato o se il vincitore è scollegato o uscito. È a caso tra i giocatori collegati, escluso chi era giudice nel turno appena finito.
- **Giudice che non risponde:** chi ospita può far pescare un altro giudice. Se ha già scelto e non chiude il turno, chi ospita può chiuderlo al suo posto. Così la partita non si blocca.
- **Prima partita:** il primo giudice è a caso.
- **"Gioca ancora":** il primo giudice è chi ha vinto la partita precedente.

### 2. Il giudice rivela le carte

**Definito.** È il giudice a scandire il ritmo, come nel gioco di carte: le risate devono avere il giusto tempismo.

1. Quando tutti hanno giocato, le risposte arrivano sul telefono del giudice, coperte e mescolate.
2. Il giudice ne scopre una alla volta, nell'ordine che vuole. La vede solo lui, e la sua frase nera si completa.
3. La legge ad alta voce, poi con un tocco la rivela agli altri: solo allora compare completata anche sui loro telefoni. Deve farlo prima di scoprire la prossima.
4. Il giudice sceglie la migliore solo dopo averle scoperte tutte. Quelle scoperte restano visibili a lui, per rileggerle.

- **Gli altri giocatori** vedono solo le risposte già rivelate, come carte nere completate che si accumulano. Quando ne viene rivelata una nuova, la precedente scivola in alto e passa in secondo piano. Non vedono mai quelle ancora da rivelare.
- **Fine turno:** si vedono la risposta vincente e le altre, tutte con i nomi.
- **Risposte da due o più carte:** un solo tocco, e le carte si scoprono una dopo l'altra, a circa mezzo secondo.
- **Segretezza:** il testo di una risposta arriva al giudice quando la scopre e agli altri quando la rivela, non prima.

### 3. Animazioni e transizioni

**Definito, da regolare sui mockup.** Un'animazione serve solo se spiega cosa è appena successo.

1. **Nuovo giudice:** il nome entra in grande e resta finché non inizia il turno.
2. **Nuova carta nera:** arriva coperta e si gira.
3. **Carta giocata:** la carta bianca vola verso quella nera.
4. **Il giudice scopre:** la carta bianca si gira e la frase si completa.
5. **Il giudice rivela:** la nuova carta nera completata sale dal basso, la precedente scivola in alto, più piccola e scura.
6. **Vincitore:** la carta vincente viene in primo piano e, dopo circa 1 secondo, compare il nome.

- Tra una schermata e l'altra, una dissolvenza rapida.
- Durano da 0,2 a 0,5 secondi, tranne la pausa prima del vincitore, e non bloccano mai i tocchi.
- Con "Riduci movimento" attivo sul telefono diventano semplici dissolvenze.
- **Pila delle risposte rivelate:** quella attuale è intera, delle ultime due si vedono i bordi, le altre si rileggono scorrendo in alto.

### 4. Giudice più in risalto

**Definito.** Deve essere subito chiaro chi è il giudice. Il tavolo resta rosso su tutti i telefoni.

- **Martelletto:** sempre accanto al nome del giudice, in alto durante il turno, nella lista dei giocatori e nella classifica.
- **Fascia bianca in alto,** da bordo a bordo e più grande di adesso, che dice anche cosa sta succedendo: "Giudica Marta", "Marta sta leggendo", "Marta sta scegliendo".
- **Annuncio a tutto schermo** al cambio: gli altri leggono "Il prossimo giudice è Sara", Sara legge "Tocca a te giudicare".

### 5. Collegamento: QR e fischi come metodo principale

**Definito, da provare sui telefoni veri.**

- "QR e fischi" è il metodo normale: chi entra inquadra il QR e il suo telefono fischia, senza scegliere niente.
- **"Due QR" è la riserva** e prende il posto di "Faccia a faccia". La attiva solo chi ospita, con un pulsante nella stanza, e tutti e due usano la fotocamera posteriore:
  1. Chi entra inquadra il QR di chi ospita, che avvisa da solo il telefono di non suonare.
  2. Sul telefono di chi entra compare il QR di risposta.
  3. Chi ospita lo inquadra, come un biglietto. La sua fotocamera è già accesa, quindi non tocca niente.
- Spariscono l'interruttore tra i due modi, "Leggi il suo QR" e l'uso della fotocamera frontale.
- Una volta attivata, la riserva resta attiva per i giocatori successivi, finché chi ospita non torna ai fischi.
- **Suggerimento a chi ospita:** "Stanza rumorosa o volume basso? Usa due QR", sempre visibile ma discreto. Va in evidenza se il telefono sente dei fischi e non li capisce per due volte.
- **Suggerimento a chi entra:** dopo tre suoni senza collegamento il telefono si ferma e mostra "Riprova", con il messaggio "Non ci sentiamo. Alza il volume, oppure chiedi a chi ospita di toccare Usa due QR".
- **Pausa di 1,5 secondi** tra un suono e l'altro, invece degli 0,7 di adesso, per non stordire le persone. Ogni tanto è di 3 secondi: il perché è nel punto 6.
- **Al posto della barra del microfono,** un cerchietto con l'icona del microfono: fermo quando aspetta, pulsa quando sente il suono, diventa una spunta quando lo ha capito.
- **Quattro suoni al posto dei fischi di oggi:** droide, Game Boy, codec e modem, da circa 2 secondi l'uno. Per ora si usano solo questi.
- **Il suono è a caso e lo dice il QR:** chi entra non sceglie niente, e il telefono di chi ospita sa già quale suono aspettarsi.
- **Com'è fatto ogni suono:** parti pulite e sempre uguali, che lo fanno riconoscere, intervallate a gruppetti di note che sono i dati. Sono "in stile" e rifatti da zero: niente registrazioni o melodie di film e giochi.

**Pagina di prova:** il collegamento nuovo si prova da solo su [`/try/`](https://marcopetreri.github.io/invading-poland/try/), senza cambiare il gioco. Si può ospitare, entrare, scegliere il suono e forzare la versione lunga. "Prova solo i suoni" conta quanti suoni si capiscono su 10 e non richiede il Wi-Fi. Quando va bene sui telefoni veri, lo stesso codice passa nel gioco e la pagina si toglie. I suoni sono in [`src/net/sounds`](../src/net/sounds).

**Da tenere presente:** i suoni sono così corti perché portano solo 20 byte. Per riuscirci bisogna modificare i dati di connessione generati dal browser, cosa che Chrome ha annunciato di voler bloccare. Se la modifica non è possibile, il gioco passa da solo a una versione più lunga, circa il doppio.

**Da provare sui telefoni veri:**
- I quattro suoni, anche con voci forti vicine. Nelle simulazioni droide, codec e modem passano quasi sempre entro il secondo ascolto. Il Game Boy fatica con le voci forti (7 volte su 25): se non regge neanche dal vivo, si rivede.
- La modifica ai dati di connessione, su iPhone e Android.
- "Due QR", con la fotocamera posteriore di chi ospita puntata sul telefono di chi entra.

### 6. Stanza con il QR sempre visibile

**Definito.**
- Creata la stanza, la schermata dei giocatori mostra sempre il QR di chi ospita, così aggiungere il prossimo è immediato.
- In alto c'è il selettore dei punti per vincere.
- Sotto, la lista dei giocatori riempie lo spazio rimanente e scorre. Quando si aggiunge qualcuno, scorre da sola fino in fondo.
- Arrivati a 10 giocatori il QR sparisce e la lista prende il suo posto.

**Da tenere presente:** con il collegamento attuale ogni QR vale per un solo giocatore, quindi va rigenerato dopo ogni ingresso. Con i fischi, il microfono di chi ospita resta acceso finché la schermata è aperta.

**Due persone insieme**
- Ogni QR vale per una persona sola: entra la prima che viene capita, e subito compare un QR nuovo.
- **Il QR si copre appena il telefono di chi ospita sente un suono,** con la scritta "Sta entrando qualcuno…", così nel frattempo nessun altro lo inquadra. Se non arriva un codice, torna visibile.
- Se due persone inquadrano proprio nello stesso istante, i suoni si sovrappongono. Per separarli, dopo un tentativo non riuscito ogni telefono sceglie a caso se aspettare 1,5 o 3 secondi. Nelle simulazioni, con 1,6 secondi di distanza almeno uno dei due è stato capito 39 volte su 39.
- Chi resta fuori legge "Forse è entrato qualcun altro. Inquadra il nuovo QR".

**A partita iniziata**
- Sul tavolo, chi ospita ha un pulsante "Giocatori" che apre la stessa schermata, così chi arriva tardi può entrare. Gioca dal turno successivo.
- I punti per vincere si vedono ma non si cambiano più.
- Il microfono è acceso solo mentre questa schermata è aperta.

**Riserva "Due QR"**
- Il pulsante è piccolo, sotto il QR, accanto al suggerimento: "Stanza rumorosa o volume basso? **Usa due QR**". Quando è attivo diventa "Torna ai suoni".

### 7. Icone

**Definito, da giudicare sui mockup.** Un'icona sostituisce il testo solo se si capisce al volo e se sbagliare tocco non fa danni.

- **Solo icona:**
  - "Giocatori", in alto sul tavolo: due sagome.
  - "Ha giocato": una spunta. "Sta scegliendo": tre puntini che si muovono.
  - "3 punti", nelle liste: 3 e una piccola carta nera.
  - "Siete in 4. Si gioca da 3 a 10", nella stanza: due sagome e "4/10".
  - "Chiudi la stanza": una porta nell'angolo, con la conferma scritta come adesso.
- **Icona e testo:** la fascia del giudice, "Non risponde", "Usa due QR" e "Torna ai suoni".
- **Solo testo:** i pulsanti grandi, i messaggi, le conferme, l'aiuto sui permessi, "Permessi del telefono" e "Crediti".
- **Stile:** disegnate apposta, piene e semplici, in bianco e nero come le carte. Niente emoji, che cambiano da un telefono all'altro. Chi usa la lettura dello schermo sente comunque il testo.

### 8. Carta nera animata nella schermata iniziale

**Definito.** Ogni 6 secondi la carta mostra una frase e una risposta prese a caso, con un'animazione semplice.

1. La carta nera si gira e mostra la frase con lo spazio vuoto.
2. Dopo circa 1,5 secondi la risposta compare nello spazio, e resta fino alla fine del giro. Se le risposte sono due o tre, compaiono insieme.

- Se frase e risposta superano insieme i 100 caratteri, ne pesca altre: in 6 secondi non si leggerebbero. Vale solo per la Home, e conta solo la lunghezza: nessuna carta è esclusa per il contenuto.
- Si ferma mentre si scrive il nome. Con "Riduci movimento" diventa una dissolvenza.

### Già in lista

- **Passaggio volontario dell'host:** prima di uscire, l'host tocca "Passa la partita" e la invia a un altro giocatore, che diventa il nuovo host. Tutti ripetono il gesto con lui.

## Previsto per la v3

### Gioco con i dati mobili

**Da capire.** Senza Wi-Fi il collegamento diretto non funziona, e la prova con l'hotspot non è riuscita. Le strade possibili:
- **Postino pubblico (MQTT):** nessun account e un solo QR uguale per tutti, senza fischi. È un servizio gratuito di prova, senza garanzie.
- **Postino nostro (per esempio Cloudflare):** serve un account con piano gratuito, più un piccolo programma da pubblicare.
- **TURN:** mantiene il collegamento attuale, ma richiede un account e credenziali temporanee.
- **Solo STUN:** nessun account, ma può fallire proprio tra due telefoni sui dati mobili.

## Implementazione

Stack: Vite, React, TypeScript, Vitest, `qrcode` (crea i QR), `zxing-wasm` (li legge). WebRTC è quello nativo del browser.

1. **POC del collegamento**, prima di tutto il resto. **Fatta**, poi sostituita dal gioco, che ne riusa il codice.
   - Una pagina senza gioco: due telefoni si collegano faccia a faccia e si scambiano un messaggio. Mostra tempi ed errori.
   - Ha una PR separata, dopo l'unione di quella del piano. Va online su GitHub Pages quando la unisci a `main`.
   - **Esito della prima prova:** il faccia a faccia è macchinoso, fino a 80 secondi. Funziona tra due iPhone con Safari; con Android serve il permesso "Dispositivi nelle vicinanze".
   - **Seconda prova, QR e suono:** chi entra inquadra il QR con la fotocamera posteriore e il suo telefono risponde con un suono di circa 5 secondi, che l'host sente dal microfono. Riserva: l'host legge il QR di risposta. **Esito:** il collegamento riesce, ma il suono è brutto e troppo lungo.
   - **Terza prova, suono:** due versioni da circa 2,7 secondi, una melodia con i dati quasi inudibili e una semplice udibile. **Esito:** da iPad ad Android la melodia è passata al primo colpo, da iPhone ad Android solo il suono udibile. Da Android a iPhone il risultato è irregolare.
   - **Quarta prova, due modi a confronto:** faccia a faccia con il nuovo lettore di QR, oppure QR e fischi. I fischi sono udibili, durano circa 3 secondi e usano un codificatore scritto da noi, che corregge gli errori e somma le ripetizioni. **Esito:** tra due iPhone entrambi i modi sono affidabili. Da riprovare tra Android e iPhone.
   - **Decisione:** si prosegue, e nel gioco restano entrambi i modi.
2. **Carte** (`scripts/import-cards.ts` → `src/data/cards.it.json`)
   - Vengono da `TakFog/json-against-humanity-ita`: la traduzione "sfoltita" dagli autori più l'espansione CaH42project. Licenza confermata: CC BY-NC-SA 2.0 IT.
   - 159 carte nere e 662 bianche, in `{ black: [{ text, pick }], white: [text] }`. Tolti solo i doppioni e corretti i refusi: **nessuna carta è esclusa per il contenuto**.
3. **Motore** (`src/game/engine.ts`, `types.ts`, `view.ts`)
   - Funzione pura `reduce(state, action)`, con casualità iniettata per i test e nessuna dipendenza da rete o interfaccia.
   - `viewFor(state, playerId)` è l'unico punto che decide cosa vede ciascun giocatore.
   - Ogni giocatore ha un numero pubblico e un identificativo segreto, noto solo a lui e all'host: serve a rientrare senza che altri possano prendere il suo posto.
4. **Rete** (`src/net/`)
   - `pairing.ts` collega due telefoni, `link.ts` tiene il collegamento, `host.ts` e `client.ts` portano le mosse da una parte e le viste dall'altra.
   - Il QR di chi ospita dice anche come rispondere, quindi i due telefoni si collegano anche se è scelto un modo diverso.
   - `signal.ts` riduce i dati di connessione al minimo per il QR e li ricostruisce, senza alterare quelli generati dal browser: Chrome sta bloccando queste modifiche.
   - `scanner.ts` gestisce fotocamera frontale o posteriore e lettura dei QR.
   - Un identificativo salvato nel telefono permette di rientrare con le proprie carte. L'host convalida ogni mossa.
5. **Interfaccia** (`src/ui/`): Home, Permessi, Lobby, Collegamento, Tavolo, Classifica finale. In italiano, pensata per il telefono, con indicatore di connessione.
6. **Documentazione**: `README.md` con avvio, pubblicazione e limiti del collegamento; `CREDITS.md` con attribuzione e licenza delle carte, visibile anche nell'app.

**Nome e licenza:** le carte sono CC BY-NC-SA, quindi il gioco deve restare non commerciale. Il nome resta "Invading Poland", per scelta, anche se è quello di un'app esistente.

Lo sviluppo parte solo dopo l'accordo sul piano.

## Verifica

- **Motore (Vitest):** partita completa, rotazione del giudice, carte con più spazi, mazzo esaurito, disconnessione di giocatore e giudice, mosse non valide.
- **Segretezza (Vitest):** `viewFor` non espone mai mani altrui, mazzo o autori delle risposte prima della scelta.
- **Partita simulata (Playwright):** 3 browser isolati giocano fino alla vittoria passandosi i dati dei QR, con ricarica della pagina di un giocatore e dell'host. Controllo gli screenshot in formato telefono.
- **Permessi:** con Playwright, fotocamera negata e collegamento fallito aprono l'aiuto giusto per Android e iPhone. Su telefoni veri, controlliamo se la richiesta attiva compare e se le istruzioni corrispondono ai menu.
- **Build:** `npm run build` e controllo dei tipi senza errori.
- **Da provare insieme a te:** POC e poi partita completa su telefoni veri, almeno un iPhone e un Android, sullo stesso Wi-Fi. Controlliamo anche che il telefono dell'host regga 9 collegamenti. Questo ambiente non può simularlo.
