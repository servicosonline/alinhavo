---
title: FastHDR Environment Lighting | docs
id: fasthdr-environment-lighting-docs
tags:
- threejs-tecido-realismo-prova-8dc321
created: '2026-12-29T01:18:36.780060Z'
source: https://engine.needle.tools/docs/explanation/fasthdr
source_domain: engine.needle.tools
fetched_at: '2026-12-29T01:18:36.211124Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: ground_truth
content_type: docs
deprecated: false
---

# [FastHDR Environment Lighting](https://engine.needle.tools/docs/explanation/fasthdr.html#fasthdr-environment-lighting)
Beautiful environment lighting that loads in milliseconds, uses almost no VRAM, and requires zero CPU processing — perfect for every device, including low-end phones and tablets.
At a glance
Your environment lights up in **134 ms** instead of 1,200 ms. Your GPU uses **12 MB** instead of 256 MB. Your users download **2 MB** instead of 6 MB. Your main thread does **nothing** — zero processing, zero frame drops. And it looks **identical** to what you see in your editor.
▶ Load embedExperience FastHDR in action — click on the Next Environment button to change the FastHDR environment texture
## [Why FastHDR?](https://engine.needle.tools/docs/explanation/fasthdr.html#why-fasthdr)
FastHDR is a GPU-native environment map format built on **KTX2 supercompression** (UASTC HDR 4x4). Unlike EXR, FastHDR files stream directly to GPU memory — no decompression on the main thread, no frame drops, no stalling. No other web 3D framework offers this — it's a Needle Engine exclusive.
Here's what that means in practice:
  * **Budget phones stay smooth.** A $150 Android that chokes on a 256 MB EXR texture runs FastHDR without breaking a sweat — because it only needs 12 MB of VRAM vs 256 MB with EXR
  * **Pages load instantly.** Your 4K environment is ready in 134 ms. That's faster than most images on the web
  * **No stutter, ever.** Traditional HDRIs block the main thread for decompression and mip generation. FastHDR skips all of that — the GPU handles everything directly
  * **Smaller downloads.** 75% smaller than EXR. Your users on mobile data will thank you
  * **Every device, every browser.** No special libraries, no polyfills, no fallbacks. It just works
  * **Full quality.** Pre-computed PMREM gives you physically accurate reflections and lighting — no shortcuts


### [Size & Performance Comparison](https://engine.needle.tools/docs/explanation/fasthdr.html#size-performance-comparison)  
| EXR  | UltraHDR  |  **FastHDR** 🌵  |  
| --- | --- | --- |  
| **2K File Size**  | 5.6 MB  | 2.1 MB  |  **1.9 MB** ⭐  | _3x smaller_  |  
| **2K GPU Memory**  | 64 MB  | 69 MB  |  **3 MB** ⭐  | _21x less_  |  
| **4K Load Time**  | ~1,261 ms  | ~268 ms  |  **~134 ms** ⭐  | _10x faster_  |  
| **4K File Size**  | 21.2 MB  | 8.2 MB  |  **7.3 MB** ⭐  | _3x smaller_  |  
| **4K GPU Memory**  | 256 MB  | 277 MB  |  **12 MB** ⭐  | _21x less_  |  
| **CPU Processing**  | Heavy  | Heavy  |  **None** ⭐  | _zero work_  |  
| **Frame Drops**  | Likely  | Likely  |  **None** ⭐  | _zero frame drops_  |  
Perfect for:
  * Mobile-first 3D experiences
  * Product configurators with realistic reflections
  * Architectural visualization
  * Any scene where loading speed and quality both matter
  * Every device — from budget phones to high-end desktops, everyone benefits from faster loading and lower memory usage


## [Quick Start](https://engine.needle.tools/docs/explanation/fasthdr.html#quick-start)
Works with Unity and Blender
FastHDR is available in both Unity and Blender integrations starting with Needle Engine 5.0.0. Since **Needle Engine 5.1** , both `.exr` **and** `.hdr` (HDRi) source files are supported — earlier versions only handled `.exr`.
### [In Unity or Blender](https://engine.needle.tools/docs/explanation/fasthdr.html#in-unity-or-blender)
Use **any** `.exr` or `.hdr` file — Needle Engine handles the rest:
  1. Open your Needle Engine project
  2. Set your scene's **Environment Lighting** to any `.exr` or `.hdr` HDRI
  3. When you build for production, Needle Engine's optimization pipeline automatically converts it to FastHDR
  4. That's it! Your deployed scene loads with ultra-fast, high-quality lighting


