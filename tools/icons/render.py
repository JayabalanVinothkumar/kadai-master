"""Renders Kadai's 3D grocery icons with Blender (pip install bpy).
   python3 tools/icons/render.py OUT_DIR [name ...]      transparent PNGs, one per grocery
"""
import bpy, bmesh, math, random, sys, os
import numpy as np
from mathutils import Vector, noise

TAU = math.tau
OUT = sys.argv[1]
ONLY = sys.argv[2:]
SIZE = int(os.environ.get('SIZE', 360))
SAMPLES = int(os.environ.get('SAMPLES', 40))

# ---------- scene ----------
def srgb(h):
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples = SAMPLES
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 6
    s.render.film_transparent = True
    s.render.resolution_x = s.render.resolution_y = SIZE
    s.view_settings.view_transform = 'Standard'
    s.view_settings.exposure = .1
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('w'); s.world = w
    w.use_nodes = True
    nt = w.node_tree; bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    # soft studio: bright above, dim below, so metal and gloss have something to reflect
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); ramp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], ramp.inputs[0]); nt.links.new(ramp.outputs[0], bg.inputs[0])
    ramp.color_ramp.elements[0].color = (.10, .09, .09, 1); ramp.color_ramp.elements[1].color = (.95, .95, 1, 1)
    ramp.color_ramp.elements[1].position = .8
    bg.inputs[1].default_value = .55
    def area(loc, size, power, col=(1, 1, 1)):
        l = bpy.data.lights.new('a', 'AREA'); l.energy = power; l.size = size; l.color = col
        o = bpy.data.objects.new('a', l); s.collection.objects.link(o); o.location = loc
        o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    area((-3.2, -3.4, 5), 2.4, 330, (1, .97, .92))
    area((4.2, -2.5, 1.5), 3, 70, (.9, .95, 1))
    area((2.5, 4, 3.5), 2, 260)

# ---------- materials ----------
def mat(color=None, rough=.4, sss=.0, coat=.0, metal=0, bump=0, bscale=20, emit=0):
    """color None = use the mesh's vertex colours"""
    m = bpy.data.materials.new('m'); m.use_nodes = True
    nt = m.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = .12
    if sss:
        p.inputs['Subsurface Weight'].default_value = sss; p.inputs['Subsurface Radius'].default_value = (.25, .12, .08); p.inputs['Subsurface Scale'].default_value = .35
    if color is None:
        a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'Col'; nt.links.new(a.outputs['Color'], p.inputs['Base Color'])
    else: p.inputs['Base Color'].default_value = (*srgb(color), 1)
    if bump:
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = bscale; n.inputs['Detail'].default_value = 5
        b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = .05
        nt.links.new(n.outputs[0], b.inputs['Height']); nt.links.new(b.outputs[0], p.inputs['Normal'])
    return m

# ---------- geometry ----------
def link(me, m, loc=(0, 0, 0), rot=(0, 0, 0), scale=1):
    o = bpy.data.objects.new('o', me); bpy.context.scene.collection.objects.link(o)
    if m and not me.materials: me.materials.append(m)
    o.location = loc; o.rotation_euler = rot; o.scale = (scale,) * 3 if np.isscalar(scale) else scale
    return o
def mesh(verts, faces, cols=None, smooth=True):
    me = bpy.data.meshes.new('m'); me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if cols is not None:
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.c_[np.asarray(cols), np.ones(len(cols))].ravel().astype(np.float32))
    me.update(); return me
def grid(f, nu, nv, col=None):
    """f(u,v)->xyz ; u wraps around, v runs along"""
    V, C = [], []
    for j in range(nv + 1):
        for i in range(nu):
            u, v = i / nu, j / nv; V.append(f(u, v))
            if col: C.append(col(u, v))
    F = [(j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i) for j in range(nv) for i in range(nu)]
    F.append(tuple(range(nu - 1, -1, -1))); F.append(tuple(nv * nu + i for i in range(nu)))
    return mesh(V, F, C or None)
def spline(P, t):
    P = np.asarray(P, float); n = len(P) - 1; x = min(max(t, 0), 1) * n; i = min(int(x), n - 1); f = x - i
    a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, n)]
    return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)
def lathe(pts, rib=None, col=None, nu=96, nv=80, sq=(1, 1), hard=False):
    P = pts
    if hard:  # sharp profile with tiny rounded corners
        P = [pts[0]]
        for a, b, c in zip(pts, pts[1:], pts[2:]):
            a, b, c = map(np.array, (a, b, c)); k = .035
            for q in (a, c):
                d = q - b; L = np.linalg.norm(d); P.append(tuple(b + d * min(k / L, .45)))
        P.append(pts[-1]); nv = (len(P) - 1) * 6
    def f(u, v):
        if hard:
            x = v * (len(P) - 1); i = min(int(x), len(P) - 2); r, z = np.array(P[i]) + (np.array(P[i + 1]) - np.array(P[i])) * (x - i)
        else: r, z = spline(P, v)
        r = max(r, 0.0005); a = u * TAU
        if rib: r *= rib(a, v)
        return (r * math.cos(a) * sq[0], r * math.sin(a) * sq[1], z)
    me = grid(f, nu, nv, col)
    if hard:
        for p in me.polygons: p.use_smooth = True
    return me
def sweep(path, rad, col=None, nu=32, nv=70, shape=None):
    """tube along a spline; rad(v)->radius; shape(a,v)->multiplier"""
    pts = [Vector(spline(path, j / nv)) for j in range(nv + 1)]
    tan = [(pts[min(j + 1, nv)] - pts[max(j - 1, 0)]).normalized() for j in range(nv + 1)]
    n = tan[0].orthogonal().normalized(); N = []
    for t in tan: n = (n - t * n.dot(t)).normalized(); N.append(n)
    def f(u, v):
        j = round(v * nv); a = u * TAU; r = max(rad(v), .0005) * (shape(a, v) if shape else 1)
        return pts[j] + (N[j] * math.cos(a) + tan[j].cross(N[j]) * math.sin(a)) * r
    return grid(f, nu, nv, col)
def blob(rx, ry, rz, amp=0, freq=1.5, seed=0, col=None, dents=(), nu=72, nv=48, fn=None):
    def f(u, v):
        a, t = u * TAU, v * math.pi; d = Vector((math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t)))
        k = 1 + amp * noise.noise(d * freq + Vector((seed * 7.1, seed, 0)))
        for dd, w, h in dents: k -= h * math.exp(-((d - Vector(dd).normalized()).length / w) ** 2)
        if fn: k *= fn(d, a, t)
        return (d.x * rx * k, d.y * ry * k, d.z * rz * k)
    return grid(f, nu, nv, col)
