<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Input } from '@/components/ui/input';
import { exactTransactionAmount } from '@/components/wallet/decimal-amount';
import { referenceRates, referenceRateStale, retainReferenceRates } from '@/composables/use-reference-rates';
import { convertCnyToUsdt, convertUsdtToCny } from '@/utils/price-conversion';

const props = defineProps<{ modelValue: string; id: string; disabled?: boolean; required?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
const cny = ref('');
const edited = ref(false);
let emittedValue: string | undefined;
const rate = computed(() => referenceRateStale('USDT') ? undefined : referenceRates.USDT.value);
const appliedRate = ref<string>();
let release: (() => void) | undefined;
onMounted(() => { release = retainReferenceRates(); });
onBeforeUnmount(() => release?.());
watch([() => props.modelValue, rate], ([value, quote], previous) => {
  if (previous && value !== previous[0] && value !== emittedValue) { edited.value = false; appliedRate.value = undefined; }
  if (!edited.value && quote) cny.value = convertUsdtToCny(value, String(quote));
}, { immediate: true });
function update(value: string | number) {
  cny.value = String(value);
  edited.value = true;
  appliedRate.value = rate.value ? String(rate.value) : undefined;
  emittedValue = appliedRate.value ? convertCnyToUsdt(cny.value, appliedRate.value) : '';
  emit('update:modelValue', emittedValue);
}
const quoteText = computed(() => appliedRate.value || (rate.value ? String(rate.value) : ''));
</script>

<template>
  <div class="cny-price">
    <div class="price-row"><Input :id="id" :model-value="cny" :disabled="disabled || !rate" inputmode="decimal" autocomplete="off" placeholder="请输入人民币售价" :required="required !== false" aria-label="售价（人民币）" @update:model-value="update" /><output :for="id">≈ {{ exactTransactionAmount(modelValue).value || '—' }} USDT</output></div>
    <small v-if="quoteText">1 USDT ≈ ¥{{ quoteText }}，按输入时汇率折算，以 USDT 结算。</small>
    <small v-if="!rate" role="status">汇率暂不可用，更新后可输入人民币售价。</small>
  </div>
</template>

<style scoped>
.cny-price { display:grid; gap:6px; }.price-row { display:flex; align-items:center; gap:12px; }.price-row input { min-width:100px; }.price-row output { white-space:nowrap; font-variant-numeric:tabular-nums; }small { color:var(--muted); }@media(max-width:700px) { .price-row { flex-wrap:wrap; } }
</style>
