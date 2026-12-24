# 环境光遮蔽的烘焙（src/model/ao.ts）：把网页导出的模型顶点交给 Blender Cycles，写成没压小的一份，再由 scripts/ao-bake.mjs 压小。
# 平常用 npm run ao（scripts/ao-bake.mjs）调它，不用直接跑：
#   Blender -b -P scripts/ao-cycles.py -- 导出的.json 输出.ao [采样数]
#
# 烘两遍：
#   1. 天光照到多少：白色的天（亮度 1）、地面亮度 GROUND（晒着太阳的院子往上反的光，比只受天光的灰地亮得多）、
#      模型统一按反照率 0.45 的灰面，路径追踪，含面与面之间、地面往上的反射光。
#      再除以“四周什么都没有时、同样朝向的面”该得的亮度 (1 + ny) / 2 + GROUND × (1 − ny) / 2：
#      网页的环境光本来就按朝向给了天和地平线的颜色，这里只要“被模型自己挡掉多少”，空旷处的墙面是 1，不再压暗。
#   2. 近处遮蔽：只看 0.8 米以内有没有被挡。
# 最后取 max(第 1 遍, 0.45 × 第 2 遍)：门窗关着的殿里按第 1 遍几乎照不到天光，梁架黑成一片看不清；
# 远处的遮挡只算一半上下，殿里暗但看得清，室外檐下、斗拱缝还是第 1 遍的结果。
# 逐顶点采样有噪点，最后和相邻顶点平均两轮。
# 文件：头 16 字节（'GJAO'、版本 2、顶点指纹、个数，小端 uint32），后面每个数一字节（0–63，分 64 档：差 1.6%，
# 顶点之间插值看不出台阶，压缩后小一半），整个再 gzip（GitHub Pages 不压二进制文件，网页自己解）。
import base64
import bpy
import gzip
import json
import os
import sys
import numpy as np
from mathutils.kdtree import KDTree

args = sys.argv[sys.argv.index('--') + 1:]
src, dst = args[0], args[1]
samples = int(args[2]) if len(args) > 2 else 64
LIFT, NEAR = 0.45, 0.8
GROUND = 0.6
# 瓦面的构件名；天光低于 BURIED 算埋在别的瓦里；底瓦按 REACH 米以内露着的瓦算，乘 VALLEY
TILES, BURIED, REACH, VALLEY = {'wamian', 'jianbian'}, 0.02, 1.0, 0.9
# 环境变量 AO_RAW 给一个目录：烘出来的两遍原始数存一份；同一个模型（指纹、采样数相同）再跑就不烘了，只重算后面的步骤，调算法用
RAW = os.environ.get('AO_RAW')
raw_file = os.path.join(RAW, os.path.splitext(os.path.basename(dst))[0] + '.npz') if RAW else None
exported = json.load(open(src))
data = exported['meshes']
# 网页按 base64 给的二进制：顶点、法线 float32，三角形 uint32，成批的每点在哪一头 uint8
for m in data:
    m['p'] = np.frombuffer(base64.b64decode(m['p']), dtype='<f4').reshape(-1, 3).astype(np.float64)
    m['n'] = np.frombuffer(base64.b64decode(m['n']), dtype='<f4').reshape(-1, 3).astype(np.float64)
    m['idx'] = np.frombuffer(base64.b64decode(m['idx']), dtype='<u4').astype(np.int64)
    if m['end'] is not None:
        m['end'] = np.frombuffer(base64.b64decode(m['end']), dtype=np.uint8).astype(np.int64)

