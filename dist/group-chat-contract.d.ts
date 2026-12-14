import { z } from 'zod';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';
export declare const GROUP_MAX_ROOMS = 40;
export declare const GROUP_MAX_MEMBERS = 16;
export declare const GROUP_MAX_MESSAGES = 400;
export declare const GROUP_NAME_MAX = 80;
export declare const GROUP_ANNOUNCEMENT_MAX = 4000;
export declare const GROUP_PERSONA_MAX = 1200;
export declare const GROUP_MESSAGE_MAX = 24000;
export declare const GROUP_FREE_ROUNDS_MAX = 3;
export interface SubscribedModelOption {
    key: string;
    backend: 'cli' | 'host-llm';
    provider: string;
    providerLabel: string;
    model?: string;
    modelLabel: string;
    efforts: string[];
    status: 'ready' | 'not-enabled' | 'signed-out' | 'rate-limited' | 'missing';
    statusNote: string;
    supportsWorkspaceWrite: boolean;
}
export interface SubscribedCatalogView {
    options: SubscribedModelOption[];
    canEnableInstalledClis: boolean;
}
export declare const groupAvatarToneSchema: z.ZodEnum<{
    amber: "amber";
    blue: "blue";
    cyan: "cyan";
    violet: "violet";
    emerald: "emerald";
    rose: "rose";
}>;
export type GroupAvatarTone = z.infer<typeof groupAvatarToneSchema>;
export declare const groupDispatchPolicySchema: z.ZodObject<{
    defaultTrigger: z.ZodDefault<z.ZodEnum<{
        "all-active": "all-active";
        "mentioned-only": "mentioned-only";
    }>>;
    freeDiscussionRounds: z.ZodDefault<z.ZodNumber>;
    workspaceCwd: z.ZodDefault<z.ZodNullable<z.ZodString>>;
}, z.core.$strict>;
export type GroupDispatchPolicy = z.infer<typeof groupDispatchPolicySchema>;
export declare const groupMemberSchema: z.ZodObject<{
    id: z.ZodString;
    nickname: z.ZodString;
    roleTitle: z.ZodDefault<z.ZodString>;
    persona: z.ZodDefault<z.ZodString>;
    backend: z.ZodEnum<{
        cli: "cli";
        "host-llm": "host-llm";
    }>;
    provider: z.ZodString;
    model: z.ZodOptional<z.ZodString>;
    effort: z.ZodOptional<z.ZodString>;
    muted: z.ZodDefault<z.ZodBoolean>;
    allowWorkspaceWrite: z.ZodDefault<z.ZodBoolean>;
    avatarTone: z.ZodDefault<z.ZodEnum<{
        amber: "amber";
        blue: "blue";
        cyan: "cyan";
        violet: "violet";
        emerald: "emerald";
        rose: "rose";
    }>>;
    joinedAt: z.ZodNumber;
}, z.core.$strict>;
export type GroupMember = z.infer<typeof groupMemberSchema>;
export declare const groupMessageSchema: z.ZodObject<{
    id: z.ZodString;
    seq: z.ZodNumber;
    senderKind: z.ZodEnum<{
        system: "system";
        owner: "owner";
        member: "member";
    }>;
    senderId: z.ZodString;
    senderName: z.ZodString;
    senderRoleTitle: z.ZodOptional<z.ZodString>;
    providerBadge: z.ZodOptional<z.ZodString>;
    content: z.ZodString;
    reasoning: z.ZodOptional<z.ZodString>;
    mentions: z.ZodDefault<z.ZodArray<z.ZodString>>;
    replyToMessageId: z.ZodOptional<z.ZodString>;
    roundKind: z.ZodOptional<z.ZodEnum<{
        summary: "summary";
        direct: "direct";
        discussion: "discussion";
    }>>;
    roundNumber: z.ZodOptional<z.ZodNumber>;
    writeAuthorized: z.ZodOptional<z.ZodBoolean>;
    changedFiles: z.ZodOptional<z.ZodArray<z.ZodString>>;
    status: z.ZodEnum<{
        failed: "failed";
        stopped: "stopped";
        completed: "completed";
        streaming: "streaming";
        recalled: "recalled";
    }>;
    error: z.ZodOptional<z.ZodString>;
    createdAt: z.ZodNumber;
    updatedAt: z.ZodNumber;
}, z.core.$strict>;
export type GroupMessage = z.infer<typeof groupMessageSchema>;
export declare function groupMessagePreview(msg: Pick<GroupMessage, 'status' | 'content' | 'reasoning'>): string;
export interface ActiveGroupRunView {
    runId: string;
    phase: 'direct' | 'discussion' | 'summary';
    round: number;
    maxRounds: number;
    activeMemberIds: string[];
    activeMemberNames: string[];
    startedAt: number;
}
export interface GroupRoomSummaryView {
    id: string;
    name: string;
    announcement: string;
    memberCount: number;
    activeRun: ActiveGroupRunView | null;
    pinned: boolean;
    workspaceCwd: string | null;
    lastMessagePreview?: {
        senderName: string;
        text: string;
        updatedAt: number;
    };
    updatedAt: number;
    revision: number;
}
export interface GroupRoomView {
    id: string;
    name: string;
    announcement: string;
    policy: GroupDispatchPolicy;
    members: GroupMember[];
    messages: GroupMessage[];
    pinned: boolean;
    revision: number;
    activeRun: ActiveGroupRunView | null;
    createdAt: number;
    updatedAt: number;
}
export declare const groupCatalogQuery: z.ZodObject<{
    refresh: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const groupGetRoomInput: z.ZodObject<{
    roomId: z.ZodString;
}, z.core.$strict>;
export declare const groupInitialMemberSchema: z.ZodObject<{
    nickname: z.ZodString;
    roleTitle: z.ZodOptional<z.ZodString>;
    persona: z.ZodOptional<z.ZodString>;
    backend: z.ZodEnum<{
        cli: "cli";
        "host-llm": "host-llm";
    }>;
    provider: z.ZodString;
    model: z.ZodOptional<z.ZodString>;
    effort: z.ZodOptional<z.ZodString>;
    allowWorkspaceWrite: z.ZodOptional<z.ZodBoolean>;
    avatarTone: z.ZodOptional<z.ZodEnum<{
        amber: "amber";
        blue: "blue";
        cyan: "cyan";
        violet: "violet";
        emerald: "emerald";
        rose: "rose";
    }>>;
}, z.core.$strict>;
export declare const groupDispatchPolicyPatchSchema: z.ZodObject<{
    defaultTrigger: z.ZodOptional<z.ZodEnum<{
        "all-active": "all-active";
        "mentioned-only": "mentioned-only";
    }>>;
    freeDiscussionRounds: z.ZodOptional<z.ZodNumber>;
    workspaceCwd: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, z.core.$strict>;
export declare const groupCreateRoomInput: z.ZodObject<{
    name: z.ZodString;
    announcement: z.ZodOptional<z.ZodString>;
    policy: z.ZodOptional<z.ZodObject<{
        defaultTrigger: z.ZodOptional<z.ZodEnum<{
            "all-active": "all-active";
            "mentioned-only": "mentioned-only";
        }>>;
        freeDiscussionRounds: z.ZodOptional<z.ZodNumber>;
        workspaceCwd: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    }, z.core.$strict>>;
    quickBootstrap: z.ZodOptional<z.ZodBoolean>;
    initialMembers: z.ZodOptional<z.ZodArray<z.ZodObject<{
        nickname: z.ZodString;
        roleTitle: z.ZodOptional<z.ZodString>;
        persona: z.ZodOptional<z.ZodString>;
        backend: z.ZodEnum<{
            cli: "cli";
            "host-llm": "host-llm";
        }>;
        provider: z.ZodString;
        model: z.ZodOptional<z.ZodString>;
        effort: z.ZodOptional<z.ZodString>;
        allowWorkspaceWrite: z.ZodOptional<z.ZodBoolean>;
        avatarTone: z.ZodOptional<z.ZodEnum<{
            amber: "amber";
            blue: "blue";
            cyan: "cyan";
            violet: "violet";
            emerald: "emerald";
            rose: "rose";
        }>>;
    }, z.core.$strict>>>;
}, z.core.$strict>;
export declare const groupUpdateRoomInput: z.ZodObject<{
    roomId: z.ZodString;
    name: z.ZodOptional<z.ZodString>;
    announcement: z.ZodOptional<z.ZodString>;
    pinned: z.ZodOptional<z.ZodBoolean>;
    policy: z.ZodOptional<z.ZodObject<{
        defaultTrigger: z.ZodOptional<z.ZodEnum<{
            "all-active": "all-active";
            "mentioned-only": "mentioned-only";
        }>>;
        freeDiscussionRounds: z.ZodOptional<z.ZodNumber>;
        workspaceCwd: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const groupDeleteRoomInput: z.ZodObject<{
    roomId: z.ZodString;
}, z.core.$strict>;
export declare const groupAddMemberInput: z.ZodObject<{
    nickname: z.ZodString;
    roleTitle: z.ZodOptional<z.ZodString>;
    persona: z.ZodOptional<z.ZodString>;
    backend: z.ZodEnum<{
        cli: "cli";
        "host-llm": "host-llm";
    }>;
    provider: z.ZodString;
    model: z.ZodOptional<z.ZodString>;
    effort: z.ZodOptional<z.ZodString>;
    allowWorkspaceWrite: z.ZodOptional<z.ZodBoolean>;
    avatarTone: z.ZodOptional<z.ZodEnum<{
        amber: "amber";
        blue: "blue";
        cyan: "cyan";
        violet: "violet";
        emerald: "emerald";
        rose: "rose";
    }>>;
    roomId: z.ZodString;
}, z.core.$strict>;
export declare const groupUpdateMemberInput: z.ZodObject<{
    roomId: z.ZodString;
    memberId: z.ZodString;
    nickname: z.ZodOptional<z.ZodString>;
    roleTitle: z.ZodOptional<z.ZodString>;
    persona: z.ZodOptional<z.ZodString>;
    model: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    effort: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    muted: z.ZodOptional<z.ZodBoolean>;
    allowWorkspaceWrite: z.ZodOptional<z.ZodBoolean>;
    avatarTone: z.ZodOptional<z.ZodEnum<{
        amber: "amber";
        blue: "blue";
        cyan: "cyan";
        violet: "violet";
        emerald: "emerald";
        rose: "rose";
    }>>;
}, z.core.$strict>;
export declare const groupRemoveMemberInput: z.ZodObject<{
    roomId: z.ZodString;
    memberId: z.ZodString;
}, z.core.$strict>;
export declare const groupSendMessageInput: z.ZodObject<{
    roomId: z.ZodString;
    content: z.ZodString;
    replyToMessageId: z.ZodOptional<z.ZodString>;
    authorizeWrite: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const groupContinueInput: z.ZodObject<{
    roomId: z.ZodString;
    rounds: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const groupSummarizeInput: z.ZodObject<{
    roomId: z.ZodString;
    memberId: z.ZodString;
    focus: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const groupRecallMessageInput: z.ZodObject<{
    roomId: z.ZodString;
    messageId: z.ZodString;
}, z.core.$strict>;
export declare const groupStopInput: z.ZodObject<{
    roomId: z.ZodString;
    memberId: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type GroupCatalogQuery = z.infer<typeof groupCatalogQuery>;
export type GroupGetRoomInput = z.infer<typeof groupGetRoomInput>;
export type GroupInitialMember = z.infer<typeof groupInitialMemberSchema>;
export type GroupDispatchPolicyPatch = z.infer<typeof groupDispatchPolicyPatchSchema>;
export type GroupCreateRoomInput = z.infer<typeof groupCreateRoomInput>;
export type GroupUpdateRoomInput = z.infer<typeof groupUpdateRoomInput>;
export type GroupDeleteRoomInput = z.infer<typeof groupDeleteRoomInput>;
export type GroupAddMemberInput = z.infer<typeof groupAddMemberInput>;
export type GroupUpdateMemberInput = z.infer<typeof groupUpdateMemberInput>;
export type GroupRemoveMemberInput = z.infer<typeof groupRemoveMemberInput>;
export type GroupSendMessageInput = z.infer<typeof groupSendMessageInput>;
export type GroupContinueInput = z.infer<typeof groupContinueInput>;
export type GroupSummarizeInput = z.infer<typeof groupSummarizeInput>;
export type GroupRecallMessageInput = z.infer<typeof groupRecallMessageInput>;
export type GroupStopInput = z.infer<typeof groupStopInput>;
export declare function parseGroupMentions(text: string, members: readonly Pick<GroupMember, 'id' | 'nickname'>[]): {
    mentionAll: boolean;
    memberIds: string[];
};
export interface GroupChatRemoteApi {
    catalog(query: GroupCatalogQuery): Promise<RemoteResult<SubscribedCatalogView>>;
    enableClis(): Promise<RemoteResult<SubscribedCatalogView>>;
    listRooms(): Promise<RemoteResult<GroupRoomSummaryView[]>>;
    getRoom(input: GroupGetRoomInput): Promise<RemoteResult<GroupRoomView>>;
    createRoom(input: GroupCreateRoomInput): Promise<RemoteResult<GroupRoomView>>;
    updateRoom(input: GroupUpdateRoomInput): Promise<RemoteResult<GroupRoomView>>;
    deleteRoom(input: GroupDeleteRoomInput): Promise<RemoteResult<{
        deleted: boolean;
    }>>;
    clearMessages(input: GroupDeleteRoomInput): Promise<RemoteResult<GroupRoomView>>;
    addMember(input: GroupAddMemberInput): Promise<RemoteResult<GroupRoomView>>;
    updateMember(input: GroupUpdateMemberInput): Promise<RemoteResult<GroupRoomView>>;
    removeMember(input: GroupRemoveMemberInput): Promise<RemoteResult<GroupRoomView>>;
    sendMessage(input: GroupSendMessageInput): Promise<RemoteResult<GroupRoomView>>;
    continueDiscussion(input: GroupContinueInput): Promise<RemoteResult<GroupRoomView>>;
    summarize(input: GroupSummarizeInput): Promise<RemoteResult<GroupRoomView>>;
    recallMessage(input: GroupRecallMessageInput): Promise<RemoteResult<GroupRoomView>>;
    stop(input: GroupStopInput): Promise<RemoteResult<GroupRoomView>>;
}
