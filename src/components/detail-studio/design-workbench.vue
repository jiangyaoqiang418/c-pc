<script setup lang="ts">
import { imageUploadType } from '@/utils/avif-upload';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as api from '@/service/api/detail-studio';
import { uploadFile } from '@/service/api/product';
import ReferenceEditor from './reference-editor.vue';
import { uid } from './scene';

type Asset = { url: string; role: 'identity' | 'style' | 'composition' | 'facts'; note: string; region?: number[] };
type Candidate = { id: string; label: string; page: Api.DetailStudio.Page };
type Result = Api.DetailStudio.Document & { workflow: string; phase: string; productSnapshot?: { brief: string; language: string; count: number; referenceAssets?: Asset[]; referenceLinks?: string[] }; lockedScreens?: number[]; plan: { referenceSummary: string; screens: { title: string; visualGoal: string; size: string; referenceUse: string }[] }; candidates: Record<string, Candidate[]>; warnings?: string[]; campaignReview?: { summary: string; repairs: { screen: number; instruction: string }[] } };
const props = defineProps<{ title: string; documentKey: string; images: string[]; facts: string; binding?: { id: string; title: string }; disabled?: boolean }>();
const emit = defineEmits<{ bind: [value: { id: string; title: string }]; apply: [value: Api.DetailStudio.Document] }>();
const task = ref<Api.DetailStudio.Task>(), result = ref<Result>(), error = ref(''), submitting = ref(false);
const brief = ref('旗舰店风格，突出商品卖点，简洁清晰。符合品牌设计语言和设计美学');
const count = ref(5), language = ref('简体中文'), assets = ref<Asset[]>([]), links = ref('');
const lockedScreens = ref<number[]>([]);
const selectedScreen = ref(1), selections = ref<Record<string, string>>({}), instruction = ref('');
const region = ref<number[]>(), choosingRegion = ref(false), regionStart = ref<number[]>();
const editingReference = ref<number | null>(null);
let epoch = 0, timer: ReturnType<typeof setTimeout> | undefined, alive = true;
const running = computed(() => !!task.value && ['QUEUED', 'RUNNING'].includes(task.value.status));
const locked = computed(() => props.disabled || submitting.value || running.value);
const candidates = computed(() => result.value?.candidates?.[String(selectedScreen.value)] || []);
const selectedPage = computed(() => candidates.value.find(c => c.id === selections.value[String(selectedScreen.value)])?.page || result.value?.pages.find(p => p.sourceScreen === selectedScreen.value));
const status = computed(() => task.value ? ({ QUEUED: '排队中', RUNNING: '制作中', COMPLETED: '此步骤已完成', PARTIAL: '已保留部分成果', FAILED: '此步骤未完成', CANCELLED: '已中止', NEEDS_INPUT: '需要补充资料' })[task.value.status] : '准备开始');
function acceptTask(value: Api.DetailStudio.Task) {
  task.value = value;
  if (value.resultJson) {
    const parsed = JSON.parse(value.resultJson) as Result;
    if (parsed.workflow === 'studio-v3') { result.value = parsed; }
  }
}
function schedule() { if (timer) clearTimeout(timer); if (alive && running.value) timer = setTimeout(poll, 2000); }
async function poll() {
  const id = task.value?.id, version = epoch;
  if (!id) return;
  try { const value = await api.fetchDetailTask(id); if (alive && version === epoch) { acceptTask(value); error.value = ''; } }
  catch { if (alive && version === epoch) error.value = '进度读取失败，后台任务仍会继续。正在重试。'; }
  finally { if (version === epoch) schedule(); }
}
async function create(action: 'plan' | 'auto' | 'pilot' | 'finish' | 'edit') {
  if (locked.value) return;
  if (!props.title.trim() || !props.images.length) { error.value = '请先填写商品名称并上传商品图。'; return; }
  if (action === 'edit' && !instruction.value.trim()) { error.value = '请描述希望修改的内容。'; return; }
  submitting.value = true; error.value = ''; const version = ++epoch;
  try {
    const input = { studioAction: action, mode: 'image', theme: 'auto', name: props.title, facts: props.facts.slice(0, 18000),
      images: props.images.slice(0, 6), referenceAssets: assets.value, referenceLinks: links.value.split(/\s+/).filter(Boolean).slice(0, 3),
      brief: brief.value, language: language.value, count: count.value,
      ...(['pilot', 'finish', 'edit'].includes(action) ? { parentTaskId: task.value?.id, selections: selections.value, lockedScreens: lockedScreens.value,
        editScreen: selectedScreen.value, editInstruction: instruction.value, editRegion: region.value } : {}) };
    const value = await api.createDetailTask({ requestKey: uid(), inputJson: JSON.stringify(input) });
    if (!alive || version !== epoch) return;
    if (action === 'plan' || action === 'auto') { result.value = undefined; selections.value = {}; lockedScreens.value = []; selectedScreen.value = 1; }
    selections.value = {}; acceptTask(value); emit('bind', { id: value.id, title: props.title.trim() }); schedule();
  } catch (e) { if (version === epoch) error.value = (e as Error).message; }
  finally { submitting.value = false; }
}
async function cancel() {
  if (!task.value) return;
  try { acceptTask(await api.cancelDetailTask(task.value.id)); schedule(); }
  catch (e) { error.value = (e as Error).message; }
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement, files = Array.from(input.files || []); input.value = '';
  submitting.value = true;
  try {
    if (files.length > api.MAX_REFERENCE_IMAGES - assets.value.length) throw new Error(`本次最多还可添加 ${api.MAX_REFERENCE_IMAGES - assets.value.length} 张参考图，请重新选择。`);
    for (const file of files) {
      if (!['image/png', 'image/jpeg', 'image/webp', 'image/avif'].includes(imageUploadType(file)) || file.size > 8 * 1024 * 1024) throw new Error('参考图须为 PNG、JPEG、WebP 或 AVIF，单张不超过8MB');
      const value = await uploadFile(file, 'PRODUCT'); assets.value.push({ url: value.url, role: 'style', note: '' });
    }
  } catch (e) { error.value = (e as Error).message; }
  finally { submitting.value = false; }
}
function point(event: PointerEvent, element: HTMLElement) { const box = element.getBoundingClientRect(); return [Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)), Math.max(0, Math.min(1, (event.clientY - box.top) / box.height))]; }
function rectangle(a: number[], b: number[]) { return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])]; }
function beginRegion(event: PointerEvent) { if (!choosingRegion.value || locked.value) return; const el = event.currentTarget as HTMLElement; el.setPointerCapture(event.pointerId); regionStart.value = point(event, el); region.value = undefined; }
function moveRegion(event: PointerEvent) { if (regionStart.value) region.value = rectangle(regionStart.value, point(event, event.currentTarget as HTMLElement)); }
function endRegion() { regionStart.value = undefined; if (region.value && (region.value[2] < .02 || region.value[3] < .02)) region.value = undefined; }
function boxStyle(box: number[]) { return { left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${box[2] * 100}%`, height: `${box[3] * 100}%` }; }
function apply() {
  if (!result.value || locked.value) return;
  const doc = structuredClone(JSON.parse(JSON.stringify(result.value))) as Result;
  for (const [number, id] of Object.entries(selections.value)) {
    const candidate = doc.candidates[number]?.find(c => c.id === id);
    if (candidate) { doc.pages = doc.pages.filter(p => p.sourceScreen !== Number(number)); doc.pages.push(candidate.page); }
  }
  doc.pages.sort((a, b) => (a.sourceScreen || 0) - (b.sourceScreen || 0));
  if (doc.pages.length) emit('apply', doc);
}
async function suggestRepair(screen: number, text: string) { selectedScreen.value = screen; await nextTick(); instruction.value = text; }
watch(selectedScreen, () => { region.value = undefined; instruction.value = ''; });
watch(() => [props.documentKey, props.title], () => { epoch++; if (timer) clearTimeout(timer); task.value = undefined; result.value = undefined; selections.value = {}; });
onMounted(async () => {
  if (!props.binding || props.binding.title !== props.title.trim()) return;
  const version = epoch;
  try { const value = await api.fetchDetailTask(props.binding.id); if (alive && version === epoch) { acceptTask(value); lockedScreens.value = result.value?.lockedScreens || []; const snapshot = result.value?.productSnapshot; if (snapshot) { brief.value = snapshot.brief; language.value = snapshot.language; count.value = snapshot.count; assets.value = snapshot.referenceAssets || []; links.value = (snapshot.referenceLinks || []).join('\n'); } schedule(); } }
  catch (e) { error.value = (e as Error).message; }
});
onBeforeUnmount(() => { alive = false; epoch++; if (timer) clearTimeout(timer); });
</script>

<template>
  <section class="workbench">
    <header class="wb-header"><div><small>PRODUCT DESIGN STUDIO</small><h3>智能详情页设计助手</h3><p>先定方向，再打磨整页。所有设计都可以继续修改。</p></div><span class="status">{{ status }}</span></header>
    <div v-if="error" class="wb-error" role="alert">{{ error }}</div>
    <div class="wb-layout">
      <aside class="materials">
        <h4>01 · 商品与参考</h4><p>已读取商品名称、参数、规格及 {{ images.length }} 张商品图。</p>
        <div class="product-images"><img v-for="url in images" :key="url" :src="url" alt="商品原图" /></div>
        <label>添加参考图（{{ assets.length }}/{{ api.MAX_REFERENCE_IMAGES }}，可多选）<input type="file" accept="image/png,image/jpeg,image/webp,image/avif,.avif" multiple :disabled="locked || assets.length >= api.MAX_REFERENCE_IMAGES" @change="upload" /></label>
        <article v-for="(asset, i) in assets" :key="i" class="asset">
          <button type="button" :disabled="locked" @click="editingReference = i"><img :src="asset.url" alt="" style="height:48px;width:64px;object-fit:contain;vertical-align:middle" /> 编辑参考图 {{ i + 1 }}</button>
          <small>{{ asset.region ? '已圈选区域' : '整张图片' }} · {{ {style:'整体风格',composition:'构图排版',identity:'商品外观',facts:'参数资料'}[asset.role] }}</small>
          <button type="button" :disabled="locked" @click="assets.splice(i, 1)">移除</button>
        </article>
        <ReferenceEditor v-if="editingReference !== null" :assets="assets" :initial="editingReference" @close="editingReference = null" @save="items => { assets = items; editingReference = null; }" />
        <label>参考链接（选填）<textarea v-model="links" :disabled="locked" placeholder="官网或商品参数页面" /></label>
        <label>设计要求<textarea v-model="brief" :disabled="locked" maxlength="4000" /></label>
        <div class="fields"><label>屏数<input v-model.number="count" type="number" min="1" max="12" :disabled="locked" /></label><label>内容语言<input v-model="language" :disabled="locked" maxlength="40" /></label></div>
        <button class="primary" type="button" :disabled="locked" @click="create('plan')">{{ result ? '重新规划整页' : '制定整页设计方案' }}</button>
        <button type="button" :disabled="locked" @click="create('auto')">一键自动完成</button><small>先规划不出图；试稿与整套制作会调用图片模型。修改资料后请重新规划。</small>
      </aside>
      <main class="design-area">
        <h4>02 · 整页设计</h4>
        <div v-if="!result" class="empty"><strong>从一个明确的视觉方向开始</strong><p>分析商品与参考素材，规划每一屏讲什么、怎样呈现，再制作首屏。</p></div>
        <template v-else>
          <p>{{ result.plan.referenceSummary }}</p>
          <nav class="screen-tabs" aria-label="设计分屏"><button v-for="(screen, i) in result.plan.screens" :key="i" type="button" :class="{ active: selectedScreen === i + 1 }" @click="selectedScreen = i + 1">{{ String(i + 1).padStart(2, '0') }} · {{ screen.title }}</button></nav>
          <article class="storyboard"><strong>{{ result.plan.screens[selectedScreen - 1]?.title }}</strong><p>{{ result.plan.screens[selectedScreen - 1]?.visualGoal }}</p><small>{{ result.plan.screens[selectedScreen - 1]?.size }} · {{ result.plan.screens[selectedScreen - 1]?.referenceUse }}</small></article>
          <div v-if="selectedPage" class="design-preview" :class="{ marking: choosingRegion }" @pointerdown="beginRegion" @pointermove="moveRegion" @pointerup="endRegion" @pointercancel="endRegion"><img :src="selectedPage.nodes[0]?.src" alt="当前选中的设计稿" draggable="false" /><span v-if="region" class="selection-box" :style="boxStyle(region)" /></div>
          <div v-else class="empty"><p>这一屏还未制作。先看首屏方向，再继续整套制作。</p></div>
          <div class="versions"><button v-for="(candidate, i) in candidates" :key="candidate.id" type="button" :disabled="locked" :class="{ active: selectedPage?.id === candidate.page.id }" @click="selections[String(selectedScreen)] = candidate.id"><img :src="candidate.page.nodes[0]?.src" :alt="candidate.label" />版本 {{ i + 1 }} · {{ candidate.label }}</button></div>
          <div class="button-row"><button type="button" :disabled="locked" @click="create('pilot')">{{ result.pages.length ? '再做一版首屏' : '先制作首屏' }}</button><button type="button" :disabled="locked" @click="create('finish')">采用所选方向，继续整套</button><button type="button" class="primary" :disabled="locked || !result.pages.length" @click="apply">应用所选设计到画布</button></div>
        </template>
      </main>
      <aside class="assistant-area"><h4>03 · 审视与精修</h4><p aria-live="polite">{{ task?.errorMessage || '设计方案和生成进度会显示在这里。' }}</p><button v-if="running" type="button" @click="cancel">中止任务</button>
        <template v-if="result"><p v-for="warning in result.warnings" :key="warning" class="notice">{{ warning }}</p><article v-if="result.campaignReview"><strong>整页审视</strong><p>{{ result.campaignReview.summary }}</p><button v-for="repair in result.campaignReview.repairs" :key="repair.screen" type="button" @click="suggestRepair(repair.screen, repair.instruction)">第 {{ repair.screen }} 屏：{{ repair.instruction }}</button></article></template>
        <template v-if="selectedPage"><label class="screen-lock"><input type="checkbox" :checked="lockedScreens.includes(selectedScreen)" :disabled="locked" @change="lockedScreens = lockedScreens.includes(selectedScreen) ? lockedScreens.filter(n => n !== selectedScreen) : [...lockedScreens, selectedScreen]" />锁定本屏，不参与后续修改</label><label>本屏修改要求<textarea v-model="instruction" :disabled="locked" maxlength="2000" placeholder="例如：保留产品外观，让标题更突出，减少背景干扰。" /></label><div class="button-row"><button type="button" :disabled="locked" @click="choosingRegion = !choosingRegion">{{ choosingRegion ? '结束圈选' : '圈选修改区域' }}</button><button v-if="region" type="button" @click="region = undefined">改为整屏修改</button></div><small>{{ region ? '只替换选区像素，选区外保留原图。' : '只修改当前屏，其他已完成的屏保持不变。' }}</small><button type="button" class="primary" :disabled="locked || !instruction.trim() || lockedScreens.includes(selectedScreen)" @click="create('edit')">生成修改版本</button></template>
        <small>每次制作最多初稿与精修两版；整页复核最多额外优化2屏。候选保留最近8版；失败不会用空白图冒充成品。生成结果需手动应用，不会覆盖正在编辑的画布。</small>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.workbench{border-top:1px solid var(--line,#d5dce5);background:var(--paper,#fff);color:var(--ink,#172a43)}.wb-header{display:flex;align-items:center;justify-content:space-between;padding:24px;gap:16px}.wb-header h3{font-size:22px;margin:5px 0}.wb-header small{letter-spacing:.14em}.workbench p,.workbench small{color:var(--muted,#62718a);line-height:1.65}.status{border:1px solid var(--line,#d5dce5);border-radius:20px;padding:6px 12px;white-space:nowrap;font-size:12px}.wb-layout{display:grid;grid-template-columns:minmax(200px,240px) minmax(250px,1fr) minmax(180px,230px);border-top:1px solid var(--line,#d5dce5)}.materials,.assistant-area,.design-area{padding:20px;min-width:0}.materials{border-right:1px solid var(--line,#d5dce5)}.assistant-area{border-left:1px solid var(--line,#d5dce5)}h4{margin:0 0 16px;font-size:14px}.screen-lock{display:flex!important;align-items:center}.screen-lock input{width:auto!important}.workbench label{display:grid;gap:7px;margin:14px 0;font-size:13px}.workbench textarea,.workbench input,.workbench select{width:100%;box-sizing:border-box;background:var(--paper,#fff);color:inherit;border:1px solid var(--line,#d5dce5);border-radius:8px;padding:9px;font:inherit}.workbench textarea{min-height:95px;resize:vertical}.fields{display:grid;grid-template-columns:70px 1fr;gap:10px}.workbench button{padding:9px 12px;border:1px solid var(--line,#d5dce5);border-radius:8px;background:var(--paper,#fff);color:inherit;font:inherit;cursor:pointer;line-height:1.5}.workbench button:disabled{opacity:.45;cursor:default}.workbench button.primary{background:var(--green,#23466a);color:var(--paper,#fff);border-color:transparent}.materials>button,.assistant-area>button{width:100%;margin:5px 0}.workbench small{display:block;font-size:12px}.product-images{display:flex;gap:6px;flex-wrap:wrap}.product-images img{width:52px;height:52px;object-fit:contain;border:1px solid var(--line,#d5dce5);border-radius:6px}.reference-image,.design-preview{position:relative;touch-action:pan-y}.reference-image img,.design-preview img{display:block;width:100%;height:auto;user-select:none}.reference-image.marking,.design-preview.marking{cursor:crosshair;touch-action:none}.selection-box{position:absolute;pointer-events:none;border:2px solid var(--green,#23466a);background:color-mix(in srgb,var(--green,#23466a) 15%,transparent);box-sizing:border-box}.asset{margin:12px 0;padding:8px;border:1px solid var(--line,#d5dce5);border-radius:8px}.asset select,.asset input{margin-top:7px}.button-row{display:flex;gap:7px;flex-wrap:wrap;margin:12px 0}.screen-tabs{display:flex;gap:7px;overflow:auto;padding:5px 0 12px}.screen-tabs button{flex-shrink:0}.workbench .active{border-color:var(--green,#23466a);outline:1px solid var(--green,#23466a)}.storyboard{padding:15px;border:1px solid var(--line,#d5dce5);border-radius:8px;margin-bottom:16px}.storyboard p{margin:8px 0}.versions{display:flex;overflow:auto;gap:10px;padding:12px 2px}.versions button{flex:0 0 90px;font-size:11px}.versions img{width:100%;height:100px;object-fit:contain}.empty{padding:50px 20px;text-align:center;background:var(--bg,#f4f6fa);border-radius:8px}.notice{padding:8px;border-left:2px solid var(--green,#23466a)}.wb-error{margin:0 20px 15px;padding:12px;border:1px solid #c94c4c;border-radius:8px;color:#b53636}@media(max-width:1100px){.wb-layout{grid-template-columns:210px minmax(0,1fr)}.assistant-area{grid-column:1/-1;border-left:0;border-top:1px solid var(--line,#d5dce5)}}@media(max-width:650px){.wb-layout{display:block}.materials{border-right:0;border-bottom:1px solid var(--line,#d5dce5)}.wb-header{align-items:flex-start;flex-direction:column}}
</style>
