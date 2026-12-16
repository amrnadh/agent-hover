import path from 'path';
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping';
import { projectRelative, type LocationMapper } from '@agent-hover/bridge';

export { projectRelative, type LocationMapper, type SourceLocation } from '@agent-hover/bridge';

interface ModuleLike { file?: string | null; transformResult?: { map?: any } | null; invalidationState?: unknown }
interface GraphLike { getModuleByUrl(url: string): Promise<ModuleLike | undefined> | ModuleLike | undefined }
type Transform = (url: string) => Promise<{ map?: any } | null | undefined>;

/**
 * Uses the dev server's module graph: each transformed module keeps the source map Vite composed from every
 * plugin (JSX, TypeScript, React Refresh), so a line and column in the served code lead to the original ones.
 * Vite 6+ keeps the browser's modules in `environments.client.moduleGraph`; Vite 5 in `moduleGraph`.
 */
export function createLocationMapper(server: any, root: string): LocationMapper {
  const graph = (): GraphLike | undefined => server?.environments?.client?.moduleGraph ?? server?.moduleGraph;
  const transform: Transform | undefined = server?.environments?.client?.transformRequest
    ? (u) => server.environments.client.transformRequest(u)
    : server?.transformRequest ? (u) => server.transformRequest(u) : undefined;
  return async (url, line, column) => {
    let pathname: string;
    try { pathname = decodeURIComponent(new URL(url).pathname); } catch { return null; }
    const mod = await graph()?.getModuleByUrl(pathname);
    if (!mod?.file || mod.file.includes(`${path.sep}node_modules${path.sep}`) || mod.file.includes('/node_modules/')) return null;
    const file = projectRelative(root, mod.file);
    if (file.startsWith('..')) return null;
    const map = await mapOf(mod, pathname, transform);
    if (map === undefined) return null; // no map to read: better no line than a wrong one
    if (!map?.mappings) return { file, line, column }; // served as written
    // Browser columns are 1-based; source maps use 0-based columns.
    const pos = originalPositionFor(new TraceMap(map), { line, column: Math.max(0, column - 1) });
    if (pos.line == null) return null;
    return { file, line: pos.line, column: (pos.column ?? 0) + 1 };
  };
}

/**
 * The source map for the code the browser is running. A hot update elsewhere (an imported file changed) soft-invalidates
 * this module: Vite drops `transformResult` but keeps it in `invalidationState`, and the browser keeps the same code. When
 * neither is there, transform the module again. `null`: served without a map (as written); `undefined`: no map at all.
 */
async function mapOf(mod: ModuleLike, url: string, transform?: Transform): Promise<any> {
  if (mod.transformResult) return mod.transformResult.map ?? null;
  const kept = mod.invalidationState;
  if (kept && typeof kept === 'object' && 'map' in kept) return (kept as { map?: any }).map ?? null;
  if (!transform) return undefined;
  try {
    const r = await transform(url);
    return r ? r.map ?? null : undefined;
  } catch {
    return undefined;
  }
}
