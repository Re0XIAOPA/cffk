<template>
  <footer>
    <div class="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center">
      <nav class="flex flex-wrap items-center gap-x-4 gap-y-1" aria-label="法律与服务条款">
        <a v-for="link in legalLinks" :key="link.href" :href="link.href" class="hover:text-foreground hover:underline">{{ link.label }}</a>
      </nav>
      <p class="whitespace-pre-wrap sm:ml-auto sm:text-right">{{ footerText }}</p>
    </div>
  </footer>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { usePageContext } from "vike-vue/usePageContext";

import { useStorefrontPreferences } from "@/lib/storefront-preferences";
import { pickLocalizedText, type LocalizedText } from "@/lib/i18n/localized-text";

type Site = {
  footerText: LocalizedText;
};

const legalLinks = [
  { label: "隐私政策", href: "/privacy" },
  { label: "服务条款", href: "/terms" },
  { label: "安全政策", href: "/security" },
];

const pageContext = usePageContext() as unknown as { site: Site };
const site = pageContext.site;
const { locale } = useStorefrontPreferences();
const footerText = computed(() => pickLocalizedText(site.footerText, locale.value));
</script>
