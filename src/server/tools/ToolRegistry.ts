import type {
  PermissionLevel,
  TaskArtifact,
  TaskRecord,
  ToolInfo,
  UserSettings,
} from '../../shared/types.ts';
import type { ModelProvider } from '../providers/ModelProvider.ts';
import type { StorageAdapter } from '../storage/StorageAdapter.ts';

export interface ToolContext {
  task: TaskRecord;
  settings: UserSettings;
  storage: StorageAdapter;
  provider: ModelProvider;
  priorOutputs: { stepTitle: string; toolName: string; output: string }[];
  signal?: AbortSignal;
}

export interface ToolExecutionResult {
  output: string;
  artifact?: TaskArtifact;
}

export interface ToolDefinition {
  name: string;
  label: string;
  description: string;
  category: 'workspace' | 'reasoning' | 'utility' | 'web' | 'skill';
  permissionLevel: PermissionLevel;
  inputHint: string;
  isCustomSkill?: boolean;
  execute: (
    input: Record<string, unknown>,
    context: ToolContext,
  ) => Promise<ToolExecutionResult>;
}

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();

  register(tool: ToolDefinition): void {
    this.tools.set(tool.name, tool);
  }

  unregisterCustomSkills(): void {
    for (const [name, tool] of this.tools.entries()) {
      if (tool.isCustomSkill) {
        this.tools.delete(name);
      }
    }
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  listInfo(): ToolInfo[] {
    return Array.from(this.tools.values()).map((t) => ({
      name: t.name,
      label: t.label,
      description: t.description,
      category: t.category,
      permissionLevel: t.permissionLevel,
    }));
  }

  describeForPlanner(): string {
    return Array.from(this.tools.values())
      .map(
        (t) =>
          `- ${t.name} [${t.permissionLevel}] (${t.category}): ${t.description} | Input fields: ${t.inputHint}`,
      )
      .join('\n');
  }
}
