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
              <span class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-border bg-primary/10 text-xs font-medium text-primary">{{ initials(item.userName) }}</span>
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span class="flex min-w-0 items-center gap-1.5">
                  <span class="truncate text-sm font-medium">{{ item.userName }}</span>
                  <span class="ml-auto shrink-0 text-[10px] tabular-nums text-muted-foreground">{{ formatShort(item.lastMessageAt ?? item.createdAt) }}</span>
                  <Badge v-if="item.unreadForAdmin" class="shrink-0 px-1 py-0 text-[10px]" variant="destructive">{{ item.unreadForAdmin > 99 ? "99+" : item.unreadForAdmin }}</Badge>
                </span>
                <span class="truncate text-xs text-muted-foreground">{{ item.lastMessagePreview || "尚无消息" }}</span>
                <span class="flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground">
                  <span class="truncate">{{ item.userEmail }}</span>
                  <span class="ml-auto shrink-0">#{{ item.id }}</span>
                  <span v-if="item.status === 'CLOSED'" class="shrink-0 rounded border px-1 text-[10px]">已结束</span>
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
            <span class="flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-border bg-primary/10 text-[10px] font-medium text-primary">{{ initials(thread.user.name) }}</span>
            <span class="text-sm font-medium">{{ thread.user.name }}</span>
            <span class="text-xs text-muted-foreground">{{ thread.user.email }}</span>
            <Badge :variant="thread.conversation.status === 'CLOSED' ? 'outline' : 'secondary'" class="text-[10px]">{{ thread.conversation.status === "CLOSED" ? "已结束" : "进行中" }}</Badge>
            <span class="text-[10px] text-muted-foreground">会话 #{{ thread.conversation.id }} · {{ formatDate(thread.conversation.createdAt) }}</span>
          </template>
          <span v-else class="text-sm text-muted-foreground">选择左侧会话查看聊天记录</span>
          <div v-if="thread" class="ml-auto flex items-center gap-1.5">
            <template v-if="selectMode">
              <span class="text-xs text-muted-foreground">已选 {{ selectedIds.length }} 条</span>
              <Button variant="ghost" size="sm" class="h-8" @click="exitSelectMode">完成</Button>
            </template>
            <Button variant="outline" size="sm" @click="setStatus(thread.conversation.status === 'CLOSED' ? 'OPEN' : 'CLOSED')">{{ thread.conversation.status === "CLOSED" ? "重新打开" : "结束会话" }}</Button>
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <Button variant="ghost" size="icon" aria-label="更多操作"><MoreHorizontalIcon /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" class="w-56">
                <DropdownMenuItem @select.prevent="selectMode ? exitSelectMode() : enterSelectMode()"><ListChecksIcon data-icon="inline-start" />{{ selectMode ? "退出选择模式" : "选择聊天记录" }}</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel class="flex items-center justify-between text-xs font-normal text-muted-foreground"><span>批量操作</span><span>已选 {{ selectedIds.length }} 条</span></DropdownMenuLabel>
                <DropdownMenuItem :disabled="!selectMode" @select.prevent="toggleSelectAll">{{ selectedIds.length === (thread?.messages.length ?? 0) && thread?.messages.length ? "取消全选" : "全选当前会话" }}</DropdownMenuItem>
                <DropdownMenuItem :disabled="!selectedIds.length || deleting" @select.prevent="deleteSelected"><Trash2Icon data-icon="inline-start" />删除选中{{ selectedIds.length ? `（${selectedIds.length}）` : "" }}</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem :disabled="deleting" @select.prevent="clearConversation"><EraserIcon data-icon="inline-start" />清空本会话记录</DropdownMenuItem>
                <DropdownMenuItem variant="destructive" :disabled="deleting" @select.prevent="clearAll"><Trash2Icon data-icon="inline-start" />清空全部会话记录</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <div ref="scrollEl" class="nice-scrollbar flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-4 py-4">
          <template v-if="thread">
            <p v-if="thread.hasMore" class="self-center rounded-full border px-2 py-0.5 text-[10px] text-muted-foreground">仅显示最近 200 条，更早的记录已折叠</p>
            <template v-for="(message, index) in thread.messages" :key="message.id">
              <p v-if="dayChanged(index)" class="self-center py-1 text-[10px] text-muted-foreground">{{ formatDay(message.createdAt) }}</p>
              <div class="group flex max-w-full items-end gap-2" :class="[message.sender === 'AGENT' ? 'flex-row-reverse self-end' : 'self-start', selectMode ? 'cursor-pointer' : '']" :role="selectMode ? 'button' : undefined" :tabindex="selectMode ? 0 : undefined" :aria-pressed="selectMode ? selectedIds.includes(message.id) : undefined" @click="selectMode && toggleSelect(message.id)" @keydown.enter.prevent="selectMode && toggleSelect(message.id)" @keydown.space.prevent="selectMode && toggleSelect(message.id)">
                <div class="flex max-w-[78%] flex-col gap-1" :class="message.sender === 'AGENT' ? 'items-end' : 'items-start'">
                  <div class="relative whitespace-pre-wrap rounded-lg px-3 py-2 text-sm leading-6" :class="[message.sender === 'AGENT' ? 'rounded-tr-sm bg-primary text-primary-foreground' : 'rounded-tl-sm bg-muted', selectedIds.includes(message.id) ? 'ring-2 ring-primary/60 ring-offset-1 ring-offset-background' : '']">
                    <CheckCircle2Icon v-if="selectedIds.includes(message.id)" class="absolute -left-1.5 -top-1.5 size-4 rounded-full bg-background text-primary" />
                    {{ message.content }}
                  </div>
                  <p class="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <span>{{ formatTime(message.createdAt) }}</span>
                    <span v-if="message.sender === 'AGENT'" class="flex items-center gap-1"><CheckCheckIcon :size="11" :class="isReadByUser(message) ? 'text-emerald-500' : 'opacity-50'" />{{ isReadByUser(message) ? "用户已读" : "用户未读" }}</span>
                  </p>
                </div>
              </div>
            </template>
            <p v-if="!thread.messages.length" class="text-sm text-muted-foreground">用户还没有发言。</p>
          </template>
          <p v-else class="text-sm text-muted-foreground">从左侧选择一条会话开始查看。</p>
        </div>

        <div class="shrink-0 border-t px-3 py-2">
          <div v-if="emojiOpen" class="nice-scrollbar mb-2 grid max-h-36 grid-cols-10 gap-1 overflow-y-auto rounded-md border p-2">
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
import { CheckCheckIcon, CheckCircle2Icon, EraserIcon, ListChecksIcon, MoreHorizontalIcon, RefreshCwIcon, SendIcon, SmileIcon, Trash2Icon } from "@lucide/vue";
import AdminPageHeader from "@/components/admin/AdminPageHeader.vue";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { runTelefunc, userErrorMessage } from "@/lib/telefunc-client";
import { formatDateInTimezone, useSiteTimezone } from "@/lib/site-timezone";
import {
  onAdminClearAllSupportMessages,
  onAdminClearSupportConversation,
  onAdminDeleteSupportMessages,
  onAdminGetSupportThread,
  onAdminListSupportConversations,
  onAdminReplySupport,
  onAdminSetSupportStatus,
} from "@/server/support/index.telefunc";

