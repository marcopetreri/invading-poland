import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// Il file wasm viene servito da questo sito: di base la libreria lo scaricherebbe da un CDN.
prepareZXingModule({ overrides: { locateFile: () => new URL(wasmUrl, self.location.href).href } })

self.onmessage = async (event: MessageEvent<ImageData>) => {
  try {
    const [found] = await readBarcodes(event.data, { formats: ['QRCode'], maxNumberOfSymbols: 1 })
    self.postMessage({ text: found?.isValid ? found.text : null })
  } catch (error) {
    self.postMessage({ text: null, error: String(error) })
  }
}
