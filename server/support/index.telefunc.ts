import { telefuncAction } from "@/server/telefunc-action";
import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import { appError } from "@/lib/app-error";
import { requireAdmin, requireUser } from "@/server/telefunc-context";
import { supportConfig, supportConversation, supportMessage, user } from "@/database/drizzle/schema";

export type SupportFaq = { id: string; question: string; answer: string };
export type SupportSettings = {
  agentName: string;
  avatarUrl: string | null;
  status: "ONLINE" | "BUSY" | "OFFLINE";
  welcomeMessage: string;
  availabilityNote: string;
  responseNote: string;
  autoCloseMinutes: number;
  faq: SupportFaq[];
  isEnabled: boolean;
};

const USER_MESSAGE_WINDOW = 100;
const ADMIN_MESSAGE_WINDOW = 200;
const ADMIN_USER_WINDOW = 300;

function parseFaq(json: string): SupportFaq[] {
  try {
    const value: unknown = JSON.parse(json);
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item))
      .map((item) => ({
        id: typeof item.id === "string" && item.id ? item.id : Math.random().toString(36).slice(2, 10),
        question: typeof item.question === "string" ? item.question : "",
        answer: typeof item.answer === "string" ? item.answer : "",
      }))
      .filter((item) => item.question.trim() && item.answer.trim())
      .slice(0, 50);
  } catch {
    return [];
  }
}

type Db = ReturnType<typeof requireAdmin>["db"];

async function loadSettings(db: Db): Promise<SupportSettings & { id: number }> {
  const [record] = await db.select().from(supportConfig).where(eq(supportConfig.id, 1));
  if (record) {
    return {
      id: record.id,
      agentName: record.agentName,
      avatarUrl: record.avatarUrl,
      status: record.status,
      welcomeMessage: record.welcomeMessage,
      availabilityNote: record.availabilityNote,
      responseNote: record.responseNote,
      autoCloseMinutes: record.autoCloseMinutes,
      faq: parseFaq(record.faqJson),
      isEnabled: record.isEnabled,
    };
  }
  const [created] = await db.insert(supportConfig).values({
    id: 1,
    agentName: "在线客服",
    avatarUrl: null,
    status: "ONLINE",
    welcomeMessage: "你好，欢迎咨询。请描述你的问题，我们会尽快回复。",
    availabilityNote: "每日 10:00–22:00 在线",
    responseNote: "通常 5 分钟内回复",
    autoCloseMinutes: 120,
    faqJson: "[]",
    isEnabled: true,
    updatedAt: new Date(),
  }).returning();
  return { id: created.id, agentName: created.agentName, avatarUrl: created.avatarUrl, status: created.status, welcomeMessage: created.welcomeMessage, availabilityNote: created.availabilityNote, responseNote: created.responseNote, autoCloseMinutes: created.autoCloseMinutes, faq: [], isEnabled: created.isEnabled };
}

function normalizeContent(value: string) {
  const content = (value ?? "").trim();
  if (!content) appError("SUPPORT_MESSAGE_EMPTY");
  if (content.length > 2000) appError("SUPPORT_MESSAGE_TOO_LONG");
  return content;
}

async function createConversation(db: Db, userId: string) {
  const now = new Date();
  const [created] = await db.insert(supportConversation).values({ userId, status: "OPEN", createdAt: now, updatedAt: now }).returning();
  return created;
}

async function getLatestConversation(db: Db, userId: string) {
  const [row] = await db
    .select()
    .from(supportConversation)
    .where(eq(supportConversation.userId, userId))
    .orderBy(desc(supportConversation.createdAt), desc(supportConversation.id))
    .limit(1);
  return row;
}

/** 取用户当前会话：无会话则新建；开启自动结束且超时则关单并标记 timedOut。
 * 客服面板打开期间前端会轮询并携带 touch，心跳会刷新 updatedAt，
 * 因此超时只从「面板关闭后」开始计算，不按最后一条消息时间算。 */
