import type { Context } from '@deepseek-ai/cordis';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { z } from 'zod';
import type { CliChatController } from './cli-chat.js';
import * as G from './group-chat-contract.js';
import type { LocalCli, LocalCliStatus } from './local-cli.js';
declare const groupChatDomainSchema: z.ZodObject<{
    rooms: z.ZodRecord<z.ZodString, z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        announcement: z.ZodString;
        policy: z.ZodObject<{
            defaultTrigger: z.ZodDefault<z.ZodEnum<{
                "all-active": "all-active";
                "mentioned-only": "mentioned-only";
            }>>;
            freeDiscussionRounds: z.ZodDefault<z.ZodNumber>;
            workspaceCwd: z.ZodDefault<z.ZodNullable<z.ZodString>>;
        }, z.core.$strict>;
        members: z.ZodArray<z.ZodObject<{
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
        }, z.core.$strict>>;
        messages: z.ZodArray<z.ZodObject<{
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
        }, z.core.$strict>>;
        pinned: z.ZodBoolean;
        revision: z.ZodNumber;
        createdAt: z.ZodNumber;
        updatedAt: z.ZodNumber;
        nextSeq: z.ZodDefault<z.ZodNumber>;
        recalledSeqs: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
        memberSessions: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodObject<{
            externalId: z.ZodString;
            watermarkSeq: z.ZodNumber;
            ruleSig: z.ZodString;
            cwdKey: z.ZodString;
            allowWrite: z.ZodBoolean;
        }, z.core.$strip>>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
type State = z.infer<typeof groupChatDomainSchema>;
export declare class GroupChatService {
    private ctx;
    private localCli;
    private cliChat;
    private state;
    private save;
    private runs;
    private timer?;
    private saves;
    private seenRecalls;
    constructor(ctx: Context, localCli: LocalCli & {
        refresh?: () => Promise<LocalCliStatus[]>;
    }, cliChat: CliChatController, state: State, save: (state: State) => Promise<void>);
    restore(): Promise<void>;
    private flush;
    private schedule;
    catalog(query?: G.GroupCatalogQuery): Promise<G.SubscribedCatalogView>;
    enableClis(): Promise<G.SubscribedCatalogView>;
    private room;
    private activeRun;
    listRooms(): G.GroupRoomSummaryView[];
    getRoom({ roomId }: G.GroupGetRoomInput): G.GroupRoomView;
    private commit;
    createRoom(input: G.GroupCreateRoomInput): Promise<G.GroupRoomView>;
    updateRoom(input: G.GroupUpdateRoomInput): Promise<G.GroupRoomView>;
    private evict;
    deleteRoom({ roomId }: G.GroupDeleteRoomInput): Promise<{
        deleted: boolean;
    }>;
    clearMessages({ roomId }: G.GroupDeleteRoomInput): Promise<G.GroupRoomView>;
    addMember({ roomId, ...input }: G.GroupAddMemberInput): Promise<G.GroupRoomView>;
    updateMember({ roomId, memberId, model, effort, ...patch }: G.GroupUpdateMemberInput): Promise<G.GroupRoomView>;
    removeMember({ roomId, memberId }: G.GroupRemoveMemberInput): Promise<G.GroupRoomView>;
    recallMessage({ roomId, messageId }: G.GroupRecallMessageInput): Promise<G.GroupRoomView>;
    private abort;
    stop({ roomId, memberId }: G.GroupStopInput): Promise<G.GroupRoomView>;
    private interrupt;
    sendMessage(input: G.GroupSendMessageInput): Promise<G.GroupRoomView>;
    continueDiscussion({ roomId, rounds }: G.GroupContinueInput): G.GroupRoomView;
    summarize({ roomId, memberId, focus }: G.GroupSummarizeInput): Promise<G.GroupRoomView>;
    private launch;
    private execute;
    private turn;
    close(): Promise<void>;
}
export declare class SessivraGroupChatRemote extends TypertRemoteService {
    private service;
    constructor(ctx: Context, service: GroupChatService);
    private owner;
    catalog(raw?: unknown): Promise<G.SubscribedCatalogView>;
    enableClis(): Promise<G.SubscribedCatalogView>;
    listRooms(): G.GroupRoomSummaryView[];
    getRoom(raw: unknown): G.GroupRoomView;
    createRoom(raw: unknown): Promise<G.GroupRoomView>;
    updateRoom(raw: unknown): Promise<G.GroupRoomView>;
    deleteRoom(raw: unknown): Promise<{
        deleted: boolean;
    }>;
    clearMessages(raw: unknown): Promise<G.GroupRoomView>;
    addMember(raw: unknown): Promise<G.GroupRoomView>;
    updateMember(raw: unknown): Promise<G.GroupRoomView>;
    removeMember(raw: unknown): Promise<G.GroupRoomView>;
    sendMessage(raw: unknown): Promise<G.GroupRoomView>;
    continueDiscussion(raw: unknown): G.GroupRoomView;
    summarize(raw: unknown): Promise<G.GroupRoomView>;
    recallMessage(raw: unknown): Promise<G.GroupRoomView>;
    stop(raw: unknown): Promise<G.GroupRoomView>;
}
export declare function installGroupChat(ctx: Context, localCli: LocalCli, cliChat: CliChatController): Promise<GroupChatService>;
export {};
