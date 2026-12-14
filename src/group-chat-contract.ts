import { z } from 'zod';
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol';

export const GROUP_MAX_ROOMS = 40;
export const GROUP_MAX_MEMBERS = 16;
export const GROUP_MAX_MESSAGES = 400;
export const GROUP_NAME_MAX = 80;
export const GROUP_ANNOUNCEMENT_MAX = 4000;
export const GROUP_PERSONA_MAX = 1200;
export const GROUP_MESSAGE_MAX = 24000;
export const GROUP_FREE_ROUNDS_MAX = 3;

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

export const groupAvatarToneSchema = z.enum(['blue', 'violet', 'emerald', 'amber', 'rose', 'cyan']);
export type GroupAvatarTone = z.infer<typeof groupAvatarToneSchema>;

const id = z.string().min(1).max(160);
const roomName = z.string().trim().min(1).max(GROUP_NAME_MAX);
const nickname = z.string().trim().min(1).max(60);
const roleTitle = z.string().trim().max(60);
const persona = z.string().max(GROUP_PERSONA_MAX);
const backend = z.enum(['cli', 'host-llm']);
const provider = z.string().min(1).max(120);
const model = z.string().max(160);
const effort = z.string().max(40);
const trigger = z.enum(['all-active', 'mentioned-only']);
const rounds = z.number().int().min(0).max(GROUP_FREE_ROUNDS_MAX);
const workspaceCwd = z.string().max(500).nullable();

export const groupDispatchPolicySchema = z.object({
  defaultTrigger: trigger.default('all-active'),
  freeDiscussionRounds: rounds.default(1),
  workspaceCwd: workspaceCwd.default(null),
}).strict();
export type GroupDispatchPolicy = z.infer<typeof groupDispatchPolicySchema>;

export const groupMemberSchema = z.object({
  id,
  nickname,
  roleTitle: roleTitle.default(''),
  persona: persona.default(''),
  backend,
  provider,
  model: model.optional(),
  effort: effort.optional(),
  muted: z.boolean().default(false),
  allowWorkspaceWrite: z.boolean().default(false),
  avatarTone: groupAvatarToneSchema.default('blue'),
  joinedAt: z.number().int(),
}).strict();
export type GroupMember = z.infer<typeof groupMemberSchema>;

