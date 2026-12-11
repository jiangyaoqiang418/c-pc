# Umaomao 商城首屏与抓取验收

## 发布方式

在 C-PC 根目录使用 Node 22 和 pnpm，图片处理机需安装 libwebp 的 cwebp。生产发布包含同一次构建的 dist 和 server 目录。仅发布 dist 会缺失 HTML 渲染、路由校验和动态地图。

```sh
pnpm build
pnpm catalog:images
pnpm start
```

- 进程由服务管理器常驻，工作目录是包含 dist 和 server 的目录，默认监听 127.0.0.1:4178。ORDER_API 默认是 https://umaomao.com/api/order，可指定同环境订单网关地址。只发匿名请求，不传访客身份。
- 图片脚本为本站在售商品封面生成 360、960 像素 WebP。新商品在下次生成前用原图。增量生成后重启渲染服务以加载新文件名。先在独立发布目录构建再切换，避免旧服务引用的资源被构建清空。
- 在裸域 HTTPS server 内保留现有 root、证书、API、文件及其他业务代理。用 [storefront.conf](../server/storefront.conf) 替换 SPA 全局回退，删除冲突的全局 404 转首页配置。静态文件由 Nginx 读取，其他页面交给 Node。开发服务器和 Vite preview 不执行此路由规则。
- 先为 www.umaomao.com 签发覆盖该主机名的有效证书，再按实际路径合并 [redirect.conf](../server/redirect.conf)。已有 HTTP server 时合并同名块。先 nginx -t，成功后再 reload。TLS 握手失败时浏览器收不到 301。
- 发布后先验证下表，再向已验证的 GSC 站点提交 https://umaomao.com/sitemap-index.xml。检查抓取数、发现网址、商品增强项和实际索引情况。回滚时还原原 Nginx 配置与上一版静态目录，再停止渲染进程。

## 数据口径

首次访问首页、分类目录、分类列表和商品详情时，浏览器和爬虫获得相同 HTML。Vue 挂载后接管界面，站内切换清理旧结构化数据。分类使用现有 categoryId 查询参数，分页保留 page。关键词和筛选 URL 可抓取，并标记 noindex,follow。登录、交易和其他纯 SPA 路由不入地图。

地图从公开新品分页和有商品的启用分类树读取。商品范围跟随商城公开列表，排除下架及零库存商品。已上架但售罄的详情仍可展示 OutOfStock。商品 lastmod 来自更新时间，分类取所属商品最近更新时间，目录取全站商品最近更新时间。地图预热后缓存 10 分钟，刷新失败时保留上次完整结果。单个分片最多 40,000 条，合并网址超过 50,000 条时 sitemap.xml 返回索引。

商品价格沿用 USDT。没有真实评价时省略 aggregateRating。未提供发货天数时仅说明物流查询方式。官方社媒链接确认后再写 sameAs。选词和选购指南等待关键词、需求量和难度数据。

## 2026-12-11 本地 QA

本机 Nginx + Node 读取线上公开商品接口。以下结果不代表生产已发布。

| 检查 | 结果 |
| --- | --- |
| robots.txt、llms.txt、索引及 XML 分片 | 200，分别为 text/plain 和 application/xml，索引与合并地图网址一致 |
| 地图逐条请求 | 10/10 返回 200，包括 2 个商品、5 个实际分类和 3 个目录入口。每页一个 H1，canonical 与预期一致 |
| Chrome 开关 JS | OPPO Pad 5 商品页及手机数码分类页均通过，主图实际加载 WebP。GPTBot 首页包含商品 |
| 商品 JSON-LD | 两件商品分别为 1250、9999 USDT，均无评价。已解析 Product、Offer、BreadcrumbList 和 FAQPage |
| 错误路径 | 随机路径、错误静态资源、未知商品、无效分类、越界分页和缺失分片均返回 404 |
| 查询参数 | keyword、sort、filter、color 均输出 noindex,follow |
| www 跳转 | 临时证书和本地端口验证 301，保留路径与查询参数 |
| 合成数据 | 20 个不同商品标题均包含商品名，单 H1。多规格、缺货、评分、转义、第二页 canonical 通过。50,001 个商品网址拆为 40,000 和 10,001，去重无遗漏 |
| 构建与已有测试 | pnpm build 通过。pnpm test 629 通过，4 失败，1 个未处理异常。原始提交 738a805 复现同样的参数编辑、SKU 校验和草稿问题 |

线上复测时随机路径、robots.txt、llms.txt、sitemap.xml 均返回 831 字节 HTML，www 证书域名不匹配。裸域 HTTP 正常 301。尚未验证 Google 富媒体资格、GSC 抓取与收录。公开站点仅 2 件在售商品，暂不满足 10 个真实商品增强项和 20 个真实商品抽样的数量条件。
