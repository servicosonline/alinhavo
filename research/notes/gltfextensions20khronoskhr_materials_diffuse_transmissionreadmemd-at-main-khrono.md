---
title: glTF/extensions/2.0/Khronos/KHR_materials_diffuse_transmission/README.md at
  main · KhronosGroup/glTF · GitHub
id: gltfextensions20khronoskhr_materials_diffuse_transmissionreadmemd-at-main-khrono
tags:
- threejs-tecido-realismo-prova-8dc321
- translucency
created: '2026-12-29T01:08:51.845618Z'
updated: '2026-12-29T01:13:32.557485Z'
source: https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_diffuse_transmission/README.md
source_domain: github.com
fetched_at: '2026-12-29T01:08:51.088610Z'
fetch_provider: crawl4ai
status: draft
type: note
tier: ground_truth
content_type: code
deprecated: false
summary: 'KHR_materials_diffuse_transmission (Release Candidate): BTDF difusa de superficie
  infinitamente fina, mix(diffuse_brdf, diffuse_btdf, fator), Lambert (1/pi)*cor no
  lado oposto; modelo adequado a tecido fino, diferente de KHR_materials_transmission.'
---

[Skip to content](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_diffuse_transmission/README.md#start-of-content)
You signed in with another tab or window. [Reload](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_diffuse_transmission/README.md) to refresh your session. You signed out in another tab or window. [Reload](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_diffuse_transmission/README.md) to refresh your session. You switched accounts on another tab or window. [Reload](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_diffuse_transmission/README.md) to refresh your session. Dismiss alert
## Collapse file tree
## Files
Search this repository(forward slash)` forward slash/`
/
# README.md
Copy path
More file actions
More file actions
## Latest commit
[KHR_materials_diffuse_transmission: Fix schema and cleanup language (](https://github.com/KhronosGroup/glTF/commit/603619ef9d242d10d7f3c83d0b768e3487f04aa3)[#…](https://github.com/KhronosGroup/glTF/pull/2537)
Open commit details
Oct 13, 2025
[603619e](https://github.com/KhronosGroup/glTF/commit/603619ef9d242d10d7f3c83d0b768e3487f04aa3) · Oct 13, 2025
## History
[History](https://github.com/KhronosGroup/glTF/commits/main/extensions/2.0/Khronos/KHR_materials_diffuse_transmission/README.md)
Open commit details
History
484 lines (411 loc) · 19.8 KB
/
# README.md
Copy path
## File metadata and controls
  * Preview
  * 

484 lines (411 loc) · 19.8 KB
Copy raw file
Download raw file
Outline
Edit and raw actions
# KHR_materials_diffuse_transmission
## Contributors
  * Tobias Haeussler, Dassault Systèmes [@proog128](https://github.com/proog128)
  * Bastian Sdorra, Dassault Systèmes [@bsdorra](https://github.com/bsdorra)
  * Mike Bond, Adobe [@miibond](https://github.com/MiiBond)
  * Eric Chadwick, DGG, [@echadwick-artist](https://github.com/echadwick-artist)
  * Alexey Knyazev, Individual Contributor, [@lexaknyazev](https://github.com/lexaknyazev)
  * Emmett Lalish, Google [@elalish](https://github.com/elalish)
  * Alex Wood, AGI [@abwood](https://github.com/abwood)
  * Ed Mackey, AGI [@emackey](https://github.com/emackey)


Copyright 2025 The Khronos Group Inc. All Rights Reserved. glTF is a trademark of The Khronos Group Inc. See [Appendix](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_diffuse_transmission/README.md#appendix-full-khronos-copyright-statement) for full Khronos Copyright Statement.
## Status
Release Candidate
## Dependencies
Written against the glTF 2.0 spec.
## Exclusions
  * This extension must not be used on a material that also uses `KHR_materials_pbrSpecularGlossiness`.
  * This extension must not be used on a material that also uses `KHR_materials_unlit`.


## Overview
This extension models the physical phenomenon of light being diffusely transmitted through an infinitely thin material. Thin dielectric objects like leaves or paper diffusely transmit light due to dense volumetric scattering within the object. In 3D graphics, it is common to approximate thin volumetric objects as non-volumetric surfaces. The `KHR_materials_diffuse_transmission` extension models the diffuse transmission of light through such infinitely thin surfaces. For optically thick media (volumes) with short scattering distances and dense scattering behavior, i.e. candles, `KHR_materials_diffuse_transmission` provides a phenomenologically plausible and cost-effective approximation.
(Left: [Diffuse Transmission Plant](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/DiffuseTransmissionPlant) by Eric Chadwick CC-BY 4.0 and Rico Cilliers CC0 1.0, showing a small firefly emitting light that transmits diffusely through the back of a leaf.)
(Right: Candle model by [lucatorcigliani](https://sketchfab.com/lucatorcigliani) with modifications by @emackey, showing diffuse transmission through the surface of wax paired with volumetric attenuation of light within the wax. Original [source](https://sketchfab.com/3d-models/candle-in-a-glass-ec6cf358c4dd4cbda7be67f7846cbc9e) CC-BY 4.0)
## Extending Materials
The effect is activated by adding the `KHR_materials_diffuse_transmission` extension to any glTF material.

```
{
  "materials": [
    {
      "extensions": {
        "KHR_materials_diffuse_transmission": {
          "diffuseTransmissionFactor": 0.25,
          "diffuseTransmissionTexture": {
            "index": 0
          },
          "diffuseTransmissionColorFactor": [
            1.0,
            0.9,
            0.85
          ]
        }
      }
    }
  ]
}
```

## Properties  
| Type  | Description  | Required  |  
| --- | --- | --- |  
| **diffuseTransmissionFactor**  | `number`  | The percentage of non-specularly reflected light that is diffusely transmitted through the surface.  | No, default: `0`  |  
| **diffuseTransmissionTexture**  | A texture that defines the percentage of non-specularly reflected light that is diffusely transmitted through the surface. Stored in the alpha (`A`) channel. Will be multiplied by the `diffuseTransmissionFactor` value.  | No  |  
| **diffuseTransmissionColorFactor**  | `number[3]`  | The color that modulates the transmitted light.  | No, default: `[1, 1, 1]`  |  
| **diffuseTransmissionColorTexture**  | A texture that defines the color that modulates the diffusely transmitted light, stored in the `RGB` channels and encoded in sRGB. This texture will be multiplied by the `diffuseTransmissionColorFactor` value.  | No  |  
### Diffuse Transmission
The proportion of light that is diffusely transmitted through a surface, rather than being diffusely re-emitted. This is expressed as a percentage of the light that penetrates the surface (i.e., not specularly reflected), rather than a percentage of the total light incident on the surface. A value of 1.0 indicates that 100% of the light that penetrates the surface is transmitted through it.  
| 0.0  | 0.25  | 0.5  | 0.75  | 1.0  |  
| --- | --- | --- | --- | --- |  
|  _Backlit, occluded plane with blue`baseColorFactor` for varying `diffuseTransmissionFactor`._  |  
When textured, this parameter is sampled from the `A` channel of the `diffuseTransmissionTexture`. The value is linear and is multiplied by the `diffuseTransmissionFactor` to determine the total diffuse transmission value.

```
diffuseTransmission = diffuseTransmissionFactor * diffuseTransmissionTexture.a

```
  
|  _Backlit, occluded plane with blue`baseColorFactor` and a striped `diffuseTransmissionTexture`.(Input texture shown in the top-left)._  |  
| --- |  
### Diffuse Transmission Color
The proportion of light at each color channel that is not attenuated by the surface transmission. Attenuation is usually defined as an amount of light at each frequency that is reduced over a given distance through a medium by absorption and scattering interactions. However, since this extension deals exclusively with infinitely thin surfaces, attenuation is constant and equal to 1.0 - `diffuseTransmissionColor`.  
| 0.0  | 0.25  | 0.5  | 0.75  | 1.0  |  
| --- | --- | --- | --- | --- |  
|  _Backlit, occluded plane with blue`baseColorFactor` and red `diffuseTransmissionColorFactor` for varying `diffuseTransmissionFactor`._  |  
When textured, the `RGB` channels of the `diffuseTransmissionColorTexture`, encoded in sRGB, define the proportion of light at each color channel that is not attenuated by the surface transmission. The values are multiplied by the `diffuseTransmissionFactor` to determine the final diffuse transmission color.

```
diffuseTransmissionColor = diffuseTransmissionColorFactor * diffuseTransmissionColorTexture.rgb

```
  
| 0.0  | 0.25  | 0.5  | 0.75  | 1.0  |  
| --- | --- | --- | --- | --- |  
|  _Single-sided plane in a symmetric light setup.`baseColorTexture` and `diffuseTransmissionColorTexture` use textures that represent the different sides of the one-dollar bill. Series shows the setup at varying values of `diffuseTransmissionFactor`. (dollar bill texture from [ResourceBoy.com](https://resourceboy.com/textures/dollar-textures/) ) _  |  
## Material Structure Updates
_This section is normative._
This extension changes the `dielectric_brdf` defined in [Appendix B](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#material-structure)

```
dielectric_brdf =
  fresnel_mix(
    ior = 1.5,
    base = diffuse_brdf(color = baseColor),
    layer = specular_brdf(α = roughness ^ 2)
  )

```

to the following:

```
dielectric_brdf =
  fresnel_mix(
    ior = 1.5,
    base = mix(
      diffuse_brdf(color = baseColor),
      diffuse_btdf(color = diffuseTransmissionColor),
      diffuseTransmission),
    layer = specular_brdf(α = roughness ^ 2)
  )

```

Increasing the strength of the diffuse transmission effect using the `diffuseTransmission` parameter takes away energy from the diffuse reflection BSDF and passes it to the diffuse transmission BSDF. The specular reflection BSDF and Fresnel weighting are not affected.
## Implementation
_This section is non-normative._
With a simple Lambert BRDF model, `diffuse_brdf` and `diffuse_btdf` may be implemented as follows

```
function diffuse_brdf(color) {
  if (view and light on same hemisphere) {
    return (1/pi) * color
  } else {
    return 0
  }
}

function diffuse_btdf(color) {
  if (view and light on opposite hemispheres) {
    return (1/pi) * color
  } else {
    return 0
  }
}

function mix(bsdf0, bsdf1, factor) {
  return (1-factor) * bsdf0 + factor * bsdf1
}

```
  
|  _Diffuse BRDF_  |  _Diffuse BTDF_  |  
| --- | --- |  
## Combining Diffuse Transmission with other Extensions
### KHR_materials_transmission
Both `KHR_materials_diffuse_transmission` and `KHR_materials_transmission` replace the diffuse BRDF with a mix of diffuse BRDF and a BTDF that transmits light onto the opposite side of the surface. In case of `KHR_materials_transmission`, this is a microfacet BTDF that shares its roughness with the microfacet BRDF. In case of `KHR_materials_diffuse_transmission`, on the other hand, this is a diffuse BTDF.
Let's recall the `dielectric_brdf` for `KHR_materials_diffuse_transmission` as defined above

```
dielectric_brdf =
  fresnel_mix(
    ior = 1.5,
    base = mix(
      diffuse_brdf(color = baseColor),
      diffuse_btdf(color = diffuseTransmissionColor),
      diffuseTransmission),
    layer = specular_brdf(α = roughness ^ 2)
  )

```

and compare it to the `dielectric_brdf` defined in `KHR_materials_transmission`

```
dielectric_brdf =
  fresnel_mix(
    ior = 1.5,
    base = mix(
      diffuse_brdf(baseColor),
      specular_btdf(α = roughness^2) * baseColor,
      transmission),
    layer = specular_brdf(α = roughness^2)
  )

```

Since the diffuse BTDF does not have controls for roughness, the roughness parameter acts only on the reflective part of the surface. By decoupling the reflection and transmission parts it is possible to configure materials which have a smooth reflection and a diffuse transmission, as shown in images below.  
|  _Emissive sphere behind material sample.Left: Opaque diffuse. Middle: Rough transmission. Right: Diffuse transmission._  |  
| --- |  
| 0.0  | 0.2  | 0.4  |  
| --- | --- | --- |  
|  _Translucent sphere with varying roughness._  |  
| 0.0  | 0.2  | 0.4  |  
| --- | --- | --- |  
|  _Transmissive sphere with varying roughness._  |  
If `KHR_materials_transmission` is used in combination with `KHR_materials_diffuse_transmission`, the transmission effect overrides the diffuse transmission effect.
We can formalize this behavior by combining the two cases from above

```
dielectric_brdf =
  fresnel_mix(
    ior = 1.5,
    base = mix(
      diffuse_bsdf,
      specular_btdf(α = roughness^2) * baseColor,
      transmission),
    layer = specular_brdf(α = roughness^2)
  )

diffuse_bsdf = mix(
    diffuse_brdf(color = baseColor),
    diffuse_btdf(color = diffuseTransmissionColor),
    diffuseTransmission)

```
  
| 1.0  | 0.75  | 0.5  | 0.25  | 0.0  |  
| --- | --- | --- | --- | --- |  
|  _Dragon with fixed`diffuseTransmissionFactor` of 1.0 and varying `transmissionFactor`. __(dragon model from[Stanford 3D Scanning Repository](https://graphics.stanford.edu/data/3Dscanrep/)) _  |  
### KHR_materials_volume
When `KHR_materials_diffuse_transmission` is combined with `KHR_materials_volume`, a diffuse transmission BTDF describes the transmission of light through the volume boundary. The object becomes translucent. The light transport inside the volume is solely handled by `KHR_materials_volume` and is not affected by the surface BSDF.  
| 0.0  | 0.5  | 1.0  |  
| --- | --- | --- |  
|  _Dragon with white base color, colored volume attenuation and varying`diffuseTransmissionFactor`. _  |  
| 0.0  | 0.25  | 0.5  |  
| --- | --- | --- |  
|  _Candle with off-white base color, colored volume attenuation and varying`diffuseTransmissionFactor`. (candle model by [lucatorcigliani](https://sketchfab.com/lucatorcigliani) with modifications by @emackey. Original [source](https://sketchfab.com/3d-models/candle-in-a-glass-ec6cf358c4dd4cbda7be67f7846cbc9e) CC-BY 4.0)_  |  
## Schema
  * [material.KHR_materials_diffuse_transmission.schema.json](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_diffuse_transmission/schema/material.KHR_materials_diffuse_transmission.schema.json)


## Appendix: Full Khronos Copyright Statement
Copyright 2025 The Khronos Group Inc.
Some parts of this Specification are purely informative and do not define requirements necessary for compliance and so are outside the Scope of this Specification. These parts of the Specification are marked as being non-normative, or identified as **Implementation Notes**.
Where this Specification includes normative references to external documents, only the specifically identified sections and functionality of those external documents are in Scope. Requirements defined by external documents not created by Khronos may contain contributions from non-members of Khronos not covered by the Khronos Intellectual Property Rights Policy.
This specification is protected by copyright laws and contains material proprietary to Khronos. Except as described by these terms, it or any components may not be reproduced, republished, distributed, transmitted, displayed, broadcast or otherwise exploited in any manner without the express prior written permission of Khronos.
This specification has been created under the Khronos Intellectual Property Rights Policy, which is Attachment A of the Khronos Group Membership Agreement available at [www.khronos.org/files/member_agreement.pdf](http://www.khronos.org/files/member_agreement.pdf). Khronos grants a conditional copyright license to use and reproduce the unmodified specification for any purpose, without fee or royalty, EXCEPT no licenses to any patent, trademark or other intellectual property rights are granted under these terms. Parties desiring to implement the specification and make use of Khronos trademarks in relation to that implementation, and receive reciprocal patent license protection under the Khronos IP Policy must become Adopters and confirm the implementation as conformant under the process defined by Khronos for this specification; see <https://www.khronos.org/adopters>.
Khronos makes no, and expressly disclaims any, representations or warranties, express or implied, regarding this specification, including, without limitation: merchantability, fitness for a particular purpose, non-infringement of any intellectual property, correctness, accuracy, completeness, timeliness, and reliability. Under no circumstances will Khronos, or any of its Promoters, Contributors or Members, or their respective partners, officers, directors, employees, agents or representatives be liable for any damages, whether direct, indirect, special or consequential damages for lost revenues, lost profits, or otherwise, arising from or in connection with these materials.
Vulkan is a registered trademark and Khronos, OpenXR, SPIR, SPIR-V, SYCL, WebGL, WebCL, OpenVX, OpenVG, EGL, COLLADA, glTF, NNEF, OpenKODE, OpenKCAM, StreamInput, OpenWF, OpenSL ES, OpenMAX, OpenMAX AL, OpenMAX IL, OpenMAX DL, OpenML and DevU are trademarks of The Khronos Group Inc. ASTC is a trademark of ARM Holdings PLC, OpenCL is a trademark of Apple Inc. and OpenGL and OpenML are registered trademarks and the OpenGL ES and OpenGL SC logos are trademarks of Silicon Graphics International used under license by Khronos. All other product names, trademarks, and/or company names are used solely for identification and belong to their respective owners.
You can’t perform that action at this time. 
