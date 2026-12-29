---
title: <model-viewer> Lighting & Environment
id: model-viewer-lighting-environment
tags:
- threejs-tecido-realismo-prova-8dc321
- three-js
created: '2026-12-29T01:18:37.063575Z'
updated: '2026-12-29T01:24:33.874221Z'
source: https://modelviewer.dev/examples/lightingandenv/
source_domain: modelviewer.dev
fetched_at: '2026-12-29T01:18:36.518798Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: unknown
content_type: unknown
deprecated: false
summary: 'model-viewer: ambiente neutro padrão, iluminado por igual e calibrado para
  mostrar a cor base; curva Neutral padrão desde a v4'
---

[ <model-viewer> ](https://modelviewer.dev/)
DOCUMENTATION
|
EXAMPLES
###  [Augmented Reality](https://modelviewer.dev/examples/augmentedreality/)
###  [Staging & Cameras](https://modelviewer.dev/examples/stagingandcameras/)
###  [Annotations](https://modelviewer.dev/examples/annotations/)
###  [Lighting & Skybox](https://modelviewer.dev/examples/lightingandenv/)
####  [HDR skybox-image](https://modelviewer.dev/examples/lightingandenv/#hdrSkyboxImage)
####  [Grounded Skybox](https://modelviewer.dev/examples/lightingandenv/#groundedSkybox)
####  [Unlit Model](https://modelviewer.dev/examples/lightingandenv/#unlitModel)
####  [Environment Lighting](https://modelviewer.dev/examples/lightingandenv/#environmentLighting)
####  [Neutral Lighting](https://modelviewer.dev/examples/lightingandenv/#neutralLighting)
####  [Tone Mapping](https://modelviewer.dev/examples/lightingandenv/#toneMapping)
####  [Render Exposure](https://modelviewer.dev/examples/lightingandenv/#renderExposure)
####  [Another HDR Example](https://modelviewer.dev/examples/lightingandenv/#anotherHDRExample)
####  [LDR environment-image](https://modelviewer.dev/examples/lightingandenv/#ldrEnvironmentImage)
####  [Skybox and Environment](https://modelviewer.dev/examples/lightingandenv/#skyboxAndEnvironment)
###  [Animation](https://modelviewer.dev/examples/animation/)
###  [Materials & Scene](https://modelviewer.dev/examples/scenegraph/)
###  [Multiple Models](https://modelviewer.dev/examples/multimodel/)
###  [Post Process Effects](https://modelviewer.dev/examples/postprocessing/)
####  Lighting & Environment. Control the lighting and the environment surrounding <model-viewer>. This page showcases the skybox-image attribute, which links to an equirectangular projection image which is used as the skybox, and applied as an environment map to the model.
## An equirectangular HDR skybox-image
Since the environment map represents scene lighting, it requires extremely high dynamic range to realistically represent either natural or artificial scenes. Traditionally the .hdr image format was used for this purpose (and is supported here), but it has poor compression. Recently, the [UltraHDR](https://developer.android.com/guide/topics/media/platform/hdr-image-format) image format was introduced which is backwards-compatible with JPEG, still called .jpg but efficiently compresses HDR image data. The examples on this page use UltraHDR to showcase its 10x - 30x savings over .hdr. You can use this free [converter](https://gainmap-creator.monogrid.com) to compress your .hdr and .exr environment images - choose save as JPEG.

```
<model-viewer camera-controls touch-action="pan-y" skybox-image="../../shared-assets/environments/spruit_sunrise_1k_HDR.jpg" alt="A 3D model of a damaged helmet" src="../../shared-assets/models/glTF-Sample-Assets/Models/DamagedHelmet/glTF/DamagedHelmet.gltf"</model-viewer
```

## Ground-projected Skybox
This is an example of an equirectangular skybox-image projected onto the ground using a 1.5 meter skybox-height, denoting the height of the camera that took the image. If the camera's height is unknown, a larger value will cause the image below the model to expand. Generally it is best to have a height similar to the size of your model.
Note that ground-projected skyboxes work best with images where the ground is fairly flat and devoid of objects, and the horizon is distant. Indoor images will generally give poor results.

```
<model-viewer camera-controls touch-action="pan-y" disable-pan skybox-image="../../shared-assets/environments/whipple_creek_regional_park_1k_HDR.jpg" skybox-height="1.5m" shadow-intensity max-camera-orbit="auto 90deg auto" alt="A 3D astronaut model depicted within a forest" src="../../shared-assets/models/Astronaut.glb"</model-viewer
```

## Unlit Model
An equirectangular ground-projected skybox-image with an unlit model

```
<model-viewer camera-controls touch-action="pan-y" skybox-image="../../shared-assets/environments/whipple_creek_regional_park_1k_HDR.jpg" skybox-height="1.5m" shadow-intensity alt="An unlit 3D astronaut model depicted within a forest" src="../../shared-assets/models/Astronaut-Unlit.glb"</model-viewer
```

## Use environment-image to set environmental lighting without changing the background 

```
<model-viewer camera-controls touch-action="pan-y" environment-image="../../shared-assets/environments/whipple_creek_regional_park_1k_HDR.jpg" alt="A 3D model of a sphere reflecting a forest" src="../../shared-assets/models/reflective-sphere.gltf"</model-viewer
```

Neutral Lighting: 
## Showing the difference between our two baked-in lighting environments
If no environment or skybox is specified, we have a baked-in default scene that is faster to load. It is designed as a neutral lighting environment that is evenly lit on all sides, but there is also a baked-in legacy lighting primarily for frontward viewing, and can be activated by setting environment-image="legacy". Our default neutral lighting has been roughly calibrated to render colors at nearly their baseColorMap RGB values. 

```
<model-viewer id="neutral-demo" camera-controls touch-action="pan-y" auto-rotate alt="A 3D model of a kitchen mixer" src="../../assets/ShopifyModels/GeoPlanter.glb">
                  <div class="controls glass">
                    <div>
                      <label for="neutral">Neutral Lighting: </label>
                      <input id="neutral" type="checkbox" checked="true">
                    </div>
                  </div>
                </model-viewer>
                <script>
                  (() => {
                    const modelViewer = document.querySelector('#neutral-demo');
                    const checkbox = document.querySelector('#neutral');

                    checkbox.addEventListener('change', () => {
                      modelViewer.environmentImage = checkbox.checked ? '' : 'legacy';
                    });
                  })();
                </script>
```

Tone Mapping:
Neutral ACES AgX Cineon Reinhard Linear None
Model:
Mixer GeoPlanter Chair ToyTrain Canoe
## Comparing tone mapping
Tone mapping is the critical last stage of the rendering pipeline that controls the final look of your model. It is necessary because the reflections are often much brighter than a screen can reproduce, so they must be smoothly mapped into the sRGB range, ideally while avoiding clipping artifacts or hue shifts. The image sensor and processing on a digital camera performs a similar step. 
Khronos PBR Neutral is our new tone mapper, designed specifically for the color accuracy needs of e-commerce. It is guaranteed to avoid all hue shifts, has a relatively sharp rolloff in intensity, and a slower progression to white. This is designed to pass the widest range of base color values through unchanged to the screen, while preserving enough headroom for highlights to show well. Neutral is now our default as of v4.0.
ACES is a film industry standard that is widely used in graphics and was our default tone mapper prior to v4.0. However, it produces serious hue shifts and extreme desaturation, making bright yellow and cyan unattainable under any lighting. See for yourself in this example.
AgX is a relatively new tone mapper that is getting a lot of adoption in graphics. It has less hue shifting than ACES and may be a good option for matching existing artist workflows, but has the same drawback of significant desaturation. However, in more artistic scenes this can be beneficial since it allows for a slower intensity rolloff.
For an apples-to-apples comparison of ACES to Neutral with custom lighting, set the Neutral exposure to 1 and the ACES exposure to 0.77 to account for ACES being artificially bright. This compensation is automatic for our built-in lighting.

```
<model-viewer id="tone-demo" camera-controls touch-action="pan-y" auto-rotate alt="A 3D model of a kitchen mixer" src="../../assets/ShopifyModels/Mixer.glb">
                  <div class="controls glass">
                    <p>Tone Mapping:</p>
                    <select id="tone">
                      <option value="neutral">Neutral</option>
                      <option value="aces">ACES</option>
                      <option value="agx">AgX</option>
                      <option value="cineon">Cineon</option>
                      <option value="reinhard">Reinhard</option>
                      <option value="linear">Linear</option>
                      <option value="none">None</option>
                    </select>
                    <p>Model:</p>
                    <select id="model">
                      <option value="Mixer">Mixer</option>
                      <option value="GeoPlanter">GeoPlanter</option>
                      <option value="Chair">Chair</option>
                      <option value="ToyTrain">ToyTrain</option>
                      <option value="Canoe">Canoe</option>
                    </select>
                  </div>
                </model-viewer>
                <script>
                  (() => {
                    const modelViewer = document.querySelector('#tone-demo');
                    const tone = document.querySelector('#tone');
                    const model = document.querySelector('#model');

                    tone.addEventListener('input', () => {
                      modelViewer.toneMapping = tone.value;
                    });

                    model.addEventListener('input', () => {
                      modelViewer.src = "../../assets/ShopifyModels/" + model.value + ".glb";
                    });
                  })();
                </script>
```

## Control render exposure with exposure

```
<model-viewer camera-controls touch-action="pan-y" id="exposure-demo" exposure skybox-image="../../shared-assets/environments/spruit_sunrise_1k_HDR.jpg" alt="A 3D model of a sphere reflecting a sunrise at varying exposure" src="../../shared-assets/models/reflective-sphere.gltf"</model-viewer
                <script
                  (() => {
                    const modelViewer = document.querySelector('#exposure-demo');
                    const time = performance.now();

                    const animate = (now) => {
                      modelViewer.exposure = oscillate(0, 2, 4000, now - time);
                      requestAnimationFrame(animate);
                    };

                    animate();
                  })();
                </script
```

## Control shadow with shadow-intensity and shadow-softness

```
<model-viewer camera-controls touch-action="pan-y" id="shadow-intensity-demo" shadow-intensity shadow-softness environment-image="../../shared-assets/environments/whipple_creek_regional_park_1k_HDR.jpg" alt="A 3D model of a sphere reflecting a forest with varying shadow intensity" src="../../shared-assets/models/reflective-sphere.gltf"</model-viewer
                <script
                  (() => {
                    const modelViewer = document.querySelector('#shadow-intensity-demo');
                    const time = performance.now();

                    const animate = (now) => {
                      modelViewer.shadowIntensity = oscillate(0, 2, 4000, now - time);
                      requestAnimationFrame(animate);
                    };

                    animate();
                  })();
                </script
```

## An equirectangular HDR skybox-image

```
<model-viewer camera-controls touch-action="pan-y" skybox-image="../../shared-assets/environments/spruit_sunrise_1k_HDR.jpg" alt="A 3D model of metal spheres at varying degrees of roughness" src="../../shared-assets/models/glTF-Sample-Assets/Models/MetalRoughSpheresNoTextures/glTF/MetalRoughSpheresNoTextures.gltf"</model-viewer
```

## An equirectangular LDR skybox-image
Note that if you have multiple <model-viewer> elements visible on a page with skyboxes, it is important to be consistent in using either HDR, LDR, or separate environment and skybox for all visible elements. When combining them (as in these examples), there is a serious performance problem, which you will probably notice depending on which examples are currently in your viewport. As this edge case is unlikely anywhere outside of these example pages, it may be some time before it is fixed in three.js.

```
<model-viewer camera-controls touch-action="pan-y" skybox-image="../../shared-assets/environments/spruit_sunrise_1k_LDR.jpg" alt="A 3D model of metal spheres at varying degrees of roughness" src="../../shared-assets/models/glTF-Sample-Assets/Models/MetalRoughSpheresNoTextures/glTF/MetalRoughSpheresNoTextures.gltf"</model-viewer
```

## Supports different resolutions of skybox-image and environment-image images 
Environment images should be no more than 1k (1024x512) as they are clamped to this resolution internally. If one needs a higher resolution skybox, then two images must be supplied: a high-res JPEG for the skybox-image and a matching 1k (or less) HDR for the environment-image. Due to compression efficiency, the 4k JPEG and 1k HDR images below are each about 1.5Mb, despite the JPEG having 16 times as many pixels. However, HDR is still recommended for lighting as it yields much more realistic results. 

```
<model-viewer camera-controls touch-action="pan-y" skybox-image="../../assets/spruit_sunrise_4k_LDR.jpg" environment-image="../../shared-assets/environments/spruit_sunrise_1k_HDR.jpg" alt="A 3D model of a sphere reflecting a sunrise" src="../../shared-assets/models/reflective-sphere.gltf"</model-viewer
```

  * [Astronaut](https://poly.google.com/view/dLHpzNdygsg) by [Poly](https://poly.google.com/user/4aEd8rQgKu2), licensed under [CC-BY](https://creativecommons.org/licenses/by/2.0/). 
  * [Damaged Helmet](https://github.com/KhronosGroup/glTF-Sample-Models/tree/master/2.0/DamagedHelmet) by [theblueturtle_](https://sketchfab.com/theblueturtle_), licensed under [Creative Commons Attribution-NonCommercial](https://creativecommons.org/licenses/by-nc/3.0/us/). 
  * [small_hangar_01_1k.jpg](https://hdrihaven.com/hdri/?h=small_hangar_01) by [HDRI Haven](https://hdrihaven.com), licensed under [CC0](https://hdrihaven.com/p/license.php). 
  * [whipple_creek_regional_park_04_1k.hdr](https://hdrihaven.com/hdri/?h=whipple_creek_regional_park_04) by [HDRI Haven](https://hdrihaven.com), licensed under [CC0](https://hdrihaven.com/p/license.php). 


©Copyright 2018-2025 Google Inc. Licensed under the Apache License 2.0.
[Github](https://github.com/google/model-viewer) ∙ [Glitch](https://model-viewer.glitch.me/) ∙ [Bug report](https://github.com/google/model-viewer/issues) ∙ [Privacy](https://policies.google.com/privacy)
