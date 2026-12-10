<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import type { ParameterEvidence } from '@/service/api/listing-draft';
import { uploadAiImage } from '@/service/api/ai';
import { prefillProductImage } from '@/service/api/product';
const props = defineProps<{ parameters: Api.RealProduct.ProductParameter[]; disabled?: boolean; canRecognize?: boolean; evidence?: ParameterEvidence[] }>();
const summaryCount = computed(() => props.parameters.filter(row => row.highlighted).length);
const emit = defineEmits<{ busy: [value:boolean]; 'update:parameters': [value: Api.RealProduct.ProductParameter[]] }>();
const picker = ref<HTMLInputElement>();
const progress = ref('');
const feedback = ref('');
const blank = { groupName: '', name: '', value: '', explanation: '', highlighted: false };
const visibleRows = computed(() => props.parameters.length ? props.parameters : [blank]);
let active = true;
onBeforeUnmount(() => { active = false; });

async function recognize(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  input.value = '';
  if (!files.length || progress.value || props.disabled || !props.canRecognize) return;
  const normalize = (s: string) => s.trim().normalize('NFKC').toLowerCase();
  const notes: string[] = [];
  let added = 0;
  emit('busy', true);
  try {
    for (const [i, file] of files.entries()) {
      if (!active) return;
      progress.value = `识别中 ${i + 1}/${files.length}`;
      try {
        const uploaded = await uploadAiImage(file);
        const result = await prefillProductImage({fileId: uploaded.id, hint: '逐项提取图中可读的参数名称、值、分组。重点参数卡标记为详情摘要。'});
        if (!active) return;
        const rows = [...props.parameters];
        for (const item of result.parameters) {
          if (!item.name?.trim() || !item.value?.trim()) continue;
          const existing = rows.find(row => normalize(row.name) === normalize(item.name)
            && normalize(row.groupName || '基本参数') === normalize(item.groupName || '基本参数'));
          if (existing) {
            if (existing.value.trim() !== item.value.trim()) notes.push(`${item.name}有不同识别值「${item.value}」，保留表单现值。`);
            continue;
          }
          const empty = rows.findIndex(row => !row.name && !row.value && !row.groupName && !row.explanation && !row.highlighted);
          if (empty < 0 && rows.length >= 200) { notes.push('已达 200 项参数上限。'); break; }
          const row = {...item, highlighted: !!item.highlighted && rows.filter(r => r.highlighted).length < 6};
          if (empty >= 0) rows[empty] = row;
          else rows.push(row);
          added++;
        }
        emit('update:parameters', rows);
      } catch {
        notes.push(`「${file.name}」识别失败，可单独重新上传。`);
      }
    }
  } finally {
    progress.value = '';
    feedback.value = [`本次填入 ${added} 项参数。`, ...new Set(notes)].join(' ');
    emit('busy', false);
  }
}
function applySummarySuggestions() {
  if (props.disabled) return;
  const rows = props.parameters.map(row => ({ ...row }));
  const key = (text: string) => text.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  for (const item of props.evidence || []) {
    if (!item.highlighted || rows.filter(row => row.highlighted).length >= 6) continue;
    const existing = rows.find(row => key(row.name) === key(item.name));
    // Keep manually changed values and already selected summary parameters intact.
    if (existing) {
      if (key(existing.value) === key(item.value)) existing.highlighted = true;
    } else if (rows.length < 200) {
      rows.push({ name: item.name, value: item.value, groupName: item.groupName || '基本参数', highlighted: true });
    }
  }
  emit('update:parameters', rows);
}
function change(index: number, field: keyof Api.RealProduct.ProductParameter, value: string | boolean) {
  if (props.disabled) return;
  emit('update:parameters', visibleRows.value.map((row, i) => i === index ? { ...row, [field]: value } : row));
}
function move(index: number, step: number) {
  if (props.disabled || index + step < 0 || index + step >= props.parameters.length) return;
  const rows = [...props.parameters];
  [rows[index], rows[index + step]] = [rows[index + step], rows[index]];
  emit('update:parameters', rows);
}
</script>