export const groupMessageSchema = z.object({
  id,
  seq: z.number().int().positive(),
  senderKind: z.enum(['owner', 'member', 'system']),
  senderId: id,
  senderName: z.string().min(1).max(80),
  senderRoleTitle: z.string().max(60).optional(),
  providerBadge: z.string().max(160).optional(),
  content: z.string().max(64000),
  reasoning: z.string().max(64000).optional(),
  mentions: z.array(id).max(20).default([]),
  replyToMessageId: z.string().max(160).optional(),
  roundKind: z.enum(['direct', 'discussion', 'summary']).optional(),
  roundNumber: rounds.optional(),
  writeAuthorized: z.boolean().optional(),
  changedFiles: z.array(z.string().max(500)).max(64).optional(),
  status: z.enum(['streaming', 'completed', 'stopped', 'failed', 'recalled']),
  error: z.string().max(2000).optional(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
}).strict();
export type GroupMessage = z.infer<typeof groupMessageSchema>;

export function groupMessagePreview(msg: Pick<GroupMessage, 'status' | 'content' | 'reasoning'>): string {
  if (msg.status === 'recalled') return '消息已撤回';
  if (msg.content.trim()) {
    const preview = msg.content
      .replace(/```[^\n]*/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$|[，。！？、,.;:])/g, '$1$2')
      .replace(/^\s*(?:#{1,6}\s+|>\s?|[-*]\s+|\d+\.\s+)/gm, '')
      .replace(/\s+/g, ' ').trim().slice(0, 120);
    return preview || msg.content.replace(/\s+/g, ' ').trim().slice(0, 120);
  }
  if (msg.status === 'streaming') return msg.reasoning ? '思考中…' : '正在输入…';
  if (msg.status === 'failed') return '发言失败';
  if (msg.status === 'stopped') return '已停止';
  return '…';
}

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
  lastMessagePreview?: { senderName: string; text: string; updatedAt: number };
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

export const groupCatalogQuery = z.object({ refresh: z.boolean().optional() }).strict();

export const groupGetRoomInput = z.object({ roomId: id }).strict();

export const groupInitialMemberSchema = z.object({
  nickname,
  roleTitle: roleTitle.optional(),
  persona: persona.optional(),
  backend,
  provider,
  model: model.optional(),
  effort: effort.optional(),
  allowWorkspaceWrite: z.boolean().optional(),
  avatarTone: groupAvatarToneSchema.optional(),
}).strict();

export const groupDispatchPolicyPatchSchema = z.object({
  defaultTrigger: trigger.optional(),
  freeDiscussionRounds: rounds.optional(),
  workspaceCwd: workspaceCwd.optional(),
}).strict();

export const groupCreateRoomInput = z.object({
  name: roomName,
  announcement: z.string().max(GROUP_ANNOUNCEMENT_MAX).optional(),
  policy: groupDispatchPolicyPatchSchema.optional(),
  quickBootstrap: z.boolean().optional(),
  initialMembers: z.array(groupInitialMemberSchema).max(GROUP_MAX_MEMBERS).optional(),
}).strict();

export const groupUpdateRoomInput = z.object({
  roomId: id,
  name: roomName.optional(),
  announcement: z.string().max(GROUP_ANNOUNCEMENT_MAX).optional(),
  pinned: z.boolean().optional(),
  policy: groupDispatchPolicyPatchSchema.optional(),
}).strict();

export const groupDeleteRoomInput = z.object({ roomId: id }).strict();

export const groupAddMemberInput = groupInitialMemberSchema.extend({ roomId: id }).strict();

export const groupUpdateMemberInput = z.object({
  roomId: id,
  memberId: id,
  nickname: nickname.optional(),
  roleTitle: roleTitle.optional(),
  persona: persona.optional(),
  model: model.nullable().optional(),
  effort: effort.nullable().optional(),
  muted: z.boolean().optional(),
  allowWorkspaceWrite: z.boolean().optional(),
  avatarTone: groupAvatarToneSchema.optional(),
}).strict();

export const groupRemoveMemberInput = z.object({ roomId: id, memberId: id }).strict();

export const groupSendMessageInput = z.object({
  roomId: id,
  content: z.string().trim().min(1).max(GROUP_MESSAGE_MAX),
  replyToMessageId: z.string().max(160).optional(),
  authorizeWrite: z.boolean().optional(),
}).strict();

export const groupContinueInput = z.object({
  roomId: id,
  rounds: z.number().int().min(1).max(GROUP_FREE_ROUNDS_MAX).optional(),
}).strict();

export const groupSummarizeInput = z.object({
  roomId: id,
  memberId: id,
  focus: z.string().trim().max(1000).optional(),
}).strict();

export const groupRecallMessageInput = z.object({ roomId: id, messageId: id }).strict();

export const groupStopInput = z.object({ roomId: id, memberId: id.optional() }).strict();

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

const mentionPrefix = /[\s(\[{【「"'，。！？、,;:]/;
const mentionSuffix = /[\s)\]}】」"'，。！？、,;:]/;

export function parseGroupMentions(
  text: string,
  members: readonly Pick<GroupMember, 'id' | 'nickname'>[],
): { mentionAll: boolean; memberIds: string[] } {
  const candidates = members
    .filter(member => member.nickname.length > 0)
    .sort((a, b) => b.nickname.length - a.nickname.length);
  const memberIds = new Set<string>();
  let mentionAll = false;

  for (let at = text.indexOf('@'); at !== -1; at = text.indexOf('@', at + 1)) {
    if (at > 0 && !mentionPrefix.test(text[at - 1])) continue;
    const start = at + 1;
    const matches = (token: string) => {
      const end = start + token.length;
      return (end === text.length || mentionSuffix.test(text[end])) &&
        text.slice(start, end).toLowerCase() === token.toLowerCase();
    };

    const broadcast = ['全体成员', '全体', 'all'].find(matches);
    if (broadcast) {
      mentionAll = true;
      at += broadcast.length;
      continue;
    }

    for (const member of candidates) {
      const token = text[start] === '[' ? `[${member.nickname}]` : member.nickname;
      if (!matches(token)) continue;
      memberIds.add(member.id);
      at += token.length;
      break;
    }
  }

  return { mentionAll, memberIds: [...memberIds] };
}

export interface GroupChatRemoteApi {
  catalog(query: GroupCatalogQuery): Promise<RemoteResult<SubscribedCatalogView>>;
  enableClis(): Promise<RemoteResult<SubscribedCatalogView>>;
  listRooms(): Promise<RemoteResult<GroupRoomSummaryView[]>>;
  getRoom(input: GroupGetRoomInput): Promise<RemoteResult<GroupRoomView>>;
  createRoom(input: GroupCreateRoomInput): Promise<RemoteResult<GroupRoomView>>;
  updateRoom(input: GroupUpdateRoomInput): Promise<RemoteResult<GroupRoomView>>;
  deleteRoom(input: GroupDeleteRoomInput): Promise<RemoteResult<{ deleted: boolean }>>;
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
