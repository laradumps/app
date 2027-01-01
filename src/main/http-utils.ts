import { relativePath } from '../shared/lens-mcp.ts';
import { hasOnlyScope } from '../shared/scope-frame.ts';
import { traceLines } from '../shared/trace-lines.ts';

export const applyLimit = (data, settings?: { mcp_limit_payload_objects?: number | string }) => {
    if (!data) return [];

    try {
        const limitValue = settings?.mcp_limit_payload_objects;
        const limit = limitValue ? parseInt(String(limitValue), 10) : 10;

        const items = Array.isArray(data) ? data : Object.values(data);

        if (items.length <= limit) return items;

        return items.slice(-limit);
    } catch (error) {
        console.error('[HTTP Utils] Error in applyLimit:', error);
        return Array.isArray(data) ? data : Object.values(data);
    }
};

const withoutStack = (node) =>
    Array.isArray(node?.k)
        ? {
              ...node,
              k: node.k
                  .filter(([key]) => node.t !== 'o' || key !== '~trace')
                  .map(([key, child]) => [key, withoutStack(child)])
          }
        : node;

/** The context of a log arrives as [tree, log id]. */
const logContext = (context) => {
    const tree = Array.isArray(context) ? context[0] : context;
    if (!tree?.ld) return tree;
    return tree.ld.t === 'a' && !tree.ld.n ? undefined : { ...tree, ld: withoutStack(tree.ld) };
};

/**
 * Slim payload for MCP to reduce token usage
 * Removes redundant fields, strips HTML content, and truncates long content
 */
export const slimForMcp = (data, options: { maxContentLength?: number } = {}) => {
    try {
        if (!data) return data;

        if (Array.isArray(data)) {
            return data.map((item) => {
                try {
                    return slimForMcp(item, options);
                } catch (error) {
                    console.error('[HTTP Utils] Error slimming item:', error);
                    return item;
                }
            });
        }

        if (typeof data !== 'object') return data;

        const slimmed = { ...data };

        if (slimmed.dump && typeof slimmed.dump === 'object') {
            slimmed.dump = {
                dump: slimmed.dump.dump,
                variable_type: slimmed.dump.variable_type,
                ...(slimmed.dump.variable_name != null && { variable_name: slimmed.dump.variable_name })
            };
        }

        if (slimmed.ide_handle) {
            const { class_name, line } = slimmed.ide_handle;
            slimmed.location = class_name && line ? `${class_name}:${line}` : null;
            delete slimmed.ide_handle;
        }

        if (slimmed.requests) {
            const { body, routeContext } = slimmed.requests;
            if (body || (routeContext && Object.keys(routeContext).length > 0)) {
                slimmed.requests = {
                    ...(body && { body }),
                    ...(routeContext && Object.keys(routeContext).length > 0 && { routeContext })
                };
            } else {
                delete slimmed.requests;
            }
        }

        delete slimmed.app;

        const base = [slimmed.application_path ?? ''];
        const trace =
            slimmed.type && !hasOnlyScope(slimmed)
                ? traceLines(slimmed.code_snippet, (file) => relativePath(file, base))
                : [];
        if (trace.length) slimmed.trace = trace;
        delete slimmed.code_snippet;
        if (slimmed.color === 'blue') delete slimmed.color;

        if (slimmed.created_at && typeof slimmed.created_at === 'object') {
            delete slimmed.created_at;
        }

        if (slimmed.queries && Array.isArray(slimmed.queries)) {
            slimmed.queries = slimmed.queries.map((q) => ({
                sql: q.sql,
                time: q.time,
                ...(q.connectionName !== 'mysql' && { connection: q.connectionName })
            }));
            if (slimmed.queries.length === 0) {
                delete slimmed.queries;
            }
        }

        const context = slimmed.log_id ? logContext(slimmed.context) : undefined;
        if (context) slimmed.context = context;
        else delete slimmed.context;

        return slimmed;
    } catch (error) {
        console.error('[HTTP Utils] Error in slimForMcp:', error);
        return data;
    }
};