async function resolveConversation(db: Db, userId: string, autoCloseMinutes: number, options: { touch?: boolean } = {}) {
  const latest = await getLatestConversation(db, userId);
  if (!latest) return { conversation: await createConversation(db, userId), timedOut: false };
  const now = Date.now();
  if (options.touch && latest.status === "OPEN" && now - new Date(latest.updatedAt).getTime() > 60_000) {
    const touchedAt = new Date(now);
    await db.update(supportConversation).set({ updatedAt: touchedAt }).where(eq(supportConversation.id, latest.id));
    latest.updatedAt = touchedAt;
  }
  if (latest.status === "OPEN" && autoCloseMinutes > 0) {
    const lastActivity = Math.max(new Date(latest.lastMessageAt ?? latest.createdAt).getTime(), new Date(latest.updatedAt).getTime(), new Date(latest.createdAt).getTime());
    if (now - lastActivity > autoCloseMinutes * 60_000) {
      await db.update(supportConversation).set({ status: "CLOSED", updatedAt: new Date(now) }).where(eq(supportConversation.id, latest.id));
      return { conversation: { ...latest, status: "CLOSED" as const }, timedOut: true };
    }
  }
  return { conversation: latest, timedOut: false };
}

async function loadMessages(db: Db, conversationId: number, window: number) {
  const rows = await db
    .select()
    .from(supportMessage)
    .where(eq(supportMessage.conversationId, conversationId))
    .orderBy(desc(supportMessage.id))
    .limit(window + 1);
  const hasMore = rows.length > window;
  const page = (hasMore ? rows.slice(0, window) : rows).reverse();
  return { hasMore, list: page.map((item) => ({ id: item.id, sender: item.sender, content: item.content, createdAt: item.createdAt, conversationId: item.conversationId })) };
}

function publicSettings(settings: SupportSettings) {
  return {
    agentName: settings.agentName,
    avatarUrl: settings.avatarUrl,
    status: settings.status,
    welcomeMessage: settings.welcomeMessage,
    availabilityNote: settings.availabilityNote,
    responseNote: settings.responseNote,
    faq: settings.faq,
  };
}

/* ---------------- 前台 ---------------- */

async function internalOnGetSupportPanel() {
  const { db, user } = requireUser();
  const settings = await loadSettings(db);
  if (!settings.isEnabled) appError("SUPPORT_DISABLED");
  const { conversation } = await resolveConversation(db, user.id, settings.autoCloseMinutes);
  const { list, hasMore } = await loadMessages(db, conversation.id, USER_MESSAGE_WINDOW);
  const unreadForAdmin = conversation.unreadForAdmin;
  if (conversation.unreadForUser > 0) await db.update(supportConversation).set({ unreadForUser: 0 }).where(eq(supportConversation.id, conversation.id));
  return {
    settings: publicSettings(settings),
    conversation: { id: conversation.id, status: conversation.status, createdAt: conversation.createdAt },
    unreadForAdmin,
    messages: list,
    hasMore,
  };
}

async function internalOnStartSupportConversation() {
  const { db, user } = requireUser();
  const settings = await loadSettings(db);
  if (!settings.isEnabled) appError("SUPPORT_DISABLED");
  const latest = await getLatestConversation(db, user.id);
  if (latest && latest.status === "OPEN") {
    const lastActivity = latest.lastMessageAt ?? latest.createdAt;
    const idle = settings.autoCloseMinutes > 0 && Date.now() - new Date(lastActivity).getTime() > settings.autoCloseMinutes * 60_000;
    if (!idle) return internalOnGetSupportPanel();
  }
  await createConversation(db, user.id);
  return internalOnGetSupportPanel();
}

/** 用户主动结束当前会话 */
async function internalOnCloseSupportConversation() {
  const { db, user } = requireUser();
  const { conversation } = await resolveConversation(db, user.id, 0);
  if (conversation.status === "OPEN") {
    await db.update(supportConversation).set({ status: "CLOSED", updatedAt: new Date() }).where(eq(supportConversation.id, conversation.id));
  }
  return { status: "CLOSED" as const };
}