type Conversation = Awaited<ReturnType<typeof onAdminListSupportConversations>>[number];
type Thread = Awaited<ReturnType<typeof onAdminGetSupportThread>>;
type Message = Thread["messages"][number];

const emojis = ["😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "😊", "🙂", "😉", "😍", "🥰", "😘", "😎", "🤔", "🤨", "😐", "🙄", "😴", "😪", "😢", "😭", "😡", "😤", "🥺", "😱", "😳", "🤯", "😇", "👍", "👎", "👌", "🙌", "👏", "🙏", "💪", "👋", "❤️", "💔", "🔥", "✨", "🎉", "✅", "❌", "❓", "❗", "⚡"];

const conversations = ref<Conversation[]>([]);
const selectedId = ref<number | null>(null);
const thread = ref<Thread | null>(null);
const selectedIds = ref<number[]>([]);
const selectMode = ref(false);
function enterSelectMode() { selectMode.value = true; }
function exitSelectMode() { selectMode.value = false; selectedIds.value = []; }
const draft = ref("");
const sending = ref(false);
const deleting = ref(false);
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
function formatDate(value: Date | string | number) { return formatDateInTimezone(value, timezone.value, { year: "numeric", month: "2-digit", day: "2-digit" }); }
function formatDay(value: Date | string | number) { return formatDateInTimezone(value, timezone.value, { month: "long", day: "numeric", weekday: "short" }); }
function formatShort(value: Date | string | number | null) {
  if (!value) return "";
  const date = new Date(value);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  return `${date.getMonth() + 1}/${date.getDate()}`;
}
function dayChanged(index: number) {
  const current = thread.value?.messages[index];
  const previous = thread.value?.messages[index - 1];
  if (!current) return false;
  if (!previous) return true;
  return new Date(current.createdAt).toDateString() !== new Date(previous.createdAt).toDateString();
}
function scrollToBottom() { void nextTick(() => { if (scrollEl.value) scrollEl.value.scrollTop = scrollEl.value.scrollHeight; }); }

const agentMessages = computed(() => (thread.value?.messages ?? []).filter((item) => item.sender === "AGENT"));
function isReadByUser(message: Message) {
  const index = agentMessages.value.findIndex((item) => item.id === message.id);
  if (index < 0) return true;
  return agentMessages.value.length - 1 - index >= (thread.value?.conversation.unreadForUser ?? 0);
}

function toggleSelect(id: number) {
  selectedIds.value = selectedIds.value.includes(id) ? selectedIds.value.filter((item) => item !== id) : [...selectedIds.value, id];
}
function toggleSelectAll() {
  if (!thread.value) return;
  selectedIds.value = selectedIds.value.length === thread.value.messages.length ? [] : thread.value.messages.map((item) => item.id);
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

async function selectConversation(id: number) { selectedId.value = id; thread.value = null; exitSelectMode(); await loadThread(); }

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

async function deleteSelected() {
  if (!selectedIds.value.length || !selectedId.value) return;
  if (!window.confirm(`确定删除选中的 ${selectedIds.value.length} 条消息？删除后无法恢复。`)) return;
  deleting.value = true;
  try {
    await runTelefunc(() => onAdminDeleteSupportMessages({ messageIds: selectedIds.value }), { notifyError: false, successMessage: "已删除选中的消息。" });
    selectedIds.value = [];
    await loadThread(true);
    await loadConversations();
  } catch (cause) { error.value = userErrorMessage(cause); } finally { deleting.value = false; }
}

async function clearConversation() {
  if (!selectedId.value) return;
  if (!window.confirm("确定清空本会话的全部聊天记录？会话本身会保留，删除后无法恢复。")) return;
  deleting.value = true;
  try {
    await runTelefunc(() => onAdminClearSupportConversation({ conversationId: selectedId.value as number }), { notifyError: false, successMessage: "本会话聊天记录已清空。" });
    selectedIds.value = [];
    await loadThread(true);
    await loadConversations();
  } catch (cause) { error.value = userErrorMessage(cause); } finally { deleting.value = false; }
}

async function clearAll() {
  if (!window.confirm("确定清空全部用户的聊天记录？此操作不可恢复，请谨慎操作。")) return;
  deleting.value = true;
  try {
    await runTelefunc(() => onAdminClearAllSupportMessages(), { notifyError: false, successMessage: "全部聊天记录已清空。" });
    selectedIds.value = [];
    await loadThread(true);
    await loadConversations();
  } catch (cause) { error.value = userErrorMessage(cause); } finally { deleting.value = false; }
}

function insertEmoji(emoji: string) { draft.value += emoji; emojiOpen.value = false; }

onMounted(() => {
  void loadConversations();
  listTimer = setInterval(() => { if (!document.hidden) void loadConversations(); }, 20000);
  threadTimer = setInterval(() => { if (document.hidden || threadPolling || deleting.value) return; threadPolling = true; void loadThread(true).finally(() => { threadPolling = false; }); }, 5000);
});
onBeforeUnmount(() => { if (listTimer) clearInterval(listTimer); if (threadTimer) clearInterval(threadTimer); });
</script>
