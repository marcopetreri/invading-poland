# Prototipo: i suoni di collegamento

Quattro suoni, `droid`, `gameboy`, `codec` e `modem`, che portano da un telefono all'altro un codice di 20 byte in circa 2 secondi. Il gioco **non li usa ancora**: il perché e le decisioni sono nel punto 5 del [piano](../../plans/invading-poland-web.md).

Sono suoni "in stile" e rifatti da zero, senza registrazioni o melodie di film e giochi.

## Provarli

Serve Node 24, senza installare altro. Dalla cartella principale del repository:

```sh
node prototypes/sounds/render.ts suoni        # scrive quattro file WAV nella cartella "suoni"
node prototypes/sounds/bench.ts droid 20      # misura un suono per 20 secondi, nelle stanze finte
```

## File

| File | Cosa fa |
|---|---|
| `sounds.ts` | Le quattro partiture, e dal codice al suono |
| `listen.ts` | Dal suono al codice |
| `reed-solomon.ts` | 8 byte di controllo, che correggono le note capite male |
| `room.ts` | La stanza finta: eco, voci, altoparlante scadente |
| `bench.ts` | Conta quante volte un suono viene capito |
| `render.ts` | Scrive i file da ascoltare |

## Limiti

- I risultati vengono solo da stanze finte: mancano i telefoni veri.
- `gameboy` fatica con le voci forti vicine e con molta eco.
- `listen.ts` lavora su una registrazione già completa. Nel gioco dovrà ascoltare il microfono in continuo, come fa oggi `src/net/whistle.ts`.
