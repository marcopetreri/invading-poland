import { Button, Screen } from './parts'

export function Credits({ onBack }: { onBack(): void }) {
  return (
    <Screen>
      <h1>Crediti</h1>
      <p>
        Le carte sono distribuite con licenza{' '}
        <a href="https://creativecommons.org/licenses/by-nc-sa/2.0/it/">Creative Commons Attribuzione - Non commerciale - Condividi allo stesso modo 2.0 Italia</a>.
      </p>
      <ul className="credits">
        <li>
          Gioco originale: <a href="https://cardsagainsthumanity.com/">Cards Against Humanity</a>
        </li>
        <li>
          Traduzione italiana: Federico, corretta e impaginata da <a href="https://github.com/ilario/Cards-Against-Humanity-ITA">Ilario</a>
        </li>
        <li>
          Espansione: <a href="http://cah42project.it">CaH42project</a>
        </li>
        <li>
          Versione JSON: <a href="https://github.com/TakFog/json-against-humanity-ita">TakFog</a>
        </li>
      </ul>
      <p>I due mazzi sono stati uniti, senza doppioni e con alcuni refusi corretti.</p>
      <p>Questo progetto è gratuito e non è affiliato agli autori né a Cards Against Humanity.</p>
      <div className="grow" />
      <Button onClick={onBack}>Torna all’inizio</Button>
    </Screen>
  )
}
