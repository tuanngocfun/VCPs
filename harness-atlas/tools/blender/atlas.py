"""Make original cutaways for Harness Atlas using Blender's Python module."""

import argparse
import math
import subprocess
import tempfile
from math import cos, pi, sin, tau
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler, Vector
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
VISUALS = ("harness", "braid", "thermal", "closure", "impact", "emi")
SCENE_WIDTH = 6.4


def attach(name, data=None, parent=None):
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def material(name, hex_color, metal=0, rough=0.42, bump=0):
    rgb = [int(hex_color[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    linear = [c / 12.92 if c < 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = mat.node_tree.nodes.get("Principled BSDF")
    mat.diffuse_color = (*linear, 1)
    node.inputs["Base Color"].default_value = (*linear, 1)
    node.inputs["Roughness"].default_value = rough
    node.inputs["Metallic"].default_value = metal
    if bump:
        tree = mat.node_tree
        coords = tree.nodes.new("ShaderNodeTexCoord")
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 160
        noise.inputs["Detail"].default_value = 2
        normal = tree.nodes.new("ShaderNodeBump")
        normal.inputs["Distance"].default_value = 0.004
        normal.inputs["Strength"].default_value = bump
        tree.links.new(coords.outputs["Object"], noise.inputs["Vector"])
        tree.links.new(noise.outputs["Fac"], normal.inputs["Height"])
        tree.links.new(normal.outputs["Normal"], node.inputs["Normal"])
    return mat


def surface(name, mat, parent, x, y, z, *, caps=False):
    """Sweep one or several closed profiles along X, with optional flat caps."""
    positions = np.stack(np.broadcast_arrays(x, y, z), axis=-1).astype(np.float32)
    count, sides = positions.shape[-3:-1]
    positions = positions.reshape(-1, count, sides, 3)
    index = np.arange(positions.size // 3, dtype=np.int32).reshape(-1, count, sides)
    start = index[:, :-1, :]
    following = np.roll(start, -1, axis=-1)
    quads = np.stack([start, following, following + sides, start + sides], axis=-1)
    faces = quads.reshape(-1, 4).tolist()
    if caps:
        faces.extend(index[:, 0, ::-1].tolist())
        faces.extend(index[:, -1, :].tolist())
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(positions.reshape(-1, 3).tolist(), [], faces)
    mesh.materials.append(mat)
    smooth = np.ones(len(faces), dtype=bool)
    if caps:
        smooth[-2 * len(positions) :] = False
    mesh.polygons.foreach_set("use_smooth", smooth)
    mesh.update()
    return attach(name, mesh, parent)


def shell(name, mat, parent, lo, hi, outer, inner, bevel, offset=(0, 0), segments=96):
    """Lathe a jacket with rounded edges at both cut faces."""
    profile = []
    for cx, cr, start in [
        (lo + bevel, outer - bevel, pi),
        (hi - bevel, outer - bevel, pi / 2),
        (hi - bevel, inner + bevel, 0),
        (lo + bevel, inner + bevel, -pi / 2),
    ]:
        profile += [
            (cx + bevel * cos(a), cr + bevel * sin(a))
            for a in np.linspace(start, start - pi / 2, 4)
        ]
    x, r = np.array(profile + profile[:1]).T[:, :, None]
    angle = np.arange(segments) * tau / segments
    return surface(
        name, mat, parent, x, r * np.cos(angle) + offset[0], r * np.sin(angle) + offset[1]
    )


def braid(
    parent,
    base,
    tracer,
    lo,
    hi,
    radius,
    *,
    web,
    carriers=24,
    pitch=1.18,
    yarns=4,
    loft=0.021,
    stripe=8,
    twill=True,
):
    """Two banks of counter-wound tows. Reverse their lift at each pick.

    The wave tracks the carrier center, including a lateral correction so each
    filament across a tow passes over the same crossing at the right point.
    """
    gain = radius**2 * pitch / (1 + (radius * pitch) ** 2)
    width = tau / carriers * 0.98
    if web:
        yarns = 2
    samples = max(5, math.ceil((hi - lo) * pitch * carriers / pi * (2 if web else 6)))
    x = np.linspace(lo, hi, samples + 1)[None, :, None]
    phi = np.arange(6 if web else 10) * tau / (6 if web else 10)
    offsets = np.linspace(-0.5, 0.5, yarns, endpoint=False)[:, None, None] + 0.5 / yarns
    offset = width * (offsets + 0.515 * np.sin(phi) / yarns)
    strand = loft * 0.89 * np.cos(phi)
    for sign in (-1, 1):
        for colored in (False, True):
            indices = [
                i
                for i in range(carriers)
                if bool(tracer and sign == 1 and i % stripe == 0) == colored
            ]
            if not indices:
                continue
            group = np.array(indices)[:, None, None, None]
            theta = tau * group / carriers + sign * x * pitch + offset
            coord = x + gain * sign * offset
            phase = carriers * pitch * coord
            if twill:
                phase = 0.5 * sign * phase + group * pi - pi / 4
            lift = np.tanh(1.65 * np.cos(phase)) / np.tanh(1.65)
            r = radius + strand + sign * loft * lift
            surface(
                "tracer" if colored else "weave",
                tracer if colored else base,
                parent,
                x,
                r * np.cos(theta),
                r * np.sin(theta),
                caps=True,
            )


def wires(web):
    conductors = attach("conductors")
    insulation = attach("insulation")
    pvc = [
        material("Ceramic white", "e7e8e2", 0, 0.32, 0.24),
        material("Signal orange", "ff570b", 0, 0.32, 0.24),
        material("Ocean blue", "065bdc", 0, 0.32, 0.24),
        material("Rubber", "13171f", 0, 0.36, 0.24),
    ]
    copper = material("Copper", "e78247", 0.96, 0.28)
    for i, color in enumerate((0, 1, 0, 2, 3, 1, 3)):
        a = (i - 1) * pi / 3 + 0.28
        dy, dz = (-0.48 * sin(a), 0.48 * cos(a)) if i else (0, 0)
        length = (-0.08, 0.05, -0.10, 0.02, 0.10, -0.02, 0.08)[i]
        start = -2.66 + length
        shell(
            "wire" + str(i),
            pvc[color],
            insulation,
            start,
            3.24,
            0.239,
            0.148,
            0.012,
            (dy, dz),
            40 if web else 80,
        )
        rings = 2 if web else 3
        stride = 0.298 / (2 * rings + 1)
        n = 5 if web else 12
        t = np.linspace(0, 1, n + 1)[None, :, None]
        phi = np.arange(8 if web else 12) * tau / (8 if web else 12)
        packed = [
            (r * stride, j * tau / max(1, 6 * r))
            for r in range(rings + 1)
            for j in range(max(1, 6 * r))
        ]
        radial, angle = np.array(packed).T[:, :, None, None]
        x = (-3.25 + length) * (1 - t) + (start + 0.015) * t
        # Carry the bundled copper through each wire to its flush back face.
        x = np.concatenate([x, np.array([[[3.24]]])], axis=1)
        # Roll the cut edges individually, to catch highlights at the wire tips.
        x = np.insert(x, 1, x[:, 0] + stride * 0.13, axis=1)
        x = x + np.where(x < -3, 0.003 * np.cos(9.2 * angle + i), 0)
        twist = angle + 2.2 * np.minimum(x, start + 0.015)
        filament = np.full_like(x, stride * 0.503)
        filament[:, 0] *= 0.79
        y = dy + radial * np.cos(twist) + filament * np.cos(phi)
        z = dz + radial * np.sin(twist) + filament * np.sin(phi)
        surface("copper" + str(i), copper, conductors, x, y, z, caps=True)


def closure(sleeve, web):
    """A single wrap with overlapping lips, transverse ribbing and edge cord."""
    cloth = material("Split polyester", "3a4456", 0.10, 0.56, 0.6)
    piping = material("Charcoal edging", "11141e", 0.14, 0.38)
    thread = material("Natural stitch", "ddd8c3", 0, 0.55)
    edge = pi - 0.16
    angle = np.linspace(edge - tau * 1.19, edge, 84 if web else 312)
    radius = np.linspace(0.793, 0.941, len(angle))
    # Curl the free end outwards to show where the wrap opens.
    radius += 0.091 * np.exp((angle - edge) * 5)
    section = np.concatenate([angle, angle[::-1]])
    profile = np.concatenate([radius, radius[::-1] - 0.054])[None, :]
    x = np.linspace(-1.37, 3.25, 325 if web else 641)[:, None]
    r = profile + 0.007 * np.cos(x * 110)
    if not web:
        r += 0.003 * np.cos(section * 96)
    surface("wrap", cloth, sleeve, x, r * np.cos(section), r * np.sin(section), caps=True)
    for label, theta, mat, rad in [
        ("binding", edge, piping, 0.039),
        ("overlock", edge - 0.11, thread, 0.012),
    ]:
        edge_radius = np.interp(theta, angle, radius)
        if label == "binding":
            edge_radius -= 0.018
        else:
            edge_radius += 0.006
        phi = np.arange(10) * tau / 10
        if label == "binding":
            x = np.array([[-1.37], [3.25]])
        else:
            x = np.arange(-1.325, 3.21, 0.176)[:, None, None] + np.array([[0], [0.112]])
        surface(
            label,
            mat,
            sleeve,
            x,
            edge_radius * cos(theta) + rad * np.cos(phi),
            edge_radius * sin(theta) + rad * np.sin(phi),
            caps=True,
        )


def family(sleeve, visual, graphite, cobalt, silver, web):
    if visual == "braid":
        braid(
            sleeve, graphite, cobalt, -1.39, 3.25, 0.89, web=web, carriers=24, pitch=1.22, stripe=8
        )
    elif visual == "thermal":
        silicone = material("Silicone", "e04410", 0.03, 0.47, 0.75)
        glass = material("Fiberglass", "e7dbbb", 0.06, 0.55)
        braid(sleeve, glass, None, -1.5, -1.14, 0.821, web=web, carriers=30, loft=0.019, pitch=1.33)
        shell("coating", silicone, sleeve, -1.16, 3.25, 0.946, 0.86, 0.026)
        shell("lining", glass, sleeve, -1.14, 3.24, 0.86, 0.781, 0.011)
    elif visual == "closure":
        closure(sleeve, web)
    elif visual == "impact":
        aramid = material("Aramid", "ec9b14", 0.08, 0.44)
        braid(
            sleeve,
            aramid,
            graphite,
            -1.47,
            3.25,
            0.939,
            web=web,
            carriers=18,
            pitch=1.42,
            yarns=6,
            stripe=3,
            loft=0.026,
            twill=False,
        )
    elif visual == "emi":
        braid(
            sleeve,
            silver,
            graphite,
            -1.4,
            3.25,
            0.888,
            web=web,
            carriers=30,
            pitch=1.48,
            yarns=4,
            stripe=10,
            loft=0.016,
            twill=False,
        )


def model(visual, web):
    wires(web)
    graphite = material("Graphite PET", "1b202b", 0.16, 0.36)
    cobalt = material("Cobalt tracer", "064def", 0.22, 0.32)
    silver = material("Tinned wire", "bdc1cc", 0.96, 0.205)
    blue = material("Cobalt jacket", "0648e2", 0, 0.30, 0.19)
    sleeve = attach("sleeve")
    if visual == "harness":
        shell("extrusion", blue, attach("jacket"), -1.25, 3.25, 0.817, 0.727, 0.012)
        shield = attach("shield")
        braid(
            shield,
            silver,
            None,
            -0.65,
            3.25,
            0.864,
            web=web,
            carriers=32,
            pitch=1.42,
            yarns=3,
            loft=0.018,
            twill=False,
        )
        braid(sleeve, graphite, cobalt, 0.15, 3.25, 0.953, web=web)
    else:
        family(sleeve, visual, graphite, cobalt, silver, web)


def camera(scene):
    cam = attach("Studio", bpy.data.cameras.new("Studio"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = SCENE_WIDTH
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = Euler(
        (pi / 2, -math.radians(28), -math.radians(32)), "ZYX"
    ).to_quaternion()
    cam.location = cam.rotation_quaternion @ Vector((0, 0, 10))
    scene.camera = cam


def studio(scene, width, samples, gpu):
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.use_nodes = True
    sky = scene.world.node_tree.nodes.get("Background")
    sky.inputs["Color"].default_value = (0.78, 0.86, 1.0, 1.0)
    sky.inputs["Strength"].default_value = 0.26

    def softbox(name, location, watts, w, h, rgb):
        data = bpy.data.lights.new(name, "AREA")
        data.energy = watts
        data.color = rgb
        data.shape = "RECTANGLE"
        data.size = w
        data.size_y = h
        obj = attach(name, data)
        obj.location = location
        obj.rotation_euler = (-obj.location).to_track_quat("-Z", "Y").to_euler()

    softbox("Key", (-3, -4, 6), 540, 6, 2, (1, 0.95, 0.90))
    softbox("Edge", (2, 3, 3), 790, 7, 1, (0.77, 0.85, 1))
    softbox("Cut face", (-5, 1, 0.5), 95, 3, 4, (1, 0.94, 0.9))
    softbox("Strip", (0.5, -3.5, -2), 110, 7, 0.8, (0.80, 0.9, 1))
    scene.render.engine = "CYCLES"
    if gpu:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "CUDA"
        prefs.get_devices()
        for device in prefs.devices:
            device.use = device.type == "CUDA"
        scene.cycles.device = "GPU"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 12
    scene.cycles.samples = samples
    scene.cycles.max_bounces = 4
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x = width
    scene.render.resolution_y = round(width * 5 / 6)
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"


def save_scene(visual, scene):
    """Write an editable source file without adding large authoring assets to Git."""
    directory = ROOT / "tools/blender/scenes"
    directory.mkdir(exist_ok=True)
    scene.render.filepath = "//" + visual + ".png"
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                area.spaces.active.region_3d.view_perspective = "CAMERA"
                area.spaces.active.overlay.show_overlays = False
                area.spaces.active.shading.color_type = "MATERIAL"
    bpy.ops.wm.save_as_mainfile(filepath=str(directory / (visual + ".blend")), compress=True)


def build(visual, mode, args):
    web = mode == "model"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    model(visual, web)
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1600
    camera(scene)
    with tempfile.TemporaryDirectory(dir=ROOT / "tools/blender") as temp:
        if web:
            path = Path(temp) / "atlas.glb"
            bpy.ops.export_scene.gltf(
                filepath=str(path), export_cameras=True, export_texcoords=False, export_yup=True
            )
            target = ROOT / "public/models" / (visual + ".glb")
            target.parent.mkdir(parents=True, exist_ok=True)
            packed = Path(temp) / "packed.glb"
            subprocess.run(
                [
                    "pnpm",
                    "dlx",
                    "gltfpack@1.3.0",
                    "-i",
                    path,
                    "-o",
                    packed,
                    "-cc",
                    "-ce",
                    "ext",
                    "-kn",
                    "-km",
                    "-v",
                ],
                check=True,
            )
            packed.replace(target)
        else:
            width = args.width or (1920 if visual == "harness" else 960)
            studio(scene, width, args.samples, args.gpu)
            if mode == "scene":
                save_scene(visual, scene)
                return
            scene.render.filepath = str(Path(temp) / "atlas.png")
            bpy.ops.render.render(write_still=True)
            target = ROOT / "public/renders" / (visual + ".webp")
            target.parent.mkdir(parents=True, exist_ok=True)
            with Image.open(scene.render.filepath) as img:
                poster = Path(temp) / "atlas.webp"
                img.save(poster, quality=94, method=6)
                poster.replace(target)
        print(f"{target}: {target.stat().st_size} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("visuals", choices=VISUALS, nargs="+")
    parser.add_argument("--only", choices=("render", "model", "scene"))
    parser.add_argument("--samples", type=int, default=32)
    parser.add_argument("--width", type=int)
    parser.add_argument("--gpu", action="store_true")
    options = parser.parse_args()
    if options.samples < 1 or (options.width is not None and options.width < 1):
        parser.error("Width and sample count must be positive.")
    for item in options.visuals:
        for mode in [options.only] if options.only else ["model", "render"]:
            build(item, mode, options)
