import type {
  AgentTool,
  ToolCall,
  ToolContext,
  ToolDescription,
} from '../core/types.js';

export class ToolRegistry {
  private readonly tools = new Map<string, AgentTool>();

  register(tool: AgentTool): void {
    if (this.tools.has(tool.name)) {
      throw new Error('A tool named ' + tool.name + ' is already registered');
    }
    this.tools.set(tool.name, tool);
  }

  listDescriptions(): ToolDescription[] {
    return [...this.tools.values()].map(
      ({ name, description, parameters }) => ({
        name,
        description,
        parameters,
      }),
    );
  }

  async execute(
    call: ToolCall,
    context: ToolContext,
    signal: AbortSignal,
  ): Promise<string> {
    signal.throwIfAborted();
    const tool = this.tools.get(call.name);
    if (!tool) throw new Error('Tool is not allow-listed: ' + call.name);
    return tool.execute(call.input, context, signal);
  }
}