<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, watch, ref } from "vue";
import * as api from "@/service/api/detail-studio";
import { uploadFile } from "@/service/api/product";
import { imagePage, uid } from "./scene";
const props = defineProps<{
  title: string;
  images: string[];
  facts: string;
  pages: Api.DetailStudio.Page[];
  enabled: boolean;
  disabled?: boolean;
  binding?: { id: string; title: string };
  references: string[];
  applied?: string;
}>();
const emit = defineEmits<{
  bind: [{ id: string; title: string }];
  refs: [string[]];
  append: [Api.DetailStudio.Page[], string?];
  order: [number, number];
  remove: [number];
  replace: [number, Api.DetailStudio.Page];
  busy: [boolean];
}>();
const count = ref(3),
  error = ref(""),
  working = ref(false),
  task = ref<Api.DetailStudio.Task>(),
  drag = ref(-1),
  replaceAt = ref(-1);
const outputOpen = ref(false);
const outputLines = computed<{screen:number; text:string}[]>(() => {
  try {
    const entries = JSON.parse(task.value?.resultJson || "{}").codexOutput;
    return Array.isArray(entries) ? entries.filter(entry => entry && Number.isInteger(entry.screen) && typeof entry.text === "string") : [];
  } catch { return []; }
});
const filePicker = ref<HTMLInputElement>();
const empty = computed(
  () => props.pages.length === 1 && !props.pages[0].nodes.length,
);
const remaining = computed(() => 12 - (empty.value ? 0 : props.pages.length));
const running = computed(() =>
  ["QUEUED", "RUNNING"].includes(task.value?.status || ""),
);
let timer: ReturnType<typeof setTimeout>,
  alive = true;
let key = "",
  signature = "";
