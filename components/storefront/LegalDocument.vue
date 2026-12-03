<template>
  <main class="flex min-h-screen flex-col bg-muted/30">
    <header class="fixed inset-x-0 top-0 z-50 border-b bg-background/95 backdrop-blur">
      <div class="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-5">
        <a href="/" class="flex min-w-0 items-center gap-2 font-semibold">
          <img :src="brandLogoUrl" :alt="`${site.name} Logo`" class="size-9 shrink-0 rounded-md object-contain" />
          <span class="truncate">{{ site.name }}</span>
        </a>
        <div class="flex shrink-0 items-center gap-2">
          <PublicNav />
        </div>
      </div>
    </header>

    <section class="border-b bg-background pt-16">
      <div class="mx-auto max-w-6xl px-5 py-8">
        <p class="text-xs text-muted-foreground">最后更新：{{ updatedAt }}</p>
        <h1 class="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{{ title }}</h1>
        <p class="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">{{ summary }}</p>
      </div>
    </section>

    <section class="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
      <article class="mx-auto grid max-w-3xl gap-8 rounded-lg border bg-background p-6 sm:p-10">
        <div v-for="section in sections" :key="section.heading" class="grid gap-3">
          <h2 class="text-base font-semibold">{{ section.heading }}</h2>
          <p v-for="paragraph in section.paragraphs" :key="paragraph" class="text-sm leading-7 text-muted-foreground">{{ paragraph }}</p>
        </div>
      </article>
    </section>

    <StorefrontFooter />
  </main>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { usePageContext } from "vike-vue/usePageContext";
import defaultLogo from "@/assets/logo.svg?url";
import PublicNav from "@/components/storefront/PublicNav.vue";
import StorefrontFooter from "@/components/storefront/StorefrontFooter.vue";
import type { LegalSection } from "@/lib/legal-content";

type Site = { name: string; logo: string | null; logoIcon: string | null };

const props = defineProps<{ title: string; summary: string; updatedAt: string; sections: LegalSection[] }>();
const pageContext = usePageContext() as unknown as { site: Site };
const site = pageContext.site;
const brandLogoUrl = computed(() => site?.logo || site?.logoIcon || defaultLogo);
</script>
