<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { useUserStore } from "@/stores";
import { buyerProductDraftKey, readBuyerProductDraft, type BuyerProductDraft } from "./buyer-product-draft";
import { withSubmissionLock } from "@/utils/financial-submission";
import { Button } from "@/components/ui/button";
import BusinessPagination from "@/components/common/business-pagination.vue";
import RichTextContent from "@/components/common/rich-text-content.vue";
import ListingRepair from "./listing-repair.vue";
import DetailScene from "@/components/detail-studio/detail-scene.vue";
import { parseScene } from "@/components/detail-studio/scene";
import {
  deleteListing,
  listListings,
  loadListing,
  type LoadedListing,
  type DraftRow,
} from "@/service/api/listing-draft";
import { cancelDetailTask } from "@/service/api/detail-studio";

const visible = ref(false),
  busy = ref(false),
  error = ref(""),
  loading = ref(false);
const page = ref(1),
  size = ref(8),
  total = ref(0),
  rows = ref<DraftRow[]>([]);
const user = useUserStore();
type LocalRow = { key: string; raw: string; draft: BuyerProductDraft };
const localRows = ref<LocalRow[]>([]);
const selectedLocal = ref<LocalRow>();
const localError = ref("");
function readLocalRows() {
  const owner = user.currentUser?.id;
  localRows.value = [];
  localError.value = "";
  if (owner == null) return;
  const createKey = buyerProductDraftKey(owner);
  const editPrefix = buyerProductDraftKey(owner, "");
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || (key !== createKey && !key.startsWith(editPrefix))) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const id = key === createKey ? undefined : decodeURIComponent(key.slice(editPrefix.length));
        const draft = readBuyerProductDraft(raw, owner, id);
        localRows.value.push({ key, raw, draft });
      } catch { localError.value = "有本地草稿无法读取，原记录已保留。"; }
    }
    localRows.value.sort((a,b) => b.draft.savedAt - a.draft.savedAt);
  } catch { localError.value = "当前浏览器不允许读取本地草稿。"; }
}
function showLocal(row: LocalRow, action: "preview" | "delete") {
  invalidate();
  selectedLocal.value = row;
  view.value = action;
}
async function removeLocal(row: LocalRow) {
  busy.value = true;
  try {
    await withSubmissionLock(row.key, async () => {
      if (String(user.currentUser?.id) !== String(row.draft.ownerId) || localStorage.getItem(row.key) !== row.raw) {
        throw new Error("草稿已发生变化，请返回列表重新查看。");
      }
      localStorage.removeItem(row.key);
    });
    list();
  } catch (e) { error.value = (e as Error).message; }
  finally { busy.value = false; }
}
const repair = ref<LoadedListing>();
async function showRepair(row: DraftRow) {
  busy.value = true; error.value = "";
  try { repair.value = await loadListing(row.id, true); }
  catch (e) { error.value = (e as Error).message; }
  finally { busy.value = false; }
}
const selected = ref<DraftRow>(),
  view = ref<"list" | "preview" | "delete">("list"),
  serverPreview = ref<LoadedListing>();
const preview = computed(() => selectedLocal.value?.draft ?? serverPreview.value);
const scene = computed(() => parseScene(preview.value?.form.detailDesignJson));
const labels: Record<string, string> = {
  MANUAL: "云端草稿",
  QUEUED: "排队中",
  RUNNING: "后台生成中",
  PARTIAL: "尚未完成",
  FAILED: "生成失败",
  COMPLETED: "待编辑",
  NEEDS_INPUT: "待处理",
  CANCELLED: "已中止",
};
const generating = (row: DraftRow) =>
  ["QUEUED", "RUNNING"].includes(row.status);
let generation = 0,
  timer: ReturnType<typeof setTimeout> | undefined;