<template>
  <section class="paper product-details-editor">
    <header class="parameter-header"><h2>商品参数</h2>
      <button v-if="canRecognize" type="button" class="outline" :disabled="disabled || !!progress" @click="picker?.click()">{{ progress || '上传图片识别' }}</button>
      <input ref="picker" hidden type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif,.avif" @change="recognize" />
    </header>
    <p v-if="feedback && !progress" class="hint" role="status">{{ feedback }}</p>
    <fieldset :disabled="disabled">
      <legend class="sr-only">商品参数</legend>
      <p class="hint">用于详情展示，不影响 SKU 的价格和库存。最多 200 项，按列表顺序展示。</p>
      <p class="hint">详情摘要已选 {{ summaryCount }}/6 项，按参数顺序展示。</p>
      <p v-if="summaryCount > 6" role="alert">摘要最多展示6项，请取消多余勾选后发布；全部参数仍可在参数表中查看。</p>
      <button v-if="evidence?.some(item => item.highlighted)" type="button" class="outline" :disabled="summaryCount >= 6" @click="applySummarySuggestions">应用 AI 摘要建议</button>
      <p v-if="evidence?.some(item => item.highlighted)" class="hint">保留已选摘要和手动修改的参数值，仅补充有图片依据的摘要项。</p>
      <details v-if="evidence?.length" class="parameter-evidence">
        <summary>查看 AI 参数识别依据</summary>
        <ul>
          <li v-for="(item, index) in evidence" :key="index">
            <strong>{{ item.name }}：{{ item.value }}</strong>
            <template v-if="item.sources?.length">
              <p v-for="(source, sourceIndex) in item.sources" :key="sourceIndex">
                参考图{{ source.referenceIndex }}{{ source.region ? '（已圈选区域）' : '' }} · 原文：{{ source.evidence }}
              </p>
            </template>
            <p v-else>识别依据：{{ item.evidence }}</p>
          </li>
        </ul>
      </details>
      <div v-for="(row, index) in visibleRows" :key="index" class="parameter-row">
        <label>分组<input :value="row.groupName" maxlength="64" placeholder="基本参数" @input="change(index, 'groupName', ($event.target as HTMLInputElement).value)" /></label>
        <label>参数名称<input :required="!!parameters.length" :value="row.name" maxlength="64" placeholder="如处理器型号" @input="change(index, 'name', ($event.target as HTMLInputElement).value)" /></label>
        <label>参数值<textarea :required="!!parameters.length" :value="row.value" maxlength="1000" rows="2" placeholder="请输入参数值" @input="change(index, 'value', ($event.target as HTMLTextAreaElement).value)" /></label>
        <label>问号说明<textarea :value="row.explanation" maxlength="500" rows="2" placeholder="选填，解释此参数" @input="change(index, 'explanation', ($event.target as HTMLTextAreaElement).value)" /></label>
        <label class="highlight"><input type="checkbox" :checked="row.highlighted" :disabled="!row.highlighted && summaryCount >= 6" @change="change(index, 'highlighted', ($event.target as HTMLInputElement).checked)" />在详情摘要展示</label>
        <div class="button-row"><button type="button" class="outline" :disabled="index === 0" @click="move(index, -1)">上移</button><button type="button" class="outline" :disabled="index >= parameters.length - 1" @click="move(index, 1)">下移</button><button type="button" class="outline" :disabled="!parameters.length" @click="emit('update:parameters', parameters.filter((_, i) => i !== index))">删除参数</button></div>
      </div>
      <button type="button" class="outline" :disabled="parameters.length >= 200" @click="emit('update:parameters', [...parameters, { groupName: '', name: '', value: '', explanation: '', highlighted: false }])">添加参数</button>
    </fieldset>
  </section>
</template>

<style scoped>
.parameter-header { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:16px; }.parameter-header h2 { margin:0; }
.product-details-editor { margin-bottom:20px; }fieldset { border:0; padding:0; min-width:0; }legend { margin-bottom:12px; }.hint { color:var(--muted); }.parameter-row { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin:16px 0; padding:16px; border:1px solid var(--line); border-radius:8px; }.parameter-row label { display:grid; gap:6px; min-width:0; }input,textarea { width:100%; border:1px solid var(--line); background:var(--paper); color:var(--ink); padding:10px; border-radius:6px; }.parameter-row .highlight { display:flex; align-items:center; }.highlight input { width:auto; }.button-row { flex-wrap:wrap; }@media(max-width:700px) { .parameter-row { grid-template-columns:1fr; } }
.parameter-evidence { margin:12px 0; overflow-wrap:anywhere; }.parameter-evidence summary { cursor:pointer; }.parameter-evidence p { margin:4px 0; color:var(--muted); }.parameter-evidence li { margin:10px 0; }
</style>
