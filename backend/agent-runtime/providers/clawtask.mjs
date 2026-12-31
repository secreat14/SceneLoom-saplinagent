// Clawtask 中转站直连 Agent 适配器：
// - 凭据经本机 clawtask-auth 内部接口获取（Bearer service-token），绝不落盘到代码或日志。
// - 模型固定为 "auto"，不提供模型选择。
// - 请求前先确认 VPN 连通（http://10.88.0.1/health 返回 200）。
// - 对话与工具调用使用 Anthropic Messages 格式：POST <origin>/v1/messages，Header Authorization: Bearer <api.key>。
// - 通过 stdio JSON-RPC 连接项目内置 MCP 服务（backend/mcp-runtime/server.mjs），支持完整视频制作与工作区工具。
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { CLAWTASK_MODEL_ID, CLAWTASK_PROVIDER_ID } from './contract.mjs';

const MAX_TOOL_ROUNDS = 24;
const AUTH_ENV_RE = /^(ANTHROPIC_|CLAUDE_CODE_|OPENAI_|CODEX_|GROK_|XAI_|CLAWTASK_)/i;

function redactSecrets(message, secrets = []) {
  let out = String(message ?? 'Clawtask relay error');
  for (const s of secrets) {
    if (typeof s === 'string' && s.length >= 4) out = out.split(s).join('[redacted]');
  }
  return out
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/(?:sk-|eyJ)[A-Za-z0-9._-]{12,}/g, '[redacted]')
    .slice(0, 2000);
}

function cleanMcpEnv(env = {}) {
  const out = { ...process.env, ...env };
  for (const k of Object.keys(out)) {
    if (AUTH_ENV_RE.test(k)) delete out[k];
  }
  return out;
}

class StdioMcpClient {
  constructor({ root, mcpEnv }) {
    this.root = root;
    this.mcpEnv = mcpEnv;
    this.child = null;
    this.pending = new Map();
    this.nextId = 1;
    this.buffer = '';
    this.tools = [];
  }

