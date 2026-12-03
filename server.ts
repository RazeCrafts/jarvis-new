import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { AutomationEngine } from './src/server/brain/AutomationEngine.ts';
import { IntentProcessor } from './src/server/brain/IntentProcessor.ts';
import { MemoryManager } from './src/server/brain/MemoryManager.ts';
import { SkillManager } from './src/server/brain/SkillManager.ts';
import { TaskManager } from './src/server/brain/TaskManager.ts';
import {
  analyzeDocumentWithGemini,
  createGenieWorldSession,
  evaluateWithDecisionsApi,
  generateOrAnimateStudioVideo,
  generateOrEditStudioImage,
  generateStudioMusic,
  memoriesToSemanticCandidates,
  pollDeepResearchTask,
  runSemanticSearch,
  startDeepResearchTask,
  synthesizeStudioSpeech,
  transcribeStudioAudio,
  type DecisionQuestionPayload,
  type SemanticCandidate,
} from './src/server/capabilities/geminiSuites.ts';
import { attachLiveWebSockets } from './src/server/capabilities/liveBridge.ts';
import { isGeminiConfigured } from './src/server/providers/geminiClients.ts';
import { ModelRouter } from './src/server/providers/ModelRouter.ts';
import { FileStorageAdapter } from './src/server/storage/FileStorageAdapter.ts';
import { registerBuiltinTools } from './src/server/tools/builtinTools.ts';
import { ToolRegistry } from './src/server/tools/ToolRegistry.ts';
import {
  isValidId,
  sanitizeString,
  validateCustomProviderPayload,
  validateSettingsPayload,
} from './src/server/validation.ts';
import type {
  ChatMessage,
  CustomProviderConfig,
  DesktopPairingRecord,
  GroundingMode,
  GroundingSource,
  HealthInfo,
  ProviderStatus,
  RoutingTaskType,
} from './src/shared/types.ts';

const PORT = 3000;

function deriveTitle(messageText: string): string {
  const cleaned = messageText.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New conversation';
  return cleaned.length > 56 ? `${cleaned.slice(0, 53)}...` : cleaned;
}

