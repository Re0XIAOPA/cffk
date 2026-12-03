<template>
  <slot />
  <SupportChatWidget />
  <Toaster rich-colors position="top-right" :offset="16" />
</template>

<script setup lang="ts">
import { Toaster } from "vue-sonner";
import SupportChatWidget from "@/components/storefront/SupportChatWidget.vue";
import "vue-sonner/style.css";
import "./tailwind.css";
</script>
