# 网站总览：页面、网址参数、通用技术、目录

> 观晋项目说明的分册，加页面、改页头导航、样式规范、字体、动效、缓存、测试脚本前读。
> 总则、铁律和索引在根目录 `AGENTS.md`。这里只写现在是什么样、为什么、别做什么；哪天改了什么写进提交信息。

## 2. 网站地址和页面

线上地址：**https://h25qs85hy2-sudo.github.io/shanxi-gujian/**

| 页面 | 文件 | 代码 | 内容 |
|---|---|---|---|
| 地图（首页） | `index.html` | `src/map/` | 531 处国保地图、时间轴、片区、筛选、名片。2026-12-06 作者定首页改成地图；2026-12-09 加了封面（直接打开首页先是封面，点“进入地图”才进地图，见 map.md“首页封面”） |
| 屋顶变形器 | `roof.html` | `src/main.ts`、`src/roof/` | 参数化屋顶，形制、变化、时代三步面板（原来在首页） |
| 模型总页 | `models.html` | `src/models/` | 导航“模型”点进来。一屏：上面一座能转、能拆的模型（陈列背景），下面九座按同一比例站一排，点哪座台上换哪座。`?m=muta` 指定哪一座，读者换座时写回网址；不写是应县木塔。做法见下面“模型总页的画面” |
| 同比例对比 | `compare.html` | `src/compare/` | 9 个模型按同一比例的正面、侧面剪影，可并排、叠在一起或拉线对照，旁边站一个 1.7 米的人；剪影由各模型的生成程序现场照出来，和模型页一致。做法见下面“同比例对比的画面”。切到“3D”是同一套模型和贴图并排放进一个场景（只能并排）。`?ids=nanchan,foguang&side=side&mode=overlay&look=3d` 预选，读者在页面里换了选择也写回网址（`replaceState`），复制出去就是眼前这一组。3D 模式只读模型、不画剪影。“保存对比图”生成 1080 宽、按内容定高的 PNG（`src/compare/image.ts`，点了才读入；弹窗和分享图共用 `src/share/ui.ts` 的 `wireImageDialog`），图上写每座的年代、宽高、精度，有“示意”的加一行提醒，二维码指向当前这一组，网址只写和默认不同的参数，码才不会太密。并排超过四座时分两排、名字写在剪影下面。参加对比的模型清单只在 `src/compare/ids.ts` 一处写（建筑页的对比链接也读它），加模型时 `ENTRIES` 漏写会在类型检查时报错。古建入门“读等级”、页头“建筑”下拉底部、有模型的建筑页“读等级”末尾都链过来 |
| 专题：从唐到清 | `topic.html` | `src/topic/` | 2026-12-15（外部评估 11.3），作者看过样片定下：不单占导航一项，从古建入门末尾“试一试”下面的专题卡片、地图右栏“年代”页的“接着看”链过来，页尾接南禅寺、佛光寺建筑页和模型总页，页头导航在这一页高亮“古建入门”，页内开头写“古建入门 · 专题”。开场是一座示意大殿的横剖面（`opening.ts`，SVG），左半边停在唐，右半边从唐变到宋、清，红虚线是唐的屋面；正反向滚动按唐、宋、清依次取景，可拖动、点朝代或手动播放。图放不下或要求减少动效时不固定，默认左唐右清。点读数突出相应部位及依据表中的行，进入立体图时同步所选时代；尺寸和屋面曲线取屋顶变形器的 `references.ts`、`params.ts`，下面三个读数各标实测 / 规定 / 换算 / 推测，两个参照点之间标“插值”。四张问题卡在图下面，正文按四个问题组织：唐宋到明清屋顶、出檐、斗拱怎么变（参照数字列成表，默认收起，`#era-table` 直接打开；嵌 `roof.html?embed` 拖时代看立体的，注明中间是插值、元代没有参照）；同是唐代南禅寺和佛光寺差在哪（佛光寺建筑页读等级表挑六行、古建入门的举高对比，嵌 `compare.html?embed` 正面剪影）；斗拱怎么逐跳出（古建入门总铺作次序、佛光寺拆结构第 3 条，先摆一张柱头铺作实拍，点了才读佛光寺模型，横剖逐跳点亮，消息里的 `near` 让镜头比建筑页近）；两座的空间（两张同比例柱网图 `plans.ts`，柱位、柱距取自两座模型的参数表，殿内柱子一行，嵌侧面叠合剪影）。不另写事实，全取已有条目，倍数、面积由柱距算出，出处照常角标、页尾列全。手机上尺寸表的说明收起，点标签在那一行下面展开。`compare.html?embed` 去掉页头和对比页自己的标题说明，整页高度和变形器一样报给外面（剪影画好、名目写出来以后才报第一次），手机上并排的画面收到刚好放下剪影；`&solo` 只留画面和名目 |
| 建筑总目录 | `buildings.html` | `src/buildings/` | 全部建筑页，按四个片区排成照片卡片，片区里按建议路线（`data/routes.json`）的站序排、卡片上标第几站，路线外的按 S 级在前、年代早晚；片区标题旁“在地图上看这条路线”链到 `./?region=片区`。标了“想去 / 去过”的卡片有角标，可按标记筛选。导航“建筑”点进来。2026-12-16 起是“图鉴”（外部评估 11.4，`src/buildings/atlas.ts`）：筛选框下面一排五种看法：图录（照片卡片，默认）、线稿（按复原模型从左前上方照的轴测墨线，`src/model/linework.ts`，和分层线稿同一个描法、不拆开）、剪影（正面剪影同一比例、每行一个 1.7 米的人，照法 `src/compare/silhouette.ts` 和同比例对比共用）、地图（按坐标摆在省界示意里，灰点是不在这一组的）、年代（朝代色带上的点，实心是确切年份、空心是按名录年代朝代起点摆的，下面按朝代分组列小卡片）。几种看法看的是同一组：筛选框和想去 / 去过筛出来的那些。没有模型的建筑在线稿、剪影里照实列成“还没有模型”，不拿示意殿堂顶替；一页两座殿（华严寺）拆成两张。网址 `?view=line|shape|map|era&q=搜索词`（想去、去过不写）。线稿、剪影要现场建模型，点了才读 three.js 和模型程序，一座一座建。片区按钮只在图录里有，数字跟着筛选走，一座都没有的收起。搜索词按空格拆开、每个都要对上；写朝代（唐、唐代、北宋）按目录的 `dynasties` 找，不比字（“清”会撞上“清宁二年”），看点和屋顶形制（`tags`）也能搜，搜索框旁写“找到几处”。手机上地图的字不小于 12 像素，名字和点都能点开；年代轴整条缩进屏幕、点往下错开，点一下先在轴下写出名字，再点才打开。从建筑页返回时，图录由浏览器恢复位置，另外四种内容是后画的，位置记在 `history.state.y`，`renderAtlas` 画好后再滚回去：新加看法要返回画好时兑现的 Promise |
| 旧地图地址 | `map.html` | 无 | 只把旧链接（带 `#单位 id`）转到首页；首页也会把带 `?embed`、`?form=` 等参数的旧屋顶变形器链接转到 `roof.html` |
| 古建入门 | `intro.html` | `src/intro/` | 三把钥匙，做法见下面“古建入门的画面” |
| 建筑页 | `building.html?id=<id>` | `src/building/` | S 级：`nanchan`、`foguang`、`shengmudian`、`muta`、`huayansi`、`shanhuasi`、`yonglegong`、`jiwangmiao`；A 级：`tiantai`（样板）、`zhenguo`、`dayun`、`guangren`、`kaihua`、`longmen`、`chongfu`、`guangsheng`、`shuanglin`、`xuankong`、`yuhuang`、`qianfoan`、`wutaishan`、`guandimiao`、`pingyao`、`erxian`、`chongming`、`qinglian`、`xixi`、`niuwangmiao`、`feiyunlou`、`xianshenlou`、`qiaojia`、`yongansi`、`yanshansi` |
| 南禅寺大殿模型 | `nanchan.html` | `src/nanchan/` | 按实测尺寸的可拆模型 |
| 佛光寺东大殿模型 | `foguang.html` | `src/foguang/` | 同上 |
| 晋祠圣母殿模型 | `shengmudian.html` | `src/shengmudian/` | 同上 |
| 应县木塔模型 | `muta.html` | `src/muta/` | 同上 |
| 薄伽教藏殿模型 | `bojia.html` | `src/bojia/` | 大同华严寺下寺薄伽教藏殿，按实测数字和推测生成，标“示意” |
| 华严寺大雄宝殿模型 | `huayandian.html` | `src/huayandian/`、`src/wudian/` | 上寺大雄宝殿，标“示意”。四座单檐庑殿殿共用 `src/wudian/` 的生成程序 |
| 善化寺大雄宝殿模型 | `shanhuadian.html` | `src/shanhuadian/`、`src/wudian/` | 标“示意”，资料最少，多是推测 |
| 永乐宫三清殿模型 | `sanqing.html` | `src/sanqing/`、`src/wudian/` | 标“示意” |
| 万荣稷王庙大殿模型 | `jiwang.html` | `src/jiwang/`、`src/wudian/` | 标“示意” |

