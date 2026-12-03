<script setup lang="ts">
import { ref, watch } from "vue";
import { MinusIcon, PlusIcon } from "@lucide/vue";
import { Button } from "@/components/ui/button";

const props = withDefaults(defineProps<{ modelValue: number; min?: number; max: number; disabled?: boolean }>(), { min: 1, disabled: false });
const emit = defineEmits<{ "update:modelValue": [value: number] }>();

const text = ref(String(props.modelValue));
watch(() => props.modelValue, (value) => { if (text.value !== String(value)) text.value = String(value); }, { immediate: true });

function clamp(value: number) {
  const safe = Number.isFinite(value) ? Math.trunc(value) : props.min;
  return Math.min(props.max, Math.max(props.min, safe));
}
function commit(value: number) {
  const next = clamp(value);
  text.value = String(next);
  emit("update:modelValue", next);
}
function step(delta: number) {
  if (props.disabled) return;
  commit(props.modelValue + delta);
}
function onInput(event: Event) {
  const digits = (event.target as HTMLInputElement).value.replace(/[^\d]/g, "");
  if (digits === "") { text.value = ""; return; }
  const raw = Number(digits);
  const next = clamp(raw);
  // 只在超出上下限时才改写输入框内容，避免输入过程中光标跳动
  text.value = raw === next ? String(raw) : String(next);
  emit("update:modelValue", next);
}
function onBlur() { commit(props.modelValue); }
</script>

<template>
  <div class="flex select-none items-center gap-1.5" @selectstart.prevent @wheel.prevent>
    <Button type="button" variant="outline" size="icon" class="size-9 shrink-0" :disabled="props.disabled || props.modelValue <= props.min" aria-label="减少数量" @click.prevent="step(-1)">
      <MinusIcon class="pointer-events-none size-4" />
    </Button>
    <input
      :value="text"
      class="h-9 w-20 select-none rounded-md border bg-transparent text-center text-sm tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
      type="text"
      inputmode="numeric"
      autocomplete="off"
      aria-label="购买数量"
      :disabled="props.disabled"
      @input="onInput"
      @blur="onBlur"
      @wheel.prevent
    />
    <Button type="button" variant="outline" size="icon" class="size-9 shrink-0" :disabled="props.disabled || props.modelValue >= props.max" aria-label="增加数量" @click.prevent="step(1)">
      <PlusIcon class="pointer-events-none size-4" />
    </Button>
  </div>
</template>
