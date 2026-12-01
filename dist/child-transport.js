import { workspace } from './core.js';
import { liveRootAgents } from './session-ownership.js';
/** Use native child ownership and preserve plugin attribution on hosts that
 * export the queue and steer adapters. */
export function childTransport(ctx) {
    const liveParent = (parent) => ctx.agents.get(parent.id) === parent &&
        liveRootAgents(ctx.agents).includes(parent) && parent.session.header.origin !== 'subagent';
    const inspect = async (parent, childId, signal) => {
        if (!liveParent(parent))
            throw new Error('CHILD_PARENT_NOT_LIVE');
        const query = ctx.get('sessionQuery');
        if (!ctx.get('subagents') || !query)
            return undefined;
        const archived = ctx.get('workspaceRegistry')?.archivedSessionIds ?? [];
        if (archived.includes(parent.id) || archived.includes(childId))
            return undefined;
        const observation = await query.observeSession(childId, { signal });
        try {
            const { header } = observation;
            const values = observation.projections?.values;
            if (header.id !== childId || header.origin !== 'subagent' || header.parentSession !== parent.id || values?.subagent?.mode !== 'continuable')
                return undefined;
            const parentObservation = await query.observeSession(parent.id, { signal });
            try {
                const team = parentObservation.projections?.values?.agentTeam;
                if (team?.failure)
                    return undefined;
                const member = team?.members?.find(member => member.id === childId);
                if (member && (member.role !== 'teammate' || member.phase !== 'active'))
                    return undefined;
                if (!liveParent(parent))
                    throw new Error('CHILD_PARENT_NOT_LIVE');
                signal?.throwIfAborted();
                return { id: childId, cwd: header.cwd, origin: header.origin, delegationDepth: header.delegationDepth,
                    parentSession: header.parentSession, child: { parentId: parent.id, childId, kind: member ? 'teammate' : 'standalone' } };
            }
            finally {
                parentObservation[Symbol.dispose]();
            }
        }
        finally {
            observation[Symbol.dispose]();
        }
    };
    return {
        inspect,
        async send(parent, recipient, input, deliveryMode, signal, beforeDispatch) {
            const current = await inspect(parent, recipient.id, signal);
            if (!current || current.child.kind !== recipient.child.kind || workspace(current.cwd) !== workspace(recipient.cwd))
                throw new Error('CHILD_ADDRESS_CHANGED');
            const runtime = ctx.get('subagents');
            if (!runtime)
                throw new Error('CHILD_TRANSPORT_UNAVAILABLE');
            const adapters = await import('@deepseek-ai/dsh-subagent/internal').catch((error) => {
                // Newer hosts removed this export. Do not substitute a user-authored or
                // agent-authored message for a plugin-authored dispatch.
                if (error.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED') {
                    throw new Error('CHILD_TRANSPORT_UNAVAILABLE', { cause: error });
                }
                throw error;
            });
            const deliver = deliveryMode === 'queue' ? adapters.queueHostSubagentPrompt : adapters.steerHostSubagentPrompt;
            signal.throwIfAborted();
            beforeDispatch?.();
            return deliver(runtime, parent, recipient.id, [...input.content], input.source, signal);
        },
        async reply(child, parentId, input, signal) {
            if (ctx.agents.get(child.id) !== child || child.session.header.origin !== 'subagent' || child.session.header.parentSession !== parentId)
                throw new Error('CHILD_SENDER_NOT_LIVE');
            // Native sendMessage verifies the exact resident child activation and its
            // live parent; a forged/stale header alone is never enough to reply.
            const runtime = ctx.get('subagents');
            if (!runtime)
                throw new Error('CHILD_TRANSPORT_UNAVAILABLE');
            return runtime.sendMessage(child, parentId, [...input.content], { signal });
        },
    };
}