佛光寺导读分享用 `building-foguang.html?guide=jumps&jump=3`。`guide` 取 `bays`、`columns`、`jumps`、`beams`，只有 `jumps` 接受可选的 `jump=1` 至 `4`。普通入口仍从页首读起。

善化寺可用 `building-shanhuasi.html?guide=diagonal&part=fan` 定位到斜栱。中轴线 `axis` 对应 `gate/middle/main`，减柱造 `columns` 对应 `rows/voids/inside`，斜栱 `diagonal` 对应 `locate/fan/post`，两寺对照 `compare` 对应 `bays/grids/roofs`。数开间可分享 `?guide=compare&part=bays&bay=-2`，以明间为 0，左负右正，超出 −4 至 4 时回到明间。

三清殿可用 `building-yonglegong.html?guide=columns&part=plan` 进入柱网。减柱 `columns` 对应 `plan/posts/aisle`，柱径 `diameter` 对应 `eaves/corner/gold`，斗拱 `brackets` 对应 `between/arm/ang`，藻井 `ceiling` 对应 `shrine/forms/tiers`。

稷王庙大殿用 `building-jiwangmiao.html?guide=frame&part=section` 从一缝梁架开始。梁架 `frame` 对应 `section/posts/beams`，斗拱 `brackets` 对应 `bay/post/between`，耍头 `ends` 对应 `head/tip/pair`，修缮 `repair` 对应 `survey/inscription/whole`。柱头和补间可加 `jump=1` 或 `jump=2` 定位到某一跳，省略时两跳同看。

华严寺可用 `building-huayansi.html?guide=brackets&part=second` 定位到下寺第二跳。上寺 `columns` 对应 `pair/inside/total`，`height` 对应 `frontage/compare/tops`。下寺 `brackets` 对应 `locate/first/second/both`。柱础、檐柱、平棋分别用 `base`、`lean`、`ceiling`，无子项。上寺可分享 `?guide=columns&part=inside&rows=9-7&seat=7-2`，表示对照第 9 和第 7 缝，选中第 7 缝从前檐数第 2 根。编号只用于导读定位。

晋祠圣母殿可用 `building-shengmudian.html?guide=porch&part=tongzhu` 定位到童柱。`guide=porch` 对应 `depth/langfu/tongzhu`，`ang` 对应 `eave/pingang/ang`，`columns` 对应 `voids/short/inner`。不传 `part` 或与主题不匹配时显示首项。减柱可分享推测空位，例如 `building-shengmudian.html?guide=columns&part=inner&seat=D4`。前廊 `short` 对应 B3–B6，殿内 `inner` 对应 D3–D6、E3–E6。与分组不符的柱号会被忽略。

应县木塔可用 `building-muta.html?guide=levels&level=4` 分享第二道暗层。楼层按自下而上的结构顺序编号 1–9，奇数为明层，偶数为暗层。默认纵剖，`view=outside` 看外观。`guide=columns` 可配 `ring=neizhu`、`zhu`、`fjz` 选择里圈、外圈、副阶。`guide=bracing` 配 `level=2`、`4`、`6`、`8` 定位到对应暗层的斜撑示意。其余导读用 `stack`、`height`。

南禅寺导读分享用 `building-nanchan.html?guide=jumps&jump=2`。`guide` 取 `bays`、`brackets`、`jumps`、`braces`。梁架也接受 `beams`，生成分享链接统一用 `braces`。`jumps` 可选第 1、2 跳，`braces` 可用 `part=chashou`、`pingliang`、`sichuanfu` 定位到叉手、平梁、四椽栿。

**网址参数（页面被别的页面嵌入时用）**

