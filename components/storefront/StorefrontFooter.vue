<template>
  <footer>
    <div class="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
      <p class="whitespace-pre-wrap">{{ footerText }}</p>
      <nav class="flex flex-wrap items-center gap-x-4 gap-y-1" aria-label="法律与服务条款">
        <a v-for="link in legalLinks" :key="link.href" :href="link.href" class="hover:text-foreground hover:underline">{{ link.label }}</a>
      </nav>
      <DropdownMenu v-if="supportContacts.length > 1">
        <DropdownMenuTrigger as-child>
          <Button type="button" variant="outline" size="sm">
            <HeadphonesIcon data-icon="inline-start" />
            {{ messages.storefront.contactSupport }}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="min-w-44">
          <DropdownMenuItem v-for="contact in supportContacts" :key="`${contact.label}-${contact.href}`" as-child>
            <a :href="contact.href" v-bind="externalAttrs(contact.href)">{{ contact.label }}</a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <a v-else-if="supportContacts[0]" :href="supportContacts[0].href" class="hover:text-foreground hover:underline" v-bind="externalAttrs(supportContacts[0].href)">
        {{ supportContacts[0].label }}
      </a>
    </div>
  </footer>
</template>

<script lang="ts" setup>
import { computed } from "vue";
import { HeadphonesIcon } from "@lucide/vue";
import { usePageContext } from "vike-vue/usePageContext";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useStorefrontPreferences } from "@/lib/storefront-preferences";
import { pickLocalizedText, type LocalizedText } from "@/lib/i18n/localized-text";

type Site = {
  supportContact: LocalizedText;
  footerText: LocalizedText;
};

const legalLinks = [
  { label: "隐私政策", href: "/privacy" },
  { label: "服务条款", href: "/terms" },
  { label: "安全政策", href: "/security" },
];

type SupportContact = {
  label: string;
  href: string;
};

const pageContext = usePageContext() as unknown as { site: Site };
const site = pageContext.site;
const { messages, locale } = useStorefrontPreferences();
const footerText = computed(() => pickLocalizedText(site.footerText, locale.value));
const supportContacts = computed<SupportContact[]>(() => pickLocalizedText(site.supportContact, locale.value)
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean)
  .map((line) => {
    const separatorIndex = line.indexOf("|");
    const label = separatorIndex >= 0 ? line.slice(0, separatorIndex).trim() : line;
    const address = separatorIndex >= 0 ? line.slice(separatorIndex + 1).trim() : line;
    if (!label || !address) return null;
    return { label, href: address.includes(":") ? address : `mailto:${address}` };
  })
  .filter((contact): contact is SupportContact => contact !== null));
function externalAttrs(href: string) {
  return href.startsWith("/") ? {} : { target: "_blank", rel: "noopener noreferrer" };
}
</script>