def bake():
    """烘两遍，返回每个网格的 (sky, near)"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 3
    # 能用 Apple 显卡就用
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        # 只用显卡：处理器一起开着时，烘焙大部分落在处理器上，慢好几倍
        for d in prefs.devices:
            d.use = d.type == 'METAL'
        if not any(d.use for d in prefs.devices):
            raise RuntimeError('没有可用的显卡')
        scene.cycles.device = 'GPU'
    except Exception as e:  # noqa: BLE001
        print('用处理器烘焙：', e)

    world = bpy.data.worlds.new('sky')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0


    def grey(name, albedo):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (albedo, albedo, albedo, 1)
        b.inputs['Roughness'].default_value = 1.0
        return m


    wall = grey('model', 0.45)
    earth = grey('ground', 0.25)
    # 地面自己发一点光，凑成 GROUND：反照率 0.25 × 天光 1，再加 0.35
    eb = earth.node_tree.nodes['Principled BSDF']
    eb.inputs['Emission Color'].default_value = (1, 1, 1, 1)
    eb.inputs['Emission Strength'].default_value = GROUND - 0.25

    # 地面：three 的 y = 0，Blender 是 z 朝上
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -0.002))
    ground = bpy.context.active_object
    ground.data.materials.append(earth)


    def to_blender(a):
        a = np.asarray(a, dtype=np.float32).reshape(-1, 3)
        return np.stack([a[:, 0], -a[:, 2], a[:, 1]], axis=1)


    objs = []
    for i, m in enumerate(data):
        p = to_blender(m['p'])
        n = to_blender(m['n'])
        tri = np.asarray(m['idx'], dtype=np.int64).reshape(-1, 3)
        if m['inst']:
            vc = m['vc']
            tri = np.concatenate([tri + k * vc for k in range(m['count'])])
        me = bpy.data.meshes.new(f'm{i}')
        me.from_pydata(p.tolist(), [], tri.tolist())
        me.shade_smooth()
        me.normals_split_custom_set_from_vertices(n.tolist())
        me.materials.append(wall)
        me.color_attributes.new('near', 'FLOAT_COLOR', 'POINT')
        me.color_attributes.active_color = me.color_attributes.new('sky', 'FLOAT_COLOR', 'POINT')
        ob = bpy.data.objects.new(f'm{i}', me)
        scene.collection.objects.link(ob)
        if len(me.vertices) != len(p):
            print('顶点数变了', i, len(me.vertices), len(p))
        objs.append(ob)

    for ob in scene.objects:
        ob.select_set(False)
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    scene.render.bake.target = 'VERTEX_COLORS'
    # 第 1 遍：只要光照，不乘颜色，得到的是照度，空旷处朝上的面是 1
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS')
    # 第 2 遍：近处遮蔽
    world.light_settings.distance = NEAR
    for ob in objs:
        ob.data.color_attributes.active_color = ob.data.color_attributes['near']
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')

    def read(ob, name):
        attr = ob.data.color_attributes[name]
        buf = np.empty(len(attr.data) * 4, dtype=np.float32)
        attr.data.foreach_get('color', buf)
        return np.clip(buf.reshape(-1, 4)[:, 0], 0, 1)

    return [(read(ob, 'sky'), read(ob, 'near')) for ob in objs]


raw = None
if raw_file and os.path.exists(raw_file):
    z = np.load(raw_file)
    if int(z['hash']) == exported['hash'] and int(z['samples']) == samples:
        raw = [(z[f's{i}'], z[f'n{i}']) for i in range(len(data))]
        print('用上次烘好的原始数')
if raw is None:
    raw = bake()
    if raw_file:
        np.savez(raw_file, hash=exported['hash'], samples=samples, **{f's{i}': q[0] for i, q in enumerate(raw)}, **{f'n{i}': q[1] for i, q in enumerate(raw)})


def lit(m, sky, near):
    ny = m['n'][:, 1]
    open_ = (1 + ny) / 2 + GROUND * (1 - ny) / 2
    return np.maximum(np.clip(sky / open_, 0, 1), LIFT * near)


def cells(p):
    """每 0.25 米一格合成一个点，返回格子中心和每个顶点在哪一格"""
    c, inv = np.unique(np.round(p / 0.25).astype(np.int64), axis=0, return_inverse=True)
    return c * 0.25, inv.reshape(-1)


def roof_tree():
    """露着的瓦有多亮：全部瓦（盖瓦、底瓦）每格取最亮的点"""
    use = [(m['p'], lit(m, *q)) for m, q in zip(data, raw) if m['part'] in TILES and m['tile'] and not m['inst']]
    if not use:
        return None
    pts, inv = cells(np.concatenate([u[0] for u in use]))
    top = np.zeros(len(pts))
    np.maximum.at(top, inv, np.concatenate([u[1] for u in use]))
    tree = KDTree(len(pts))
    for i, q in enumerate(pts):
        tree.insert(q, i)
    tree.balance()
    return tree, top


def around(p, roof):
    """底瓦：采样点稀，和瓦垄对不齐，翼角有的地方整片都压在盖瓦底下，自己的数用不上。每点取 REACH 米以内露着的瓦的亮度
    （第 75 百分位），再乘 VALLEY（瓦沟比瓦垄顶上暗一些）。上层屋檐遮挡这类大变化留着"""
    tree, top = roof
    pts, inv = cells(p)
    w = np.array([np.percentile(top[[h[1] for h in tree.find_range(q, REACH)]], 75) for q in pts])
    return VALLEY * w[inv]


def smooth(v, p, n, tri, rounds=2, buried=None):
    """逐顶点各自采样有噪点（灰墙、台阶上一块块花）：同位置同朝向的顶点先合成一个，再和相邻顶点平均两轮"""
    key = np.concatenate([np.round(p * 1000), np.round(n * 20)], axis=1).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    k = inv.max() + 1
    t = inv[tri]
    a = np.concatenate([t[:, 0], t[:, 1], t[:, 2], t[:, 1], t[:, 2], t[:, 0]])
    b = np.concatenate([t[:, 1], t[:, 2], t[:, 0], t[:, 0], t[:, 1], t[:, 2]])
    w = np.bincount(inv, weights=v, minlength=k) / np.maximum(np.bincount(inv, minlength=k), 1)
    deg = np.maximum(np.bincount(a, minlength=k), 1)
    if buried is not None:
        # 埋在别的瓦里的点先空着，用相邻的露着的点一圈圈补上
        ok = np.bincount(inv, weights=~buried, minlength=k) > 0
        good = ~buried
        w = np.where(ok, np.bincount(inv[good], weights=v[good], minlength=k) / np.maximum(np.bincount(inv[good], minlength=k), 1), 0)
        for _ in range(12):
            if ok.all():
                break
            c = np.bincount(a, weights=ok[b], minlength=k)
            f = np.bincount(a, weights=w[b] * ok[b], minlength=k) / np.maximum(c, 1)
            new = ~ok & (c > 0)
            w[new] = f[new]
            ok = ok | new
        # 附近没有露着的点：照原样
        w = np.where(ok, w, np.bincount(inv, weights=v, minlength=k) / np.maximum(np.bincount(inv, minlength=k), 1))
    for _ in range(rounds):
        w = 0.5 * w + 0.5 * np.bincount(a, weights=w[b], minlength=k) / deg
    return w[inv]


roof = roof_tree()
out = []
for m, (sky, near) in zip(data, raw):
    v = lit(m, sky, near)
    if not m['inst']:
        # 瓦：每节的上端塞在上一节里面，底瓦有一半压在盖瓦底下，这些点照不到光，插值会把露着的半截也拖黑
        # （背光的坡没有太阳直射盖着，整片发黑）。望板不补，檐下照旧。
        # 木构不这样补：榫卯交接处暗一点是对的
        buried = (sky < BURIED) & (near < BURIED * 4) if m['part'] in TILES and m['tile'] else None
        rounds = 2
        if buried is not None:
            print('瓦面', m['part'], len(buried), '个点，埋住', round(float(buried.mean()), 3), '改前平均', round(float(v.mean()), 3), '底瓦' if m['sheet'] else '盖瓦')
            if m['sheet']:
                v, buried = around(m['p'], roof), np.zeros(len(v), dtype=bool)
        v = smooth(v, m['p'], m['n'], m['idx'].reshape(-1, 3), rounds, buried)
        if buried is not None:
            print('  改后平均', round(float(v.mean()), 3))
    if m['inst']:
        end = m['end']
        inst = np.repeat(np.arange(m['count']), m['vc'])
        q = inst * 2 + end
        s = np.bincount(q, weights=v, minlength=m['count'] * 2)
        c = np.bincount(q, minlength=m['count'] * 2)
        v = np.where(c > 0, s / np.maximum(c, 1), 1.0)
    out.append(v)
res = np.concatenate(out)
head = np.array([0x4F414A47, 2, exported['hash'], len(res)], dtype='<u4')
with open(dst, 'wb') as f:
    f.write(gzip.compress(head.tobytes() + np.round(res * 63).astype(np.uint8).tobytes(), 9, mtime=0))
print('写好', dst, len(res), '个数，平均', round(float(res.mean()), 3))
