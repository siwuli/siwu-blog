<div align="center">
  <img src="web/favicon/siwu-plane.svg" width="64" alt="红色纸飞机">
  <h1>SIWU · 十五</h1>
  <p>写文章，放照片，给来访的人留一首歌。</p>
  <p><a href="#快速开始">快速开始</a> · <a href="#写文章">写文章</a> · <a href="#部署">部署</a> · <a href="docs/history.md">版本沿革</a></p>
</div>

![夜间模式下的文章封面、阅读目录和正文](docs/reader.png)

## 可以做什么

- **阅读**　Markdown 文章、代码高亮、表格逐行阅读、目录进度、思维导图和专注模式。
- **首页**　纸飞机滚动动效、日夜壁纸、精选相册和歌单。访客可以随机切换当前模式下的壁纸。
- **发现**　全文搜索、时间归档、分类、标签、书签、RSS 和 Atom。
- **管理**　编辑首页文案、上传照片与音乐、维护书签和管理用户。文章通过 Markdown 文件发布。

## 快速开始

准备 Node.js 24 和 Python 3.12，确保终端里的 `python` 指向 Python 3.12。建议在虚拟环境内安装依赖。

```sh
git clone https://github.com/siwuli/siwu-blog.git
cd siwu-blog
python -m venv .venv
# macOS / Linux
. .venv/bin/activate
# Windows PowerShell 使用 .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
npm ci
npm run dev
```

初次运行会提示设置管理员密码，输入时终端不回显。打开 [本地首页](http://127.0.0.1:8787/) 或 [管理台](http://127.0.0.1:8787/admin/)。默认管理员名为 `admin`。空相册、空歌单和空书签会自动从首页隐藏。

`npm test` 在临时目录里构建站点，检查文章目录、订阅文件、API 和管理员登录。测试使用独立账号和随机密码。

## 写文章

1. 在 [content/posts.json](content/posts.json) 里添加一条记录。保留至少一篇文章，构建器按日期倒序排列。
2. 在 `content/` 下添加对应的 Markdown 文件。例如下面这篇使用 `hello-world.md`。
3. 可选配同名的 `hello-world.webp` 封面。没有封面时使用纸飞机图标。
4. 运行 `npm run build` 并刷新浏览器。新的归档、搜索索引、订阅和站点地图会一起生成。

```json
{
  "id": "hello-world",
  "title": "春天的第一封信",
  "category": "生活",
  "tags": ["散步", "照片"],
  "date": "2026-03-21",
  "summary": "沿着河岸一直走到日落。"
}
```

文章 ID 使用小写英文字母、数字和连字符。内置分类为技术、作品、生活、随笔，定义在 [scripts/taxonomy.py](scripts/taxonomy.py)。二至四级标题会进入目录。Markdown 支持原生 HTML，只构建可信作者的内容。

## 改成自己的站点

| 位置 | 用途 |
| --- | --- |
| `content/about.html` | 个人介绍和联系入口 |
| `web/index.html`、`web/home/` | 首屏、动画和首页交互 |
| `web/post.html`、`web/reading.*` | 文章模板、阅读器和思维导图 |
| `partials/`、`styles/` | 构建时复用的样式与页面逻辑 |
| `web/admin/`、`server/index.mjs` | 管理台与 Node.js API |
| `scripts/` | 构建、开发预览和测试 |

示例站使用纸飞机图标、示例联系方式和一篇演示文章。上线前请修改站名、联系方式、介绍和媒体素材。首页文案及日夜壁纸可以在管理台配置。头像、壁纸、文章原文、音乐和账号数据均由站长自行管理。

## 部署

设置 `SITE_URL` 后运行 `npm run build`，把生成的 `dist/` 作为静态根目录。用 `npm start` 启动 API，反向代理将同域的 `/api/siwu/` 原路径转发到回环地址的 API 端口。生产环境请使用 HTTPS，覆盖来自外部请求的转发头。本站按根路径部署。

| 环境变量 | 说明 |
| --- | --- |
| `SITE_URL` | 构建使用的站点根地址，如 `https://example.com` |
| `PORT` | API 端口，默认 8787 |
| `DATA_DIR` | 持久化数据目录，默认 `server/data`，生产环境请指定站点根目录之外的独立路径 |
| `ADMIN_USER`、`ADMIN_PASSWORD` | 首次启动时创建管理员。已有账号后在管理台改密 |
| `MAX_UPLOAD_MB` | 单张图片大小限制，默认 25 MB |

API 通过环境变量读取配置。用进程管理器注入密钥，避免把配置、日志、账号或备份放进静态目录和 Git。公开部署前请确认是否接受开放注册，并按需限制注册和上传。当前存储按单进程运行设计，迁移或升级时单独备份数据目录。

## 致谢和许可

本项目源自 [Firefly](https://github.com/CuteLeaf/Firefly)，保留了原作者的许可声明。当前版本使用 Python 生成静态页面，Node.js 提供 API。滚动与动效使用 [Lenis](https://github.com/darkroomengineering/lenis) 和 [GSAP](https://gsap.com/)，图像处理使用 [sharp](https://sharp.pixelplumbing.com/)。

仓库代码按 [MIT](LICENSE) 开源。依赖沿用各自的许可，包括 [GSAP 标准许可](https://gsap.com/standard-license/)。线上站点的文章、插画、照片和音乐不包含在本仓库授权范围内。
