<script setup lang="ts">
import {plainTextToRichText} from "@/utils/rich-text";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Stage, Layer, Rect, Text as KText, Line, Transformer } from 'vue-konva';
import type Konva from 'konva';
import CanvasImage from './canvas-image.vue';
import DesignWorkbench from './design-workbench.vue';
import DetailScene from './detail-scene.vue';
import { imagePage, blankPage, newDocument, palette, parseScene, textLines, uid } from './scene';
import * as api from '@/service/api/detail-studio';
import { uploadFile } from '@/service/api/product';
import { pageFingerprint, fullPageImage, canReuseOriginal } from './export-cache';

const props = defineProps<{ initialTask?: {id:string;title:string}; initialIntroduction?:string; loadCapability?: () => Promise<Api.DetailStudio.Capability>; modelValue?: string; revisionId?: string; documentKey?: string; title: string; productImages?: string[]; productParameters?: Api.RealProduct.ProductParameter[]; productContext?: Record<string, unknown>; disabled?: boolean }>();
const emit = defineEmits<{ change: [value: { sourceJson: string; designRevisionId?: string; designDocumentKey: string; description?: string }]; busy: [value: boolean] }>();
const doc = ref(parseScene(props.modelValue) || newDocument());
if (!props.modelValue && props.initialTask) {
  doc.value.studioBinding = props.initialTask;
  doc.value.introduction = props.initialIntroduction;
}
const documentKey = ref(props.documentKey || uid());
const revision = ref(props.revisionId);
const saved = ref(props.modelValue || '');
const index = ref(0), selectedId = ref(''), tool = ref<'select' | 'draw'>('select');
const page = computed(() => doc.value.pages[index.value] || doc.value.pages[0]);
const selected = computed(() => page.value.nodes.find(n => n.id === selectedId.value));
const history = ref<string[]>([]), future = ref<string[]>([]);
const stage = ref<{ getNode(): Konva.Stage }>(), transformer = ref<{ getNode(): Konva.Transformer }>();
const editorView = ref<'design' | 'canvas'>(props.modelValue ? 'canvas' : 'design');
const error = ref(''), busy = ref(false), preview = ref(false), mobile = ref(false);
const canvasHost = ref<HTMLElement>(), scale = ref(.65);
const fileInput = ref<HTMLInputElement>();
let replaceImageId = '';
function chooseImage(replace = false) { replaceImageId = replace ? selectedId.value : ''; fileInput.value?.click(); }
const capability = ref<Api.DetailStudio.Capability>();
const brush = ref('#b9c8ff'), brushSize = ref(8);
let alive = true, observer: ResizeObserver | undefined, drawing: Api.DetailStudio.Node | undefined;
function publish() { emit('change', { sourceJson: JSON.stringify(doc.value), designRevisionId: revision.value, designDocumentKey: documentKey.value }); }
function remember() { history.value.push(JSON.stringify(doc.value)); if (history.value.length > 40) history.value.shift(); future.value = []; }
function mutate(action: () => void) { if (props.disabled || busy.value) return; remember(); action(); publish(); }
function undo() { const previous = history.value.pop(); if (!previous) return; future.value.push(JSON.stringify(doc.value)); doc.value = JSON.parse(previous); selectedId.value = ''; publish(); }
function redo() { const next = future.value.pop(); if (!next) return; history.value.push(JSON.stringify(doc.value)); doc.value = JSON.parse(next); selectedId.value = ''; publish(); }
function addNode(type: Api.DetailStudio.Node['type']) {
  mutate(() => { const n: Api.DetailStudio.Node = { id: uid(), type, x: 55, y: 75, width: 640, height: type === 'text' ? 130 : 240, rotation: 0, fill: palette[doc.value.theme].text, text: '输入商品卖点', fontSize: 42, align: 'left' }; page.value.nodes.push(n); selectedId.value = n.id; });
}
function applyTheme(event: Event) { const theme = (event.target as HTMLSelectElement).value as Api.DetailStudio.Document['theme']; mutate(() => { doc.value.theme = theme; for (const p of doc.value.pages) { p.background = palette[doc.value.theme].background; for (const n of p.nodes) if (n.type === 'text') n.fill = palette[doc.value.theme].text; } }); }
function unifyTransitions() { mutate(() => { for (const p of doc.value.pages) { p.background = palette[doc.value.theme].background; for (const n of p.nodes) { if (n.type === 'image') n.edgeFade = .12; } } }); }
function appendPages(pages:Api.DetailStudio.Page[], task?:string) {
  mutate(()=>{ if(doc.value.pages.length===1 && !doc.value.pages[0].nodes.length)doc.value.pages=[];
    doc.value.pages.push(...pages); if(task)doc.value.appliedTask=task; index.value=doc.value.pages.length-1;
  });
}
function addPage() { if (doc.value.pages.length >= 12) return; mutate(() => { doc.value.pages.push(blankPage(doc.value.theme)); index.value = doc.value.pages.length - 1; selectedId.value = ''; }); }
function movePage(offset: number) { const to = index.value + offset; if (to < 0 || to >= doc.value.pages.length) return; mutate(() => { const [p] = doc.value.pages.splice(index.value, 1); doc.value.pages.splice(to, 0, p); index.value = to; }); }
function deletePage() { if (doc.value.pages.length < 2) return; mutate(() => { doc.value.pages.splice(index.value, 1); index.value = Math.max(0, index.value - 1); selectedId.value = ''; }); }
function duplicatePage() { if (doc.value.pages.length >= 12) return; mutate(() => { const copy = JSON.parse(JSON.stringify(page.value)) as Api.DetailStudio.Page; copy.id = uid(); copy.nodes.forEach(n => n.id = uid()); doc.value.pages.splice(index.value + 1, 0, copy); index.value++; }); }
function removeNode() { mutate(() => { page.value.nodes = page.value.nodes.filter(n => n.id !== selectedId.value); selectedId.value = ''; }); }
function moveLayer(offset: number) { mutate(() => { const at = page.value.nodes.findIndex(n => n.id === selectedId.value), to = at + offset; if (at < 0 || to < 0 || to >= page.value.nodes.length) return; const [n] = page.value.nodes.splice(at, 1); page.value.nodes.splice(to, 0, n); }); }
function select(event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) { if (tool.value === 'draw') return; selectedId.value = event.target.id(); }
function transform(event: Konva.KonvaEventObject<Event>) {
  const target = event.target, node = page.value.nodes.find(n => n.id === target.id()); if (!node) return;
  remember(); node.x = target.x(); node.y = target.y(); node.rotation = target.rotation();
  node.width = Math.max(20, target.width() * target.scaleX()); node.height = Math.max(20, target.height() * target.scaleY()); target.scaleX(1); target.scaleY(1); publish();
}
function pointerDown() {
  if (tool.value !== 'draw' || props.disabled || busy.value) return;
  const point = stage.value?.getNode().getPointerPosition(); if (!point) return;
  remember(); selectedId.value = ''; drawing = { id: uid(), type: 'path', x: 0, y: 0, width: 750, height: page.value.height, rotation: 0, fill: 'none', stroke: brush.value, strokeWidth: brushSize.value, points: [point.x / scale.value, point.y / scale.value] };
  page.value.nodes.push(drawing); drawing = page.value.nodes[page.value.nodes.length - 1];
}
function pointerMove() { if (!drawing) return; const point = stage.value?.getNode().getPointerPosition(); if (point && (drawing.points?.length || 0) < 12000) { drawing.points!.push(point.x / scale.value, point.y / scale.value); doc.value = { ...doc.value }; } }
function pointerUp() { if (drawing) { drawing = undefined; publish(); } }
watch([selectedId, index, tool], async () => { await nextTick(); const target = selectedId.value ? stage.value?.getNode().findOne('#' + selectedId.value) : undefined; transformer.value?.getNode().nodes(target && selected.value?.type !== 'path' && !selected.value?.locked && tool.value === 'select' ? [target] : []); });
watch(() => props.modelValue, value => { if (value && value !== JSON.stringify(doc.value)) { doc.value = parseScene(value)!; index.value = 0; selectedId.value = ''; } });
async function run(action: () => Promise<void>) { if (busy.value || props.disabled) return; busy.value = true; emit('busy', true); error.value = ''; try { await action(); } catch (e) { error.value = e instanceof Error ? e.message : '操作失败'; throw e; } finally { busy.value = false; emit('busy', false); } }
async function upload(event: Event) {
  const files = Array.from((event.target as HTMLInputElement).files || []); (event.target as HTMLInputElement).value = '';
  const target = replaceImageId ? page.value.nodes.find(node => node.id === replaceImageId) : undefined;
  await run(async () => {
    const blank = doc.value.pages.length === 1 && !doc.value.pages[0].nodes.length;
    if (!target && files.length > 12 - (blank ? 0 : doc.value.pages.length)) throw new Error('详情图最多12屏');
    remember();
    for (const file of target ? files.slice(0,1) : files) {
      const {url} = await uploadFile(file,'PRODUCT');
      if (!alive) return;
      if (target) {
        target.src = url;
        target.cropX = target.cropY = 0;
        target.cropWidth = target.cropHeight = 1;
      } else {
        const nextPage = await imagePage(url);
        if (!alive) return;
        if (doc.value.pages.length === 1 && !doc.value.pages[0].nodes.length) doc.value.pages.splice(0,1);
        doc.value.pages.push(nextPage);
        index.value = doc.value.pages.length - 1;
        selectedId.value = '';
      }
      publish();
    }
  }).catch(() => {});
}
const exported = new Map<string, string>();
let pendingSave: Promise<string | undefined> | undefined;
async function exportDescription(snapshot: Api.DetailStudio.Document): Promise<string> {
  // Raster output uses the exact same SVG renderer as storefront and preview.
  const host = document.createElement('div'); document.body.appendChild(host);
  const { createApp, h } = await import('vue'); const app = createApp({ render: () => h(DetailScene, { document: snapshot }) });
  host.style.cssText = 'position:fixed;left:-20000px;width:750px'; app.mount(host); await nextTick();
  try {
    const urls: string[] = [];
    const svgs = Array.from(host.querySelectorAll<SVGSVGElement>('.detail-scenes > svg'));
    for (let i = 0; i < svgs.length; i++) {
      const svg = svgs[i], currentPage = snapshot.pages[i];
      const fingerprint = await pageFingerprint(currentPage);
      const cached = exported.get(fingerprint) || (currentPage.exportAsset?.fingerprint === fingerprint ? currentPage.exportAsset.url : undefined);
      if (cached) { currentPage.exportAsset = { fingerprint, url: cached }; urls.push(cached); continue; }
      const original = fullPageImage(currentPage);
      if (original && await canReuseOriginal(original, currentPage)) {
        exported.set(fingerprint, original); currentPage.exportAsset = { fingerprint, url: original }; urls.push(original); continue;
      }
      for (const img of Array.from(svg.querySelectorAll('image'))) {
        const response = await fetch(img.getAttribute('href')!, { mode: 'cors' }); if (!response.ok) throw new Error('图片读取失败，请检查存储跨域配置');
        const blob = await response.blob(); const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob); }); img.setAttribute('href', data);
      }
      svg.setAttribute('width', '750'); svg.setAttribute('height', String(svg.viewBox.baseVal.height));
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
      try {
        const image = new Image(); image.src = url; await image.decode(); const canvas = document.createElement('canvas'); canvas.width = 1500; canvas.height = svg.viewBox.baseVal.height * 2;
        const ctx = canvas.getContext('2d')!; ctx.fillStyle = svg.style.background; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('画布导出失败')), 'image/webp', .9));
        const uploaded = await uploadFile(new File([blob], 'detail.webp', { type: 'image/webp' }), 'PRODUCT');
        // Retain every successful export even if a later page or revision save fails.
        exported.set(fingerprint, uploaded.url); currentPage.exportAsset = { fingerprint, url: uploaded.url }; urls.push(uploaded.url);
      } finally { URL.revokeObjectURL(url); }
    }
    return (snapshot.introduction ? plainTextToRichText(snapshot.introduction) : "") + urls.map(url => `<p><img src="${url.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" alt="商品详情" /></p>`).join('');
  } finally { app.unmount(); host.remove(); }
}
function save(): Promise<string | undefined> {
  if (pendingSave) return pendingSave;
  if (busy.value || props.disabled) return Promise.reject(new Error('画布正在处理，请稍后保存'));
  if (revision.value && saved.value === JSON.stringify(doc.value)) return Promise.resolve(revision.value);
  pendingSave = run(async () => {
    try {
      const before = JSON.stringify(doc.value);
      const snapshot = JSON.parse(before) as Api.DetailStudio.Document;
      const description = await exportDescription(snapshot); const sourceJson = JSON.stringify(snapshot);
      if (JSON.stringify(doc.value) !== before) throw new Error('导出期间画布有修改，请重新保存；已完成的图片将复用');
      let result: Api.DetailStudio.Revision;
      try {
        result = await api.saveDetailRevision({ documentKey: documentKey.value, parentId: revision.value, sourceJson, description });
      } catch (e) {
        if (!(e instanceof Error) || !e.message.includes('画布已在其他窗口更新')) throw e;
        // Preserve both histories: a stale editor saves a separate document, never
        // overwrites the newer revision, and reuses the files just exported.
        documentKey.value = uid(); revision.value = undefined;
        result = await api.saveDetailRevision({ documentKey: documentKey.value, sourceJson, description });
      }
      revision.value = result.id; saved.value = sourceJson;
      if (JSON.stringify(doc.value) === before) {
        doc.value = snapshot;
        emit('change', { sourceJson, designRevisionId: result.id, designDocumentKey: documentKey.value, description });
      } else { publish(); throw new Error('画布新增修改尚未保存，请再次保存；已有图片将复用'); }
    } catch (e) { publish(); throw e; }
  }).then(() => revision.value).finally(() => { pendingSave = undefined; });
  return pendingSave;
}
onMounted(async () => {
  observer = new ResizeObserver(entries => scale.value = Math.min(1, Math.max(.25, (entries[0].contentRect.width - 24) / 750))); if (canvasHost.value) observer.observe(canvasHost.value);
  try {
    capability.value = await (props.loadCapability ? props.loadCapability() : api.fetchDetailCapability());
    if (props.revisionId) {
      const initialRevision = props.revisionId;
      const r = await api.fetchDetailRevision(initialRevision);
      if (alive && revision.value === initialRevision && !busy.value) {
        documentKey.value = r.documentKey;
        const previous = parseScene(r.sourceJson);
        const html = document.createElement('div'); html.innerHTML = r.description;
        const urls = Array.from(html.querySelectorAll('img'), img => img.getAttribute('src') || '');
        if (previous && urls.length === previous.pages.length && urls.every(Boolean)) {
          for (let i = 0; i < urls.length; i++) exported.set(await pageFingerprint(previous.pages[i]), urls[i]);
        }
      }
    }
  } catch (e) { if (alive) error.value = (e as Error).message; }
});
watch(canvasHost, element => { observer?.disconnect(); if (element) observer?.observe(element); });
onBeforeUnmount(() => { alive = false; observer?.disconnect(); });
defineExpose({ save });
</script>
<template>
  <div class="studio">
    <header class="studio-header"><div><strong>商品详情设计工作室</strong><small>750px 设计宽度 · 顾客端等比展示 · 源图层可再次编辑</small></div><button type="button" @click="editorView = 'canvas'; preview = !preview">{{ preview ? '返回编辑' : '预览详情' }}</button><button type="button" :disabled="busy || disabled" @click="save().catch(() => {})">{{ busy ? '正在处理…' : '保存画布' }}</button></header>
    <label v-if="doc.introduction !== undefined">商品简介<textarea v-model="doc.introduction" maxlength="600" :disabled="disabled || busy" @input="publish"/></label>
    <nav class="controls"><button type="button" :class="{ active: editorView === 'design' }" @click="editorView = 'design'">工作台</button><button type="button" :class="{ active: editorView === 'canvas' }" @click="editorView = 'canvas'">画布编辑与预览</button></nav>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div v-show="editorView === 'canvas'" class="controls" :inert="busy || disabled"><label>展示方式 <select v-model="doc.mode" :disabled="disabled || busy" @change="publish"><option value="mixed">图片＋可读文字</option><option value="image">纯图片</option></select></label><button type="button" @click="mobile = !mobile">{{ mobile ? '切换 PC' : '检查 H5' }}</button><button type="button" @click="unifyTransitions">统一整页衔接</button><span>{{ saved === JSON.stringify(doc) ? '已保存' : '有未保存修改' }}</span></div>
    <div v-if="preview" v-show="editorView === 'canvas'" class="scene-preview" :class="{ mobile }"><DetailScene :document="doc" /></div>
    <div v-else v-show="editorView === 'canvas'" class="workspace" :inert="busy || disabled">
      <aside class="pages"><button v-for="(p, i) in doc.pages" :key="p.id" type="button" :class="{ active: index === i }" @click="index = i; selectedId = ''">{{ String(i + 1).padStart(2, '0') }} / {{ p.height }}px</button><button type="button" @click="addPage">＋ 添加画布</button><button type="button" @click="duplicatePage">复制本屏</button><button type="button" @click="movePage(-1)">上移</button><button type="button" @click="movePage(1)">下移</button><button type="button" @click="deletePage">删除本屏</button></aside>
      <div ref="canvasHost" class="canvas-host"><nav class="tools"><button type="button" @click="tool = 'select'" :class="{ active: tool === 'select' }">选择</button><button type="button" @click="addNode('text')">文字</button><button type="button" @click="chooseImage()">上传图片</button><button type="button" @click="addNode('rect')">色块</button><button type="button" @click="tool = 'draw'" :class="{ active: tool === 'draw' }">画笔</button><button type="button" :disabled="!history.length" @click="undo">撤销</button><button type="button" :disabled="!future.length" @click="redo">重做</button></nav>
        <input ref="fileInput" type="file" accept="image/*,image/avif,.avif" multiple hidden @change="upload" />
        <div :style="{ pointerEvents: disabled || busy ? 'none' : undefined }"><Stage ref="stage" :config="{ width: 750 * scale, height: page.height * scale, scaleX: scale, scaleY: scale }" @mousedown="pointerDown" @mousemove="pointerMove" @mouseup="pointerUp" @mouseleave="pointerUp" @touchstart="pointerDown" @touchmove="pointerMove" @touchend="pointerUp">
          <Layer><Rect :config="{ width: 750, height: page.height, fill: page.background }" @click="selectedId = ''" />
            <template v-for="node in page.nodes" :key="node.id">
              <CanvasImage v-if="node.type === 'image'" :node="node" :background="page.background" :draggable="tool === 'select' && !node.locked" @click="select" @tap="select" @dragend="transform" @transformend="transform" />
              <KText v-else-if="node.type === 'text'" :config="{ ...node, text: textLines(node).join('\n'), fontFamily: 'Arial, sans-serif', wrap: 'none', lineHeight: 1.25, draggable: tool === 'select' && !node.locked }" @click="select" @tap="select" @dragend="transform" @transformend="transform" />
              <Rect v-else-if="node.type === 'rect'" :config="{ ...node, cornerRadius: 16, draggable: tool === 'select' && !node.locked }" @click="select" @tap="select" @dragend="transform" @transformend="transform" />
              <Line v-else :config="{ ...node, lineCap: 'round', lineJoin: 'round', draggable: tool === 'select' && !node.locked }" @click="select" @tap="select" @dragend="transform" />
            </template><Transformer ref="transformer" :config="{ flipEnabled: false }" />
          </Layer>
        </Stage></div>
      </div>
      <aside class="properties"><label>画笔颜色<input v-model="brush" type="color" /></label><label>笔刷粗细<input v-model.number="brushSize" type="range" min="2" max="40" /></label>
        <template v-if="selected"><h4>图层属性</h4><template v-if="selected.type === 'image'"><button type="button" @click="chooseImage(true)">替换图片</button><label>图片上下边缘融合<input :value="selected.edgeFade || 0" type="range" min="0" max="0.2" step="0.01" @focus="remember" @input="selected.edgeFade = Number(($event.target as HTMLInputElement).value); publish()" /></label><label>水平裁剪起点<input v-model.number="selected.cropX" type="range" min="0" :max="1 - (selected.cropWidth || 1)" step="0.01" @change="publish" /></label><label>垂直裁剪起点<input v-model.number="selected.cropY" type="range" min="0" :max="1 - (selected.cropHeight || 1)" step="0.01" @change="publish" /></label><label>保留宽度比例<input :value="selected.cropWidth || 1" type="range" min="0.1" max="1" step="0.01" @input="selected.cropWidth = Number(($event.target as HTMLInputElement).value); selected.cropX = 0; publish()" /></label><label>保留高度比例<input :value="selected.cropHeight || 1" type="range" min="0.1" max="1" step="0.01" @input="selected.cropHeight = Number(($event.target as HTMLInputElement).value); selected.cropY = 0; publish()" /></label></template><label v-if="selected.type === 'text'">文字<textarea v-model="selected.text" @focus="remember" @input="publish" /></label><label v-if="selected.type === 'text'">字号<input v-model.number="selected.fontSize" type="number" min="16" max="150" @change="publish" /></label><label>颜色<input v-model="selected.fill" type="color" @change="publish" /></label><label>宽度<input v-model.number="selected.width" type="number" min="20" max="750" @change="publish" /></label><label>高度<input v-model.number="selected.height" type="number" min="20" max="2400" @change="publish" /></label><label><input v-model="selected.locked" type="checkbox" @change="publish" /> 锁定图层</label><button type="button" @click="moveLayer(1)">上移图层</button><button type="button" @click="moveLayer(-1)">下移图层</button><button type="button" @click="removeNode">删除图层</button></template>
        <p v-else>选择图层后编辑。文字建议不小于 28px，保证手机可读。</p>
      </aside>
    </div>
    <DesignWorkbench v-show="editorView === 'design'" :enabled="!!capability?.enabled" :title="title" :images="productImages || []" :facts="JSON.stringify({ ...productContext,parameters:productParameters })" :binding="doc.studioBinding" :pages="doc.pages" :references="doc.workbenchReferences || []" :applied="doc.appliedTask" :disabled="disabled || busy" @busy="emit('busy',$event)" @bind="v=>{doc.studioBinding=v;publish()}" @refs="v=>{doc.workbenchReferences=v;publish()}" @append="appendPages" @order="(a,b)=>mutate(()=>{const [p]=doc.pages.splice(a,1);doc.pages.splice(b,0,p);index=b})" @replace="(i,p)=>mutate(()=>{doc.pages[i]=p})" @remove="i=>mutate(()=>{doc.pages.splice(i,1);if(!doc.pages.length)doc.pages.push(blankPage(doc.theme));index=Math.min(index,doc.pages.length-1)})" />
  </div>
