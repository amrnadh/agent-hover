#!/usr/bin/env node
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);
import "./chunk-R7PDBQJA.mjs";

// packages/cli/src/cli.ts
import { readFileSync as readFileSync5, realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import path5 from "node:path";

// packages/cli/src/brand.ts
var BRAND = {
  name: "agent-hover",
  npmScope: "@agent-hover",
  mcpServerName: "agent-hover",
  cliName: "agent-hover",
  dataDir: ".agent-hover",
  envPrefix: "AGENT_HOVER"
};
var DISPLAY_NAME = "Agent Hover";
var VITE_PACKAGE = `${BRAND.npmScope}/vite`;
var NEXT_PACKAGE = `${BRAND.npmScope}/next`;
var MCP_PACKAGE = `${BRAND.npmScope}/mcp`;

// packages/cli/src/clients.ts
function statusCommand(cmd) {
  return { file: cmd.file.replace(/agent-hover(\/SKILL\.md|\.md)$/, "agent-hover-status$1"), kind: cmd.kind, invoke: cmd.invoke + "-status" };
}
function opencodeMcpEntry(platform = process.platform) {
  const server = mcpServerEntry(platform);
  return { type: "local", command: [server.command, ...server.args], enabled: true };
}
var OPENCODE_SCHEMA = "https://opencode.ai/config.json";
function mcpServerEntry(platform = process.platform) {
  return platform === "win32" ? { command: "cmd", args: ["/c", "npx", "-y", MCP_PACKAGE] } : { command: "npx", args: ["-y", MCP_PACKAGE] };
}
function mcpClients(platform = process.platform) {
  const server = mcpServerEntry(platform);
  const jsonSnippet = JSON.stringify({ mcpServers: { [BRAND.mcpServerName]: server } }, null, 2);
  const tomlSnippet = [
    `[mcp_servers.${BRAND.mcpServerName}]`,
    `command = "${server.command}"`,
    `args = [${server.args.map((a) => JSON.stringify(a)).join(", ")}]`
  ].join("\n");
  const addArgs = `${BRAND.mcpServerName} -- ${[server.command, ...server.args].join(" ")}`;
  const opencodeSnippet = JSON.stringify({ $schema: OPENCODE_SCHEMA, mcp: { [BRAND.mcpServerName]: opencodeMcpEntry(platform) } }, null, 2);
  return [
    {
      id: "claude",
      title: "Claude Code",
      command: `claude mcp add ${addArgs}`,
      configPath: ".mcp.json (project) or ~/.claude.json (global)",
      snippet: jsonSnippet,
      projectConfig: { file: ".mcp.json", format: "json" },
      rulesFile: { file: "CLAUDE.md", kind: "markdown" },
      commandFile: { file: ".claude/commands/agent-hover.md", kind: "markdown-command", invoke: "/agent-hover" }
    },
    {
      id: "cursor",
      title: "Cursor",
      configPath: ".cursor/mcp.json (project) or ~/.cursor/mcp.json (global)",
      snippet: jsonSnippet,
      projectConfig: { file: ".cursor/mcp.json", format: "json" },
      rulesFile: { file: ".cursor/rules/agent-hover.mdc", kind: "cursor-rule" },
      commandFile: { file: ".cursor/commands/agent-hover.md", kind: "cursor-command", invoke: "/agent-hover" }
    },
    {
      id: "codex",
      title: "Codex",
      command: `codex mcp add ${addArgs}`,
      configPath: "~/.codex/config.toml (global) or .codex/config.toml (project)",
      snippet: tomlSnippet,
      projectConfig: { file: ".codex/config.toml", format: "toml" },
      rulesFile: { file: "AGENTS.md", kind: "markdown" },
      commandFile: { file: ".agents/skills/agent-hover/SKILL.md", kind: "codex-skill", invoke: "$agent-hover" }
    },
    {
      id: "opencode",
      title: "OpenCode",
      configPath: "opencode.json (project) or ~/.config/opencode/opencode.json (global)",
      snippet: opencodeSnippet,
      projectConfig: { file: "opencode.json", format: "opencode" },
      rulesFile: { file: "AGENTS.md", kind: "markdown" },
      commandFile: { file: ".opencode/commands/agent-hover.md", kind: "markdown-command", invoke: "/agent-hover" }
    },
    {
      id: "windsurf",
      title: "Windsurf",
      configPath: "~/.codeium/windsurf/mcp_config.json",
      snippet: jsonSnippet,
      commandFile: { file: ".windsurf/workflows/agent-hover.md", kind: "workflow", invoke: "/agent-hover" },
      globalConfig: [".codeium/windsurf/mcp_config.json"]
    },
    {
      id: "antigravity",
      title: "Antigravity",
      command: `agy mcp add ${addArgs}`,
      configPath: "~/.gemini/config/mcp_config.json",
      snippet: jsonSnippet,
      commandFile: { file: ".agent/workflows/agent-hover.md", kind: "workflow", invoke: "/agent-hover" },
      globalConfig: [".gemini/config/mcp_config.json", ".gemini/antigravity/mcp_config.json"]
    },
    {
      id: "claude-desktop",
      title: "Claude Desktop",
      configPath: "claude_desktop_config.json (Settings \u2192 Developer \u2192 Edit Config)",
      snippet: jsonSnippet
    }
  ];
}
var MCP_CLIENTS = mcpClients();
function findClient(id) {
  const key = id.toLowerCase();
  return MCP_CLIENTS.find((c) => c.id === key || c.title.toLowerCase() === key);
}
var RULES_SNIPPET = `## ${BRAND.name} tasks
When I say I sent a task from the browser (or mention ${BRAND.name}):
1. Call \`list_agent_tasks\` and pick the relevant queued task.
2. Call \`claim_agent_task\` for it and follow its instructions and scope exactly.
3. Make the change. Never modify components the task lists as locked.
4. Call \`complete_agent_task\` with a one-paragraph summary and the files you changed.

When I say "listen for ${BRAND.name} tasks", loop: call \`wait_for_agent_task\` (it claims the task for you),
do the task, call \`complete_agent_task\`, then call \`wait_for_agent_task\` again. Stop when I say I'm done.`;

// packages/cli/src/doctor.ts
import { existsSync as existsSync3, readFileSync as readFileSync3 } from "node:fs";
import os from "node:os";
import path3 from "node:path";

// packages/cli/src/project.ts
import { existsSync as existsSync2, readFileSync as readFileSync2 } from "node:fs";
import path2 from "node:path";

// packages/cli/src/next-setup.ts
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// packages/cli/src/vite-config.ts
var IMPORT_LINE = `import agentHover from '${VITE_PACKAGE}';`;
var CALL = "agentHover()";
function skipLiteral(src, i) {
  const c = src[i];
  if (c === "/" && src[i + 1] === "/") {
    const end = src.indexOf("\n", i);
    return end === -1 ? src.length : end;
  }
  if (c === "/" && src[i + 1] === "*") {
    const end = src.indexOf("*/", i + 2);
    return end === -1 ? src.length : end + 2;
  }
  if (c === '"' || c === "'" || c === "`") {
    for (let j = i + 1; j < src.length; j++) {
      if (src[j] === "\\") {
        j++;
        continue;
      }
      if (src[j] === c) return j + 1;
    }
    return src.length;
  }
  return -1;
}
function scanArray(src, open) {
  let depth = 0;
  let lastCode = -1;
  for (let i = open; i < src.length; i++) {
    const skip = skipLiteral(src, i);
    if (skip !== -1) {
      if (src[i] !== "/" && depth >= 1) lastCode = skip - 1;
      i = skip - 1;
      continue;
    }
    const c = src[i];
    if (c === "[" || c === "(" || c === "{") depth++;
    else if (c === "]" || c === ")" || c === "}") {
      depth--;
      if (depth === 0) return c === "]" ? { close: i, lastCode } : null;
    }
    if (depth >= 1 && i !== open && !/\s/.test(c)) lastCode = i;
  }
  return null;
}
function findPluginArrays(src) {
  const found = [];
  for (let i = 0; i < src.length; i++) {
    const skip = skipLiteral(src, i);
    if (skip !== -1) {
      i = skip - 1;
      continue;
    }
    const m = /^plugins\s*:\s*\[/.exec(src.slice(i, i + 40));
    if (m && !/[\w$]/.test(src[i - 1] || "")) found.push(i + m[0].length - 1);
  }
  return found;
}
function lastImportEnd(src) {
  let end = -1;
  const re = /^import\b[^;]*?(?:from\s*)?['"][^'"\n]+['"][ \t]*;?/gm;
  for (let m = re.exec(src); m; m = re.exec(src)) end = m.index + m[0].length;
  return end;
}
function addPluginToViteConfig(src) {
  if (src.includes(VITE_PACKAGE)) return { ok: true, code: src };
  if (/\bagentHover\b/.test(src)) return { ok: false, reason: "the config already uses the name agentHover" };
  if (/\brequire\s*\(/.test(src) && !/^import\b/m.test(src)) return { ok: false, reason: "CommonJS configs are not edited automatically" };
  const found = findPluginArrays(src).map((open2) => ({ open: open2, scan: scanArray(src, open2) }));
  const arrays = found.filter((a) => !found.some((b) => b !== a && b.scan && b.open < a.open && a.open < b.scan.close));
  if (arrays.length === 0) return { ok: false, reason: "no `plugins: [...]` array found" };
  if (arrays.length > 1) return { ok: false, reason: "more than one `plugins` array" };
  const { open, scan } = arrays[0];
  if (!scan) return { ok: false, reason: "could not read the `plugins` array" };
  let code;
  if (scan.lastCode === -1) {
    code = src.slice(0, open + 1) + CALL + src.slice(open + 1);
  } else {
    const trailingComma = src[scan.lastCode] === ",";
    const multiline = src.slice(open, scan.close).includes("\n");
    let insert;
    if (multiline) {
      const lineStart = src.lastIndexOf("\n", scan.lastCode) + 1;
      const indent2 = /^[ \t]*/.exec(src.slice(lineStart))[0];
      insert = (trailingComma ? "" : ",") + "\n" + indent2 + CALL + (trailingComma ? "," : "");
    } else {
      insert = (trailingComma ? " " : ", ") + CALL;
    }
    code = src.slice(0, scan.lastCode + 1) + insert + src.slice(scan.lastCode + 1);
  }
  const importEnd = lastImportEnd(code);
  const lastImport = importEnd === -1 ? "" : code.slice(code.lastIndexOf("\n", importEnd - 1) + 1, importEnd);
  const quote = /from\s*"/.test(lastImport) ? '"' : "'";
  const semi = !lastImport || lastImport.trimEnd().endsWith(";") ? ";" : "";
  const line = `import agentHover from ${quote}${VITE_PACKAGE}${quote}${semi}`;
  code = importEnd === -1 ? line + "\n" + code : code.slice(0, importEnd) + "\n" + line + code.slice(importEnd);
  return { ok: true, code };
}
var VITE_MANUAL_STEPS = [
  IMPORT_LINE,
  "",
  "export default defineConfig({",
  `  plugins: [react(), ${CALL}],`,
  "});"
].join("\n");

// packages/cli/src/next-setup.ts
var NEXT_CONFIGS = ["next.config.ts", "next.config.mjs", "next.config.js", "next.config.cjs", "next.config.mts"];
var SOURCE_EXTS = ["tsx", "jsx", "ts", "js"];
var readText = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
};
function firstExisting(root, base) {
  for (const ext of SOURCE_EXTS) if (existsSync(path.join(root, `${base}.${ext}`))) return `${base}.${ext}`;
  return null;
}
function inspectNext(root, nextRange) {
  const has = (rel) => existsSync(path.join(root, rel));
  const mentions = (rel, what) => !!rel && !!readText(path.join(root, rel))?.includes(what);
  const major = /(\d+)/.exec(nextRange || "");
  const rootRouter = has("app") || has("pages");
  const appDir = has("app") ? "app" : !rootRouter && has("src/app") ? "src/app" : null;
  const pagesDir = has("pages") ? "pages" : !rootRouter && has("src/pages") ? "src/pages" : null;
  const srcDir = (appDir ?? pagesDir ?? "").startsWith("src/");
  const typescript = has("tsconfig.json");
  const config = NEXT_CONFIGS.find((f) => has(f)) ?? null;
  const layout = appDir ? firstExisting(root, `${appDir}/layout`) : null;
  const existingDocument = pagesDir ? firstExisting(root, `${pagesDir}/_document`) : null;
  const document = pagesDir ? existingDocument ?? `${pagesDir}/_document.${typescript ? "tsx" : "js"}` : null;
  const prefix = srcDir ? "src/" : "";
  const existingInstrumentation = ["ts", "js"].map((e) => `${prefix}instrumentation.${e}`).find(has) ?? null;
  const instrumentation = existingInstrumentation ?? `${prefix}instrumentation.${typescript ? "ts" : "js"}`;
  const info = {
    major: major ? Number(major[1]) : null,
    config,
    configConfigured: mentions(config, NEXT_PACKAGE),
    appDir,
    pagesDir,
    layout,
    layoutConfigured: mentions(layout, NEXT_PACKAGE),
    document,
    documentExists: !!existingDocument,
    documentConfigured: mentions(existingDocument, NEXT_PACKAGE),
    instrumentation,
    instrumentationExists: !!existingInstrumentation,
    instrumentationConfigured: mentions(existingInstrumentation, NEXT_PACKAGE),
    typescript,
    configured: false
  };
  info.configured = info.configConfigured && info.instrumentationConfigured && (!appDir || info.layoutConfigured) && (!pagesDir || info.documentConfigured);
  return info;
}
function findCode(src, pattern) {
  const found = [];
  for (let i = 0; i < src.length; i++) {
    const skip = skipLiteral(src, i);
    if (skip !== -1) {
      i = skip - 1;
      continue;
    }
    if (/[\w$.]/.test(src[i - 1] || "") || !pattern.test(src.slice(i, i + 40))) continue;
    found.push(i);
  }
  return found;
}
function insertImport(src, line) {
  const importEnd = lastImportEnd(src);
  if (importEnd !== -1) {
    const lastImport = src.slice(src.lastIndexOf("\n", importEnd - 1) + 1, importEnd);
    const quote = /"[^"\n]*"\s*;?\s*$/.test(lastImport) ? '"' : "'";
    const semi = lastImport.trimEnd().endsWith(";") ? ";" : "";
    return src.slice(0, importEnd) + "\n" + line.replace(/'/g, quote).replace(/;$/, semi) + src.slice(importEnd);
  }
  const lead = /^(?:\s*(?:\/\/[^\n]*|(['"])use \w+\1;?))*\s*/.exec(src)[0];
  return src.slice(0, lead.length) + line + "\n" + (lead ? "" : "\n") + src.slice(lead.length);
}
function expressionEnd(src, start) {
  let depth = 0;
  let lastCode = start;
  for (let i = start; i < src.length; i++) {
    const skip = skipLiteral(src, i);
    if (skip !== -1) {
      if (src[i] !== "/") lastCode = skip - 1;
      i = skip - 1;
      continue;
    }
    const c = src[i];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    if (depth < 0) return lastCode + 1;
    if (depth === 0 && c === ";") return lastCode + 1;
    if (depth === 0 && c === "\n" && /^\s*(export|import|const|let|var|function|class|module\.exports)\b/.test(src.slice(i + 1, i + 40))) return lastCode + 1;
    if (!/\s/.test(c)) lastCode = i;
  }
  return lastCode + 1;
}
function wrapNextConfig(src) {
  if (src.includes(NEXT_PACKAGE)) return { ok: true, code: src };
  if (/\bwithAgentHover\b/.test(src)) return { ok: false, reason: "the config already uses the name withAgentHover" };
  const esm = findCode(src, /^export\s+default\s/);
  const cjs = findCode(src, /^module\.exports\s*=/);
  const exports = esm.length ? esm : cjs;
  if (exports.length !== 1) return { ok: false, reason: exports.length ? "more than one export" : "no `export default` or `module.exports =` found" };
  const at = exports[0];
  const start = at + /^(?:export\s+default|module\.exports\s*=)\s*/.exec(src.slice(at))[0].length;
  if (/^(async\s+)?function\b|^class\b/.test(src.slice(start))) return { ok: false, reason: "the config is a function declaration" };
  const end = expressionEnd(src, start);
  if (end <= start) return { ok: false, reason: "could not read the exported config" };
  const code = src.slice(0, start) + "withAgentHover(" + src.slice(start, end) + ")" + src.slice(end);
  if (esm.length) return { ok: true, code: insertImport(code, `import { withAgentHover } from '${NEXT_PACKAGE}';`) };
  const requires = [...code.matchAll(/^(?:const|let|var)\b[^\n]*\brequire\(\s*['"][^'"]+['"]\s*\)[^\n]*$/gm)];
  const line = `const { withAgentHover } = require('${NEXT_PACKAGE}');`;
  if (requires.length) {
    const last = requires[requires.length - 1];
    const endAt = last.index + last[0].length;
    return { ok: true, code: code.slice(0, endAt) + "\n" + line + code.slice(endAt) };
  }
  return { ok: true, code: insertImport(code, line) };
}
var NEXT_CONFIG_MANUAL = [
  `import { withAgentHover } from '${NEXT_PACKAGE}';`,
  "",
  "export default withAgentHover(nextConfig);"
].join("\n");
var REGISTER_BODY = [
  "// Agent Hover: starts with `next dev` (nothing in production builds or the Edge runtime).",
  "if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'development') {",
  `  await (await import('${NEXT_PACKAGE}/register')).register();`,
  "}"
];
function newInstrumentation() {
  return ["export async function register() {", ...REGISTER_BODY.map((l) => "  " + l), "}", ""].join("\n");
}
var INSTRUMENTATION_MANUAL = newInstrumentation().trimEnd();
function addToInstrumentation(src) {
  if (src.includes(NEXT_PACKAGE)) return { ok: true, code: src };
  const found = findCode(src, /^export\s+(async\s+)?function\s+register\s*\(/);
  if (found.length !== 1) return { ok: false, reason: "no `export function register()` found" };
  const at = found[0];
  const open = src.indexOf("(", at);
  let depth = 0;
  let close = -1;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "(") depth++;
    else if (src[i] === ")" && --depth === 0) {
      close = i;
      break;
    }
  }
  const brace = close === -1 ? -1 : src.indexOf("{", close);
  if (brace === -1) return { ok: false, reason: "could not read register()" };
  const lineStart = src.lastIndexOf("\n", at) + 1;
  const indent2 = /^[ \t]*/.exec(src.slice(lineStart))[0] + "  ";
  const body = "\n" + REGISTER_BODY.map((l) => indent2 + l).join("\n");
  let code = src.slice(0, brace + 1) + body + src.slice(brace + 1);
  if (!/^export\s+async\b/.test(src.slice(at))) code = code.slice(0, at) + code.slice(at).replace(/^export\s+function/, "export async function");
  return { ok: true, code };
}
function addToLayout(src) {
  return addComponent(src, `${NEXT_PACKAGE}/script`, /<\/body>/g, "before");
}
function addToDocument(src) {
  const afterScript = addComponent(src, `${NEXT_PACKAGE}/document`, /<NextScript\s*\/>/g, "after");
  return afterScript.ok ? afterScript : addComponent(src, `${NEXT_PACKAGE}/document`, /<\/body>/g, "before");
}
function addComponent(src, from, anchor, where) {
  if (src.includes(NEXT_PACKAGE)) return { ok: true, code: src };
  if (/^\s*(['"])use client\1/.test(src)) return { ok: false, reason: "it is a client component ('use client')" };
  if (/\bAgentHover\b/.test(src)) return { ok: false, reason: "it already uses the name AgentHover" };
  const matches = [...src.matchAll(anchor)];
  if (matches.length !== 1) return { ok: false, reason: matches.length ? `more than one ${matches[0][0]}` : `no ${anchor.source.replace(/\\s\*|\\/g, "")} found` };
  const m = matches[0];
  const lineStart = src.lastIndexOf("\n", m.index) + 1;
  const before = src.slice(lineStart, m.index);
  const ownLine = /^[ \t]*$/.test(before);
  let code;
  if (where === "before") {
    code = ownLine ? src.slice(0, lineStart) + before + "  <AgentHover />\n" + src.slice(lineStart) : src.slice(0, m.index) + "<AgentHover />" + src.slice(m.index);
  } else {
    const endAt = m.index + m[0].length;
    code = ownLine ? src.slice(0, endAt) + "\n" + before + "<AgentHover />" + src.slice(endAt) : src.slice(0, endAt) + "<AgentHover />" + src.slice(endAt);
  }
  return { ok: true, code: insertImport(code, `import { AgentHover } from '${from}';`) };
}
function newDocument() {
  const nextDocument = "next/document";
  return [
    `import { Html, Head, Main, NextScript } from '${nextDocument}';`,
    `import { AgentHover } from '${NEXT_PACKAGE}/document';`,
    "",
    "export default function Document() {",
    "  return (",
    "    <Html>",
    "      <Head />",
    "      <body>",
    "        <Main />",
    "        <NextScript />",
    "        <AgentHover />",
    "      </body>",
    "    </Html>",
    "  );",
    "}",
    ""
  ].join("\n");
}
var LAYOUT_MANUAL = [
  `import { AgentHover } from '${NEXT_PACKAGE}/script';`,
  "",
  "<body>",
  "  {children}",
  "  <AgentHover />",
  "</body>"
].join("\n");
var DOCUMENT_MANUAL = [
  `import { AgentHover } from '${NEXT_PACKAGE}/document';`,
  "",
  "<body>",
  "  <Main />",
  "  <NextScript />",
  "  <AgentHover />",
  "</body>"
].join("\n");

// packages/cli/src/project.ts
var VITE_CONFIGS = ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs", "vite.config.cts", "vite.config.cjs"];
var PROJECT_MCP_FILES = [".mcp.json", ".cursor/mcp.json", ".codex/config.toml"];
function readText2(file) {
  try {
    return readFileSync2(file, "utf8");
  } catch {
    return null;
  }
}
function detectPackageManager(root) {
  if (existsSync2(path2.join(root, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync2(path2.join(root, "yarn.lock"))) return "yarn";
  if (existsSync2(path2.join(root, "bun.lockb")) || existsSync2(path2.join(root, "bun.lock"))) return "bun";
  return "npm";
}
function installCommand(pm, pkg) {
  if (pm === "npm") return `npm install -D ${pkg}`;
  if (pm === "bun") return `bun add -d ${pkg}`;
  return `${pm} add -D ${pkg}`;
}
function inspectProject(root) {
  const pkgText = readText2(path2.join(root, "package.json"));
  let deps = {};
  if (pkgText) {
    try {
      const pkg = JSON.parse(pkgText);
      deps = { ...pkg.dependencies, ...pkg.devDependencies };
    } catch {
    }
  }
  const viteConfig = VITE_CONFIGS.find((f) => existsSync2(path2.join(root, f))) ?? null;
  const viteText = viteConfig ? readText2(path2.join(root, viteConfig)) ?? "" : "";
  const next = "next" in deps || NEXT_CONFIGS.some((f) => existsSync2(path2.join(root, f))) ? inspectNext(root, deps.next) : null;
  const framework = next ? "next" : viteConfig ? "vite" : null;
  const pluginPackage = framework === "next" ? NEXT_PACKAGE : VITE_PACKAGE;
  const mcpConfigured = PROJECT_MCP_FILES.filter((f) => {
    const text = readText2(path2.join(root, f));
    return !!text && text.includes(BRAND.mcpServerName);
  });
  return {
    root,
    hasPackageJson: !!pkgText,
    packageManager: detectPackageManager(root),
    framework,
    pluginPackage,
    viteConfig,
    next,
    pluginConfigured: next ? next.configured : viteText.includes(VITE_PACKAGE),
    pluginInstalled: pluginPackage in deps,
    usesReact: "react" in deps,
    mcpConfigured
  };
}

// packages/cli/src/setup-files.ts
function mergeJsonMcp(existing, platform = process.platform) {
  let config = {};
  if (existing && existing.trim()) {
    try {
      config = JSON.parse(existing);
    } catch {
      return { ok: false, reason: "not plain JSON (comments or trailing commas?)" };
    }
    if (!config || typeof config !== "object" || Array.isArray(config)) return { ok: false, reason: "not a JSON object" };
  }
  if (config.mcpServers?.[BRAND.mcpServerName]) return { ok: true, content: null };
  if (config.mcpServers !== void 0 && (typeof config.mcpServers !== "object" || Array.isArray(config.mcpServers))) {
    return { ok: false, reason: "`mcpServers` is not an object" };
  }
  config.mcpServers = { ...config.mcpServers, [BRAND.mcpServerName]: mcpServerEntry(platform) };
  return { ok: true, content: JSON.stringify(config, null, 2) + "\n" };
}
function mergeOpencodeMcp(existing, platform = process.platform) {
  let config = { $schema: OPENCODE_SCHEMA };
  if (existing && existing.trim()) {
    try {
      config = JSON.parse(existing);
    } catch {
      return { ok: false, reason: "not plain JSON (comments or trailing commas?)" };
    }
    if (!config || typeof config !== "object" || Array.isArray(config)) return { ok: false, reason: "not a JSON object" };
  }
  if (config.mcp?.[BRAND.mcpServerName]) return { ok: true, content: null };
  if (config.mcp !== void 0 && (typeof config.mcp !== "object" || Array.isArray(config.mcp))) return { ok: false, reason: "`mcp` is not an object" };
  config.mcp = { ...config.mcp, [BRAND.mcpServerName]: opencodeMcpEntry(platform) };
  return { ok: true, content: JSON.stringify(config, null, 2) + "\n" };
}
function mergeTomlMcp(existing, platform = process.platform) {
  const SERVER = mcpServerEntry(platform);
  const header = `[mcp_servers.${BRAND.mcpServerName}]`;
  const text = existing || "";
  if (text.split("\n").some((l) => l.trim() === header || l.trim() === `[mcp_servers."${BRAND.mcpServerName}"]`)) return { ok: true, content: null };
  const table = [header, `command = "${SERVER.command}"`, `args = [${SERVER.args.map((a) => JSON.stringify(a)).join(", ")}]`].join("\n");
  return { ok: true, content: (text ? text.replace(/\n*$/, "\n\n") : "") + table + "\n" };
}
var RULES_MARKER = RULES_SNIPPET.split("\n")[0];
var CURSOR_RULE_HEADER = `---
description: How to pick up UI tasks sent from the browser with ${BRAND.name}
alwaysApply: true
---

`;
function mergeRules(existing, kind) {
  if (existing?.includes(RULES_MARKER)) return { ok: true, content: null };
  if (kind === "cursor-rule") return { ok: true, content: (existing ? existing.replace(/\n*$/, "\n\n") : CURSOR_RULE_HEADER) + RULES_SNIPPET + "\n" };
  return { ok: true, content: (existing ? existing.replace(/\n*$/, "\n\n") : "") + RULES_SNIPPET + "\n" };
}
var GITIGNORE_ENTRIES = [
  `${BRAND.dataDir}/session.json`,
  `${BRAND.dataDir}/tasks.json`,
  `${BRAND.dataDir}/checkpoints/`,
  `${BRAND.dataDir}/screenshots/`
];
function ignoresWholeDir(lines) {
  return lines.some((l) => [BRAND.dataDir, `${BRAND.dataDir}/`, `/${BRAND.dataDir}`, `/${BRAND.dataDir}/`, `${BRAND.dataDir}/*`, `**/${BRAND.dataDir}/`].includes(l));
}
function mergeGitignore(existing) {
  const lines = (existing || "").split("\n").map((l) => l.trim());
  if (ignoresWholeDir(lines)) return { ok: true, content: null };
  const missing = GITIGNORE_ENTRIES.filter((e) => !lines.includes(e) && !lines.includes("/" + e));
  if (!missing.length) return { ok: true, content: null };
  const block = `# ${BRAND.name}: local dev data (session.json holds the bridge token)
` + missing.join("\n") + "\n";
  return { ok: true, content: (existing ? existing.replace(/\n*$/, "\n\n") : "") + block };
}
function gitignoreCoversSession(existing) {
  const lines = (existing || "").split("\n").map((l) => l.trim());
  return ignoresWholeDir(lines) || lines.includes(GITIGNORE_ENTRIES[0]) || lines.includes("/" + GITIGNORE_ENTRIES[0]);
}
var LISTEN_PROMPT = [
  "Listen for Agent Hover tasks.",
  "",
  "Call the agent-hover wait_for_agent_task tool. When it returns a task, make the change it describes, then call complete_agent_task with the task id, a one-paragraph summary and the files you changed.",
  "Then call wait_for_agent_task again. Keep going until I tell you to stop. If it returns without a task, call it again."
].join("\n");
var STATUS_PROMPT = [
  "Show my Agent Hover tasks.",
  "",
  "Call the agent-hover list_agent_tasks tool and tell me briefly which tasks are waiting or in progress and what each asks for. Don't start any of them."
].join("\n");
var COMMANDS = {
  listen: { name: "agent-hover", description: `Listen for UI tasks sent from the page with ${BRAND.name}`, prompt: LISTEN_PROMPT, when: `the user asks to listen for ${BRAND.name} tasks` },
  status: { name: "agent-hover-status", description: `Show ${BRAND.name} tasks that are waiting or in progress`, prompt: STATUS_PROMPT, when: `the user asks what ${BRAND.name} tasks are waiting` }
};
function commandFileContent(kind, which = "listen") {
  const c = COMMANDS[which];
  if (kind === "cursor-command") return c.prompt + "\n";
  if (kind === "codex-skill") return `---
name: ${c.name}
description: ${c.description}. Use when ${c.when}.
---

${c.prompt}
`;
  return `---
description: ${c.description}
---

${c.prompt}
`;
}
function mergeCommandFile(existing, kind, which = "listen") {
  if (existing === null) return { ok: true, content: commandFileContent(kind, which) };
  if (existing.includes(COMMANDS[which].prompt.split("\n")[0])) return { ok: true, content: null };
  return { ok: false, reason: "already exists with other content, so it was left alone" };
}

// packages/cli/src/doctor.ts
var defaultDoctorIO = () => ({
  fetch: globalThis.fetch,
  home: os.homedir(),
  nodeVersion: process.versions.node,
  isPidAlive(pid) {
    try {
      process.kill(pid, 0);
      return true;
    } catch (err) {
      return err?.code === "EPERM";
    }
  }
});
function claudePluginInstalled(home) {
  if (true) return true;
  const dir = process.env.CLAUDE_CONFIG_DIR || path3.join(home, ".claude");
  try {
    const { plugins } = JSON.parse(readFileSync3(path3.join(dir, "plugins", "installed_plugins.json"), "utf8"));
    return Object.keys(plugins || {}).some((id) => id.split("@")[0] === BRAND.name);
  } catch {
    return false;
  }
}
var read = (file) => {
  try {
    return readFileSync3(file, "utf8");
  } catch {
    return null;
  }
};
function globalConfigs(home) {
  return [
    ["Claude Code", path3.join(home, ".claude.json")],
    ["Cursor", path3.join(home, ".cursor", "mcp.json")],
    ["Codex", path3.join(home, ".codex", "config.toml")],
    ["Windsurf", path3.join(home, ".codeium", "windsurf", "mcp_config.json")],
    ["Antigravity", path3.join(home, ".gemini", "config", "mcp_config.json")]
  ];
}
async function getJson(io, url, token) {
  try {
    const res = await io.fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(2e3) });
    let body = null;
    try {
      body = await res.json();
    } catch {
    }
    return { status: res.status, body };
  } catch {
    return null;
  }
}
async function runChecks(root, io) {
  const checks = [];
  const add = (state, label, fix2) => checks.push({ state, label, fix: fix2 });
  const p = inspectProject(root);
  let plugin = claudePluginInstalled(io.home);
  const major = Number(io.nodeVersion.split(".")[0]);
  add(major >= 20 ? "ok" : "fail", `Node ${io.nodeVersion}`, major >= 20 ? void 0 : "Agent Hover needs Node 20 or newer.");
  if (!p.hasPackageJson) {
    add("fail", "No package.json here", `Run ${BRAND.cliName} doctor in your app's folder.`);
    return checks;
  }
  const n = p.next;
  if (!p.framework) add("fail", "No Vite config or Next.js app found", `${DISPLAY_NAME} works with Vite + React and Next.js.`);
  else if (n) add(n.major && n.major < 15 ? "fail" : "ok", `Next.js${n.major ? " " + n.major : ""}${n.appDir ? ` (${n.appDir}/)` : ""}${n.pagesDir ? ` (${n.pagesDir}/)` : ""}`, n.major && n.major < 15 ? `${DISPLAY_NAME} needs Next.js 15 or later.` : void 0);
  else add("ok", `Vite config: ${p.viteConfig}`);
  add(p.usesReact ? "ok" : "warn", p.usesReact ? "React found" : "React not found in dependencies", p.usesReact ? void 0 : "Component names and props need React.");
  const pkg = p.pluginPackage;
  const installed = read(path3.join(root, "node_modules", ...pkg.split("/"), "package.json"));
  const installedVersion = installed ? (() => {
    try {
      return JSON.parse(installed).version;
    } catch {
      return null;
    }
  })() : null;
  if (!p.pluginInstalled) add("fail", `${pkg} is not a dependency`, `${installCommand(p.packageManager, pkg)}  (or ${BRAND.cliName} init)`);
  else if (!installedVersion) add("fail", `${pkg} is in package.json but not installed`, `Run ${p.packageManager} install.`);
  else add("ok", `${pkg} ${installedVersion} installed`);
  const fix = `${BRAND.cliName} init adds it.`;
  if (n) {
    add(n.configConfigured ? "ok" : "fail", n.configConfigured ? `${n.config} uses withAgentHover` : `${n.config ?? "next.config"} does not use withAgentHover`, n.configConfigured ? void 0 : fix);
    add(n.instrumentationConfigured ? "ok" : "fail", n.instrumentationConfigured ? `${n.instrumentation} starts the bridge` : `${n.instrumentation} does not start the bridge`, n.instrumentationConfigured ? void 0 : fix);
    if (n.appDir) add(n.layoutConfigured ? "ok" : "fail", n.layoutConfigured ? `<AgentHover /> is in ${n.layout}` : `<AgentHover /> is not in ${n.layout ?? n.appDir + "/layout"}`, n.layoutConfigured ? void 0 : fix);
    if (n.pagesDir) add(n.documentConfigured ? "ok" : "fail", n.documentConfigured ? `<AgentHover /> is in ${n.document}` : `<AgentHover /> is not in ${n.document}`, n.documentConfigured ? void 0 : fix);
  } else if (p.viteConfig) add(p.pluginConfigured ? "ok" : "fail", p.pluginConfigured ? "Plugin is in the Vite config" : "Plugin is not in the Vite config", p.pluginConfigured ? void 0 : fix);
  const sessionText = read(path3.join(root, BRAND.dataDir, "session.json"));
  let session = null;
  try {
    session = sessionText ? JSON.parse(sessionText) : null;
  } catch {
  }
  if (!session) {
    add("warn", "Dev server not running (no session file)", "Start it (npm run dev), then run doctor again to check the agent connection.");
  } else if (!io.isPidAlive(session.pid)) {
    add("warn", "Dev server not running (stale session file)", "Start it (npm run dev).");
  } else {
    const base = `http://localhost:${session.port}`;
    const health = await getJson(io, `${base}/api/health`);
    if (!health || health.status !== 200) {
      add("fail", `Bridge not answering on port ${session.port}`, "Restart the dev server.");
    } else {
      add("ok", `Bridge running on port ${session.port}${health.body?.version ? ` (${health.body.version})` : ""}`);
      if (installedVersion && health.body?.version && health.body.version !== installedVersion) {
        add("warn", `The running bridge is ${health.body.version} but ${installedVersion} is installed`, "Restart the dev server.");
      }
      const update = health.body?.updateAvailable;
      if (update?.latest) add("warn", `${DISPLAY_NAME} ${update.latest} is available (you have ${update.current})`, `${update.command || `npm i -D ${pkg}@latest`}, then restart the dev server.${update.releaseUrl ? ` What's new: ${update.releaseUrl}` : ""}`);
      const presence = await getJson(io, `${base}/api/agent/presence`, session.token);
      if (!presence || presence.status === 401) add("fail", "The session token was rejected", "Restart the dev server to write a fresh session file.");
      else {
        const agents = presence.body?.agents || [];
        plugin ||= agents.some((a) => a.plugin);
        const start = (viaPlugin) => viaPlugin ? "/agent-hover:start" : "/agent-hover";
        add(
          agents.length ? "ok" : "warn",
          agents.length ? `Agent connected: ${agents.map((a) => a.client).join(", ")}` : "No agent connected right now",
          agents.length ? void 0 : `Start your agent in this project. Run ${start(plugin)} in it (or tell it "Listen for agent-hover tasks") so it waits for what you send.`
        );
        if (agents.length && agents.every((a) => a.listening === false)) add("warn", "Connected, but not listening for tasks", `Run ${start(!!agents[0].plugin)} in it, and it picks up what you send.`);
        else if (agents.some((a) => a.listening)) add("ok", "Listening for tasks");
      }
    }
  }
  const projectFiles = MCP_CLIENTS.filter((c) => c.projectConfig).map((c) => [c.title, path3.join(root, c.projectConfig.file)]);
  const registered = [...projectFiles, ...globalConfigs(io.home)].filter(([, f]) => read(f)?.includes(BRAND.mcpServerName));
  if (plugin) add("ok", "Claude Code plugin installed");
  else add(
    registered.length ? "ok" : "fail",
    registered.length ? `MCP server registered for ${[...new Set(registered.map(([t]) => t))].join(", ")}` : "MCP server not registered for any agent",
    registered.length ? void 0 : `${BRAND.cliName} init, or ${BRAND.cliName} mcp <agent> for the config.`
  );
  if (plugin && read(path3.join(root, ".mcp.json"))?.includes(BRAND.mcpServerName)) {
    add("warn", "Claude Code is connected twice: by the plugin and by .mcp.json", `Remove "${BRAND.mcpServerName}" from .mcp.json, unless someone on your team uses it without the plugin.`);
  }
  const rules = MCP_CLIENTS.filter((c) => c.rulesFile).filter((c) => read(path3.join(root, c.rulesFile.file))?.includes(RULES_MARKER));
  if (!plugin || rules.length) add(
    rules.length ? "ok" : "warn",
    rules.length ? `Task rules in ${[...new Set(rules.map((c) => c.rulesFile.file))].join(", ")}` : "No agent rules file mentions Agent Hover tasks",
    rules.length ? void 0 : `${BRAND.cliName} rules prints the snippet (optional; listen mode works without it).`
  );
  const ignore = read(path3.join(root, ".gitignore"));
  add(
    gitignoreCoversSession(ignore) ? "ok" : "warn",
    gitignoreCoversSession(ignore) ? `.gitignore keeps ${BRAND.dataDir}/session.json private` : `.gitignore does not cover ${BRAND.dataDir}/session.json (it holds the bridge token)`,
    gitignoreCoversSession(ignore) ? void 0 : `${BRAND.cliName} init adds the entries.`
  );
  let dir = root;
  let git = false;
  for (; ; ) {
    if (existsSync3(path3.join(dir, ".git"))) {
      git = true;
      break;
    }
    const up = path3.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  add(git ? "ok" : "warn", git ? "Git repository: Undo is available" : "Not a git repository: Undo is off", git ? void 0 : "git init (Undo restores files from git checkpoints).");
  return checks;
}
function renderChecks(checks, s) {
  const icon = { ok: s.ok("\u2713"), warn: s.todo("!"), fail: s.todo("\u2717") };
  const out = ["", `  ${s.bold(`${BRAND.name} doctor`)}`, ""];
  for (const c of checks) {
    out.push(`  ${icon[c.state]} ${c.label}`);
    if (c.fix) out.push(s.dim(`      ${c.fix}`));
  }
  const fails = checks.filter((c) => c.state === "fail").length;
  const warns = checks.filter((c) => c.state === "warn").length;
  out.push("", fails ? `  ${fails} problem${fails === 1 ? "" : "s"} to fix.` : warns ? `  Ready, with ${warns} note${warns === 1 ? "" : "s"}.` : "  All good.", "");
  return out.join("\n");
}

// packages/cli/src/init.ts
import { existsSync as existsSync4, mkdirSync, readFileSync as readFileSync4, writeFileSync, copyFileSync } from "node:fs";
import os2 from "node:os";
import path4 from "node:path";
var read2 = (file) => existsSync4(file) ? readFileSync4(file, "utf8") : null;
function detectAgents(root) {
  const has = (p) => existsSync4(path4.join(root, p));
  const found = [];
  if (has("CLAUDE.md") || has(".claude") || has(".mcp.json")) found.push("claude");
  if (has(".cursor") || has(".cursorrules")) found.push("cursor");
  if (has("AGENTS.md") || has(".codex")) found.push("codex");
  if (has(".windsurf") || has(".windsurfrules")) found.push("windsurf");
  if (has("opencode.json") || has("opencode.jsonc") || has(".opencode")) found.push("opencode");
  return found;
}
function agentChoices(detected, checked) {
  return MCP_CLIENTS.map((c) => {
    const where = c.projectConfig ? c.projectConfig.file : c.globalConfig ? `~/${c.globalConfig[0]} (global)` : "prints the setup to paste";
    return { value: c.id, label: c.title, hint: (detected.includes(c.id) ? "found here \xB7 " : "") + where, checked: checked.includes(c.id) };
  });
}
function fileStep(root, title, rel, merge, rewrites = false, shown = rel) {
  const file = path4.join(root, rel);
  const existing = read2(file);
  const result = merge(existing);
  if (!result.ok) return { title, state: "manual", detail: `${shown}: ${result.reason}. Add it by hand.` };
  if (result.content === null) return { title, state: "done", detail: shown };
  return { title, state: "todo", detail: `${existing === null ? "create" : "update"} ${shown}`, write: { file, content: result.content, backup: rewrites && !!existing?.trim() } };
}
function editStep(root, title, rel, edit, create, what, manual) {
  const file = path4.join(root, rel);
  const existing = read2(file);
  if (existing === null) {
    if (create === null) return { title, state: "manual", detail: `${rel} not found. Add:
${manual}` };
    return { title, state: "todo", detail: `create ${rel}`, write: { file, content: create, backup: false } };
  }
  const result = edit(existing);
  if (!result.ok) return { title, state: "manual", detail: `${rel}: not edited automatically (${result.reason}). Add:
${manual}` };
  if (result.code === existing) return { title, state: "done", detail: rel };
  return { title, state: "todo", detail: `${what} in ${rel}`, write: { file, content: result.code, backup: false } };
}
function planNext(p) {
  const n = p.next;
  const root = p.root;
  const steps = [];
  const configRel = n.config ?? (n.typescript ? "next.config.ts" : "next.config.mjs");
  const newConfig = `import { withAgentHover } from '${NEXT_PACKAGE}';

export default withAgentHover({});
`;
  steps.push(editStep(root, `Wrap ${configRel}`, configRel, wrapNextConfig, newConfig, "withAgentHover(...)", NEXT_CONFIG_MANUAL));
  steps.push(editStep(root, `Start it from ${n.instrumentation}`, n.instrumentation, addToInstrumentation, newInstrumentation(), "register() starts the bridge", INSTRUMENTATION_MANUAL));
  if (n.appDir) {
    const layout = n.layout ?? `${n.appDir}/layout.tsx`;
    steps.push(editStep(root, `Show the dock in ${layout}`, layout, addToLayout, null, "<AgentHover /> at the end of <body>", LAYOUT_MANUAL));
  }
  if (n.pagesDir) {
    steps.push(editStep(root, `Show the dock in ${n.document}`, n.document, addToDocument, newDocument(), "<AgentHover /> after <NextScript />", DOCUMENT_MANUAL));
  }
  if (!n.appDir && !n.pagesDir) steps.push({ title: "Show the dock", state: "manual", detail: `No app/ or pages/ folder found. In your root layout add:
${LAYOUT_MANUAL}` });
  return steps;
}
function planInit(p, agents, opts = {}) {
  const steps = [];
  const root = p.root;
  const pkg = p.pluginPackage;
  if (p.pluginInstalled) steps.push({ title: `Install ${pkg}`, state: "done", detail: "already in package.json" });
  else if (opts.install === false) steps.push({ title: `Install ${pkg}`, state: "manual", detail: installCommand(p.packageManager, pkg) });
  else {
    const display = installCommand(p.packageManager, pkg);
    const [cmd, ...args] = display.split(" ");
    steps.push({ title: `Install ${pkg}`, state: "todo", detail: display, command: { cmd, args, display } });
  }
  if (p.framework === "next") steps.push(...planNext(p));
  else {
    const configRel = p.viteConfig;
    const configFile = path4.join(root, configRel);
    const edit = addPluginToViteConfig(readFileSync4(configFile, "utf8"));
    if (p.pluginConfigured) steps.push({ title: `Add the plugin to ${configRel}`, state: "done" });
    else if (!edit.ok) steps.push({ title: `Add the plugin to ${configRel}`, state: "manual", detail: `Not edited automatically (${edit.reason}). Add:
${VITE_MANUAL_STEPS}` });
    else steps.push({ title: `Add the plugin to ${configRel}`, state: "todo", detail: `import agentHover and add agentHover() to plugins`, write: { file: configFile, content: edit.code, backup: false } });
  }
  const home = opts.home ?? os2.homedir();
  const rulesPlanned = /* @__PURE__ */ new Set();
  for (const agent of agents) {
    const first = steps.length;
    if (agent.projectConfig?.format === "opencode" && !existsSync4(path4.join(root, "opencode.json")) && existsSync4(path4.join(root, "opencode.jsonc"))) {
      steps.push({ title: "MCP server", state: "manual", detail: `opencode.jsonc may have comments, so it was not edited. Add the agent-hover entry under "mcp":
${agent.snippet}` });
    } else if (agent.projectConfig) {
      const { file, format } = agent.projectConfig;
      const merge = format === "json" ? (t) => mergeJsonMcp(t) : format === "opencode" ? (t) => mergeOpencodeMcp(t) : (t) => mergeTomlMcp(t);
      steps.push(fileStep(root, "MCP server", file, merge, format !== "toml"));
    } else if (agent.globalConfig) {
      agent.globalConfig.forEach((rel, i) => {
        if (i > 0 && !existsSync4(path4.join(home, rel))) return;
        const shown = "~/" + rel.split(path4.sep).join("/");
        steps.push({ ...fileStep(home, "MCP server (global config)", rel, (t) => mergeJsonMcp(t), true, shown), global: true });
      });
    } else {
      steps.push({
        title: "MCP server",
        state: "manual",
        detail: agent.command ? `Run: ${agent.command}` : `${agent.title} only has a global config. Add to ${agent.configPath}:
${agent.snippet}`
      });
    }
    if (agent.rulesFile && !rulesPlanned.has(agent.rulesFile.file)) {
      const { file, kind } = agent.rulesFile;
      rulesPlanned.add(file);
      steps.push(fileStep(root, "Task rules", file, (t) => mergeRules(t, kind)));
    }
    if (agent.commandFile) {
      const { file, kind, invoke } = agent.commandFile;
      steps.push(fileStep(root, invoke, file, (t) => mergeCommandFile(t, kind)));
      const status = statusCommand(agent.commandFile);
      steps.push(fileStep(root, status.invoke, status.file, (t) => mergeCommandFile(t, kind, "status")));
    }
    for (const step of steps.slice(first)) step.agent = agent.title;
  }
  const gitignore = fileStep(root, `Keep ${BRAND.dataDir} data out of git`, ".gitignore", mergeGitignore);
  const project = steps.filter((x) => !x.agent);
  return [...project, gitignore, ...steps.filter((x) => x.agent)];
}
function renderPlan(steps, s) {
  const icon = { done: s.ok("\u2713"), todo: s.bold("+"), manual: s.todo("!") };
  const width = Math.min(34, Math.max(...steps.map((x) => x.title.length)));
  const out = [];
  let group = "\0";
  for (const step of steps) {
    if (step.agent !== group) {
      group = step.agent;
      out.push(`${out.length ? "\n" : ""}  ${s.bold(group ?? "This project")}`);
    }
    const [first, ...rest] = (step.state === "done" ? "already done" : step.detail || "").split("\n");
    const note = step.state === "manual" && !rest.length ? first : s.dim(first);
    out.push(`    ${icon[step.state]} ${step.title.padEnd(width)}  ${first ? note : ""}`.trimEnd());
    out.push(...rest.map((l) => "        " + l));
  }
  return out.join("\n");
}
function applyWrite(w) {
  mkdirSync(path4.dirname(w.file), { recursive: true });
  if (w.backup) copyFileSync(w.file, w.file + ".bak");
  writeFileSync(w.file, w.content);
}
async function runInit(root, opts, io, s) {
  const p = inspectProject(root);
  if (!p.hasPackageJson) {
    io.out(`
  No package.json here. Run ${BRAND.cliName} init in your app's folder.
`);
    return 1;
  }
  if (!p.framework) {
    io.out(`
  No Vite config or Next.js app found. ${DISPLAY_NAME} works with Vite + React and Next.js.
`);
    return 1;
  }
  if (p.framework === "next" && p.next?.major && p.next.major < 15) {
    io.out(`
  ${DISPLAY_NAME} needs Next.js 15 or later (this app has Next.js ${p.next.major}).
`);
    return 1;
  }
  io.out(`
  ${s.bold(DISPLAY_NAME)} ${s.dim("\xB7 set up in " + root)}

`);
  const detected = detectAgents(root);
  let ids = opts.agents?.length ? opts.agents : detected;
  if (!opts.agents?.length && io.interactive && !opts.yes && !opts.dryRun) {
    const fallback = ids.length ? ids : ["claude"];
    if (io.choose) {
      const picked = await io.choose("Which coding agents do you use?", agentChoices(detected, fallback));
      if (!picked) {
        io.out("\n  Nothing changed.\n");
        return 1;
      }
      ids = picked;
      io.out("\n");
    } else {
      const choices = MCP_CLIENTS.map((c) => c.id).join(", ");
      const answer = (await io.ask(`  Which coding agents do you use? (${choices})
  [${fallback.join(", ")}] `)).trim();
      ids = answer ? answer.split(/[\s,]+/).filter(Boolean) : fallback;
    }
  }
  const projectOnly = ids.length === 1 && ids[0] === "none";
  if (projectOnly) ids = [];
  else if (!ids.length) ids = ["claude"];
  const agents = [];
  for (const id of ids) {
    const c = findClient(id);
    if (!c) {
      io.out(`  Unknown agent "${id}". Use one of: ${MCP_CLIENTS.map((x) => x.id).join(", ")}, or none to set up the project only
`);
      return 1;
    }
    if (!agents.includes(c)) agents.push(c);
  }
  const steps = planInit(p, agents, { ...opts, home: opts.home ?? io.home });
  const todo = steps.filter((x) => x.state === "todo");
  io.out(`  ${s.bold("Plan")}
${renderPlan(steps, s)}
`);
  if (opts.dryRun) {
    io.out(s.dim(`
  Dry run: nothing was changed.${todo.length ? ` Run without --dry-run to apply ${todo.length} change${todo.length === 1 ? "" : "s"}.` : ""}
`));
    return 0;
  }
  if (!todo.length) {
    io.out(`
  Everything is set up.${steps.some((x) => x.state === "manual") ? " Finish the steps marked ! by hand." : ""}
`);
    return 0;
  }
  if (!opts.yes) {
    if (!io.interactive) {
      io.out(`
  Run with --yes to apply these changes, or --dry-run to only show them.
`);
      return 1;
    }
    const globals = todo.filter((x) => x.global).length;
    const where = globals ? ` (${globals} in your home folder, for every project)` : "";
    const question = `Apply ${todo.length} change${todo.length === 1 ? "" : "s"}${where}?`;
    let yes;
    if (io.confirm) {
      io.out("\n");
      yes = await io.confirm(question);
    } else {
      const answer = (await io.ask(`
  ${question} [Y/n] `)).trim().toLowerCase();
      yes = !answer || answer === "y" || answer === "yes";
    }
    if (!yes) {
      io.out("  Nothing changed.\n");
      return 1;
    }
  }
  let failed = false;
  for (const step of todo) {
    if (step.command) {
      io.out(`
  ${s.dim("$ " + step.command.display)}
`);
      const code = io.exec(step.command.cmd, step.command.args, root);
      if (code !== 0) {
        io.out(`  ${s.todo("!")} ${step.agent ? step.agent + ": " : ""}${step.title} failed (exit ${code}). Run it yourself: ${step.command.display}
`);
        failed = true;
      }
    } else if (step.write) {
      applyWrite(step.write);
      io.out(`  ${s.ok("\u2713")} ${step.agent ? step.agent + ": " : ""}${step.title}${step.write.backup ? s.dim(` (backup: ${path4.basename(step.write.file)}.bak)`) : ""}
`);
    }
  }
  if (projectOnly) {
    io.out(`
  ${s.bold("Next")}
  Start your dev server and open the app. If it was already running, restart it.

`);
    return failed ? 1 : 0;
  }
  const titles = agents.map((a) => a.title);
  const names = titles.length > 1 ? `${titles.slice(0, -1).join(", ")} and ${titles[titles.length - 1]}` : titles[0] || "your agent";
  const starts = agents.filter((a) => a.commandFile).map((a) => `${a.title} ${s.bold(a.commandFile.invoke)}`);
  io.out([
    "",
    `  ${s.bold("Next")}`,
    `  1. Start your dev server and open the app. Press ${s.bold("Alt")} (or the pointer in the dock) and click anything.`,
    `  2. Restart ${names} so ${agents.length > 1 ? "they load" : "it loads"} the MCP server${agents.some((a) => a.id === "claude") ? " (Claude Code asks you to approve .mcp.json once)" : ""}.`,
    `  3. Start listening: ${starts.length ? starts.join(" \xB7 ") : `tell your agent ${s.bold('"Listen for agent-hover tasks"')}`}. Then press Ask on any element and send.`,
    ...starts.length ? [`     ${s.dim(`The -status command (e.g. ${agents.find((a) => a.commandFile).commandFile.invoke}-status) shows what is waiting.`)}`] : [],
    "",
    s.dim(`  Check everything with: ${BRAND.cliName} doctor`),
    ""
  ].join("\n"));
  return failed ? 1 : 0;
}

// packages/cli/src/prompt.ts
import { emitKeypressEvents } from "node:readline";
function startChecklist(choices) {
  return { cursor: 0, checked: choices.map((c) => !!c.checked) };
}
function checklistKey(state, key) {
  const n = state.checked.length;
  const name = key.name || key.sequence;
  if (key.ctrl && name === "c" || name === "escape") return { state, done: "cancel" };
  if (name === "up" || name === "k") return { state: { ...state, cursor: (state.cursor - 1 + n) % n, error: void 0 } };
  if (name === "down" || name === "j" || name === "tab") return { state: { ...state, cursor: (state.cursor + 1) % n, error: void 0 } };
  if (name === "space") {
    const checked = state.checked.slice();
    checked[state.cursor] = !checked[state.cursor];
    return { state: { ...state, checked, error: void 0 } };
  }
  if (name === "a") {
    const all = state.checked.every(Boolean);
    return { state: { ...state, checked: state.checked.map(() => !all), error: void 0 } };
  }
  if (name === "return" || name === "enter") {
    if (!state.checked.some(Boolean)) return { state: { ...state, error: "Pick at least one with space" } };
    return { state, done: "submit" };
  }
  return { state };
}
var BAR = "\u2502";
function renderChecklist(message, choices, state, s, done) {
  if (done === "submit") {
    const picked = choices.filter((_, i) => state.checked[i]).map((c) => c.label).join(", ");
    return `  ${s.ok("\u25C7")} ${message} ${s.dim("\xB7")} ${picked}
`;
  }
  if (done === "cancel") return `  ${s.todo("\u25A0")} ${message} ${s.dim("\xB7 cancelled")}
`;
  const width = Math.max(...choices.map((c) => c.label.length));
  const lines = [
    `  ${s.bold("\u25C6")} ${s.bold(message)}`,
    `  ${s.dim(BAR)} ${s.dim("\u2191 \u2193 move \xB7 space select \xB7 a all \xB7 enter confirm")}`,
    ...choices.map((c, i) => {
      const here = i === state.cursor;
      const box = state.checked[i] ? s.ok("\u25FC") : s.dim("\u25FB");
      const label = here ? s.bold(c.label.padEnd(width)) : c.label.padEnd(width);
      return `  ${s.dim(BAR)} ${here ? s.bold("\u203A") : " "} ${box} ${label}${c.hint ? "  " + s.dim(c.hint) : ""}`;
    }),
    `  ${s.dim("\u2514")} ${state.error ? s.todo(state.error) : s.dim(`${state.checked.filter(Boolean).length} selected`)}`
  ];
  return lines.join("\n") + "\n";
}
function confirmKey(yes, key) {
  const name = key.name || key.sequence;
  if (key.ctrl && name === "c" || name === "escape") return { yes, done: "cancel" };
  if (name === "left" || name === "right" || name === "up" || name === "down" || name === "tab" || name === "h" || name === "l") return { yes: !yes };
  if (name === "y") return { yes: true, done: "submit" };
  if (name === "n") return { yes: false, done: "submit" };
  if (name === "return" || name === "enter") return { yes, done: "submit" };
  return { yes };
}
function renderConfirm(message, yes, s, done) {
  if (done === "submit") return `  ${s.ok("\u25C7")} ${message} ${s.dim("\xB7")} ${yes ? "Yes" : "No"}
`;
  if (done === "cancel") return `  ${s.todo("\u25A0")} ${message} ${s.dim("\xB7 cancelled")}
`;
  const opt = (on, label) => on ? `${s.ok("\u25CF")} ${s.bold(label)}` : `${s.dim("\u25CB")} ${s.dim(label)}`;
  return `  ${s.bold("\u25C6")} ${s.bold(message)}
  ${s.dim(BAR)} ${opt(yes, "Yes")}  ${opt(!yes, "No")}  ${s.dim("\u2190 \u2192 \xB7 enter")}
  ${s.dim("\u2514")}
`;
}
var visible = (line) => line.replace(/\x1b\[[0-9;]*m/g, "");
function painter(out) {
  let lines = 0;
  return (frame) => {
    const cols = out.columns || 80;
    const fitted = frame.replace(/\n$/, "").split("\n").map((l) => {
      const text = visible(l);
      return text.length >= cols ? text.slice(0, cols - 2) + "\u2026" : l;
    });
    if (lines) out.write(`\x1B[${lines}A\r\x1B[J`);
    out.write(fitted.join("\n") + "\n");
    lines = fitted.length;
  };
}
function interact(render, onKey, result) {
  const input = process.stdin;
  const out = process.stdout;
  const paint = painter(out);
  emitKeypressEvents(input);
  const wasRaw = input.isRaw;
  input.setRawMode?.(true);
  input.resume();
  out.write("\x1B[?25l");
  paint(render());
  return new Promise((resolve) => {
    const handler = (_, key = {}) => {
      const done = onKey(key);
      paint(render(done));
      if (!done) return;
      input.off("keypress", handler);
      input.setRawMode?.(wasRaw);
      input.pause();
      out.write("\x1B[?25h");
      resolve(done === "submit" ? result() : null);
    };
    input.on("keypress", handler);
  });
}
function askChecklist(message, choices, s) {
  let state = startChecklist(choices);
  return interact(
    (done) => renderChecklist(message, choices, state, s, done),
    (key) => {
      const r = checklistKey(state, key);
      state = r.state;
      return r.done;
    },
    () => choices.filter((_, i) => state.checked[i]).map((c) => c.value)
  );
}
function askConfirm(message, s, initial = true) {
  let yes = initial;
  return interact(
    (done) => renderConfirm(message, yes, s, done),
    (key) => {
      const r = confirmKey(yes, key);
      yes = r.yes;
      return r.done;
    },
    () => yes
  );
}

// packages/cli/src/render.ts
var ansi = (open, close) => (s) => `\x1B[${open}m${s}\x1B[${close}m`;
var COLOR = { bold: ansi(1, 22), dim: ansi(2, 22), ok: ansi(32, 39), todo: ansi(33, 39) };
var PLAIN = { bold: (s) => s, dim: (s) => s, ok: (s) => s, todo: (s) => s };
var indent = (text, n = 4) => text.split("\n").map((l) => l ? " ".repeat(n) + l : l).join("\n");
function check(s, done, label) {
  return done ? `  ${s.ok("\u2713")} ${label}` : `  ${s.todo("\u25CB")} ${label}`;
}
function renderOverview(p, s) {
  const out = [];
  out.push("", `  ${s.bold(DISPLAY_NAME)} ${s.dim("\xB7 can't describe it? point at it")}`, "");
  const ready = p.pluginInstalled && p.pluginConfigured && p.mcpConfigured.length > 0;
  if (p.framework && !ready) out.push(`  ${s.bold(`npx ${BRAND.cliName} init`)} sets all of this up for you.`, "");
  const next = p.framework === "next" ? p.next : null;
  if (p.hasPackageJson) {
    out.push(s.dim("  This project"));
    if (next) out.push(check(s, true, `Next.js app found${next.appDir ? ` (${next.appDir}/)` : ""}${next.pagesDir ? ` (${next.pagesDir}/)` : ""}`));
    else out.push(check(s, !!p.viteConfig, p.viteConfig ? `Vite config found (${p.viteConfig})` : "No Vite config or Next.js app found (Agent Hover needs Vite + React or Next.js)"));
    if (p.framework) out.push(check(s, p.usesReact, p.usesReact ? "React detected" : "React not found in dependencies"));
    out.push(check(s, p.pluginInstalled, p.pluginInstalled ? `${p.pluginPackage} installed` : `${p.pluginPackage} not installed`));
    if (next) out.push(check(s, p.pluginConfigured, p.pluginConfigured ? "Added to the Next.js app" : "Not added to the Next.js app yet"));
    else out.push(check(s, p.pluginConfigured, p.pluginConfigured ? "Plugin added to the Vite config" : "Plugin not in the Vite config yet"));
    out.push(check(s, p.mcpConfigured.length > 0, p.mcpConfigured.length ? `MCP server registered (${p.mcpConfigured.join(", ")})` : "MCP server not registered in this project"));
    out.push("");
  }
  const step = (n, title, done) => s.bold(`  ${n}. ${title}`) + (done ? " " + s.ok("\u2713 done") : "");
  if (next) {
    out.push(step(1, `Install ${NEXT_PACKAGE}`, p.pluginInstalled));
    if (!p.pluginInstalled) out.push(indent(installCommand(p.packageManager, NEXT_PACKAGE)));
    out.push("");
    out.push(step(2, "Add it to the app", p.pluginConfigured));
    if (!p.pluginConfigured) {
      out.push(
        indent(
          [
            s.dim(`// ${next.config ?? "next.config.ts"}`),
            `import { withAgentHover } from '${NEXT_PACKAGE}';`,
            "export default withAgentHover(nextConfig);",
            "",
            s.dim(`// ${next.instrumentation}`),
            "export async function register() {",
            "  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'development') {",
            `    await (await import('${NEXT_PACKAGE}/register')).register();`,
            "  }",
            "}",
            "",
            s.dim(next.pagesDir && !next.appDir ? `// ${next.document}, after <NextScript />` : `// ${next.layout ?? "app/layout.tsx"}, at the end of <body>`),
            next.pagesDir && !next.appDir ? `import { AgentHover } from '${NEXT_PACKAGE}/document';` : `import { AgentHover } from '${NEXT_PACKAGE}/script';`,
            "<AgentHover />"
          ].join("\n")
        )
      );
    }
  } else {
    const configFile = p.viteConfig ?? "vite.config.ts";
    out.push(step(1, "Install the Vite plugin", p.pluginInstalled));
    if (!p.pluginInstalled) out.push(indent(installCommand(p.packageManager, VITE_PACKAGE)));
    out.push("");
    out.push(step(2, `Add it to ${configFile}`, p.pluginConfigured));
    if (!p.pluginConfigured) {
      out.push(
        indent(
          [
            `import agentHover from '${VITE_PACKAGE}';`,
            "",
            "export default defineConfig({",
            "  plugins: [react(), agentHover()],",
            "});"
          ].join("\n")
        )
      );
    }
  }
  out.push("");
  out.push(step(3, "Connect your coding agent", p.mcpConfigured.length > 0));
  if (!p.mcpConfigured.length) out.push(indent(MCP_CLIENTS[0].command));
  out.push(indent(s.dim(`Other agents: ${BRAND.cliName} mcp <${MCP_CLIENTS.map((c) => c.id).join("|")}>`)), "");
  out.push(s.bold("  4. Use it"));
  out.push(indent("Run your dev server, hold Alt, and click a component."));
  out.push(indent("Type what to change and press Send. In your agent, run /agent-hover ($agent-hover in Codex) or say:"));
  out.push(indent(s.dim('"Listen for agent-hover tasks."')));
  out.push(indent("It picks up each task you send, does it, and waits for the next."), "");
  out.push(s.dim(`  ${BRAND.cliName} doctor  check the setup and the agent connection`));
  out.push(s.dim(`  ${BRAND.cliName} rules   print a snippet for CLAUDE.md / AGENTS.md so agents pick up tasks`));
  out.push(s.dim(`  ${BRAND.cliName} help    all commands`), "");
  return out.join("\n");
}
function renderClient(c, s) {
  const out = ["", `  ${s.bold(c.title)}`, ""];
  if (c.command) out.push(indent(c.command), "", s.dim(`  Or add to ${c.configPath}:`));
  else out.push(s.dim(`  Add to ${c.configPath}:`));
  out.push("", indent(c.snippet), "");
  return out.join("\n");
}
function renderClientList(s) {
  const out = ["", `  ${s.bold("Connect a coding agent")}`, ""];
  for (const c of MCP_CLIENTS) out.push(`  ${c.id.padEnd(16)}${c.title}`);
  out.push("", s.dim(`  Run ${BRAND.cliName} mcp <name> for the exact config.`), "");
  return out.join("\n");
}
function renderRules(s) {
  return ["", s.dim("  Add this to CLAUDE.md, AGENTS.md, .cursorrules, or your agent's rules file:"), "", RULES_SNIPPET, ""].join("\n");
}
function renderHelp(version2, s) {
  return [
    "",
    `  ${s.bold(DISPLAY_NAME)} ${s.dim("v" + version2)}`,
    "",
    `  ${BRAND.cliName}               setup steps, checked against this project`,
    `  ${BRAND.cliName} init          set it up: install, Vite or Next.js config, agent MCP config, .gitignore`,
    `      --agent claude,cursor   which agents to connect (default: detected, else Claude Code)`,
    `      --agent none            the project only (the Claude Code plugin connects itself)`,
    `      --dry-run               show the changes without making them`,
    `      --yes                   apply without asking`,
    `      --no-install            skip installing the package`,
    `  ${BRAND.cliName} doctor        check the setup, the dev server and the agent connection`,
    `  ${BRAND.cliName} mcp [agent]   MCP config for Claude Code, Cursor, Codex, and more`,
    `  ${BRAND.cliName} rules         agent rules snippet so agents pick up browser tasks`,
    `  ${BRAND.cliName} --version`,
    "",
    s.dim("  Only init writes files, and it shows every change and asks first."),
    ""
  ].join("\n");
}

// packages/cli/src/cli.ts
function version() {
  if (true) return "0.3.0";
  const pkgPath = path5.join(path5.dirname(fileURLToPath(import.meta.url)), "..", "package.json");
  return JSON.parse(readFileSync5(pkgPath, "utf8")).version;
}
function flags(args) {
  const has = (f) => args.includes(f);
  const value = (f) => {
    const inline = args.find((a) => a.startsWith(f + "="));
    if (inline) return inline.slice(f.length + 1);
    const i = args.indexOf(f);
    return i >= 0 ? args[i + 1] : void 0;
  };
  return { has, value };
}
async function run(argv, cwd, style, io = {}) {
  const [cmd, arg] = argv;
  const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
  if (!cmd) return ok(renderOverview(inspectProject(cwd), style));
  if (cmd === "-v" || cmd === "--version") return ok(version() + "\n");
  if (cmd === "help" || cmd === "-h" || cmd === "--help") return ok(renderHelp(version(), style));
  if (cmd === "rules") return ok(renderRules(style));
  if (cmd === "mcp") {
    if (!arg) return ok(renderClientList(style));
    const client = findClient(arg);
    if (client) return ok(renderClient(client, style));
    return {
      code: 1,
      stdout: "",
      stderr: `Unknown agent "${arg}". Try one of: ${MCP_CLIENTS.map((c) => c.id).join(", ")}
`
    };
  }
  if (cmd === "init") {
    const f = flags(argv.slice(1));
    const agent = f.value("--agent");
    let stdout = "";
    const initIO = io.init ?? terminalIO(style);
    const out = initIO.out;
    const code = await runInit(cwd, {
      agents: agent ? agent.split(",").map((a) => a.trim()).filter(Boolean) : void 0,
      yes: f.has("--yes") || f.has("-y"),
      dryRun: f.has("--dry-run"),
      install: !f.has("--no-install")
    }, { ...initIO, out: (t) => {
      if (io.init) stdout += t;
      else out(t);
    } }, style);
    return { code, stdout, stderr: "" };
  }
  if (cmd === "doctor") {
    const checks = await runChecks(cwd, io.doctor ?? defaultDoctorIO());
    return { code: checks.some((c) => c.state === "fail") ? 1 : 0, stdout: renderChecks(checks, style), stderr: "" };
  }
  return { code: 1, stdout: renderHelp(version(), style), stderr: `Unknown command "${cmd}".
` };
}
function terminalIO(style) {
  const interactive = !!process.stdin.isTTY && !!process.stdout.isTTY;
  return {
    interactive,
    ...interactive ? {
      choose: (message, choices) => askChecklist(message, choices, style),
      confirm: (message) => askConfirm(message, style)
    } : {},
    async ask(question) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return await rl.question(question);
      } finally {
        rl.close();
      }
    },
    exec(cmd, args, cwd) {
      const r = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
      return r.status ?? 1;
    },
    out: (t) => process.stdout.write(t)
  };
}
function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}
var isMain = isMainModule();
if (isMain) {
  const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
  run(process.argv.slice(2), process.cwd(), useColor ? COLOR : PLAIN).then((result) => {
    if (result.stdout) process.stdout.write(result.stdout.endsWith("\n") ? result.stdout : result.stdout + "\n");
    if (result.stderr) process.stderr.write(result.stderr);
    process.exitCode = result.code;
  });
}
export {
  run
};
