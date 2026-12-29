---
title: 'GitHub - N8python/n8ao: An efficient and visually pleasing implementation
  of SSAO with an emphasis on temporal stability and artist control. · GitHub'
id: github-n8pythonn8ao-an-efficient-and-visually-pleasing-implementation-of-ssao-wi
tags:
- threejs-tecido-realismo-prova-8dc321
- ambient-occlusion
created: '2026-12-29T01:07:33.555386Z'
updated: '2026-12-29T01:13:20.977908Z'
source: https://github.com/N8python/n8ao
source_domain: github.com
fetched_at: '2026-12-29T01:07:27.849159Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: ground_truth
content_type: code
deprecated: false
summary: 'N8AO 2.1.2 (CC0-1.0): SSAO pass para three.js WebGL2 com quality modes (8
  a 64 amostras), halfRes (2-4x), acumulacao com camera parada, medidas em ms no Apple
  M5 Max; transparentes renderizados duas vezes.'
---

[Skip to content](https://github.com/N8python/n8ao#start-of-content)
You signed in with another tab or window. [Reload](https://github.com/N8python/n8ao) to refresh your session. You signed out in another tab or window. [Reload](https://github.com/N8python/n8ao) to refresh your session. You switched accounts on another tab or window. [Reload](https://github.com/N8python/n8ao) to refresh your session. Dismiss alert
[**2** Branches](https://github.com/N8python/n8ao/branches)[](https://github.com/N8python/n8ao/tags)
Go to file
Open more actions menu
## Latest commit
and
[Release 2.1.2: correct the package license to CC0-1.0](https://github.com/N8python/n8ao/commit/15fd53815c1655b004606e0ef96ba9f2681472c5)
Open commit detailssuccess
Dec 17, 2026
[15fd538](https://github.com/N8python/n8ao/commit/15fd53815c1655b004606e0ef96ba9f2681472c5) · Dec 17, 2026
## History
[111 Commits](https://github.com/N8python/n8ao/commits/master/)
Open commit details
111 Commits
## Folders and files  
| Name  | Name  | Last commit message  | Last commit date  |  
| --- | --- | --- | --- |  
| [Add a depthMips option to turn the depth mip atlas off](https://github.com/N8python/n8ao/commit/c82921812bc010f1641c263ec181251bc88b0c32 "Add a depthMips option to turn the depth mip atlas off

The depth mip atlas was used whenever EXT_color_buffer_float was available:
both passes reset depthMipsSupported from the extension on every render, so
there was no way to run 2.1 without it. `configuration.depthMips` \(default
true\) now turns it off; the AO shader is rebuilt without DEPTH_MIP on the next
render and the atlas texture is freed, and turning it back on rebuilds both.
`effectiveConfiguration.depthMips` keeps reporting whether the atlas is in use.

This is for narrowing down the WebGL context loss reported on iPads with A13
and A14 chips, where 2.1.0 fails and 2.0.2 does not. It does not fix it.

With the option on, output is pixel-identical to 2.1.0. Turning it off and on
again mid-run ends on the same frame as leaving it on.

Refs #59.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>")  | Dec 5, 2026  |  
|   |   | [Add a depthMips option to turn the depth mip atlas off](https://github.com/N8python/n8ao/commit/c82921812bc010f1641c263ec181251bc88b0c32 "Add a depthMips option to turn the depth mip atlas off

The depth mip atlas was used whenever EXT_color_buffer_float was available:
both passes reset depthMipsSupported from the extension on every render, so
there was no way to run 2.1 without it. `configuration.depthMips` \(default
true\) now turns it off; the AO shader is rebuilt without DEPTH_MIP on the next
render and the atlas texture is freed, and turning it back on rebuilds both.
`effectiveConfiguration.depthMips` keeps reporting whether the atlas is in use.

This is for narrowing down the WebGL context loss reported on iPads with A13
and A14 chips, where 2.1.0 fails and 2.0.2 does not. It does not fix it.

With the option on, output is pixel-identical to 2.1.0. Turning it off and on
again mid-run ends on the same frame as leaving it on.

Refs #59.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>")  | Dec 5, 2026  |  
|   |   | [Add a depthMips option to turn the depth mip atlas off](https://github.com/N8python/n8ao/commit/c82921812bc010f1641c263ec181251bc88b0c32 "Add a depthMips option to turn the depth mip atlas off

The depth mip atlas was used whenever EXT_color_buffer_float was available:
both passes reset depthMipsSupported from the extension on every render, so
there was no way to run 2.1 without it. `configuration.depthMips` \(default
true\) now turns it off; the AO shader is rebuilt without DEPTH_MIP on the next
render and the atlas texture is freed, and turning it back on rebuilds both.
`effectiveConfiguration.depthMips` keeps reporting whether the atlas is in use.

This is for narrowing down the WebGL context loss reported on iPads with A13
and A14 chips, where 2.1.0 fails and 2.0.2 does not. It does not fix it.

With the option on, output is pixel-identical to 2.1.0. Turning it off and on
again mid-run ends on the same frame as leaving it on.

Refs #59.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>")  | Dec 5, 2026  |  
| [Add a depthMips option to turn the depth mip atlas off](https://github.com/N8python/n8ao/commit/c82921812bc010f1641c263ec181251bc88b0c32 "Add a depthMips option to turn the depth mip atlas off

The depth mip atlas was used whenever EXT_color_buffer_float was available:
both passes reset depthMipsSupported from the extension on every render, so
there was no way to run 2.1 without it. `configuration.depthMips` \(default
true\) now turns it off; the AO shader is rebuilt without DEPTH_MIP on the next
render and the atlas texture is freed, and turning it back on rebuilds both.
`effectiveConfiguration.depthMips` keeps reporting whether the atlas is in use.

This is for narrowing down the WebGL context loss reported on iPads with A13
and A14 chips, where 2.1.0 fails and 2.0.2 does not. It does not fix it.

With the option on, output is pixel-identical to 2.1.0. Turning it off and on
again mid-run ends on the same frame as leaving it on.

Refs #59.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>")  | Dec 5, 2026  |  
|   |   | [Release N8AO 2.0.0 with neural denoising](https://github.com/N8python/n8ao/commit/a7b63bc6ae3f51864384aeef5201c82ec4faeeaf "Release N8AO 2.0.0 with neural denoising")  | Jul 12, 2026  |  
|   |   | [Keep local bench and output folders out of the npm package](https://github.com/N8python/n8ao/commit/959a536ab44a945aedc4c3c742f2b4d6bb2b80a9 "Keep local bench and output folders out of the npm package

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>")  | Nov 15, 2026  |  
|   |   | [Add README, license, all sorts of cool stuff](https://github.com/N8python/n8ao/commit/15848064cc4e0fe7216a365287d40063eef2ceb0 "Add README, license, all sorts of cool stuff")  | May 16, 2023  |  
|   |   | [Add a depthMips option to turn the depth mip atlas off](https://github.com/N8python/n8ao/commit/c82921812bc010f1641c263ec181251bc88b0c32 "Add a depthMips option to turn the depth mip atlas off

The depth mip atlas was used whenever EXT_color_buffer_float was available:
both passes reset depthMipsSupported from the extension on every render, so
there was no way to run 2.1 without it. `configuration.depthMips` \(default
true\) now turns it off; the AO shader is rebuilt without DEPTH_MIP on the next
render and the atlas texture is freed, and turning it back on rebuilds both.
`effectiveConfiguration.depthMips` keeps reporting whether the atlas is in use.

This is for narrowing down the WebGL context loss reported on iPads with A13
and A14 chips, where 2.1.0 fails and 2.0.2 does not. It does not fix it.

With the option on, output is pixel-identical to 2.1.0. Turning it off and on
again mid-run ends on the same frame as leaving it on.

Refs #59.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>")  | Dec 5, 2026  |  
|   |   |  [fix removed webglmultiplerendertargets in 172 (](https://github.com/N8python/n8ao/commit/be1ac6b4e421eb488039ccd2a6bee0df1c0a3ece "fix removed webglmultiplerendertargets in 172 \(#40\)

compat ported from pmndrs/react-postprocessing")[#40](https://github.com/N8python/n8ao/pull/40)[)](https://github.com/N8python/n8ao/commit/be1ac6b4e421eb488039ccd2a6bee0df1c0a3ece "fix removed webglmultiplerendertargets in 172 \(#40\)

compat ported from pmndrs/react-postprocessing")  | Jan 11, 2025  |  
|   |   | [Release 2.1.2: correct the package license to CC0-1.0](https://github.com/N8python/n8ao/commit/15fd53815c1655b004606e0ef96ba9f2681472c5 "Release 2.1.2: correct the package license to CC0-1.0

The project has always been CC0 \(see LICENSE and the README\); the
"ISC" value in package.json was npm init's default and was never
intended. No code changes.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>")  | Dec 17, 2026  |  
|   |   | [Release 2.1.2: correct the package license to CC0-1.0](https://github.com/N8python/n8ao/commit/15fd53815c1655b004606e0ef96ba9f2681472c5 "Release 2.1.2: correct the package license to CC0-1.0

The project has always been CC0 \(see LICENSE and the README\); the
"ISC" value in package.json was npm init's default and was never
intended. No code changes.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>")  | Dec 17, 2026  |  
| View all files |  
## Repository files navigation
An efficient and visually pleasing implementation of SSAO with an emphasis on temporal stability and artist control.
AO is critical for creating a sense of depth in any 3D scene, and it does so by darkening parts of the scene that geometry blocks light from reaching. This effect is most noticeable in corners, crevices, and other areas where light is occluded. I'd recommend using this package in any scene that looks "flat" or "fake", or in any scene with vague depth cues and a lack of strong directional lighting.
[Example](https://n8python.github.io/n8ao/example/) (Source code in /example)
Scene w/ AO applied:
(Left) Scene w/o AO, (Right) Scene w/ AO:
# Installation
From npm: `npm install n8ao` -> `import {N8AOPass} from "n8ao"`
From cdn: `import {N8AOPass} from "https://unpkg.com/n8ao@latest/dist/N8AO.js"`
Or just download `dist/N8AO.js` and `import {N8AOPass} from "N8AO.js"`
In order to ensure maximum compatibility, you must have the packages "three" and "postprocessing" defined in your environment - you can do this by CDN, as in the examples, or by installing them via npm.
# Usage
It's very simple - `N8AOPass` is just a threejs postprocessing pass.
Import `EffectComposer` and:

```
const composer = new EffectComposer(renderer);
// N8AOPass replaces RenderPass
const n8aopass = new N8AOPass(
        scene,
        camera,
        width,
        height
    );
composer.addPass(n8aopass);
```

This is all you need to do. The effect should work out of the box with any vanilla three.js scene, and as long as the depth buffer is being written to, generate ambient occlusion.
Use of `SMAAPass` (as hardware antialiasing does NOT work with ambient occlusion) is recommended to reduce aliasing.
Gamma correction is enabled by default, but it should be disabled if you have a gamma correction pass later in your postprocessing pipeline, to avoid double-correcting your colors:

```
n8aopass.configuration.gammaCorrection = false;
```

# Usage (Postprocessing)
If you are using the pmndrs/postprocessing package, N8AO is compatible with it. Simply do:

```
import { N8AOPostPass } from "n8ao";
import { EffectComposer, RenderPass } from "postprocessing";

// ... 

const composer = new EffectComposer(renderer);
/* The only difference is that N8AOPostPass requires a RenderPass before it, whereas N8AOPass replaces the render pass. Everything else is identical. */
composer.addPass(new RenderPass(scene, camera));
const n8aopass = new N8AOPostPass(
    scene,
    camera,
    width,
    height
);
composer.addPass(n8aopass)

/* SMAA Recommended */
composer.addPass(new EffectPass(camera, new SMAAEffect({
    preset: SMAAPreset.ULTRA
})));
```

N8AOPostPass's API is identical to that of N8AOPass (so all docs below apply), except it is compatible with pmndrs/postprocessing.
Small note: N8AOPostPass's `configuration.gammaCorrection` is automatically set to the correct value based on its position in your postprocessing pipeline. If it is the last pass, it is set to true. Otherwise, it is set to false. This is to ensure that gamma correction is only applied once. However, sometimes this automatic detection fails, so if you are getting washed out colors, try setting `configuration.gammaCorrection` to false, and if you are getting dark colors, try setting it to true.
# Configuration Overview
Everything is set through `n8aopass.configuration`. The settings fall into four groups:  
| Group  | Settings  | What they control  |  
| --- | --- | --- |  
|  `aoRadius`, `distanceFalloff`, `intensity`, `color`, `screenSpaceRadius`, `colorMultiply`, `aoTones`  | What the AO looks like  |  
| [Quality and performance](https://github.com/N8python/n8ao#quality-and-performance)  |  `aoSamples`, `denoiseSamples`, `denoiseRadius`, `denoiseIterations`, `neuralDenoise`, `halfRes` (or a preset via `setQualityMode`)  | How closely, and at what cost, each frame approximates that look  |  
| `accumulate`  | Refining the AO over several frames while the camera holds still  |  
| [Integration and debugging](https://github.com/N8python/n8ao#integration-and-debugging)  |  `gammaCorrection`, `autoRenderBeauty`, `transparencyAware`, `stencil`, `depthBufferType`, `biasOffset`, `biasMultiplier`, `depthMips`, `renderMode`  | Fitting N8AO into your pipeline and fixing artifacts  |  
`n8aopass.effectiveConfiguration` reports what the pass actually runs with: the denoiser and neural model in use, the denoise radius in screen pixels, and how half-resolution AO is upsampled.
# Appearance
N8AOPass is designed to be as easy to use as possible. It works with logarithmic depth buffers and orthographic cameras, supports materials with custom vertex displacement and alpha clipping, and automatically detects the presence of these things so you do not need to deal with user-side configuration.
However, some tweaking is often necessary to make sure your AO effect looks proper and does not suffer from artifacts. There are four principal parameters that control the visual "look" of the AO effect: `aoRadius`, `distanceFalloff`, `intensity`, and `color`. They can be changed in the following manner:

```
n8aopass.configuration.aoRadius = 5.0;
n8aopass.configuration.distanceFalloff = 1.0;
n8aopass.configuration.intensity = 5.0;
n8aopass.configuration.color = new THREE.Color(0, 0, 0);
```

They are covered below:
`aoRadius: number` - The most important parameter for your ambient occlusion effect. Controls the radius/size of the ambient occlusion in world units. Should be set to how far you want the occlusion to extend from a given object. Set it too low, and AO becomes an edge detector. Too high, and the AO becomes "soft" and might not highlight the details you want. The radius should be one or two magnitudes less than scene scale: if your scene is 10 units across, the radius should be between 0.1 and 1. If its 100, 1 to 10.  
| Radius 1  | Radius 5  | Radius 10  |  
| --- | --- | --- |  
`distanceFalloff: number` - The second most important parameter for your ambient occlusion effect. Controls how fast the ambient occlusion fades away with distance in proportion to its radius. Defaults to 1, and behind-the-scenes, is a calculated as a ratio of your radius (0.2 * distanceFalloff is the size used for attenuation). Decreasing it reduces "haloing" artifacts and improves the accuracy of your occlusion, but making it too small makes the ambient occlusion disappear entirely.  
| Distance Falloff 0.1  | Distance Falloff 1  | Distance Falloff 5  |  
| --- | --- | --- |  
### Migration Notice
The API changed slightly with N8AO 1.7 - the only change you should have to make is adjusting your `distanceFalloff` parameter - choosing 1.0 is a safe value. For the exact same results you had before, you can do `distanceFalloff = 5.0 * oldDistanceFalloff / radius`.
`intensity: number` - A purely artistic control for the intensity of the AO - runs the ao through the function `pow(ao, intensity)`, which has the effect of darkening areas with more ambient occlusion. Useful to make the effect more pronounced. An intensity of 2 generally produces soft ambient occlusion that isn't too noticeable, whereas one of 5 (the default) produces heavily prominent ambient occlusion.
`color: THREE.Color` - The color of the ambient occlusion. By default, it is black, but it can be changed to any color to offer a crude approximation of global illumination. Recommended in scenes where bounced light has a uniform "color", for instance a scene that is predominantly lit by a blue sky. The color is expected to be in the sRGB color space, and is automatically converted to linear space for you. Keep the color pretty dark for sensible results.  
| Color Black (Normal AO)  | Color Blue (Appropriate)  | Color Red (Too Bright)  |  
| --- | --- | --- |  
## Screen Space Radius
If you want the AO to calculate the radius based on screen space, you can do so by setting `configuration.screenSpaceRadius` to `true`. This is useful for scenes where the camera is moving across different scales a lot, or for scenes where the camera is very close to the objects.
When `screenSpaceRadius` is set to `true`, the `aoRadius` parameter represents the size of the ambient occlusion effect in pixels (recommended to be set between 16 and 64). The `distanceFalloff` parameter becomes a ratio, representing the percent of the screen space radius at which the AO should fade away - it should be set to 0.2 in most cases, but it accepts any value between 0 and 1 (technically even higher than 1, though that is not recommended).
## AO Tones
The property `configuration.aoTones` controls the number of tones the AO effect can have. Can be used for toon shading or bevel effects - default is `0`, which means the AO effect is continuous. Any value above `0` will cause the AO effect to be quantized into that many tones.
# Quality and Performance
These settings decide how much work N8AO does per frame and how cleanly its result approximates the look set above. They do not change what the AO is meant to look like.
## Quality Modes
The simplest way to choose them is a quality mode (the default is `Medium`):

```
n8aopass.setQualityMode("Low"); // Or any other quality mode
```

Each mode sets the AO samples, denoise samples, denoise radius, denoise iterations and whether neural denoising is on, and leaves every other setting alone, including `halfRes`. The quality modes are as follows:
_Temporal stability refers to how consistent the AO is from frame to frame - it's important for a smooth experience._  
| Quality Mode  | AO Samples  | Denoise Samples  | Denoise Radius  | Neural Denoise  | Best For  |  
| --- | --- | --- | --- | --- | --- |  
| Performance (Less temporal stability, a bit noisy)  | 8  | 4  | 12  | No  | Mobile, Low-end iGPUs and laptops  |  
| Low (Temporally stable, but low-frequency noise)  | 16  | 4  | 12  | No  | High-End Mobile, iGPUs, laptops  |  
| Medium (Temporally stable and barely any noise)  | 16  | 8  | 12  | No  | High-End Mobile, laptops, desktops  |  
| High (Significantly sharper AO, barely any noise)  | 64  | 8  | 6  | No  | Desktops, dedicated GPUs  |  
| Ultra (Sharp AO, No visible noise whatsoever)  | 64  | 16  | 6  | No  | Desktops, dedicated GPUs  |  
| Neural-Performance (Clean, stable AO at the lowest neural cost)  | 8  | 4  | 12  | Yes  | High-End Mobile, iGPUs, laptops  |  
| Neural-Low (Cleaner AO with more AO samples)  | 16  | 4  | 12  | Yes  | Laptops and desktops  |  
| Neural-Medium (Clean, stable AO with additional smoothing)  | 16  | 8  | 12  | Yes  | Laptops and desktops  |  
| Neural-High (Cleanest neural output)  | 16  | 16  | 12  | Yes  | Desktops and dedicated GPUs  |  
All modes use two denoise iterations.
## Half Resolution
`N8AOPass` has a "half-resolution" mode for performance-critical applications. Enabling it is as simple as doing:

```
n8aopass.configuration.halfRes = true;
```

This will cause the AO to be calculated at half the resolution of the screen, and then upscaled to the full resolution. This is a great way to get a performance boost (generally 2x-4x) at the cost of some quality (the AO will lack fine details and temporal stability will be slightly reduced). Every quality mode, neural ones included, works with or without it. Generally, half-res mode at "Ultra" quality is slightly slower than full-res mode at "Performance" quality, but produces significantly better results.
The upscaling is depth-aware, so AO does not bleed across object edges. It costs about 0.1ms at 1080p on an Apple M5 Max. (`configuration.depthAwareUpsampling` used to turn it off; it is now always on, and setting it to `false` does nothing.)
## Neural Denoising
`neuralDenoise: boolean` - Enables an optional learned denoising step that enhances temporal stability, sharpens contact shadows, and simulates the precision of vastly more AO samples. It is especially useful with lower denoise sample counts, allowing 4 or 8 samples to produce much cleaner and more stable AO while retaining small geometric details. Neural denoising is disabled by default because it adds some GPU cost.
The easiest way to enable it is with one of the neural quality modes:

```
n8aopass.setQualityMode("Neural-Medium"); // "Neural-Performance", "Neural-Low", "Neural-Medium", or "Neural-High"
```

You can also turn it on directly with `configuration.neuralDenoise = true`. A model specialized for 4 to 8 AO samples with 2 to 8 denoise samples is picked automatically in that range, which makes cheaper setups such as 8 AO samples with 4 denoise samples noticeably cleaner. `aoRadius`, `distanceFalloff` and the other appearance settings continue to work normally.
> **Neural denoising rules**
> The models only cover some settings, so while `neuralDenoise` is on:  
> | Setting  | Allowed  |  
> | --- | --- |  
> | `aoSamples`  | 4 to 64  |  
> | `denoiseSamples`  | 2 to 16  |  
> | `denoiseRadius`  | 12 only  |  
> | `denoiseIterations`  | 2 only  |  
>   * Turning it on moves any setting outside these limits inside them (to 16 AO samples, 8 denoise samples, radius 12 and 2 iterations).
>   * Writing a value outside the limits while it is on is refused: the setting keeps its value and an error is logged to the console.
>   * Turning it off restores the values it replaced, unless you changed them in the meantime.
> 
  
| Neural Denoise Off (16 samples)  | Neural Denoise On (4 samples)  | Neural Denoise On (8 samples)  | Neural Denoise On (16 samples)  |  
| --- | --- | --- | --- |  
Half resolution with neural denoising is the cheapest way to get clean AO. N8AO then uses denoisers trained at half resolution, and the denoise radius counts half-resolution pixels instead of being halved (12 covers 24 screen pixels). It also replaces the depth-aware upscaling with a small learned upsampler, which recovers much of the detail half resolution loses for about 0.1ms more (at 1080p on an Apple M5 Max).
## Custom Quality
If you wish to make entirely custom quality setup, you can manually change `aoSamples`, `denoiseSamples`, `denoiseRadius` and `denoiseIterations` in the `configuration` object.

```
n8aopass.configuration.aoSamples = 16;
n8aopass.configuration.denoiseSamples = 8;
n8aopass.configuration.denoiseRadius = 12;
n8aopass.configuration.denoiseIterations = 2;
```

`denoiseRadius` is in screen pixels, at full and half resolution alike. Setting `denoiseIterations` to 0 turns denoising off.
Either way, changing the quality or any of the above variables is expensive as it forces a recompile of all the shaders used in the AO effect. It is recommended to do this only once, at the start of your application. Merely setting the values each frame to some constant does not trigger recompile, however.
# Accumulation
When the camera is still, you can enable the accumulation of samples across frames, which will reduce noise and improve the quality of the AO effect. This is done by setting `configuration.accumulate` to `true`:

```
n8aopass.configuration.accumulate = true;
```

Accumulation averages whole denoised frames, so it removes noise but keeps any blur the denoiser adds. For the sharpest still images, turn denoising down: `denoiseIterations = 0` turns it off entirely, which leaves the result purely temporal. Neural denoising has to be off for that.
The accumulation effect works best in scenes with no motion - as it does not calculate motion vectors and will only work with the camera still. If the camera is moving, the accumulation effect will be disabled automatically. But if an object is moving, N8AO won't be able to pick up on that and the object's ambient occlusion will become blurred. Once enough frames are accumulated (1024 AO samples per pixel in total), N8AO stops computing new AO until the camera moves again.
# Integration and Debugging
## Using your own render target
If you're utilizing the standard `N8AOPass`, there might be a situation where you have a pre-existing render target with a depth buffer that you'd prefer `N8AOPass` to use, instead of it generating a new one. To accomplish this, you can assign your render target to `n8aopass.beautyRenderTarget`.
N8AOPass will still render to `n8aopass.beautyRenderTarget` by default, but you can change this by setting `n8aopass.configuration.autoRenderBeauty` to `false`. If you do this, it's up to you to render the scene to `n8aopass.beautyRenderTarget` before using `N8AOPass`.
Finally, your render target must have a depth buffer attached to it. Otherwise, `N8AOPass` will not work and may fail silently.
You can attach a depth buffer to your render target by doing:

```
const renderTarget = new THREE.WebGLRenderTarget(width, height);
// If you just want a depth buffer
renderTarget.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
renderTarget.depthTexture.format = THREE.DepthFormat;
// If you want a depth buffer and a stencil buffer
renderTarget.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedInt248Type);
renderTarget.depthTexture.format = THREE.DepthStencilFormat;
```

## Transparency
N8AO supports transparency as best as it can - transparent objects with depthWrite disabled will not occlude anything and look completely correct. Transparent object with depthWrite enabled may lead to slight artifacts, but on the whole look fine (as long as their alpha value isn't too low).
The transparency solution used by N8AO is based of auxillary render target storing the accumulated alpha for each pixel - meaning that in order for transparency to work, all transparent objects **will be rendered twice**. This normally isn't a problem, but if you have a lot of transparent objects that fill up a large portion of the screen, it can be a significant performance hit.
Transparency is automatically enabled in scenes that have transparent objects in them, but can be set manually via `configuration.transparencyAware`:

```
n8aopass.configuration.transparencyAware = true;
```

Setting this value disables automatic transparency detection.
You can also force N8AO to treat a transparent object as opaque (useful if you are using transparency in a non-traditional manner and want N8AO to ignore it - for instance, with three.js's ShadowMesh), by setting `treatAsOpaque` to `true` in the object's `userData`:

```
mesh.userData.treatAsOpaque = true;
```

You can also simply have an object not receive AO at all (this requires rendering it twice, so it is not recommended for performance-critical applications) by setting `cannotReceiveAO` to `true` in the object's `userData`:

```
mesh.userData.cannotReceiveAO = false;
```

## Stencil
N8AOPass supports stencil buffers, but you must enable them via `configuration.stencil`:

```
n8aopass.configuration.stencil = true;
```

N8AOPostPass does not have such an option, as `pmndrs/postprocessing` has its own API for stencil buffers, which is shown below:

```
 const composer = new EffectComposer(renderer, {
        stencilBuffer: true, // stencil
        depthBuffer: true,
        frameBufferType: THREE.HalfFloatType
});
const renderPass = new RenderPass(scene, camera);
renderPass.clearPass.setClearFlags(true, true, true); // Ensures that the render pass clears the stencil buffer
composer.addPass(renderPass);
const n8aopass = new N8AOPostPass(
        scene,
        camera,
        clientWidth,
        clientHeight
    );
composer.addPass(n8aopass);
```

## Bias Adjustment
The bias calculated by N8AO can sometimes be wrong and produce artifacts - control it with `configuration.biasOffset` and `configuration.biasMultiplier`.
In-shader, the bias will be calculated as `bias = biasOffset + biasMultiplier * bias`, where `bias` is calculated using heuristic.
Only adjust these values if you are seeing artifacts in your AO effect and you know what you are doing.
## Depth Mips
AO samples far from their pixel read coarser copies of the depth buffer, kept in a small float texture that is rebuilt every frame. This makes the AO pass faster and changes its output very little. It is on by default wherever float render targets (`EXT_color_buffer_float`) are available. To turn it off, for example to rule it out when a device misbehaves:

```
n8aopass.configuration.depthMips = false;
```

`n8aopass.effectiveConfiguration.depthMips` reports whether it is in use.
## Debug Mode
If you want to track the exact amount of time the AO render pass is taking in your scene, you can enable debug mode by doing:

```
n8aopass.enableDebugMode(); // Disable with n8aopass.disableDebugMode();
```

Then, the `n8aopass.lastTime` variable, which is normally undefined, will have a value set each frame which represents the time, in milliseconds, the AO took to render (the value typically lags behind a few frames due to the CPU and GPU being slightly out of sync). This is useful for debugging performance issues.
Note that debug mode relies on WebGL features that are not available in all browsers - so make sure you are using a recent version of a Chromium browser while debugging. If your browser does not support these extra features (EXT_disjoint_timer_query_webgl2), debug mode will not work and an error will be thrown. The rest of the AO will still function as normal.
## Display Modes
`N8AOPass` comes with a variety of display modes that can be used to debug/showcase the AO effect. They can be switched between by doing:

```
n8aopass.setDisplayMode("AO"); // Or any other display mode
```

The display modes available are:  
| Display Mode  | Description  |  
| --- | --- |  
| Combined  | Standard option, composites the AO effect onto the scene to modulate lighting - what you should use in production [![screenshot](https://github.com/N8python/n8ao/raw/master/example/tutorial/combined.jpeg)](https://github.com/N8python/n8ao/blob/master/example/tutorial/combined.jpeg)  |  
| AO  | Shows only the AO effect as a black (completely occluded) and white (no occlusion) image [![screenshot](https://github.com/N8python/n8ao/raw/master/example/tutorial/ao.jpeg)](https://github.com/N8python/n8ao/blob/master/example/tutorial/ao.jpeg)  |  
| No AO  | Shows only the scene without the AO effect [![screenshot](https://github.com/N8python/n8ao/raw/master/example/tutorial/noao.jpeg)](https://github.com/N8python/n8ao/blob/master/example/tutorial/noao.jpeg)  |  
| Split  | Shows the scene with and without the AO effect side-by-side (divided by a white line in the middle) [![screenshot](https://github.com/N8python/n8ao/raw/master/example/tutorial/split.jpeg)](https://github.com/N8python/n8ao/blob/master/example/tutorial/split.jpeg)  |  
| Split AO  | Shows the AO effect as a black and white image, and the scene with the AO effect applied side-by-side (divided by a white line in the middle) [![screenshot](https://github.com/N8python/n8ao/raw/master/example/tutorial/splitao.jpeg)](https://github.com/N8python/n8ao/blob/master/example/tutorial/splitao.jpeg)  |  
# Compatibility
`N8AOPass` is compatible with all modern browsers that support WebGL 2.0 (WebGL 1 is not supported), but using three.js version r161 or later is recommended.
The pass is self-contained, and renders the scene automatically. The render target containing the scene texture (and depth) is available as `n8aopass.beautyRenderTarget` if you wish to use it for other purposes (for instance, using a depth buffer later in the rendering pipeline). All pass logic is self-contained and the pass should not be hard to modify if necessary.
# WebGPU
N8AO is not yet compatible with WebGPU, but will be in the future. Stay tuned :D.
# Limitations
Like all screen space methods, geometry that is offscreen or is blocked by another object will not actually occlude anything. Haloing is still a minor issue in some cases, but it is not very noticeable.
Generally, the effect will appear to be grounded completely in world-space, with few view dependent artifacts. Only if one is specifically looking for them will they be found.
# What's New in 2.1
**New**
  * Better neural denoising: the 2.0 model is replaced by two smaller, more accurate ones. A model specialized for low sample counts (4 to 8 AO samples with 2 to 8 denoise samples) is picked automatically in that range.
  * A `Neural-Performance` quality mode (8 AO samples, 4 denoise samples), the cheapest neural mode.
  * Neural denoising at half resolution: `halfRes` and `neuralDenoise` now work together, with their own denoisers and a small learned upsampler.
  * Neural denoising supports 4 to 64 AO samples and 2 to 16 denoise samples.
  * `n8aopass.effectiveConfiguration` reports what the pass actually runs with.


**Faster**
  * AO samples far from their pixel read coarser copies of the depth buffer. At 1080p on an Apple M5 Max, Medium drops from about 0.78ms to 0.70ms and Ultra from 2.5ms to 2.0ms; large AO radii gain the most (about 30% at radius 8).
  * The new neural denoisers are cheaper: Neural-Medium drops from about 1.8ms to 1.1ms, and Neural-High from 2.8ms to 1.5ms.


**Fixed**
  * Half resolution with reversed depth buffers.
  * Half-resolution upscaling at image borders and on sloped surfaces, which makes half-resolution AO more accurate in every mode.
  * `biasMultiplier` no longer changes with where the camera is in the world.


**Upgrading from 2.0**
Existing code keeps working. A few behaviors changed:
  * While `neuralDenoise` is on, values it does not support (see [Neural Denoising](https://github.com/N8python/n8ao#neural-denoising)) are refused with a console error. 2.0 instead fell back to standard denoising with a warning.
  * Turning `neuralDenoise` on no longer forces 16 AO samples or turns `halfRes` off, and turning it off restores the settings it replaced.
  * The neural quality modes no longer turn `halfRes` off, and the other quality modes also set `denoiseIterations` to 2.
  * `depthAwareUpsampling` is always on; setting it to `false` does nothing.
  * Neural and half-resolution AO look slightly different from 2.0, because of the new models and the fixes above.


# Contributing
Clone the repo:
`git clone https://github.com/N8python/n8ao.git`
Start the dev server:

```
npm run dev

```

The example can be accessed `localhost:8080/example`. The source code for the example is in `/example`.
# License
A CC0 license is used for this project. You can do whatever you want with it, no attribution is required. However, if you do use it, I'd love to hear about it!
# Credits
Too many papers and inspirations to count, but here's a list of resources that have been helpful to me:
<https://threejs.org/examples/?q=pcss#webgl_shadowmap_pcss> <https://www.shadertoy.com/view/4l3yRM> <https://learnopengl.com/Advanced-Lighting/SSAO> <https://github.com/mrdoob/three.js/blob/dev/examples/jsm/postprocessing/SSAOPass.js> <https://pmndrs.github.io/postprocessing/public/docs/class/src/effects/SSAOEffect.js~SSAOEffect.html> <https://github.com/Calinou/free-blue-noise-textures> <https://iquilezles.org/articles/multiresaocc/>
## About
An efficient and visually pleasing implementation of SSAO with an emphasis on temporal stability and artist control.
### Resources
### Stars
**545** stars
### Watchers
**7** watching
### Forks
[ forks](https://github.com/N8python/n8ao/forks)
## 
[5tags](https://github.com/N8python/n8ao/tags)
## 
[+ 17.834](https://github.com/N8python/n8ao/network/dependents)
## 
## Languages
  * [JavaScript99.7%](https://github.com/N8python/n8ao/search?l=javascript)
  * [HTML0.3%](https://github.com/N8python/n8ao/search?l=html)


You can’t perform that action at this time. 