- `roof.html?embed`：去掉站点页头，模型在上、三步面板在下排成几栏（嵌在古建入门、专题、建筑页示意 3D 里）；整页高度用 `postMessage` 报给外面（`{ type: 'embed-height', h }`），外面的页面调 `src/embed-height.ts` 的 `fitEmbedHeights()` 把框撑到这么高（要加上框自己的边框：差两像素，框里就能滚两像素，手指在画面上一划先被它接走，页面不动），不在框里再滚。框窄于 620 像素（手机）时，画面、屋顶名、三步操作排在同一屏，说明、读数、出处收到操作下面（`style.css` 的 `body.roof-embed`，靠 `display: contents` 加 `order` 排，改 `roof.html` 面板的结构要一起看）；画面里滚轮、手指上下划都留给页面翻页，左右划转屋顶，按住 Ctrl 或 ⌘ 的滚轮、捏合、双指才缩放（`src/stage.ts` 的 `scrollThrough`，和模型页 `?flow`、`?layermap` 同一段）；独立打开的 `roof.html` 滚轮照旧缩放
- `roof.html` 单独打开：左右两栏时滚轮直接缩放；上下排时（`--stack`）画面停在屏幕上方（约三分之一屏高），操作在下面滚，手指上下划翻页、左右划转动、双指缩放（和嵌着时一样，`pageScrolls`）；窄于 620 像素三步操作紧跟在画面下，说明、读数、出处收到最后，这段排法和 `?embed` 共用 `style.css` 里的 `body.roof`，改一处两边都变，要一起看
- `roof.html?form=歇山&era=0.50&dbl=1`：进去就摆好形制、时代和重檐（地图名片里的“到屋顶变形器认形制”按钮用它）
- 模型页 `?look=museum`：一打开就是陈列光（纸色展台），模型总页点进来的都带着；嵌着用时和 `?bare` 一起写。完整模型页另认 `?look=dawn`、`?look=dusk`（清晨、黄昏），读者在“光线”里选了就写上
- 模型页 `?embed`：嵌在建筑页里，去掉页头和返回链接
- 模型页 `?mini`：嵌在地图名片里，只能转和缩放，有视角按钮；阴影贴图减半，不动时停止渲染
- 模型页凡是嵌在别的页面里（`?bare`、`?embed`、`?mini`），画面滚出视野就停止渲染、滚回来接着画（`viewer.ts` 末尾，iframe 里的 `IntersectionObserver` 按顶层窗口算可见，2026-12-13）
- 模型页 `?bare&layermap`：应县木塔只用这一模式的导读交互，不生成分层小图。其他模型在画面左上角（视角条下面）压一张小的分层线稿，标出亮着的那一层（`layer` 指令的层，或 `part` 指令那个构件所在的层），藏起的层淡掉，不能点；模型框宽不足 480 或高不足 420 像素时不放。窗口放大后按需生成，缩回时让出位置。带了它，滚轮和手指上下划就留给外面的页面滚动。建筑页拆结构的滚动讲解用它（见 building.md）
- 模型页 `?bare&plinth`：模型总页的陈列台。没有面板和视角条，留着“拆开”的按钮和滑轨、层名、操作提示。取景（`viewer.ts` 的 `fitPlinth`）按整座的外框居中、装满，不按作者调的远近，也不以殿身为中心（圣母殿的飞梁、三清殿的月台都算进去）。画面铺在整页后面，被压住的边由总页用 `inset` 指令告诉它，左下角那几行字用 `corner` 告诉它，取景时绕开。外轮廓变了就发 `model-outline`（凸包，一秒最多十次）
- 模型页 `?bare&photo=03`：一打开就摆到照片 03 的机位、左右拖着比（建筑页“照片和模型对上号”用，2026-12-14）
- 模型页 `?bare`：嵌在古建入门和建筑页的滚动讲解里，去掉右侧面板，由外面的页面用 `postMessage` 控制；再加 `&nohint` 去掉底部操作提示（建筑页用）；再加 `&flow`（古建入门、专题用）：滚轮、手指上下划留给页面翻页，左右划转模型，按住 Ctrl 或 ⌘ 的滚轮、捏合才缩放。凡是嵌在长页面里的模型都要带 `&flow` 或 `&layermap`，不然鼠标停在模型上页面就滚不动
- `./?map`（首页）：不经过封面，直接进地图。页头的“地图”链到这里；从封面点“进入地图”后网址也变成它，浏览器“后退”回到封面
- `./#<单位 id>`（首页）：直接打开这个单位的名片（不经过封面）；旧的 `map.html#<单位 id>` 会转过来。地图上点选一座，网址也随之写成 `?map#<单位 id>`（`main.ts` 的 `syncHash`，用 `replaceState`，不添浏览记录），刷新、复制链接、从建筑页后退都回到这张名片；关掉名片时去掉 `#`、补上 `?map`
- `./?region=晋北`（首页，可写几个，逗号分开）：进来就选中这些片区、列出并画出建议路线；读者再切片区时网址跟着改
- `./?region=晋北&stop=1-0079-3-032` 在当前路线定位南禅寺。站点须在当前可见的路线内。建筑页如 `building-nanchan.html?route=晋北#stories` 直达故事，`#continue` 直达页尾的起读选择。相邻建筑和回地图的站号均按实际路线计算。
- `foguang.html?look=museum&layers=铺作` 让独立殿堂模型从指定层开始拆看。层名来自该模型，照片对照优先。
- 页头“建筑”菜单的搜索入口和快捷键 `/` 可从其他页面进入 `./?map&search`，自动聚焦后移除 `search`。地图和目录页按 `/` 聚焦本页搜索框。
- 地图单体名片用 `./?hall=单体id#单位id`，例如 `./?hall=wenshudian#1-0080-3-033`。只认该单位名下的单体，`hall=unit` 表示在命中具体单体时主动切回概览。关名片时移除参数。
- 地图与目录共用公开参数（`src/map/discovery.ts`）：`q` 搜索词、`view` 目录视图、`region` 片区、`tier` 层级（旗舰、标准、名录）、`period` 朝代、`cat` 类别、`shape` 形制、`see` 看点，几个值逗号分开，`year` 是年份（拖到最右端时不写），例如 `./?map&region=晋北&see=彩塑&year=1100`。搜索和筛选立即同步，拖动时间轴停 300 毫秒后用 `replaceState` 写进网址，不添浏览记录；封面上不写。参数名避开 `form`、`era`（`index.html` 开头把带这两个参数的旧屋顶变形器链接转到 `roof.html`）。想去、去过是个人标记，不写进网址。标记筛选只在同标签页跳转时通过 `sessionStorage` 交接一次，后退、刷新从 `history.state` 恢复
- 镜头（立体图的看的中心和相机位置、是否俯视；平面图的框）和右栏滚到哪儿，离开页面、点链接前存进这条浏览记录（`history.state.map`，不进网址，`saveMap`）；浏览器没留住整页（往返缓存）时，后退、刷新回来按它摆回去（`restoreCam`）。视图接口是 `view.ts` 的 `camState`、`setCamState`。Chrome 平常从建筑页后退是往返缓存原样恢复的，这一套是兜底（2026-12-14 用 Playwright 关掉往返缓存实测：立体图、平面图镜头数值一样，右栏滚动位置一样）

## 3. 通用技术（地图、建筑页、模型各自的见 map.md、building.md、models.md）

- 构建时会提示有的 JS 块大于 500 kB（`hall-*.js`），这是已知的，不影响部署。
- 数据检查通过时会打印几条“提醒”（坐标落在名录所写地级市之外）。这些只是提醒，不算失败。
- **页头导航**只在 `scripts/catalog.mjs` 一处写：各页 HTML 里只有一个空的 `<header class="site-header">`，`vite.config.ts` 的插件在构建和开发服务器里把生成的页头填进去。导航四项：地图（`./?map`，不经过封面；左上角印章回首页封面）、建筑（鼠标停上去展开全部建筑页，S、A 分两栏；点了进总目录。手机、平板没有悬停：第一下点“建筑”展开下拉，再点才进总目录，点别处收起，靠页头里一段小脚本 `NAV_TOUCH`；窄于 560 像素时下拉贴满页头宽度、一列排）、模型（同样展开：九座模型，另一栏是同比例对比、屋顶变形器；点了进模型总页。九个模型页、对比页、变形器页都高亮这一项）、古建入门。建筑列表从 `data/buildings/*.json` 收（`catalog()`，同时作为虚拟模块 `virtual:catalog` 给总目录页、地图名片用；每条带 `buildingId`，名片标题下写建筑页讲的那座单体），新做建筑页不用改导航。开发服务器下加了建筑页 JSON 要重开 `npm run dev`。样式在 `src/style.css`；`.site-header > p` 是副标题，别写成 `.site-header p`（会把下拉里的栏目名也藏掉）
- **冒烟测试** `scripts/smoke.mjs` 用 npm 包 `playwright-core` 驱动本机装的 Google Chrome（不另外下载浏览器），起 `vite preview` 读 `dist/`。没放进 `npm run build` 和自动部署：要几分钟。改了版式、页头、模型查看器后跑一遍
  - `node scripts/check-navigation.mjs` 在正式构建上验证首屏搜索、我的探索、故事模型、现场分层返回及转屏后的章节续读。
  - `node scripts/check-model-loading.mjs` 在正式构建上拦截模型程序、参数表、舞台、贴图和模型页请求，检查局部重试、视角与拉线位置、快速换座和弱网恢复。
  - `node scripts/check-field.mjs` 在正式构建上模拟现场照片慢载与重试、木塔横竖屏编号点按、首次访问时清单请求失败及恢复、保存后清掉普通缓存再断网重开。另查三清殿高清长卷和稷王庙四张模型图版的离线读取。
  - `npm run smoke -- motion` 单独检查八座旗舰建筑的导读。直达讲解后快速跨两站，在镜头运动中折返，核对相机位置、目标点、视角、卡片和子项。
  - 木塔导读检查暗层斜撑标注出现，转到柱网时标注移除。圣母殿检查导读包被复用，正常加载不再请求独立页的遮蔽文件。离线清单同时带上两份数据。