async function internalOnSendSupportMessage(input: { content: string }) {
  const { db, user } = requireUser();
  const settings = await loadSettings(db);
  if (!settings.isEnabled) appError("SUPPORT_DISABLED");
  const content = normalizeContent(input?.content);
  const { conversation } = await resolveConversation(db, user.id, settings.autoCloseMinutes);
  if (conversation.status !== "OPEN") appError("SUPPORT_CONVERSATION_CLOSED");
  const [last] = await db.select().from(supportMessage).where(eq(supportMessage.conversationId, conversation.id)).orderBy(desc(supportMessage.id)).limit(1);
  if (last && last.sender === "USER" && Date.now() - new Date(last.createdAt).getTime() < 700) appError("SUPPORT_MESSAGE_TOO_FAST");
  const now = new Date();
  const [created] = await db.insert(supportMessage).values({ conversationId: conversation.id, sender: "USER", content, createdAt: now }).returning();
  await db.update(supportConversation).set({ status: "OPEN", lastMessagePreview: content.slice(0, 120), lastMessageAt: now, unreadForAdmin: conversation.unreadForAdmin + 1, updatedAt: now }).where(eq(supportConversation.id, conversation.id));
  return { id: created.id, sender: "USER", content, createdAt: created.createdAt };
}

async function internalOnPollSupportMessages(input: { afterId?: number }) {
  const { db, user } = requireUser();
  const settings = await loadSettings(db);
  const { conversation } = await resolveConversation(db, user.id, settings.autoCloseMinutes, { touch: true });
  if (conversation.status !== "OPEN") return { status: conversation.status, messages: [], unreadForAdmin: conversation.unreadForAdmin };
  const afterId = Number(input?.afterId ?? 0);
  const messages = await db.select().from(supportMessage)
    .where(afterId > 0 ? and(eq(supportMessage.conversationId, conversation.id), gt(supportMessage.id, afterId)) : eq(supportMessage.conversationId, conversation.id))
    .orderBy(asc(supportMessage.id));
  if (messages.some((item) => item.sender === "AGENT")) await db.update(supportConversation).set({ unreadForUser: 0 }).where(eq(supportConversation.id, conversation.id));
  return {
    status: "OPEN" as const,
    messages: messages.map((item) => ({ id: item.id, sender: item.sender, content: item.content, createdAt: item.createdAt })),
    unreadForAdmin: messages.some((item) => item.sender === "USER") ? conversation.unreadForAdmin + messages.filter((item) => item.sender === "USER").length : conversation.unreadForAdmin,
  };
}

/* ---------------- 后台 ---------------- */

/** 会话列表按「用户」聚合：同一用户的多轮会话只占一行，置顶优先、按最后消息时间倒序 */
async function internalOnAdminListSupportConversations() {
  const { db } = requireAdmin();
  const rows = await db
    .select({
      id: supportConversation.id,
      userId: supportConversation.userId,
      userName: user.name,
      userEmail: user.email,
      status: supportConversation.status,
      lastMessagePreview: supportConversation.lastMessagePreview,
      lastMessageAt: supportConversation.lastMessageAt,
      createdAt: supportConversation.createdAt,
      unreadForAdmin: supportConversation.unreadForAdmin,
      pinned: supportConversation.pinned,
    })
    .from(supportConversation)
    .leftJoin(user, eq(supportConversation.userId, user.id))
    .orderBy(desc(supportConversation.createdAt), desc(supportConversation.id))
    .limit(500);

  type Row = (typeof rows)[number];
  const grouped = new Map<string, Row[]>();
  for (const row of rows) {
    const list = grouped.get(row.userId);
    if (list) list.push(row);
    else grouped.set(row.userId, [row]);
  }
  const result = [...grouped.values()].map((items) => {
    const latest = items[0];
    const pinned = items.some((item) => item.pinned === 1);
    const lastMessageAt = items.reduce<number | null>((max, item) => {
      const value = item.lastMessageAt ? new Date(item.lastMessageAt).getTime() : null;
      if (value === null) return max;
      return max === null || value > max ? value : max;
    }, null);
    const preview = items.find((item) => item.lastMessagePreview)?.lastMessagePreview ?? null;
    return {
      userId: latest.userId,
      userName: latest.userName ?? "已注销用户",
      userEmail: latest.userEmail ?? "-",
      conversationId: latest.id,
      conversationIds: items.map((item) => item.id),
      conversationCount: items.length,
      status: latest.status,
      lastMessagePreview: preview,
      lastMessageAt: lastMessageAt === null ? null : new Date(lastMessageAt),
      createdAt: latest.createdAt,
      unreadForAdmin: items.reduce((sum, item) => sum + item.unreadForAdmin, 0),
      pinned,
    };
  });
  return result.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const at = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : new Date(a.createdAt).getTime();
    const bt = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : new Date(b.createdAt).getTime();
    return bt - at;
  });
}

