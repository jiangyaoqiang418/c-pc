<script setup lang="ts">
import { useRouter } from 'vue-router';
import { nextTick, ref, onMounted, onBeforeUnmount } from 'vue';
import { DialogRoot, DialogTrigger, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription, DialogClose } from 'reka-ui';
import ReferenceRateTicker from './reference-rate-ticker.vue';
import UmIcon from '@/components/common/um-icon.vue';
import V47SheetGrip from '@/components/common/v47-sheet-grip.vue';

import { fetchVisitorLocation } from '@/service/api/address';
const location = ref('正在定位…');
const locationRequest = new AbortController();
onMounted(async () => {
  try {
    const result = await fetchVisitorLocation(locationRequest.signal);
    location.value = ['未知', '本机', '内网'].includes(result.location) ? '位置未知' : result.location;
  } catch { if (!locationRequest.signal.aborted) location.value = '位置暂不可用'; }
});
onBeforeUnmount(() => locationRequest.abort());
const router = useRouter();
const regionOpen = ref(false);
function restoreRegionFocus(event: Event) {
  event.preventDefault();
  void nextTick(() => {
    const trigger = document.querySelector<HTMLButtonElement>('[data-region-trigger]');
    const main = document.getElementById('main-content');
    const target = trigger?.getClientRects().length && getComputedStyle(trigger).visibility !== 'hidden' ? trigger : main;
    if (target === main && main && !main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    target?.focus({ preventScroll:true });
  });
}
function manageAddress() { regionOpen.value = false; void router.push('/address'); }
</script>

<template>
  <ReferenceRateTicker class="utility-bar">
    <template #utilities><div class="rate-utilities"><DialogRoot v-model:open="regionOpen"><DialogTrigger as-child><button data-region-trigger type="button"><UmIcon name="pin" />{{ location }}</button></DialogTrigger><DialogPortal force-mount><Transition name="modal"><DialogOverlay v-if="regionOpen" force-mount class="modal-overlay region-overlay v47-reference-mask"><DialogContent force-mount as="section" class="um-dialog dialog region-dialog v47-reference-dialog" @close-auto-focus="restoreRegionFocus"><V47SheetGrip :open="regionOpen" @dismiss="regionOpen = false" /><header class="um-dialog-header"><DialogTitle as="h2" class="um-dialog-title">当前位置</DialogTitle><DialogClose as-child><button type="button" class="dialog-close icon-btn region-close" aria-label="关闭对话框"><UmIcon name="close" /></button></DialogClose></header><div class="um-dialog-body"><DialogDescription as="p">{{ location }} · 根据 IP 估算，配送以结算时的收货地址为准。</DialogDescription></div><footer class="um-dialog-footer"><button type="button" class="primary region-confirm" @click="manageAddress">管理收货地址</button></footer></DialogContent></DialogOverlay></Transition></DialogPortal></DialogRoot><span>中文 / USDT</span><button type="button" @click="router.push('/help')">帮助中心</button></div></template>
  </ReferenceRateTicker>
</template>

<style scoped src="../product/v47-detail-dialog-adapter.css"></style>
<style scoped>
.region-dialog { z-index:171; width:540px; max-width:calc(100vw - 48px); }
.region-overlay { z-index:170; }
.region-confirm { width:auto; }
</style>
