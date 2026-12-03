<template>
  <LegalDocument v-bind="doc" />
</template>

<script lang="ts" setup>
import LegalDocument from "@/components/storefront/LegalDocument.vue";
import { legalDoc } from "@/lib/legal-content";

const doc = legalDoc("security");
</script>