/** 取某个用户跨全部会话的聊天记录（按时间合并，带会话分隔信息） */
async function internalOnAdminGetSupportUserThread(input: { userId: string }) {
  const { db } = requireAdmin();
  const userId = String(input?.userId ?? "").trim();
  if (!userId) appError("SUPPORT_CONVERSATION_NOT_FOUND");
  const conversations = await db
    .select()
    .from(supportConversation)
    .where(eq(supportConversation.userId, userId))
    .orderBy(asc(supportConversation.createdAt), asc(supportConversation.id));
  if (!conversations.length) appError("SUPPORT_CONVERSATION_NOT_FOUND");

  const perConversation = Math.max(20, Math.floor(ADMIN_USER_WINDOW / conversations.length));
  const messages: { id: number; sender: "USER" | "AGENT" | "SYSTEM"; content: string; createdAt: Date; conversationId: number }[] = [];
  for (const conversation of conversations) {
    const { list } = await loadMessages(db, conversation.id, perConversation);
    for (const item of list) messages.push({ id: item.id, sender: item.sender as "USER" | "AGENT" | "SYSTEM", content: item.content, createdAt: new Date(item.createdAt), conversationId: conversation.id });
  }
  messages.sort((a, b) => a.id - b.id);

  const [profile] = await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, userId));
  for (const conversation of conversations) {
    if (conversation.unreadForAdmin > 0) await db.update(supportConversation).set({ unreadForAdmin: 0 }).where(eq(supportConversation.id, conversation.id));
  }

  const latest = conversations[conversations.length - 1];
  return {
    user: { id: userId, name: profile?.name ?? "已注销用户", email: profile?.email ?? "-" },
    conversations: conversations.map((item) => ({ id: item.id, status: item.status, createdAt: item.createdAt, pinned: item.pinned })),
    conversationUnread: Object.fromEntries(conversations.map((item) => [item.id, item.unreadForUser])),
    latestConversationId: latest.id,
    latestStatus: latest.status,
    messages,
    hasMore: messages.length >= ADMIN_USER_WINDOW,
  };
}

async function internalOnAdminReplySupport(input: { userId: string; content: string }) {
  const { db } = requireAdmin();
  const content = normalizeContent(input?.content);
  const userId = String(input?.userId ?? "").trim();
  const [conversation] = await db
    .select()
    .from(supportConversation)
    .where(eq(supportConversation.userId, userId))
    .orderBy(desc(supportConversation.createdAt), desc(supportConversation.id))
    .limit(1);
  if (!conversation) appError("SUPPORT_CONVERSATION_NOT_FOUND");
  const now = new Date();
  const [created] = await db.insert(supportMessage).values({ conversationId: conversation.id, sender: "AGENT", content, createdAt: now }).returning();
  await db.update(supportConversation).set({ status: "OPEN", lastMessagePreview: content.slice(0, 120), lastMessageAt: now, unreadForUser: conversation.unreadForUser + 1, updatedAt: now }).where(eq(supportConversation.id, conversation.id));
  return { id: created.id, sender: "AGENT", content, createdAt: created.createdAt, conversationId: conversation.id };
}

