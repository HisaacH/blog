# 司南指北的 Halo 迁移

新站使用 Halo 社区版、杰帕斯博客使用的 [Hao 主题](https://www.halo.run/store/apps/app-MgZJX)和 Willow Markdown 编辑器。迁移来源是当前工作区的 `blogs/` 和首页 `README.md`。博客正文、已有标题、日期、分类和标签导入 Halo，原首页文字放在「关于」页。`docs/theme-reco/` 中只有标题和日期的主题示例保留在原项目目录中。文章导入后，日常编辑和发布在 Halo 管理后台完成。旧文章地址由 Redirects 插件重定向到对应的 Halo 页面。

## 本机预览

从项目根目录运行 `npm start` 启动 Halo。默认绑定 `127.0.0.1:8090`，本机工作目录在 `halo/.local/instance/`，需要 Java 21 或以上版本。保留原版外观时，请另运行 `npm run serve:halo`，它在 8080 端口提供由 Halo 驱动的 VuePress 前台。直接预览工作区 Markdown 时可单独使用 `npm run dev`，该命令也使用 8080 端口。

- [打开原版 VuePress 博客首页](http://127.0.0.1:8080/)
- [打开 Halo 管理后台](http://127.0.0.1:8090/console)
- [打开 Halo 的 Hao 主题预览](http://127.0.0.1:8090/)

本机迁移创建的管理员用户名是 `isaac`，随机密码保存在权限为 `0600` 的 `halo/.local/admin-password`。可在后台个人中心修改密码。

在全新的本机目录重复迁移时，先以 `HALO_LOCAL_DISABLE_BASIC_AUTH=false sh halo/start-local.sh` 启动一次，再运行 `node halo/migrate.mjs --local`。完成后以普通命令重启，恢复 Halo 默认的登录设置。迁移脚本需要 Node.js 22 或以上版本与项目已有的 npm 依赖。`node halo/migrate.mjs --check` 可以在不连接 Halo 的情况下检查来源文件。

## 使用 Docker Compose

Compose 启动 VuePress 前台和 Halo。Halo 复用现有的 PostgreSQL 16 容器 `isaacyn-pg`。首次部署时，在数据库所在的服务器上把它加入专用网络。

```sh
docker network inspect sinan-halo-db >/dev/null 2>&1 || docker network create --internal sinan-halo-db
docker network connect sinan-halo-db isaacyn-pg
```

在项目根目录复制 `halo/.env.example` 到 `halo/.env`，填写 Halo 使用的数据库名、用户名和密码。`HALO_DB_PORT` 使用容器内的端口，默认 `5432`。如需指定 PostgreSQL schema，可设置 `HALO_DB_SCHEMA`，例如 `HALO_DB_SCHEMA=halo`。留空时由数据库账号的 `search_path` 决定。后续若更换数据库容器或网络，可调整 `HALO_DB_HOST` 和 `HALO_DB_NETWORK`。填写后启动服务。

```sh
docker compose --env-file halo/.env -f halo/compose.yaml up -d --build
```

已有部署可以在服务器的博客仓库运行 `sh halo/update-blog.sh` 更新前台。第一次先运行 `git pull --ff-only origin release` 下载脚本。脚本会拉取 `release`，仅在博客镜像源文件变动或旧镜像缺少构建标记时构建 `blog`，然后等待博客通过健康检查。调整 `halo/.env` 中的博客配置时，Compose 可复用现有镜像。

默认通过 `http://127.0.0.1:7777/` 访问博客，通过 `http://127.0.0.1:7776/console` 进入后台。如果连接的是 Halo 的空数据库，首次打开后台需要初始化。宿主机端口可在 `halo/.env` 用 `BLOG_PORT` 和 `HALO_PORT` 调整。Halo 的附件和运行文件保存在 `halo-data` 卷。

如果要从另一台机器临时通过服务器 IP 访问博客，在 `halo/.env` 设置 `BLOG_HOST=0.0.0.0`，并将 `BLOG_ORIGIN` 设为实际访问的 HTTP 地址，例如 `http://服务器IP:7777`。如需直接访问 Halo 后台，可另设 `HALO_HOST=0.0.0.0`，并将 `HALO_EXTERNAL_URL` 设为后台实际地址，例如 `http://服务器IP:7776`。使用宿主机反向代理时，可以让两个服务继续绑定 `127.0.0.1`。

部署到公网时，在 `halo/.env` 设置 `BLOG_ORIGIN` 和 `HALO_EXTERNAL_URL` 为各自的 HTTPS 地址，再将这两个域名分别反向代理到宿主机的博客和 Halo 端口。 [Halo 反向代理文档](https://docs.halo.run/guide/install/docker-compose#%E5%8F%8D%E5%90%91%E4%BB%A3%E7%90%86)

如需从仓库导入初始文章和主题，打开正式 Halo 域名的 `/console` 完成初始化，在个人中心创建用于此次迁移的管理员个人令牌。在项目根目录执行 `sh halo/start-local.sh --download-only` 准备主题和编辑器，然后通过环境变量传入 `HALO_URL` 和 `HALO_TOKEN`，运行 `node halo/migrate.mjs`。已完成导入的文章会被跳过，后台后来修改的正文会保留。

本机试用期间在 Halo 后台新增的文章保存在本机 Halo 数据库。若需要一起搬迁到生产环境，请使用 Halo 的[备份与恢复](https://docs.halo.run/guide/use/backup)，让正式站点接收完整的 Halo 内容。

## 七牛云图片存储

Halo 使用官方 S3 插件将新上传的附件写入七牛云 `risaac-blog` 空间的 `blog/` 目录，公开图片从 `https://oss.isaacyn.cn/blog/` 加载。若七牛控制台显示不同的 S3 空间名，可通过 `KODO_BUCKET` 指定。已有附件仍按原地址访问。 [Halo S3 插件](https://github.com/halo-dev/plugin-s3)

在七牛控制台打开该空间的「空间概览」，将 S3 Region ID 填到 `halo/.env` 的 `KODO_REGION`，再填写 `KODO_ACCESS_KEY` 和 `KODO_SECRET_KEY`。通过环境变量提供 Halo 管理员个人令牌 `HALO_TOKEN`，在部署机器的项目根目录执行下面的命令。远程执行时将 `HALO_URL` 改为实际的 HTTPS 管理地址。 [七牛 S3 服务域名](https://developer.qiniu.com/kodo/4088/s3-access-domainname)

```sh
HALO_URL=http://127.0.0.1:7776 node --env-file=halo/.env halo/migrate.mjs --configure-kodo
```

命令安装并启用 S3 插件，验证七牛存储策略，再将其设为管理端和个人中心的默认附件策略。也可以在 Halo 的「附件 → 存储策略」手动配置同一个策略，选择 HTTPS 和 Path Style，填入七牛控制台显示的 S3 Endpoint、Region 和桶名，上传目录填写 `blog`，绑定域名填写 `oss.isaacyn.cn`，然后在「设置 → 附件配置」选为默认策略。 [Halo 附件设置](https://docs.halo.run/guide/use/settings#%E9%99%84%E4%BB%B6%E8%AE%BE%E7%BD%AE)

首页动漫背景和默认文章封面从七牛直接加载，分别使用 `https://oss.isaacyn.cn/blog/sinan-anime-coast.png` 和 `https://oss.isaacyn.cn/blog/bg2.png`。如需换地址，可以在 `halo/.env` 设置 `BLOG_HERO_URL` 和 `BLOG_DEFAULT_COVER_URL`。首页动画按默认背景的构图运行，替换背景时可在 `README.md` 把 `animateBackground` 设为 `false`。已经单独设置过封面的文章仍使用自己选中的图片，若旧封面还在 Halo 本地存储，可把该文章的封面换成七牛附件后重新发布。

博客可选用小米 MiSans 字体。将官方 WOFF2 字体上传到七牛空间 `risaac-blog` 的 `blog/` 目录，在 `halo/.env` 将 `BLOG_FONT_URL` 设为文件的公开 HTTPS 地址，再重新构建博客服务。字体响应须允许博客域名跨域读取。地址留空时，浏览器使用设备上的字体。

要从七牛加载站点标志、浏览器标签页图标和作者头像，将 `.vuepress/public` 中的 `ava.png`、`favicon.ico` 和 `avatar.jpg` 按原文件名上传到 `risaac-blog` 的 `blog/`，然后在 `halo/.env` 设置 `BLOG_BRAND_ASSET_BASE_URL=https://oss.isaacyn.cn/blog` 并重新构建博客。留空时使用站点内置图片。

## 使用原版 VuePress 前台

在 Halo 中编辑并发布文章后，前台默认每 15 秒检查一次已发布内容。检测到正文、标题、标签、分类、发布状态或链接变更时，服务在临时目录构建站点。完成后自动切换到新页面。同步或构建失败时，已生成的页面会继续提供访问，服务会在下一轮重试。

每次完整构建默认最多运行 5 分钟，Vite 编译和 VuePress 页面渲染共用这一上限。服务器构建较慢时，可以在 `halo/.env` 设置 `BLOG_BUILD_TIMEOUT_MS`，单位为毫秒。构建阶段和失败原因会出现在 `docker compose logs blog` 中。

Compose 默认把博客容器限制为一个 CPU 核心的算力，可用 `BLOG_CPUS` 调整。初次构建完成前博客返回 503。同步或构建连续失败时，前台会逐步拉长重试间隔，避免反复构建占用资源。

原首页、Reco 主题、字体和导航来自项目现有的 VuePress 配置。原文章沿用原路径。新文章位于 `/blogs/halo/`，Halo 草稿和私有文章不会进入公开站点。普通 Markdown 由 VuePress 渲染，Halo 富文本文章沿用已发布的 HTML 正文。图片附件从 Halo 的公开地址加载。

在 Halo 的文章设置中选择「封面图」，发布后图片会显示在列表卡片和详情页。正文图片可以从编辑器插入，也可以使用 Markdown 图片语法。导航栏的 Categories 和 Tags 下拉菜单会列出当前已发布文章使用的分类和标签，并提供全部分类与全部标签的入口。

在 Halo 后台的「页面」中编辑「公告」并发布。公告页面的别名为 `announcement`，可见性需要设为「公开」。取消发布后，博客前台会隐藏公告。和文章一样，公告会在下一次同步构建完成后更新。需要给现有站点补建初始公告时，可以沿用迁移认证参数运行 `node halo/migrate.mjs --announcement-only`，也可以直接在后台创建同别名的页面。 [Halo 页面管理](https://docs.halo.run/guide/use/pages)

线上可以让反向代理把博客域名转发给 Compose 的 `BLOG_PORT`，再把管理域名转发给 `HALO_PORT`。`HALO_EXTERNAL_URL` 应设置为 Halo 的管理域名。前台进程使用 `BLOG_ORIGIN` 配置博客域名，通过 `HALO_URL` 读取 Halo 公共 API，通过 `HALO_PUBLIC_URL` 为浏览器生成后台和图片链接。示例值见 [halo/.env.example](../halo/.env.example)。前台读取公开内容，无需个人令牌。
