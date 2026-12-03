<template>
  <div v-if="enabled" class="fixed bottom-8 right-6 z-40 flex flex-col items-end gap-3">
    <section v-if="open" class="flex h-[min(34rem,calc(100vh-8.5rem))] w-[min(23rem,calc(100vw-3rem))] flex-col overflow-hidden rounded-xl border bg-background shadow-xl">
      <header class="border-b px-4 py-3">
        <div class="flex items-center gap-3">
          <img v-if="settings?.avatarUrl" :src="settings.avatarUrl" alt="" class="size-9 shrink-0 rounded-full border-2 border-border object-cover shadow-sm" />
          <div v-else class="flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-border bg-primary/10 text-primary shadow-sm"><HeadsetIcon class="size-4" /></div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold">{{ settings?.agentName ?? "在线客服" }}</p>
            <p class="flex items-center gap-1.5 text-xs text-muted-foreground"><span class="size-1.5 shrink-0 rounded-full" :class="statusDotClass" />{{ statusLabel }}</p>
          </div>
          <Button v-if="!closed" variant="outline" size="sm" class="h-7 border-destructive/40 px-2 text-[11px] text-destructive hover:bg-destructive/10 hover:text-destructive" :disabled="ending" @click="endConversation">{{ ending ? "结束中…" : "结束对话" }}</Button>
          <Button variant="ghost" size="icon" aria-label="收起" @click="close"><XIcon /></Button>
        </div>
        <p v-if="settings" class="mt-2 rounded-md bg-muted/60 px-2.5 py-1.5 text-[11px] leading-4 text-muted-foreground">
          <span class="font-medium text-foreground">{{ settings.responseNote }}</span>
          <span class="mx-1 opacity-40">·</span>{{ settings.availabilityNote }}
        </p>
      </header>

      <div ref="scrollEl" class="nice-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        <template v-if="!loaded">
          <div class="self-start h-16 w-3/4 animate-pulse rounded-lg bg-muted" />
          <div class="self-end h-10 w-1/2 animate-pulse rounded-lg bg-muted" />
          <div class="self-start h-10 w-2/5 animate-pulse rounded-lg bg-muted" />
        </template>
        <template v-else>
          <div v-if="hasMore" class="self-center rounded-full border px-2 py-0.5 text-[10px] text-muted-foreground">仅显示最近 {{ messageWindow }} 条消息</div>
          <div class="max-w-[17rem] self-start rounded-lg rounded-tl-sm bg-muted px-3 py-2 text-sm leading-6">{{ settings?.welcomeMessage }}</div>
          <div v-for="message in messages" :key="message.id" class="flex max-w-[17rem] flex-col gap-1" :class="message.sender === 'USER' ? 'self-end items-end' : 'self-start items-start'">
            <div class="whitespace-pre-wrap rounded-lg px-3 py-2 text-left text-sm leading-6" :class="message.sender === 'USER' ? 'rounded-tr-sm bg-primary text-primary-foreground' : message.sender === 'SYSTEM' ? 'rounded-tl-sm border border-border bg-secondary text-secondary-foreground' : 'rounded-tl-sm bg-muted'">{{ message.content }}</div>
            <p class="flex items-center gap-1 whitespace-nowrap text-[10px] text-muted-foreground">
              <span>{{ formatTime(message.createdAt) }}</span>
              <span v-if="message.sender === 'USER'" class="flex items-center gap-1"><CheckCheckIcon :size="11" :class="isRead(message) ? 'text-emerald-500' : 'opacity-50'" />{{ isRead(message) ? "已读" : "未读" }}</span>
            </p>
          </div>

          <div v-if="faq.length && !closed" class="grid gap-1.5 rounded-lg border bg-muted/30 p-2">
            <p class="px-1 text-[11px] text-muted-foreground">常见问题（点选即可查看答案）</p>
            <button v-for="item in faq" :key="item.id" type="button" class="w-full cursor-pointer rounded-md border bg-background px-2.5 py-1.5 text-left text-xs leading-5 hover:bg-accent" @click="pickFaq(item)">{{ item.question }}</button>
          </div>
          <div v-if="closed" class="mt-1 grid gap-2 rounded-lg border border-dashed bg-muted/40 px-3 py-3 text-center">
            <p class="text-sm font-medium">当前会话已结束</p>
            <p class="text-xs leading-5 text-muted-foreground">历史消息仍保留在这里。需要继续咨询，可以开启一轮新的会话。</p>
            <Button size="sm" :disabled="starting" @click="startNew">{{ starting ? "正在开启…" : "开始新对话" }}</Button>
          </div>
        </template>
      </div>

      <div class="shrink-0 border-t px-3 py-2">
        <div v-if="emojiOpen" class="nice-scrollbar mb-2 grid max-h-40 grid-cols-8 gap-1 overflow-y-auto rounded-md border p-2">
          <button v-for="emoji in emojis" :key="emoji" type="button" class="cursor-pointer rounded p-1 text-base hover:bg-accent" @click="insertEmoji(emoji)">{{ emoji }}</button>
        </div>
        <div class="flex items-end gap-2">
          <Button variant="ghost" size="icon" aria-label="表情" :disabled="closed" @click="emojiOpen = !emojiOpen"><SmileIcon /></Button>
          <Textarea v-model="draft" rows="2" :disabled="closed" class="min-h-9 max-h-24 resize-none text-sm" :placeholder="closed ? '会话已结束，请开启新对话' : '输入消息，Enter 发送'" @keydown.enter.exact.prevent="send" />
          <Button size="icon" :disabled="sending || closed || !draft.trim()" aria-label="发送" @click="send"><SendIcon /></Button>
        </div>
      </div>
    </section>

    <div class="relative">
      <template v-if="!open">
        <span class="support-ripple pointer-events-none absolute inset-0 rounded-full border-2 border-primary/40" />
        <span class="support-ripple pointer-events-none absolute inset-0 rounded-full border-2 border-primary/25" style="animation-delay: 1.2s" />
      </template>
      <Button class="relative size-12 rounded-full shadow-lg" aria-label="在线客服" @click="toggle">
        <HeadsetIcon v-if="!open" class="size-5" />
        <XIcon v-else class="size-5" />
      </Button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, ref } from "vue";