- **画面检查** `scripts/visual.mjs`（2026-12-16，外部评估 14.3 末尾）：冒烟测试查不到的“看起来对不对”。① 封面在 1366×820（评估复现基准）、1920×1080、390×844、320×568 和两种减少动效下，截起点、经过晋祠、镜头拉高、定格、聚焦一座、进地图六个画面，量建筑图和名字签压没压到页头的字和导航、标题字、印章、副题、那一句话、按钮、跳过（叠起来透明度低于 0.3 的不算；和封面自己的退淡规则一样，压到图面积 4% 以上、多于 40 平方像素才算，抠图四周有透明边），定格时名字签之间互压（30 平方像素以上）、图压住名字签三成以上算失败，更小的擦边记作提醒，图签出窗口；定格后连量十次，名字签在相邻两次之间跳 24 像素以上算跳位；进地图后地图名字互压、压到工具条、提示、图例；后退回封面。② 九座模型在独立页 1366×820、窄框 430×640、名片小窗 360×240 下，正面、斜看、俯瞰（小窗只量前两个）和斜看拆开一半，用眼前的相机把看得见的构件投到画面上（`viewer.ts` 的 `window.__guanjinFrame`，只给检查用），出画 1% 以上、压到视角条（伸进它那段高度且左右重叠）算失败，报出是哪个构件、镜头是不是退到了最远；占画面宽高都不到三成算提醒。③ 几个不会自己动的画面（建筑页头图）和上一次逐像素比。截图、差异图和报告在 `.visual/`（不进仓库）：`latest/` 这一次、`prev/` 上一次、`report.html` 并排看，失败的画面自动截图。检查本身灵不灵用 `VISUAL_SELFTEST=1 npm run visual -- cover` 试：故意把一张图挪到标题上，应当报出压字。截图对比连跑两次差 0.00%。第一次跑查出并修了几处：封面上镜头拉高那 1.4 秒“跳过动画”还在、排布已经不让它，漂进来的图不退淡（`cover.ts` 退淡改按眼前看得见的字和按钮 `liveBlocks`）；排布打分里图签互压只按面积一倍算，比挪远一圈还便宜，定格时名字签常被旁边的图压住一两百平方像素（改成三倍）；两处取景毛病：自动取景按总数均匀跳着取顶点，台基、栏杆这种小盒子的角、合并过的飞梁最外头会漏掉（华严寺俯瞰台基前角出画 8%，木塔、圣母殿窄框切掉一点），改成小构件全取、大构件另加各方向最外的顶点；圣母殿窄框斜看要退到 150 米以外，被参数表的最远距离拦住，改成取景需要时放宽到刚好装下。改了版式、封面、模型查看器后跑一遍
- **外链巡检** `scripts/check-links.mjs`：同一个站一次只访问一个。省文物局网站（wwj.shanxi.gov.cn）一直拒绝自动访问，报“打不开”不代表页面没了，要用浏览器手动看
- **断行**（2026-12-10）：`src/style.css` 给正文段落加 `text-wrap: pretty`（最后一行不剩一两个字）、标题加 `balance`；链接末尾的“ →”写成 `&nbsp;→`；建筑页、古建入门、专题的标题和表格格子只在词和词之间断（`src/phrase.ts` 的 `keepWords`：浏览器自带的分词加一份古建术语表 `TERMS`，词间插 `<wbr>`），新写的标题、表格断在术语中间时把词加进 `TERMS`，正文段落不用；时间轴年份不折行（2026-12-10 作者要求）：每条年份按“（”前后分段、每段不断开，电脑上左栏宽度按这一页最长的年份量出来（`timeline.ts` 的 `fitDateColumn`，不超过列表宽的四成）；超过四成的少数几条（几种说法并列的），括注挪到下一行、小一号灰字（`.tl-two`）
- 会折行的“甲 · 乙 · 丙”用 `src/dots.ts` 的 `dots()`，外面的块加类 `dots`（`style.css`）：点画在每段左边，到了行首就被裁掉，行尾、行首都不剩孤零零的点。只能左对齐，外面的块左边不能有内边距（有就里面再包一层，见 `poster.ts`）；带字距的块把字距写进 `--dots-ls`，点才居中；徽章、印章前面不加点
- **照片调性和宣纸纹理**（2026-12-09 作者定）：`src/style.css` 开头的 `--photo-filter` 把各处照片显示时统一压一点饱和、偏一点暖（轻重 2026-12-09 作者看过确认，保持现在的程度）（原图不改；全屏看图和分享图仍是原色），作用在建筑页头图、故事、认形制、看点、轮播、地图悬浮卡、模型页构件实拍、总目录卡片；`--paper-grain` 是浏览器现场生成的极淡宣纸颗粒和纤维（SVG 噪声，不用外部图片），铺在页面底和页头。建筑页、古建入门各节之间留宽（上方 64 像素），分隔线只画左边一小段；建筑页名片、古建入门和同比例对比的页头下面也是这样一小段，页头大标题和总目录一样用 `--fs-4xl`
- **视觉规范**在 `src/style.css` 开头：颜色（宣纸底、墨、朱砂、赭石、石青）、字体、字号（`--fs-2xs` 到 `--fs-hero`）、圆角、阴影（三层）、动效缓动，都是 CSS 变量。各页样式只引用变量，不写新的颜色或字号数值；确实要新的，先加进规范再用
- **说明文字的颜色**：说明、名录说明、导航年代、出处“推测”等用 `--muted`（宣纸底上约 4.8:1）；`--faint`（约 2.6:1）只留给禁用、占位、按键提示，不写要读的字
- **层级的叫法**：对读者统一叫旗舰、标准、名录（地图筛选、图例、名片、悬浮卡、建筑页头图、附近的国保），数据里仍是 S、A、B
- **无障碍**：
  - 页头最前面有“跳到正文”（`scripts/catalog.mjs`，按 Tab 才露出来），落到本页的 `<main>`，新页面要有 `<main>`。“建筑”“模型”下拉用键盘移到就展开，按 Esc 收起。
  - 每页只有一个 h1：正文自己有 h1 的页，站名用 `div`（`siteHeader` 里的名单，新加这类页要写进去）；地图、屋顶、模型页的 h1 是站名，标题从 h2 起。站名的样式认 `.site-name`。
  - 铺满全屏的弹层直接挂在 `body` 下，打开时调 `src/modal.ts` 的 `holdFocus`，关掉时调它返回的函数：背后的页面 Tab 不到，焦点回到原来的按钮。
  - 地图名片按 Esc 关，焦点回到打开它的按钮。地图画布读屏进不去，图上的点靠右栏的搜索和精选建筑打开。
  - 要读的字对比度不低于 4.5:1；`--faint` 只给禁用的东西用，`--ochre` 别再调浅。
  - 触屏上能点到的范围至少 24 像素：看着小的链接、按钮用 `src/style.css` 末尾的 `::after` 往外放，不改样子。线稿上“椽”“槫”两个字挨得太近，放不到 24，面板里有同样的分层开关。
