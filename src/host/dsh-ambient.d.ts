declare module '@deepseek-ai/dsh-tools' {
  export interface ToolRunContext {
    readonly callId: string
    readonly rootCallId?: string
    readonly name: string
    readonly arguments: unknown
    readonly signal: AbortSignal
    readonly agent?: {
      readonly session: {
        readonly id: string
      }
    }
  }

  export function defineTool<TArgs = Record<string, unknown>, TOut = unknown>(spec: {
    name: string
    description: string
    parameters: Record<string, unknown>
    output: {
      schema: Record<string, unknown>
      presentationMeta?: (args: TArgs, value: TOut) => unknown
      render: (args: TArgs, value: TOut) => Array<{ type: 'text'; text: string }>
    }
    execute: (args: TArgs, exec: ToolRunContext) => Promise<TOut> | TOut
  }): { readonly name: string; execute(args: unknown, exec: ToolRunContext): Promise<unknown> }
}

declare module '@deepseek-ai/dsh-skill' {
  export const BUNDLED_SKILL_RANK: number
}

declare module '@deepseek-ai/dsh-llm' {
  export function createUserMessage(input: {
    content: Array<{ type: 'text'; text: string }>
    source: Record<string, unknown>
  }): unknown
}