async function internalOnAdminSetSupportStatus(input: { userId: string; status: "OPEN" | "CLOSED" }) {
  const { db } = requireAdmin();
  const userId = String(input?.userId ?? "").trim();
  const [conversation] = await db
    .select()
    .from(supportConversation)
    .where(eq(supportConversation.userId, userId))
    .orderBy(desc(supportConversation.createdAt), desc(supportConversation.id))
    .limit(1);
  if (!conversation) appError("SUPPORT_CONVERSATION_NOT_FOUND");
  await db.update(supportConversation).set({ status: input.status === "CLOSED" ? "CLOSED" : "OPEN", updatedAt: new Date() }).where(eq(supportConversation.id, conversation.id));
  return { ok: true };
}

/** 置顶 / 取消置顶（置顶标记落在该用户最新会话上，列表按用户聚合显示） */
async function internalOnAdminSetSupportPinned(input: { userId: string; pinned: boolean }) {
  const { db } = requireAdmin();
  const userId = String(input?.userId ?? "").trim();
  const rows = await db.select({ id: supportConversation.id }).from(supportConversation).where(eq(supportConversation.userId, userId));
  if (!rows.length) appError("SUPPORT_CONVERSATION_NOT_FOUND");
  await db.update(supportConversation).set({ pinned: input?.pinned ? 1 : 0 }).where(eq(supportConversation.userId, userId));
  return { ok: true };
}

/** 标记已读 / 标记未读（列表红点与未读数） */
async function internalOnAdminSetSupportUnread(input: { userId: string; unread: boolean }) {
  const { db } = requireAdmin();
  const userId = String(input?.userId ?? "").trim();
  const rows = await db.select({ id: supportConversation.id }).from(supportConversation).where(eq(supportConversation.userId, userId));
  if (!rows.length) appError("SUPPORT_CONVERSATION_NOT_FOUND");
  await db.update(supportConversation).set({ unreadForAdmin: input?.unread ? 1 : 0 }).where(eq(supportConversation.userId, userId));
  return { ok: true };
}

/** 删除该用户的全部会话与聊天记录 */
async function internalOnAdminDeleteSupportUserThread(input: { userId: string }) {
  const { db } = requireAdmin();
  const userId = String(input?.userId ?? "").trim();
  const rows = await db.select({ id: supportConversation.id }).from(supportConversation).where(eq(supportConversation.userId, userId));
  if (!rows.length) return { deleted: 0 };
  const ids = rows.map((row) => row.id);
  await db.delete(supportMessage).where(inArray(supportMessage.conversationId, ids));
  await db.delete(supportConversation).where(eq(supportConversation.userId, userId));
  return { deleted: ids.length };
}

async function refreshConversationMeta(db: Db, conversationId: number) {
  const [last] = await db.select().from(supportMessage).where(eq(supportMessage.conversationId, conversationId)).orderBy(desc(supportMessage.id)).limit(1);
  await db.update(supportConversation).set({
    lastMessagePreview: last?.content.slice(0, 120) ?? null,
    lastMessageAt: last?.createdAt ?? null,
    unreadForAdmin: 0,
    unreadForUser: 0,
    updatedAt: new Date(),
  }).where(eq(supportConversation.id, conversationId));
}

async function internalOnAdminDeleteSupportMessages(input: { messageIds: number[] }) {
  const { db } = requireAdmin();
  const ids = (input?.messageIds ?? []).map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0).slice(0, 500);
  if (!ids.length) return { deleted: 0 };
  const rows = await db.select({ conversationId: supportMessage.conversationId }).from(supportMessage).where(inArray(supportMessage.id, ids));
  await db.delete(supportMessage).where(inArray(supportMessage.id, ids));
  for (const conversationId of new Set(rows.map((row) => row.conversationId))) await refreshConversationMeta(db, conversationId);
  return { deleted: ids.length };
}

async function internalOnAdminClearSupportConversation(input: { conversationId: number }) {
  const { db } = requireAdmin();
  const conversationId = Number(input?.conversationId);
  if (!conversationId) appError("SUPPORT_CONVERSATION_NOT_FOUND");
  await db.delete(supportMessage).where(eq(supportMessage.conversationId, conversationId));
  await refreshConversationMeta(db, conversationId);
  return { ok: true };
}