function nextPoll() {
  clearTimeout(timer);
  if (alive && props.enabled && props.binding && (!task.value || running.value))
    timer = setTimeout(load, 2200);
}
async function load() {
  if (!props.binding || !props.enabled) return;
  try {
    const result = await api.fetchDetailTask(props.binding.id);
    if (!alive || props.binding?.id !== result.id) return;
    task.value = result;
    if (
      result.status === "COMPLETED" &&
      result.resultJson &&
      props.applied !== result.id &&
      !props.disabled
    ) {
      const doc = JSON.parse(result.resultJson);
      if (doc.engine === "codex" && doc.pages?.length) {
        if (doc.pages.length <= remaining.value) {
          emit("append", doc.pages, result.id);
          error.value = "";
        } else
          error.value =
            "生成图片已保留，画布空间不足。移除多余的屏后点击载入。";
      }
    }
  } catch (e) {
    if (alive) error.value = (e as Error).message;
  } finally {
    nextPoll();
  }
}
async function generate() {
  if (working.value || running.value || !props.enabled) return;
  working.value = true;
  error.value = "";
  try {
    if (
      !props.title.trim() ||
      !(props.images.length || props.references.length)
    )
      throw Error("请填写商品名称并上传商品图或参考图");
    if (
      !Number.isInteger(count.value) ||
      count.value < 1 ||
      count.value > remaining.value
    )
      throw Error("生成屏数超过可用画布数量");
    if (props.facts.length > 18000)
      throw Error("商品资料超过设计接口容量，请精简重复内容后生成");
    const data = JSON.stringify({
      studioAction: "auto",
      engine: "codex",
      mode: "image",
      theme: "auto",
      name: props.title,
      facts: props.facts,
      images: (props.images.length ? props.images : props.references).slice(
        0,
        6,
      ),
      referenceAssets: props.references.map((url) => ({ url, role: "style" })),
      count: count.value,
    });
    if (data !== signature) {
      key = uid();
      signature = data;
    }
    const result = await api.createDetailTask({
      requestKey: key,
      inputJson: data,
    });
    if (!alive) return;
    key = "";
    signature = "";
    task.value = result;
    emit("bind", { id: result.id, title: props.title });
    nextPoll();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    working.value = false;
  }
}
async function addReference(url: string) {
  if (props.disabled || working.value || !remaining.value) return;
  working.value = true;
  try {
    emit("append", [await imagePage(url)]);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    working.value = false;
  }
}
async function upload(event: Event, reference: boolean) {
  const input = event.target as HTMLInputElement,
    files = Array.from(input.files || []);
  input.value = "";
  if (!files.length || working.value || props.disabled) return;
  const target = replaceAt.value;
  replaceAt.value = -1;
  working.value = true;
  emit("busy", true);
  error.value = "";
  try {
    if (
      files.length >
      (reference
        ? 10 - props.references.length
        : target >= 0
          ? 1
          : remaining.value)
    )
      throw Error("选择图片数量超出剩余位置");
    const refs = [...props.references];
    for (const file of files) {
      const uploaded = await uploadFile(file, "PRODUCT");
      if (!alive) return;
      if (reference) {
        refs.push(uploaded.url);
        emit("refs", [...refs]);
        continue;
      }
      const page = await imagePage(uploaded.url);
      if (target >= 0) emit("replace", target, page);
      else emit("append", [page]);
    }
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    working.value = false;
    emit("busy", false);
  }
}
async function pick(index = -1) {
  replaceAt.value = index;
  await nextTick();
  filePicker.value?.click();
}
watch(() => [props.enabled, props.binding?.id], load, { immediate: true });
onBeforeUnmount(() => {
  alive = false;
  clearTimeout(timer);
});
</script>
<template>
  <div class="bench" :class="{ manual: !enabled }">
    <aside v-if="enabled">
      <h3>生成详情图</h3>
      <label
        >参考图片<input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif,.avif"
          multiple
          :disabled="disabled || working || running"
          @change="upload($event, true)"
      /></label>
      <div class="refs">
        <div v-for="(url, i) in references" :key="i">
          <img :src="url" alt="参考图" /><button
            type="button"
            :disabled="disabled || working || !remaining"
            @click="addReference(url)"
          >
            加入详情</button
          ><button
            type="button"
            :disabled="disabled || working || running"
            @click="
              emit(
                'refs',
                references.filter((_, n) => n !== i),
              )
            "
          >
            移除
          </button>
        </div>
      </div>
      <label
        >生成屏数<input
          v-model.number="count"
          type="number"
          min="1"
          :max="remaining" /></label
      ><button
        type="button"
        class="primary"
        :disabled="disabled || working || running || !remaining"
        @click="generate"
      >
        生成详情图</button
      ><button
        v-if="task?.status === 'COMPLETED' && task.id !== applied"
        type="button"
        :disabled="disabled || working"
        @click="load"
      >
        载入生成结果
      </button>
      <p v-if="task" role="status">
        {{
          running
            ? (task.status === "QUEUED" ? (task.errorMessage || "已排队") : (task.errorMessage || "Codex 启动中")) + " · 已完成 " + task.progress + " 屏"
            : task.status === "COMPLETED"
              ? "已生成"
              : task.errorMessage
        }}
      </p>
      <button v-if="task" type="button" class="outline" @click="outputOpen=true">查看 Codex 输出</button>
      <a-modal :visible="outputOpen" title="Codex 任务输出" :footer="false" @cancel="outputOpen=false">
        <p v-if="task">任务 {{ task.id }} · 已完成 {{ task.progress }} 屏</p>
        <div class="codex-output" role="log">
          <p v-for="(line,index) in outputLines" :key="index"><b>第 {{line.screen}} 屏</b><br>{{line.text}}</p>
          <p v-if="!outputLines.length">{{running ? '等待 Codex 返回消息…' : '此任务没有记录 Codex 消息。'}}</p>
        </div>
        <p v-if="task?.errorMessage">{{task.errorMessage}}</p>
      </a-modal>
    </aside>
    <section>
      <header>
        <h3>详情图片</h3>
        <button
          class="outline"
          type="button"
          :disabled="working || disabled || !remaining"
          @click="pick()"
        >
          上传详情图
        </button>
      </header>
      <input
        ref="filePicker"
        hidden
        type="file"
        :multiple="replaceAt < 0"
        accept="image/jpeg,image/png,image/webp,image/avif,.avif"
        @change="upload($event, false)"
      />
      <p v-if="empty">上传详情图后，每张图片会按上传顺序成为一屏。</p>
      <div v-else class="gallery">
        <article
          v-for="(p, i) in pages"
          :key="p.id"
          :draggable="!disabled && !working"
          @dragstart="drag = i"
          @dragover.prevent
          @drop.prevent="
            drag >= 0 && emit('order', drag, i);
            drag = -1;
          "
        >
          <img
            v-if="p.nodes.find((n) => n.src)"
            :src="p.nodes.find((n) => n.src)?.src"
            alt="详情屏"
          /><b>第 {{ i + 1 }} 屏</b>
          <div>
            <button
              type="button"
              :disabled="disabled || working"
              @click="pick(i)"
            >
              替换</button
            ><button
              type="button"
              :disabled="disabled || working"
              @click="emit('remove', i)"
            >
              移除
            </button>
          </div>
        </article>
      </div>
    </section>
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>
<style scoped>
.codex-output { max-height:50vh; overflow:auto; white-space:pre-wrap; overflow-wrap:anywhere; }
.codex-output p { margin:12px 0; }
.bench {
  display: grid;
  grid-template-columns: minmax(170px, 230px) 1fr;
  gap: 16px;
}
.bench.manual {
  grid-template-columns: 1fr;
}
.bench aside,
.bench section {
  min-width: 0;
  padding: 16px;
  background: var(--paper);
  border: 1px solid var(--line);
  border-radius: 10px;
}
.bench aside,
.bench label {
  display: grid;
  align-content: start;
  gap: 10px;
}
.bench header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 12px;
  margin-top: 12px;
}
.gallery article {
  display: grid;
  gap: 8px;
}
.gallery img {
  width: 100%;
  aspect-ratio: 2/3;
  object-fit: contain;
  background: var(--soft);
}
.refs {
  display: flex;
  flex-wrap: wrap;
}
.refs img {
  width: 40px;
  height: 40px;
  object-fit: contain;
}
.bench input {
  max-width: 100%;
  min-width: 0;
}
.bench p {
  color: var(--muted);
}
@media (max-width: 700px) {
  .bench {
    grid-template-columns: 1fr;
  }
}
</style>