import { usePageContext } from "vike-vue/usePageContext";
import { CheckCheckIcon, HeadsetIcon, SendIcon, SmileIcon, XIcon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { runTelefunc } from "@/lib/telefunc-client";
import { onCloseSupportConversation, onGetSupportPanel, onPollSupportMessages, onSendSupportMessage, onStartSupportConversation, type SupportFaq } from "@/server/support/index.telefunc";

type Message = { id: number; sender: "USER" | "AGENT" | "SYSTEM"; content: string; createdAt: Date | string | number };
type Panel = Awaited<ReturnType<typeof onGetSupportPanel>>;

const emojis = ["😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "😊", "🙂", "😉", "😍", "🥰", "😘", "😎", "🤔", "🤨", "😐", "🙄", "😴", "😪", "😢", "😭", "😡", "😤", "🥺", "😱", "😳", "🤯", "😇", "👍", "👎", "👌", "🙌", "👏", "🙏", "💪", "👋", "❤️", "💔", "🔥", "✨", "🎉", "✅", "❌", "❓", "❗", "⚡"];

const pageContext = usePageContext() as unknown as { user?: { id: string } | null; routeParams?: { adminPath?: string } };
const isAdminRoute = computed(() => Boolean(pageContext.routeParams?.adminPath));
const signedIn = computed(() => Boolean(pageContext.user?.id));
const enabled = computed(() => signedIn.value && !isAdminRoute.value);

const open = ref(false);
const loaded = ref(false);
const sending = ref(false);
const starting = ref(false);
const ending = ref(false);
const emojiOpen = ref(false);
const draft = ref("");
const messages = ref<Message[]>([]);
const unreadForAdmin = ref(0);
const settings = ref<Panel["settings"] | null>(null);
const conversationStatus = ref<"OPEN" | "CLOSED">("OPEN");
const hasMore = ref(false);
const messageWindow = 100;
const faq = computed<SupportFaq[]>(() => settings.value?.faq ?? []);
const closed = computed(() => conversationStatus.value === "CLOSED");
const statusLabel = computed(() => ({ ONLINE: "在线", BUSY: "忙碌中", OFFLINE: "离线（留言会尽快回复）" }[settings.value?.status ?? "ONLINE"]));
const statusDotClass = computed(() => ({ ONLINE: "bg-emerald-500", BUSY: "bg-amber-500", OFFLINE: "bg-zinc-400" }[settings.value?.status ?? "ONLINE"]));

let timer: ReturnType<typeof setInterval> | null = null;
let polling = false;
const scrollEl = ref<HTMLElement | null>(null);

function formatTime(value: Date | string | number) {
  return new Date(value).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

function scrollToBottom() { void nextTick(() => { if (scrollEl.value) scrollEl.value.scrollTop = scrollEl.value.scrollHeight; }); }

const userMessages = computed(() => messages.value.filter((item) => item.sender === "USER"));
function isRead(message: Message) {
  const index = userMessages.value.findIndex((item) => item.id === message.id);
  if (index < 0) return true;
  return userMessages.value.length - 1 - index >= unreadForAdmin.value;
}

function applyPanel(panel: Panel) {
  settings.value = panel.settings;
  messages.value = panel.messages as Message[];
  unreadForAdmin.value = panel.unreadForAdmin;
  conversationStatus.value = panel.conversation.status;
  hasMore.value = panel.hasMore;
  loaded.value = true;
}

async function load() {
  loaded.value = false;
  try {
    applyPanel(await runTelefunc(() => onGetSupportPanel(), { notifyError: true }));
    scrollToBottom();
  } catch { /* runTelefunc 已提示 */ } finally { }
}

async function poll() {
  if (!open.value || closed.value || polling) return;
  polling = true;
  const lastId = messages.value.reduce((max, item) => (item.id > 0 && item.id > max ? item.id : max), 0);
  try {
    const result = await runTelefunc(() => onPollSupportMessages({ afterId: lastId }), { notifyError: false });
    if (result.status === "CLOSED") { conversationStatus.value = "CLOSED"; return; }
    const known = new Set(messages.value.map((item) => item.id));
    const fresh = (result.messages as Message[]).filter((item) => !known.has(item.id));
    if (fresh.length) { messages.value.push(...fresh); scrollToBottom(); }
    unreadForAdmin.value = result.unreadForAdmin;
  } catch { /* 轮询失败静默重试 */ } finally { polling = false; }
}

function startPolling() { stopPolling(); timer = setInterval(() => { if (!document.hidden) void poll(); }, 6000); }
function stopPolling() { if (timer) { clearInterval(timer); timer = null; } }

async function toggle() {
  open.value = !open.value;
  if (open.value) { await load(); if (!closed.value) startPolling(); } else { stopPolling(); }
}
function close() { open.value = false; stopPolling(); }

function insertEmoji(emoji: string) { draft.value += emoji; emojiOpen.value = false; }

async function send() {
  const content = draft.value.trim();
  if (!content || sending.value || closed.value) return;
  sending.value = true;
  try {
    const created = await runTelefunc(() => onSendSupportMessage({ content }), { notifyError: true });
    messages.value.push(created as Message);
    unreadForAdmin.value = Math.max(1, unreadForAdmin.value + 1);
    draft.value = "";
    scrollToBottom();
  } catch { /* runTelefunc 已提示 */ } finally { sending.value = false; }
}

async function endConversation() {
  if (ending.value || closed.value) return;
  if (!window.confirm("确定结束当前会话？结束后可随时开始新对话。")) return;
  ending.value = true;
  try {
    await runTelefunc(() => onCloseSupportConversation(), { notifyError: true, successMessage: "会话已结束。" });
    conversationStatus.value = "CLOSED";
    stopPolling();
  } catch { /* runTelefunc 已提示 */ } finally { ending.value = false; }
}

async function startNew() {
  if (starting.value) return;
  starting.value = true;
  try {
    applyPanel(await runTelefunc(() => onStartSupportConversation(), { notifyError: true }));
    emojiOpen.value = false;
    scrollToBottom();
    startPolling();
  } catch { /* runTelefunc 已提示 */ } finally { starting.value = false; }
}

function pickFaq(item: SupportFaq) {
  messages.value.push({ id: -Date.now(), sender: "SYSTEM", content: item.answer, createdAt: new Date().toISOString() });
  scrollToBottom();
}

onBeforeUnmount(stopPolling);
</script>
