import { telefuncAction } from "@/server/telefunc-action";
import { and, asc, desc, eq, gt } from "drizzle-orm";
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
  faq: SupportFaq[];
  isEnabled: boolean;
};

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

async function loadSettings(db: ReturnType<typeof requireAdmin>['db']): Promise<SupportSettings & { id: number }> {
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
    faqJson: "[]",
    isEnabled: true,
    updatedAt: new Date(),
  }).returning();
  return { id: created.id, agentName: created.agentName, avatarUrl: created.avatarUrl, status: created.status, welcomeMessage: created.welcomeMessage, availabilityNote: created.availabilityNote, responseNote: created.responseNote, faq: [], isEnabled: created.isEnabled };
}

function normalizeContent(value: string) {
  const content = (value ?? "").trim();
  if (!content) appError("SUPPORT_MESSAGE_EMPTY");
  if (content.length > 2000) appError("SUPPORT_MESSAGE_TOO_LONG");
  return content;
}

async function ensureConversation(db: ReturnType<typeof requireAdmin>['db'], userId: string) {
  const [existing] = await db.select().from(supportConversation).where(eq(supportConversation.userId, userId));
  if (existing) return existing;
  const now = new Date();
  const [created] = await db.insert(supportConversation).values({ userId, status: "OPEN", createdAt: now, updatedAt: now }).returning();
  return created;
}

/* ---------------- 前台 ---------------- */

async function internalOnGetSupportPanel() {
  const { db, user } = requireUser();
  const settings = await loadSettings(db);
  if (!settings.isEnabled) appError("SUPPORT_DISABLED");
  const conversation = await ensureConversation(db, user.id);
  const messages = await db.select().from(supportMessage).where(eq(supportMessage.conversationId, conversation.id)).orderBy(asc(supportMessage.id));
  const unreadForAdmin = conversation.unreadForAdmin;
  if (conversation.unreadForUser > 0) await db.update(supportConversation).set({ unreadForUser: 0 }).where(eq(supportConversation.id, conversation.id));
  return {
    settings: { agentName: settings.agentName, avatarUrl: settings.avatarUrl, status: settings.status, welcomeMessage: settings.welcomeMessage, availabilityNote: settings.availabilityNote, responseNote: settings.responseNote, faq: settings.faq },
    conversation: { id: conversation.id, status: conversation.status },
    unreadForAdmin,
    messages: messages.map((item) => ({ id: item.id, sender: item.sender, content: item.content, createdAt: item.createdAt })),
  };
}

async function internalOnSendSupportMessage(input: { content: string }) {
  const { db, user } = requireUser();
  const settings = await loadSettings(db);
  if (!settings.isEnabled) appError("SUPPORT_DISABLED");
  const content = normalizeContent(input?.content);
  const conversation = await ensureConversation(db, user.id);
  const [last] = await db.select().from(supportMessage).where(eq(supportMessage.conversationId, conversation.id)).orderBy(desc(supportMessage.id)).limit(1);
  if (last && last.sender === "USER" && Date.now() - new Date(last.createdAt).getTime() < 700) appError("SUPPORT_MESSAGE_TOO_FAST");
  const now = new Date();
  const [created] = await db.insert(supportMessage).values({ conversationId: conversation.id, sender: "USER", content, createdAt: now }).returning();
  await db.update(supportConversation).set({ status: "OPEN", lastMessagePreview: content.slice(0, 120), lastMessageAt: now, unreadForAdmin: conversation.unreadForAdmin + 1, updatedAt: now }).where(eq(supportConversation.id, conversation.id));
  return { id: created.id, sender: "USER", content, createdAt: created.createdAt };
}

async function internalOnPollSupportMessages(input: { afterId?: number }) {
  const { db, user } = requireUser();
  const conversation = await ensureConversation(db, user.id);
  const afterId = Number(input?.afterId ?? 0);
  const messages = await db.select().from(supportMessage)
    .where(afterId > 0 ? and(eq(supportMessage.conversationId, conversation.id), gt(supportMessage.id, afterId)) : eq(supportMessage.conversationId, conversation.id))
    .orderBy(asc(supportMessage.id));
  if (messages.some((item) => item.sender === "AGENT")) await db.update(supportConversation).set({ unreadForUser: 0 }).where(eq(supportConversation.id, conversation.id));
  return {
    messages: messages.map((item) => ({ id: item.id, sender: item.sender, content: item.content, createdAt: item.createdAt })),
    unreadForAdmin: messages.some((item) => item.sender === "USER") ? conversation.unreadForAdmin + messages.filter((item) => item.sender === "USER").length : conversation.unreadForAdmin,
  };
}

async function internalOnCloseSupportConversation() {
  const { db, user } = requireUser();
  const conversation = await ensureConversation(db, user.id);
  await db.update(supportConversation).set({ status: "CLOSED", updatedAt: new Date() }).where(eq(supportConversation.id, conversation.id));
  return { ok: true };
}

/* ---------------- 后台 ---------------- */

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
      unreadForAdmin: supportConversation.unreadForAdmin,
    })
    .from(supportConversation)
    .leftJoin(user, eq(supportConversation.userId, user.id))
    .orderBy(desc(supportConversation.lastMessageAt), desc(supportConversation.id))
    .limit(100);
  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    userName: row.userName ?? "已注销用户",
    userEmail: row.userEmail ?? "-",
    status: row.status,
    lastMessagePreview: row.lastMessagePreview,
    lastMessageAt: row.lastMessageAt,
    unreadForAdmin: row.unreadForAdmin,
  }));
}

