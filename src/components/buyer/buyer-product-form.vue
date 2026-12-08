<script setup lang="ts">
import {saveListing,type LoadedListing} from "@/service/api/listing-draft";
import { vRequiredFeedback } from '@/directives/required-feedback';
import CnyPriceInput from './cny-price-input.vue';
import { matchTitleCategory } from '@/utils/title-category';
import ProductSourceSelect from './product-source-select.vue';
import ProductImagePrefill from './product-image-prefill.vue';
import { fetchDetailCapability } from '@/service/api/detail-studio';
import ProductSourceBadge from '@/components/common/product-source-badge.vue';
import { normalizeProductSource } from '@/utils/product-source';
import BrandMark from '@/components/common/brand-mark.vue';
import DialogActions from '@/components/common/dialog-actions.vue';
import BuyerProductDetails from './buyer-product-details.vue';
import { toProductRecord } from '@/service/api/product';
import ProductDescription from '@/components/product/product-description.vue';
import ProductParameters from '@/components/product/product-parameters.vue';
import { computed, defineAsyncComponent } from 'vue';
const DetailEditor = defineAsyncComponent(() => import('@/components/detail-studio/detail-editor.vue'));
const studio = ref<{ save: () => Promise<string | undefined> }>();

import { formatAmount } from '@shared';
import UmIcon from '@/components/common/um-icon.vue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import CategoryPicker from '@/components/common/category-picker.vue';
import AmountInput from '@/components/common/amount-input.vue';
import { nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { Message } from '@/lib/feedback';
import AftersaleEvidenceUploader from '@/components/aftersale/aftersale-evidence-uploader.vue';
import RichTextEditor from '@/components/common/rich-text-editor.vue';
import BuyerDetailImages from './buyer-detail-images.vue';
import BuyerProductSkus from './buyer-product-skus.vue';
import BrandApplications from './brand-applications.vue';
import { buyerProductDraftKey, readBuyerProductDraft, saveBuyerProductDraft, type BuyerProductDraft } from './buyer-product-draft';
import { fetchCreateCategoryOptions, includeCategoryParents, isSelectableCategory, type CategoryOption } from '@/service/api/category';
import { createLatestRequestGuard } from '@/utils/latest-request';
import { createUnsavedFormState } from '@/composables/use-unsaved-form';
import { plainTextToRichText, richTextError, sanitizeRichText } from '@/utils/rich-text';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router';
import { useUserStore } from '@/stores';
import { exactTransactionAmount } from '@/components/wallet/decimal-amount';
import { validateProductDetails, productEditSnapshot, productSkuEditorState, productSkuEditorWrite } from '@/utils/product-sku';
import { fetchBrandsPage } from '@/service/api/brand';

interface FormState {
  title: string;
  source: string | null;
  categoryId?: string | number;
  categoryIds: Api.RealProduct.Id[];
  parameters: Api.RealProduct.ProductParameter[];
  brandId?: Api.RealProduct.Id | null;
  price: number;
  shippingFee: number;
  tax: number;
  stock: number;
  aftersaleType: Api.Product.AftersaleType;
  overseasCustoms: boolean;
  description: string;
  detailDesignJson?: string;
  designRevisionId?: string;
  designDocumentKey?: string;
  images: string[];
}

interface SubmitForm extends Omit<FormState, 'images' | 'price' | 'shippingFee' | 'tax'> {
  price: string;
  shippingFee: string;
  tax: string;
  specGroups: Api.RealProduct.ProductSpecGroup[];
  skus: Api.RealProduct.ProductSkuSaveParams[];
  images: Api.RealProduct.ProductImageParam[];
}

interface Props {
  listing?:LoadedListing;
  submitting?: boolean;
  initialProduct?: Api.RealProduct.Record;
}
const props = defineProps<Props>();
const canvasEnabled = ref(props.listing ? !!props.listing.form.detailDesignJson : !props.initialProduct?.description || !!props.initialProduct?.designRevisionId);
const emit = defineEmits<{ (e:'listing-saved'):void; (e: 'submit', form: SubmitForm): void }>();
const router = useRouter();
const previewOpen = ref(false);
const previewUrl = ref('');
const previewMobile = ref(false);
let previewKey = '';
async function openProductPreview() {
  try {
    // Preview is a read-only snapshot; render the current scene without exporting files.
    const previewScene = form.detailDesignJson ? JSON.stringify({ ...JSON.parse(form.detailDesignJson), mode: 'mixed' }) : undefined;
    const sku = productSkuEditorWrite(skuEditor.value, props.initialProduct?.skus);
    const dto: Api.RealProduct.ProductDTO = {
      id: String(props.initialProduct?.id || 'preview'), sellerId: String(draftOwnerId!), sellerName: userStore.currentUser?.nickname || '商品买手',
      title: form.title || '商品标题', source: normalizeProductSource(form.source), categoryId: String(form.categoryId || ''), categoryName: previewCategory.value,
      price: sku.price || amountTexts.price || '0', shippingFee: amountTexts.shippingFee || '0', taxFee: amountTexts.tax || '0', stock: sku.stock ?? form.stock,
      status: 'ON_SALE', hasSku: skuEditor.value.enabled, specGroups: sku.specGroups, skus: sku.skus.map((s, i) => ({ ...s, id: s.id || 'preview-' + i })),
      images: form.images, parameters: form.parameters, description: form.description, detailDesignJson: previewScene,
      afterSaleType: ({ none: 'NONE', '7day-no-reason': 'SEVEN_DAY_NO_REASON', 'shop-warranty': 'SHOP_WARRANTY', 'national-warranty': 'NATIONAL_WARRANTY' } as const)[form.aftersaleType], overseasClearance: form.overseasCustoms
    };
    if (previewKey) sessionStorage.removeItem('product-preview:' + previewKey);
    previewKey = crypto.randomUUID(); sessionStorage.setItem('product-preview:' + previewKey, JSON.stringify(toProductRecord(dto)));
    previewUrl.value = '/product/preview#local=' + previewKey; previewOpen.value = true;
  } catch (e) { Message.warning((e as Error).message); }
}
onBeforeUnmount(() => { if (previewKey) sessionStorage.removeItem('product-preview:' + previewKey); });
const userStore = useUserStore();
const draftOwnerId = userStore.currentUser?.id;
const draftProductId = props.initialProduct?.id;
const draftAudience = userStore.currentAudience;
const draftSession = userStore.sessionVersion;
const draftKey = draftOwnerId === undefined ? undefined : buyerProductDraftKey(draftOwnerId, props.listing ? "listing-"+props.listing.id : draftProductId);
const active = ref(true);
const aiCapability = ref<Api.DetailStudio.Capability>();
let capabilityRequest: Promise<Api.DetailStudio.Capability> | undefined;
async function loadAiCapability() {
  const value = await (capabilityRequest ||= fetchDetailCapability());
  if (!currentContext.value) return { enabled: false } as Api.DetailStudio.Capability;
  aiCapability.value = value;
  return value;
}
const currentContext = computed(() => active.value && draftOwnerId !== undefined
  && userStore.sessionVersion === draftSession
  && String(userStore.currentUser?.id) === String(draftOwnerId)
  && userStore.currentAudience === draftAudience && userStore.isBuyerActive
  && String(props.initialProduct?.id) === String(draftProductId));
const savedDraft = ref<BuyerProductDraft>();
const draftError = ref('');
const draftRevision = ref(0);
let savedDraftRaw: string | undefined;
let submitted = false;
const leaveVisible = ref(false);
let leaveDecision: Promise<boolean> | undefined;
let resolveLeave: ((value: boolean) => void) | undefined;

const cascaderOptions = ref<CategoryOption[]>([]);
const categoryLoadError = ref('');
const categoryLoading = ref(false);
const uploadStates = reactive({ product: false, description: false, details: false, skus: false, brand: false, prefill: false });
const uploading = computed(() => uploadStates.product || uploadStates.description || uploadStates.details || uploadStates.skus || uploadStates.brand || uploadStates.prefill);
const savingDraft = ref(false);
const draftBlocked = computed(() => props.submitting || savingDraft.value || uploading.value || !currentContext.value);
const uploadedImageMap = new Map<string, Api.RealProduct.ProductImageParam>();
const categoryGuard = createLatestRequestGuard();
const brandGuard = createLatestRequestGuard();
const brands = ref<Api.RealBrand.BrandDTO[]>([]);
const suggestedBrand = ref<Api.RealProduct.ImagePrefillCandidate>();
const brandKeyword = ref('');
const brandLoading = ref(false);
const brandSelectOpen = ref(false);
const brandError = ref('');
const brandCurrent = ref(1);
const brandTotal = ref(0);
let loadedBrandKeyword = '';
const skuEditor = ref(productSkuEditorState(props.initialProduct));

const form = reactive<FormState>({
  title: '',
  source: null,
  categoryId: undefined,
  categoryIds: [], parameters: [],
  price: 100,
  shippingFee: 0,
  tax: 0,
  stock: 10,
  aftersaleType: '7day-no-reason',
  overseasCustoms: false,
  description: '',
  images: []
});
const amountTexts = reactive({ price:'100', shippingFee:'0', tax:'0' });
if (props.initialProduct) {
  const p = props.initialProduct;
  Object.assign(amountTexts, { price:String(p.price), shippingFee:p.shippingFee === undefined ? '' : String(p.shippingFee), tax:p.tax === undefined ? '' : String(p.tax) });
  Object.assign(form, {
    title: p.title, source: p.source ?? null, categoryId: p.categoryId, categoryIds:p.categories?.map(row => row.id) || [p.categoryId], parameters:p.parameters?.map(row => ({...row})) || [], brandId: p.brandId ?? undefined, price: NaN,
    shippingFee: NaN,
    tax: NaN, stock: p.stock,
    aftersaleType: p.aftersaleType === 'unknown' ? undefined : p.aftersaleType,
    overseasCustoms: p.overseasCustoms, description: p.description,
    detailDesignJson: p.detailDesignJson, designRevisionId: p.designRevisionId,
    images: (p.imageFiles || []).map(item => item.url)
  });
  (p.imageFiles || []).forEach(item => uploadedImageMap.set(item.url, { bucket: item.bucket, filePath: item.filePath }));
}
if (props.listing) {
  const draft = props.listing.form;
  Object.assign(form, draft, {aftersaleType:draft.aftersaleType, price:draft.price ?? NaN, stock:draft.stock ?? NaN, designDocumentKey:draft.designDocumentKey || 'listing-'+props.listing.id});
  Object.assign(amountTexts, draft.amountTexts);
  for (const f of props.listing.files) uploadedImageMap.set(f.url,{bucket:f.bucket,filePath:f.filePath});
  if (draft.skuEditor) skuEditor.value=draft.skuEditor;
}
const categoryManual = ref(!!form.categoryId);
let automaticCategory: string | undefined;
function suggestCategory() {
  if (categoryManual.value || props.submitting || (form.categoryId && String(form.categoryId) !== automaticCategory)) return;
  const match = matchTitleCategory(form.title, cascaderOptions.value);
  if (!match) return;
  automaticCategory = match;
  form.categoryId = match;
  form.categoryIds = includeCategoryParents(cascaderOptions.value, [match]);
}
watch(cascaderOptions, suggestCategory);

const formSnapshot = () => ({ ...form, amountTexts:{...amountTexts}, skuEditor:skuEditor.value });
const { dirty, markInteracted, markSaved: markFormSaved } = createUnsavedFormState(formSnapshot);

function readDraft() {
  if (!draftKey || !currentContext.value) return;
  try {
    const raw = localStorage.getItem(draftKey);
    savedDraftRaw = raw || undefined;
    savedDraft.value = raw ? readBuyerProductDraft(raw, draftOwnerId!, draftProductId) : undefined;
    draftError.value = '';
  } catch {
    savedDraft.value = undefined;
    draftError.value = '本地草稿读取失败或资料不完整，现有表单保持不变。';
  }
}

async function saveDraft() {
  if (draftBlocked.value || !draftKey) return false;
  savingDraft.value = true;
  try {
    await studio.value?.save();
    const originalForm = JSON.stringify(formSnapshot());
    const descriptionIssue = richTextError(form.description);
    if (descriptionIssue) {
      draftError.value = descriptionIssue + '，请精简后保存草稿';
      Message.warning(draftError.value);
      return false;
    }
    const description = sanitizeRichText(form.description);
    const detail = document.createElement('div');
    detail.innerHTML = description;
    const imageUrls = new Set([...form.images, ...skuEditor.value.skus.map(sku => sku.image), ...Array.from(detail.querySelectorAll('img'), image => image.getAttribute('src') || '')]);
    const draft: BuyerProductDraft = {
      version:1, ownerId:draftOwnerId!, productId:draftProductId, savedAt:Date.now(), productSnapshot:props.initialProduct && productEditSnapshot(props.initialProduct),
      form:{ title:form.title, source:normalizeProductSource(form.source), categoryId:form.categoryId, categoryIds:[...form.categoryIds], parameters:form.parameters.map(row => ({...row})), brandId:form.brandId, price:Number.isFinite(form.price) ? form.price : null,
        shippingFee:Number.isFinite(form.shippingFee) ? form.shippingFee : null, tax:Number.isFinite(form.tax) ? form.tax : null,
        stock:Number.isFinite(form.stock) ? form.stock : null, aftersaleType:form.aftersaleType, overseasCustoms:form.overseasCustoms,
        description, detailDesignJson:form.detailDesignJson, designRevisionId:form.designRevisionId, designDocumentKey:form.designDocumentKey, images:[...form.images], amountTexts:{...amountTexts}, skuEditor:JSON.parse(JSON.stringify(skuEditor.value)) },
      imageFiles:Array.from(uploadedImageMap, ([url,image]) => ({ url,...image })).filter(image => imageUrls.has(image.url))
    };
    if (props.listing) {
      await saveListing(props.listing.id,props.listing.version,draft);
      if (!currentContext.value) return false;
      emit('listing-saved');
      if (JSON.stringify(formSnapshot()) !== originalForm) return false;
      markFormSaved();
      Message.success('商品草稿已保存');
      return true;
    }
    const saved = await saveBuyerProductDraft(draft, savedDraftRaw, () => currentContext.value);
    if (!currentContext.value) return false;
    savedDraft.value = saved.draft;
    savedDraftRaw = saved.raw;
    if (uploading.value || JSON.stringify(formSnapshot()) !== originalForm) {
      draftError.value = '保存期间又有修改，先前内容已存为草稿；请等待上传完成并再次保存。';
      Message.warning(draftError.value);
      return false;
    }
    draftError.value = '';
    markFormSaved();
    Message.success('草稿已保存在当前浏览器');
    return true;
  } catch (error) {
    if (!currentContext.value) return false;
    draftError.value = error instanceof Error ? error.message : '本地草稿保存失败，请检查浏览器存储或商品图片上传信息后重试。';
    Message.error(draftError.value);
    return false;
  } finally { savingDraft.value = false; }
}

function restoreDraft() {
  if (draftBlocked.value || !draftKey) return;
  readDraft();
  const draft = savedDraft.value;
  if (!draft) return;
  if (props.initialProduct && (draft.productSnapshot && draft.productSnapshot !== productEditSnapshot(props.initialProduct)
    || props.initialProduct.hasSku && (!draft.form.skuEditor || !draft.productSnapshot))) {
    draftError.value = '商品资料或库存已变化，草稿保持保存，未覆盖当前资料。请先核对当前商品后重新编辑。';
    Message.warning(draftError.value);
    return;
  }
  if (!draft.form.amountTexts && [draft.form.price, draft.form.shippingFee, draft.form.tax]
    .some(value => value !== null && !Number.isSafeInteger(value))) {
    draftError.value = '旧草稿缺少原始金额文本，无法安全恢复，请核对当前商品金额后重新保存草稿。';
    Message.warning(draftError.value);
    return;
  }
  const description = sanitizeRichText(draft.form.description);
  const issue = richTextError(description);
  if (issue) { draftError.value = issue + '，草稿未恢复'; return; }
  markInteracted();
  uploadedImageMap.clear();
  draft.imageFiles.forEach(image => uploadedImageMap.set(image.url, { bucket:image.bucket, filePath:image.filePath }));
  Object.assign(form, { ...draft.form, categoryIds:draft.form.categoryIds || props.initialProduct?.categories?.map(row => row.id) || [], parameters:draft.form.parameters || props.initialProduct?.parameters?.map(row => ({...row})) || [], price:draft.form.price ?? NaN, shippingFee:draft.form.shippingFee ?? NaN,
    tax:draft.form.tax ?? NaN, stock:draft.form.stock ?? NaN, description, images:[...draft.form.images] });
  Object.assign(amountTexts, draft.form.amountTexts || { price:draft.form.price === null ? '' : String(draft.form.price),
    shippingFee:draft.form.shippingFee === null ? '' : String(draft.form.shippingFee), tax:draft.form.tax === null ? '' : String(draft.form.tax) });
  skuEditor.value = draft.form.skuEditor || productSkuEditorState(props.initialProduct);
  if (draft.form.brandId === undefined && props.initialProduct?.brandId !== undefined) form.brandId = props.initialProduct.brandId ?? undefined;
  canvasEnabled.value = !!form.detailDesignJson || !form.description;
  draftRevision.value += 1;
  Message.success('已恢复本地草稿，请核对当前分类与商品状态后再提交');
}

function decideLeave(leave: boolean) {
  leaveVisible.value = false;
  const resolve = resolveLeave;
  resolveLeave = undefined;
  leaveDecision = undefined;
  resolve?.(leave);
}
async function confirmLeave() {
  if (submitted || !currentContext.value) return true;
  await nextTick();
  if (submitted || !currentContext.value) return true;
  if (props.submitting || uploading.value || savingDraft.value) { Message.warning('提交、上传或草稿保存正在处理，请稍候再离开'); return false; }
  if (!dirty.value || !currentContext.value) return true;
  if (!leaveDecision) {
    leaveVisible.value = true;
    leaveDecision = new Promise(resolve => { resolveLeave = resolve; });
  }
  return leaveDecision;
}
function discardAndLeave() { if (!draftBlocked.value) { markFormSaved(); decideLeave(true); } }
async function saveAndLeave() { if (await saveDraft()) decideLeave(true); }
function markSaved() { markFormSaved(); decideLeave(true); }
function markSubmitted() {
  submitted = true;
  markSaved();
  if (!draftKey || !currentContext.value) return;
  try {
    if (savedDraftRaw && localStorage.getItem(draftKey) === savedDraftRaw) localStorage.removeItem(draftKey);
    savedDraft.value = undefined;
    savedDraftRaw = undefined;
  } catch { Message.warning('商品已提交，本地草稿清理失败；请勿将草稿视为未提交的依据'); }
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (submitted || !currentContext.value) return;
  if (!dirty.value && !uploading.value && !props.submitting && !savingDraft.value) return;
  event.preventDefault();
  event.returnValue = '';
}
onBeforeRouteLeave(confirmLeave);
onBeforeRouteUpdate((to,from) => JSON.stringify(to.params) === JSON.stringify(from.params) && to.query.draft === from.query.draft ? true : confirmLeave());
watch([() => userStore.currentUser?.id, () => userStore.currentAudience, () => userStore.sessionVersion], () => {
  aiCapability.value = undefined;
  brandSelectOpen.value = false;
  savedDraft.value = undefined;
  canvasEnabled.value = !!form.detailDesignJson || !form.description;
  draftRevision.value += 1;
  decideLeave(false);
}, { flush:'sync' });
defineExpose({ markSaved, markSubmitted, reloadCategories });

onMounted(async () => {
  readDraft();
  void loadAiCapability().catch(() => {});
  window.addEventListener('beforeunload', beforeUnload);
  await reloadCategories();
  await loadBrands();
});

function onBrandSearchEnter(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  void loadBrands(false, true);
}

async function loadBrands(append = false, showResults = false) {
  if (!currentContext.value || brandLoading.value) return;
  const isCurrent = brandGuard.begin();
  const keyword = brandKeyword.value.trim();
  const appendCurrentSearch = append && keyword === loadedBrandKeyword;
  const current = appendCurrentSearch ? brandCurrent.value + 1 : 1;
  brandLoading.value = true;
  brandError.value = '';
  try {
    const page = await fetchBrandsPage({ current, size:50, keyword:keyword || undefined, signal:isCurrent.signal });
    if (!isCurrent() || !currentContext.value) return;
    brands.value = appendCurrentSearch ? [...new Map([...brands.value, ...page.records].map(brand => [String(brand.id), brand])).values()] : page.records;
    loadedBrandKeyword = keyword;
    brandCurrent.value = current;
    brandTotal.value = page.total;
    if (showResults) brandSelectOpen.value = true;
  } catch {
    if (isCurrent()) brandError.value = '品牌加载失败，已选品牌保持不变。';
  } finally { if (isCurrent()) brandLoading.value = false; }
}
const selectedBrandLabel = computed(() => brands.value.find(brand => String(brand.id) === String(form.brandId))?.name
  || (String(suggestedBrand.value?.id) === String(form.brandId) ? suggestedBrand.value?.name : undefined)
  || (String(props.initialProduct?.brandId) === String(form.brandId) ? props.initialProduct?.brand?.name : undefined));
function selectBrand(value: unknown) {
  if (!currentContext.value || props.submitting) return;
  if (value === '__none__') form.brandId = null;
  else {
    const brand = brands.value.find(item => String(item.id) === value);
    if (brand?.enabled) form.brandId = brand.id;
    else if (String(suggestedBrand.value?.id) === value) form.brandId = suggestedBrand.value!.id;
  }
}

function applyImagePrefill(suggestion: Api.RealProduct.ImagePrefillSelection) {
  if (draftBlocked.value) return;
  try {
    const description = suggestion.description === undefined ? undefined : plainTextToRichText(suggestion.description);
    const issue = description === undefined ? '' : richTextError(description);
    if (issue) throw new Error(issue);
    if (suggestion.parameters) validateProductDetails([], suggestion.parameters);
    if (suggestion.category && !isSelectableCategory(cascaderOptions.value, suggestion.category.id)) {
      suggestion = { ...suggestion, category: undefined };
      Message.warning('建议分类不可选，请手动选择；其余信息继续填入');
    }
    const categoryIds = suggestion.category && (suggestion.overwrite || !form.categoryId)
      ? [suggestion.category.id, ...form.categoryIds.filter(id => String(id) !== String(suggestion.category!.id))] : form.categoryIds;
    validateProductDetails(includeCategoryParents(cascaderOptions.value, categoryIds), []);
    if (suggestion.title !== undefined && (suggestion.overwrite || !form.title.trim())) form.title = suggestion.title;
    if (suggestion.category && (suggestion.overwrite || !form.categoryId)) { form.categoryId = suggestion.category.id; form.categoryIds = categoryIds; }
    if (suggestion.brand && (suggestion.overwrite || !form.brandId)) { suggestedBrand.value = suggestion.brand; form.brandId = suggestion.brand.id; }
    if (suggestion.parameters?.length) {
      if (suggestion.overwrite) form.parameters = form.parameters.filter(p => !suggestion.parameters!.some(s => s.name.trim() === p.name.trim()));
      const existing = new Set(form.parameters.map(p => p.name.trim()));
      form.parameters.push(...suggestion.parameters.filter(p => !existing.has(p.name.trim())).map(p => ({ ...p })));
    }
    if (description !== undefined && !form.detailDesignJson && !form.description?.trim()) {
      form.description = description;
    }
    if (suggestion.specGroups?.length && !skuEditor.value.groups.length && !skuEditor.value.skus.length) {
      skuEditor.value = { enabled: true, groups: suggestion.specGroups.map(g => ({ name: g.name, options: [...g.options] })), skus: [] };
    }
    Message.success('已填入所选建议，请核对商品信息后提交');
  } catch (cause) { Message.warning(cause instanceof Error ? cause.message : '建议暂不能填入，原表单已保留'); }
}

async function reloadCategories(showSuccess = false) {
  const isCurrent = categoryGuard.begin();
  categoryLoading.value = true;
  categoryLoadError.value = '';
  try {
    const options = await fetchCreateCategoryOptions({ signal: isCurrent.signal });
    if (!isCurrent()) return;
    cascaderOptions.value = options;
    if (showSuccess) Message.success('商品分类已刷新');
  } catch {
    if (!isCurrent()) return;
    cascaderOptions.value = [];
    categoryLoadError.value = '商品分类加载失败，请检查网络后重新加载。';
  } finally {
    if (isCurrent()) categoryLoading.value = false;
  }
}

onBeforeUnmount(() => { active.value = false; categoryGuard.invalidate(); brandGuard.invalidate(); window.removeEventListener('beforeunload', beforeUnload); decideLeave(false); });

async function submit() {
  try { await studio.value?.save(); } catch { return; }
  if (draftBlocked.value) return;
  if (!form.title.trim()) {
    Message.warning('请输入商品标题');
    return;
  }
  try { normalizeProductSource(form.source); } catch (e) { Message.warning((e as Error).message); return; }
  if (!form.aftersaleType) return Message.warning('请选择售后类型');
  if (!isSelectableCategory(cascaderOptions.value, form.categoryId)) {
    Message.warning('请选择商品分类');
    return;
  }
  const selectedCategories = includeCategoryParents(cascaderOptions.value, [form.categoryId!, ...form.categoryIds]);
  try {
    validateProductDetails(selectedCategories, form.parameters);
    if (selectedCategories.some(id => !isSelectableCategory(cascaderOptions.value, id))) throw new Error('关联分类已不可用，请移除或重新选择');
    form.categoryIds = selectedCategories;
  } catch(e) { Message.warning((e as Error).message); return; }
  let skuWrite: ReturnType<typeof productSkuEditorWrite>;
  try { skuWrite = productSkuEditorWrite(skuEditor.value, props.initialProduct?.skus); }
  catch (error) { Message.warning((error as Error).message); return; }
  const price = skuEditor.value.enabled ? skuWrite.price : exactTransactionAmount(amountTexts.price).value;
  const shippingFee = exactTransactionAmount(amountTexts.shippingFee, true);
  const tax = exactTransactionAmount(amountTexts.tax, true);
  if (price === undefined || shippingFee.value === undefined || tax.value === undefined) {
    Message.warning(exactTransactionAmount(amountTexts.price).error || shippingFee.error || tax.error || '请输入正确的商品金额');
    return;
  }
  if (!skuEditor.value.enabled && (!Number.isInteger(form.stock) || form.stock < 0 || form.stock > 2147483647)) {
    Message.warning('请输入正确的库存');
    return;
  }
  if (form.images.length === 0) {
    Message.warning('至少上传 1 张商品图');
    return;
  }
  const descriptionError = richTextError(form.description);
  if (descriptionError) return Message.warning(descriptionError);
  const images = form.images.map(url => uploadedImageMap.get(url)).filter(Boolean) as Api.RealProduct.ProductImageParam[];
  if (images.length !== form.images.length) {
    Message.warning('请重新上传商品图片');
    return;
  }
  emit('submit', { ...form, source:normalizeProductSource(form.source), price, shippingFee:shippingFee.value, tax:tax.value, stock:skuWrite.stock ?? form.stock,
    specGroups:skuWrite.specGroups, skus:skuWrite.skus, description: sanitizeRichText(form.description), images });
}

function onUploaded(items: Api.RealProduct.FileUploadResult[]) {
  if (!currentContext.value || props.submitting) return;
  items.forEach(item => {
    const reference = item.url || item.filePath;
    if (item.bucket && item.filePath && reference) uploadedImageMap.set(reference, { bucket: item.bucket, filePath: item.filePath });
  });
}

function updateDesign(value: { sourceJson: string; designRevisionId?: string; designDocumentKey: string; description?: string }) {
  if (!currentContext.value) return;
  form.detailDesignJson = value.sourceJson; form.designRevisionId = value.designRevisionId; form.designDocumentKey = value.designDocumentKey;
  if (value.description !== undefined) form.description = value.description;
}
function updateDescription(value: string) {
  if (currentContext.value && !props.submitting) form.description = value;
}
function addRecognizedProductImage(item: Api.RealProduct.FileUploadResult) {
  if (!currentContext.value || props.submitting || form.images.length >= 6) return;
  onUploaded([item]);
  updateProductImages([...new Set([...form.images, item.url || item.filePath])]);
}
function updateProductImages(value: string[]) {
  if (currentContext.value && !props.submitting) form.images = value;
}

const previewPrice = computed(() => {
  if (!skuEditor.value.enabled) return exactTransactionAmount(amountTexts.price).value;
  try { return productSkuEditorWrite(skuEditor.value, props.initialProduct?.skus).price; } catch { return undefined; }
});

const previewCategory = computed(() => {
  function path(nodes: CategoryOption[], parents: string[] = []): string | undefined {
    for (const node of nodes) {
      const labels = [...parents, node.label];
      if (String(node.value) === String(form.categoryId)) return labels.join(' / ');
      const match = node.children && path(node.children, labels);
      if (match) return match;
    }
  }
  return path(cascaderOptions.value);
});

</script>

<template>
  <form v-required-feedback="{ '#product-category': !form.categoryId && '请选择商品分类', '#product-aftersale': !form.aftersaleType && '请选择售后类型', '[data-add-spec]': skuEditor.enabled && !skuEditor.groups.length && '请添加规格组', '[data-generate-skus]': skuEditor.enabled && !!skuEditor.groups.length && !skuEditor.skus.length && '请添加或生成规格组合', '[data-product-images]': !form.images.length && '至少上传 1 张商品图' }" novalidate class="buyer-editor" @submit.prevent="submit" @pointerdown.capture="markInteracted" @keydown.capture="markInteracted" @focusin.capture="markInteracted">
    <div class="buyer-editor-fields">
    <div v-if="savedDraft" class="buyer-draft"><span>发现一份本地草稿</span><button type="button" :disabled="draftBlocked" @click="restoreDraft">恢复草稿 →</button></div>
    <p v-if="draftError" class="buyer-rejection" role="alert">{{ draftError }}</p>
    <section class="paper"><header class="buyer-number-heading"><span>01</span><div><h2>商品信息</h2><p>清晰的图片与准确的信息，让选择更容易。</p></div></header>
      <div class="buyer-field"><Label for="product-title">商品标题 <span>*</span></Label><Input id="product-title" v-model="form.title" @blur="suggestCategory" maxlength="128" :disabled="submitting" placeholder="如 iPhone 16 Pro Max 256GB 沙漠钛"  required /></div>
      <div class="buyer-field"><ProductSourceSelect v-model="form.source" :disabled="draftBlocked" /></div>
      <div class="buyer-two-cols buyer-category-fields"><div class="buyer-field"><Label for="product-category">商品分类 <span>*</span></Label><div class="category-row"><CategoryPicker id="product-category" v-model="form.categoryId" v-model:model-values="form.categoryIds" @update:model-value="categoryManual = true" multiple :max="20" :options="cascaderOptions" :loading="categoryLoading" :disabled="submitting" /><Button class="outline" type="button" variant="outline" :disabled="categoryLoading || submitting" @click="reloadCategories(true)">{{ categoryLoading ? '读取中…' : '刷新分类' }}</Button></div><Alert v-if="categoryLoadError" variant="destructive"><AlertDescription>{{ categoryLoadError }}<Button type="button" variant="ghost" size="sm" :disabled="categoryLoading" @click="reloadCategories()">重新加载</Button></AlertDescription></Alert></div><div class="buyer-field"><span class="text-sm font-medium leading-none">没有合适的分类？</span><Button class="outline" type="button" variant="outline" :disabled="draftBlocked" @click="router.push('/buyer/categories/apply')">申请新增分类 →</Button></div></div>
      <div class="buyer-field"><Label for="product-brand">商品品牌</Label><div class="category-row"><Input v-model="brandKeyword" :disabled="submitting || brandLoading" placeholder="搜索品牌名称" @keydown.enter="onBrandSearchEnter" /><Button class="outline" type="button" variant="outline" :disabled="submitting || brandLoading" @click="loadBrands(false, true)">{{ brandLoading ? '读取中…' : '搜索品牌' }}</Button></div><Select v-model:open="brandSelectOpen" :model-value="form.brandId == null ? '__none__' : String(form.brandId)" :disabled="submitting" @update:model-value="selectBrand"><SelectTrigger id="product-brand"><SelectValue :placeholder="selectedBrandLabel || '可选，未关联品牌'">{{ form.brandId == null ? '未关联品牌' : selectedBrandLabel || '当前关联品牌' }}</SelectValue></SelectTrigger><SelectContent><SelectItem value="__none__">未关联品牌</SelectItem><SelectItem v-if="suggestedBrand && !brands.some(brand => String(brand.id) === String(suggestedBrand!.id))" :value="String(suggestedBrand.id)" :text-value="suggestedBrand.name">{{ suggestedBrand.name }}</SelectItem><SelectItem v-if="form.brandId != null && String(form.brandId) !== String(suggestedBrand?.id) && !brands.some(brand => String(brand.id) === String(form.brandId))" :value="String(form.brandId)" disabled>{{ selectedBrandLabel || '当前关联品牌' }}{{ initialProduct?.brand?.enabled === false ? '（已停用）' : '' }}</SelectItem><SelectItem v-if="!brands.length && !brandLoading" value="__empty__" disabled>未找到可选品牌，可调整关键词或申请新增品牌</SelectItem><SelectItem v-for="brand in brands" :key="String(brand.id)" :value="String(brand.id)" :text-value="brand.name" :disabled="!brand.enabled"><BrandMark :src="brand.logo" :name="brand.name" />{{ brand.name }}</SelectItem></SelectContent></Select><p v-if="brandError" class="error-text" role="alert">{{ brandError }}</p><Button v-if="brands.length < brandTotal" type="button" class="outline" variant="outline" :disabled="brandLoading || submitting" @click="loadBrands(true, true)">加载更多品牌</Button><BrandApplications :disabled="draftBlocked" @busy="uploadStates.brand = $event" @selected="brand => { form.brandId = brand.id; brands = [brand, ...brands.filter(row => String(row.id) !== String(brand.id))]; }" /></div>
      <div class="buyer-field"><Label>商品图片 <span>*</span></Label><p class="helper">至少 1 张，最多 6 张。</p><AftersaleEvidenceUploader :key="draftRevision" class="buyer-upload-grid" data-product-images tabindex="-1" :model-value="form.images" @update:model-value="updateProductImages" :cover-mode="true" scene="PRODUCT" :max="6" :disabled="submitting || uploadStates.prefill || uploadStates.description || uploadStates.details || uploadStates.skus || !currentContext" @uploading="uploadStates.product = $event" @uploaded="onUploaded" /></div>
      <ProductImagePrefill v-if="currentContext && aiCapability?.enabled" :key="draftRevision" :image-count="form.images.length" @product-image="addRecognizedProductImage" :context-key="(draftKey || 'no-owner') + ':' + draftRevision" :disabled="submitting || savingDraft || uploadStates.product || uploadStates.description || uploadStates.details || uploadStates.skus || uploadStates.brand || !currentContext" @busy="uploadStates.prefill = $event" @apply="applyImagePrefill" />
    </section>
    <BuyerProductDetails v-model:parameters="form.parameters" :evidence="listing?.parameterEvidence" :disabled="draftBlocked" />
    <section class="paper"><header class="buyer-number-heading"><span>02</span><div><h2>价格与配送</h2><p>按 USDT 结算，运费与税费单独展示。</p></div></header>
      <BuyerProductSkus :key="draftRevision" v-model="skuEditor" :context-key="(draftKey || 'no-owner') + ':' + draftRevision" :disabled="submitting || uploadStates.product || uploadStates.description || uploadStates.details || !currentContext" @uploading="uploadStates.skus = $event" @uploaded="onUploaded" />
      <div class="buyer-two-cols"><div v-if="!skuEditor.enabled" class="buyer-field"><Label for="product-price">售价（人民币）<span>*</span></Label><CnyPriceInput id="product-price" v-model="amountTexts.price" :disabled="submitting" /></div><div v-if="!skuEditor.enabled" class="buyer-field"><Label for="product-stock">库存 <span>*</span></Label><AmountInput id="product-stock" :model-value="form.stock" :disabled="submitting" :min="0" :max="2147483647" :precision="0" placeholder="请输入库存数量" @update:model-value="form.stock = $event ?? NaN"  required /></div><div class="buyer-field"><Label for="product-shipping">运费（USDT）</Label><Input id="product-shipping" v-model="amountTexts.shippingFee" inputmode="decimal" autocomplete="off" :disabled="submitting" placeholder="免运费填 0" /></div><div class="buyer-field"><Label for="product-tax">税费（USDT）</Label><Input id="product-tax" v-model="amountTexts.tax" inputmode="decimal" autocomplete="off" :disabled="submitting" placeholder="无税费填 0" /></div></div>
      <div class="buyer-field"><Label for="product-aftersale">售后类型 <span>*</span></Label><Select v-model="form.aftersaleType" :disabled="submitting"><SelectTrigger id="product-aftersale" class="app-select-trigger h-[46px]"><SelectValue placeholder="请选择售后服务" /></SelectTrigger><SelectContent><SelectItem value="none">无售后</SelectItem><SelectItem value="7day-no-reason">7 天无理由</SelectItem><SelectItem value="shop-warranty">店铺保修</SelectItem><SelectItem value="national-warranty">全国联保</SelectItem></SelectContent></Select></div>
      <label class="buyer-switch" for="product-overseas"><span><b>海外直邮</b><small>海外过关后不可退，购买时向顾客提示。</small></span><input id="product-overseas" v-model="form.overseasCustoms" type="checkbox" role="switch" :disabled="submitting" /></label>
    </section>
    <section class="paper detail-editor-section"><header class="buyer-number-heading"><span>03</span><div><h2>商品详情</h2><p>AI 设计或手工制作，保存后仍可编辑每个图层。</p></div></header>
      <DetailEditor :initial-task="listing?.binding" :initial-introduction="listing?.introduction" :load-capability="loadAiCapability" v-if="canvasEnabled" :key="draftRevision" ref="studio" :model-value="form.detailDesignJson" :revision-id="form.designRevisionId" :document-key="form.designDocumentKey" :title="form.title" :product-images="[...form.images, ...skuEditor.skus.map(s => s.image).filter(Boolean)]" :product-parameters="form.parameters" :product-context="{ category: previewCategory, brand: brands.find(b => String(b.id) === String(form.brandId))?.name || suggestedBrand?.name || initialProduct?.brand?.name || '', specGroups: skuEditor.enabled ? skuEditor.groups : [], skuSpecs: skuEditor.skus.map(s => ({ specs: s.specs, image: s.image })) }" :disabled="submitting || !currentContext" @busy="uploadStates.details = $event" @change="updateDesign" />
      <template v-else><p>当前商品使用富文本详情，原内容保持可编辑。</p><button type="button" class="outline" @click="canvasEnabled = true">创建画布详情（保存后替换原描述）</button><RichTextEditor :model-value="form.description" @update:model-value="updateDescription" :disabled="submitting || !currentContext" @uploading="uploadStates.description = $event" @uploaded="onUploaded" /><BuyerDetailImages :model-value="form.description" @update:model-value="updateDescription" :context="(draftKey || 'no-owner') + ':' + draftRevision" :disabled="submitting || !currentContext" @uploading="uploadStates.details = $event" @uploaded="onUploaded" /></template>
    </section>
    <p v-if="uploading" class="buyer-inline-hint" role="status">{{ uploadStates.prefill ? '正在识别商品信息，请稍候。' : '图片正在上传，请稍候。' }}</p>
    <footer class="buyer-form-footer"><button type="button" class="outline" @click="openProductPreview">预览商品</button><button type="button" class="outline" :disabled="draftBlocked" @click="saveDraft">{{ listing ? "保存商品草稿" : "保存本地草稿" }}</button><button type="submit" class="primary" :disabled="draftBlocked">{{ submitting ? '正在提交…' : '提交审核' }}<UmIcon name="arrow" /></button></footer>
    </div>
    <a-modal v-model:visible="previewOpen" title="顾客实际商品页预览" :footer="false" :width="1400"><button type="button" @click="previewMobile = !previewMobile">{{ previewMobile ? '切换 PC' : '切换 H5' }}</button><iframe v-if="previewOpen" :src="previewUrl" title="商品页预览" :style="{ width: previewMobile ? '390px' : '100%', height: '75vh', border: '0', display: 'block', margin: '12px auto', maxWidth: '100%' }" /></a-modal>
    <aside class="paper buyer-live-preview" aria-label="当前表单预览"><h3>顾客将看到</h3><img v-if="form.images.length" :src="form.images[0]" :alt="form.title || '当前上传的商品图片'" /><div v-else class="preview-empty"><UmIcon name="bag" /><span>上传商品图片后预览</span></div><small>{{ previewCategory || '尚未选择分类' }}</small><h3><ProductSourceBadge :source="form.source" />{{ form.title || '尚未填写商品标题' }}</h3><strong>{{ previewPrice === undefined ? '—' : formatAmount(previewPrice) }} <small>USDT</small></strong><div class="preview-service"><UmIcon name="shield" />{{ ({ 'none': '无售后', '7day-no-reason': '7 天无理由', 'shop-warranty': '店铺保修', 'national-warranty': '全国联保' })[form.aftersaleType] || '尚未选择售后类型' }}</div><p class="preview-hint">当前表单预览，尚未发布。提交后进入平台审核。</p></aside>
    <a-modal content-class="buyer-dialog" v-model:visible="leaveVisible" title="保存商品草稿？" :footer="false" @cancel="decideLeave(false)"><p>还有未保存的商品资料，可以保存草稿后离开。</p><p v-if="draftError" class="error-text" role="alert">{{ draftError }}</p><DialogActions><button type="button" class="outline" @click="decideLeave(false)">继续编辑</button><button type="button" class="outline" :disabled="draftBlocked" @click="discardAndLeave">放弃修改</button><button type="button" class="primary" :disabled="draftBlocked" @click="saveAndLeave">保存并离开</button></DialogActions></a-modal>
  </form>
</template>

<style scoped>
.detail-editor-section { grid-column:1 / -1; }
.product-form-preview { display:grid; gap:20px; }.product-form-preview h1 { font-size:24px; overflow-wrap:anywhere; }.preview-images { display:flex; gap:12px; overflow:auto; }.preview-images img { max-width:100%; max-height:340px; object-fit:contain; }
.buyer-editor-fields { min-width:0; }
.category-row { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:12px; }
.buyer-category-fields > .buyer-field { align-content:start; }
.buyer-category-fields > .buyer-field > :first-child { display:flex; align-items:center; min-height:20px; line-height:20px; }
.helper { color:var(--muted); }
.preview-empty { display:grid; aspect-ratio:1; align-content:center; justify-items:center; gap:12px; background:var(--soft); border-radius:8px; margin:15px 0; }
.preview-service { display:flex; gap:8px; border-top:1px solid var(--line); margin-top:20px; padding-top:18px; }
.buyer-live-preview h3 { overflow-wrap:anywhere; }
.buyer-live-preview > img { width:100%; }
.error-text { color:var(--yb-danger); }
.buyer-editor :deep(.buyer-upload-grid) { display:flex; gap:10px; flex-wrap:wrap; margin:6px 0; }
.buyer-editor :deep(.buyer-upload-grid .cell),.buyer-editor :deep(.buyer-upload-grid .add) { width:86px; height:86px; border-radius:8px; }
.buyer-editor :deep(.buyer-upload-grid .cell > .preview) { position:static; inset:auto; background:none; }
.buyer-editor :deep(.buyer-upload-grid > .failure) { width:100%; aspect-ratio:auto; overflow:visible; }
.buyer-editor :deep(.buyer-rich-editor) { border:1px solid var(--ui-dfe4d9,#dfe4d9); border-radius:8px; }
.buyer-editor :deep(.buyer-rich-editor .toolbar) { gap:3px; padding:8px; background:var(--ui-f4f6ed,#f4f6ed); border-bottom-color:var(--ui-e7ebdf,#e7ebdf); }
.buyer-editor :deep(.buyer-rich-editor .toolbar button) { padding:7px 8px; min-width:30px; font-size:11px; border-radius:4px; background:none; }
.buyer-editor :deep(.buyer-rich-editor .tiptap) { min-height:220px; padding:16px; font-size:13px; line-height:1.9; }
.buyer-editor :deep(.buyer-rich-editor .tiptap p) { margin:6px 0; }
@media (min-width:701px) and (max-width:760px) { .buyer-form-footer { bottom:calc(61px + env(safe-area-inset-bottom)); } }
@media (max-width:900px) { .buyer-two-cols:has(.category-row) { grid-template-columns:minmax(0,1fr); } }
@media(max-width:700px) { .buyer-editor :deep(.buyer-upload-grid .cell),.buyer-editor :deep(.buyer-upload-grid .add) { width:76px; height:76px; } }
@media(max-width:700px) { .category-row { grid-template-columns:minmax(0,1fr); } }
@media(max-width:700px) { .buyer-form-footer { width:calc(100% + var(--product-tools-space,0px)); bottom:calc(76px + env(safe-area-inset-bottom)); } }
</style>
