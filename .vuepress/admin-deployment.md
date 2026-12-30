# 博客管理后台

访问 `/admin/`，以部署环境中配置的管理员账户登录。可以搜索并编辑 `blogs/` 中的 Markdown 文件，也可以新建文件，例如 `other/my-post.md`。编辑器直接使用 Markdown 源文本，包含用于配置标题、日期、标签和分类的 YAML 头部。预览支持普通 Markdown，VuePress 专有语法以发布后的页面为准。

点击「保存并发布」后，服务先使用临时副本构建整个站点。成功时将文章写入 `blogs/` 并切换到新页面，失败时可在原编辑框里修改重试。服务会检查文件版本，在另一窗口已发布更新时要求重新打开文件。

## 本地启动

使用 Node.js 22 或以上版本，在项目根目录运行以下命令。依赖已安装时可跳过 `npm ci`。

```sh
npm ci --legacy-peer-deps
cp .env.example .env
chmod 600 .env
```

在 `.env` 中设置管理员用户名和至少 16 个字符的独立密码，再运行 `npm run serve`。首次启动会构建站点，终端打印后台地址后即可访问 [http://127.0.0.1:8787/admin/](http://127.0.0.1:8787/admin/)。

## 线上部署

在支持 Node.js 和持久磁盘的服务器上运行 `npm run serve`，由进程管理器维持单个实例。让 HTTPS 反向代理将整个站点转发给该进程，同时把 `BLOG_ORIGIN` 设置为对外访问的完整来源，例如 `https://blog.example.com`。服务默认监听 `127.0.0.1:8787`。可将凭据写入服务器的私有 `.env`，或由运行平台注入环境变量。

例如，使用同机 Nginx 并已配置此站点 HTTPS 时，可以在其 `server` 中使用以下转发。设置 `BLOG_TRUSTED_PROXY=127.0.0.1` 后，后台会按代理提供的客户端 IP 限制登录尝试。代理需覆盖此请求头。

```nginx
location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 150s;
    client_max_body_size 2m;
}
```

将服务器的 `blogs/` 保存在持久磁盘上并纳入备份。网页发布会更新这份 Markdown 源文件，提交到 Gitee 仍沿用现有 Git 流程。部署新版本时需保留服务器上通过后台发布的文章。

`npm run dev` 用于现有 VuePress 开发预览，`npm run build` 仍可以单独导出静态站点。在线后台由 `npm run serve` 提供。