async function internalOnAdminGetSupportThread(input: { conversationId: number }) {
  const { db } = requireAdmin();
  const [conversation] = await db.select().from(supportConversation).where(eq(supportConversation.id, Number(input?.conversationId)));
  if (!conversation) appError("SUPPORT_CONVERSATION_NOT_FOUND");
  const messages = await db.select().from(supportMessage).where(eq(supportMessage.conversationId, conversation.id)).orderBy(asc(supportMessage.id));
  const [profile] = await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, conversation.userId));
  if (conversation.unreadForAdmin > 0) await db.update(supportConversation).set({ unreadForAdmin: 0 }).where(eq(supportConversation.id, conversation.id));
  return {
    conversation: { id: conversation.id, status: conversation.status, userId: conversation.userId, unreadForUser: conversation.unreadForUser },
    user: { name: profile?.name ?? "已注销用户", email: profile?.email ?? "-" },
    messages: messages.map((item) => ({ id: item.id, sender: item.sender, content: item.content, createdAt: item.createdAt })),
  };
}

async function internalOnAdminReplySupport(input: { conversationId: number; content: string }) {
  const { db } = requireAdmin();
  const content = normalizeContent(input?.content);
  const [conversation] = await db.select().from(supportConversation).where(eq(supportConversation.id, Number(input?.conversationId)));
  if (!conversation) appError("SUPPORT_CONVERSATION_NOT_FOUND");
  const now = new Date();
  const [created] = await db.insert(supportMessage).values({ conversationId: conversation.id, sender: "AGENT", content, createdAt: now }).returning();
  await db.update(supportConversation).set({ status: "OPEN", lastMessagePreview: content.slice(0, 120), lastMessageAt: now, unreadForUser: conversation.unreadForUser + 1, updatedAt: now }).where(eq(supportConversation.id, conversation.id));
  return { id: created.id, sender: "AGENT", content, createdAt: created.createdAt };
}

async function internalOnAdminSetSupportStatus(input: { conversationId: number; status: "OPEN" | "CLOSED" }) {
  const { db } = requireAdmin();
  await db.update(supportConversation).set({ status: input.status === "CLOSED" ? "CLOSED" : "OPEN", updatedAt: new Date() }).where(eq(supportConversation.id, Number(input?.conversationId)));
  return { ok: true };
}

async function internalOnGetSupportSettings() {
  const { db } = requireAdmin();
  const settings = await loadSettings(db);
  return settings;
}

async function internalOnSaveSupportSettings(input: { agentName: string; avatarUrl?: string | null; status: "ONLINE" | "BUSY" | "OFFLINE"; welcomeMessage: string; availabilityNote?: string; responseNote?: string; isEnabled: boolean; faq: SupportFaq[] }) {
  const { db } = requireAdmin();
  const agentName = (input?.agentName ?? "").trim().slice(0, 40) || "在线客服";
  const welcomeMessage = (input?.welcomeMessage ?? "").trim().slice(0, 500) || "你好，欢迎咨询。请描述你的问题，我们会尽快回复。";
  const availabilityNote = (input?.availabilityNote ?? "").trim().slice(0, 100) || "每日 10:00–22:00 在线";
  const responseNote = (input?.responseNote ?? "").trim().slice(0, 60) || "通常 5 分钟内回复";
  const status = input?.status === "BUSY" || input?.status === "OFFLINE" ? input.status : "ONLINE";
  const faq = (input?.faq ?? []).slice(0, 50).map((item) => ({ id: String(item.id || Math.random().toString(36).slice(2, 10)), question: String(item.question ?? "").trim().slice(0, 200), answer: String(item.answer ?? "").trim().slice(0, 2000) })).filter((item) => item.question && item.answer);
  const avatarUrl = (input?.avatarUrl ?? "").trim() || null;
  await loadSettings(db);
  await db.update(supportConfig).set({ agentName, avatarUrl, status, welcomeMessage, availabilityNote, responseNote, faqJson: JSON.stringify(faq), isEnabled: Boolean(input?.isEnabled), updatedAt: new Date() }).where(eq(supportConfig.id, 1));
  return { ok: true };
}

export const onGetSupportPanel = telefuncAction(internalOnGetSupportPanel);
export const onSendSupportMessage = telefuncAction(internalOnSendSupportMessage);
export const onPollSupportMessages = telefuncAction(internalOnPollSupportMessages);
export const onCloseSupportConversation = telefuncAction(internalOnCloseSupportConversation);
export const onAdminListSupportConversations = telefuncAction(internalOnAdminListSupportConversations);
export const onAdminGetSupportThread = telefuncAction(internalOnAdminGetSupportThread);
export const onAdminReplySupport = telefuncAction(internalOnAdminReplySupport);
export const onAdminSetSupportStatus = telefuncAction(internalOnAdminSetSupportStatus);
export const onGetSupportSettings = telefuncAction(internalOnGetSupportSettings);
export const onSaveSupportSettings = telefuncAction(internalOnSaveSupportSettings);