def box(x, y, z, bevel=.08, seg=5, m=None, taper=1, **kw):
    V = [(sx * x / 2 * (taper if sz > 0 else 1), sy * y / 2 * (taper if sz > 0 else 1), sz * z / 2) for sz in (-1, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    F = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return bev(link(mesh(V, F), m, **kw), bevel, seg)
def bev(o, w, seg=5):
    b = o.modifiers.new('b', 'BEVEL'); b.width = w; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = .6; b.harden_normals = False
    return o
def cyl(r, h, m, bevel=.03, n=64, **kw):
    V = [(r * math.cos(i / n * TAU), r * math.sin(i / n * TAU), z) for z in (-h / 2, h / 2) for i in range(n)]
    F = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    return bev(link(mesh(V, F), m, **kw), bevel, 4)
def leaf(L, W, curl=.25, cup=.25, point=1.0, vein=True, c1='#2f8f2f', c2='#7cc443', nu=14, nv=26, lobes=0):
    """leaf along +Y starting at the origin"""
    V, C, F = [], [], []
    a1, a2 = srgb(c1), srgb(c2)
    for j in range(nv + 1):
        t = j / nv; w = W * math.sin(math.pi * t ** (.75 * point)) ** .9
        if lobes: w *= .72 + .28 * abs(math.cos(t * math.pi * lobes))
        for i in range(nu + 1):
            s = i / nu * 2 - 1
            V.append((s * w / 2, t * L, curl * L * t * t + cup * w * s * s - (.03 * W * math.exp(-(s * 9) ** 2) if vein else 0)))
            k = math.exp(-(s * 10) ** 2) * .8 if vein else 0
            k += .25 * max(0, math.sin((t * 9 + abs(s) * 2) * TAU / 1.4)) if vein else .3
            C.append(a1 + (a2 - a1) * min(k + .15, 1))
    for j in range(nv):
        for i in range(nu): b = j * (nu + 1) + i; F.append((b, b + 1, b + nu + 2, b + nu + 1))
    return mesh(V, F, C)
def solid(o, t=.03):
    s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = t; s.offset = 0; return o
def fuse(objs, m, voxel=.035, it=8):
    """melt several lumps into one"""
    dg = bpy.context.evaluated_depsgraph_get(); bm = bmesh.new()
    for o in objs:
        me = o.evaluated_get(dg).to_mesh(); me.transform(o.matrix_basis); bm.from_mesh(me)
    me = bpy.data.meshes.new('f'); bm.to_mesh(me); bm.free()
    for o in objs: bpy.data.objects.remove(o)
    o = link(me, None); me.materials.clear(); me.materials.append(m)
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel; r.use_smooth_shade = True
    s = o.modifiers.new('s', 'SMOOTH'); s.iterations = it; s.factor = .6
    return o
def mix(a, b, t): t = min(max(t, 0), 1); return srgb(a) * (1 - t) + srgb(b) * t
def nz(x, y=0, z=0): return noise.noise(Vector((x, y, z)))

# ---------- parts ----------
GREEN = ('#2c8a2e', '#8fd04a')
def leafmat(): return mat(None, .38, .15, .25)
def stem(path, r=.05, c='#5c9e35', m=None, taper=.6): return link(sweep(path, lambda v: r * (1 - (1 - taper) * v), nu=16, nv=24), m or mat(c, .5, .1))
def bowl(kind='brass', R=1.0, H=.72):
    prof = [(0, -H), (.42 * R, -H), (.46 * R, -H + .05), (.80 * R, -H * .55), (.98 * R, -.08), (1.03 * R, 0), (1.0 * R, .035), (.95 * R, 0), (.75 * R, -H * .5), (0, -H * .62)]
    m = {'brass': mat('#d99a35', .24, metal=1), 'steel': mat('#c9ced6', .2, metal=1), 'clay': mat('#b2532f', .55, .1, .15, bump=.15, bscale=14), 'white': mat('#f3f1ec', .25, .1, .5), 'iron': mat('#2b2b2f', .35, metal=.6), 'blue': mat('#3d6fd6', .3, .1, .6)}[kind]
    link(lathe(prof), m)
def mound(R, h, m, peak=2.0, seed=1, rough=.0, z=-.03, dome=None):
    def f(u, v):
        r = v * R; a = u * TAU; k = (1 - (r / R) ** peak) if peak >= 1.4 else max(0, 1 - (r / R)) ** peak
        zz = h * k + rough * nz(math.cos(a) * r * 5 + seed, math.sin(a) * r * 5) * (1 - v ** 6)
        return (r * math.cos(a), r * math.sin(a), z + zz)
    return link(grid(f, 90, 40), m)
def grains(n, R, h, me_list, seed=1, tilt=.5, size=1, z=0, lay=True):
    rnd = random.Random(seed); g = (math.sqrt(5) - 1) / 2
    for i in range(n):
        r = R * math.sqrt((i + .5) / n); a = i * g * TAU + rnd.uniform(-.25, .25)
        x, y = r * math.cos(a), r * math.sin(a); zz = h * (1 - (r / R) ** 2)
        nrm = Vector((2 * h * x / R ** 2, 2 * h * y / R ** 2, 1)).normalized()
        q = nrm.to_track_quat('Z', 'Y')
        o = link(rnd.choice(me_list), None, (x, y, z + zz + rnd.uniform(-.015, .03)), scale=size * rnd.uniform(.88, 1.1))
        o.rotation_mode = 'QUATERNION'
        from mathutils import Euler
        o.rotation_quaternion = q @ Euler((rnd.gauss(0, tilt), rnd.gauss(0, tilt), rnd.uniform(0, TAU))).to_quaternion()
def grain(rx, ry, rz, colors, rough=.45, sss=.2, fn=None, coat=.1):
    out = []
    for c in colors:
        me = blob(rx, ry, rz, nu=20, nv=12, fn=fn); me.materials.append(mat(c, rough, sss, coat)); out.append(me)
    return out
def dal(colors, rx=.1, ry=.095, rz=.045, n=330, kind='brass', base=None, fn=None, h=.42, coat=.1):
    bowl(kind); mound(.95, h - .04, mat(base or colors[0], .7))
    grains(n, .93, h, grain(rx, ry, rz, colors, fn=fn, coat=coat), tilt=.45)
def powder(c, kind='steel', dark=None):
    bowl(kind)
    m = mat(c, .95, .05, bump=.35, bscale=26)
    mound(.95, .5, m, peak=1.45, rough=.05)
    rnd = random.Random(4)
    me = blob(.05, .045, .04, amp=.3, nu=10, nv=8); me.materials.append(mat(dark or c, .95))
    for i in range(26):
        a = rnd.uniform(0, TAU); r = rnd.uniform(.2, .85); link(me, None, (r * math.cos(a), r * math.sin(a), .5 * (1 - (r / .95) ** 1.45)), scale=rnd.uniform(.5, 1))
def sack(content, colors, grain_dims=None, band='#c0392b'):
    m = mat('#c79a62', .9, bump=.5, bscale=60)
    link(lathe([(0, -1.05), (.62, -1.05), (.82, -.92), (.92, -.5), (.86, -.05), (.80, .15), (.84, .24), (.78, .30), (.70, .24), (.66, .1), (0, .1)],
               rib=lambda a, v: 1 + .025 * math.sin(a * 5 + 1) + .02 * nz(math.cos(a) * 2, math.sin(a) * 2, v * 5)), m)
    link(lathe([(.86, .13), (.95, .2), (.94, .33), (.82, .36), (.74, .28), (.80, .15)], rib=lambda a, v: 1 + .02 * math.sin(a * 5 + 1) + .012 * math.sin(a * 11)), m)
    link(lathe([(.885, -.62), (.948, -.6), (.945, -.38), (.875, -.36)], rib=lambda a, v: 1 + .025 * math.sin(a * 5 + 1) + .004), mat(band, .9, bump=.4, bscale=60))
    if content == 'grain':
        mound(.76, .34, mat(colors[0], .7), z=.2)
        grains(420, .75, .36, grain(*grain_dims, colors, sss=.4), tilt=.3, z=.22)
    else: mound(.78, .42, mat(colors[0], .95, .2, bump=.2, bscale=20), peak=1.6, rough=.05, z=.2)
def bottle(body, cap, label=None, h=1.0, r=.42, cc='#ffffff', sq=(1, 1), neck=.17, coat=.6, sss=.25):
    link(lathe([(0, -1), (r * .9, -1), (r, -.93), (r, -.2), (r * .97, .02), (r * .62, .38), (neck, .58), (neck, .82), (0, .82)], sq=sq, hard=False), mat(body, .16, sss, coat))
    cyl(neck * 1.25, .24, mat(cap, .35, coat=.4), loc=(0, 0, .9))
    if label: link(lathe([(r * 1.0, -.78), (r * 1.025, -.77), (r * 1.025, -.2), (r * 1.0, -.19)], sq=sq, hard=True), mat(label, .5, .1))
def jar(content, lid, label, speck=None):
    link(lathe([(0, -.85), (.6, -.85), (.72, -.75), (.74, -.3), (.74, .2), (.66, .42), (.58, .5), (0, .5)]), mat(content, .14, .35, .8))
    link(lathe([(0, .46), (.66, .46), (.68, .5), (.68, .74), (.64, .8), (0, .8)], rib=lambda a, v: 1 + (.012 * math.sin(a * 40) if .25 < v < .8 else 0), hard=True, nu=240), mat(lid, .3, metal=.7))
    link(lathe([(.735, -.6), (.765, -.59), (.765, .06), (.735, .07)], hard=True), mat(label, .5, .1))
    if speck:
        for i, c in enumerate(speck):
            rnd = random.Random(i + 3)
            for _ in range(5):
                a = rnd.uniform(-2.6, -.5); z = rnd.choice([rnd.uniform(.14, .32), rnd.uniform(-.76, -.66)]); link(blob(.12, .05, .1, .3, seed=i), mat(c, .25, .2, .6), (.7 * math.cos(a), .7 * math.sin(a), z), (0, 0, a))
def emblem(kind, r, z, y=None, size=.2):
    """small raised sign on the front of a pack"""
    y = -(r + .012)
    if kind == 'drop': link(lathe([(0, -.5), (.32, -.42), (.42, -.1), (.2, .3), (0, .62)], sq=(1, .12)), mat('#ffffff', .4), (0, y, z), scale=size)
    if kind == 'sun':
        link(blob(.5, .12, .5), mat('#6b3d12', .5), (0, y, z), scale=size)
        for i in range(12): a = i / 12 * TAU; link(blob(.13, .08, .3), mat('#ffc21a', .4), (math.sin(a) * .62 * size, y, z + math.cos(a) * .62 * size), (0, a, 0), size)
    if kind == 'wheat':
        g = mat('#d79a2b', .45)
        for i in range(4):
            for s in (-1, 1): link(blob(.13, .1, .27), g, (s * .17 * size, y, z + (i * .3 - .35) * size), (0, s * .5, 0), size)
        link(blob(.13, .1, .27), g, (0, y, z + .95 * size), scale=size); cyl(.04 * size, 1.4 * size, g, .005, 12, loc=(0, y, z - .55 * size))
    if kind == 'tomato':
        link(blob(.5, .16, .44), mat('#e02a1c', .3, .1, .5), (0, y, z), scale=size)
        for i in range(5): a = -1 + i * .5; link(blob(.07, .06, .22), mat('#3d9a35', .4), (math.sin(a) * .2 * size, y - .02, z + (.36 + .08 * math.cos(a)) * size), (0, a, 0), size)
    if kind == 'heart': pass
def calyx(z, n=5, L=.5, W=.22, c=GREEN, curl=-.35, stemh=.3, r=.05):
    for i in range(n):
        o = link(leaf(L, W, curl, .3, c1=c[0], c2=c[1]), leafmat(), (0, 0, z), (0, 0, i / n * TAU + .3)); solid(o, .035)
    stem([(0, 0, z - .02), (.02, 0, z + stemh * .5), (.08, 0, z + stemh)], r, c[0])
def citrus_face(rind, pith, flesh, flesh2, n=9):
    a0, a1, a2, a3 = map(srgb, (rind, pith, flesh, flesh2)); V, C, F = [], [], []; NR, NA = 60, 216
    for j in range(NR + 1):
        r = j / NR
        for i in range(NA):
            a = i / NA * TAU; s = (a / TAU * n) % 1; edge = min(s, 1 - s) * r * TAU / n
            if r > .955: c, z = a0, -.02
            elif r > .87 or edge < .022 or r < .07: c, z = a1, 0
            else:
                t = .5 + .5 * nz(math.cos(a) * 14 * (.3 + r), math.sin(a) * 14 * (.3 + r), r * 3); c = a2 * (1 - t * .6) + a3 * t * .6; z = .03 + .012 * t
            V.append((r * math.cos(a), r * math.sin(a), z)); C.append(c)
    for j in range(NR):
        for i in range(NA): F.append((j * NA + i, j * NA + (i + 1) % NA, (j + 1) * NA + (i + 1) % NA, (j + 1) * NA + i))
    return mesh(V, F, C)

# ---------- groceries ----------
def one_onion(a, b, c, loc=(0, 0, 0), rot=(0, 0, 0), s=1):
    def col(u, v):
        th = u * TAU; k = .5 + .5 * math.sin(th * 26 + 2 * nz(math.cos(th) * 3, math.sin(th) * 3, v * 2)); k = k ** 2.5
        q = mix(a, b, k * .75 * math.sin(math.pi * min(v * 1.1, 1)) + .2 * nz(math.cos(th) * 2, math.sin(th) * 2, v))
        return q if v < .8 else q + (srgb(c) - q) * min((v - .8) * 4, .8)
    o = link(lathe([(0, -.80), (.2, -.80), (.62, -.6), (.92, -.12), (.8, .34), (.4, .62), (.17, .84), (.10, 1.08), (.13, 1.2), (0, 1.16)], rib=lambda a, v: 1 + .012 * math.sin(a * 9) + .02 * math.sin(a * 2), col=col, nu=160), mat(None, .22, .12, .6), loc, rot, s)
    root = mat('#a98456', .8)
    for i in range(9): aa = i * .7; r = link(sweep([(.1 * math.cos(aa), .1 * math.sin(aa), -.78), (.16 * math.cos(aa), .16 * math.sin(aa), -.86), (.22 * math.cos(aa), .22 * math.sin(aa), -.9)], lambda v: .018, nu=6, nv=6), root); r.parent = o
def onion(): one_onion('#d98d2e', '#8f4a12', '#e9c98a')
def onion_red(): one_onion('#a51d4f', '#5c0b30', '#d9a77d')
def onion_white(): one_onion('#f4efe2', '#cfc6ae', '#e7d9b4')
def onion_big(): one_onion('#e0a045', '#a7641c', '#eed6a0', (-.35, .3, .1), (0, -.12, 0)); one_onion('#d98d2e', '#8f4a12', '#e9c98a', (.75, -.5, -.3), (0, .3, 0), .62)
def shallot():
    for loc, rot, s in (((-.55, .1, 0), (0, -.35, .2), .62), ((.45, .25, .02), (0, .3, 1), .66), ((.02, -.55, -.12), (.25, .1, 2), .56)): one_onion('#b0335a', '#6d1238', '#d9a77d', loc, rot, s)
def tomato1(loc=(0, 0, 0), s=1, rot=(0, 0, 0)):
    n0 = len(bpy.data.objects)
    link(lathe([(0, -.70), (.35, -.72), (.8, -.45), (1.0, .02), (.86, .48), (.45, .66), (.12, .56), (0, .52)], rib=lambda a, v: 1 + .035 * math.cos(a * 5) * math.sin(v * math.pi) , col=lambda u, v: mix('#c8120d', '#f0401c', .35 + .35 * nz(u * 5, v * 3) + .2 * v)), mat(None, .14, .2, .9))
    calyx(.56, 6, .62, .2, curl=.04, stemh=.34, r=.06)
    grp = [o for o in list(bpy.data.objects)[n0:]] if False else None
def group(fn, loc, rot, s):
    before = set(bpy.data.objects); fn(); e = bpy.data.objects.new('g', None); bpy.context.scene.collection.objects.link(e)
    for o in set(bpy.data.objects) - before - {e}:
        if o.parent is None: o.parent = e
    e.location = loc; e.rotation_euler = rot; e.scale = (s,) * 3
def tomato(): tomato1()
def tomato_cherry():
    for loc, s, r in (((-.62, .1, 0), .52, (0, -.2, 0)), ((.3, .35, .12), .52, (.1, .15, 1)), ((.42, -.55, -.12), .5, (.2, .2, 2))): group(tomato1, loc, r, s)
    stem([(-.62, .1, .5), (-.2, .3, .85), (.4, .3, .7), (.9, .2, .95)], .06, '#3f8f2e')
def potato1(seed, loc, rot, s):
    d = [((math.sin(i * 2.1 + seed), -abs(math.cos(i * 1.7)) - .2, math.cos(i * 2.9 + seed)), .12, .07) for i in range(7)]
    link(blob(.95, .68, .66, .28, 1.1, seed, dents=d, col=lambda u, v: mix('#d9a960', '#b07a36', .45 + .6 * nz(u * 14, v * 9, seed))), mat(None, .6, .15, .08, bump=.18, bscale=16), loc, rot, s)
def potato(): potato1(1, (-.3, .3, .1), (0, -.3, .3), 1); potato1(4, (.6, -.45, -.25), (0, .15, -.3), .72)
def sweet_potato():
    def one(loc, rot, s): link(sweep([(-1.2, 0, -.2), (-.5, 0, .05), (.4, 0, .08), (1.2, 0, -.25)], lambda v: .5 * math.sin(math.pi * min(max(v, .012), .988)) ** .7 * (1 - .25 * v), col=lambda u, v: mix('#b34a3c', '#7d2a2c', .5 + .9 * nz(u * 6, v * 14)), shape=lambda a, v: 1 + .07 * nz(math.cos(a), math.sin(a), v * 5)), mat(None, .55, .1, bump=.2, bscale=14), loc, rot, s)
    one((0, .35, .2), (0, -.45, .2), 1); one((.15, -.35, -.15), (0, -.35, -.1), .85)
def banana():
    def one(rot, s=1):
        P = [(-1.0, 0, .62), (-.82, 0, .1), (-.3, 0, -.42), (.4, 0, -.45), (.95, 0, -.02), (1.12, 0, .28)]
        link(sweep(P, lambda v: .09 if v < .06 else .265 * min(1, .33 + (v - .06) * 5) * min(1, .22 + (1 - v) * 6), nu=40, nv=90,
                   col=lambda u, v: mix('#7f9b2a', '#f7c71e', (v - .02) * 7) if v < .16 else (mix('#4a3312', '#f7c71e', (.985 - v) * 30) if v > .95 else mix('#f7c71e', '#e9a90f', .5 + .8 * nz(u * 3, v * 5))),
                   shape=lambda a, v: 1 + .05 * math.cos(a * 5)), mat(None, .32, .2, .3), rot=rot, scale=s)
    one((-.35, .0, .0)); group(lambda: one((.0, 0, 0)), (.0, .3, .3), (0, -.28, .0), 1); group(lambda: one((.3, 0, 0)), (.06, .55, .62), (0, -.5, .0), .96)
def apple1(a, b, streak):
    def col(u, v): th = u * TAU; return mix(a, b, .35 + .5 * nz(math.cos(th) * 7, math.sin(th) * 7, v * 1.2) + streak * max(0, 1 - abs(v - .95) * 5))
    link(lathe([(0, -.68), (.16, -.76), (.42, -.8), (.78, -.45), (.97, .1), (.86, .56), (.5, .74), (.2, .62), (0, .42)], rib=lambda a, v: 1 + .03 * math.cos(a * 5) * (1 - v), col=col, nu=140), mat(None, .16, .15, .85))
    stem([(0, 0, .4), (.03, 0, .8), (.14, 0, 1.12)], .045, '#6a4220', taper=1.3)
    solid(link(leaf(.75, .4, .25, .25, c1=GREEN[0], c2=GREEN[1]), leafmat(), (.04, 0, .86), (.35, 0, -1.0)), .03)
def apple(): apple1('#c3141c', '#f0a63a', .5)
def apple_green(): apple1('#7fbd2a', '#cfe26a', .3)
def carrot():
    def one(loc, rot, s):
        o = link(sweep([(0, 0, .8), (0, 0, .2), (.03, 0, -.5), (0, 0, -1.35)], lambda v: .36 * (1 - v) ** .62 * min(1, .55 + v * 9) + .01, col=lambda u, v: mix('#f47a12', '#c9560a', .3 + .7 * max(0, nz(u * 2, v * 26))),
                 shape=lambda a, v: 1 + .035 * max(0, math.sin(v * 70 + 3 * nz(math.cos(a), math.sin(a)))) ** 3 * -1), mat(None, .4, .2, .25), loc, rot, s)
        for i in range(7):
            a = i * 2.4; L = .75 + .2 * (i % 3)
            q = link(sweep([(0, 0, .76), (.12 * math.cos(a), .12 * math.sin(a), 1.05), (.34 * math.cos(a), .34 * math.sin(a), .8 + L)], lambda v: .035 * (1 - .4 * v), nu=8, nv=12), mat('#4d9c2f', .5, .1)); q.parent = o
            for k in range(5):
                t = .45 + k * .13; p = spline([(0, 0, .76), (.12 * math.cos(a), .12 * math.sin(a), 1.05), (.34 * math.cos(a), .34 * math.sin(a), .8 + L)], t)
                for sd in (-1, 1): l = link(leaf(.24, .12, .1, .2, c1='#2f8a2a', c2='#6fbf3c', nu=6, nv=8), leafmat(), p, (.8, 0, a + sd * 1.1)); l.parent = o
    one((-.3, .2, .1), (0, .75, 0), .9); one((.25, -.3, -.15), (0, .5, 0), .85)
def garlic1(loc=(0, 0, 0), rot=(0, 0, 0), s=1):
    def col(u, v): th = u * TAU; return mix('#f6f0e6', '#b98aa6', max(0, .65 * max(0, math.sin(th * 30)) ** 3 * math.sin(math.pi * v) * (.6 + nz(math.cos(th) * 3, math.sin(th) * 3)))) if v < .93 else mix('#e7dcc3', '#c9b48a', (v - .93) * 10)
    link(lathe([(0, -.62), (.25, -.68), (.75, -.45), (.95, -.08), (.74, .28), (.34, .52), (.16, .82), (.13, 1.12), (0, 1.12)], rib=lambda a, v: 1 - .13 * abs(math.sin(a * 4)) ** .0 * (1 - abs(math.sin(a * 4))) ** 2 * math.sin(math.pi * min(v * 1.25, 1)), col=col, nu=200), mat(None, .42, .3, .2), loc, rot, s)
def garlic():
    garlic1((-.2, .2, .05), (0, -.12, 0))
    for i, (l, r) in enumerate((((.75, -.5, -.42), (1.2, .2, .5)), ((.2, -.85, -.45), (1.35, 0, -.5)))): link(lathe([(0, -.42), (.18, -.38), (.24, -.1), (.17, .2), (.05, .46), (0, .5)], sq=(1, .8), col=lambda u, v: mix('#f5ecdc', '#c79cb0', v * .5)), mat(None, .4, .3, .2), l, r)
def ginger():
    parts = [((-.75, 0, .0), (.42, .33, .3), .2), ((-.2, 0, .1), (.5, .36, .34), -.1), ((.45, 0, .02), (.46, .34, .32), .25), ((.95, 0, .25), (.34, .27, .25), .7), ((-.35, -.05, .55), (.24, .24, .36), .15), ((.3, 0, -.42), (.24, .22, .33), -.3), ((-.95, 0, .38), (.2, .2, .3), -.5), ((.6, 0, .5), (.18, .18, .26), .3)]
    fuse([link(blob(*r, .15, 1.5, i), None, l, (0, -t, 0)) for i, (l, r, t) in enumerate(parts)], mat('#d3a05a', .6, .15, bump=.35, bscale=9), .035, 6)
    link(blob(.21, .04, .2), mat('#f3d98a', .5, .3), (1.24, -.05, .42), (0, 0, 1.0))
def lobedleaf(s=1, c1='#2c8a2e', c2='#74c23e'):
    V, C, F = [(0, 0, 0)], [srgb(c1)], []; n = 60
    for ring in (.5, 1):
        for i in range(n + 1):
            a = -2.6 + 5.2 * i / n; r = ring * (.62 + .3 * abs(math.cos(a * 1.8)) + .07 * abs(math.cos(a * 9))); V.append((math.sin(a) * r * .8 * s, (math.cos(a) * r + .45) * s, .1 * r * r * s)); C.append(mix(c1, c2, ring * .7))
    for i in range(n): F += [(0, 1 + i + 1, 1 + i), (1 + i, 2 + i, n + 3 + i, n + 2 + i)]
    return mesh(V, F, C)
def coriander():
    rnd = random.Random(2); L = [lobedleaf(.3, '#23802a', '#62b83a'), lobedleaf(.3, '#2f9632', '#8ad04c')]
    for l in L: l.materials.append(leafmat())
    m = mat('#7cb648', .45, .2)
    for i in range(20):
        a = rnd.uniform(0, TAU); sp = rnd.uniform(.05, .8); top = Vector((math.cos(a) * sp, math.sin(a) * sp * .7, rnd.uniform(.35, 1.0) - sp * .35))
        P = [(math.cos(a) * .12, math.sin(a) * .1, -1.2), (math.cos(a) * .08, math.sin(a) * .07, -.5), tuple(top)]
        link(sweep(P, lambda v: .034 * (1 - .4 * v), nu=8, nv=14), m)
        for k in range(6): solid(link(rnd.choice(L), None, top + Vector((rnd.gauss(0, .14), rnd.gauss(0, .12), rnd.gauss(0, .1))), (rnd.uniform(.5, 1.5), rnd.uniform(-.5, .5), rnd.uniform(-1.6, 1.6)), rnd.uniform(.8, 1.25)), .015)
    link(lathe([(.15, -.62), (.2, -.6), (.2, -.48), (.15, -.46)]), mat('#e2572b', .5, .1, .3))
def cucumber():
    P = [(-1.25, 0, -.15), (-.5, 0, .1), (.4, 0, .1), (1.2, 0, -.2)]
    link(sweep(P, lambda v: .36 * math.sin(math.pi * min(max(v, .01), .99)) ** .33, nu=60, nv=140, col=lambda u, v: mix('#1f6b24', '#5fae3c', max(0, math.sin(u * TAU * 7)) ** 6 * .6 + .1), shape=lambda a, v: 1 + .035 * max(0, math.sin(a * 10 + 9 * v) * math.sin(v * 80)) ** 3), mat(None, .28, .1, .5), (0, .3, .15), (0, -.35, 0))
    for x, y, r in ((.15, -.55, .1), (.72, -.42, -.25)):
        o = cyl(.42, .14, mat('#2c7a2c', .35, coat=.4), .03, loc=(x, y, -.18), rot=(1.25, 0, r)); V, C, F = [], [], []
        for j in range(25):
            for i in range(90):
                a = i / 90 * TAU; q = j / 24; s = (a / TAU * 9) % 1; seed = abs(s - .5) < .16 and .35 < q < .6; V.append((q * .39 * math.cos(a), q * .39 * math.sin(a), .073)); C.append(srgb('#f4f7c8') if seed else mix('#c5e28a', '#e6f3bd', 1 - abs(q - .4) * 1.6))
        for j in range(24):
            for i in range(90): F.append((j * 90 + i, j * 90 + (i + 1) % 90, (j + 1) * 90 + (i + 1) % 90, (j + 1) * 90 + i))
        f = link(mesh(V, F, C), mat(None, .25, .3, .5)); f.parent = o
def pepper1(a, b):
    link(lathe([(0, -.95), (.25, -1.02), (.58, -.85), (.75, -.25), (.86, .35), (.7, .7), (.35, .72), (0, .5)], rib=lambda t, v: 1 + .1 * abs(math.cos(t * 2)) - .05, nu=160, col=lambda u, v: mix(a, b, .3 + .5 * nz(u * 4, v * 2))), mat(None, .1, .12, 1))
    link(lathe([(0, .6), (.3, .62), (.34, .68), (.14, .74), (.1, .95), (.13, 1.18), (0, 1.18)], rib=lambda t, v: 1 + .1 * math.cos(t * 5)), mat('#4c9a2e', .4, .1, .3), rot=(0, .06, 0))
def pepper_red(): pepper1('#d5140f', '#ef3a18')
def pepper_yellow(): pepper1('#f6b80c', '#ffd93a')
def pepper_green(): pepper1('#2f8f2b', '#63b83c')
def citrus(a, b, flesh, flesh2, nip=.12):
    m = mat(a, .32, .2, .5, bump=.12, bscale=38)
    link(lathe([(0, -1.08), (.1, -1.04), (.3, -.86), (.72, -.45), (.84, 0), (.72, .45), (.3, .86), (.13, 1.02), (0, 1.05)] if nip else [(0, -.9), (.5, -.75), (.86, -.2), (.8, .35), (.4, .8), (0, .88)]), m, (-.25, .45, .15), (0, .9, .3))
    link(lathe([(0, -.86), (.36, -.74), (.68, -.42), (.8, 0)], nv=30), m, (.42, -.42, -.12), (1.25, 0, .3), .92)
    link(citrus_face(a, b, flesh, flesh2), mat(None, .2, .3, .7), (.42, -.42, -.12), (1.25, 0, .3), .8 * .92)
    solid(link(leaf(.75, .36, .2, .25, c1=GREEN[0], c2=GREEN[1]), leafmat(), (-.95, .42, .72), (.5, 0, .9)), .03)
def lemon(): citrus('#fbd21f', '#fff6cf', '#f8d83c', '#fff08a')
def lime(): citrus('#6db52c', '#f1f8cf', '#b9dc58', '#e3f3a0', 0)
def curry_leaves():
    m = leafmat()
    def sprig(loc, rot, s):
        P = [(0, 0, -1.2), (.05, 0, -.3), (.2, 0, .95)]; o = stem(P, .045, '#6f9a3a'); o.location = loc; o.rotation_euler = rot; o.scale = (s,) * 3
        for i in range(7):
            p = spline(P, .2 + i * .115); L = .72 - abs(i - 2.5) * .05
            for sd in (-1, 1): q = solid(link(leaf(L, .3, -.12, .15, c1='#1f7a2a', c2='#6cbb3e'), m, p, (math.pi / 2, sd * (1.05 - i * .07), 0)), .02); q.parent = o
        q = solid(link(leaf(.62, .28, -.1, .15, c1='#1f7a2a', c2='#6cbb3e'), m, spline(P, 1), (math.pi / 2, .1, 0)), .02); q.parent = o
    sprig((-.25, .3, .05), (0, -.45, 0), 1); sprig((.3, -.2, -.1), (0, .4, 0), .85)
def drumstick():
    for i, (y, r) in enumerate(((.3, .72), (.0, .55), (-.3, .86))): link(sweep([(0, 0, -1.7), (.1, 0, -.6), (.05, 0, .5), (-.12, 0, 1.7)], lambda v: .135 * math.sin(math.pi * min(max(v, .008), .992)) ** .35 * (1 + .1 * math.sin(v * 60)), nu=40, nv=150, col=lambda u, v: mix('#3f7d2b', '#8dbb55', max(0, math.cos(u * TAU * 5)) ** 2 * .8), shape=lambda a, v: 1 + .1 * math.cos(a * 5)), mat(None, .45, .1, .2), (0, y, 0), (0, r, 0))
def okra():
    for loc, r, s in (((-.35, .3, .1), .55, 1), ((.05, 0, 0), .75, .95), ((.4, -.3, -.1), .5, .9)):
        o = link(sweep([(0, 0, .75), (.02, 0, .2), (.06, 0, -.5), (.16, 0, -1.25)], lambda v: .3 * (1 - v ** 1.6) ** .9 * min(1, .75 + v * 3) + .006, nu=60, nv=80, col=lambda u, v: mix('#3f8f2c', '#93c94f', max(0, math.cos(u * TAU * 5)) ** 3), shape=lambda a, v: 1 + .09 * math.cos(a * 5)), mat(None, .45, .15, .2), loc, (0, r, 0), s)
        c = link(lathe([(0, .7), (.27, .72), (.3, .8), (.16, .92), (.08, 1.1), (.09, 1.28), (0, 1.28)]), mat('#5fa337', .5, .1)); c.parent = o
def chilli_c(a, b):
    for loc, r, s in (((-.15, .25, .1), .75, 1), ((.2, -.25, -.1), 1.05, .92)):
        o = link(sweep([(0, 0, .8), (.02, 0, .2), (.12, 0, -.5), (.42, 0, -1.2)], lambda v: .235 * (1 - v ** 2.2) ** .8 * min(1, .7 + v * 4) + .004, col=lambda u, v: mix(a, b, .4 + .5 * nz(u * 3, v * 4))), mat(None, .12, .15, 1), loc, (0, r, 0), s)
        c = link(lathe([(0, .74), (.22, .74), (.25, .82), (.1, .92), (.05, 1.15), (.06, 1.4), (0, 1.4)]), mat('#5a9a35', .5, .1)); c.parent = o
def chilli(): chilli_c('#3c9a26', '#7cc93c')
def spring_onion():
    for i in range(6):
        x = (i - 2.5) * .15; y = .1 * (i % 2)
        link(sweep([(x * .9, y, -1.35), (x * .8, y, -.5), (x * 1.3, y, .4), (x * 2.4, y - .1, 1.35)], lambda v: (.13 if v < .06 else .085) * (1 + .35 * max(0, .12 - abs(v - .06)) / .12), col=lambda u, v: mix('#fbfaf0', '#2f9134', (v - .28) * 3.2) if v > .04 else srgb('#efe6cf'), nu=20), mat(None, .3, .25, .4))
    link(lathe([(.3, -.35), (.36, -.33), (.36, -.12), (.3, -.1)], sq=(1.25, .6), hard=True), mat('#e2572b', .5, .1, .3), (0, .05, 0))
def toor(): dal(['#f0ab22', '#f7bf3d', '#e59a17'])
def urad(): dal(['#f7f0de', '#efe5cc', '#fffaf0'], .1, .085, .05)
def moong(): dal(['#f6d64a', '#fae06b', '#ecc531'], .105, .065, .04, 380)
def moong_green(): dal(['#5c8f2c', '#739f3c', '#4a7d24'], .085, .07, .065, 330, coat=.4)
def urad_black(): dal(['#2a2a30', '#38373c', '#1e1e24'], .09, .07, .065, 330, coat=.4)
def chana(): dal(['#eab030', '#f3c14b', '#dc9c1e'], .125, .115, .06, 230)
CH = lambda d, a, t: 1 + .1 * max(0, d.y) ** 3 - .06 * math.exp(-(d.x * 6) ** 2) * (d.z > 0)
def chickpeas(): dal(['#e9c78d', '#f0d3a0', '#ddb878'], .135, .135, .13, 150, fn=CH, h=.36)
def chickpeas_black(): dal(['#6b3d22', '#7d4a2b', '#58301a'], .125, .125, .12, 160, fn=CH, h=.36)
def rice_ponni(): sack('grain', ['#fbf5e6', '#f3ead4', '#fffdf5'], (.03, .075, .028), '#2f8f4a')
def rice_idli(): sack('grain', ['#fffdf6', '#f4eedd'], (.045, .062, .04), '#d8432b')
def rice_basmati(): sack('grain', ['#fff9ea', '#f5ecd2', '#fffdf5'], (.022, .115, .022), '#c9971c')
def atta(): sack('powder', ['#ecd2a4'], band='#d2691e')
def rava(): powder('#f3dfae', 'clay', '#fff1cc')
def rice_flour(): powder('#fbfaf5', 'clay')
def poha(): dal(['#f7f1e3', '#efe6d1', '#fffdf5'], .13, .085, .016, 330, 'clay')
def oats(): dal(['#e3c492', '#d8b57c', '#eed4a8'], .125, .1, .02, 330, 'blue')
def mustard(): dal(['#3b2418', '#54331f', '#2a1810'], .05, .05, .05, 700, 'steel', coat=.5)
def cumin(): dal(['#8d6a3a', '#a37e49', '#755429'], .024, .1, .024, 620, 'steel')
def pepper_black(): dal(['#2b2522', '#3c332e', '#1e1a18'], .068, .068, .068, 480, 'steel', fn=lambda d, a, t: 1 + .14 * nz(d.x * 6, d.y * 6, d.z * 6))
def fenugreek(): dal(['#c98e2c', '#d9a040', '#b57b20'], .05, .066, .045, 620, 'steel')
def turmeric(): powder('#f2a208')
def chilli_powder(): powder('#c9240f')
def coriander_powder(): powder('#a88347')
def sambar(): powder('#c8641a')
def rasam(): powder('#a5481c')
def garam(): powder('#6e4122')
def hing(): powder('#e8cf8a')
def oil_sesame(): bottle('#d07a10', '#7a2f12', '#fff3da', r=.44); emblem('drop', .45, -.48, size=.3); link(lathe([(0, -.5), (.32, -.42), (.42, -.1), (.2, .3), (0, .62)], sq=(1, .12)), mat('#c86a0a', .3), (0, -.47, -.48), scale=.3)
def oil_sunflower(): bottle('#f7bd17', '#2f8f3a', '#ffffff', r=.44); emblem('sun', .45, -.48, size=.26)
def ghee(): jar('#f6c23a', '#c8962e', '#fff4d8'); link(lathe([(0, -.5), (.32, -.42), (.42, -.1), (.2, .3), (0, .62)], sq=(1, .12)), mat('#eba51d', .3, 0, .4), (0, -.775, -.28), scale=.42)
def pickle(): jar('#c9510f', '#b3261a', '#fff0d2', ['#7f9a22', '#e08a12', '#8c1a0d']); link(blob(.24, .03, .17), mat('#e7a418', .35), (0, -.775, -.27), (0, .4, 0)); solid(link(leaf(.22, .1, .0, .1), leafmat(), (.1, -.79, -.13), (1.5, .8, 0)), .015)
def tamarind():
    for loc, r, s in (((-.2, .3, .15), .5, 1), ((.1, -.05, -.05), -.35, .95), ((.2, -.45, -.3), .15, .8)): link(sweep([(-1.1, 0, .25), (-.45, 0, -.1), (.35, 0, -.12), (1.1, 0, .3)], lambda v: .24 * math.sin(math.pi * min(max(v, .02), .98)) ** .4 * (.86 + .16 * abs(math.sin(v * 13))), col=lambda u, v: mix('#8a5226', '#5a3114', .5 + .8 * nz(u * 5, v * 12))), mat(None, .6, .05, .1, bump=.3, bscale=14), loc, (0, r, 0), s)
def jaggery():
    m = mat('#c17a1f', .42, .35, .2, bump=.45, bscale=7)
    for loc, s, r in (((-.35, .35, 0), 1, .2), ((.55, -.25, -.12), .82, .8)): link(lathe([(0, -.55), (.66, -.55), (.7, -.48), (.52, .4), (.46, .48), (0, .5)], rib=lambda a, v: 1 + .03 * nz(math.cos(a) * 3, math.sin(a) * 3, v * 4)), m, loc, (0, 0, r), s)
    for x, y in ((-.35, -.65), (-.05, -.8)): box(.26, .24, .22, .05, m=m, loc=(x, y, -.44), rot=(.1, .1, x * 3))
def appalam():
    for i in range(5):
        def f(u, v, i=i): a = u * TAU; r = v * 1.05; return (r * math.cos(a), r * math.sin(a), .03 * nz(math.cos(a) * 2 * v + i, math.sin(a) * 2 * v) * 4 * v + .05 * v ** 4 * math.sin(a * 6 + i))
        def col(u, v, i=i): a = u * TAU; q = nz(math.cos(a) * v * 17 + i, math.sin(a) * v * 17); return mix('#f3d28f', '#d99b3e', .3 + .8 * nz(math.cos(a) * v * 4, math.sin(a) * v * 4, i)) if q < .42 else srgb('#5a3517')
        solid(link(grid(f, 110, 46, col), mat(None, .5, .2, .1), (.05 * i - .1, .04 * (i % 2), i * .13 - .3), (.14 if i == 4 else .03, .05 * (i % 3 - 1), i)), .045)
def coconut():
    m = mat('#6a3f1f', .85, bump=.9, bscale=11)
    link(blob(.85, .85, .8, .06, 3), m, (-.35, .5, .1))
    link(lathe([(0, -.8), (.4, -.7), (.75, -.35), (.86, .05), (.84, .1), (.8, .1), (.8, .05)], nv=60), m, (.4, -.4, -.1), (.75, .1, .2))
    link(lathe([(.81, .06), (.79, .12), (.66, .1), (.55, -.25), (.3, -.45), (0, -.52)], nv=60), mat('#fdfcf7', .3, .3, .3), (.4, -.4, -.1), (.75, .1, .2))
def idli():
    link(lathe([(0, -.5), (.6, -.5), (.65, -.46), (1.15, -.34), (1.2, -.28), (1.12, -.28), (.7, -.4), (0, -.42)]), mat('#c9ced6', .2, metal=1))
    m = mat('#fdfaf2', .6, .4, bump=.12, bscale=30)
    for l in ((-.42, .3, -.14), (.44, .28, -.14), (.0, -.36, -.14), (.02, .1, .2)): link(blob(.52, .52, .24, .03, 2, col=None, fn=lambda d, a, t: 1), m, l)
    for i in range(3): solid(link(leaf(.36, .16, .1, .2, c1=GREEN[0], c2=GREEN[1]), leafmat(), (.02, .08, .43), (.2, 0, i * 2.1 + .5)), .02)
def milk(): rz(milk0, .5)
def milk0():
    m = mat('#fbfbfb', .3, .2, .4); b = mat('#2f73d8', .35, .1, .5)
    box(1.0, 1.0, 1.35, .05, m=m, loc=(0, 0, -.35)); box(1.012, 1.012, .5, .04, m=b, loc=(0, 0, -.72))
    V = [(-.5, -.5, .33), (.5, -.5, .33), (.5, .5, .33), (-.5, .5, .33), (-.5, 0, .85), (.5, 0, .85)]
    bev(link(mesh(V, [(0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4), (3, 2, 1, 0)], smooth=False), m), .03); box(1.0, .1, .26, .03, m=m, loc=(0, 0, .93))
    cyl(.17, .16, b, .03, loc=(0, -.29, .66), rot=(.8, 0, 0)); link(lathe([(0, -.5), (.32, -.42), (.42, -.1), (.2, .3), (0, .62)], sq=(1, .12)), b, (0, -.51, -.12), scale=.4)
def cup(band, content, swirl=True, s=1):
    link(lathe([(0, -.8), (.52, -.8), (.58, -.74), (.8, .32), (.88, .36), (.88, .42), (.78, .42), (.74, .3), (0, .3)], hard=True), mat('#fbfaf7', .35, .2, .3)); link(lathe([(.63, -.55), (.656, -.54), (.775, .06), (.745, .07)], hard=True), mat(band, .4, .1, .4))
    m = mat(content, .3, .5, .4)
    if swirl: link(grid(lambda u, v: ((v * .76) * math.cos(u * TAU), (v * .76) * math.sin(u * TAU), .36 + .34 * (1 - v) ** 1.5 + .05 * math.sin(v * 16 + u * TAU) * (1 - v) ** .5 * v ** .4), 90, 60), m)
def yogurt(): cup('#36a3d9', '#ffffff'); link(blob(.2, .2, .18), mat('#3558c8', .4, .1, .3), (.35, -.35, .5)); link(blob(.18, .18, .17), mat('#3558c8', .4, .1, .3), (.52, -.08, .5))
def cream(): cup('#e88aa0', '#fff6e2')
def eggs():
    P = [(0, -.72), (.4, -.62), (.6, -.2), (.54, .25), (.3, .66), (0, .82)]
    for c, l, r in (('#d99a66', (-.55, .25, 0), (0, -.15, 0)), ('#f4e3cf', (.5, .35, .02), (0, .15, 0)), ('#c98352', (.02, -.45, -.08), (.12, .05, 0))): link(lathe(P), mat(c, .42, .25, .12, bump=.04, bscale=60), l, r)
def butter():
    link(lathe([(0, -.42), (1.2, -.42), (1.3, -.36), (1.32, -.3), (1.2, -.33), (0, -.34)], sq=(1, .72)), mat('#eef2f8', .2, .1, .6))
    m = mat('#fbd64e', .35, .5, .25); box(1.25, .72, .6, .06, m=m, loc=(.2, 0, -.03)); box(.16, .72, .6, .05, m=m, loc=(-.62, 0, -.05), rot=(0, -.28, 0)); box(.16, .72, .6, .05, m=m, loc=(-.86, -.02, -.18), rot=(0, -.95, 0))
def cheese_c(c, holes):
    V = [(-1, -.55, -.5), (1.0, -.7, -.5), (.75, .75, -.5), (-1, -.55, .4), (1.0, -.7, .4), (.75, .75, .4)]
    o = bev(link(mesh(V, [(2, 1, 0), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], smooth=True), mat(c, .38, .45, .2)), .07)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    for i, (x, y, z, r) in enumerate(holes):
        hb = blob(r, r, r, nu=32, nv=20); bm = bmesh.new(); bm.from_mesh(hb); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.002); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(hb); bm.free(); h = link(hb, mat(c, .5, .3), (x, y, z)); h.hide_render = True; b = o.modifiers.new('h', 'BOOLEAN'); b.object = h; b.operation = 'DIFFERENCE'
def cheese(): rz(lambda: cheese_c('#fbc62e', [(-.3, -.62, .08, .19), (.35, -.68, -.2, .24), (.7, -.7, .18, .13), (.05, -.64, -.3, .1), (.3, -.1, .42, .2), (-.25, -.25, .43, .13), (.62, .25, .42, .15)]), -.12)
def cheese_white(): link(blob(.62, .6, .52), mat('#fffdf6', .3, .5, .5), (-.4, .15, 0)); link(blob(.5, .48, .42), mat('#fffdf6', .3, .5, .5), (.55, -.25, -.1)); [solid(link(leaf(.55, .3, .2, .25, c1=GREEN[0], c2=GREEN[1]), leafmat(), (-.1, -.2, .42), (.3, 0, r)), .025) for r in (-.8, .8)]
def loaf(crust, crumb, L=1.5):
    P = [(-.6, -.55), (.6, -.55), (.62, .0), (.74, .25), (.66, .56), (.3, .7), (-.3, .7), (-.66, .56), (-.74, .25), (-.62, 0)]
    n = 80; ring = [spline(P + [P[0]], i / n) for i in range(n)]
    def slab(l, y, rot=0, face=True):
        V = [(x, y0, z) for y0 in (-l / 2, l / 2) for x, z in ring]; F = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
        o = bev(link(mesh(V, F, smooth=True), mat(crust, .55, .2, .1, bump=.15, bscale=9), (0, y, 0), (rot, 0, 0)), .05)
        c = link(mesh([(x * .9, -l / 2 - .012, z * .9 + .007) for x, z in ring] + [(0, -l / 2 - .012, .05)], [(i, (i + 1) % n, n) for i in range(n)], smooth=False), mat(crumb, .8, .3, bump=.5, bscale=18)); c.parent = o
    slab(1.35, .45); slab(.17, -.42, .12); slab(.17, -.72, .3)
def rz(fn, a): group(fn, (0, 0, 0), (0, 0, a), 1)
def bread(): rz(lambda: loaf('#b9691f', '#f6e2b5'), -.65)
def bread_dark(): rz(lambda: loaf('#6a3c19', '#a87443'), -.65)
def salt():
    link(lathe([(0, -.95), (.55, -.95), (.6, -.88), (.42, .35), (.42, .45), (0, .45)]), mat('#eaf4fb', .12, .3, .9)); link(lathe([(.565, -.7), (.59, -.69), (.515, -.1), (.49, -.09)], hard=True), mat('#2f73d8', .4, .1, .4))
    link(lathe([(0, .42), (.47, .42), (.49, .48), (.47, .68), (.36, .86), (0, .93)]), mat('#cfd4dc', .2, metal=1))
    d = mat('#333842', .8)
    for i in range(7): a = i / 6 * TAU; r = 0 if i == 6 else .2; link(blob(.035, .035, .02), d, (r * math.cos(a), r * math.sin(a), .925 - r * .2))
def sugar(brown=False):
    m = mat('#b97a3a' if brown else '#ffffff', .55, .4, bump=.5, bscale=45)
    for l, r in (((-.42, .2, -.3), .2), ((.42, .25, -.3), -.15), ((0, -.5, -.3), .5), ((.02, .05, .38), .35)): box(.7, .7, .66, .07, m=m, loc=l, rot=(0, 0, r))
def sugar_brown(): sugar(True)
def flour(): rz(flour0, .42)
def flour0():
    p = mat('#f7efe0', .7, .1, bump=.08, bscale=8); box(1.2, .75, 1.7, .08, m=p, loc=(0, 0, -.2), taper=.97); box(1.15, .5, .3, .08, m=p, loc=(0, 0, .74), taper=.75); box(1.215, .765, .42, .05, m=mat('#d8432b', .6, .05), loc=(0, 0, -.76)); emblem('wheat', .375, .12, size=.36)
def pasta():
    m = mat('#f2c14d', .5, .35, .1); rnd = random.Random(5)
    def penne(loc, rot, s=1):
        n = 40; V, F = [], []
        for r in (.2, .135):
            for e in (-1, 1): V += [(r * (1 + .05 * math.cos(i * 10 / n * TAU) * (r > .15)) * math.cos(i / n * TAU), r * math.sin(i / n * TAU), e * .5 + .9 * r * math.cos(i / n * TAU)) for i in range(n)]
        for i in range(n): k = (i + 1) % n; F += [(i, k, n + k, n + i), (2 * n + k, 2 * n + i, 3 * n + i, 3 * n + k), (k, i, 2 * n + i, 2 * n + k), (n + i, n + k, 3 * n + k, 3 * n + i)]
        link(mesh(V, F), m, loc, rot, s)
    for l, r in (((-.6, .3, -.3), (1.57, 0, .5)), ((.0, .4, -.3), (1.57, 0, 1.4)), ((.6, .3, -.3), (1.57, 0, -.3)), ((-.4, -.3, -.3), (1.57, 0, 1.9)), ((.35, -.35, -.3), (1.57, 0, .9)), ((-.2, .1, .08), (1.4, .1, .2)), ((.35, .1, .08), (1.5, 0, 2.2)), ((.05, 0, .42), (1.35, 0, 1.2))): penne(l, r)
def spaghetti():
    m = mat('#f0bf4a', .5, .3, .1); rnd = random.Random(1); me = sweep([(0, 0, -1.3), (0, 0, 0), (0, 0, 1.3)], lambda v: .038, nu=10, nv=4)
    def b():
        for i in range(90): r = .36 * math.sqrt(i / 90); a = i * 2.4; link(me, m, (r * math.cos(a), r * math.sin(a), rnd.uniform(-.06, .06)), (rnd.gauss(0, .02), rnd.gauss(0, .02) , 0))
        link(lathe([(.385, -.16), (.42, -.15), (.42, .15), (.385, .16)], hard=True), mat('#d8432b', .5, .1, .3))
    group(b, (0, 0, 0), (0, .75, 0), 1)
def passata(): bottle('#d3200f', '#f4f1ea', '#fff3e0', r=.46, neck=.22); emblem('tomato', .47, -.48, size=.36)
def coffee():
    def bean(loc, rot, s=1): link(blob(.42, .3, .26, col=None, fn=lambda d, a, t: 1 - .28 * math.exp(-((d.y + .05 * math.sin(d.x * 4)) * 9) ** 2) * (d.z > 0) * (abs(d.x) < .97)), mat('#6a3516', .3, .1, .45), loc, rot, s)
    for l, r in (((-.62, .3, -.2), (.4, .1, .4)), ((.1, .5, -.2), (.5, 0, 1.4)), ((.7, .25, -.2), (.5, .1, -.5)), ((-.3, -.3, -.15), (.7, 0, -.3)), ((.4, -.35, -.18), (.6, 0, .7)), ((-.1, .15, .2), (.7, .1, .3)), ((.45, .15, .16), (.7, -.2, 1.9))): bean(l, r)
def teacup(liquid, leafc=True):
    m = mat('#f6f3ee', .2, .2, .7); link(lathe([(0, -.62), (.5, -.62), (1.05, -.5), (1.12, -.44), (1.0, -.46), (.5, -.54), (0, -.54)]), m)
    link(lathe([(0, -.55), (.32, -.55), (.38, -.48), (.68, -.1), (.78, .38), (.74, .4), (.68, .34), (.6, .2), (0, .2)]), m); link(lathe([(0, .27), (.4, .27), (.69, .27)], nv=20), mat(liquid, .06, .2, 1))
    link(sweep([(.7, 0, .22), (1.05, 0, .25), (1.08, 0, -.12), (.6, 0, -.25)], lambda v: .065, nu=20), m)
    if leafc: [solid(link(leaf(.42, .2, .1, .2, c1=GREEN[0], c2=GREEN[1]), leafmat(), (-.1, -.05, .3), (.1, 0, r)), .02) for r in (-.5, .7)]
def tea(): rz(lambda: teacup('#b5521a'), .5)
def tea_green(): rz(lambda: teacup('#a9b93a'), .5)
def roll(h, r, c='#fbfaf8'):
    m = mat(c, .85, .3, bump=.12, bscale=30); link(lathe([(.24, -h), (r - .04, -h), (r, -h + .04), (r, h - .04), (r - .04, h), (.24, h), (.24, -h)], hard=True), m); link(lathe([(.245, -h + .01), (.2, -h + .01), (.2, h - .01), (.245, h - .01)], hard=True), mat('#b08a5c', .8))
    n = 24; V = [(-r - .012 * 0 + 0, 0, 0)]; V = []; H = 1.0
    for j in range(n + 1):
        t = j / n
        for z in (-h + .02, h - .02): V.append((-r * .98 - .03 + .1 * t * t, -t * H - .0, z))
    solid(link(mesh(V, [(2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2) for j in range(n)]), m), .025)
def toilet_paper(): group(lambda: roll(.62, .85), (0, 0, 0), (1.57, 0, .45), 1)
def kitchen_roll(): m = mat('#fbfaf8', .85, .3, bump=.25, bscale=16); link(lathe([(.18, -1.1), (.52, -1.1), (.56, -1.06), (.56, 1.06), (.52, 1.1), (.18, 1.1), (.18, -1.1)], hard=True), m); link(lathe([(.565, -.98), (.572, -.97), (.572, -.82), (.565, -.81)], hard=True), mat('#36a3d9', .7)); link(lathe([(.565, .81), (.572, .82), (.572, .97), (.565, .98)], hard=True), mat('#36a3d9', .7)); link(lathe([(.185, .5), (.13, .5), (.13, 1.09), (.185, 1.09)], hard=True), mat('#b08a5c', .8)); box(.5, .03, 2.1, .01, m=m, loc=(.4, -.5, 0), rot=(0, 0, .25))
def dish_soap(): link(lathe([(0, -1), (.44, -1), (.5, -.9), (.5, -.3), (.4, 0), (.46, .3), (.34, .58), (.17, .68), (0, .68)], sq=(1, .66)), mat('#42b649', .1, .35, 1)); cyl(.2, .2, mat('#ffffff', .35, coat=.4), .03, loc=(0, 0, .76)); link(lathe([(.09, .84), (.08, .98), (.11, 1.02), (.1, 1.12), (0, 1.13)]), mat('#ffffff', .35, coat=.4)); link(blob(.33, .03, .3), mat('#ffffff', .4), (0, -.325, -.6)); link(blob(.16, .03, .11), mat('#fbd21f', .4), (0, -.355, -.6), (0, .4, 0))
def detergent_c(a, cap, lab):
    m = mat(a, .25, .15, .6)
    box(1.35, .7, 1.45, .17, 8, m=m, loc=(0, 0, -.35)); box(.72, .6, .75, .14, 8, m=m, loc=(-.27, 0, .45)); link(sweep([(.0, 0, .68), (.42, 0, .66), (.6, 0, .4), (.58, 0, .1)], lambda v: .13, nu=24), m); cyl(.29, .36, mat(cap, .3, coat=.4), .05, loc=(-.27, 0, .98))
    box(.98, .04, .78, .015, m=mat('#ffffff', .45), loc=(0, -.35, -.42)); link(blob(.27, .03, .27), mat(lab, .35, coat=.4), (0, -.38, -.42)); link(blob(.1, .03, .1), mat('#ffffff', .35), (-.07, -.41, -.34))
def detergent(): rz(det1, -.3)
def detergent_color(): rz(det2, -.3)
def det1(): detergent_c('#2f6fe0', '#ff6a1a', '#ff6a1a')
def det2(): detergent_c('#b03bd0', '#ffd21a', '#ffb01a')
def bin_bag():
    m = mat('#2f333b', .28, 0, .6)
    link(lathe([(0, -.9), (.6, -.9), (.88, -.65), (.95, -.15), (.72, .3), (.3, .58), (.17, .7), (.3, .92), (.44, 1.1), (.3, 1.08), (0, .8)], rib=lambda a, v: 1 + (.03 + .1 * max(0, v - .35)) * math.sin(a * 9 + 3 * nz(math.cos(a), math.sin(a), v * 3)) + .05 * nz(math.cos(a) * 2, math.sin(a) * 2, v * 4), nu=180), m); link(lathe([(.16, .62), (.24, .64), (.24, .74), (.16, .76)]), mat('#ff4a1c', .4, .1, .4))
def toothpaste():
    def b():
        def f(u, v):
            a = u * TAU; z = -.95 + 1.6 * v; k = v ** .8; x = math.cos(a) * (.52 * (1 - k) + .34 * k); y = math.sin(a) * (.02 * (1 - k) + .34 * k); return (x, y, z)
        link(grid(f, 60, 40, lambda u, v: srgb('#ffffff') if v < .28 or v > .75 else (srgb('#e3262e') if v < .5 else srgb('#1f9ad6'))), mat(None, .25, .1, .6)); box(1.08, .07, .16, .02, m=mat('#ffffff', .4), loc=(0, 0, -.98)); link(lathe([(.33, .64), (.2, .74), (.2, .78), (0, .78)]), mat('#ffffff', .3)); link(lathe([(0, .76), (.24, .76), (.26, .8), (.22, 1.12), (0, 1.13)], rib=lambda a, v: 1 + .03 * math.sin(a * 20)), mat('#1f9ad6', .35, coat=.4))
    group(b, (0, 0, 0), (.25, .8, .25), 1)
def shampoo(): link(lathe([(0, -1), (.46, -1), (.52, -.92), (.54, -.2), (.48, .4), (.32, .62), (0, .64)], sq=(1, .62)), mat('#8a4fd8', .2, .2, .8)); link(lathe([(0, .6), (.33, .6), (.36, .64), (.34, .98), (.3, 1.04), (0, 1.05)], sq=(1, .66), hard=True), mat('#f4efe9', .3, coat=.4)); link(blob(.3, .03, .42), mat('#f4efe9', .45), (0, -.33, -.36)); link(lathe([(0, -.5), (.32, -.42), (.42, -.1), (.2, .3), (0, .62)], sq=(1, .12)), mat('#8a4fd8', .35), (0, -.365, -.4), scale=.38)
def hand_soap():
    w = mat('#ffffff', .3, coat=.4); link(lathe([(0, -.95), (.5, -.95), (.58, -.86), (.6, -.2), (.5, .12), (.22, .26), (0, .26)]), mat('#ff8fa6', .12, .35, 1)); cyl(.24, .2, w, .03, loc=(0, 0, .34)); cyl(.07, .34, w, .01, loc=(0, 0, .56)); link(sweep([(.16, 0, .78), (-.1, 0, .8), (-.42, 0, .78), (-.56, 0, .64)], lambda v: .1 * (1 - .4 * v), nu=20), w); link(blob(.3, .03, .3), w, (0, -.6, -.4)); link(lathe([(0, -.5), (.32, -.42), (.42, -.1), (.2, .3), (0, .62)], sq=(1, .12)), mat('#ff5f80', .35), (0, -.635, -.43), scale=.36)
def orange(): citrus('#f58a12', '#fff1d6', '#f7941d', '#ffbe55', 0)
def grapes():
    m = mat('#6b2f8f', .18, .3, .7); m2 = mat('#7d3da3', .18, .3, .7); rnd = random.Random(2)
    for r in range(7):
        n = [5, 6, 6, 5, 4, 3, 1][r]; R = [.5, .58, .54, .42, .3, .18, 0][r]
        for i in range(n): a = i / n * TAU + r * .6; link(blob(.27, .27, .29), rnd.choice([m, m2]), (R * math.cos(a), R * math.sin(a), .55 - r * .3 + rnd.uniform(-.04, .04)))
    stem([(0, 0, .6), (.03, 0, 1.0), (.15, 0, 1.25)], .05, '#7a5a2a'); solid(link(lobedleaf(.55), leafmat(), (.05, -.1, .95), (.5, 0, -.9)), .03)
def strawberry():
    o = link(lathe([(0, -1.0), (.2, -.93), (.6, -.45), (.84, .15), (.7, .55), (.3, .66), (0, .62)], nu=120, col=lambda u, v: mix('#d3120f', '#f03a26', v * .6)), mat(None, .14, .25, .8)); m = mat('#f6d66a', .4, .1)
    P = [(0, -1.0), (.2, -.93), (.6, -.45), (.84, .15), (.7, .55), (.3, .66), (0, .62)]
    for j in range(8):
        r, z = spline(P, .2 + j * .08); n = max(4, int(r * 15))
        for i in range(n): a = (i + .5 * (j % 2)) / n * TAU; link(blob(.03, .022, .05, nu=10, nv=8), m, (r * math.cos(a), r * math.sin(a), z), (0, 0, a + 1.57))
    calyx(.58, 8, .72, .24, curl=.15, stemh=.35, r=.05)
def mango(): link(blob(1.0, .72, .82, .06, 1.2, 3, col=lambda u, v: mix('#f7b71c', '#e2472a', 1.1 * nz(u * 2.2, v * 2.2, 5) + .8 * (.45 - v)), fn=lambda d, a, t: 1 + .1 * d.x * d.z), mat(None, .25, .25, .5), rot=(0, -.5, 0)); stem([(.62, 0, .62), (.7, 0, .8), (.8, 0, .95)], .05, '#6a4220', taper=1.2); solid(link(leaf(.9, .34, .1, .2, c1=GREEN[0], c2=GREEN[1]), leafmat(), (.7, 0, .82), (.35, 0, .9)), .03)
def brinjal():
    def b(): link(lathe([(0, -1.1), (.35, -1.05), (.68, -.6), (.62, 0), (.42, .5), (.3, .75), (0, .78)]), mat('#43205f', .1, .05, 1)); calyx(.68, 6, .5, .26, curl=-.75, stemh=.45, r=.08)
    group(b, (0, 0, 0), (0, .55, 0), 1)
def spinach():
    for i, (x, r, s) in enumerate(((-.55, -.65, .95), (.55, .65, .95), (-.28, -.32, 1.1), (.28, .32, 1.1), (0, 0, 1.2))): solid(link(leaf(1.5, .95, -.08, .12, .8, c1='#1f7a2a', c2='#5fb53a'), leafmat(), (x * .25, -.1 * i, -.4), (1.45, 0, 0) if not r else (1.45, r, 0), s), .03); stem([(x * .1, -.1 * i, -1.1), (x * .25, -.1 * i, -.35)], .06, '#a9d07a')
    link(lathe([(.14, -.86), (.24, -.84), (.24, -.72), (.14, -.7)], sq=(1, 1)), mat('#e2572b', .5, .1, .3), (0, -.2, 0))
def mushroom():
    def one(l, r, s): 
        def b(): link(lathe([(0, -.75), (.26, -.75), (.3, -.6), (.24, -.2), (.3, .1), (0, .1)]), mat('#f1e6d3', .6, .3)); link(lathe([(0, .02), (.6, .0), (.84, .08), (.8, .4), (.5, .72), (0, .82)]), mat('#e8d3b4', .5, .3, .15))
        group(b, l, r, s)
    one((-.25, .2, 0), (.1, -.15, 0), 1); one((.62, -.35, -.25), (.15, .3, 0), .65)
def honey(): jar('#eb9a13', '#f2c230', '#fff4d8'); [cyl(.13, .04, mat('#e08a0c', .35, coat=.4), .015, 6, loc=(x, -.775, z), rot=(1.57, 0, 0)) for x, z in ((0, -.14), (-.12, -.36), (.12, -.36))]
def paneer():
    m = mat('#fdf9ee', .6, .4, bump=.2, bscale=12)
    for l, r in (((-.4, .2, -.3), .2), ((.42, .22, -.3), -.2), ((0, -.5, -.3), .45), ((.02, .05, .3), .3)): box(.72, .72, .55, .05, m=m, loc=l, rot=(0, 0, r))
    [solid(link(leaf(.45, .22, .15, .2, c1=GREEN[0], c2=GREEN[1]), leafmat(), (.02, .05, .6), (.2, 0, r)), .02) for r in (.6, 2.6)]
def water(): bottle('#8fd0f2', '#2f73d8', '#ffffff', r=.44); emblem('drop', .45, -.48, size=.3); link(lathe([(0, -.5), (.32, -.42), (.42, -.1), (.2, .3), (0, .62)], sq=(1, .12)), mat('#2f73d8', .3), (0, -.47, -.48), scale=.3)
def juice(): bottle('#ff9a1f', '#2f8f3a', '#ffffff', r=.46, neck=.22); link(citrus_face('#f58a12', '#fff1d6', '#f7941d', '#ffbe55'), mat(None, .3), (0, -.485, -.48), (1.57, 0, 0), .24)
def chocolate():
    def b():
        m = mat('#5a2d16', .28, .1, .4); box(1.1, 1.6, .16, .03, m=m); [box(.31, .34, .12, .05, m=m, loc=(x, y, .11), taper=.8) for x in (-.35, 0, .35) for y in (.2, .58)]; box(1.16, 1.0, .22, .03, m=mat('#d8a02b', .3, metal=.8), loc=(0, -.42, 0)); box(1.18, .8, .24, .03, m=mat('#c0231c', .4, coat=.4), loc=(0, -.5, 0))
    group(b, (0, 0, 0), (.75, .25, .5), 1)
def biscuits():
    m = mat('#dca04e', .65, .15, bump=.2, bscale=12); d = mat('#a86c2a', .8)
    for i in range(4):
        def b(): cyl(.8, .2, m, .06); [link(blob(.045, .045, .03), d, (r * math.cos(a), r * math.sin(a), .1)) for r, n in ((.55, 9), (.28, 5)) for a in [k / n * TAU for k in range(n)]]
        group(b, (.06 * (i % 2), 0, -.35 + i * .21) if i < 3 else (.62, -.62, -.05), (0, 0, i) if i < 3 else (1.05, .25, .3), 1 if i < 3 else .92)
def bag():  # anything without its own picture
    p = mat('#c99a63', .8, .05, bump=.1, bscale=8); link(lathe([(0, -.95), (.62, -.95), (.68, -.9), (.74, .22), (.70, .22), (.62, -.7), (0, -.7)], hard=True, sq=(1, .72)), p)
    group(tomato1, (.32, -.1, .38), (0, .2, 0), .36); group(lambda: link(sweep([(0, 0, -1), (.02, 0, 0), (.08, 0, 1)], lambda v: .2 * math.sin(math.pi * min(max(v, .03), .97)) ** .4, col=lambda u, v: mix('#d08a3a', '#f0c98a', max(0, math.sin(v * 34)) ** 4)), mat(None, .6, .2)), (-.32, .12, .5), (0, -.25, 0), .85)
    rnd = random.Random(3); me = leaf(.6, .32, .2, .3, c1=GREEN[0], c2=GREEN[1])
    for i in range(6): solid(link(me, leafmat(), (rnd.uniform(-.15, .15), rnd.uniform(-.1, .2), .3), (rnd.uniform(.9, 1.4), 0, i * 1.05)), .025)

# ---------- frame and render ----------
SKIP = {'reset', 'link', 'mesh', 'grid', 'spline', 'lathe', 'sweep', 'blob', 'box', 'bev', 'cyl', 'leaf', 'solid', 'fuse', 'mix', 'nz', 'leafmat', 'stem', 'bowl', 'mound', 'grains', 'grain', 'dal', 'powder', 'sack', 'bottle', 'jar', 'emblem', 'calyx', 'citrus_face',
        'one_onion', 'tomato1', 'group', 'potato1', 'apple1', 'garlic1', 'lobedleaf', 'pepper1', 'citrus', 'chilli_c', 'CH', 'cup', 'cheese_c', 'loaf', 'rz', 'teacup', 'roll', 'milk0', 'flour0', 'det1', 'det2', 'detergent_c', 'srgb', 'mat', 'frame', 'render'}
def frame(elev=.42, az=.0):
    s = bpy.context.scene; cam = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', cam); s.collection.objects.link(o); s.camera = o; cam.type = 'ORTHO'
    d = Vector((math.sin(az) * math.cos(elev), -math.cos(az) * math.cos(elev), math.sin(elev))); rot = d.to_track_quat('Z', 'Y'); right, up = rot @ Vector((1, 0, 0)), rot @ Vector((0, 1, 0))
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); X, Y = [], []
    for ob in s.objects:
        if ob.type != 'MESH' or ob.hide_render: continue
        e = ob.evaluated_get(dg); me = e.data; n = len(me.vertices); co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co); M = np.array(e.matrix_world); P = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        X += [P @ np.array(right)]; Y += [P @ np.array(up)]
    X, Y = np.concatenate(X), np.concatenate(Y); cx, cy = (X.min() + X.max()) / 2, (Y.min() + Y.max()) / 2
    cam.ortho_scale = max(np.ptp(X), np.ptp(Y)) * 1.04; o.rotation_euler = rot.to_euler(); o.location = right * float(cx) + up * float(cy) + d * 12
def render(name):
    reset(); globals()[name](); frame(); bpy.context.scene.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True)
names = ONLY or [k for k, v in list(globals().items()) if callable(v) and getattr(v, '__module__', '') == '__main__' and k not in SKIP]
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for n in names:
        try: render(n)
        except Exception as e: print('FAILED', n, repr(e), file=sys.stderr)
