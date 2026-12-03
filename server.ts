import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { IntentProcessor } from './src/server/brain/IntentProcessor.ts';
import { TaskManager } from './src/server/brain/TaskManager.ts';
import { GEMINI_PRIMARY_MODEL, GeminiProvider } from './src/server/providers/GeminiProvider.ts';
import { FileStorageAdapter } from './src/server/storage/FileStorageAdapter.ts';
import { registerBuiltinTools } from './src/server/tools/builtinTools.ts';
import { ToolRegistry } from './src/server/tools/ToolRegistry.ts';
import { isValidId, sanitizeString, validateSettingsPayload } from './src/server/validation.ts';
import type { ChatMessage, HealthInfo, ProviderStatus } from './src/shared/types.ts';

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

  const gemini = new GeminiProvider();
  const toolRegistry = new ToolRegistry();
  registerBuiltinTools(toolRegistry);

  const intentProcessor = new IntentProcessor(gemini);
  const taskManager = new TaskManager(storage, gemini, toolRegistry);
  await taskManager.recoverInterruptedTasks();

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const storageMeta = storage.getMetadata();
    const payload: HealthInfo = {
      ok: true,
      appName: 'JARVIS',
      phase: 'Phase 0 + Phase 1 + Phase 2',
      storageAdapter: storageMeta.adapterName,
      storageLocation: storageMeta.location,
      geminiConfigured: gemini.isConfigured(),
      activeModel: GEMINI_PRIMARY_MODEL,
      timestamp: new Date().toISOString(),
    };
    res.json(payload);
  });

  app.post('/api/health/gemini', async (_req: Request, res: Response) => {
    const result = await gemini.healthCheck();
    res.status(result.ok ? 200 : result.code === 'MISSING_KEY' ? 503 : 502).json(result);
  });

  app.get('/api/providers', (_req: Request, res: Response) => {
    const configured = gemini.isConfigured();
    const providers: ProviderStatus[] = [
      {
        id: 'gemini',
        name: 'Google Gemini',
        model: GEMINI_PRIMARY_MODEL,
        phase: 1,
        status: configured ? 'ready' : 'unconfigured',
        summary: configured
          ? 'Server-side API key detected. Ready for streaming chat and Phase 2 task orchestration.'
          : 'GEMINI_API_KEY not found on server. Configure it in Settings > Secrets.',
      },
      {
        id: 'openai',
        name: 'OpenAI',
        model: 'Multi-model adapter',
        phase: 4,
        status: 'planned',
        summary: 'Scheduled for Phase 4 multi-model routing via ModelProvider interface.',
      },
      {
        id: 'anthropic',
        name: 'Anthropic Claude',
        model: 'Multi-model adapter',
        phase: 4,
        status: 'planned',
        summary: 'Scheduled for Phase 4 multi-model routing via ModelProvider interface.',
      },
      {
        id: 'xai',
        name: 'xAI Grok',
        model: 'Multi-model adapter',
        phase: 4,
        status: 'planned',
        summary: 'Scheduled for Phase 4 multi-model routing via ModelProvider interface.',
      },
      {
        id: 'windows-agent',
        name: 'Windows Desktop Agent',
        model: 'Local OS & UI Automation',
        phase: 3,
        status: 'planned',
        summary: 'Separate paired desktop service required for local Windows computer control.',
      },
    ];
    res.json({ providers });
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
      res.status(gemini.isConfigured() ? 502 : 503).json({
        error: error instanceof Error ? error.message : 'Failed to analyze intent.',
      });
    }
  });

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
      res.status(gemini.isConfigured() ? 500 : 503).json({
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
    res.setHeader('Content-Type', artifact.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${artifact.filename}"`);
    res.send(artifact.content);
  });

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

    sendSse(res, 'meta', {
      conversationId: conversation.id,
      conversationTitle: conversation.title,
      assistantMessageId: assistantMsgId,
      model: GEMINI_PRIMARY_MODEL,
      providerId: gemini.id,
    });

    const settings = await storage.getSettings();
    let accumulated = '';
    const streamStart = Date.now();

    try {
      const result = await gemini.streamChat(
        {
          messages: conversation.messages,
          settings,
          signal: abortController.signal,
        },
        {
          onDelta: (delta) => {
            accumulated += delta;
            sendSse(res, 'delta', { text: delta });
          },
        },
      );

      const latencyMs = Date.now() - streamStart;
      const finalText = result.text || accumulated;

      if (result.aborted || abortController.signal.aborted) {
        if (finalText.trim().length > 0) {
          const stoppedMsg: ChatMessage = {
            id: assistantMsgId,
            role: 'assistant',
            content: finalText,
            createdAt: new Date().toISOString(),
            status: 'stopped',
            model: GEMINI_PRIMARY_MODEL,
            providerId: gemini.id,
            latencyMs,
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
        model: GEMINI_PRIMARY_MODEL,
        providerId: gemini.id,
        latencyMs,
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
        error instanceof Error ? error.message : 'Failed to stream response from Gemini.';

      const errorMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: accumulated,
        createdAt: new Date().toISOString(),
        status: 'error',
        model: GEMINI_PRIMARY_MODEL,
        providerId: gemini.id,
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JARVIS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start JARVIS server:', err);
  process.exit(1);
});
