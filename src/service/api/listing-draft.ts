import { realOrderRequest } from "@/service/request";
import { plainTextToRichText } from "@/utils/rich-text";
import type { BuyerProductDraft } from "@/components/buyer/buyer-product-draft";
import { fetchBrandsPage } from "./brand";
import { fetchCreateCategoryOptions, type CategoryOption } from "./category";
export interface ListingSourceInput {
  name: string; count: number; brief?: string; language?: string; facts?: string;
  referenceAssets?: Reference[]; referenceLinks?: string[]; pilotOnly?: boolean;
}
type ImageFile = Api.RealProduct.ProductImageDTO;
export interface ParameterEvidence {
  name: string;
  value: string;
  evidence: string;
  groupName?: string;
  highlighted?: boolean;
  sources?: { referenceIndex: number; evidence: string; region?: number[] | null }[];
}
export type Reference = {
  url: string;
  role: "identity" | "facts" | "composition" | "style";
  note: string;
  region?: number[];
};
const prefix = "/detail-studio/drafts";
export const startListing = (
  requestKey: string,
  input: object,
  files: ImageFile[],
) =>
  realOrderRequest.post<string>(prefix + "/create", {
    requestKey,
    input,
    files,
  });
export const createManualDraft = (requestKey:string, edits:BuyerProductDraft) =>
  realOrderRequest.post<string>(prefix + '/manual', { requestKey, editProductId: edits.productId, edits });
export interface DraftRow { editProductId?:string; id:string; title:string; status:string; stage?:string; version:number }
export const listListings = (page:number) => realOrderRequest.get<{records:DraftRow[];total:number;page:number;size:number}>(prefix+'/page',{params:{page}});
export const deleteListing = (row:DraftRow) => realOrderRequest.post(prefix+'/delete',{id:row.id,version:row.version});
export const saveListing = (
  id: string,
  version: number,
  edits: BuyerProductDraft,
) => realOrderRequest.post(prefix + "/save", { id, version, edits });
export async function loadListing(id: string, preview = false) {
  const row = await realOrderRequest.get<{
    title: string;
    inputJson?: string;
    version: number;
    files_json: string;
    edits_json?: string;
    editProductId?: string;
    task?: Api.DetailStudio.Task;
  }>(prefix + "/detail", { params: { id } });
  if (!preview && ["QUEUED", "RUNNING"].includes(row.task?.status || ""))
    throw Error("商品草稿正在后台生成，请在商品管理中查看进度。");
  const result = JSON.parse(row.task?.resultJson || "{}");
  const fields = result.phase === "planning_failed" ? undefined : result.plan?.listingFields;
  const files: ImageFile[] = JSON.parse(row.files_json);
  const saved: BuyerProductDraft | undefined = row.edits_json
    ? JSON.parse(row.edits_json)
    : undefined;
  const form: BuyerProductDraft["form"] = {
    title: fields?.title || row.title,
    images: files.map((f) => f.url),
    price: null,
    stock: null,
    shippingFee: 0,
    tax: 0,
    amountTexts: { price: "", shippingFee: "0", tax: "0" },
    overseasCustoms: false,
    description: plainTextToRichText(fields?.description || ""),
    parameters: (fields?.parameters || []).map(
      (p: ParameterEvidence) => ({
        name: p.name,
        value: p.value,
        groupName: p.groupName || "基本参数",
        highlighted: p.highlighted === true,
      }),
    ),
  };
  const notes: string[] = (result.warnings || []).filter(
    (message: unknown): message is string =>
      typeof message === "string" && (message.includes("参数") || message.includes("参考图")),
  );
  if (!preview && fields && !saved) {
    if (fields.brand) {
      const brands = await fetchBrandsPage({ keyword: fields.brand }).catch(
        () => undefined,
      );
      const matches = brands?.records.filter((b) =>
        [b.name, ...b.name.split("/")].some(
          (n) => n.trim().toLowerCase() === fields.brand.toLowerCase(),
        ),
      );
      if (matches?.length === 1) form.brandId = matches[0].id;
      else notes.push("请核对品牌：" + fields.brand);
    }
    if (fields.category) {
      const flatten = (nodes: CategoryOption[]): CategoryOption[] =>
        nodes.flatMap((n) => [n, ...flatten(n.children || [])]);
      const matches = flatten(
        await fetchCreateCategoryOptions().catch(() => []),
      ).filter((n) => n.label === fields.category);
      if (matches.length === 1) {
        form.categoryId = matches[0].value;
        form.categoryIds = [matches[0].value];
      } else notes.push("请选择对应分类：" + fields.category);
    }
  }
  if (result.pages?.length)
    form.detailDesignJson = JSON.stringify({
      schemaVersion: 1,
      introduction: fields?.description || "",
      mode: result.mode,
      theme: result.theme,
      pages: result.pages,
      studioBinding: { id, title: form.title },
    });
  return {
    id,
    editProductId: row.editProductId,
    productSnapshot: saved?.productSnapshot,
    version: Number(row.version),
    requiresImages: result.requiresImages as boolean | undefined,
    repairInput: row.inputJson ? JSON.parse(row.inputJson) as ListingSourceInput : undefined,
    diagnostics: (result.diagnostics || []) as { attempt: number; stage: string; message: string }[],
    recognizedParameters: (result.productSnapshot?.recognizedParameters || []) as ParameterEvidence[],
    binding:result.plan && result.phase !== "planning_failed" ? {id, title:saved?.form.title || form.title} : undefined,
    introduction:fields?.description as string | undefined,
    notes,
    parameterEvidence: (fields?.parameters || []) as ParameterEvidence[],
    form: { ...form, ...saved?.form },
    files: saved?.imageFiles || files,
  };
}
export type LoadedListing = Awaited<ReturnType<typeof loadListing>>;
