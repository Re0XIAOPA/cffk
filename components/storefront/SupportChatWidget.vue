<template>
  <div v-if="enabled" class="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
    <section v-if="open" class="flex h-[min(32rem,calc(100vh-2rem))] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border bg-background shadow-xl">
      <header class="flex items-center gap-3 border-b px-4 py-3">
        <img v-if="settings?.avatarUrl" :src="settings.avatarUrl" alt="" class="size-9 shrink-0 rounded-full object-cover" />
        <div v-else class="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><HeadsetIcon class="size-4" /></div>
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-semibold">{{ settings?.agentName ?? "在线客服" }}</p>
          <p class="flex items-center gap-1 text-xs text-muted-foreground"><span class="size-1.5 rounded-full" :class="statusDotClass" />{{ statusLabel }}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="收起" @click="close"><XIcon /></Button>
      </header>

      <div ref="scrollEl" class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        <div class="max-w-[85%] self-start rounded-lg rounded-tl-sm bg-muted px-3 py-2 text-sm leading-6">{{ settings?.welcomeMessage }}</div>
        <div v-if="faq.length" class="grid gap-2">
          <p class="text-xs text-muted-foreground">你可能想问：</p>
          <button v-for="item in faq" :key="item.id" type="button" class="w-full cursor-pointer rounded-md border px-3 py-2 text-left text-xs leading-5 hover:bg-accent" @click="pickFaq(item)">{{ item.question }}</button>
        </div>
        <div v-for="message in messages" :key="message.id" class="max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm leading-6" :class="message.sender === 'USER' ? 'self-end rounded-tr-sm bg-primary text-primary-foreground' : message.sender === 'SYSTEM' ? 'self-start rounded-tl-sm border border-dashed bg-background text-muted-foreground' : 'self-start rounded-tl-sm bg-muted'">{{ message.content }}</div>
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
import { HeadsetIcon, SendIcon, SmileIcon, XIcon } from "@lucide/vue";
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
const settings = ref<Panel["settings"] | null>(null);
const faq = computed<SupportFaq[]>(() => settings.value?.faq ?? []);
const statusLabel = computed(() => ({ ONLINE: "在线", BUSY: "忙碌中", OFFLINE: "离线（留言会尽快回复）" }[settings.value?.status ?? "ONLINE"]));
const statusDotClass = computed(() => ({ ONLINE: "bg-emerald-500", BUSY: "bg-amber-500", OFFLINE: "bg-zinc-400" }[settings.value?.status ?? "ONLINE"]));

let timer: ReturnType<typeof setInterval> | null = null;
const scrollEl = ref<HTMLElement | null>(null);

function scrollToBottom() { void nextTick(() => { if (scrollEl.value) scrollEl.value.scrollTop = scrollEl.value.scrollHeight; }); }

async function load() {
  loading.value = true;
  try {
    const panel = await runTelefunc(() => onGetSupportPanel(), { notifyError: true });
    settings.value = panel.settings;
    messages.value = panel.messages as Message[];
    scrollToBottom();
  } catch { /* runTelefunc 已提示 */ } finally { loading.value = false; }
}

async function poll() {
  if (!open.value) return;
  const lastId = messages.value.at(-1)?.id ?? 0;
  try {
    const result = await runTelefunc(() => onPollSupportMessages({ afterId: lastId }), { notifyError: false });
    if (result.length) { messages.value.push(...(result as Message[])); scrollToBottom(); }
  } catch { /* 轮询失败静默重试 */ }
}

function startPolling() { stopPolling(); timer = setInterval(poll, 4000); }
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
    draft.value = "";
    scrollToBottom();
  } catch { /* runTelefunc 已提示 */ } finally { sending.value = false; }
}

function pickFaq(item: SupportFaq) { messages.value.push({ id: -Date.now(), sender: "SYSTEM", content: item.answer, createdAt: new Date().toISOString() }); scrollToBottom(); }

onBeforeUnmount(stopPolling);
</script>