- **字体分工和控件形状**（可点的都要有悬停变化：胶囊 `.chip` 在 `style.css` 统一写，字和边转朱砂，压在深色照片上的只提亮；2026-12-14，外部评估 9.2、9.3；控件改系统黑体作者看过截图确认保留）：品牌、建筑名、章节题目、正文、故事用思源宋体 `--font-serif`；按钮、输入框、筛选、地图工具、模型面板这些控件用系统黑体 `--font-ui`（`style.css` 里 `button, input, select, textarea` 全局设了，各处写 `font: inherit` 的控件后面再补一行 `font-family: var(--font-ui)`）。内容列表式的按钮（地图精选建筑、片区路线站、名片附近推荐、封面“进入地图”、出处角标）仍用宋体。尺寸、年份、计数用等宽数字（`.tnum` 等）。形状按含义分：小方印只给标志和节号；主要操作用小圆角矩形 `--r-btn`；筛选、状态用胶囊 `--r-pill`；辅助操作细线描边；跳到内容用文字加箭头。模型面板的分层从一排胶囊改成勾选列表（小方块填朱砂表示显示）
- **视觉识别**（2026-12-09 作者定）：标志是白文方印“观晋”（朱砂底、宣纸色字，带印泥毛边，照作者挑定的草图），字形取自思源宋体粗体，路径在 `scripts/seal.mjs`；网站图标不加毛边、字加描边，页头和网站图标 `public/favicon.svg` 都用它（改印文要重新取字形，别手改坐标）；各节标题前是朱砂小印编号 `<span class="sec-no">壹</span>`（`src/style.css` 的“视觉识别”一节）；图标是一套自画线描 `src/icons.ts`（24 画框、1.5 线宽，重点一笔朱砂 `class="a"`），新按钮用这里的图标，缺的照同样画法加
- **出处角标**（`src/cite.ts`，2026-12-09）：建筑页和古建入门正文每条事实只留一个上标数字（整页连续编号），悬停或点开弹出出处卡片（类型、出处、位置、待核），页尾“出处”一节（2026-12-10 改）默认折起，只露一行“本页 N 条出处，来自 M 种资料”和传说、推断、待核各几条；展开后按资料归组，每种资料只写一次（连同版本说明 `note`），下面列本页第几条引用了它、各在什么位置（几种资料合写一个位置的注“合引”），编号点了跳回原文。卡片里“在页尾出处里看”、目录、网址带 `#sources` / `#src-<出处 id>` 时自动展开并定位。角标和它前面两个字绑在一起（`.cite-glue`），换行时不会单独掉一个角标。“史料记载”正文不标，“民间传说”“学界推断”在句首标小字“传说”“推断”。打印现场手卡仍印完整出处和照片署名（2026-12-09 按 Chrome 打印核过 23 页都是一张 A4）
- **字体**：思源宋体（Noto Serif SC，SIL OFL）取自 npm 包 `@fontsource/noto-serif-sc`，400、700 两种粗细，按字符分片加载。切片按本站用字来：`data/font-slices.json`（`npm run fonts:slices` 生成，不手改）记着哪些字总在同样几页出现，并成一片，首页只要下约 110 KB。中文标点（连引号）单独一片 `serif-*-punct`，每页都下，约 2.5 KB：浏览器只收紧同一个字体文件里挨着的标点，引号要是留在 latin 那片，“重修”，这种地方会空出一大块。没量到的字放在备用小片里，不会缺字，只是多几个请求；加了几座建筑页或大改首页文字后重算一次。`scripts/subset-font.mjs`（用 npm 包 `subset-font`）去掉网站用不到的字、照清单切片，生成 `src/fonts/`（不进仓库），`src/style.css` 顶上 `@import './fonts/serif.css'`。用到的字从 `data/`、`src/`、根目录 `.html` 里收，`npm run dev`、`npm run build` 都先跑它，所以加了新内容不用手动做；字体文件不内联进 CSS（`vite.config.ts` 的 `assetsInlineLimit`）。不用谷歌字体（大陆打不开）
- **动效**（`src/style.css` 的“动效”一节）：页面之间不做过渡（2026-12-06 去掉了跨页面过渡 `@view-transition`：网慢时它把旧页面定格成一张图停一两秒，读者以为卡住了，别再加回来）；建筑页头图先放中图、大图下载好再换，淡入 0.4 秒；按钮按下用独立的 `scale` 属性、箭头链接悬停用 `translate`，不碰各处用来定位的 `transform`；建筑页、古建入门、从唐到清及总目录共用 `src/reveal.ts`，慢滚时视口下缘同排内容一起渐显，进入视口上方 85% 范围时结束。首屏、快速直达、历史返回和打印直接显示；读入中的占位用 `.skeleton`（建筑页骨架、轮播换图、3D 模型读入）。系统要求减少动效时都不做。常用控件的时长统一成五档变量（2026-12-13 按外部评估 7.1）：`--motion-press` 100 毫秒（按下）、`--motion-fast` 180（悬停、标签、小开关）、`--motion-normal` 280（换图、展开、高亮、引线）、`--motion-panel` 400（名片、侧栏、提示条进出）、`--motion-scene` 800（整块换场），缓动 `--ease`（常用）、`--ease-enter`（进场）、`--ease-exit`（退场）；新写的过渡只用这几档。封面开场、航线、地图飞行、点位涟漪是单独编排的，不套这几档；模型视角切换 0.8 秒（`viewer.ts`）
- **三种版式的判断只写在 `src/mq.ts`**，样式和脚本共用：脚本 import 常量，样式写 `@media (--stack)` 这样的名字，`vite.config.ts` 的 `mediaNames` 构建时换成条件（名字没登记、后面接了 `and` 都会构建失败）。
  - `--stack`：画面在上、内容在下。窄窗口、竖着的手机、竖着的平板（1024 像素以内）；`--side` 是它的反面。地图页、单独模型页、屋顶变形器用这一对
  - `--lying`：手机横过来（高不到 480 像素）。左右分栏：封面左边字、右边全省；地图和面板并排；单独模型页的面板先收起，滑轨竖在右边；建筑页拆结构卡片在左、模型在右，不放视角条；页头压矮，“模型”下拉放不下时在里面滚
  - `--small-cover`：封面用手机构图（标题横排、只放旗舰），窄窗口和横过来的手机。竖着的平板封面照电脑的构图，进了地图才上下排
  - `--tall` 是竖着的平板，`--lying`、`--tall` 都只认触屏，电脑窗口拖成同样大小不受影响。这几处以外的 760 断点（建筑页、入门、总目录等）照旧直接写数字
  - 嵌着的框按框自己的大小判断，矮宽的框在手机、平板上也会命中 `--lying`：只管完整页面的样式要写在 `.nc-main` 底下
