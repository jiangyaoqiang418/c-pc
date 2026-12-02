<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

type Asset = { url: string; role: 'style' | 'composition' | 'identity' | 'facts'; note: string; region?: number[] };
const props = defineProps<{ assets: Asset[]; initial: number }>();
const emit = defineEmits<{ save: [assets: Asset[]]; close: [] }>();
const drafts = ref(props.assets.map(asset => ({ ...asset, region: asset.region?.slice() })));
const index = ref(props.initial);
const current = computed(() => drafts.value[index.value]);
const dialog = ref<HTMLDialogElement>();
const zoom = ref(false);
const selecting = ref(false);
const start = ref<number[]>();
const live = ref<number[]>();
const box = computed(() => live.value || current.value.region);
onMounted(() => dialog.value?.showModal());
function reset() { start.value = undefined; live.value = undefined; }
function select(i: number) { reset(); index.value = i; zoom.value = false; selecting.value = false; }
function point(e: PointerEvent) {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  return [Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)), Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))];
}
function begin(e: PointerEvent) {
  if (!selecting.value || !e.isPrimary || e.button !== 0) return;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  start.value = point(e);
}
function move(e: PointerEvent) {
  if (!start.value || !e.isPrimary) return;
  const [x, y] = point(e), [a, b] = start.value;
  live.value = [Math.min(a,x), Math.min(b,y), Math.abs(a-x), Math.abs(b-y)];
}
function end(e: PointerEvent) {
  if (!e.isPrimary) return;
  move(e);
  if (live.value && live.value[2] >= .02 && live.value[3] >= .02) current.value.region = live.value;
  reset();
}
</script>

<template>
  <dialog ref="dialog" aria-label="编辑参考图片" @cancel.prevent="emit('close')">
    <header><strong>编辑参考图片</strong><button type="button" @click="emit('close')">关闭</button></header>
    <nav aria-label="切换参考图"><button v-for="(item,i) in drafts" :key="i" type="button" :aria-pressed="index === i" @click="select(i)"><img :src="item.url" alt="" />参考图 {{ i+1 }}</button></nav>
    <section>
      <div class="viewer"><div class="sheet" :class="{ zoom, selecting }" @pointerdown="begin" @pointermove="move" @pointerup="end" @pointercancel="reset">
        <img :src="current.url" alt="当前参考图" draggable="false" /><i v-if="box" :style="{left:box[0]*100+'%',top:box[1]*100+'%',width:box[2]*100+'%',height:box[3]*100+'%'}"/>
      </div></div>
      <aside>
        <label>参考用途<select v-model="current.role"><option value="style">整体风格</option><option value="composition">构图排版</option><option value="identity">商品外观</option><option value="facts">参数资料</option></select></label>
        <label>具体参考什么<textarea v-model="current.note" maxlength="500" rows="3" placeholder="例如：参考标题与商品的位置关系" /></label>
        <button type="button" @click="zoom = !zoom">{{ zoom ? '适应窗口' : '放大查看' }}</button>
        <button type="button" :aria-pressed="selecting" @click="selecting = !selecting">{{ selecting ? '完成圈选' : '圈选参考区域' }}</button>
        <small>{{ selecting ? '在图上拖动，框出需要参考的部分。' : current.region ? '仅参考框选区域' : '参考整张图片' }}</small>
        <button v-if="current.region" type="button" @click="current.region = undefined">恢复整图</button>
      </aside>
    </section>
    <footer><button type="button" @click="emit('close')">取消</button><button type="button" @click="emit('save', drafts)">保存参考设置</button></footer>
  </dialog>
</template>

<style scoped>
dialog{margin:auto;color:var(--ink,#172a43);background:var(--paper,#fff);border:1px solid var(--line,#aaa);border-radius:14px;width:min(1040px,94vw);max-height:94dvh;padding:18px;overflow:auto}dialog::backdrop{background:#0009}button,select,textarea{font:inherit;color:inherit;background:var(--paper,#fff);border:1px solid var(--line,#aaa);padding:7px 10px;border-radius:6px}button{cursor:pointer}header,nav,footer{display:flex;align-items:center;gap:8px}header{justify-content:space-between}nav{margin:12px 0;overflow:auto}nav img{width:32px;height:32px;object-fit:contain}nav button{display:flex;align-items:center;gap:6px}button[aria-pressed=true]{outline:2px solid currentColor;outline-offset:-2px}section{display:grid;grid-template-columns:minmax(0,1fr) 210px;gap:16px}.viewer{overflow:auto;height:min(62vh,640px);background:#7772;text-align:center}.sheet{position:relative;display:inline-block;vertical-align:top;line-height:0}.sheet img{display:block;max-width:100%;max-height:min(62vh,640px);width:auto;height:auto}.sheet.zoom{width:150%}.sheet.zoom img{width:100%;max-height:none}.selecting{touch-action:none;cursor:crosshair;user-select:none}.sheet i{position:absolute;border:2px solid #2684ff;background:#2684ff28;pointer-events:none;box-sizing:border-box}aside,label{display:grid;gap:8px;align-content:start}footer{justify-content:flex-end;margin-top:14px}@media(max-width:650px){section{grid-template-columns:1fr}.viewer{height:35dvh}.sheet img{max-height:35dvh}}
</style>