function sendSse(res: Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function startServer(): Promise<void> {
  const app = express();
  const storage = new FileStorageAdapter(process.cwd());
  await storage.init();

  const modelRouter = new ModelRouter(storage);
  await modelRouter.syncCustomProviders();

  const toolRegistry = new ToolRegistry();
  registerBuiltinTools(toolRegistry);

  const memoryManager = new MemoryManager(storage);
  const skillManager = new SkillManager(storage, toolRegistry);
  await skillManager.syncToRegistry();

  const intentProcessor = new IntentProcessor(modelRouter);
  const taskManager = new TaskManager(storage, modelRouter, toolRegistry);
  await taskManager.recoverInterruptedTasks();

  const automationEngine = new AutomationEngine(storage, taskManager);
  automationEngine.startScheduler();

  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const storageMeta = storage.getMetadata();
    const configuredProviders = modelRouter.getConfiguredProviderIds();
    const payload: HealthInfo = {
      ok: true,
      appName: 'JARVIS',
      phase: 'Phase 0–11 Web Workspace',
      storageAdapter: storageMeta.adapterName,
      storageLocation: storageMeta.location,
      geminiConfigured: configuredProviders.includes('gemini'),
      configuredProviders,
      activeModel: modelRouter.defaultModel,
      timestamp: new Date().toISOString(),
    };
    res.json(payload);
  });

  app.post('/api/health/gemini', async (_req: Request, res: Response) => {
    const result = await modelRouter.checkProvider('gemini');
    res.status(result.ok ? 200 : result.code === 'MISSING_KEY' ? 503 : 502).json(result);
  });

  app.post('/api/health/provider/:id', async (req: Request, res: Response) => {
    const providerId = sanitizeString(req.params.id, 64);
    if (!providerId) {
      res.status(400).json({ error: 'Provider ID is required.' });
      return;
    }
    const model = sanitizeString(req.body?.model, 120) || undefined;
    const result = await modelRouter.checkProvider(providerId, model);
    const status = result.ok
      ? 200
      : result.code === 'NOT_FOUND'
        ? 404
        : result.code === 'MISSING_KEY'
          ? 503
          : 502;
    res.status(status).json(result);
  });

  app.get('/api/providers', async (_req: Request, res: Response) => {
    await modelRouter.syncCustomProviders();
    const providers: ProviderStatus[] = [
      ...modelRouter.listStatuses(),
      {
        id: 'windows-agent',
        name: 'Windows Desktop Agent',
        model: 'Tauri / Local OS Bridge',
        models: ['Tauri / Local OS Bridge'],
        apiFormat: 'companion',
        envKeyHint: 'WINDOWS_PAIRING_TOKEN',
        requiresApiKey: false,
        speedTier: 'fast',
        phase: 3,
        configured: false,
        status: 'planned',
        capabilities: ['Window Control', 'Local Filesystem', 'OS Commands'],
        summary:
          'Requires the separate paired Windows Desktop companion executable running locally on your PC.',
      },
    ];
    res.json({ providers });
  });

  app.get('/api/providers/:id/models', async (req: Request, res: Response) => {
    const id = sanitizeString(req.params.id, 64);
    if (!id) {
      res.status(400).json({ error: 'Provider ID is required.' });
      return;
    }
    try {
      const models = await modelRouter.discoverModels(id);
      res.json({ providerId: id, models });
    } catch (error) {
      res.status(404).json({
        error: error instanceof Error ? error.message : 'Failed to list provider models.',
      });
    }
  });

  app.post('/api/providers/custom', async (req: Request, res: Response) => {
    const validation = validateCustomProviderPayload(req.body);
    if (!validation.ok) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const slug = validation.data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24);
    const id = `custom_${slug || 'provider'}_${crypto.randomUUID().replace(/-/g, '').slice(0, 6)}`;

    const record: CustomProviderConfig = {
      id,
      ...validation.data,
      createdAt: new Date().toISOString(),
    };

    const saved = await storage.saveCustomProvider(record);
    await modelRouter.syncCustomProviders();
    res.status(201).json({ provider: saved, providers: modelRouter.listStatuses() });
  });

  app.delete('/api/providers/custom/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id) || !id.startsWith('custom_')) {
      res.status(400).json({ error: 'Invalid custom provider ID.' });
      return;
    }
    const deleted = await storage.deleteCustomProvider(id);
    if (!deleted) {
      res.status(404).json({ error: 'Custom provider not found.' });
      return;
    }
    await modelRouter.syncCustomProviders();
    res.json({ deleted: true, id });
  });

  app.post('/api/brain/route', async (req: Request, res: Response) => {
    const prompt = sanitizeString(req.body?.prompt, 8000);
    if (!prompt) {
      res.status(400).json({ error: 'Prompt is required to recommend a route.' });
      return;
    }
    try {
      const settings = await storage.getSettings();
      const explicitProviderId = sanitizeString(req.body?.providerId, 64) || undefined;
      const explicitModel = sanitizeString(req.body?.model, 120) || undefined;
      const decision = await modelRouter.decideRoute({
        prompt,
        settings,
        explicitProviderId,
        explicitModel,
      });
      res.json(decision);
    } catch (error) {
      res.status(modelRouter.isConfigured() ? 400 : 503).json({
        error: error instanceof Error ? error.message : 'Unable to determine route.',
      });
    }
  });

  app.get('/api/tools', (_req: Request, res: Response) => {
    res.json({ tools: toolRegistry.listInfo() });
  });

  app.post('/api/brain/intent', async (req: Request, res: Response) => {
    const rawMessage = req.body?.message;
    const message = typeof rawMessage === 'string' ? rawMessage.trim() : '';
    if (!message || message.length > 8000) {
      res.status(400).json({ error: 'Message must be between 1 and 8,000 characters.' });
      return;
    }
    try {
      const settings = await storage.getSettings();
      const analysis = await intentProcessor.analyze(message, settings);
      res.json(analysis);
    } catch (error) {
      res.status(modelRouter.isConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Failed to analyze intent.',
      });
    }
  });

  // --- Side-by-Side Model Comparison Arena ---
  app.post('/api/assistant/compare', async (req: Request, res: Response) => {
    const prompt = sanitizeString(req.body?.prompt, 8000);
    const rawTargets: unknown[] = Array.isArray(req.body?.targets) ? req.body.targets : [];
    if (!prompt || rawTargets.length < 2) {
      res.status(400).json({ error: 'A prompt and at least 2 provider targets are required.' });
      return;
    }

    const targets = rawTargets.slice(0, 3).map((t) => {
      const obj = (t && typeof t === 'object' ? t : {}) as {
        providerId?: unknown;
        model?: unknown;
      };
      return {
        providerId: sanitizeString(obj.providerId, 64),
        model: sanitizeString(obj.model, 120) || undefined,
      };
    });

    const settings = await storage.getSettings();
    const memories = settings.memoryEnabled ? await memoryManager.getActiveMemories() : [];
    const memContext =
      memories.length > 0
        ? `User Memory:\n${memories.map((m) => `- ${m.title}: ${m.content}`).join('\n')}`
        : '';

    const results = await Promise.all(
      targets.map(async (target) => {
        const start = Date.now();
        try {
          const out = await modelRouter.generateText({
            prompt,
            systemInstruction: [
              `You are ${settings.assistantName || 'JARVIS'}.`,
              memContext,
              settings.customInstructions,
            ]
              .filter(Boolean)
              .join('\n\n'),
            reasoningDepth: settings.reasoningDepth,
            providerId: target.providerId,
            model: target.model,
          });
          return {
            providerId: out.providerId,
            model: out.model,
            latencyMs: out.latencyMs,
            text: out.text,
          };
        } catch (err) {
          return {
            providerId: target.providerId,
            model: target.model || 'default',
            latencyMs: Date.now() - start,
            error: err instanceof Error ? err.message : 'Failed to generate comparison.',
          };
        }
      }),
    );

    res.json({ results });
  });

  // --- Tasks ---
  app.get('/api/tasks', async (_req: Request, res: Response) => {
    try {
      const tasks = await taskManager.listTasks();
      res.json({ tasks });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load tasks.',
      });
    }
  });

  app.post('/api/tasks', async (req: Request, res: Response) => {
    const goal = sanitizeString(req.body?.goal, 8000);
    if (!goal) {
      res.status(400).json({ error: 'Task goal is required.' });
      return;
    }
    const title = sanitizeString(req.body?.title, 80) || undefined;
    const rawConvId = req.body?.sourceConversationId;
    if (rawConvId !== undefined && !isValidId(rawConvId)) {
      res.status(400).json({ error: 'Invalid sourceConversationId.' });
      return;
    }

    const autoPlan = req.body?.autoPlan !== false;
    const autoStart = req.body?.autoStart === true;

    try {
      let task = await taskManager.createTask({
        goal,
        title,
        sourceConversationId: rawConvId,
        autoPlan,
      });
      if (autoStart) {
        task = await taskManager.startOrResume(task.id);
      }
      res.status(201).json(task);
    } catch (error) {
      res.status(modelRouter.isConfigured() ? 500 : 503).json({
        error: error instanceof Error ? error.message : 'Failed to create task.',
      });
    }
  });

  app.get('/api/tasks/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const task = await taskManager.getTask(id);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json(task);
  });

  app.post('/api/tasks/:id/plan', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    try {
      const task = await taskManager.planTask(id);
      res.json(task);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to plan task.';
      res.status(msg === 'Task not found.' ? 404 : 400).json({ error: msg });
    }
  });

  app.post('/api/tasks/:id/start', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    try {
      const task = await taskManager.startOrResume(id);
      res.json(task);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to start task.';
      res.status(msg === 'Task not found.' ? 404 : 400).json({ error: msg });
    }
  });

  app.post('/api/tasks/:id/approve', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const approve = req.body?.approve !== false;
    try {
      const task = await taskManager.approveCurrentStep(id, approve);
      res.json(task);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to process approval.';
      res.status(msg === 'Task not found.' ? 404 : 400).json({ error: msg });
    }
  });

  app.post('/api/tasks/:id/pause', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    try {
      const task = await taskManager.pauseTask(id);
      res.json(task);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to pause task.';
      res.status(msg === 'Task not found.' ? 404 : 400).json({ error: msg });
    }
  });

  app.post('/api/tasks/:id/cancel', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    try {
      const task = await taskManager.cancelTask(id);
      res.json(task);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to cancel task.';
      res.status(msg === 'Task not found.' ? 404 : 400).json({ error: msg });
    }
  });

  app.delete('/api/tasks/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }
    const deleted = await taskManager.deleteTask(id);
    if (!deleted) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  app.get('/api/tasks/:id/artifacts/:artifactId', async (req: Request, res: Response) => {
    const { id, artifactId } = req.params;
    if (!isValidId(id) || !isValidId(artifactId)) {
      res.status(400).json({ error: 'Invalid task or artifact ID.' });
      return;
    }
    const task = await taskManager.getTask(id);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    const artifact = task.artifacts.find((a) => a.id === artifactId);
    if (!artifact) {
      res.status(404).json({ error: 'Artifact not found.' });
      return;
    }
    const safeFilename = artifact.filename.replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', artifact.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.send(artifact.content);
  });

  // --- Long-Term Memory ---
  app.get('/api/memories', async (_req: Request, res: Response) => {
    try {
      const memories = await memoryManager.listMemories();
      res.json({ memories });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load memories.',
      });
    }
  });

  app.post('/api/memories', async (req: Request, res: Response) => {
    try {
      const item = await memoryManager.createMemory({
        category: req.body?.category ?? 'fact',
        title: req.body?.title,
        content: req.body?.content,
        enabled: req.body?.enabled,
      });
      res.status(201).json(item);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Failed to create memory.',
      });
    }
  });

  app.patch('/api/memories/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid memory ID.' });
      return;
    }
    try {
      const updated = await memoryManager.updateMemory(id, {
        category: req.body?.category,
        title: req.body?.title,
        content: req.body?.content,
        enabled: req.body?.enabled,
      });
      res.json(updated);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update memory.';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  app.delete('/api/memories/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid memory ID.' });
      return;
    }
    const deleted = await memoryManager.deleteMemory(id);
    if (!deleted) {
      res.status(404).json({ error: 'Memory entry not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  // --- Custom Skills ---
  app.get('/api/skills', async (_req: Request, res: Response) => {
    try {
      const skills = await skillManager.listSkills();
      res.json({ skills });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load custom skills.',
      });
    }
  });

  app.post('/api/skills', async (req: Request, res: Response) => {
    try {
      const skill = await skillManager.createSkill({
        label: req.body?.label,
        description: req.body?.description,
        instructionTemplate: req.body?.instructionTemplate,
        permissionLevel: req.body?.permissionLevel,
      });
      res.status(201).json(skill);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Failed to create skill.',
      });
    }
  });

  app.patch('/api/skills/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid skill ID.' });
      return;
    }
    try {
      const updated = await skillManager.toggleSkill(id, req.body?.enabled !== false);
      res.json(updated);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update skill.';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  app.delete('/api/skills/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid skill ID.' });
      return;
    }
    const deleted = await skillManager.deleteSkill(id);
    if (!deleted) {
      res.status(404).json({ error: 'Custom skill not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  // --- Automations & Briefings ---
  app.get('/api/automations', async (_req: Request, res: Response) => {
    try {
      const automations = await automationEngine.listAutomations();
      res.json({ automations });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load automations.',
      });
    }
  });

  app.post('/api/automations', async (req: Request, res: Response) => {
    try {
      const automation = await automationEngine.createAutomation({
        name: req.body?.name,
        description: req.body?.description,
        goalPrompt: req.body?.goalPrompt,
        cadence: req.body?.cadence,
      });
      res.status(201).json(automation);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Failed to create automation.',
      });
    }
  });

  app.patch('/api/automations/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid automation ID.' });
      return;
    }
    try {
      const updated = await automationEngine.toggleAutomation(id, req.body?.enabled !== false);
      res.json(updated);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update automation.';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  app.post('/api/automations/:id/run', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid automation ID.' });
      return;
    }
    try {
      const outcome = await automationEngine.runNow(id);
      res.json(outcome);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to run automation.';
      res.status(msg.includes('not found') ? 404 : modelRouter.isConfigured() ? 500 : 503).json({
        error: msg,
      });
    }
  });

  app.delete('/api/automations/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid automation ID.' });
      return;
    }
    const deleted = await automationEngine.deleteAutomation(id);
    if (!deleted) {
      res.status(404).json({ error: 'Automation not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  // --- Usage & Desktop Pairing ---
  app.get('/api/usage', async (_req: Request, res: Response) => {
    try {
      const usage = await storage.listUsage(80);
      res.json({ usage });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load usage records.',
      });
    }
  });

  app.get('/api/pairings', async (_req: Request, res: Response) => {
    try {
      const pairings = await storage.listPairings();
      res.json({ pairings });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load desktop pairings.',
      });
    }
  });

  app.post('/api/pairings', async (req: Request, res: Response) => {
    const deviceName = sanitizeString(req.body?.deviceName, 80);
    if (!deviceName) {
      res.status(400).json({ error: 'Device name is required.' });
      return;
    }
    const rawCaps: unknown[] = Array.isArray(req.body?.allowedCapabilities)
      ? req.body.allowedCapabilities
      : ['read_only_diagnostics', 'workspace_files'];
    const allowedCapabilities = rawCaps
      .filter((c): c is string => typeof c === 'string')
      .map((c: string) => sanitizeString(c, 48))
      .filter(Boolean)
      .slice(0, 8);

    const rawToken = `jrv_${crypto.randomBytes(18).toString('hex')}`;
    const record: DesktopPairingRecord = {
      id: `pair_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      deviceName,
      tokenPreview: `${rawToken.slice(0, 10)}••••${rawToken.slice(-4)}`,
      status: 'pending_pairing',
      allowedCapabilities,
      createdAt: new Date().toISOString(),
    };

    const saved = await storage.savePairing(record);
    res.status(201).json({ pairing: saved, oneTimeToken: rawToken });
  });

  app.delete('/api/pairings/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid pairing ID.' });
      return;
    }
    const deleted = await storage.deletePairing(id);
    if (!deleted) {
      res.status(404).json({ error: 'Pairing record not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  // --- Settings ---
  app.get('/api/settings', async (_req: Request, res: Response) => {
    try {
      const settings = await storage.getSettings();
      res.json(settings);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load settings.',
      });
    }
  });

  app.put('/api/settings', async (req: Request, res: Response) => {
    try {
      const current = await storage.getSettings();
      const validation = validateSettingsPayload(req.body, current);
      if (!validation.ok) {
        res.status(400).json({ error: validation.error });
        return;
      }
      const saved = await storage.saveSettings(validation.settings);
      res.json(saved);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to save settings.',
      });
    }
  });

  // --- Conversations ---
  app.get('/api/conversations', async (_req: Request, res: Response) => {
    try {
      const list = await storage.listConversations();
      res.json({ conversations: list });
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load conversations.',
      });
    }
  });

  app.post('/api/conversations', async (req: Request, res: Response) => {
    try {
      const rawTitle = req.body?.title;
      const title = sanitizeString(rawTitle, 80) || 'New conversation';
      const id = `conv_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const created = await storage.createConversation(id, title);
      res.status(201).json(created);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to create conversation.',
      });
    }
  });

  app.get('/api/conversations/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const conversation = await storage.getConversation(id);
    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json(conversation);
  });

  app.patch('/api/conversations/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const title = sanitizeString(req.body?.title, 80);
    if (!title) {
      res.status(400).json({ error: 'Conversation title is required.' });
      return;
    }
    const existing = await storage.getConversation(id);
    if (!existing) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    existing.title = title;
    existing.updatedAt = new Date().toISOString();
    const updated = await storage.saveConversation(existing);
    res.json(updated);
  });

  app.delete('/api/conversations/:id', async (req: Request, res: Response) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const removed = await storage.deleteConversation(id);
    if (!removed) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  app.delete('/api/conversations', async (_req: Request, res: Response) => {
    await storage.clearAllConversations();
    res.json({ cleared: true });
  });

  app.get('/api/export', async (_req: Request, res: Response) => {
    const bundle = await storage.exportAll();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="jarvis-export.json"');
    res.json(bundle);
  });

  app.post('/api/assistant/stream', async (req: Request, res: Response) => {
    const rawMessage = req.body?.message;
    const messageText = typeof rawMessage === 'string' ? rawMessage.trim() : '';
    const requestedConvId = req.body?.conversationId;
    const regenerate = req.body?.regenerate === true;
    const requestedProvider =
      typeof req.body?.providerId === 'string' && req.body.providerId.trim()
        ? req.body.providerId.trim()
        : undefined;
    const requestedModel =
      typeof req.body?.model === 'string' && req.body.model.trim()
        ? req.body.model.trim()
        : undefined;
    const requestedTaskType = sanitizeString(req.body?.taskType, 40) as RoutingTaskType | '';
    const rawGroundingMode = sanitizeString(req.body?.groundingMode, 32);
    const groundingMode: GroundingMode =
      rawGroundingMode === 'google_search' || rawGroundingMode === 'google_maps'
        ? rawGroundingMode
        : 'none';
    const rawLatLng = req.body?.userLocation;
    const userLocation =
      rawLatLng &&
      typeof rawLatLng === 'object' &&
      typeof rawLatLng.latitude === 'number' &&
      typeof rawLatLng.longitude === 'number' &&
      Number.isFinite(rawLatLng.latitude) &&
      Number.isFinite(rawLatLng.longitude)
        ? { latitude: rawLatLng.latitude, longitude: rawLatLng.longitude }
        : undefined;

    if (!regenerate && (!messageText || messageText.length > 16000)) {
      res.status(400).json({
        error: 'Message must be a non-empty string up to 16,000 characters.',
      });
      return;
    }

    if (requestedConvId !== undefined && !isValidId(requestedConvId)) {
      res.status(400).json({ error: 'Invalid conversationId.' });
      return;
    }

    let conversation = requestedConvId
      ? await storage.getConversation(requestedConvId)
      : null;

    if (!conversation) {
      const newId =
        requestedConvId && isValidId(requestedConvId)
          ? requestedConvId
          : `conv_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      conversation = await storage.createConversation(
        newId,
        deriveTitle(messageText || 'New conversation'),
      );
    }

    if (regenerate) {
      const last = conversation.messages[conversation.messages.length - 1];
      if (last && last.role === 'assistant') {
        conversation.messages.pop();
      }
      if (conversation.messages.length === 0) {
        res.status(400).json({ error: 'No prompt available to regenerate.' });
        return;
      }
    } else {
      const userMsg: ChatMessage = {
        id: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        role: 'user',
        content: messageText,
        createdAt: new Date().toISOString(),
        status: 'complete',
      };
      if (conversation.messages.length === 0 || conversation.title === 'New conversation') {
        conversation.title = deriveTitle(messageText);
      }
      conversation.messages.push(userMsg);
      conversation.updatedAt = new Date().toISOString();
      await storage.saveConversation(conversation);
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const assistantMsgId = `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const abortController = new AbortController();

    req.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const settings = await storage.getSettings();
    const lastUserContent =
      [...conversation.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const effectiveProviderId =
      groundingMode !== 'none'
        ? 'gemini'
        : requestedProvider ?? settings.preferredProvider ?? 'auto';
    const effectiveModel =
      groundingMode !== 'none'
        ? 'gemini-4-hydrogen'
        : requestedModel ?? settings.preferredModel ?? 'auto';

    let resolvedProviderId = effectiveProviderId === 'auto' ? 'gemini' : effectiveProviderId;
    let resolvedModel = modelRouter.defaultModel;

    try {
      const decision = await modelRouter.decideRoute({
        prompt: lastUserContent,
        settings,
        taskType: requestedTaskType || undefined,
        explicitProviderId: effectiveProviderId,
        explicitModel: effectiveModel,
      });
      resolvedProviderId = decision.providerId;
      resolvedModel = decision.model;
    } catch {
      // Handled gracefully inside modelRouter.streamChat below
    }

    sendSse(res, 'meta', {
      conversationId: conversation.id,
      conversationTitle: conversation.title,
      assistantMessageId: assistantMsgId,
      model: resolvedModel,
      providerId: resolvedProviderId,
      groundingMode,
    });

    const activeMemories = settings.memoryEnabled
      ? await memoryManager.getActiveMemories()
      : [];

    let accumulated = '';
    let collectedSources: GroundingSource[] = [];
    const streamStart = Date.now();

    try {
      const result = await modelRouter.streamChat(
        {
          messages: conversation.messages,
          settings,
          memories: activeMemories,
          providerId: effectiveProviderId,
          model: effectiveModel,
          taskType: requestedTaskType || undefined,
          groundingMode,
          userLocation,
          signal: abortController.signal,
        },
        {
          onDelta: (delta) => {
            accumulated += delta;
            sendSse(res, 'delta', { text: delta });
          },
          onGrounding: (sources) => {
            collectedSources = sources;
            sendSse(res, 'grounding', { sources });
          },
        },
      );

      const latencyMs = Date.now() - streamStart;
      const finalText = result.text || accumulated;
      const finalSources = result.groundingSources ?? collectedSources;

      if (result.aborted || abortController.signal.aborted) {
        if (finalText.trim().length > 0) {
          const stoppedMsg: ChatMessage = {
            id: assistantMsgId,
            role: 'assistant',
            content: finalText,
            createdAt: new Date().toISOString(),
            status: 'stopped',
            model: result.model,
            providerId: result.providerId,
            latencyMs,
            failoverFrom: result.failoverFrom,
            failoverReason: result.failoverReason,
            routedTaskType: result.routedTaskType,
            groundingMode: groundingMode !== 'none' ? groundingMode : undefined,
            groundingSources: finalSources.length > 0 ? finalSources : undefined,
          };
          conversation.messages.push(stoppedMsg);
          conversation.updatedAt = new Date().toISOString();
          await storage.saveConversation(conversation);
        }
        sendSse(res, 'done', {
          status: 'stopped',
          latencyMs,
          conversation,
        });
        res.end();
        return;
      }

      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: finalText,
        createdAt: new Date().toISOString(),
        status: 'complete',
        model: result.model,
        providerId: result.providerId,
        latencyMs,
        failoverFrom: result.failoverFrom,
        failoverReason: result.failoverReason,
        routedTaskType: result.routedTaskType,
        groundingMode: groundingMode !== 'none' ? groundingMode : undefined,
        groundingSources: finalSources.length > 0 ? finalSources : undefined,
      };
      conversation.messages.push(assistantMsg);
      conversation.updatedAt = new Date().toISOString();
      await storage.saveConversation(conversation);

      sendSse(res, 'done', {
        status: 'complete',
        latencyMs,
        conversation,
      });
      res.end();
    } catch (error) {
      const latencyMs = Date.now() - streamStart;
      const errMessage =
        error instanceof Error ? error.message : 'Failed to stream response from AI provider.';

      const errorMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: accumulated,
        createdAt: new Date().toISOString(),
        status: 'error',
        model: resolvedModel,
        providerId: resolvedProviderId,
        latencyMs,
        errorMessage: errMessage,
      };
      conversation.messages.push(errorMsg);
      conversation.updatedAt = new Date().toISOString();
      await storage.saveConversation(conversation);

      sendSse(res, 'error', {
        error: errMessage,
        latencyMs,
        conversation,
      });
      res.end();
    }
  });

  // --- Gemini Multimodal, Research, Decisions, Media, Transcription & Worlds Routes ---

  app.post('/api/docs/analyze', async (req: Request, res: Response) => {
    const prompt = sanitizeString(req.body?.prompt, 8000);
    const fileName = sanitizeString(req.body?.fileName, 160) || 'document';
    const mimeType = sanitizeString(req.body?.mimeType, 120) || 'application/pdf';
    const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data : undefined;
    const url = sanitizeString(req.body?.url, 1000) || undefined;
    const outputMode =
      req.body?.outputMode === 'structured' || req.body?.outputMode === 'summary'
        ? req.body.outputMode
        : 'qa';

    if (!prompt || (!base64Data && !url)) {
      res.status(400).json({
        error: 'Provide an analysis prompt along with a document upload or URL.',
      });
      return;
    }

    try {
      const result = await analyzeDocumentWithGemini({
        fileName,
        mimeType,
        base64Data,
        url,
        prompt,
        outputMode,
      });
      res.json(result);
    } catch (error) {
      res.status(isGeminiConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Document analysis failed.',
      });
    }
  });

  app.post('/api/search/semantic', async (req: Request, res: Response) => {
    const queryText = sanitizeString(req.body?.queryText, 4000) || undefined;
    const queryMedia =
      req.body?.queryMedia &&
      typeof req.body.queryMedia.data === 'string' &&
      typeof req.body.queryMedia.mimeType === 'string'
        ? {
            data: req.body.queryMedia.data,
            mimeType: req.body.queryMedia.mimeType,
          }
        : undefined;
    const extraCandidates: SemanticCandidate[] = Array.isArray(req.body?.extraCandidates)
      ? (req.body.extraCandidates as SemanticCandidate[])
          .filter((c) => c && typeof c.title === 'string' && typeof c.text === 'string')
          .slice(0, 15)
      : [];

    try {
      const [mems, taskSummaries, convSummaries] = await Promise.all([
        memoryManager.listMemories(),
        taskManager.listTasks(),
        storage.listConversations(),
      ]);

      const candidates: SemanticCandidate[] = [
        ...memoriesToSemanticCandidates(mems),
        ...taskSummaries.slice(0, 15).map((t) => ({
          id: t.id,
          kind: 'task' as const,
          title: t.title,
          subtitle: `Task · ${t.status.replace(/_/g, ' ')}`,
          text: t.goal,
        })),
        ...convSummaries.slice(0, 15).map((c) => ({
          id: c.id,
          kind: 'conversation' as const,
          title: c.title,
          subtitle: `Thread · ${c.messageCount} msgs`,
          text: c.lastMessagePreview || c.title,
        })),
        ...extraCandidates,
      ];

      if (candidates.length === 0) {
        res.json({ matches: [], model: 'gemini-embedding-2' });
        return;
      }

      const result = await runSemanticSearch({
        queryText,
        queryMedia,
        candidates,
      });
      res.json(result);
    } catch (error) {
      res.status(isGeminiConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Semantic search failed.',
      });
    }
  });

  app.post('/api/decisions/evaluate', async (req: Request, res: Response) => {
    const inputText = sanitizeString(req.body?.inputText, 24000);
    const questions = Array.isArray(req.body?.questions)
      ? (req.body.questions as DecisionQuestionPayload[])
      : [];
    const inputMedia =
      req.body?.inputMedia &&
      typeof req.body.inputMedia.data === 'string' &&
      typeof req.body.inputMedia.mimeType === 'string'
        ? {
            data: req.body.inputMedia.data,
            mimeType: req.body.inputMedia.mimeType,
            kind:
              req.body.inputMedia.kind === 'audio' || req.body.inputMedia.kind === 'document'
                ? (req.body.inputMedia.kind as 'audio' | 'document')
                : ('image' as const),
          }
        : undefined;

    if ((!inputText && !inputMedia) || questions.length === 0) {
      res.status(400).json({ error: 'Input content and at least one decision question are required.' });
      return;
    }

    try {
      const result = await evaluateWithDecisionsApi({ inputText, inputMedia, questions });
      res.json(result);
    } catch (error) {
      res.status(isGeminiConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Decisions evaluation failed.',
      });
    }
  });

  app.post('/api/research/start', async (req: Request, res: Response) => {
    const input = sanitizeString(req.body?.input, 12000);
    if (!input) {
      res.status(400).json({ error: 'Research topic or instruction is required.' });
      return;
    }
    try {
      const snapshot = await startDeepResearchTask({
        input,
        collaborativePlanning: req.body?.collaborativePlanning === true,
        visualization: req.body?.visualization !== false,
        previousInteractionId: sanitizeString(req.body?.previousInteractionId, 160) || undefined,
        toolScope:
          req.body?.toolScope === 'google_search' ||
          req.body?.toolScope === 'url_context' ||
          req.body?.toolScope === 'code_execution'
            ? req.body.toolScope
            : 'all',
      });
      res.status(201).json(snapshot);
    } catch (error) {
      res.status(isGeminiConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Failed to start Deep Research.',
      });
    }
  });

  app.get('/api/research/:id', async (req: Request, res: Response) => {
    const interactionId = sanitizeString(req.params.id, 200);
    if (!interactionId) {
      res.status(400).json({ error: 'Invalid interaction ID.' });
      return;
    }
    try {
      const snapshot = await pollDeepResearchTask(
        interactionId,
        req.query?.plan === 'true',
      );
      res.json(snapshot);
    } catch (error) {
      res.status(isGeminiConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Failed to poll Deep Research.',
      });
    }
  });

  app.post('/api/media/image', async (req: Request, res: Response) => {
    const prompt = sanitizeString(req.body?.prompt, 6000);
    if (!prompt) {
      res.status(400).json({ error: 'Image prompt is required.' });
      return;
    }
    try {
      const result = await generateOrEditStudioImage({
        prompt,
        model:
          req.body?.model === 'gemini-nano-banana-2.1'
            ? 'gemini-nano-banana-2.1'
            : 'gemini-3.1-flash-lite-image',
        aspectRatio: sanitizeString(req.body?.aspectRatio, 12) || '1:1',
        imageSize:
          req.body?.imageSize === '2K' || req.body?.imageSize === '4K'
            ? req.body.imageSize
            : '1K',
        useGoogleSearch: req.body?.useGoogleSearch === true,
        useImageSearch: req.body?.useImageSearch === true,
        referenceImage:
          req.body?.referenceImage?.data && req.body?.referenceImage?.mimeType
            ? {
                data: String(req.body.referenceImage.data),
                mimeType: String(req.body.referenceImage.mimeType),
              }
            : undefined,
      });
      res.json(result);
    } catch (error) {
      res.status(isGeminiConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Image generation failed.',
      });
    }
  });

  app.post('/api/media/music', async (req: Request, res: Response) => {
    const prompt = sanitizeString(req.body?.prompt, 4000);
    if (!prompt) {
      res.status(400).json({ error: 'Music prompt is required.' });
      return;
    }
    try {
      const result = await generateStudioMusic({
        prompt,
        model:
          req.body?.model === 'lyria-3-pro-preview'
            ? 'lyria-3-pro-preview'
            : 'lyria-3-clip-preview',
        referenceImage:
          req.body?.referenceImage?.data && req.body?.referenceImage?.mimeType
            ? {
                data: String(req.body.referenceImage.data),
                mimeType: String(req.body.referenceImage.mimeType),
              }
            : undefined,
      });
      res.json(result);
    } catch (error) {
      res.status(isGeminiConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Music generation failed.',
      });
    }
  });

  app.post('/api/media/video', async (req: Request, res: Response) => {
    const prompt = sanitizeString(req.body?.prompt, 4000);
    if (!prompt) {
      res.status(400).json({ error: 'Video prompt is required.' });
      return;
    }
    try {
      const result = await generateOrAnimateStudioVideo({
        prompt,
        aspectRatio: req.body?.aspectRatio === '9:16' ? '9:16' : '16:9',
        duration: sanitizeString(req.body?.duration, 8) || '8s',
        resolution:
          req.body?.resolution === '360p' || req.body?.resolution === '1080p'
            ? req.body.resolution
            : '720p',
        referenceImage:
          req.body?.referenceImage?.data && req.body?.referenceImage?.mimeType
            ? {
                data: String(req.body.referenceImage.data),
                mimeType: String(req.body.referenceImage.mimeType),
              }
            : undefined,
      });
      res.json(result);
    } catch (error) {
      res.status(isGeminiConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Video generation failed.',
      });
    }
  });

  app.post('/api/audio/transcribe', async (req: Request, res: Response) => {
    const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data : '';
    const mimeType = sanitizeString(req.body?.mimeType, 80) || 'audio/webm';
    const prompt = sanitizeString(req.body?.prompt, 1000) || undefined;

    if (!base64Data) {
      res.status(400).json({ error: 'Audio data is required for transcription.' });
      return;
    }

    try {
      const result = await transcribeStudioAudio({ base64Data, mimeType, prompt });
      res.json(result);
    } catch (error) {
      res.status(isGeminiConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Audio transcription failed.',
      });
    }
  });

  app.post('/api/audio/tts', async (req: Request, res: Response) => {
    const text = sanitizeString(req.body?.text, 3500);
    if (!text) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }
    const validVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'] as const;
    const voiceName = validVoices.includes(req.body?.voiceName) ? req.body.voiceName : 'Zephyr';
    try {
      const result = await synthesizeStudioSpeech({
        text,
        voiceName,
        style: sanitizeString(req.body?.style, 160) || undefined,
        model:
          req.body?.model === 'gemini-3.8-flash-tts'
            ? 'gemini-3.8-flash-tts'
            : 'gemini-3.8-flash-lite-tts',
      });
      res.json(result);
    } catch (error) {
      res.status(isGeminiConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Speech synthesis failed.',
      });
    }
  });

  app.post('/api/worlds/session', async (_req: Request, res: Response) => {
    try {
      const session = await createGenieWorldSession();
      res.status(201).json(session);
    } catch (error) {
      res.status(isGeminiConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Failed to initialize Genie 4 world session.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const httpServer = http.createServer(app);
  attachLiveWebSockets(httpServer, memoryManager);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`JARVIS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start JARVIS server:', err);
  process.exit(1);
});