- **手机（窄于 760 像素）**：建筑页、古建入门在 `building.css`、`intro.css` 末尾各有一段手机版式：多栏都改一栏，左侧目录改成正文顶上横着滑、贴顶的标签条（各节留 `scroll-margin-top`），读等级对比表每行改成小网格、出处挪到下一行。2026-12-06 按 375、320 像素宽逐页查过，23 个建筑页、古建入门、地图、屋顶变形器、总目录都不横向溢出。改版式后用窄窗口再查一遍
- **转发和搜索**（`scripts/share-meta.mjs`，构建时由 `vite.config.ts` 调用）：抓取转发信息的程序多半不跑脚本，所以每座建筑另出一份 `building-<id>.html`，内容和 `building.html` 一样，只有标题、说明（名片前两句）、配图、规范网址不同。站内链接照旧写 `building.html?id=<id>`，页面读出来后地址栏换成前一种（`src/page-url.ts`；开发服务器里没有，仍是 `?id=`）；二维码、手卡也用前一种。其余页面的标题、说明取自各自 HTML。`sitemap.xml` 同时生成。线上地址写在 `SITE`，换域名改这一处。网站在 github.io 的子路径下，放 `robots.txt` 不起作用，站点地图要由作者到各搜索引擎的站长后台提交
- **转发配图** `public/og/<id>.jpg`（1200×630）由 `npm run og` 画：照片取建筑页头图，署名印在图上，字居中（有的平台只截中间一块方形）；没有合用照片的用封面的示意线稿，图上写明是示意。图上的内容记在 `data/og.json`，名字、年代、封面照片、署名变了，`npm run check:data` 会提醒重画；新加建筑页缺图时检查不通过
- **古建入门的画面**（`src/intro/`）：
  - 六种屋顶图卡与变形器共用 `study.ts`。从图卡进入 `#roof-study` 后，切换形制复用原场景，返回时聚焦相应图卡。重檐在歇山基础上打开，改选时取消等待。
  - 数出跳那张照片是斗拱特写，佛光寺模型带 `&view=eave` 打开，照片撤掉时底下就是檐下。切到“侧看数四跳”复用佛光寺原有逐跳标注，回到檐下恢复所选构件。
  - `intro.css` 专题页也引用（`.in-keys`、`.in-model`、`.in-frame`、`.in-roof`），只给入门用的版式另起类名（配图的钥匙卡 `.in-keys-art`、先摆照片的模型框 `.in-photo`），改了要连专题页一起看
  - 开头三张钥匙卡各配一张图（`public/intro/key-*.webp`）：朱砂屋面的线稿、南禅寺叠佛光寺的剪影、拆开的线稿，都照自这两座的复原模型，下面一行小字写明；电脑上图在上，手机上图在右，第一屏看得到三张。改了这两座模型的外形，跑 `node scripts/intro-keys.mjs` 重画
  - 两个模型框（数出跳的佛光寺、拆结构的南禅寺）先摆一张实拍照片，带署名（`src/building/poster.ts`，和建筑页“照片和模型对上号”共用）；电脑上快滚到时自己读入，手机、平板怕占内存，省流量时怕费流量，都等读者点。读好了照片才淡出
  - 南禅寺的“逐层看”只按九个 `[data-layer]` 步进。启用后滚动联动图文，直接点层名退出跟随，末步能回到整座。
  - 拆结构点层名：梁架、槫、椽合着的时候压在屋面底下，亮了也看不见，点到时先把上面的屋面（和椽）揭掉（`main.ts` 的 `COVERED`，发 `hide` 指令）；拆开超过三成，各层自己露出来，就都放回去
  - 窄于 1000 像素：模型在上、说明在下，拆结构的模型停在屏幕上方，高约屏高的三分之一，九层名字和说明从它底下走；手机上点了打开才停住，满宽贴在目录条下面。模型不能再高，底下要留出大半屏给名字
  - “屋面陡不陡”放专题页开场那张横剖面的静图，左唐右清，整块点进专题页（`src/topic/opening.ts` 的 `stillHtml`，样式在 `src/topic/section.css`，两页共用），“两座唐代殿放在一起”的表格上面放同比例剪影（`src/building/scalefig.ts`，和建筑页读等级同一个）
  - 六种屋顶的山西实例：正好有那座殿的建筑页就直接打开（`virtual:catalog` 的 `unitId` 加 `buildingId`；华严寺一页讲两座殿，两座都算），没有的到地图上看名片
- **模型总页的画面**（`src/models/`，作者看过样片定下）：
  - 台上是一个 iframe（`?bare&plinth&look=museum`），一次只有一座：换座时旧的淡出就从页面上拿掉，显存不会越积越多
  - 页头浮在画面上，没有底色和下边线，模型的背景铺满整屏；塔刹、屋脊从标志和导航中间升上去，不要再给页头加底色，也不要把画面收到页头下面
  - “拆开”的滑轨竖在右边，往上推，一层层往上升；不放回模型底下（放大、转动时会挡住台基，也占掉高度）。它是转了九十度的横滑杆，手指拖动由 `apart.ts` 的 `uprightRange` 自己算；单独的模型页够宽时也用这一套（见 models.md）。窄于 960 像素没有地方竖着放：按钮在右上和链接一行，拆开后底下才出一条细滑轨；手机横过来只留按钮
  - 模型放大、转动后碰到字（`src/model/hull.ts` 的 `touches`）：名字、尺寸淡出，页头和链接垫一层纸色，缩回去就复原；画面底部淡成地面色（`.md-mist`），那一排剪影始终看得清。刚打开、拆开时不该碰到名字和尺寸，冒烟测试会查
  - 换座的次序：剪影从下面那一排升到台上、立着等；模型读好后先摆正面，总页按 `window.__guanjinFrame` 量出的外框把剪影对准，模型在同一处淡进来，再转到选定视角（默认斜看）。首次载入超过两秒半才提示可以先选视角或换座。系统要求减少动效时直接到所选视角。
  - 读入期间优先当前座，暂停其他座的悬停预取。12 秒仍未就绪时保留剪影，允许手动重试，原请求晚到仍可显示。等待、失败与重试共用剪影下方的状态栏，重试即时反馈，按钮退出时若有焦点则移回当前座。单座文档或脚本失败时只替换台上的 iframe，保留预设视角和参照。无 WebGL 时继续显示模型页的说明。
  - `angle=front|corner|top` 指定正面、斜看、俯瞰，换座保留预设。手动转动后取消按钮高亮。`with` 记录对比对象，优先用上次真正显示的建筑，首次默认参照佛光寺，佛光寺则参照南禅寺。
  - 九座剪影是预先照好的（`npm run shapes` 出 `public/shapes/<id>.webp` 和 `data/model-shapes.json` 里的宽高），不现场建九座模型。照法和对比页是同一个 `renderSilhouette`，另外把不到 0.3 米的透光细缝填实。改了模型外形要重照：参数表的数值变过 `npm run check:data` 会提醒，只改生成程序的查不出来，要自己记得
  - 写在 CSS 变量里的图片网址要写完整（`shapeUrl`）：相对网址会按样式文件的位置去找
  - 宽于 960 像素名字竖排在左；窄了名字、年代、尺寸、链接横排在上，那一排剪影左右滑；很矮的小手机不写尺寸，地方留给模型
  - 宽、高和对比页一样按模型量，都连台基
- **同比例对比的画面**（`src/compare/scene.ts`）：剪影在标题下面占满第一屏剩下的高度（`--stage-h`，按 `100svh` 减页头、标题和一行选择按钮），选哪几座放在图下面，精度说明在页尾注释里
  - 叠放多座剪影时，点选名字签可突出对应轮廓，再点或按 Esc 复原。强调只作用于当前画面，不改同比例尺寸与导出图。
  - `split.ts` 只在独立对比页启用。用 `?ids=nanchan,foguang&mode=split` 进入。两座剪影共用比例、地面和中线，左右建筑和分界百分比写入 `pair` 与 `cut`，导出图保持相同裁切。方向键微调、双击归中。宽高差按显示值计算，属于模型投影差。切到 3D 只并排，正侧切换环绕取景并重排建筑，返回剪影保留拉线位置。
  - 位置以米为单位写在元素上（`--x`、`--w`、`--h`），乘每米多少像素 `--k`，整组横移是 `--off`。这几个都用 `@property` 登记成能过渡的变量，换选择、换摆法只改数，靠过渡滑过去
  - 开场先只有一个 1.7 米的人，模型读好一座立起一座，镜头跟着往后退。一座立起后等 `SETTLE` 再建下一座：建模型占着主线程，动画会顿。减少动效时直接到位
  - 名称、年代和精度由 `virtual:catalog` 与 `virtual:models` 提供。构建时 `earlyComparison` 只给 `ids` 指定的模型（无有效选择时用 `src/compare/ids.ts` 的默认组合）提前请求生成程序、参数表及静态依赖。所选模型并行下载、逐座建模，先就绪的先显示，排列、颜色和图例保持原顺序。
  - 单座失败可单独重试，缺少拉线指定的任一座时临时显示可用剪影，保留原配对和分界。选中的建筑齐全后才能保存对比图。只画剪影时用 `holdPhotos` 暂缓贴图，进入 3D 再 `releasePhotos`。舞台与模型并行加载，贴图超过 700 毫秒先用各自平均色，晚到后补齐。舞台脚本失败可在剪影上重新进入 3D。
  - 模型总页和对比页只有入口脚本未能启动时才显示“重新打开”，按当前网址重开整页。已进入页面后的局部重试保留其它模型。
  - 背后的高度线按比例换 1、2、5、10、20、50 米一档，只画到比最高的那座再高一道
  - 并排时名字和高写在脚下，挤了分行。叠在一起时大的在后面、淡，小的在前面、实，名字签在右边连回屋脊；手机上在左上角按高矮列
  - 手机没指定摆法、又超过两座时默认叠在一起，并排会挤成一小条
  - 每座的颜色留在画面上就不变，超过五座才重复
