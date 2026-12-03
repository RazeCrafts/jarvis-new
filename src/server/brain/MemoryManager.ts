import crypto from 'node:crypto';
import type { MemoryCategory, MemoryItem } from '../../shared/types.ts';
import type { StorageAdapter } from '../storage/StorageAdapter.ts';
import { isValidMemoryCategory, sanitizeString } from '../validation.ts';

export class MemoryManager {
  constructor(private readonly storage: StorageAdapter) {}

  async listMemories(): Promise<MemoryItem[]> {
    return this.storage.listMemories();
  }

  async getActiveMemories(): Promise<MemoryItem[]> {
    const all = await this.storage.listMemories();
    return all.filter((m) => m.enabled);
  }

  async createMemory(input: {
    category: MemoryCategory;
    title: string;
    content: string;
    enabled?: boolean;
  }): Promise<MemoryItem> {
    if (!isValidMemoryCategory(input.category)) {
      throw new Error('Invalid memory category.');
    }
    const title = sanitizeString(input.title, 100);
    const content = sanitizeString(input.content, 2000);
    if (!title || !content) {
      throw new Error('Memory title and content are required.');
    }

    const now = new Date().toISOString();
    const item: MemoryItem = {
      id: `mem_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      category: input.category,
      title,
      content,
      enabled: input.enabled !== false,
      createdAt: now,
      updatedAt: now,
    };
    return this.storage.saveMemory(item);
  }

  async updateMemory(
    id: string,
    patch: Partial<Pick<MemoryItem, 'category' | 'title' | 'content' | 'enabled'>>,
  ): Promise<MemoryItem> {
    const list = await this.storage.listMemories();
    const existing = list.find((m) => m.id === id);
    if (!existing) {
      throw new Error('Memory entry not found.');
    }

    const next: MemoryItem = {
      ...existing,
      updatedAt: new Date().toISOString(),
    };
    if (patch.category !== undefined) {
      if (!isValidMemoryCategory(patch.category)) {
        throw new Error('Invalid memory category.');
      }
      next.category = patch.category;
    }
    if (patch.title !== undefined) {
      const clean = sanitizeString(patch.title, 100);
      if (!clean) throw new Error('Memory title cannot be empty.');
      next.title = clean;
    }
    if (patch.content !== undefined) {
      const clean = sanitizeString(patch.content, 2000);
      if (!clean) throw new Error('Memory content cannot be empty.');
      next.content = clean;
    }
    if (patch.enabled !== undefined) {
      next.enabled = Boolean(patch.enabled);
    }

    return this.storage.saveMemory(next);
  }

  async deleteMemory(id: string): Promise<boolean> {
    return this.storage.deleteMemory(id);
  }
}
