<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { MinusIcon, PlusIcon } from "@lucide/vue";

const props = withDefaults(
  defineProps<{ modelValue: number; min?: number; max?: number; disabled?: boolean }>(),
  { min: 1, max: 9999, disabled: false },
);
const emit = defineEmits<{ "update:modelValue": [value: number] }>();

/** 上下限只在这里算一次：lower <= value <= upper 恒成立 */
const lower = computed(() => Math.max(1, Math.floor(Number(props.min) || 1)));
const upper = computed(() => Math.max(lower.value, Math.floor(Number(props.max) || lower.value)));
const current = computed(() => Math.min(upper.value, Math.max(lower.value, Math.floor(Number(props.modelValue) || lower.value))));

const atMin = computed(() => props.disabled || current.value <= lower.value);
const atMax = computed(() => props.disabled || current.value >= upper.value);
const showMaxHint = computed(() => !props.disabled && current.value >= upper.value && upper.value > lower.value);

const text = ref(String(current.value));
watch(current, (next) => { if (text.value !== String(next)) text.value = String(next); }, { immediate: true });

/** 唯一写入口：目标值夹紧后回写父组件 */
function commit(target: number) {
  const raw = Number.isFinite(target) ? Math.floor(target) : lower.value;
  const next = Math.min(upper.value, Math.max(lower.value, raw));
  text.value = String(next);
  emit("update:modelValue", next);
}
function inc() {
  if (atMax.value) return;   // 已到上限：加号不发生任何变化
  commit(current.value + 1);
}
function dec() {
  if (atMin.value) return;   // 已到下限：减号不发生任何变化
  commit(current.value - 1);
}
function onInput(event: Event) {
  const digits = (event.target as HTMLInputElement).value.replace(/[^\d]/g, "");
  if (digits === "") { text.value = ""; return; }
  const raw = Number(digits);
  const next = Math.min(upper.value, Math.max(lower.value, raw));
  text.value = raw === next ? String(raw) : String(next);
  emit("update:modelValue", next);
}
function onBlur() { commit(current.value); }
</script>

<template>
  <div class="inline-flex select-none items-center gap-1.5" @selectstart.prevent @wheel.prevent>
    <button
      type="button"
      class="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-input bg-background text-foreground shadow-xs transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:border-muted disabled:bg-muted/40 disabled:text-muted-foreground disabled:shadow-none disabled:hover:bg-muted/40 disabled:hover:text-muted-foreground"
      :disabled="atMin"
      aria-label="减少数量"
      title="减少一件"
      @mousedown.prevent
      @click="dec"
    >
      <MinusIcon class="pointer-events-none size-4" />
    </button>

    <input
      :value="text"
      class="h-9 w-16 select-none rounded-md border border-input bg-transparent text-center text-sm tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      type="text"
      inputmode="numeric"
      autocomplete="off"
      aria-label="购买数量"
      :disabled="props.disabled"
      @input="onInput"
      @blur="onBlur"
      @wheel.prevent
    />

    <button
      type="button"
      class="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-input bg-background text-foreground shadow-xs transition-colors outline-none hover:border-primary/40 hover:bg-primary/10 hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:border-muted disabled:bg-muted/40 disabled:text-muted-foreground disabled:shadow-none disabled:hover:border-muted disabled:hover:bg-muted/40 disabled:hover:text-muted-foreground"
      :disabled="atMax"
      :title="showMaxHint ? `已达上限 ${upper} 件` : '增加数量'"
      aria-label="增加数量"
      @mousedown.prevent
      @click="inc"
    >
      <PlusIcon class="pointer-events-none size-4" />
    </button>
  </div>
</template>
