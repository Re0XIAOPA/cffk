<template>
  <div v-if="enabled" class="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
    <section v-if="open" class="flex h-[min(34rem,calc(100vh-2rem))] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border bg-background shadow-xl">
      <header class="border-b px-4 py-3">
        <div class="flex items-center gap-3">
          <img v-if="settings?.avatarUrl" :src="settings.avatarUrl" alt="" class="size-9 shrink-0 rounded-full object-cover" />
          <div v-else class="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><HeadsetIcon class="size-4" /></div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold">{{ settings?.agentName ?? "在线客服" }}</p>
            <p class="flex items-center gap-1.5 text-xs text-muted-foreground"><span class="size-1.5 shrink-0 rounded-full" :class="statusDotClass" />{{ statusLabel }}</p>
          </div>
          <Button variant="ghost" size="icon" aria-label="收起" @click="close"><XIcon /></Button>
        </div>
        <p v-if="settings" class="mt-2 rounded-md bg-muted/60 px-2.5 py-1.5 text-[11px] leading-4 text-muted-foreground">
          <span class="font-medium text-foreground">{{ settings.responseNote }}</span>
          <span class="mx-1 opacity-40">·</span>{{ settings.availabilityNote }}
        </p>
      </header>

      <div ref="scrollEl" class="nice-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        <div class="max-w-[85%] self-start rounded-lg rounded-tl-sm bg-muted px-3 py-2 text-sm leading-6">{{ settings?.welcomeMessage }}</div>
        <div v-if="faq.length" class="grid gap-2">
          <p class="text-xs text-muted-foreground">你可能想问：</p>
          <button v-for="item in faq" :key="item.id" type="button" class="w-full cursor-pointer rounded-md border px-3 py-2 text-left text-xs leading-5 hover:bg-accent" @click="pickFaq(item)">{{ item.question }}</button>
        </div>
        <div v-for="message in messages" :key="message.id" class="flex max-w-[85%] flex-col gap-1" :class="message.sender === 'USER' ? 'self-end items-end' : 'self-start items-start'">
          <div class="whitespace-pre-wrap rounded-lg px-3 py-2 text-sm leading-6" :class="message.sender === 'USER' ? 'rounded-tr-sm bg-primary text-primary-foreground' : message.sender === 'SYSTEM' ? 'rounded-tl-sm border border-dashed bg-background text-muted-foreground' : 'rounded-tl-sm bg-muted'">{{ message.content }}</div>
          <p class="flex items-center gap-1 text-[10px] text-muted-foreground">
            <span>{{ formatTime(message.createdAt) }}</span>
            <span v-if="message.sender === 'USER'" class="flex items-center gap-1"><CheckCheckIcon :size="11" :class="isRead(message) ? 'text-emerald-500' : 'opacity-50'" />{{ isRead(message) ? "已读" : "未读" }}</span>
          </p>
        </div>
        <p v-if="loading" class="self-center text-xs text-muted-foreground">加载中…</p>
      </div>

      <div class="border-t px-3 py-2">
        <div v-if="emojiOpen" class="mb-2 grid grid-cols-8 gap-1 rounded-md border p-2">
          <button v-for="emoji in emojis" :key="emoji" type="button" class="cursor-pointer rounded p-1 text-base hover:bg-accent" @click="insertEmoji(emoji)">{{ emoji }}</button>
        </div>
        <div class="flex items-end gap-2">
          <Button variant="ghost" size="icon" aria-label="表情" @click="emojiOpen = !emojiOpen"><SmileIcon /></Button>
          <Textarea v-model="draft" rows="2" class="min-h-9 max-h-24 resize-none text-sm" placeholder="输入消息，Enter 发送" @keydown.enter.exact.prevent="send" />
          <Button size="icon" :disabled="sending || !draft.trim()" aria-label="发送" @click="send"><SendIcon /></Button>
        </div>
      </div>
    </section>

    <Button class="size-12 rounded-full shadow-lg" aria-label="在线客服" @click="toggle"><HeadsetIcon class="size-5" /></Button>
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, ref } from "vue";
import { usePageContext } from "vike-vue/usePageContext";
import { CheckCheckIcon, HeadsetIcon, SendIcon, SmileIcon, XIcon } from "@lucide/vue";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { runTelefunc } from "@/lib/telefunc-client";
import { onGetSupportPanel, onPollSupportMessages, onSendSupportMessage, type SupportFaq } from "@/server/support/index.telefunc";