</template>
<style scoped>
.reference-thumbnails { display:flex; flex-wrap:wrap; gap:8px; margin:8px 0; }.reference-thumbnails button { display:grid; gap:4px; }.reference-thumbnails img { width:80px; height:80px; object-fit:contain; }
.studio{border:1px solid var(--line,#ddd);border-radius:14px;overflow:hidden;background:var(--paper,#fff)}.studio-header,.controls,.tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:14px;border-bottom:1px solid var(--line,#ddd)}.studio-header>div{flex:1}.studio-header small{display:block;margin-top:6px;color:var(--muted,#777)}button,select,input,textarea{border:1px solid var(--line,#ddd);border-radius:7px;padding:8px;background:var(--paper,#fff);color:inherit}button{cursor:pointer;font-size:12px}button:disabled{opacity:.45;cursor:not-allowed}button.active{background:#d9e5f6;color:#162c46}.workspace{display:grid;grid-template-columns:110px minmax(200px,1fr) 170px}.pages,.properties{padding:12px;display:flex;flex-direction:column;gap:10px;border-right:1px solid var(--line,#ddd)}.properties{border-left:1px solid var(--line,#ddd);border-right:0}label{display:flex;flex-direction:column;gap:6px;font-size:12px}label input,label textarea{min-width:0;width:100%}.canvas-host{min-width:0;max-height:850px;overflow:auto;background:#e5e7eb;padding-bottom:20px}.canvas-host :deep(.konvajs-content){margin:12px auto;box-shadow:0 8px 24px #0002}.tools{position:sticky;top:0;background:var(--paper,#fff);z-index:2;padding:8px}.properties textarea{min-height:110px}.properties p,.ai-panel p{font-size:12px;color:var(--muted,#777);line-height:1.7}.scene-preview{max-width:750px;margin:20px auto}.scene-preview.mobile{width:375px;max-width:100%}.error{padding:12px;color:#9c2020;background:#fff0ed}.ai-panel{padding:18px;border-top:1px solid var(--line,#ddd)}.ai-fields{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0}.ai-fields textarea{min-height:100px}.ai-panel button{margin-right:10px}.controls span{font-size:12px;color:#777}.controls label{flex-direction:row;align-items:center}@media(max-width:800px){.workspace{grid-template-columns:1fr}.pages{flex-direction:row;overflow:auto}.properties{display:grid;grid-template-columns:1fr 1fr}.ai-fields{grid-template-columns:1fr}}
</style>
