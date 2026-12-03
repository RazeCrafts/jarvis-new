import crypto from 'node:crypto';
import type { CustomSkill, PermissionLevel } from '../../shared/types.ts';
import type { StorageAdapter } from '../storage/StorageAdapter.ts';
import type { ToolRegistry } from '../tools/ToolRegistry.ts';
import { isValidPermissionLevel, sanitizeString } from '../validation.ts';

function normalizeSkillSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return cleaned ? `skill_${cleaned}` : `skill_${crypto.randomUUID().slice(0, 8)}`;
}

export class SkillManager {
  constructor(
    private readonly storage: StorageAdapter,
    private readonly registry: ToolRegistry,
  ) {}

  async syncToRegistry(): Promise<void> {
    const skills = await this.storage.listSkills();
    this.registry.unregisterCustomSkills();

    for (const skill of skills) {
      if (!skill.enabled) continue;
      this.registry.register({
        name: skill.name,
        label: skill.label,
        description: skill.description,
        category: 'skill',
        permissionLevel: skill.permissionLevel,
        inputHint: '{ input?: string }',
        isCustomSkill: true,
        execute: async (toolInput, ctx) => {
          const userArg =
            typeof toolInput.input === 'string' ? toolInput.input.trim() : '';
          const prior = ctx.priorOutputs
            .map((p) => `${p.stepTitle}:\n${p.output.slice(0, 3000)}`)
            .join('\n\n');

          const prompt = [
            `Custom Skill: ${skill.label}`,
            `Skill Instructions:\n${skill.instructionTemplate}`,
            userArg ? `Step Input:\n${userArg}` : '',
            `Task Goal: ${ctx.task.goal}`,
            prior ? `Prior Context:\n${prior}` : '',
          ]
            .filter(Boolean)
            .join('\n\n');

          const res = await ctx.provider.generateText({
            prompt,
            systemInstruction: `You are executing user-approved skill "${skill.label}" for ${ctx.settings.assistantName || 'JARVIS'}.`,
            reasoningDepth: ctx.settings.reasoningDepth,
            providerId: ctx.settings.preferredProvider,
            signal: ctx.signal,
          });

          skill.runCount += 1;
          skill.updatedAt = new Date().toISOString();
          await ctx.storage.saveSkill(skill).catch(() => {});

          return { output: res.text };
        },
      });
    }
  }

  async listSkills(): Promise<CustomSkill[]> {
    return this.storage.listSkills();
  }

  async createSkill(input: {
    label: string;
    description: string;
    instructionTemplate: string;
    permissionLevel?: PermissionLevel;
  }): Promise<CustomSkill> {
    const label = sanitizeString(input.label, 60);
    const description = sanitizeString(input.description, 280);
    const instructionTemplate = sanitizeString(input.instructionTemplate, 3000);
    if (!label || !description || !instructionTemplate) {
      throw new Error('Skill name, description, and instructions are required.');
    }

    const permissionLevel: PermissionLevel = isValidPermissionLevel(input.permissionLevel)
      ? input.permissionLevel
      : 'approved_execution';

    const now = new Date().toISOString();
    const skill: CustomSkill = {
      id: `sk_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      name: normalizeSkillSlug(label),
      label,
      description,
      instructionTemplate,
      permissionLevel,
      enabled: true,
      runCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    const saved = await this.storage.saveSkill(skill);
    await this.syncToRegistry();
    return saved;
  }

  async toggleSkill(id: string, enabled: boolean): Promise<CustomSkill> {
    const list = await this.storage.listSkills();
    const skill = list.find((s) => s.id === id);
    if (!skill) throw new Error('Custom skill not found.');
    skill.enabled = Boolean(enabled);
    skill.updatedAt = new Date().toISOString();
    const saved = await this.storage.saveSkill(skill);
    await this.syncToRegistry();
    return saved;
  }

  async deleteSkill(id: string): Promise<boolean> {
    const removed = await this.storage.deleteSkill(id);
    if (removed) {
      await this.syncToRegistry();
    }
    return removed;
  }
}
