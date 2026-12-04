<script setup lang="ts">
import { imageUploadType } from '@/utils/avif-upload';
import { ref } from "vue";
import { useRouter } from "vue-router";
import { MAX_REFERENCE_IMAGES } from "@/service/api/detail-studio";
import ReferenceEditor from "@/components/detail-studio/reference-editor.vue";
import {
  fetchCreateCategoryOptions,
  type CategoryOption,
} from "@/service/api/category";
import { uploadFile } from "@/service/api/product";
import { startListing, type Reference, type LoadedListing } from "@/service/api/listing-draft";
const props = defineProps<{ repair?: LoadedListing }>();
const emit = defineEmits<{ manual: []; created: [] }>();
const router = useRouter();
const name = ref(""),
  style = ref("旗舰店风格，突出商品卖点，简洁清晰。符合品牌设计语言和设计美学"),
  count = ref(5),
  language = ref("简体中文");
const products = ref<Api.RealProduct.ProductImageDTO[]>([]),
  refs = ref<Reference[]>([]),
  edit = ref<number | null>(null);
const busy = ref(false),
  error = ref("");
const key = crypto.randomUUID();
const pilotOnly = ref(false);
const facts = ref('');
if (props.repair?.repairInput) {
  const input = props.repair.repairInput;
  name.value = input.name; count.value = input.count;
  style.value = input.brief || style.value; language.value = input.language || language.value;
  facts.value = input.facts || ''; pilotOnly.value = input.pilotOnly === true;
  products.value = JSON.parse(JSON.stringify(props.repair.files));
  refs.value = JSON.parse(JSON.stringify(input.referenceAssets || []));
}
async function upload(e: Event, reference: boolean) {
  const el = e.target as HTMLInputElement,
    files = Array.from(el.files || []);
  el.value = "";
  busy.value = true;
  error.value = "";
  try {
    const remaining = reference ? MAX_REFERENCE_IMAGES - refs.value.length : 6 - products.value.length;
    if (files.length > remaining)
      throw Error(`本次最多还可添加 ${remaining} 张${reference ? "参考图" : "商品原图"}，请重新选择。`);
    for (const f of files) {
      if (
        !["image/png", "image/jpeg", "image/webp", 'image/avif'].includes(imageUploadType(f)) ||
        f.size > 8 * 1024 * 1024
      )
        throw Error("请上传 8 MB 以内的 PNG、JPEG、WebP 或 AVIF");
      const image = await uploadFile(f, "PRODUCT");
      if (reference)
        refs.value.push({ url: image.url, role: "style", note: "" });
      else products.value.push(image);
    }
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
async function generate() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const categoryNames = (nodes: CategoryOption[]): string[] =>
      nodes.flatMap((n) => [n.label, ...categoryNames(n.children || [])]);
    const categories = categoryNames(
      await fetchCreateCategoryOptions().catch(() => []),
    ).slice(0, 500);
    await startListing(
      key,
      {
        listing: true,
        pilotOnly: pilotOnly.value,
        categoryOptions: categories,
        studioAction: "auto",
        theme: "auto",
        mode: "image",
        name: name.value.trim(),
        facts: facts.value,
        referenceLinks: props.repair?.repairInput?.referenceLinks || [],
        brief: style.value,
        count: count.value,
        language: language.value,
        images: products.value.map((f) => f.url),
        referenceAssets: refs.value,
      },
      products.value,
    );
    emit("created");
    await router.push("/buyer/products");
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <a-modal
    visible
    :title="repair ? (repair.requiresImages === false ? '查看处理记录' : '查看问题与修复') : 'AI 创建商品'"
    :footer="false"
    :closable="!busy"
    :esc-to-close="!busy"
    :mask-closable="false"
    @cancel="emit('manual')"
  >
    <form class="creation" @submit.prevent="generate">
      <fieldset :disabled="busy">
        <template v-if="repair">
          <p v-if="repair.requiresImages === false">这是系统自动修复或服务问题，不代表图片不清晰，无需重新上传。原图与设置已保留，也可直接使用原资料重试生成新草稿。</p>
          <p v-else>原图与参考设置已恢复。修改后会生成新的商品草稿，原草稿与手工编辑保留。</p>
          <details open><summary>复核问题与自动修复记录</summary>
            <p v-if="!repair.diagnostics.length">该任务没有保存详细复核记录，可核对下方原始资料后重新生成。</p>
            <p v-for="item in repair.diagnostics" :key="item.attempt">第 {{ item.attempt }} 次：{{ item.message }}</p>
          </details>
          <details v-if="repair.recognizedParameters.length"><summary>已识别的参数（{{ repair.recognizedParameters.length }} 项）</summary>
            <p v-for="item in repair.recognizedParameters" :key="item.name + item.value">{{ item.name }}：{{ item.value }}</p>
          </details>
        </template>
        <label v-if="repair">{{ repair.requiresImages === false ? '补充商品资料（可选，无需重新上传图片）' : '补充或确认商品资料' }}<textarea v-model="facts" maxlength="18000" rows="5" placeholder="填写需要确认的参数、单位和适用型号；也可修改下方参考图及选区" /></label>
        <label
          >商品名称<input
            v-model.trim="name"
            required
            maxlength="128"
            placeholder="填写品牌、型号或商品名"
        /></label>
        <label
          >商品原图 · 用于识别外观与生成相册<input
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,image/avif,.avif"
            @change="upload($event, false)"
        /></label>
        <div class="thumbs">
          <button
            v-for="(f, i) in products"
            :key="i"
            type="button"
            @click="products.splice(i, 1)"
          >
            <img :src="f.url" alt="商品图" />移除
          </button>
        </div>
        <label
          >参考图 · 可选（{{ refs.length }}/{{ MAX_REFERENCE_IMAGES }} 张，可多选或分批添加）<input
            :disabled="refs.length >= MAX_REFERENCE_IMAGES"
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,image/avif,.avif"
            @change="upload($event, true)"
        /></label>
        <div class="thumbs">
          <span v-for="(f, i) in refs" :key="i"
            ><button type="button" @click="edit = i">
              <img :src="f.url" alt="参考图" />设置用途与区域</button
            ><button type="button" @click="refs.splice(i, 1)">
              移除
            </button></span
          >
        </div>
        <label
          >详情风格<input
            v-model="style"
            list="listing-styles"
            required
            maxlength="2000"
          /><datalist id="listing-styles">
            <option>明亮简洁的旗舰店风格</option>
            <option>深色科技风格</option>
            <option>自然生活方式</option>
          </datalist></label
        >
        <label>语言<input v-model="language" required maxlength="40" /></label
        ><label
          >详情屏数<input
            v-model.number="count"
            type="number"
            min="1"
            max="12"
            required
        /></label>
        <label
          ><span
            ><input v-model="pilotOnly" type="checkbox" />
            先制作首屏，查看后再继续制作整套</span
          ></label
        >
        <p role="alert">{{ error }}</p>
        <footer>
          <button type="button" @click="emit('manual')">{{ repair ? '取消' : '手动填写' }}</button
          ><button class="primary" :disabled="!products.length">
            后台生成商品草稿
          </button>
        </footer>
      </fieldset>
    </form>
    <ReferenceEditor
      v-if="edit !== null"
      :assets="refs"
      :initial="edit"
      @close="edit = null"
      @save="
        (items) => {
          refs = items;
          edit = null;
        }
      "
    />
  </a-modal>
</template>
<style scoped>
.creation fieldset,
.creation label {
  display: grid;
  gap: 6px;
}
.creation fieldset {
  gap: 12px;
  border: 0;
  max-height: 70vh;
  overflow: auto;
}
.creation input,
.creation button {
  border: 1px solid var(--line);
  border-radius: 7px;
  padding: 7px;
  color: var(--ink);
  background: var(--paper);
}
.creation footer,
.thumbs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.creation footer {
  justify-content: space-between;
}
.thumbs img {
  width: 46px;
  height: 46px;
  object-fit: contain;
}
.creation .primary {
  background: var(--ink);
  color: var(--paper);
}
</style>