  async connect() {
    if (this.child && !this.child.killed && this.child.exitCode === null) return this.tools;
    const entry = path.join(this.root, 'backend/mcp-runtime/server.mjs');
    this.child = spawn(process.execPath, [entry], {
      cwd: this.root,
      env: cleanMcpEnv(this.mcpEnv),
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    });
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk) => this.#onData(chunk));
    this.child.on('exit', () => {
      for (const [, waiter] of this.pending) waiter.reject(new Error('MCP server exited'));
      this.pending.clear();
    });
    await this.#call('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'saplingagent-clawtask', version: '1.0.0' },
    }, 15000);
    this.#notify('notifications/initialized', {});
    const list = await this.#call('tools/list', {}, 15000);
    this.tools = Array.isArray(list?.tools) ? list.tools : [];
    return this.tools;
  }

  #onData(chunk) {
    this.buffer += chunk;
    for (;;) {
      const idx = this.buffer.indexOf('\n');
      if (idx < 0) break;
      const line = this.buffer.slice(0, idx).trim();
      this.buffer = this.buffer.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const waiter = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) waiter.reject(new Error(msg.error.message || 'MCP error'));
        else waiter.resolve(msg.result);
      }
    }
  }

  #notify(method, params) {
    if (!this.child || this.child.stdin.destroyed) return;
    this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  #call(method, params, timeoutMs = 60000) {
    if (!this.child || this.child.stdin.destroyed) return Promise.reject(new Error('MCP not connected'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`MCP ${method} timed out`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  async callTool(name, args) {
    const result = await this.#call('tools/call', { name, arguments: args || {} }, 120000);
    const parts = Array.isArray(result?.content) ? result.content : [];
    const text = parts.map((p) => (p.type === 'text' ? p.text : JSON.stringify(p))).join('\n');
    return { isError: Boolean(result?.isError), text: text.slice(0, 60000) };
  }

  close() {
    if (!this.child) return;
    try { this.child.kill('SIGTERM'); } catch { /* ignore */ }
    this.child = null;
    this.pending.clear();
  }
}

export class ClawtaskProvider {
  constructor({ root, mcpEnv, instructions, onEvent, fetchImpl = fetch }) {
    Object.assign(this, { root, mcpEnv, instructions, onEvent, fetchImpl });
    this.runs = new Map();
    this.mcp = new StdioMcpClient({ root, mcpEnv });
    this.threadsDir = path.join(root, 'data/agent-runtime/clawtask-threads');
    this.ready = false;
  }

  async #readServiceToken() {
    return (await fs.readFile(path.join(this.root, 'local-secrets/runtime/service-token'), 'utf8')).trim();
  }

  async #getCredentials() {
    const port = Number(process.env.SEED_CLAWTASK_AUTH_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw Object.assign(new Error('Clawtask auth service is not running.'), { code: 'CLAWTASK_AUTH_UNAVAILABLE' });
    }
    const token = await this.#readServiceToken();
    const res = await this.fetchImpl(`http://127.0.0.1:${port}/internal/ai-credentials`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw Object.assign(
        new Error(data?.error?.message || 'Sign in to Clawtask first.'),
        { code: data?.error?.code || 'AUTH_REQUIRED' },
      );
    }
    return data;
  }

  async #checkVpn(apiBaseUrl, tunnel = null) {
    const useTunnel = Boolean(tunnel?.running && tunnel?.proxyUrl && tunnel?.proxyToken);
    const url = useTunnel ? `${tunnel.proxyUrl}/health` : `${new URL(apiBaseUrl).origin}/health`;
    const headers = useTunnel ? { 'X-Clawtask-Tunnel-Token': tunnel.proxyToken } : undefined;
    try {
      const res = await this.fetchImpl(url, {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(4000),
      });
      await res.body?.cancel().catch(() => {});
      return res.status === 200;
    } catch {
      return false;
    }
  }

  async #loadThread(threadId) {
    try {
      const raw = await fs.readFile(path.join(this.threadsDir, `${threadId}.json`), 'utf8');
      const data = JSON.parse(raw);
      return Array.isArray(data?.messages) ? data.messages : [];
    } catch {
      return [];
    }
  }

  async #saveThread(threadId, messages) {
    await fs.mkdir(this.threadsDir, { recursive: true });
    // 控制磁盘体积，保留最近 60 条消息块
    const trimmed = messages.slice(-60);
    const file = path.join(this.threadsDir, `${threadId}.json`);
    await fs.writeFile(file + '.tmp', JSON.stringify({ threadId, updatedAt: new Date().toISOString(), messages: trimmed }));
    await fs.rename(file + '.tmp', file);
  }

  async start() {
    let creds;
    try {
      creds = await this.#getCredentials();
    } catch (error) {
      this.ready = false;
      return {
        id: 'clawtask',
        label: 'Clawtask 中转站',
        ready: false,
        authenticated: false,
        providers: [],
        mcp: { ready: false, tools: [] },
        error: error.message || 'Sign in to Clawtask first.',
        errorCode: error.code || 'AUTH_REQUIRED',
      };
    }

    const vpnOk = await this.#checkVpn(creds.apiBaseUrl, creds.tunnel);
    let mcpTools = [];
    let mcpReady = false;
    try {
      mcpTools = await this.mcp.connect();
      mcpReady = true;
    } catch {
      mcpReady = false;
    }

    this.ready = Boolean(vpnOk && mcpReady);
    return {
      id: 'clawtask',
      label: 'Clawtask 中转站',
      ready: this.ready,
      authenticated: true,
      model: CLAWTASK_MODEL_ID,
      mcp: {
        ready: mcpReady,
        tools: mcpTools.map((t) => ({ name: t.name, description: t.description || '' })),
      },
      providers: [{
        id: CLAWTASK_PROVIDER_ID,
        label: 'Clawtask Relay',
        defaultModelId: CLAWTASK_MODEL_ID,
        models: [{ id: CLAWTASK_MODEL_ID, label: CLAWTASK_MODEL_ID }],
      }],
      error: !vpnOk
        ? '内置 VPN 未连通。请在右上角“登录与 VPN”中点击连接，确认 http://10.88.0.1/health 返回 200。'
        : !mcpReady
          ? 'Project MCP tools are not ready.'
          : null,
      errorCode: !vpnOk ? 'VPN_REQUIRED' : !mcpReady ? 'MCP_UNAVAILABLE' : null,
    };
  }

  async #streamMessages({ origin, apiKey, tunnel, system, messages, tools, signal, onTextDelta }) {
    const useTunnel = Boolean(tunnel?.running && tunnel?.proxyUrl && tunnel?.proxyToken);
    const url = useTunnel ? `${tunnel.proxyUrl}/v1/messages` : `${origin}/v1/messages`;
    const body = {
      model: CLAWTASK_MODEL_ID,
      max_tokens: 8192,
      stream: true,
      system,
      messages,
      ...(tools.length ? { tools } : {}),
    };
    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
        ...(useTunnel ? { 'X-Clawtask-Tunnel-Token': tunnel.proxyToken } : {}),
      },
      body: JSON.stringify(body),
      redirect: 'manual',
      signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let errJson = null;
      try { errJson = text ? JSON.parse(text) : null; } catch { errJson = null; }
      const code = String(
        errJson?.error?.code || errJson?.reason || errJson?.code ||
        (res.status === 401 ? 'INVALID_API_KEY' : res.status === 403 ? 'VPN_REQUIRED' : res.status === 503 ? 'NO_AVAILABLE_ACCOUNT' : `HTTP_${res.status}`),
      );
      const rawMsg = errJson?.error?.message || errJson?.message || `Relay returned HTTP ${res.status}`;
      throw Object.assign(new Error(redactSecrets(rawMsg, [apiKey])), { code, status: res.status });
    }

    const contentBlocks = [];
    const blockJsonBuffers = new Map();
    const decoder = new TextDecoder();
    let sseBuffer = '';
    let stopReason = 'end_turn';

    for await (const chunk of res.body) {
      sseBuffer += decoder.decode(chunk, { stream: true });
      for (;;) {
        const sep = sseBuffer.indexOf('\n\n');
        if (sep < 0) break;
        const frame = sseBuffer.slice(0, sep);
        sseBuffer = sseBuffer.slice(sep + 2);
        let dataLine = '';
        for (const line of frame.split('\n')) {
          if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine || dataLine === '[DONE]') continue;
        let event;
        try { event = JSON.parse(dataLine); } catch { continue; }
        if (event.type === 'content_block_start') {
          const idx = event.index;
          const b = event.content_block;
          if (b?.type === 'text') {
            contentBlocks[idx] = { type: 'text', text: b.text || '' };
            if (b.text) onTextDelta(b.text);
          } else if (b?.type === 'tool_use') {
            contentBlocks[idx] = { type: 'tool_use', id: b.id, name: b.name, input: b.input || {} };
            blockJsonBuffers.set(idx, '');
          }
        } else if (event.type === 'content_block_delta') {
          const idx = event.index;
          const d = event.delta;
          if (d?.type === 'text_delta' && d.text) {
            if (!contentBlocks[idx]) contentBlocks[idx] = { type: 'text', text: '' };
            contentBlocks[idx].text += d.text;
            onTextDelta(d.text);
          } else if (d?.type === 'input_json_delta' && d.partial_json) {
            blockJsonBuffers.set(idx, (blockJsonBuffers.get(idx) || '') + d.partial_json);
          }
        } else if (event.type === 'content_block_stop') {
          const idx = event.index;
          if (blockJsonBuffers.has(idx)) {
            const rawJson = blockJsonBuffers.get(idx);
            blockJsonBuffers.delete(idx);
            if (rawJson.trim()) {
              try { contentBlocks[idx].input = JSON.parse(rawJson); } catch { contentBlocks[idx].input = {}; }
            }
          }
        } else if (event.type === 'message_delta' && event.delta?.stop_reason) {
          stopReason = event.delta.stop_reason;
        } else if (event.type === 'error') {
          throw Object.assign(
            new Error(redactSecrets(event.error?.message || 'Relay stream error', [apiKey])),
            { code: event.error?.code || 'RELAY_STREAM_ERROR' },
          );
        }
      }
    }

    return { content: contentBlocks.filter(Boolean), stopReason };
  }

  async execute(run, text, { context = '', images = [] } = {}) {
    const controller = new AbortController();
    this.runs.set(run, controller);
    let apiKey = '';
    try {
      const creds = await this.#getCredentials();
      apiKey = creds.apiKey;
      const origin = new URL(creds.apiBaseUrl).origin;
      const vpnOk = await this.#checkVpn(origin, creds.tunnel);
      if (!vpnOk) {
        throw Object.assign(
          new Error('内置 VPN 未连通，无法访问 http://10.88.0.1。请在右上角“登录与 VPN”中点击连接后重试。'),
          { code: 'VPN_REQUIRED' },
        );
      }

      const mcpTools = await this.mcp.connect();
      const tools = mcpTools.map((t) => ({
        name: t.name,
        description: t.description || '',
        input_schema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object', properties: {} },
      }));

      if (!run.session.threadId) {
        run.session.threadId = `ct-${randomUUID()}`;
        await run.save();
      }
      const history = await this.#loadThread(run.session.threadId);
      const userContent = images.length
        ? [
            { type: 'text', text: text || '(attachment)' },
            ...images.map((img) => ({
              type: 'image',
              source: { type: 'base64', media_type: img.contentType, data: img.data },
            })),
          ]
        : text;
      history.push({ role: 'user', content: userContent });

      const messageId = `msg-${randomUUID()}`;
      const system = `${this.instructions}${context ? '\n\n' + context : ''}`;

      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        if (run.cancelRequested || controller.signal.aborted) {
          this.onEvent(run, { type: 'done', status: 'interrupted' });
          return;
        }
        this.onEvent(run, { type: 'status', label: round === 0 ? 'Thinking…' : 'Continuing with tool results…' });
        const { content, stopReason } = await this.#streamMessages({
          origin,
          apiKey,
          tunnel: creds.tunnel,
          system,
          messages: history,
          tools,
          signal: controller.signal,
          onTextDelta: (delta) => this.onEvent(run, { type: 'text', id: messageId, delta }),
        });

        history.push({ role: 'assistant', content });
        const toolUses = content.filter((b) => b.type === 'tool_use');
        if (!toolUses.length || stopReason !== 'tool_use') break;

        const toolResults = [];
        for (const call of toolUses) {
          if (run.cancelRequested || controller.signal.aborted) break;
          this.onEvent(run, { type: 'tool', id: call.id, name: call.name, status: 'running', input: call.input || {} });
          try {
            const res = await this.mcp.callTool(call.name, call.input || {});
            this.onEvent(run, { type: 'tool', id: call.id, name: call.name, status: res.isError ? 'failed' : 'completed', input: call.input || {} });
            toolResults.push({
              type: 'tool_result',
              tool_use_id: call.id,
              content: res.text,
              ...(res.isError ? { is_error: true } : {}),
            });
          } catch (toolErr) {
            this.onEvent(run, { type: 'tool', id: call.id, name: call.name, status: 'failed', input: call.input || {} });
            toolResults.push({
              type: 'tool_result',
              tool_use_id: call.id,
              content: redactSecrets(toolErr.message, [apiKey]),
              is_error: true,
            });
          }
        }
        history.push({ role: 'user', content: toolResults });
      }

      await this.#saveThread(run.session.threadId, history).catch(() => {});
      this.onEvent(run, { type: 'done', status: run.cancelRequested ? 'interrupted' : 'completed' });
    } catch (error) {
      if (run.cancelRequested || controller.signal.aborted) {
        this.onEvent(run, { type: 'done', status: 'interrupted' });
      } else {
        this.onEvent(run, {
          type: 'error',
          error: Object.assign(new Error(redactSecrets(error.message, [apiKey])), { code: error.code || 'CLAWTASK_ERROR' }),
        });
      }
    } finally {
      this.runs.delete(run);
    }
  }

  async interrupt(run) {
    run.cancelRequested = true;
    const ctrl = this.runs.get(run);
    ctrl?.abort();
  }

  async close() {
    for (const ctrl of this.runs.values()) ctrl.abort();
    this.runs.clear();
    this.mcp.close();
  }
}
