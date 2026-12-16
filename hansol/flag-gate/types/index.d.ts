/** An order the flagship has open. */
export type Order = { id: string; text: string; plan: string | null }

declare module 'claude-code' {
  interface PluginState {
    'flag-gate': { orders: Order[] }
  }
}
