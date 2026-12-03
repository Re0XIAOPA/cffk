<template>
  <section class="flex w-full max-w-3xl flex-col gap-6">
    <AdminPageHeader />
    <Alert v-if="error" variant="destructive"><AlertTitle>操作未完成</AlertTitle><AlertDescription>{{ error }}</AlertDescription></Alert>

    <div class="grid gap-4 rounded-lg border p-5">
      <h2 class="text-sm font-semibold">客服基础信息</h2>
      <label class="grid items-center gap-3 text-sm font-medium sm:grid-cols-[8rem_minmax(0,1fr)]"><span>客服名称</span><Input v-model="form.agentName" maxlength="40" /></label>
      <label class="grid items-center gap-3 text-sm font-medium sm:grid-cols-[8rem_minmax(0,1fr)]"><span>头像地址</span><Input v-model="form.avatarUrl" placeholder="可留空；支持 https 图片地址" /></label>
      <label class="grid items-center gap-3 text-sm font-medium sm:grid-cols-[8rem_minmax(0,1fr)]"><span>在线状态</span><Select v-model="form.status"><SelectTrigger class="h-9 w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ONLINE">在线</SelectItem><SelectItem value="BUSY">忙碌中</SelectItem><SelectItem value="OFFLINE">离线（仅留言）</SelectItem></SelectContent></Select></label>
      <label class="grid items-center gap-3 text-sm font-medium sm:grid-cols-[8rem_minmax(0,1fr)]"><span>启用在线客服</span><Switch v-model="form.isEnabled" /></label>
      <label class="grid gap-3 text-sm font-medium"><span>欢迎语</span><Textarea v-model="form.welcomeMessage" rows="3" class="resize-none" maxlength="500" /></label>
      <label class="grid items-center gap-3 text-sm font-medium sm:grid-cols-[8rem_minmax(0,1fr)]"><span>回复时效提示</span><Input v-model="form.responseNote" maxlength="60" placeholder="通常 5 分钟内回复" /></label>
      <label class="grid items-center gap-3 text-sm font-medium sm:grid-cols-[8rem_minmax(0,1fr)]"><span>在线时间说明</span><Input v-model="form.availabilityNote" maxlength="100" placeholder="每日 10:00–22:00 在线" /></label>
      <label class="grid items-center gap-3 text-sm font-medium sm:grid-cols-[8rem_minmax(0,1fr)]"><span>自动结束会话</span><Input v-model.number="form.autoCloseMinutes" type="number" min="0" max="1440" class="w-32" /><span class="text-xs font-normal text-muted-foreground">分钟，0 表示不自动结束。仅当用户在该时长内没有任何消息时生效。</span></label>
    </div>

    <div class="grid gap-3 rounded-lg border p-5">
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-semibold">常见问题（用户点选即得答案）</h2>
        <Button variant="outline" size="sm" @click="addFaq"><PlusIcon />新增一条</Button>
      </div>
      <p class="text-xs text-muted-foreground">用户打开客服窗口时会看到这些问题，点击后直接显示答案，不会进入人工会话。</p>
      <div v-for="(item, index) in form.faq" :key="item.id" class="grid gap-2 rounded-md border p-3">
        <div class="flex items-center gap-2">
          <Input v-model="item.question" class="flex-1" maxlength="200" placeholder="问题，例如：兑换码怎么用？" />
          <Button variant="ghost" size="icon" aria-label="删除" @click="form.faq.splice(index, 1)"><Trash2Icon /></Button>
        </div>
        <Textarea v-model="item.answer" rows="2" class="resize-none" maxlength="2000" placeholder="答案" />
      </div>
      <p v-if="!form.faq.length" class="text-sm text-muted-foreground">还没有配置常见问题。</p>
    </div>

    <div class="flex justify-end"><Button :disabled="saving" @click="save">{{ saving ? "保存中..." : "保存客服配置" }}</Button></div>
  </section>
</template>

<script lang="ts" setup>
import { onMounted, reactive, ref } from "vue";
import { PlusIcon, Trash2Icon } from "@lucide/vue";
import AdminPageHeader from "@/components/admin/AdminPageHeader.vue";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { runTelefunc, userErrorMessage } from "@/lib/telefunc-client";
import { onGetSupportSettings, onSaveSupportSettings, type SupportFaq } from "@/server/support/index.telefunc";

const form = reactive({
  agentName: "在线客服",
  avatarUrl: "",
  status: "ONLINE" as "ONLINE" | "BUSY" | "OFFLINE",
  welcomeMessage: "",
  availabilityNote: "每日 10:00–22:00 在线",
  responseNote: "通常 5 分钟内回复",
  autoCloseMinutes: 120,
  isEnabled: true,
  faq: [] as SupportFaq[],
});
const saving = ref(false);
const error = ref<string | null>(null);

onMounted(async () => {
  try {
    const settings = await runTelefunc(() => onGetSupportSettings(), { notifyError: false });
    Object.assign(form, { agentName: settings.agentName, avatarUrl: settings.avatarUrl ?? "", status: settings.status, welcomeMessage: settings.welcomeMessage, availabilityNote: settings.availabilityNote, responseNote: settings.responseNote, autoCloseMinutes: settings.autoCloseMinutes, isEnabled: settings.isEnabled, faq: settings.faq });
  } catch (cause) { error.value = userErrorMessage(cause); }
});

function addFaq() { form.faq.push({ id: Math.random().toString(36).slice(2, 10), question: "", answer: "" }); }

async function save() {
  saving.value = true; error.value = null;
  try {
    await runTelefunc(() => onSaveSupportSettings({ agentName: form.agentName, avatarUrl: form.avatarUrl || null, status: form.status, welcomeMessage: form.welcomeMessage, availabilityNote: form.availabilityNote, responseNote: form.responseNote, autoCloseMinutes: form.autoCloseMinutes, isEnabled: form.isEnabled, faq: form.faq.filter((item) => item.question.trim() && item.answer.trim()) }), { successMessage: "客服配置已保存。" });
  } catch (cause) { error.value = userErrorMessage(cause); } finally { saving.value = false; }
}
</script>
