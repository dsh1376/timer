# 计时

[打开计时](https://dsh1376.github.io/timer/) · [查看部署记录](https://github.com/dsh1376/timer/actions/workflows/pages.yml)

首行按北京时间显示今天的日期和星期，零点自动更新。计时从北京时间 2026 年 11 月 7 日零点开始，按天、时、分、秒累计。每满 24 小时计一天，跨年不清零。重新打开页面或从后台返回时，页面根据设备时钟重新计算。

## 看画

8 幅作品每 30 秒自动切换。点暂停键会同时停住轮播和画内动态，计时照常继续。点左右箭头、按键盘方向键，或在画面上左右滑动，都可以手动翻页。切回页面后重新开始计算轮播间隔。

打开或刷新页面时默认显示原画。点切换控件中的「原画」或「ASCII」切换模式。两种模式都等比铺满画框，边缘随屏幕比例裁切，翻页时保留当前模式。ASCII 模式在纸底上用彩色字符表现原画的明暗和轮廓。页面随系统外观使用浅色或深色配色；深色模式下字符画反转为深底亮字，色相不变。画名下方列出作者、年代和简短背景。点画名可打开馆藏记录，查看完整构图。

点彩球图标可以放出或收起皮球，拖动后松手可以把它抛出。系统开启减少动态效果时，作品静态展示，切换时跳过动画，皮球仅随拖动移动。

## 作品与图源

| 作品 | 画家 | 年代 | 馆藏 |
| --- | --- | --- | --- |
| [麦田与柏树](https://www.metmuseum.org/art/collection/search/436535) | 文森特·梵高 | 1889 | 大都会艺术博物馆 |
| [日本桥](https://www.nga.gov/artworks/74796-japanese-footbridge) | 克洛德·莫奈 | 1899 | 美国国家美术馆 |
| [神奈川冲浪里](https://www.metmuseum.org/art/collection/search/45434) | 葛饰北斋 | 约 1830–1832 | 大都会艺术博物馆 |
| [巴黎街道，雨天](https://www.artic.edu/artworks/20684/paris-street-rainy-day) | 古斯塔夫·卡耶博特 | 1877 | 芝加哥艺术博物馆 |
| [月下赏梅图](https://www.metmuseum.org/art/collection/search/44638) | 马远 | 南宋，13 世纪初 | 大都会艺术博物馆 |
| [一篮苹果](https://www.artic.edu/artworks/111436/the-basket-of-apples) | 保罗·塞尚 | 约 1893 | 芝加哥艺术博物馆 |
| [大碗岛的星期天下午](https://www.artic.edu/artworks/27992/a-sunday-on-la-grande-jatte-1884) | 乔治·修拉 | 1884–1886 | 芝加哥艺术博物馆 |
| [两人观月](https://www.metmuseum.org/art/collection/search/438417) | 卡斯帕·大卫·弗里德里希 | 约 1825–1830 | 大都会艺术博物馆 |

大都会艺术博物馆的图像取自其开放馆藏。其余四幅采用维基共享资源收录的公版图像，包括[莫奈](https://commons.wikimedia.org/wiki/File:Claude_Monet,_The_Japanese_Footbridge,_1899,_NGA_74796.jpg)、[卡耶博特](https://commons.wikimedia.org/wiki/File:Caillebotte_Rue_de_Paris.jpg)、[塞尚](https://commons.wikimedia.org/wiki/File:Paul_C%C3%A9zanne_-_The_Basket_of_Apples_-_1926.252_-_Art_Institute_of_Chicago.jpg)和[修拉](https://commons.wikimedia.org/wiki/File:Georges_Seurat_-_A_Sunday_on_La_Grande_Jatte_%E2%80%94_1884_-_1926.224_-_Art_Institute_of_Chicago.jpg)的作品。每篇中文介绍的资料链接保存在 [site/works.js](site/works.js)。

## 本地使用与部署

直接打开 [site/index.html](site/index.html) 即可使用。修改起点时，同步更新页面中的 `time#start` 元素和[计时测试](test/elapsed.test.mjs)。

在项目根目录运行以下命令，测试计时并生成可部署的静态文件。

```sh
node --test
node build.mjs dist
```

[GitHub Actions](.github/workflows/pages.yml) 在提交拉取请求时运行测试和构建。推送到 `main` 后，工作流会将构建产物发布到 GitHub Pages，并检查线上资源。项目地址已从 `/countdown/` 迁至 `/timer/`，请更新旧书签。

## 字体

数字和字符画使用 [OpenMono](site/OpenMono-OFL.txt)，中文使用[屏显臻宋](site/ClearHan-OFL.txt)。两款字体均按 SIL OFL 1.1 授权。排版和资源约定见 [DESIGN.md](DESIGN.md)。
