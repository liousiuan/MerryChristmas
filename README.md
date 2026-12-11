# 星愿 · Christmas Wonderland

一份可以亲手拆开的数字圣诞礼物。

[在线体验](https://liusiyuan586-hue.github.io/MerryChritmas/) · [手势图解 PDF](output/pdf/星愿手势操作指南.pdf) · [运行截图](docs/screenshots/)

![星月夜的实际运行画面](docs/screenshots/01-starry.jpg)

## 项目介绍

「星愿」是一个可定制的 3D 圣诞网页。三棵粒子树分别生长在樱花暮色、北极光和油画雪村里。你可以把照片挂上枝头，让星光散开，或在树下拆开一封留给某个人的信。

网页支持鼠标、触屏、键盘和摄像头手势，可以替换示例相片、填写祝福和情书。摄像头画面在当前设备处理，个性化设置保存在当前浏览器。

## 操作

初次进入是「星月夜」。在底部可以切换「樱花之梦」或「极光之境」。拖动画面旋转，使用滚轮或双指缩放。点击树上的拍立得进入相册，树下红色礼盒可以直接打开。

打开网页右下角的「操作指南」，选择「查看 PDF」在新标签页阅读手势图解，或选择「下载 PDF」保存到设备。

| 方式 | 操作 |
| --- | --- |
| Space | 散开或聚合 |
| 1 / 2 / 3 | 樱花之梦、极光之境、星月夜 |
| A / 左右方向键 | 打开相册／翻页 |
| W / H / G | 许愿／播放爱心／唤出礼物 |
| F / M / Esc | 全屏／音乐／退出当前交互 |
| 鼠标／触屏 | 旋转、缩放、打开或拖动拍立得 |

右上角的眼睛图标开启沉浸模式。移动鼠标或触碰画面可找回界面，Esc 也能退出。相册内可以放大照片、自动播放、替换和排序。许愿文字在当前画面飞过即可，默默许愿同样可以放飞。

### 摄像头

在线版使用 HTTPS。本地开发时可在 `localhost` 上体验手势。点击右上角摄像头图标，授权后等待识别提示。将整只手放在画面中，做静态手势时可稍停半秒。

| 默认手势 | 操作 |
| --- | --- |
| 张掌停住／握拳 | 散开粒子／聚合成树 |
| 张掌时向一侧平移 | 旋转场景 |
| 双掌靠近／拉开 | 缩小／放大 |
| 同时伸出食指和小指 | 切换主题 |
| 单食指停住／在相册横拨 | 打开相册／左拨上一张，右拨下一张 |
| 拇指和食指捏合 | 松开确认，捏住移动则拖动照片 |
| 竖起拇指 | 开始许愿，放下后再举起可放飞愿望 |
| 双手比心 | 播放爱心动画，默认接着唤出礼盒 |

摄像头画面默认隐藏，屏幕下方会提示正在识别的动作。可在「个性化设置 → 手势」显示骨架、调整灵敏度或修改动作映射。模型和 WASM 从站点加载，摄像头画面在当前设备处理。键盘、鼠标和触屏也能完成上述交互。

## 定制成自己的礼物

1. 在「个性化设置」填写收礼人、赠送人、纪念日期、祝福、情书和爱心文字。
2. 在相册中选择「编辑相册」。随项目提供的 12 张冬日照片是示例。可以替换图片，并为每张照片添加标题、日期、地点、回忆和独立祝福。
3. 在「祝福与礼物」选择礼盒触发方法与内容。可以选水晶球、冰晶、戒指、项链，也可以上传图片、短视频或使用情书。
4. 在「音乐」为每种主题上传音乐，或保留内置合成旋律。右上角音乐按钮可播放和暂停。所有设置在应用后保存在当前浏览器。

「导出配置」可生成带个人媒体的 JSON，方便备份与迁移。在另一设备导入后，选择「应用并保存」。静态分享可先编辑 [personal.json](public/config/personal.json)，再执行构建。如果浏览器已有本地设置，以该浏览器保存的版本为准。

定制 JSON 中可新增 `photos` 数组，最多 12 条。图片和音乐也可放在 `public/assets/` 后通过相对路径引用。

```json
{
  "version": 1,
  "theme": "starry",
  "recipient": "小雪",
  "date": "2026-12-25",
  "photos": [
    {
      "id": "first-snow",
      "src": "assets/photos/winter-01.webp",
      "title": "第一场雪",
      "date": "2026-12-10",
      "place": "山脚",
      "note": "那天我们走了很久，鞋底一直有雪。",
      "blessing": "愿年年都能一起看初雪。"
    }
  ]
}
```

## 本地开发

使用 Node.js 22.18+ 或更新的 LTS 版本。

```bash
git clone https://github.com/liusiyuan586-hue/MerryChritmas.git
cd MerryChritmas
npm ci
npm run dev
```

打开终端显示的本地地址。手势、场景和个性化配置分别位于 `src/gestures/`、`src/scene/` 和 `src/storage/`。

```bash
npm test
npm run build
npm run preview
npx playwright install chromium
npm run test:e2e
```

可将 `WONDERLAND_BROWSER` 设为 `msedge` 或 `chrome` 使用已安装的浏览器。测试可通过 `WONDERLAND_TEST_URL` 指定已运行的开发或生产预览 URL。运行 `npm run test:screenshots` 只执行截图测试。
保持本地服务运行后，`npm run test:perf` 可重新采样帧时间与 JavaScript 堆占用。

## GitHub Pages

`main` 分支上的提交会触发 [发布工作流](.github/workflows/pages.yml)。工作流安装锁定的依赖、运行逻辑测试并构建 Vite 项目，把 `dist/` 发布到 GitHub Pages。Vite 使用相对资源路径，使场景图、模型和手势运行时能从 `/MerryChritmas/` 子目录加载。

发布版包含示例照片与祝福。访客在界面里上传的照片和修改的设置保存在各自的浏览器。 [部署记录](https://github.com/liusiyuan586-hue/MerryChritmas/actions/workflows/pages.yml)

- [静态部署指南](docs/部署指南.md)
- [素材来源与授权](docs/资源说明.md)