function invalidate() {
  clearTimeout(timer);
  generation++;
  loading.value = false;
  error.value = "";
}
async function refresh(target = page.value) {
  invalidate();
  const id = generation;
  loading.value = true;
  try {
    const data = await listListings(target);
    if (id !== generation) return;
    rows.value = data.records;
    page.value = Number(data.page);
    total.value = Number(data.total);
    size.value = data.size;
    if (rows.value.some(generating)) timer = setTimeout(() => refresh(), 5000);
  } catch (e) {
    if (id === generation) error.value = (e as Error).message;
  } finally {
    if (id === generation) loading.value = false;
  }
}
function list() {
  view.value = "list";
  readLocalRows();
  selectedLocal.value = undefined;
  selected.value = undefined;
  serverPreview.value = undefined;
  void refresh();
}
function open() {
  page.value = 1;
  rows.value = [];
  total.value = 0;
  visible.value = true;
  list();
}
function close() {
  if (busy.value) return;
  invalidate();
  visible.value = false;
}
async function show(row: DraftRow, action: "preview" | "delete") {
  invalidate();
  view.value = action;
  selected.value = row;
  serverPreview.value = undefined;
  if (action === "delete") return;
  const id = generation;
  loading.value = true;
  try {
    const data = await loadListing(row.id, true);
    if (id === generation) serverPreview.value = data;
  } catch (e) {
    if (id === generation) error.value = (e as Error).message;
  } finally {
    if (id === generation) loading.value = false;
  }
}
async function change(row: DraftRow, remove: boolean) {
  invalidate();
  busy.value = true;
  try {
    if (remove) await deleteListing(row);
    else await cancelDetailTask(row.id);
    if (visible.value) list();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
onBeforeUnmount(() => {
  visible.value = false;
  invalidate();
});
</script>
<template>
  <ListingRepair v-if="repair" :repair="repair" @cancel="repair = undefined" @created="repair = undefined; list()" />
  <Button class="outline" variant="outline" size="sm" @click="open">商品草稿</Button>
  <a-modal
    :visible="visible"
    :title="
      view === 'preview'
        ? '草稿预览'
        : view === 'delete'
          ? '删除草稿'
          : '我的商品草稿'
    "
    :width="view === 'delete' ? 450 : 800"
    :footer="false"
    :closable="!busy"
    :esc-to-close="!busy"
    :mask-closable="!busy"
    @cancel="close"
  >
    <div class="draft-body">
      <p v-if="error" role="alert">
        {{ error }}
        <button v-if="view === 'list'" @click="refresh()">重试</button>
      </p>
      <template v-if="view === 'list'">
        <p v-if="localError" role="alert">{{ localError }}</p>
        <template v-if="page === 1">
          <article v-for="row in localRows" :key="row.key" class="draft-row">
            <div><strong>{{ row.draft.form.title || '未命名商品' }}</strong>
              <small>本地草稿 · {{ new Date(row.draft.savedAt).toLocaleString() }}</small></div>
            <nav>
              <button @click="showLocal(row, 'preview')">预览</button>
              <RouterLink :to="{ name: row.draft.productId == null ? 'buyer-product-create' : 'buyer-product-edit',
                params: row.draft.productId == null ? {} : { id: row.draft.productId }, query: { restoreLocal: '1' } }">编辑</RouterLink>
              <button class="danger" @click="showLocal(row, 'delete')">删除</button>
            </nav>
          </article>
        </template>
        <article v-for="row in rows" :key="row.id" class="draft-row">
          <div>
            <strong>{{ row.title }}</strong
            ><small
              >{{ labels[row.status] || row.status }} {{ row.stage }}</small
            >
          </div>
          <nav>
            <button v-if="['NEEDS_INPUT','FAILED','PARTIAL','CANCELLED'].includes(row.status)" :disabled="busy" @click="showRepair(row)">{{ row.status === 'FAILED' ? '查看处理记录' : '查看问题与修复' }}</button>
            <button :disabled="busy" @click="show(row, 'preview')">预览</button>
            <button
              v-if="generating(row)"
              :disabled="busy"
              @click="change(row, false)"
            >
              中止
            </button>
            <RouterLink
              v-else
              :to="{ path: '/buyer/products/create', query: { draft: row.id } }"
              >编辑</RouterLink
            >
            <button
              class="danger"
              :disabled="busy"
              @click="show(row, 'delete')"
            >
              删除
            </button>
          </nav>
        </article>
        <p v-if="!rows.length && !localRows.length && !localError && !error">
          {{ loading ? "正在加载草稿…" : "暂无商品草稿" }}
        </p>
        <BusinessPagination
          v-if="total > size"
          :total="total"
          :current="page"
          :page-size="size"
          :loading="loading || busy"
          @change="refresh"
        />
      </template>
      <template v-else-if="view === 'delete' && (selected || selectedLocal)">
        <p>
          确定删除「{{ selectedLocal?.draft.form.title || selected?.title || "未命名商品" }}」？删除后无法在草稿箱找回。<span
            v-if="selected && generating(selected)"
            >后台生成也会中止。</span
          >
        </p>
        <footer>
          <Button variant="outline" :disabled="busy" @click="list">取消</Button
          ><Button :disabled="busy" @click="selectedLocal ? removeLocal(selectedLocal) : selected && change(selected, true)"
            >确认删除</Button
          >
        </footer>
      </template>
      <template v-else>
        <button @click="list">返回草稿列表</button>
        <p v-if="loading">正在读取预览…</p>
        <template v-if="preview"
          ><h2>{{ preview.form.title }}</h2>
          <div class="gallery">
            <img
              v-for="url in preview.form.images"
              :key="url"
              :src="url"
              alt="草稿商品图"
            />
          </div>
          <dl v-if="preview.form.parameters?.length">
            <template v-for="(p, i) in preview.form.parameters" :key="i"
              ><dt>{{ p.name }}</dt>
              <dd>{{ p.value }}</dd></template
            >
          </dl>
          <DetailScene v-if="scene" :document="scene" /><RichTextContent
            v-else
            :content="preview.form.description"
            empty-text="暂无详情内容"
          />
          <dl>
            <template v-for="g in preview.form.skuEditor?.groups" :key="g.name"
              ><dt>{{ g.name }}</dt>
              <dd>{{ g.options.join(" / ") }}</dd></template
            >
            <template v-if="preview.form.skuEditor?.enabled"
              ><template
                v-for="(sku, i) in preview.form.skuEditor.skus"
                :key="i"
                ><dt>{{ sku.specs.map((s) => s.value).join(" / ") }}</dt>
                <dd>
                  {{ sku.price || "待填" }} USDT · 库存
                  {{ sku.stock || "待填" }}
                </dd></template
              ></template
            >
            <template v-else
              ><dt>售价</dt>
              <dd>
                {{
                  preview.form.amountTexts?.price
                    ? preview.form.amountTexts.price + " USDT"
                    : "待填写"
                }}
              </dd>
              <dt>库存</dt>
              <dd>{{ preview.form.stock ?? "待填写" }}</dd></template
            >
          </dl>
        </template>
      </template>
    </div></a-modal
  >
</template>
<style scoped>
.draft-body {
  max-height: 70vh;
  overflow: auto;
  color: var(--ink);
}
.draft-row,
nav,
footer,
.gallery {
  display: flex;
  align-items: center;
  gap: 12px;
}
.draft-row {
  justify-content: space-between;
  padding: 14px 0;
  border-bottom: 1px solid var(--line);
}
.draft-row div {
  min-width: 0;
}
.draft-row strong,
.draft-row small {
  display: block;
  overflow-wrap: anywhere;
}
.draft-row small {
  color: var(--muted);
  margin-top: 4px;
}
nav {
  flex-shrink: 0;
}
.draft-body button:not(:disabled),
nav a {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.danger {
  color: var(--danger, #c64c41);
}
footer {
  justify-content: flex-end;
  margin-top: 18px;
}
.gallery {
  overflow: auto;
}
.gallery img {
  width: 120px;
  height: 120px;
  object-fit: contain;
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 16px;
  margin: 16px 0;
}
dd {
  margin: 0;
}
h2 {
  margin: 12px 0;
}
</style>
