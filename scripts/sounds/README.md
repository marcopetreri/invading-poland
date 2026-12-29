# I suoni di collegamento: ascoltarli e misurarli

Quattro suoni, `droid`, `gameboy`, `codec` e `modem`, che portano da un telefono all'altro un codice di 20 byte in circa 2 secondi. Il codice è in [`src/net/sounds`](../../src/net/sounds). Il perché e le decisioni sono nel punto 5 del [piano](../../plans/invading-poland-web.md).

Sono suoni "in stile" e rifatti da zero, senza registrazioni o melodie di film e giochi.

## Provarli

Serve Node 24, senza installare altro. Dalla cartella principale del repository:

```sh
node scripts/sounds/render.ts suoni        # scrive quattro file WAV nella cartella "suoni"
node scripts/sounds/bench.ts droid 20      # misura un suono per 20 secondi, nelle stanze finte
```

## File

| File | Cosa fa |
|---|---|
| `src/net/sounds/sounds.ts` | Le quattro partiture, e dal codice al suono |
| `src/net/sounds/listen.ts` | Ascolta il microfono in continuo: si accorge del suono dopo mezzo secondo, poi ne ricava il codice |
| `src/net/sounds/reed-solomon.ts` | I byte di controllo, che correggono le note capite male |
| `room.ts` | La stanza finta: eco, voci, altoparlante scadente |
| `bench.ts` | Conta quante volte un suono viene capito |
| `render.ts` | Scrive i file da ascoltare |

## Limiti

- I numeri vengono solo da stanze finte. Sui telefoni veri il collegamento è stato provato e funziona, ma senza misure.
- `gameboy` fatica con le voci forti vicine e con molta eco.
