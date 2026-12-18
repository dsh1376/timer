# 页面设计

让原作与计时各占一块空间。选用有馆藏来源的公版画作，保留笔触和原色，署名链接到原作。避免生成式壁纸、装饰线、标语和无功能的图标。

当前使用梵高的[《麦田与柏树》](https://www.metmuseum.org/art/collection/search/436535)（1889）。横屏左侧计时、右侧展示画作，竖屏上画下字。裁切时保留柏树和麦田。

计时区用暖白底和深墨绿色文字。用 [OpenMono](https://github.com/anomalyco/openmono/tree/v1.002) 显示数字，用[屏显臻宋](https://github.com/airinghost/clear-han-serif-subset/tree/d32c8d142f81dd0c203a8b5f149c22a29ad3f769)显示中文。两款字体的子集由 GitHub Pages 同域分发。新增文案时，检查字库是否覆盖新字符。突出天数，时分秒保持在一行。

彩色拼接皮球只在画内弹跳。支持拖动和暂停。系统开启减少动态效果时，皮球默认静止。
