const isEmptyObject = (value: unknown) => !value || (typeof value === 'object' && Object.keys(value).length === 0);

export function slimPayload<T extends Record<string, any>>(content: T): T {
    if (Array.isArray(content.code_snippet) && content.code_snippet.length === 0) delete content.code_snippet;
    if (content.extra && Object.keys(content.extra).length === 1 && isEmptyObject(content.extra.context)) delete content.extra;
    if (content.related_job == null) delete content.related_job;
    const queries = content.queries;
    if (queries && typeof queries === 'object') {
        if (queries.argv == null) delete queries.argv;
        if (Array.isArray(queries.explain_nodes) && queries.explain_nodes.length === 0) delete queries.explain_nodes;
    }
    return content;
}
