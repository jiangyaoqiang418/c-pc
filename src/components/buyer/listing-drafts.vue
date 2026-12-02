<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from "vue";
import { listListings } from "@/service/api/listing-draft";
import { cancelDetailTask } from "@/service/api/detail-studio";
const rows = ref<Awaited<ReturnType<typeof listListings>>>([]),
  error = ref("");
const labels: Record<string, string> = {
  QUEUED: "排队中",
  RUNNING: "后台生成中",
  PARTIAL: "部分完成",
  FAILED: "生成失败，可手动完善",
  COMPLETED: "待编辑",
  NEEDS_INPUT: "待补充资料",
  CANCELLED: "已中止",
};
let timer: ReturnType<typeof setTimeout>,
  active = true;
const older = ref<Awaited<ReturnType<typeof listListings>>>([]),
  more = ref(false);
async function loadMore() {
  const last = older.value.at(-1) || rows.value.at(-1);
  if (!last) return;
  try {
    const page = await listListings(last.id);
    older.value.push(...page);
    more.value = page.length === 30;
  } catch (e) {
    error.value = (e as Error).message;
  }
}
async function refresh() {
  clearTimeout(timer);
  try {
    const items = await listListings();
    if (active) {
      rows.value = items;
      older.value = [];
      more.value = items.length === 30;
      error.value = "";
    }
  } catch (e) {
    if (active) error.value = (e as Error).message;
  } finally {
    if (
      active &&
      (error.value ||
        rows.value.some((r) => ["QUEUED", "RUNNING"].includes(r.status)))
    )
      timer = setTimeout(refresh, 4000);
  }
}
async function cancel(id: string) {
  try {
    await cancelDetailTask(id);
    await refresh();
  } catch (e) {
    error.value = (e as Error).message;
  }
}
onMounted(refresh);
onBeforeUnmount(() => {
  active = false;
  clearTimeout(timer);
});
</script>
<template>
  <section v-if="rows.length || error" class="drafts">
    <h2>我的商品草稿</h2>
    <p role="alert">{{ error }}</p>
    <article v-for="r in [...rows, ...older]" :key="r.id">
      <strong>{{ r.title }}</strong
      ><span>{{ labels[r.status] || r.status }}</span
      ><small>{{ r.stage }}</small
      ><button
        v-if="['QUEUED', 'RUNNING'].includes(r.status)"
        @click="cancel(r.id)"
      >
        中止</button
      ><RouterLink
        v-else
        :to="{ path: '/buyer/products/create', query: { draft: r.id } }"
        >编辑草稿</RouterLink
      >
    </article>
    <button v-if="more" @click="loadMore">查看更早草稿</button>
  </section>
</template>
<style scoped>
.drafts {
  padding: 16px;
  border: 1px solid var(--line);
  background: var(--paper);
  border-radius: 8px;
}
.drafts article {
  display: flex;
  gap: 14px;
  align-items: center;
  flex-wrap: wrap;
  padding: 10px 0;
}
.drafts strong {
  margin-right: auto;
}
</style>