- **打不开 3D 时**（`src/no3d.ts`）：模型页、屋顶变形器、对比页的 3D 都经 `createStage`，建不起 WebGL 就在画布上写明原因和办法，并给外面的页面发 `model-failed`，收起“正在读入”；画到一半被浏览器收走时给“重新读入”。剪影、线稿失败用 `failText`。新加用到 WebGL 的地方要接上这两个之一
- **离线缓存和预取**：`public/sw.js` 缓存站内资源。`study/` 图版先查建筑资料包，未命中则联网读取，避免在普通缓存重复保存长卷。带哈希的 `assets/` 命中缓存就直接用；照片、封面抠图、贴图、地形和网站图标先用缓存，后台再更新，照片最多留 400 条，超出时删最早的。HTML 先走网络，约 3 秒没响应就试用同路径缓存，查询串由页面照常读取。改了 `sw.js` 后随站点重新构建部署，`vite.config.ts` 会写入新版本号。浏览器检查到更新后，新版本立即激活、清理旧版本的页面和脚本缓存并接管页面；照片、抠图、贴图、地形的缓存不跟版本走（每次发布都清就白缓存了），靠后台再验证更新。离线时只能打开读过的页面，没读过的建筑页显示“这一页没读出来”的说明（`src/building/main.ts`）。2026-12-10 实测：每秒 400 KB 下首页地形出来从约 15 秒缩到 7.5 秒，第二次打开约 0.1 秒。模型页和模型总页的 `<head>` 里构建时放一小段脚本（`vite.config.ts` 的 `earlyModelFiles`）：页面一到就把剪影、脚本、调色线程、缩小的贴图和遮蔽数据一次要齐，不等一环扣一环（剪影优先，贴图和遮蔽低优先级）；模型总页按 `?m=` 提前要那一座，没写就是木塔，和 `src/models/main.ts` 的 `FIRST` 要一致。构建时还会注入预取规则：悬停同源页面链接时预取，建筑页、建筑总目录、古建入门还会预渲染。开发服务器不注册 Service Worker，也不注入预取规则。
- 同源静态地形的预加载和重试共用缓存，匹配时忽略 `Vary`。仅带 `X-Guanjin-Terrain-Retry` 的地形请求跳过缓存，成功后更新缓存。普通刷新仍可离线读取。

- `smoke.mjs` 在 320 × 568 下检查佛光寺和南禅寺的开间数字、木塔总高、华严寺第二跳和稷王庙耍头。连续取样检查显隐及与视角条、精度签的重叠，兼查卡片是否出画。桌面还检查佛光寺与南禅寺逐跳滚动、两座唐殿跨卡和木塔、华严寺、圣母殿子项中途停手与折返时的相机位置、华严寺上、下寺往返时的画布透明度和遮罩进度，以及善化寺从屋脊进入中轴图再折返时的遮罩、从柱头实拍滚到两寺对照中点时的图层分区。两寺对照检查首次从柱网半途进入双殿、停手保持与反向回位。三清殿检查神龛到藻井的中途高度、停手保持与原路折返。
- `smoke.mjs` 里点滚动讲解的卡片、模型和弹窗用 `tap()`，不用 `locator.click()`。后者等不到元素停稳时会滚动页面重试，当前卡片跟着换掉，几份同时跑就时过时不过。
- 构建后运行 `node scripts/check-cover-loading.mjs`，检查请求复用、高清图延迟或失败、转屏和提前进入地图后的接续。
- 构建后运行 `node scripts/check-discovery.mjs`。用 Chrome 检查首屏预览、地图及目录筛选、搜索记录与跨页状态、实例跳转、时间轴复用列表、稷王庙图版放大回位与题记年份定位、路线联动、单体切换、点位核查提示和单体名片的无 WebGL 回退。

## 4. 目录结构

