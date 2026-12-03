<template>
  <section class="flex w-full flex-col gap-4">
    <AdminPageHeader />
    <Alert v-if="error" variant="destructive"><AlertTitle>操作未完成</AlertTitle><AlertDescription>{{ error }}</AlertDescription></Alert>

    <div class="grid min-h-[26rem] gap-4 overflow-hidden lg:h-[calc(100dvh-13rem)] lg:grid-cols-[19rem_minmax(0,1fr)]">
      <aside class="flex min-h-0 flex-col overflow-hidden rounded-lg border">
        <header class="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
          <span class="text-sm font-medium">会话列表<span class="ml-1 text-xs font-normal text-muted-foreground">{{ conversations.length }}</span></span>
          <Button variant="ghost" size="icon" aria-label="刷新" @click="loadConversations"><RefreshCwIcon :class="listLoading ? 'animate-spin' : ''" :size="16" /></Button>
        </header>
        <ul class="nice-scrollbar min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain">
          <li v-for="item in conversations" :key="item.id">
            <button type="button" class="flex w-full cursor-pointer items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-accent/70" :class="selectedId === item.id ? 'bg-accent' : ''" @click="selectConversation(item.id)">
              <Avatar class="mt-0.5 size-8 shrink-0 rounded-full"><AvatarFallback class="rounded-full text-xs">{{ initials(item.userName) }}</AvatarFallback></Avatar>
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="flex min-w-0 items-center gap-1.5">
                  <span class="truncate text-sm font-medium">{{ item.userName }}</span>
                  <span class="ml-auto shrink-0 text-[10px] tabular-nums text-muted-foreground">{{ formatShort(item.lastMessageAt) }}</span>
                  <Badge v-if="item.unreadForAdmin" class="shrink-0 px-1 py-0 text-[10px]" variant="destructive">{{ item.unreadForAdmin > 99 ? "99+" : item.unreadForAdmin }}</Badge>
                </span>
                <span class="truncate text-xs text-muted-foreground">{{ item.lastMessagePreview || "尚无消息" }}</span>
                <span class="flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground">
                  <span class="truncate">{{ item.userEmail }}</span>
                  <span v-if="item.status === 'CLOSED'" class="ml-auto shrink-0 rounded border px-1 text-[10px]">已结束</span>
                </span>
              </span>
            </button>
          </li>
          <li v-if="!conversations.length" class="px-3 py-8 text-center text-sm text-muted-foreground">暂无会话</li>
        </ul>
      </aside>

      <div class="flex min-h-0 flex-col overflow-hidden rounded-lg border">
        <header class="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
          <template v-if="thread">
            <Avatar class="size-7 rounded-full"><AvatarFallback class="rounded-full text-xs">{{ initials(thread.user.name) }}</AvatarFallback></Avatar>
            <span class="text-sm font-medium">{{ thread.user.name }}</span>
            <span class="text-xs text-muted-foreground">{{ thread.user.email }}</span>
            <Badge :variant="thread.conversation.status === 'CLOSED' ? 'outline' : 'secondary'" class="text-[10px]">{{ thread.conversation.status === "CLOSED" ? "已结束" : "进行中" }}</Badge>
          </template>
          <span v-else class="text-sm text-muted-foreground">选择左侧会话查看聊天记录</span>
          <Button v-if="thread" variant="outline" size="sm" class="ml-auto" @click="setStatus(thread.conversation.status === 'CLOSED' ? 'OPEN' : 'CLOSED')">{{ thread.conversation.status === "CLOSED" ? "重新打开" : "结束会话" }}</Button>
        </header>

        <div ref="scrollEl" class="nice-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 py-4">
          <template v-if="thread">
            <div v-for="message in thread.messages" :key="message.id" class="flex max-w-[78%] flex-col gap-1" :class="message.sender === 'AGENT' ? 'self-end items-end' : 'self-start items-start'">
              <div class="whitespace-pre-wrap rounded-lg px-3 py-2 text-sm leading-6" :class="message.sender === 'AGENT' ? 'rounded-tr-sm bg-primary text-primary-foreground' : 'rounded-tl-sm bg-muted'">{{ message.content }}</div>
              <p class="flex items-center gap-1 text-[10px] text-muted-foreground">
                <span>{{ formatTime(message.createdAt) }}</span>
                <span v-if="message.sender === 'AGENT'" class="flex items-center gap-1"><CheckCheckIcon :size="11" :class="isReadByUser(message) ? 'text-emerald-500' : 'opacity-50'" />{{ isReadByUser(message) ? "用户已读" : "用户未读" }}</span>
              </p>
            </div>
            <p v-if="!thread.messages.length" class="text-sm text-muted-foreground">用户还没有发言。</p>
          </template>
          <p v-else class="text-sm text-muted-foreground">从左侧选择一条会话开始查看。</p>
        </div>

        <div class="shrink-0 border-t px-3 py-2">
          <div v-if="emojiOpen" class="mb-2 grid grid-cols-10 gap-1 rounded-md border p-2">
            <button v-for="emoji in emojis" :key="emoji" type="button" class="cursor-pointer rounded p-1 text-base hover:bg-accent" @click="insertEmoji(emoji)">{{ emoji }}</button>
          </div>
          <div class="flex items-end gap-2">
            <Button variant="ghost" size="icon" aria-label="表情" @click="emojiOpen = !emojiOpen"><SmileIcon /></Button>
            <Textarea v-model="draft" rows="2" class="min-h-9 max-h-28 resize-none text-sm" placeholder="以客服身份回复，Enter 发送" @keydown.enter.exact.prevent="send" />
            <Button size="icon" :disabled="sending || !draft.trim() || !thread" aria-label="发送" @click="send"><SendIcon /></Button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { CheckCheckIcon, RefreshCwIcon, SendIcon, SmileIcon } from "@lucide/vue";
