# Harness Atlas studio

The six cable cutaways are original study models. They illustrate differences in construction. The dimensions, colors, wire counts, and layer combinations are illustrative. Consult the source records for each product's specifications.

The site serves the prebuilt files in [public/renders](../../public/renders) and [public/models](../../public/models). Blender is optional for running the site.

## Rebuild the assets

Run the following commands from the `harness-atlas` directory. The generator uses Blender 4.5.3 through its official Python module, Python 3.11, NumPy, and Pillow. Model export also uses pnpm to run gltfpack 1.3.0.

```sh
python3.11 -m venv tools/blender/.venv
. tools/blender/.venv/bin/activate
python -m pip install bpy==4.5.3 numpy==1.26.4 pillow==13.0.0
python tools/blender/atlas.py harness braid thermal closure impact emi
```

To edit the high-detail scene in Blender, generate the studio file and open `tools/blender/scenes/harness.blend`. This includes the materials, orthographic camera, and four softboxes. Save manual variations under a different name. Regenerating a scene replaces the corresponding file, and rebuilding web assets reads the Python source directly.

```sh
python tools/blender/atlas.py harness --only scene
```

Choose any subset of the six names. Use `--only render` for transparent Cycles posters or `--only model` for interactive geometry. Poster exports use 32 samples and a width of 1920 for the assembly or 960 for a family. For a quick preview, set `--samples 8 --width 720`. This replaces the selected posters, so restore the defaults before shipping. CPU rendering is the default. `--gpu` selects CUDA.

## Keep the poster and viewer aligned

- Each asset uses the same 6∶5 frame, a 6.4-unit orthographic width and a cable along +X. The matching Three.js model rotation uses 28° about Y and 32° about Z in ZYX order.
- The browser model uses fewer filaments and curve subdivisions. Its GLB retains the named groups `conductors`, `insulation`, and `sleeve`. The main assembly adds `jacket` and `shield`. Each wire has a paired copper and insulation node. Preserve these names when changing the exploded view.
- The GLBs use `EXT_meshopt_compression` and `KHR_mesh_quantization`. If the viewer changes, verify its Meshopt decoder and inspect the transition from each poster to the model.
- Check the cut tips, braid crossings, and silhouette against a light background. Compare the full-size scene with the family thumbnails, then test the no-WebGL and reduced-motion paths.
