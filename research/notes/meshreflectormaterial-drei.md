---
title: MeshReflectorMaterial - Drei
id: meshreflectormaterial-drei
tags:
- threejs-tecido-realismo-prova-8dc321
created: '2026-12-29T01:11:27.867175Z'
updated: '2026-12-29T01:13:53.734165Z'
source: https://drei.docs.pmnd.rs/shaders/mesh-reflector-material
source_domain: drei.docs.pmnd.rs
fetched_at: '2026-12-29T01:11:26.864600Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: unknown
content_type: unknown
deprecated: false
summary: 'drei MeshReflectorMaterial: React/R3F material extending MeshStandardMaterial
  with blurred, roughness-aware planar reflection (blur, mixBlur, mixStrength, resolution,
  depthScale, depth thresholds). No GPU cost given; needs react-three-fiber, so for
  plain three.js it is a parameter reference only.'
---

* [shaders](https://drei.docs.pmnd.rs/shaders/mesh-discard-material)


  * v10.7.9-11-gcde4f6amaster


Easily add reflections and/or blur to any mesh. It takes surface roughness into account for a more realistic effect. This material extends from [THREE.MeshStandardMaterial](https://threejs.org/docs/#api/en/materials/MeshStandardMaterial) and accepts all its props.

```
<planeGeometry />MeshReflectorMaterial
    blur={[0, 0]} // Blur ground reflections (width, height), 0 skips blur
    mixBlur // How much blur mixes with surface roughness (default = 1)
    mixStrength // Strength of the reflections
    mixContrast // Contrast of the reflections
    resolution // Off-buffer resolution, lower=faster, higher=better quality, slower
    mirror // Mirror environment, 0 = texture colors, 1 = pick up env colors
    depthScale // Scale the depth factor (0 = no depth, default = 0)
    minDepthThreshold // Lower edge for the depthTexture interpolation (default = 0)
    maxDepthThreshold // Upper edge for the depthTexture interpolation (default = 0)
    depthToBlurRatioBias={0.25} // Adds a bias factor to the depthTexture before calculating the blur amount [blurFactor = blurTexture * (depthTexture + bias)]. It accepts values between 0 and 1, default is 0.25. An amount > 0 of bias makes sure that the blurTexture is not too sharp because of the multiplication with the depthTexture
    distortion // Amount of distortion based on the distortionMap texture
    distortionMap={distortionTexture} // The red channel of this texture is used as the distortion map. Default is null
    reflectorOffset // Offsets the virtual camera that projects the reflection. Useful when the reflective surface is some distance from the object's origin (default = 0)
</mesh

```

[src/core/MeshReflectorMaterial.tsx](https://github.com/pmndrs/drei/tree/master/src/core/MeshReflectorMaterial.tsx)
[Edit this page](https://github.com/pmndrs/drei/edit/master/docs/shaders/mesh-reflector-material.mdx)
