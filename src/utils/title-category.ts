import type { CategoryOption } from '@/service/api/category';

const aliases: Array<{ title: RegExp; category: RegExp }> = [
  { title: /ipad|平板/i, category: /平板|电脑|数码/ },
  { title: /iphone|手机|mate\s*\d|galaxy/i, category: /手机|数码/ },
  { title: /macbook|笔记本|电脑/i, category: /笔记本|电脑|数码/ },
  { title: /耳机|airpods/i, category: /耳机|影音|数码/ },
  { title: /口红|粉底|眼影|彩妆/i, category: /彩妆|美妆/ },
  { title: /面霜|精华|洁面|防晒/i, category: /护肤|美妆/ },
  { title: /运动鞋|跑鞋|球鞋/i, category: /运动鞋|鞋靴|运动/ },
  { title: /t恤|衬衫|外套|连衣裙|羽绒服/i, category: /服装|服饰/ }
];

export function matchTitleCategory(title: string, options: CategoryOption[]): string | undefined {
  const text = title.trim().toLocaleLowerCase();
  if (!text) return;
  const candidates: Array<{ id: string; score: number }> = [];
  function visit(nodes: CategoryOption[], depth: number) {
    for (const node of nodes) {
      const words = node.label.toLocaleLowerCase().split(/[\s/、&，]+/).filter(word => word.length > 1);
      const direct = words.filter(word => text.includes(word));
      const alias = aliases.find(row => row.title.test(text) && row.category.test(node.label));
      const score = direct.length ? 100 + Math.max(...direct.map(word => word.length)) * 10 + depth : alias ? 10 + depth : 0;
      if (score) candidates.push({ id: node.value, score });
      visit(node.children || [], depth + 1);
    }
  }
  visit(options, 0);
  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length > 1 && candidates[0].score === candidates[1].score) return;
  return candidates[0]?.id;
}
