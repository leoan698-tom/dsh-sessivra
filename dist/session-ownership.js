/** Superagent derives these session IDs from its durable store, independently of display titles. */
export function isRepositoryAgent(id) {
    return !!id && /^(worker|orchestrator)-[a-f0-9]{32}$/.test(id);
}
export function requireSessivraSession(id) {
    if (isRepositoryAgent(id))
        throw new Error('SUPERAGENT_OWNS_SESSION');
}
export function managedBySuperagent(header) {
    return (isRepositoryAgent(header.id) ||
        isRepositoryAgent(header.parentSession) ||
        header.agentPreset === 'dsh-superagent-router' ||
        header.agentPreset === 'dsh-superagent-worker');
}
/**
 * Compatibility helper for DSH 0.2.1-rc.5 / 0.2.2-rc.1 (`agents.roots()`) and
 * DSH 0.2.2-rc.5+ runtimes where `roots()` is absent on `ctx.agents`.
 */
export function liveRootAgents(agents) {
    if (typeof agents.roots === 'function')
        return agents.roots();
    return agents.list().filter(agent => {
        const owned = agent.parentAgent
            ?? agent.owner;
        return !owned && agent.session.header.origin !== 'subagent';
    });
}
