declare module 'ggwave' {
  export interface GGWave {
    ProtocolId: Record<string, unknown>
    SampleFormat: Record<string, unknown>
    getDefaultParameters(): Record<string, unknown>
    init(parameters: Record<string, unknown>): number
    encode(instance: number, payload: Uint8Array, protocol: unknown, volume: number): Int8Array
    decode(instance: number, samples: Int8Array): Int8Array
  }
  export default function factory(options?: { print?: (text: string) => void; printErr?: (text: string) => void }): Promise<GGWave>
}