```
index.html（地图）roof.html intro.html building.html buildings.html  页面入口；map.html 只转旧链接
nanchan.html foguang.html shengmudian.html muta.html bojia.html  模型页
huayandian.html shanhuadian.html sanqing.html jiwang.html
vite.config.ts                    多页入口；加页面要在这里登记
src/
  main.ts                         屋顶变形器页面
  stage.ts                        通用三维舞台（渲染器、相机、灯光、地面、轨道控制）。单位：1 = 1 米
  mq.ts                           三种版式的判断（画面在上、手机横过来、封面构图），样式和脚本共用
  quality.ts                      三维画面的画质分档（高、中、低、自动）
  scenery.ts                      天空、地面等环境
  style.css                       全站样式
  reveal.ts                       慢滚渐显与快速跳转
  reading-log.ts                  最近阅读的建筑和章节
  icons.ts                        全站线描图标
  cite.ts                         建筑页、古建入门的出处角标、弹出卡片、页尾出处
  roof/                           屋顶变形器和通用殿堂
    references.ts                 三个时代参照点的尺寸和出处：唐取佛光寺东大殿，宋取《营造法式》，清取《工程做法》
    params.ts                     由参照点算出模型尺寸
    geometry.ts                   屋面和筒瓦（RoofSpec；segs 是分段直线举折，tileRow 是瓦陇间距，tileRowEnd 是两山的，gaiwa 是盖瓦用板瓦时的宽、拱高、露出长，liftHip 是起翘沿戗脊收到多远）
    brackets.ts                   斗拱
    textures.ts                   门窗图案；photo() 读照片贴图，可降饱和度和对比度（降饱和在后台线程 desaturate.worker.ts 里做）
    hall.ts                       组装殿堂；鸱尾、瓦当等小件
  map/
    main.ts                       筛选、名片、标签、悬浮卡；BUILDING_PAGES（由建筑页目录自动生成）、MODEL_PAGES 登记表；MODEL_CAPTION（名片 3D 说明的例外）
    terrain3d.ts                  默认的 three.js 立体地形
    svgview.ts                    平面示意图（可切换）
    view.ts                       两种画法共用的接口
    thumbspec.ts                  示意小图该摆的形制、年代（纯计算，不读 three.js）；thumbFor、morphHref 在这里
    thumbs.ts                     示意小图（用屋顶变形器按形制和年代渲染，标“示意”），建筑页“认形制”、古建入门、专题和名片转台用；画之前量台基四角，会掉出画面就把画面往上挪；悬浮卡不用它，改放实拍照片
    turntable.ts                  名片里示意殿堂的转台
    photos.ts                     实拍照片轮播和全屏看图（默认后退只关大图，现场模式通过 openRoutedPhoto 统一管理各层历史）；coverOf() 给悬浮卡取封面（第一张横幅照片，先放小图、大图下载好再换上）。没有照片的单位悬浮卡不放图
    splitter.ts                   左边画面和右栏之间的拖动分隔线（地图页、模型页共用）
    data.ts era.ts                数据读入、年代换算
    boundaries.ts                 省界、市界（只有地图页用）
    play.ts                       时间轴播放的次序：空档带过、一个朝代一批、旗舰停一下
    search.ts                     地图搜索的索引和排序
    cover.ts                      首页封面和开场
    stand.ts                      点选一座、镜头飞到后抠图从落点上立起来
    prefetch.ts                   镜头飞行时先把名片模型小窗要的文件下到缓存里；模型总页鼠标停在一座上也用它先下
    cutouts.ts                    建筑抠图的清单、大小修正和署名（封面、地图共用）
    sheet.ts                      手机上名片的贴底面板（收起、半开、全开三档）
    geo.ts                        直线距离、附近的单位
  model/
    kit.ts                        生成模型的小工具：收集几何体、斗、驼峰、拆开、着色
    viewer.ts                     模型查看器：视角、拆开、点构件、看依据、照片叠合；embed/mini/bare 模式和 postMessage
    cut.ts                        剖切
    cutbar.ts                     剖切在画面上的一套：“剖开看”入口、剖法和滑块、一句说明
    tour.ts                       自动导览“带我看一遍”：按参数表生成路线、播放
    hull.ts                       模型外轮廓的凸包、碰没碰到一块字（模型总页用）
    apart.ts                      完整模型页、模型总页的拆开：镜头跟着退、层名标在旁边
    assemble.ts                   出场时一层层搭起来
    spotlight.ts                  讲到哪里留本色，其余褪成素坯
    side.ts                       完整模型页的右栏：拖宽窄、收起，点构件的说明卡，换一座
    basisbar.ts                   看依据在画面上的一套：入口、图例、几项实测几项推测
    photobar.ts                   照片对照在画面上的一套：入口、对照条、一句话说明
    readings.ts                   构件名里生僻字的读音
    seen.ts                       找被讲的构件露在画面哪里，给名字引线定落点
    layerdraw.ts                  分层线稿：把模型全拆开照成轴测墨线，点一层亮一层
    linework.ts                   整座的轴测线稿（总目录图鉴的“线稿”）；深度断开要两侧差得不一样才算线，不然斜看的月台、侧墙会糊成灰片
  nanchan/ foguang/ shengmudian/ muta/ bojia/
    params.ts                     读参数表，算出柱网、举折等
    model.ts                      按层生成构件
    main.ts                       查看器配置
  wudian/                         单檐庑殿殿共用的生成程序（华严寺大雄宝殿、善化寺大雄宝殿、三清殿、稷王庙大殿）
    hall.ts                       derive() 读参数表算尺寸，buildHall() 按层生成构件
    page.ts                       视角、柱子说明，交给 viewer.ts
  huayandian/ shanhuadian/ sanqing/ jiwang/
    main.ts                       只有几行：读各自的参数表，调 src/wudian/page.ts
  building/
    main.ts                       建筑页渲染；拆结构的滚动讲解（wireScrolly）；勘误入口链到 GitHub issue
    gradeshape.ts、scalefig.ts    读等级的同比例剪影，复用正投影、预留尺寸并按需加载（古建入门也用）
    poster.ts                     模型读出来之前先摆的实拍照片，带署名（古建入门也用）
    timeline.ts                   时间轴：朝代长卷、年份解析、竖线列表
    history.ts、history.css       时间轴跟读、年份与故事段落互跳
    onsite.ts、onsite.css         看点和方位图跟读、固定编号、现场模式接续
    plan-marks.ts、plan-marks.css  正文与现场模式的方位图编号避让及引线
    plan.ts                       到现场必看的方位图（按 JSON 里的 plan / plans 画；MODEL_PLAN_IDS 列出按模型画的几座）
    field.ts、field.css           现场模式“我在现场”：一次一个看点，方位图亮这一处，记看过哪些
    offline.ts                    离线资料包：按构建时的 offline.json 存下这一座的页面、模型、照片
    plan-models.ts                按模型参数表画的平面：南禅寺、圣母殿、木塔（PLANS 就在这里登记，用到时才下载）
  intro/main.ts                   古建入门
  buildings/main.ts               建筑总目录（读 virtual:catalog）
  models/main.ts                  模型总页
  buildings/atlas.ts              总目录的线稿、剪影、地图、年代四种看法（点了才读入）
  compare/main.ts                 同比例对比
  compare/entries.ts              ENTRIES 登记各模型（生成程序、对应的单体 id），对比页和总目录图鉴共用
  compare/scene.ts                剪影的画面：地面线、人、高度线、名字签，开场和换选择时的镜头
  compare/silhouette.ts           用正投影照出剪影（对比页、总目录图鉴、建筑页读等级共用），上下各补 2.5 厘米盖住墙头透光的细缝，檐下高不过 18 厘米的缝填实（改了照法要重跑 npm run shapes）
  topic/main.ts                   专题“从唐到清”：把古建入门、建筑页的已有条目和变形器、对比、模型按四个问题串起来
  topic/opening.ts                专题页开场的半唐半清横剖面，古建入门用它的静图；图的样式在 section.css
  topic/plans.ts                  两座唐殿同比例的柱网图
  catalog.d.ts                    虚拟模块 virtual:catalog、virtual:models 的类型
data/                             所有内容数据（见 data.md）；routes.json 是四个片区的建议路线
  README.md                       数据说明
docs/sources.md                   出处清单、资料查找记录、核实情况、读图判断、已知简化、照片叠合结果
scripts/
  check-data.mjs                  构建前的数据检查（规则见 data.md）
  check-navigation.mjs            短屏搜索、弹层返回与横竖屏续读
  check-field.mjs                 现场模式、触控点选及离线资料包专项检查
  smoke.mjs                       冒烟测试（npm run smoke）
  visual.mjs                      画面检查（npm run visual）：压字、标签跳位、模型取景，截图对比
  check-links.mjs                 外链巡检（npm run check:links）
  subset-font.mjs                 字体子集：只留网站用到的字，按 data/font-slices.json 切片，输出 src/fonts/
  font-slices.mjs                 量每页用到的字，算怎么切片（npm run fonts:slices）
  catalog.mjs                     建筑页目录和页头导航（构建时由 vite.config.ts 调用）
  share-meta.mjs                  转发信息、每座建筑自己的页面、站点地图
  og.mjs                          画转发配图到 public/og/（npm run og）
  model-shapes.mjs                照九座模型的正面剪影到 public/shapes/（npm run shapes）
  intro-keys.mjs                  画古建入门开头三张钥匙卡的配图到 public/intro/
  seal.mjs                        标志印章的字形路径（页头、网站图标）
  import-guobao.mjs               由文物局名录网页和 Wikidata 查询结果生成 units.json（原始文件不进仓库）
  wikidata-shanxi-guobao.rq       Wikidata 查询语句
  import-boundaries.mjs           由 OSM 边界生成 boundaries.json
  import-rivers.mjs rivers.overpass  由 OSM 生成 rivers.json
  build-terrain.swift             由 Mapzen Terrain Tiles 做高程图和 relief.jpg（要用 macOS 的 swift 运行）
  pack-dem.mjs                    把高程图无损重排得更小，输出 height.png
  cutouts.swift cutouts-webp.mjs cutouts-all.py  首页封面的建筑抠图：本机 Vision 前景分割加白描边，再借 Chrome 转 WebP（见 data.md 5.9 的 cutouts.json）
  compress-textures.sh            用 macOS 的 sips 从独立原图目录重压模型贴图
  regions.mjs                     四个片区的划分
public/
  sw.js                           离线缓存，构建时写入版本号
  photos/<单位>/NN.jpg、NN-m.jpg、NN-s.jpg   实拍照片的大图、中图和小图
  cutouts/<单位>.webp             首页封面、立体地图用的建筑抠图
  shapes/<模型>.webp              模型总页用的正面剪影（npm run shapes 生成）
  terrain/height.png relief.jpg relief-m.jpg relief-s.jpg  高程图和晕渲底图的大图、中图、小图
  textures/                       Poly Haven 照片贴图（CC0，WebP）；small/ 是缩小的一套，模型先用它露出来，名片小窗只用它
models/README.md                  导出 .glb 的约定（目前没有 .glb）
refs/                             本机的版权参考资料，不进仓库
```