async function internalOnAdminClearAllSupportMessages() {
  const { db } = requireAdmin();
  await db.delete(supportMessage);
  await db.update(supportConversation).set({ lastMessagePreview: null, lastMessageAt: null, unreadForAdmin: 0, unreadForUser: 0, updatedAt: new Date() });
  return { ok: true };
}

async function internalOnGetSupportSettings() {
  const { db } = requireAdmin();
  return loadSettings(db);
}

async function internalOnSaveSupportSettings(input: { agentName: string; avatarUrl?: string | null; status: "ONLINE" | "BUSY" | "OFFLINE"; welcomeMessage: string; availabilityNote?: string; responseNote?: string; autoCloseMinutes?: number; isEnabled: boolean; faq: SupportFaq[] }) {
  const { db } = requireAdmin();
  const agentName = (input?.agentName ?? "").trim().slice(0, 40) || "在线客服";
  const welcomeMessage = (input?.welcomeMessage ?? "").trim().slice(0, 500) || "你好，欢迎咨询。请描述你的问题，我们会尽快回复。";
  const availabilityNote = (input?.availabilityNote ?? "").trim().slice(0, 100) || "每日 10:00–22:00 在线";
  const responseNote = (input?.responseNote ?? "").trim().slice(0, 60) || "通常 5 分钟内回复";
  const autoCloseMinutes = Math.min(1440, Math.max(0, Math.trunc(Number(input?.autoCloseMinutes ?? 120))));
  const status = input?.status === "BUSY" || input?.status === "OFFLINE" ? input.status : "ONLINE";
  const faq = (input?.faq ?? []).slice(0, 50).map((item) => ({ id: String(item.id || Math.random().toString(36).slice(2, 10)), question: String(item.question ?? "").trim().slice(0, 200), answer: String(item.answer ?? "").trim().slice(0, 2000) })).filter((item) => item.question && item.answer);
  const avatarUrl = (input?.avatarUrl ?? "").trim() || null;
  await loadSettings(db);
  await db.update(supportConfig).set({ agentName, avatarUrl, status, welcomeMessage, availabilityNote, responseNote, autoCloseMinutes, faqJson: JSON.stringify(faq), isEnabled: Boolean(input?.isEnabled), updatedAt: new Date() }).where(eq(supportConfig.id, 1));
  return { ok: true };
}

export const onGetSupportPanel = telefuncAction(internalOnGetSupportPanel);
export const onStartSupportConversation = telefuncAction(internalOnStartSupportConversation);
export const onCloseSupportConversation = telefuncAction(internalOnCloseSupportConversation);
export const onSendSupportMessage = telefuncAction(internalOnSendSupportMessage);
export const onPollSupportMessages = telefuncAction(internalOnPollSupportMessages);
export const onAdminListSupportConversations = telefuncAction(internalOnAdminListSupportConversations);
export const onAdminGetSupportUserThread = telefuncAction(internalOnAdminGetSupportUserThread);
export const onAdminReplySupport = telefuncAction(internalOnAdminReplySupport);
export const onAdminSetSupportStatus = telefuncAction(internalOnAdminSetSupportStatus);
export const onAdminSetSupportPinned = telefuncAction(internalOnAdminSetSupportPinned);
export const onAdminSetSupportUnread = telefuncAction(internalOnAdminSetSupportUnread);
export const onAdminDeleteSupportUserThread = telefuncAction(internalOnAdminDeleteSupportUserThread);
export const onAdminDeleteSupportMessages = telefuncAction(internalOnAdminDeleteSupportMessages);
export const onAdminClearSupportConversation = telefuncAction(internalOnAdminClearSupportConversation);
export const onAdminClearAllSupportMessages = telefuncAction(internalOnAdminClearAllSupportMessages);
export const onGetSupportSettings = telefuncAction(internalOnGetSupportSettings);
export const onSaveSupportSettings = telefuncAction(internalOnSaveSupportSettings);