No extra setup required — FastHDR conversion happens automatically during the Needle Engine build optimization step.
### [Via HTML Attribute](https://engine.needle.tools/docs/explanation/fasthdr.html#via-html-attribute)
For code-only or three.js projects, use pre-processed FastHDR files from the [Needle HDR Library](https://cloud.needle.tools/hdris):

```
needle-engine
  environment-image="https://cloud.needle.tools/hdris/lilienstein-4k.ktx2"
  background-image="https://cloud.needle.tools/hdris/lilienstein-4k.ktx2"
  background-blurriness="0.3"

</needle-engine
```

You can also use built-in presets without any URL:

```
needle-engine environment-image="studio" background-image="studio"></needle-engine
```

Want to use **your own** HDRi or EXR instead of the library? Upload it to [Needle Cloud](https://cloud.needle.tools), which compresses it to a hosted FastHDR (KTX2) texture, then point the `environment-image` / `background-image` attributes at the resulting URL. See [Bring Your Own HDRi / EXR](https://engine.needle.tools/docs/explanation/fasthdr.html#bring-your-own-hdri-exr) below.
## [Free HDR Library](https://engine.needle.tools/docs/explanation/fasthdr.html#free-hdr-library)
Browse **27+ free FastHDR environments** at [cloud.needle.tools/hdris](https://cloud.needle.tools/hdris) — indoor studios, outdoor landscapes, cityscapes, and more. All ready to use, all in FastHDR format.
## [Bring Your Own HDRi / EXR](https://engine.needle.tools/docs/explanation/fasthdr.html#bring-your-own-hdri-exr)
To turn your own HDRi or EXR file (`.hdr` / `.exr`) into FastHDR, you have two paths — pick whichever fits your workflow:
  * **As part of the Needle Engine workflow in Unity or Blender.** Assign your HDRi/EXR as the scene's environment lighting and the production build automatically converts it to FastHDR. This is the default path when you author your scene in an editor — see [Quick Start](https://engine.needle.tools/docs/explanation/fasthdr.html#quick-start) above.
  * **By uploading directly to[Needle Cloud](https://cloud.needle.tools).** Drop your HDRi/EXR onto Needle Cloud and it's compressed to a hosted FastHDR (KTX2) texture. This is ideal for code-only or three.js projects, or any standalone HDRI you want to host and reuse. Point the `environment-image` / `background-image` attributes at the resulting URL:



```
needle-engine
  environment-image="https://cloud.needle.tools/-/assets/.../file"
  background-image="https://cloud.needle.tools/-/assets/.../file"

</needle-engine
```

## [How It Works](https://engine.needle.tools/docs/explanation/fasthdr.html#how-it-works)
Traditional HDR workflows load a large `.exr` file, decompress it on the CPU, generate PMREM mip levels, and then upload to the GPU. This is slow, blocks the main thread, and consumes huge amounts of VRAM.
FastHDR eliminates all of this. During Needle Engine's production build optimization:
  1. **PMREM is pre-computed** — no runtime mip generation
  2. **KTX2 UASTC HDR 4x4** — GPU-native compressed texture format
  3. **Hardware transcoding** — the GPU decompresses the data directly, no CPU work
  4. **Web worker loading** — file fetching and parsing happen off the main thread


The result: your lighting appears almost instantly with zero impact on frame rate.
## [Common Questions](https://engine.needle.tools/docs/explanation/fasthdr.html#common-questions)
**Do I need to change my workflow?** No. If you're using Unity or Blender, your existing HDRI environment maps are automatically converted to FastHDR during the production build optimization step.
**Can I use my own custom HDRIs?** Yes. When using Unity or Blender, any `.exr` file you assign as environment lighting will be converted to FastHDR automatically when building for production.
**Does FastHDR work on all devices?** Yes. The KTX2 UASTC HDR format is supported across all modern browsers and GPUs. This is what makes it especially great for low-end devices.
**What about three.js / React-Three-Fiber projects?** FastHDR files (`.ktx2`) can be loaded directly with three.js `KTX2Loader`. See the [three.js integration docs](https://engine.needle.tools/docs/three/) for details.
**Can I use FastHDR for just the background, or just lighting?** Yes. The `background-image` and `environment-image` attributes are independent — you can use FastHDR for one or both.
## [See Also](https://engine.needle.tools/docs/explanation/fasthdr.html#see-also)
  * [FastHDR In-Depth Article](https://cloud.needle.tools/articles/fasthdr-environment-maps) — Technical deep dive on how FastHDR works
  * [Needle HDR Library](https://cloud.needle.tools/hdris) — Free FastHDR environments
  * [`<needle-engine>` Attributes](https://engine.needle.tools/docs/reference/needle-engine-attributes) — Web component configuration
  * [Scripting Examples: Environment & Lighting](https://engine.needle.tools/docs/reference/scripting-examples#%F0%9F%94%86-environment--lighting) — Code snippets
  * [Optimization Guide](https://engine.needle.tools/docs/how-to-guides/optimization/) — Performance best practices


