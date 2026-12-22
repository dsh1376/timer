const works = [
  {
    id: 'cypresses',
    widths: [800, 1200, 1552, 1850, 2000, 2400, 2880],
    aspect: 2880 / 2242,
    title: '麦田与柏树',
    date: '1889',
    artist: '文森特·梵高',
    alt: '麦浪上方，一丛深绿色柏树伸进翻卷的云层。',
    history: '梵高在圣雷米画下这片麦田，后来又画了两版，其中一幅小画准备送给母亲和妹妹。',
    source: 'https://www.metmuseum.org/art/collection/search/436535',
  },
  {
    id: 'bridge',
    widths: [1000, 1552, 1850, 2560],
    aspect: 2560 / 2064,
    title: '日本桥',
    date: '1899',
    artist: '克洛德·莫奈',
    alt: '浅绿色拱桥横跨池塘，粉白色睡莲漂浮在树影之间。',
    history: '莫奈亲自设计了吉维尼的水园。这一年，他站在同一个位置，画了十二幅池上的拱桥。',
    source: 'https://www.nga.gov/artworks/74796-japanese-footbridge',
  },
  {
    id: 'wave',
    widths: [1000, 1552, 1850, 2560],
    aspect: 2560 / 1721,
    // Preserve the unprinted paper or silk above the median brightness.
    reservePaper: true,
    title: '神奈川冲浪里',
    date: '约 1830–1832',
    artist: '葛饰北斋',
    alt: '巨浪卷向三艘长船，远处的富士山落在浪峰围出的空隙里。',
    history: '这幅版画出自《富岳三十六景》。印工将靛蓝与当时新引进的普鲁士蓝叠印，画出海浪的深浅。',
    source: 'https://www.metmuseum.org/art/collection/search/45434',
  },
  {
    id: 'paris',
    widths: [1000, 1552],
    aspect: 1552 / 1189,
    // Preserve the unprinted paper or silk above the median brightness.
    reservePaper: true,
    title: '巴黎街道，雨天',
    date: '1877',
    artist: '古斯塔夫·卡耶博特',
    alt: '一对男女共撑一把伞走向前方，巴黎街口的石板路映着天光。',
    history: '画中的路口就在卡耶博特家附近。1877 年，这幅巴黎街景在第三届印象派画展亮相。',
    source: 'https://www.artic.edu/artworks/20684/paris-street-rainy-day',
  },
  {
    id: 'plum',
    widths: [1000, 1552, 1796],
    aspect: 1796 / 1678,
    // Preserve the unprinted paper or silk above the median brightness.
    reservePaper: true,
    title: '月下赏梅图',
    date: '南宋，13 世纪初',
    artist: '马远',
    alt: '圆形扇面上，一位白衣人站在梅树下，枝梢伸向薄雾中的月亮。',
    history: '这幅绢画原是南宋团扇的扇面，后来装裱成册页。左下的白衣人与枝头的月亮遥遥相对。',
    source: 'https://www.metmuseum.org/art/collection/search/44638',
  },
  {
    id: 'apples',
    widths: [1000, 1552, 1850, 2560],
    aspect: 2560 / 2049,
    title: '一篮苹果',
    date: '约 1893',
    artist: '保罗·塞尚',
    alt: '一篮苹果斜倚在桌上，酒瓶两侧散落着苹果和层叠的白布。',
    history: '这是塞尚少数签名的作品之一。1895 年，画商沃拉尔在巴黎为他举办个展时展出了这幅画。',
    source: 'https://www.artic.edu/artworks/111436/the-basket-of-apples',
  },
  {
    id: 'sunday',
    widths: [1000, 1552, 1850, 2560],
    aspect: 2560 / 1720,
    title: '大碗岛的星期天下午',
    date: '1884–1886',
    artist: '乔治·修拉',
    alt: '游人在塞纳河边的阳光和树荫中休憩，右边一位撑伞女子牵着一只猴子。',
    history: '修拉开笔两年后，才在右侧女子的牵绳末端添上小猴。画布四周的彩色边框又是几年后补的。',
    source: 'https://www.artic.edu/artworks/27992/a-sunday-on-la-grande-jatte-1884',
  },
  {
    id: 'moon',
    widths: [1000, 1552, 1850, 2560],
    aspect: 2560 / 2040,
    title: '两人观月',
    date: '约 1825–1830',
    artist: '卡斯帕·大卫·弗里德里希',
    alt: '两个人背对观者站在山路上，隔着老树的枝干凝望一弯新月。',
    history: '弗里德里希自 1819 年起三度描绘望月人。这是第三版，两人的身份至今未定。',
    source: 'https://www.metmuseum.org/art/collection/search/438417',
  },
]

// The painting fills its frame. The head preload and the <picture> read the same
// expression, so the browser starts one file and the slideshow keeps it.
function artSizes(aspect) {
  const tall = (aspect * 100).toFixed(2)
  return `(orientation: portrait) and (min-width: 720px) max(100vw, ${(aspect * 56).toFixed(2)}dvh), `
    + `(orientation: portrait) and (max-height: 700px) max(100vw, ${(aspect * 39).toFixed(2)}dvh), `
    + `(orientation: portrait) max(100vw, ${(aspect * 45).toFixed(2)}dvh), `
    + `(max-width: 480px) 100vw, `
    // The counter column, --sidebar in style.css.
    + `max(calc(100vw - clamp(min(400px, max(336px, 48vw)), 28vw + 140px, 760px)), ${tall}dvh)`
}

if (typeof module !== 'undefined') module.exports = { works, artSizes }