type Message = { id: number; sender: "USER" | "AGENT" | "SYSTEM"; content: string; createdAt: Date | string | number };
type Panel = Awaited<ReturnType<typeof onGetSupportPanel>>;

const emojis = ["😀", "😄", "😊", "🙂", "😉", "😍", "🤩", "😘", "😎", "🤔", "😅", "😢", "😭", "😡", "👍", "👎", "🙏", "👏", "💪", "🎉", "🔥", "❤️", "💔", "⭐", "✅", "❌", "⏰", "💳", "📦", "🔑", "🆘", "🙌"];

const pageContext = usePageContext() as unknown as { user?: { id: string } | null; routeParams?: { adminPath?: string } };
const isAdminRoute = computed(() => Boolean(pageContext.routeParams?.adminPath));
const signedIn = computed(() => Boolean(pageContext.user?.id));
const enabled = computed(() => signedIn.value && !isAdminRoute.value);

const open = ref(false);
const loading = ref(false);
const sending = ref(false);
const emojiOpen = ref(false);
const draft = ref("");
const messages = ref<Message[]>([]);
const unreadForAdmin = ref(0);
const settings = ref<Panel["settings"] | null>(null);
const faq = computed<SupportFaq[]>(() => settings.value?.faq ?? []);
const statusLabel = computed(() => ({ ONLINE: "在线", BUSY: "忙碌中", OFFLINE: "离线（留言会尽快回复）" }[settings.value?.status ?? "ONLINE"]));
const statusDotClass = computed(() => ({ ONLINE: "bg-emerald-500", BUSY: "bg-amber-500", OFFLINE: "bg-zinc-400" }[settings.value?.status ?? "ONLINE"]));

let timer: ReturnType<typeof setInterval> | null = null;
let polling = false;
const scrollEl = ref<HTMLElement | null>(null);

function formatTime(value: Date | string | number) {
  const date = new Date(value);
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  const time = date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  return sameDay ? time : `${date.getMonth() + 1}月${date.getDate()}日 ${time}`;
}

function scrollToBottom() { void nextTick(() => { if (scrollEl.value) scrollEl.value.scrollTop = scrollEl.value.scrollHeight; }); }

// 未读数表示「客服还没看」的用户消息，从最后一条往前数即未读。
const userMessages = computed(() => messages.value.filter((item) => item.sender === "USER"));
function isRead(message: Message) {
  const index = userMessages.value.findIndex((item) => item.id === message.id);
  if (index < 0) return true;
  return userMessages.value.length - 1 - index >= unreadForAdmin.value;
}

async function load() {
  loading.value = true;
  try {
    const panel = await runTelefunc(() => onGetSupportPanel(), { notifyError: true });
    settings.value = panel.settings;
    messages.value = panel.messages as Message[];
    unreadForAdmin.value = panel.unreadForAdmin;
    scrollToBottom();
  } catch { /* runTelefunc 已提示 */ } finally { loading.value = false; }
}

async function poll() {
  if (!open.value || polling) return;
  polling = true;
  const lastId = messages.value.at(-1)?.id ?? 0;
  try {
    const result = await runTelefunc(() => onPollSupportMessages({ afterId: lastId }), { notifyError: false });
    if (result.messages.length) {
      messages.value.push(...(result.messages as Message[]));
      scrollToBottom();
    }
    unreadForAdmin.value = result.unreadForAdmin;
  } catch { /* 轮询失败静默重试 */ } finally { polling = false; }
}

function startPolling() { stopPolling(); timer = setInterval(() => { if (!document.hidden) void poll(); }, 6000); }
function stopPolling() { if (timer) { clearInterval(timer); timer = null; } }

async function toggle() {
  open.value = !open.value;
  if (open.value) { await load(); startPolling(); } else { stopPolling(); }
}
function close() { open.value = false; stopPolling(); }

function insertEmoji(emoji: string) { draft.value += emoji; emojiOpen.value = false; }

async function send() {
  const content = draft.value.trim();
  if (!content || sending.value) return;
  sending.value = true;
  try {
    const created = await runTelefunc(() => onSendSupportMessage({ content }), { notifyError: true });
    messages.value.push(created as Message);
    unreadForAdmin.value = Math.max(1, unreadForAdmin.value + 1);
    draft.value = "";
    scrollToBottom();
  } catch { /* runTelefunc 已提示 */ } finally { sending.value = false; }
}

function pickFaq(item: SupportFaq) { messages.value.push({ id: -Date.now(), sender: "SYSTEM", content: item.answer, createdAt: new Date().toISOString() }); scrollToBottom(); }

onBeforeUnmount(stopPolling);
</script>