import AdminPageHeader from "@/components/admin/AdminPageHeader.vue";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { runTelefunc, userErrorMessage } from "@/lib/telefunc-client";
import { formatDateInTimezone, useSiteTimezone } from "@/lib/site-timezone";
import { onAdminGetSupportThread, onAdminListSupportConversations, onAdminReplySupport, onAdminSetSupportStatus } from "@/server/support/index.telefunc";

type Conversation = Awaited<ReturnType<typeof onAdminListSupportConversations>>[number];
type Thread = Awaited<ReturnType<typeof onAdminGetSupportThread>>;
type Message = Thread["messages"][number];

const emojis = ["😀", "😄", "😊", "🙂", "😉", "😍", "🤩", "😘", "😎", "🤔", "😅", "😢", "😭", "😡", "👍", "👎", "🙏", "👏", "💪", "🎉", "🔥", "❤️", "💔", "⭐", "✅", "❌", "⏰", "💳", "📦", "🔑"];

const conversations = ref<Conversation[]>([]);
const selectedId = ref<number | null>(null);
const thread = ref<Thread | null>(null);
const draft = ref("");
const sending = ref(false);
const listLoading = ref(false);
const emojiOpen = ref(false);
const error = ref<string | null>(null);
const timezone = useSiteTimezone();
const scrollEl = ref<HTMLElement | null>(null);

let listTimer: ReturnType<typeof setInterval> | null = null;
let threadTimer: ReturnType<typeof setInterval> | null = null;
let threadPolling = false;

function initials(name: string) { return (name || "?").trim().slice(0, 2).toUpperCase(); }
function formatTime(value: Date | string | number) { return formatDateInTimezone(value, timezone.value, { hour: "2-digit", minute: "2-digit" }); }
function formatShort(value: Date | string | number | null) {
  if (!value) return "";
  const date = new Date(value);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  return `${date.getMonth() + 1}/${date.getDate()}`;
}
function scrollToBottom() { void nextTick(() => { if (scrollEl.value) scrollEl.value.scrollTop = scrollEl.value.scrollHeight; }); }

const agentMessages = computed(() => (thread.value?.messages ?? []).filter((item) => item.sender === "AGENT"));
function isReadByUser(message: Message) {
  const index = agentMessages.value.findIndex((item) => item.id === message.id);
  if (index < 0) return true;
  return agentMessages.value.length - 1 - index >= (thread.value?.conversation.unreadForUser ?? 0);
}

async function loadConversations() {
  listLoading.value = true;
  try {
    conversations.value = await runTelefunc(() => onAdminListSupportConversations(), { notifyError: false });
    if (!selectedId.value && conversations.value[0]) await selectConversation(conversations.value[0].id);
  } catch (cause) { error.value = userErrorMessage(cause); } finally { listLoading.value = false; }
}

async function loadThread(silent = false) {
  if (!selectedId.value) return;
  try {
    const result = await runTelefunc(() => onAdminGetSupportThread({ conversationId: selectedId.value as number }), { notifyError: !silent });
    const grown = !thread.value || result.messages.length !== thread.value.messages.length;
    thread.value = result;
    if (grown) scrollToBottom();
  } catch (cause) { if (!silent) error.value = userErrorMessage(cause); }
}

async function selectConversation(id: number) { selectedId.value = id; thread.value = null; await loadThread(); }

async function send() {
  const content = draft.value.trim();
  if (!content || !selectedId.value || sending.value) return;
  sending.value = true;
  try {
    await runTelefunc(() => onAdminReplySupport({ conversationId: selectedId.value as number, content }), { notifyError: false });
    draft.value = ""; emojiOpen.value = false;
    await loadThread(true);
    await loadConversations();
  } catch (cause) { error.value = userErrorMessage(cause); } finally { sending.value = false; }
}

async function setStatus(status: "OPEN" | "CLOSED") {
  if (!selectedId.value) return;
  try { await runTelefunc(() => onAdminSetSupportStatus({ conversationId: selectedId.value as number, status }), { successMessage: status === "CLOSED" ? "会话已结束。" : "会话已重新打开。" }); await loadThread(true); await loadConversations(); } catch (cause) { error.value = userErrorMessage(cause); }
}

function insertEmoji(emoji: string) { draft.value += emoji; emojiOpen.value = false; }

onMounted(() => {
  void loadConversations();
  listTimer = setInterval(() => { if (!document.hidden) void loadConversations(); }, 20000);
  threadTimer = setInterval(() => { if (document.hidden || threadPolling) return; threadPolling = true; void loadThread(true).finally(() => { threadPolling = false; }); }, 5000);
});
onBeforeUnmount(() => { if (listTimer) clearInterval(listTimer); if (threadTimer) clearInterval(threadTimer); });
</script>
